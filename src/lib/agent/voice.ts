/** Aides vocales de l'agent (français) : compréhension oui/non et résumé court à prononcer. */

export type SpokenConfirmation = 'yes' | 'no' | 'unknown';

const norm = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

const YES = [
  /\boui\b/, /\bouais\b/, /\byes\b/, /\bok\b/, /\bokay\b/, /\bd'? ?accord\b/, /\bvas ?y\b/, /\ballez ?y\b/, /\bgo\b/, /\bconfirme\w*\b/,
  /\bvalide\w*\b/, /\bbien sur\b/, /\bparfait\b/, /\bc'? ?est bon\b/, /\bfais le\b/, /\bfaites le\b/, /\bexact\b/, /\bcertainement\b/, /\bavec plaisir\b/,
];
const NO = [
  /\bnon\b/, /\bnan\b/, /\bnope\b/, /\bjamais\b/, /\bannul\w*\b/, /\brefus\w*\b/, /\bstop\b/, /\barrete\w*\b/, /\bpas question\b/, /\bsurtout pas\b/,
  /\blaisse tomber\b/, /\bne (le )?fais pas\b/, /\bne faites pas\b/, /\bpas maintenant\b/, /\bpas du tout\b/, /\bno\b/,
];

/** Une réponse ambiguë, contradictoire ou longue vaut « unknown » : on redemande plutôt que d'agir. */
export function parseSpokenConfirmation(raw: string): SpokenConfirmation {
  const t = norm(raw);
  if (!t) return 'unknown';
  if (t.split(' ').length > 8) return 'unknown';
  const yes = YES.some((r) => r.test(t));
  const no = NO.some((r) => r.test(t));
  if (yes && no) return 'unknown';
  if (no) return 'no';
  if (yes) return 'yes';
  return 'unknown';
}

/** Phrase prononcée pour demander une confirmation. */
export function confirmationSpeech(summary: string, costEur?: number): string {
  const cost = typeof costEur === 'number' && costEur > 0 ? ` Coût estimé : ${costEur.toFixed(2).replace('.', ',')} euro.` : '';
  const s = summary.trim().replace(/[.!?]*$/, '.');
  return `${s}${cost} Dites oui pour confirmer, ou non pour annuler.`;
}

/** Résumé court pour la voix : sans markdown, sans liens, coupé en fin de phrase. */
export function toSpokenSummary(raw: string, maxChars = 320): string {
  let t = String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'un lien')
    .replace(/[`*_#>|~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= maxChars) return t;
  const cut = t.slice(0, maxChars);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  t = end > maxChars * 0.4 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…';
  return t + ' Le détail est affiché à l’écran.';
}
