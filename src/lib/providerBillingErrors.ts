/**
 * Classification des erreurs de facturation / quota des fournisseurs IA.
 *
 * But : ne JAMAIS afficher tel quel le JSON brut de Google
 * (`{"error":{"code":402,"message":"Your prepayment credits are depleted...","status":"RESOURCE_EXHAUSTED"}}`)
 * à l'utilisateur. On le traduit en message français actionnable, avec le bon
 * code HTTP et des liens de résolution.
 *
 * Module pur (aucune dépendance) : utilisable côté client ET côté serveur.
 */

export type ProviderBillingErrorKind =
  | 'billing_depleted'
  | 'rate_limit'
  | 'auth'
  | 'missing_key'
  | 'other';

export interface ClassifiedProviderError {
  kind: ProviderBillingErrorKind;
  /** Code machine stable renvoyé au client (ex. GEMINI_BILLING_DEPLETED). */
  code: string;
  /** Statut HTTP à renvoyer (402, 429, 401, 400, 502…). */
  status: number;
  /** Message principal, en français, sans JSON brut. */
  message: string;
  /** Marche à suivre concrète pour débloquer la situation. */
  hint: string;
  /** Lien d'action principal (AI Studio / console du fournisseur). */
  actionUrl?: string;
  /**
   * Vrai quand réessayer avec la MÊME clé est inutile (crédits à 0 €, clé
   * invalide…) mais qu'un AUTRE fournisseur peut prendre le relais.
   */
  fallbackToOtherProvider: boolean;
}

export const AI_STUDIO_APIKEY_URL = 'https://aistudio.google.com/apikey';
export const AI_STUDIO_BILLING_URL = 'https://ai.studio/projects';
/** Plafond de dépenses mensuel d'un projet Gemini payant (AI Studio › Spend). */
export const AI_STUDIO_SPEND_URL = 'https://ai.studio/spend';
export const GROQ_CONSOLE_URL = 'https://console.groq.com/keys';

/** Extrait le texte exploitable d'une erreur inconnue (message, statut, code HTTP embarqué…). */
function errorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    const anyErr = error as unknown as Record<string, unknown>;
    const parts = [error.message];
    if (typeof anyErr.status === 'number') parts.push(String(anyErr.status));
    if (typeof anyErr.code === 'string') parts.push(anyErr.code);
    return parts.join(' ');
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

/** Le SDK Google sérialise souvent l'erreur en JSON dans le message : on y récupère code/status. */
function embeddedGoogleError(text: string): { code?: number; status?: string; message?: string } {
  const match = text.match(/\{[\s\S]*"error"[\s\S]*\}/);
  if (!match) return {};
  try {
    const parsed = JSON.parse(match[0]);
    const err = parsed?.error ?? parsed;
    return {
      code: typeof err?.code === 'number' ? err.code : undefined,
      status: typeof err?.status === 'string' ? err.status : undefined,
      message: typeof err?.message === 'string' ? err.message : undefined,
    };
  } catch {
    return {};
  }
}

const BILLING_HINT =
  'Solution gratuite (2 min) : sur Google AI Studio, créez une NOUVELLE clé API dans un NOUVEAU projet (sans facturation prépayée) — elle utilisera l’offre gratuite Gemini au lieu des crédits prépayés, puis collez-la dans le Coffre API. Autres options : rechargez vos crédits prépayés AI Studio, ou ajoutez une clé gratuite Groq / OpenRouter dans le Coffre API : l’analyse texte et la transcription micro basculeront automatiquement dessus.';

const RATE_LIMIT_HINT =
  'Le quota de votre clé est temporairement saturé (limites par minute/jour de l’offre gratuite). Réessayez dans une minute, ou ajoutez une clé gratuite Groq / OpenRouter dans le Coffre API : le système bascule automatiquement sur l’autre fournisseur.';

const AUTH_HINT =
  'Vérifiez que la clé collée dans le Coffre API est complète (sans espace ni guillemets) et qu’elle appartient bien au bon fournisseur. En cas de doute, générez une nouvelle clé sur Google AI Studio et remplacez-la dans le Coffre API.';

const MISSING_KEY_HINT =
  'Ouvrez le Coffre API et renseignez au moins une clé : Gemini (gratuite via Google AI Studio) pour la vidéo, ou Groq / OpenRouter (gratuits) pour l’analyse de script, d’URL et la dictée micro.';

/**
 * Classe une erreur fournisseur. Renvoie toujours un résultat exploitable
 * (`kind: 'other'` si rien de spécifique n’est reconnu).
 */
