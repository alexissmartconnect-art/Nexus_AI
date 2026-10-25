/**
 * Modèles Anthropic : source unique côté client ET serveur.
 * Vérifié le 25/10/2026 sur https://docs.anthropic.com/en/docs/about-claude/model-deprecations
 *  - claude-3-7-sonnet-20250219, claude-3-5-sonnet-*, claude-3-5-haiku-20241022, claude-3-haiku-*,
 *    claude-3-opus-*, claude-sonnet-4-20250514, claude-opus-4-20250514, claude-opus-4-1-* : RETIRÉS
 *    (toute requête échoue en « model not found »).
 *  - Actuels : claude-sonnet-5-5, claude-haiku-5-5, claude-opus-5-5, claude-fable-5-1.
 *  - claude-sonnet-4-5-20250929 : déprécié, retrait le 30/11/2026.
 */
export const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';
export const ANTHROPIC_FAST_MODEL = 'claude-haiku-5-5';
export const ANTHROPIC_OPUS_MODEL = 'claude-opus-5-5';

const RETIRED_PATTERNS = [
  /^claude-(instant|1|2)([-.]|$)/,
  /^claude-3([-.]|$)/, // 3, 3-5, 3-7, 3.5, 3.7 : sonnet / haiku / opus
  /^claude-(sonnet|opus)-4(-0)?(-20250514)?$/,
  /^claude-opus-4-1/,
];

export function isRetiredAnthropicModel(model: string): boolean {
  const m = model.trim().toLowerCase().replace(/^anthropic\//, '');
  return RETIRED_PATTERNS.some((re) => re.test(m));
}

/**
 * Traduit un identifiant (alias UI, ancien identifiant retiré, vide) vers un modèle Anthropic
 * encore servi. Un identifiant actuel ou inconnu est renvoyé tel quel : le fournisseur reste juge.
 */
export function resolveAnthropicModel(model?: string | null): string {
  const raw = (model ?? '').trim().replace(/^anthropic\//i, '');
  if (!raw) return ANTHROPIC_DEFAULT_MODEL;
  const m = raw.toLowerCase();
  if (isRetiredPatternOrBareAlias(m)) {
    if (m.includes('haiku')) return ANTHROPIC_FAST_MODEL;
    if (m.includes('opus')) return 'claude-opus-4-8';
    return ANTHROPIC_DEFAULT_MODEL;
  }
  return raw;
}

function isRetiredPatternOrBareAlias(m: string): boolean {
  if (RETIRED_PATTERNS.some((re) => re.test(m))) return true;
  // alias nus de l'ancienne UI
  return m === 'haiku' || m === 'sonnet' || m === 'opus' || m === '3.5' || m === '3.7';
}

/**
 * Les modèles Claude 4.7+ / 5.x refusent (HTTP 400) les paramètres d'échantillonnage
 * (temperature, top_p, top_k) : on ne les envoie pas.
 */
export function anthropicRejectsSamplingParams(model: string): boolean {
  const m = model.trim().toLowerCase();
  return /^claude-(sonnet|opus|haiku|fable|mythos)-5/.test(m) || /^claude-opus-4-(7|8)/.test(m);
}
