/**
 * Vérifie que les modèles CODÉS EN DUR existent encore chez chaque fournisseur (GET /models réel) et signale :
 *   - manquants (retirés / renommés / jamais existé) ;
 *   - successeurs proposés (même logique que le basculement automatique de l'orchestrateur) ;
 *   - nouveaux modèles de la même famille non référencés.
 *
 * Usage :  npx tsx scripts/verify-model-catalogs.ts [--env-file chemin] [--strict] [--json]
 *   - Les clés sont lues dans l'environnement (OPENAI_API_KEY, GROQ_API_KEY, …) ou dans --env-file ; jamais affichées.
 *   - Chaque clé n'est envoyée qu'à l'hôte du fournisseur correspondant (hôtes de src/lib/providerUrls.ts), cache: 'no-store'.
 *   - --strict : code de sortie 1 si un modèle codé en dur est absent d'un catalogue interrogé avec succès.
 * Fournisseur sans clé : « non vérifié » (jamais compté comme un échec).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bareModelId, scanHardcodedModelIds } from './lib/modelIdScan';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
import { modelsRequestFor, parseModelIds, isCatalogProvider, type CatalogProvider } from '../server/ai/liveCatalog';
import { HF_DEFAULT_MODEL } from '../server/ai/huggingfaceCatalog';
import { META_DEFAULT_MODEL } from '../server/ai/metaCatalog';
import { findSuccessor } from '../server/ai/modelSuccessor';
import { VERIFIED_MODELS } from '../server/config/models';
import { DEAD_MODEL_REDIRECTS, OPENROUTER_DEEPSEEK_FLASH, OPENROUTER_DEEPSEEK_PRO, OPENROUTER_KIMI, OPENROUTER_KIMI_LATEST, MODEL_DEFAULTS, TASK_CHAINS } from '../src/lib/modelDefaults';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_FAST_MODEL, ANTHROPIC_OPUS_MODEL } from '../src/lib/anthropicModels';

const ENV_KEYS: Record<CatalogProvider, string[]> = {
  openrouter: ['OPENROUTER_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  groq: ['GROQ_API_KEY'],
  mistral: ['MISTRAL_API_KEY'],
  deepseek: ['DEEPSEEK_API_KEY'],
  qwen: ['QWEN_API_KEY', 'DASHSCOPE_API_KEY'],
  agnes: ['AGNES_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GEMINI_API_KEY_PASTED', 'GOOGLE_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  huggingface: ['HF_TOKEN', 'HUGGINGFACE_API_KEY'],
  meta: ['META_API_KEY'],
};

function flatten(o: unknown, out: string[] = []): string[] {
  if (typeof o === 'string') out.push(o);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) flatten(v, out);
  return out;
}

/** Modèles codés en dur par fournisseur (dédupliqués). Les identifiants OpenRouter sont des slugs « vendeur/modèle ». */
export function hardcodedModels(): Record<CatalogProvider, string[]> {
  const V = VERIFIED_MODELS;
  const chain = (p: string) => Object.values(TASK_CHAINS).flat().filter((c) => c.provider === p).map((c) => c.model);
  const redirectTargets = (re: RegExp) => Object.values(DEAD_MODEL_REDIRECTS).filter((m) => re.test(m));
  const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
  return {
    gemini: uniq([...flatten(V.gemini), MODEL_DEFAULTS.live, MODEL_DEFAULTS.tts, ...chain('gemini')]),
    anthropic: uniq([ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_FAST_MODEL, ANTHROPIC_OPUS_MODEL]),
    huggingface: [HF_DEFAULT_MODEL],
    meta: [META_DEFAULT_MODEL],
    openai: uniq(flatten(V.openai)),
    deepseek: uniq(flatten(V.deepseek)),
    mistral: uniq(flatten(V.mistral)),
    groq: uniq([...flatten(V.groq), ...chain('groq')]),
    qwen: uniq(flatten(V.qwen)),
    agnes: uniq([...flatten(V.agnes), ...chain('agnes')]),
    openrouter: uniq([
      ...Object.values(V.openrouter.aliases),
      ...chain('openrouter'),
      OPENROUTER_DEEPSEEK_FLASH,
      OPENROUTER_DEEPSEEK_PRO,
      OPENROUTER_KIMI,
      OPENROUTER_KIMI_LATEST,
      // Cibles de redirection OpenRouter (préfixe de routage « openrouter/ » retiré ; groq/, agnes/, mistral/ = API directes).
      ...redirectTargets(/^(openrouter\/)?[a-z0-9-]+\/[a-z0-9.:-]+$/i)
        .map((m) => m.replace(/^openrouter\//, ''))
        .filter((m) => !/^(groq|agnes|mistral|models|gemini|dashscope)\//.test(m)),
    ]).filter((m) => m.includes('/')),
  };
}

function loadEnvFile(path: string): void {
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

interface Row {
  provider: string;
  hardcoded: number;
  inApi: number | null;
  missing: string[];
  successors: Record<string, string>;
  status: 'à jour' | 'obsolète' | 'non vérifié' | 'erreur';
  note?: string;
}

async function main() {
  const argv = process.argv.slice(2);
  const envIdx = argv.indexOf('--env-file');
  if (envIdx >= 0 && argv[envIdx + 1]) loadEnvFile(argv[envIdx + 1]);
  const strict = argv.includes('--strict');
  const asJson = argv.includes('--json');
  const hard = hardcodedModels();
  const rows: Row[] = [];
  const liveUnion = new Set<string>();

  for (const provider of Object.keys(hard) as CatalogProvider[]) {
    if (!isCatalogProvider(provider)) continue;
    const list = hard[provider];
    const keyName = ENV_KEYS[provider].find((k) => process.env[k]);
    if (!keyName) {
      rows.push({ provider, hardcoded: list.length, inApi: null, missing: [], successors: {}, status: 'non vérifié', note: 'aucune clé' });
      continue;
    }
    const req = modelsRequestFor({ provider, apiKey: process.env[keyName] as string });
    if (!req) {
      rows.push({ provider, hardcoded: list.length, inApi: null, missing: [], successors: {}, status: 'non vérifié', note: 'région sans hôte' });
      continue;
    }
    try {
      const res = await fetch(req.url, { headers: req.headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
      if (!res.ok) {
        rows.push({ provider, hardcoded: list.length, inApi: null, missing: [], successors: {}, status: 'erreur', note: `HTTP ${res.status} (clé refusée ou hôte différent)` });
        continue;
      }
      const ids = parseModelIds(provider, await res.json());
      if (provider === 'openrouter') {
        // La liste authentifiée est filtrée par les préférences du compte : on y ajoute le catalogue public complet.
        const pub = await fetch('https://openrouter.ai/api/v1/models', { cache: 'no-store', signal: AbortSignal.timeout(20_000) }).catch(() => null);
        if (pub?.ok) for (const id of parseModelIds('openrouter', await pub.json())) if (!ids.includes(id)) ids.push(id);
      }
      const have = new Set(ids);
      for (const id of ids) { liveUnion.add(id); liveUnion.add(id.replace(/^models\//, '')); }
      const missing = list.filter((m) => !have.has(m) && !have.has(m.replace(/^models\//, '')));
      const successors: Record<string, string> = {};
      for (const m of missing) {
        const s = findSuccessor(m, ids);
        if (s) successors[m] = s.model;
      }
      rows.push({ provider, hardcoded: list.length, inApi: ids.length, missing, successors, status: missing.length ? 'obsolète' : 'à jour' });
    } catch (e) {
      rows.push({ provider, hardcoded: list.length, inApi: null, missing: [], successors: {}, status: 'erreur', note: e instanceof Error ? e.name : 'erreur réseau' });
    }
  }

  if (asJson) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    console.log('fournisseur | codés en dur | présents dans l\'API | manquants (→ successeur) | statut');
    for (const r of rows) {
      const miss = r.missing.map((m) => (r.successors[m] ? `${m} → ${r.successors[m]}` : m)).join(', ') || '—';
      console.log(`${r.provider} | ${r.hardcoded} | ${r.inApi ?? '?'} | ${miss} | ${r.status}${r.note ? ` (${r.note})` : ''}`);
    }
  }
  // Littéraux codés en dur partout dans le code (pas seulement les tables par défaut).
  const literalHits = scanHardcodedModelIds(ROOT);
  if (liveUnion.size) {
    const absent = [...new Set(literalHits.map((h) => h.id))].filter((id) => !liveUnion.has(id) && !liveUnion.has(bareModelId(id)));
    console.log(`\nlittéraux de modèle absents des catalogues vérifiés (${absent.length}) : ${absent.join(', ') || '—'}`);
  }
  if (argv.includes('--write-snapshot')) {
    if (!liveUnion.size) { console.error('aucun catalogue joignable : snapshot inchangé'); process.exit(2); }
    const snapPath = join(ROOT, 'src/data/modelCatalogSnapshot.json');
    const prev = existsSync(snapPath) ? JSON.parse(readFileSync(snapPath, 'utf8')) : {};
    const verified = new Set<string>();
    for (const h of literalHits) {
      if (liveUnion.has(h.id)) verified.add(h.id);
      if (liveUnion.has(bareModelId(h.id))) verified.add(bareModelId(h.id));
    }
    const next = { ...prev, verifiedAt: new Date().toISOString().slice(0, 10), verifiedProviders: rows.filter((r) => r.inApi).map((r) => r.provider), live: [...verified].sort() };
    writeFileSync(snapPath, JSON.stringify(next, null, 2) + '\n');
    console.log(`snapshot écrit : ${snapPath} (${verified.size} identifiants vivants)`);
  }
  if (strict && rows.some((r) => r.status === 'obsolète')) process.exit(1);
}

if (process.argv[1] && /verify-model-catalogs/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : 'échec');
    process.exit(2);
  });
}
