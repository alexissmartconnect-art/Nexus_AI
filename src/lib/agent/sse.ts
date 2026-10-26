/**
 * Analyseur SSE minimal et pur (testable) : alimente-le avec des morceaux de texte,
 * il renvoie les évènements JSON complets. Les commentaires (": ping") et les blocs invalides sont ignorés.
 */
export interface SseParser {
  push(chunk: string): unknown[];
}

export const MAX_SSE_BUFFER = 2_000_000;

export function createSseParser(): SseParser {
  let buf = '';
  return {
    push(chunk: string): unknown[] {
      buf += chunk.replace(/\r\n/g, '\n');
      if (buf.length > MAX_SSE_BUFFER) {
        buf = '';
        throw new Error('Flux SSE trop volumineux.');
      }
      const out: unknown[] = [];
      let idx: number;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const block = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const data = block
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!data) continue;
        try {
          out.push(JSON.parse(data));
        } catch {
          /* bloc invalide ignoré */
        }
      }
      return out;
    },
  };
}
