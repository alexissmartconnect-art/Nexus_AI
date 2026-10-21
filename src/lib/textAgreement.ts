/**
 * A deterministic lexical-overlap heuristic for comparing answer wording.
 * It is not a correctness or truth-confidence score.
 */
const STOP_WORDS = new Set([
  'avec', 'dans', 'pour', 'sont', 'etre', 'cette', 'cela', 'comme', 'mais', 'donc', 'plus', 'moins', 'leur', 'leurs', 'nous', 'vous', 'elle', 'elles', 'ils', 'des', 'les', 'une', 'est', 'que', 'qui', 'par', 'sur', 'aux', 'pas', 'fait', 'faire', 'the', 'and', 'that', 'this', 'with', 'from', 'your', 'have', 'will', 'would', 'could', 'should', 'are', 'was', 'were', 'for', 'not', 'but', 'you', 'they', 'them', 'into', 'then', 'than', 'when', 'what', 'which', 'about', 'there', 'their', 'also', 'just', 'can', 'has', 'had', 'its', 'our', 'one', 'all',
]);

function terms(text: string): Set<string> {
  return new Set(
    String(text || '')
      .normalize('NFKD')
      .toLocaleLowerCase('fr-FR')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 4 && !STOP_WORDS.has(word))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const term of a) if (b.has(term)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Returns a rounded 0-100 mean Jaccard overlap, or null if fewer than two
 * answers exist. The score measures word overlap only, never truth/quality.
 */
export function estimateLexicalAgreement(texts: string[]): number | null {
  if (texts.length < 2) return null;
  const sets = texts.map(terms);
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      sum += jaccard(sets[i], sets[j]);
      pairs++;
    }
  }
  return pairs ? Math.round((sum / pairs) * 100) : null;
}