export function classifyProviderBillingError(
  error: unknown,
  provider: string = 'gemini'
): ClassifiedProviderError {
  const providerLabel = provider === 'gemini' || provider === 'google' ? 'Gemini' : provider;
  const text = errorText(error);
  const lower = text.toLowerCase();
  const embedded = embeddedGoogleError(text);
  const embeddedText = `${embedded.message || ''} ${embedded.status || ''}`.toLowerCase();
  const haystack = `${lower} ${embeddedText}`;

  const statusFromError = (() => {
    if (typeof embedded.code === 'number') return embedded.code;
    const anyErr = error as Record<string, unknown> | null;
    if (anyErr && typeof anyErr.status === 'number') return anyErr.status as number;
    const m = text.match(/\b(400|401|402|403|404|429|500|502|503)\b/);
    return m ? Number(m[1]) : undefined;
  })();

  // 0) Projet PAYANT dont le plafond de dépenses mensuel est atteint : la clé est bonne, il faut relever le plafond.
  if (haystack.includes('spending cap') || haystack.includes('spend cap')) {
    return {
      kind: 'billing_depleted',
      code: provider === 'gemini' || provider === 'google' ? 'GEMINI_SPEND_CAP' : 'SPEND_CAP',
      status: 402,
      message: `Clé ${providerLabel} valide, mais le plafond de dépenses mensuel de son projet est atteint : Google bloque tous les modèles de cette clé jusqu’au mois prochain ou jusqu’à ce que le plafond soit relevé.`,
      hint: 'Sur Google AI Studio › Dépenses (ai.studio/spend), relevez ou supprimez le plafond mensuel du projet de cette clé. En attendant, les autres fournisseurs gratuits prennent le relais.',
      actionUrl: AI_STUDIO_SPEND_URL,
      fallbackToOtherProvider: true,
    };
  }

  // 1) Crédits prépayés épuisés / solde insuffisant (le cas exact « 402 prepayment »).
  const isBilling =
    statusFromError === 402 ||
    haystack.includes('prepayment credits are depleted') ||
    haystack.includes('prepay') ||
    haystack.includes('insufficient') ||
    haystack.includes('billing') ||
    haystack.includes('crédits prépayés') ||
    haystack.includes('credits are depleted') ||
    haystack.includes('payment required');
  if (isBilling) {
    return {
      kind: 'billing_depleted',
      code: provider === 'gemini' || provider === 'google' ? 'GEMINI_BILLING_DEPLETED' : 'BILLING_DEPLETED',
      status: 402,
      message: `Crédits prépayés ${providerLabel} épuisés (erreur 402) : la clé utilisée est rattachée à un projet en facturation prépayée dont le solde est à 0 €. Ce n’est pas un bug de l’application : Google refuse l’appel tant que le projet n’est pas rechargé.`,
      hint: BILLING_HINT,
      actionUrl: AI_STUDIO_APIKEY_URL,
      fallbackToOtherProvider: true,
    };
  }

  // 2) Clé manquante (messages internes de l’application).
  if (
    lower.includes('clé api') && (lower.includes('manquante') || lower.includes('requise')) ||
    lower.includes('api key') && (lower.includes('missing') || lower.includes('required') || lower.includes('not configured'))
  ) {
    return {
      kind: 'missing_key',
      code: 'MISSING_API_KEY',
      status: 400,
      message: `Aucune clé API ${providerLabel} configurée pour votre compte.`,
      hint: MISSING_KEY_HINT,
      actionUrl: AI_STUDIO_APIKEY_URL,
      fallbackToOtherProvider: true,
    };
  }

  // 3) Clé refusée / invalide.
  const isAuth =
    statusFromError === 401 ||
    statusFromError === 403 ||
    haystack.includes('api key not valid') ||
    haystack.includes('api_key_invalid') ||
    haystack.includes('invalid api key') ||
    haystack.includes('permission_denied') ||
    haystack.includes('unauthenticated') ||
    haystack.includes('a refusé la clé');
  if (isAuth) {
    return {
      kind: 'auth',
      code: 'INVALID_API_KEY',
      status: 401,
      message: `${providerLabel} a refusé la clé API configurée (clé invalide, révoquée ou sans accès à ce modèle).`,
      hint: AUTH_HINT,
      actionUrl: AI_STUDIO_APIKEY_URL,
      fallbackToOtherProvider: true,
    };
  }

  // 4) Quota / limite de débit (429, RESOURCE_EXHAUSTED hors facturation).
  const isRateLimit =
    statusFromError === 429 ||
    haystack.includes('resource_exhausted') ||
    haystack.includes('quota') ||
    haystack.includes('rate limit') ||
    haystack.includes('rate_limit') ||
    haystack.includes('too many requests');
  if (isRateLimit) {
    return {
      kind: 'rate_limit',
      code: 'QUOTA_EXHAUSTED',
      status: 429,
      message: `Quota ou limite de débit ${providerLabel} atteint (429).`,
      hint: RATE_LIMIT_HINT,
      actionUrl: GROQ_CONSOLE_URL,
      fallbackToOtherProvider: true,
    };
  }

  // 5) Autre erreur : on nettoie au minimum le JSON brut éventuel.
  const cleaned = (embedded.message || text || 'Erreur du fournisseur IA.').trim().slice(0, 300);
  return {
    kind: 'other',
    code: 'PROVIDER_ERROR',
    status: statusFromError && statusFromError >= 400 && statusFromError < 600 ? statusFromError : 502,
    message: cleaned.startsWith('{') ? `Le fournisseur ${providerLabel} a renvoyé une erreur inattendue.` : cleaned,
    hint: 'Réessayez dans un instant. Si le problème persiste, vérifiez votre clé dans le Coffre API ou basculez sur un autre fournisseur (Groq / OpenRouter).',
    fallbackToOtherProvider: false,
  };
}

/** Vrai si l’erreur rend inutile tout nouvel essai avec la même clé (arrêter la cascade du même fournisseur). */
export function isNonRetryableWithSameKey(error: unknown, provider: string = 'gemini'): boolean {
  const classified = classifyProviderBillingError(error, provider);
  return classified.kind === 'billing_depleted' || classified.kind === 'auth' || classified.kind === 'missing_key';
}
