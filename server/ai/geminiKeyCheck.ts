/**
 * Test réel d'une clé Gemini (Google AI Studio) pour la page Clés.
 *
 * `GET /models` répond 200 même quand le projet ne peut plus rien générer (plafond de dépenses mensuel atteint,
 * quota du palier gratuit épuisé) : la page affichait alors « Clé valide et opérationnelle » alors que tout appel
 * échouait. On envoie donc UNE génération d'un seul jeton sur Flash-Lite (modèle du palier gratuit, coût ~0 en payant),
 * prompt fixe sans donnée personnelle. Aucune clé ni corps brut n'est renvoyé.
 *
 * Google n'expose pas le palier (gratuit / payant) d'une clé : on ne le devine pas. On ne l'affirme que quand
 * Google le dit (quota « FreeTier » dans l'erreur 429, ou message de plafond de dépenses d'un projet payant).
 */
import { providerApiBase } from '../config/providerUrls';
import { GEMINI_FLASH_LITE } from '../../src/lib/modelDefaults';
import { AI_STUDIO_SPEND_URL } from '../../src/lib/providerBillingErrors';

export type GeminiGenerationState = 'ok' | 'spend_cap' | 'billing' | 'quota' | 'rejected' | 'unknown';

export interface GeminiGenerationCheck {
  state: GeminiGenerationState;
  /** Message français, sans secret. */
  message: string;
  /** Palier lu dans la réponse de Google, si (et seulement si) Google l'a indiqué. */
  tier?: 'free' | 'paid';
}

type FetchLike = (url: string, init?: any) => Promise<any>;

export async function checkGeminiGeneration(
  key: string,
  fetchImpl: FetchLike,
  opts: { model?: string; timeoutMs?: number } = {},
): Promise<GeminiGenerationCheck> {
  const model = opts.model ?? GEMINI_FLASH_LITE;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000);
  try {
    const resp = await fetchImpl(`${providerApiBase('gemini')}/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'OK' }] }], generationConfig: { maxOutputTokens: 1 } }),
      signal: controller.signal,
    }).catch(() => null);
    if (!resp) return { state: 'unknown', message: 'Clé Gemini acceptée (liste des modèles OK) ; génération non vérifiée (délai dépassé).' };
    if (resp.ok) return { state: 'ok', message: 'Clé Gemini valide : génération de test réussie.' };
    const data: any = await resp.json().catch(() => null);
    const msg = String(data?.error?.message || '');
    const details = JSON.stringify(data?.error?.details || []);
    if (/spending cap|spend cap/i.test(msg)) {
      return {
        state: 'spend_cap', tier: 'paid',
        message: `Clé Gemini payante valide, mais le plafond de dépenses mensuel de son projet est atteint : Google bloque tous les modèles. Relevez le plafond sur ${AI_STUDIO_SPEND_URL} (projet de cette clé).`,
      };
    }
    if (resp.status === 402 || /prepay|billing|credits are depleted/i.test(msg)) {
      return { state: 'billing', tier: 'paid', message: 'Clé Gemini valide, mais la facturation du projet bloque les appels (crédits prépayés épuisés ou paiement requis). Vérifiez la facturation du projet sur https://aistudio.google.com/.' };
    }
    if (resp.status === 429) {
      const free = /FreeTier|free_tier|free tier/i.test(`${msg} ${details}`);
      return {
        state: 'quota', tier: free ? 'free' : undefined,
        message: free
          ? 'Clé Gemini valide, mais c’est le palier GRATUIT et son quota est épuisé (Google l’indique). Si vous avez un abonnement payant, la clé n’est pas dans le projet facturé : créez-la dans le projet où la facturation est activée.'
          : 'Clé Gemini valide, mais quota momentanément atteint (429). Réessayez plus tard.',
      };
    }
    if (resp.status === 401 || resp.status === 403 || /api key not valid|API_KEY_INVALID/i.test(msg)) {
      return { state: 'rejected', message: 'Google a refusé cette clé Gemini (invalide, supprimée ou restreinte).' };
    }
    return { state: 'unknown', message: `Clé Gemini acceptée (liste des modèles OK) ; génération de test non concluante (HTTP ${resp.status}).` };
  } finally {
    clearTimeout(timer);
  }
}
