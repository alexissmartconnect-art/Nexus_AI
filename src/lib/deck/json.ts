/**
 * Extraction JSON tolérante pour les réponses de modèles (blocs ```json, texte autour,
 * virgules finales, guillemets typographiques, réponse tronquée). Ne fabrique jamais de contenu :
 * soit le JSON se répare mécaniquement, soit on renvoie une erreur lisible.
 */

export class JsonExtractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JsonExtractError';
  }
}

function stripFences(raw: string): string {
  let s = raw.trim();
  const fence = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  else s = s.replace(/^```(?:json|JSON)?/, '').replace(/```\s*$/, '').trim();
  return s;
}

/** Premier objet/tableau JSON équilibré (en ignorant les chaînes). Renvoie aussi si la fin manque. */
function sliceBalanced(s: string): { text: string; truncated: boolean } | null {
  const start = s.search(/[\[{]/);
  if (start < 0) return null;
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c === '{' ? '}' : ']');
    else if (c === '}' || c === ']') {
      stack.pop();
      if (stack.length === 0) return { text: s.slice(start, i + 1), truncated: false };
    }
  }
  // Réponse coupée : on ferme proprement ce qui est ouvert.
  let out = s.slice(start);
  if (inStr) out += '"';
  out = out.replace(/,\s*$/, '').replace(/,\s*"[^"]*"\s*:\s*$/, '').replace(/"[^"]*"\s*:\s*$/, '');
  return { text: out + stack.reverse().join(''), truncated: true };
}

function cleanup(s: string): string {
  return s
    .replace(/^\uFEFF/, '')
    .replace(/\/\/[^\n"]*$/gm, (m) => (m.includes(':') && m.includes('http') ? m : ''))
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/[\u201C\u201D]/g, '"');
}

export interface ExtractResult<T = unknown> {
  value: T;
  repaired: boolean;
  truncated: boolean;
}

export function extractJson<T = unknown>(raw: string): ExtractResult<T> {
  if (typeof raw !== 'string' || !raw.trim()) throw new JsonExtractError('Réponse vide du modèle.');
  const stripped = stripFences(raw);
  const sliced = sliceBalanced(stripped);
  if (!sliced) throw new JsonExtractError('Aucun JSON trouvé dans la réponse du modèle.');
  try {
    return { value: JSON.parse(sliced.text) as T, repaired: false, truncated: sliced.truncated };
  } catch {
    /* tentative de réparation mécanique ci-dessous */
  }
  const fixed = cleanup(sliced.text);
  try {
    return { value: JSON.parse(fixed) as T, repaired: true, truncated: sliced.truncated };
  } catch (e) {
    throw new JsonExtractError(`JSON invalide : ${(e as Error).message}`);
  }
}
