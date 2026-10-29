/**
 * Repère les identifiants de modèle CODÉS EN DUR dans le code (src/, server/, server.ts).
 * Partagé par le garde-fou tests/modelIdsGuard.test.ts et par scripts/verify-model-catalogs.ts --write-snapshot.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Fichiers qui contiennent VOLONTAIREMENT des modèles retirés (tables de redirection / motifs de retrait). */
export const REDIRECT_TABLE_FILES = new Set([
  'src/lib/modelDefaults.ts',
  'server/config/models.ts',
  'src/lib/anthropicModels.ts',
  'src/data/modelCatalogSnapshot.json',
  'server/ai/adapters/gemini.ts', // LEGACY_MODEL_FALLBACKS
]);

const ROUTING_PREFIX = /^(groq|openrouter|agnes|mistral|dashscope|gemini|models)[/:]/;
const FAMILY = '(?:gemini|gemma|gpt|o[1-4]|claude|llama|meta-llama|mixtral|qwen|qwq|deepseek|mistral|codestral|ministral|pixtral|devstral|agnes|kimi|moonshotai|grok|nemotron|glm|whisper)';
const ID_RE = new RegExp(`['"\`]((?:[a-z0-9-]+/)?(?:[a-z0-9-]+/)?${FAMILY}[a-z0-9.:-]*)['"\`]`, 'g');

/** Identifiant sans préfixe de routage interne (« groq/ », « openrouter/vendeur/ » → « vendeur/ »). */
export function bareModelId(id: string): string {
  let m = id.trim();
  while (ROUTING_PREFIX.test(m)) {
    const next = m.replace(ROUTING_PREFIX, '');
    if (next === m) break;
    m = next;
  }
  return m;
}

export interface Hit { id: string; file: string; line: number }

function walk(dir: string, out: string[]): void {
  for (const e of readdirSync(dir)) {
    const f = join(dir, e);
    if (e === 'node_modules' || e.startsWith('.')) continue;
    if (statSync(f).isDirectory()) walk(f, out);
    else if (/\.(ts|tsx|json)$/.test(e)) out.push(f);
  }
}

/** Ne garde que les littéraux qui ont la forme d'un modèle versionné (chiffre présent, pas d'espace / extension). */
export function looksLikeModelId(s: string): boolean {
  if (!/\d/.test(s)) return false;
  if (/\.(mp4|png|json|ts|com|space|ai)$/.test(s)) return false;
  if (/[-/]$/.test(s)) return false;
  return true;
}

export function scanHardcodedModelIds(root: string): Hit[] {
  const files: string[] = [];
  for (const d of ['src', 'server']) walk(join(root, d), files);
  files.push(join(root, 'server.ts'));
  const hits: Hit[] = [];
  for (const f of files) {
    const rel = relative(root, f).replace(/\\/g, '/');
    if (REDIRECT_TABLE_FILES.has(rel)) continue;
    const lines = readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      // Ligne d'alias/normalisation d'anciens noms : marquée explicitement, jamais envoyée telle quelle.
      if (l.includes('model-guard:legacy-alias')) return;
      for (const m of l.matchAll(ID_RE)) if (looksLikeModelId(m[1])) hits.push({ id: m[1], file: rel, line: i + 1 });
    });
  }
  return hits;
}
