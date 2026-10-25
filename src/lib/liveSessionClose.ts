/**
 * Explique la fermeture d'une session Gemini Live à partir du code/motif de fermeture réels.
 * Avant : tout `session_closed` était présenté comme « durée maximale atteinte », même pour un quota,
 * une clé refusée ou un modèle retiré — ce qui masquait la vraie cause.
 */
export interface LiveCloseInfo {
  code?: number | null;
  reason?: string | null;
}

export type LiveCloseKind = 'duration' | 'quota' | 'auth' | 'model' | 'unknown';

export function classifyLiveClose(info: LiveCloseInfo): LiveCloseKind {
  const text = String(info.reason ?? '').toLowerCase();
  if (/quota|resource[_ ]exhausted|rate limit|too many|billing|credit|429|prepay/.test(text)) return 'quota';
  if (/api key|api_key|permission|unauthenticated|unauthorized|forbidden|invalid.*key|401|403/.test(text)) return 'auth';
  if (/not found|not supported|unknown model|no longer|404|decommission/.test(text)) return 'model';
  if (/deadline|duration|time ?limit|go[_ ]?away|session.*(?:expired|limit)|max(?:imum)? .*(?:time|length)/.test(text)) return 'duration';
  return 'unknown';
}

export function describeLiveClose(info: LiveCloseInfo): string {
  const detail = String(info.reason ?? '').trim().slice(0, 200);
  const suffix = detail ? ` Détail : ${detail}` : info.code ? ` (code ${info.code})` : '';
  switch (classifyLiveClose(info)) {
    case 'duration':
      return `Session Live terminée (durée maximale atteinte). Touchez le micro pour reprendre la conversation.${suffix}`;
    case 'quota':
      return `Session Live interrompue : quota ou crédit Gemini épuisé. Réessayez dans quelques minutes ou changez de clé.${suffix}`;
    case 'auth':
      return `Session Live refusée : clé API Gemini invalide ou sans accès à la Live API. Vérifiez la clé dans le Coffre API.${suffix}`;
    case 'model':
      return `Session Live impossible : le modèle vocal n'est pas disponible pour cette clé.${suffix}`;
    default:
      return `La session Live s'est fermée sans raison indiquée par Google.${suffix} Touchez le micro pour reprendre.`;
  }
}
