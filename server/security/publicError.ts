import { redactSecrets, scrubInternals } from './redact';

/**
 * Messages d'erreur destinés au navigateur.
 *
 * Une exception interne (réseau, système de fichiers, bug de code) ne doit jamais parvenir au client telle quelle :
 * elle révèle des chemins, des adresses internes ou la structure du code. Cette fonction ne laisse passer que les
 * messages « rédigés pour l'utilisateur » (erreurs applicatives, refus de fournisseur) après masquage des secrets ;
 * tout le reste est remplacé par un message français générique. Le détail va dans le journal serveur (masqué).
 */
const MAX_PUBLIC_LENGTH = 300;
const BUILTIN_ERRORS = new Set(['TypeError', 'ReferenceError', 'SyntaxError', 'RangeError', 'EvalError', 'URIError', 'AggregateError']);
const INTERNAL_PATTERNS: RegExp[] = [
  /\b(?:ECONN\w+|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|ENOENT|EACCES|EPERM|EEXIST|EISDIR|ENOTDIR|EMFILE|ENOSPC|EADDR\w+|EHOST\w+|ENET\w+)\b/,
  /getaddrinfo|socket hang up|fetch failed|self[- ]signed|unable to verify|certificate|\bTLS\b|\bSSL\b/i,
  /\n\s*at\s|\bat\s+\S+\s+\(|\.(?:ts|js|mjs|cjs|tsx):\d+/,
  /(?:^|[\s"'(=])(?:\/|[A-Za-z]:\\)(?:[\w.@-]+[\\/])+[\w.@-]*/,
  /node_modules|node:internal|\blocalhost\b/i,
  /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b|\[[0-9a-f:]{3,}\](?::\d+)?/i,
  /Cannot read propert|is not a function|is not defined|is not iterable|undefined|\bnull\b.*\b(?:reading|property)|Unexpected token|in JSON at position|Unexpected end of JSON|Converting circular/i,
  /\b(?:SELECT|INSERT|UPDATE|DELETE)\b.+\b(?:FROM|INTO|SET)\b/i,
  /\bFirebase(?:Error)?:|\bPERMISSION_DENIED\b|\bgrpc\b|\bUNAVAILABLE\b/i,
];

function isInternalMessage(message: string): boolean {
  if (message.length > MAX_PUBLIC_LENGTH || message.includes('\n')) return true;
  return INTERNAL_PATTERNS.some((re) => re.test(message));
}

/** Exception interne (TypeError, erreur système, chemin, pile…) ? */
export function isInternalError(err: unknown): boolean {
  if (!(err instanceof Error)) return true;
  if (BUILTIN_ERRORS.has(err.name)) return true;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && /^E[A-Z0-9_]+$/.test(code)) return true;
  return isInternalMessage(err.message || '');
}

export function safeErrorMessage(err: unknown, fallback = 'Erreur interne du serveur. Réessayez dans un instant.'): string {
  if (isInternalError(err)) return fallback;
  const text = scrubInternals(redactSecrets((err as Error).message || '')).trim();
  return text || fallback;
}

/** Message renvoyé par un fournisseur tiers : secrets masqués, chemins retirés, longueur bornée. */
export function safeUpstreamMessage(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  const cleaned = scrubInternals(redactSecrets(raw)).replace(/\s+/g, ' ').trim();
  return (cleaned || fallback).slice(0, MAX_PUBLIC_LENGTH);
}

/** Journal serveur : détail complet mais masqué (pas de clé, pas de jeton). */
export function logServerError(tag: string, err: unknown): void {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`${tag} ${redactSecrets(text).slice(0, 600)}`);
}
