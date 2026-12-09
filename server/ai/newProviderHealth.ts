import { providerApiBase, resolveProviderApiBase, normalizeProviderRegion, regionLabel } from '../config/providerUrls';
import { detectKeyRegion } from './regionDiagnosis';

export type NewHealthProvider = 'ifm' | 'zai' | 'cloudflare' | 'meta';
type Health = { ok: boolean; status: 'valid' | 'invalid' | 'unreachable' | 'no_key'; provider: NewHealthProvider; error?: string; message?: string; latency?: number };

/** Test limité à des URL et modèles prédéfinis. Les réponses fournisseurs et secrets ne sont jamais renvoyés. */
export async function checkNewProviderHealth(opts: {
  provider: NewHealthProvider; apiKey?: string; region?: string; cloudflareAccountId?: string;
  runInference?: boolean; fetchImpl: typeof fetch; timeoutMs?: number;
}): Promise<Health> {
  const { provider } = opts;
  const label = provider === 'ifm' ? 'IFM' : provider === 'zai' ? 'Z.ai' : provider === 'meta' ? 'Meta Muse' : 'Cloudflare Workers AI';
  // Cloudflare et Meta : test en lecture seule (liste des modèles), sans génération ni quota consommé.
  const readOnly = provider === 'cloudflare' || provider === 'meta';
  const key = typeof opts.apiKey === 'string' ? opts.apiKey.trim() : '';
  if (!key) return { ok: false, status: 'no_key', provider, error: `Aucune clé ${label} configurée dans le Coffre.` };
  if (provider === 'cloudflare' && !/^[a-f0-9]{32}$/i.test(opts.cloudflareAccountId?.trim() || '')) {
    return { ok: false, status: 'unreachable', provider, error: 'Indiquez un Account ID Cloudflare valide (32 caractères hexadécimaux) dans Réglages ; le jeton seul ne suffit pas.' };
  }
  if (!readOnly && !opts.runInference) {
    return { ok: false, status: 'unreachable', provider, error: `${label} : test non lancé automatiquement. Cliquez sur Diagnostiquer pour effectuer une courte requête sur le modèle gratuit, qui utilise votre quota.` };
  }
  const requestedRegion = opts.region?.trim().toLowerCase();
  const region = normalizeProviderRegion('zai', requestedRegion);
  if (provider === 'zai' && requestedRegion && normalizeProviderRegion('zai', requestedRegion) !== requestedRegion) {
    return { ok: false, status: 'unreachable', provider, error: 'Région Z.ai inconnue. Choisissez International, GLM Coding Plan ou Chine dans Réglages.' };
  }
  const url = provider === 'cloudflare'
    ? `${providerApiBase('cloudflare')}/${opts.cloudflareAccountId!.trim()}/ai/models/search?per_page=1`
    : provider === 'meta' ? `${providerApiBase('meta')}/models`
    : `${provider === 'zai' ? resolveProviderApiBase('zai', region) : providerApiBase('ifm')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
  const started = Date.now();
  try {
    const res = await opts.fetchImpl(url, {
      method: readOnly ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${key}`, ...(!readOnly ? { 'Content-Type': 'application/json' } : {}) },
      ...(!readOnly ? { body: JSON.stringify({
        model: provider === 'ifm' ? 'IFM/K2-Horizon-375B-A23B' : 'glm-4.7-flash',
        messages: [{ role: 'user', content: 'Reply OK.' }], max_tokens: 32, stream: false,
      }) } : {}),
      signal: controller.signal, redirect: 'error',
    });
    const latency = Date.now() - started;
    if (res.status === 401) {
      if (provider === 'zai') {
        // La clé peut être valide sur une AUTRE région / offre (Chine, GLM Coding Plan) : on le vérifie (GET /models, sans génération).
        const detected = await detectKeyRegion({ provider: 'zai', apiKey: key, current: region ?? 'international', fetchImpl: opts.fetchImpl }).catch(() => null);
        if (detected) {
          return { ok: false, status: 'unreachable', provider, latency, error: `Z.ai : cette clé est acceptée sur « ${regionLabel('zai', detected)} », pas sur « ${regionLabel('zai', region ?? 'international')} ». Choisissez cette région dans Réglages › Z.ai.` };
        }
        return { ok: false, status: 'invalid', provider, latency, error: 'Z.ai a refusé la clé (HTTP 401) sur International, GLM Coding Plan et Chine : clé supprimée, désactivée ou incomplète. Recopiez-la depuis https://z.ai/manage-apikey/apikey-list.' };
      }
      return { ok: false, status: 'invalid', provider, latency, error: `${label} a refusé l’authentification (HTTP 401). Vérifiez la clé.` };
    }
    if (res.status === 403) return { ok: false, status: 'unreachable', provider, latency, error: `${label} a refusé l’accès (HTTP 403). Vérifiez ${provider === 'cloudflare' ? 'l’Account ID et les permissions Workers AI' : 'la région, les droits et le modèle'} ; la validité de la clé reste indéterminée.` };
    if (provider === 'zai' && (res.status === 429 || res.status === 402) && region !== 'coding') {
      const body: any = await res.clone().json().catch(() => null);
      if (String(body?.error?.code ?? '') === '1113') {
        return { ok: false, status: 'unreachable', provider, latency, error: 'Z.ai : clé reconnue mais solde de l’API standard à 0 (code 1113). Si vous avez l’abonnement GLM Coding Plan, choisissez la région « GLM Coding Plan » dans Réglages › Z.ai : le quota de l’abonnement ne marche que sur cet endpoint.' };
      }
    }
    if (res.status === 429 || res.status === 402) return { ok: false, status: 'unreachable', provider, latency, error: `${label} a signalé une limite de quota ou de facturation (HTTP ${res.status}). La validité de la clé reste indéterminée.` };
    if (!res.ok) return { ok: false, status: 'unreachable', provider, latency, error: `${label} a répondu HTTP ${res.status}. Le diagnostic n’a pas pu vérifier la clé.` };
    const data: any = await res.json().catch(() => null);
    if (provider === 'meta') {
      if (!Array.isArray(data?.data)) return { ok: false, status: 'unreachable', provider, latency, error: 'Meta Muse : réponse inattendue ; la clé n’a pas été validée.' };
      return { ok: true, status: 'valid', provider, latency, message: 'Meta Muse : clé reconnue (liste des modèles lue, aucune génération lancée). La facturation n’est pas vérifiée : sans moyen de paiement validé chez Meta, les réponses sont refusées (HTTP 402).' };
    }
    if (provider === 'cloudflare') {
      if (data?.success !== true || !Array.isArray(data?.result)) return { ok: false, status: 'unreachable', provider, latency, error: 'Réponse Cloudflare inattendue : vérifiez le compte et les permissions Workers AI.' };
      return { ok: true, status: 'valid', provider, latency, message: 'Cloudflare : accès à la liste Workers AI confirmé. L’exécution de modèles, le quota et la permission Write ne sont pas vérifiés.' };
    }
    if (!Array.isArray(data?.choices) || data.choices.length === 0 || data?.error) return { ok: false, status: 'unreachable', provider, latency, error: `${label} : réponse inattendue ou erreur fournisseur ; la clé n’a pas été validée.` };
    return { ok: true, status: 'valid', provider, latency, message: `${label} : authentification et réponse du modèle de test confirmées (quota utilisé).` };
  } catch {
    return { ok: false, status: 'unreachable', provider, latency: Date.now() - started, error: `${label} : connexion impossible ou délai dépassé. La clé n’a pas été validée.` };
  } finally {
    clearTimeout(timer);
  }
}
