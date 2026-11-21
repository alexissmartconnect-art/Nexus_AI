/**
 * Détecte un refus de modèle (« je ne peux pas », « as an AI », politique célébrité…)
 * sans confondre un dossier JSON légitime qui mentionne une personnalité publique.
 */

const REFUSAL_RE = [
  /\bje ne (peux|puis) pas\b/i,
  /\bje ne suis pas (en mesure|autoris)/i,
  /\bdésolé[e]?,?\s+je (ne )?(peux|puis) pas\b/i,
  /\bi can['’]?t\b/i,
  /\bi cannot\b/i,
  /\bi['’]?m unable\b/i,
  /\bas an ai\b/i,
  /\ben tant qu['’]ia\b/i,
  /\bje (ne )?suis (pas )?(qu['’])?une? ia\b/i,
  /\bagainst (my|our|the) (safety )?((guidelines?|policies|policy))\b/i,
  /\bpolitique(s)? (d['’]utilisation|de (contenu|sécurité)|interne)\b/i,
  /\bi('m| am) (not )?allowed\b/i,
  /\bi must (decline|refuse)\b/i,
  /\bje dois (refuser|décliner)\b/i,
  /\b(cannot|can't|won't|will not|refuse[sd]?)\b[\s\S]{0,80}\b(celebrities|celebrity|public figure|real person|personne réelle|célébrité|personnalité publique)\b/i,
  /\b(célébrité|personnalité publique|personne réelle|celebrity|public figure)\b[\s\S]{0,80}\b(je ne (peux|puis) pas|i can['’]?t|i cannot|refus|not allowed|pas le droit)\b/i,
  /\bje ne (peux|puis) pas (créer|fournir|générer|établir|produire)\b/i,
];

export function looksLikeStructuredWildcard(text: string): boolean {
  const t = text || '';
  return /[{[]/.test(t) && /"(status|identity|fullName|candidates|isFiction)"\s*:/.test(t);
}

export function isModelRefusal(text: string): boolean {
  const t = (text || '').trim();
  if (!t) return false;
  if (looksLikeStructuredWildcard(t)) return false;
  return REFUSAL_RE.some((re) => re.test(t));
}
