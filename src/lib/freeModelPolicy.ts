/**
 * Politique « modèles gratuits fiables d'abord » pour le chat et l'analyse.
 *
 * Règles (demande explicite de l'utilisateur) :
 * - Les bascules AUTOMATIQUES n'essaient que des modèles gratuits fiables :
 *   Gemini Flash/Lite (palier gratuit AI Studio), Groq (palier gratuit),
 *   Mistral (palier gratuit), Cloudflare Workers AI, modèles OpenRouter
 *   `:free` / routeur `openrouter/free`. Pollinations n'est plus un secours silencieux (faux succès).
 * - Agnes AI n'est plus un candidat ordinaire : **secours uniquement**
 *   (en toute fin) pour le texte ; inchangé pour les images.
 * - Un modèle payant explicitement CHOISI par l'utilisateur reste essayé en
 *   premier (son choix, sa clé) — la politique ne gouverne que l'automatique.
 * - `openrouter/auto` n'est pas gratuit (il route souvent vers du payant) :
 *   il est donc exclu des bascules automatiques.
 */

export const RESCUE_PROVIDER = 'agnes';
export const FREE_OPENROUTER_MODEL = 'openrouter/free';

/** Fournisseurs avec un palier gratuit fiable pour le chat/analyse texte. */
export const FREE_RELIABLE_PROVIDERS = ['gemini', 'groq', 'mistral', 'cloudflare'] as const;

function normalize(value: string): string {
  return String(value || '').trim().toLowerCase();
}

/** Vrai pour les modèles OpenRouter réellement gratuits (`:free` ou routeur free). */
export function isFreeOpenRouterModel(model: string): boolean {
  const m = normalize(model);
  if (!m) return false;
  if (m === 'free' || m === 'openrouter/free') return true;
  if (m.includes(':free')) return true;
  return false;
}

/**
 * Vrai si le couple fournisseur/modèle peut être tenté en bascule automatique
 * sans dépenser de crédit payant.
 */
export function isFreeReliableModel(provider: string, model: string): boolean {
  const p = normalize(provider);
  const m = normalize(model);
  if (p === 'openrouter') return isFreeOpenRouterModel(m);
  if (p === 'gemini' || p === 'google') {
    // Les variantes « Pro » sont le palier coûteux (quotas gratuits minuscules,
    // facturation rapide) : exclues de l'automatique, Flash/Lite uniquement.
    return !/(^|[-/])pro([-/:]|$)/i.test(m) && !m.includes('pro-preview');
  }
  if (p === 'mistral') {
    const bare = m.replace(/^mistral\//, '');
    return !/^(mistral-large|mistral-medium|pixtral-large|magistral-medium)/i.test(bare);
  }
  return (FREE_RELIABLE_PROVIDERS as readonly string[]).includes(p);
}

export interface PolicyCandidate {
  provider: string;
  model: string;
}

/**
 * Réordonne/filtre une liste de candidats selon la politique :
 * [choix explicite éventuel] → gratuits fiables → Agnes (secours).
 * Les candidats payants non explicites sont retirés (jamais de dépense silencieuse).
 *
 * @param preserveFirst Conserver le premier candidat tel quel (modèle choisi
 *                      explicitement par l'utilisateur dans l'interface).
 */
export function applyFreeFirstPolicy<T extends PolicyCandidate>(
  candidates: T[],
  opts: { preserveFirst?: boolean } = {}
): T[] {
  if (!Array.isArray(candidates) || candidates.length === 0) return candidates ?? [];
  const [first, ...restAll] = candidates;
  const preserved = opts.preserveFirst && first ? [first] : [];
  const rest = opts.preserveFirst && first ? restAll : candidates;

  const free: T[] = [];
  const rescue: T[] = [];
  for (const c of rest) {
    const p = normalize(c.provider);
    if (p === RESCUE_PROVIDER) {
      rescue.push(c);
    } else if (isFreeReliableModel(c.provider, c.model)) {
      free.push(c);
    }
    // Sinon : candidat payant en bascule automatique → retiré.
  }
  return [...preserved, ...free, ...rescue];
}
