/**
 * Source unique des modèles par défaut et des chaînes de repli, PAR TÂCHE.
 * Module pur (aucune dépendance) : utilisé par le client ET par le serveur.
 *
 * Choix issus des tests réels du 25/10/2026 (rapport nexus-tests-report.md) :
 * - gemini-3.5-flash (~1,6 s) et gemini-3.5-flash-lite (~0,6 s) répondent ; les défauts précédents
 *   gemini-3.8-flash / gemini-3.7-flash / gemini-3.1-flash-lite expiraient (timeout 40-45 s, 503).
 * - Groq : seuls openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b répondent
 *   (llama-3.3-70b-versatile, llama-3.1-8b-instant → 404, mixtral → décommissionné).
 * - Agnes : agnes-2.5-flash et agnes-3.0-flash répondent ; agnes-2.0-flash / 1.5-flash → 500.
 * - Aucun modèle retiré ne doit être appelé : on le redirige AVANT l'appel réseau (DEAD_MODEL_REDIRECTS).
 */

export type TaskKind = 'chat' | 'notes' | 'webStudio' | 'stt' | 'orbChat' | 'image';
export type ChainProvider = 'gemini' | 'groq' | 'openrouter' | 'agnes' | 'mistral' | 'qwen';

export interface ChainEntry {
  provider: ChainProvider;
  /** Identifiant tel qu'attendu par l'API du fournisseur (sans préfixe de routage « groq/ »). */
  model: string;
}

/** Défaut du chat (choix d'Alex, 30/11/2026) : modèle Flash recommandé par Google, réfléchit avant de répondre (~3 s). */
export const GEMINI_FLASH = 'gemini-3.8-flash';
/** Repli rapide (~1 s, même prix) juste derrière GEMINI_FLASH dans la chaîne du chat. */
export const GEMINI_FLASH_FAST = 'gemini-3.5-flash';
export const GEMINI_FLASH_LITE = 'gemini-3.5-flash-lite';
export const GEMINI_FLASH_PREVIEW = 'gemini-3-flash-preview';
export const GROQ_GPT_OSS_120B = 'openai/gpt-oss-120b';
export const GROQ_GPT_OSS_20B = 'openai/gpt-oss-20b';
export const GROQ_WHISPER = 'whisper-large-v3-turbo';
export const OPENROUTER_FALLBACK = 'openai/gpt-4o-mini';
export const AGNES_FLASH = 'agnes-3.0-flash';
/** Cloudflare Workers AI : Llama 3.1 8B fp8-fast (l'ancien @cf/meta/llama-3.1-8b-instruct a été retiré, HTTP 410). */
export const CLOUDFLARE_LLAMA_8B = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';

/**
 * DeepSeek / Kimi via OpenRouter (relevé réel GET /api/v1/models + appels de test du 27/10/2026,
 * data_collection=deny + zdr=true acceptés). Aucun de ces modèles n'a de variante « :free » :
 * ils sont PAYANTS (très bon marché) et ne sont donc utilisés que choisis explicitement ou en secours
 * d'un DeepSeek direct indisponible, jamais dans la cascade gratuite.
 */
export const OPENROUTER_DEEPSEEK_FLASH = 'deepseek/deepseek-v4.1-flash'; // 0,02 $ / 1,00 $ par M — équivalent de `deepseek-flash` (V4.1-Flash)
export const OPENROUTER_DEEPSEEK_PRO = 'deepseek/deepseek-v4-pro'; // 0,90 $ / 1,50 $ par M — équivalent de `deepseek-v4-pro`
export const OPENROUTER_KIMI = 'moonshotai/kimi-k2.5'; // 0,50 $ / 2,50 $ par M, 262K de contexte, outils + JSON
export const OPENROUTER_KIMI_LATEST = 'moonshotai/kimi-k3'; // 0,18 $ / 11,50 $ par M, 1M de contexte

/** DeepSeek direct : noms officiels actuels (api-docs.deepseek.com/quick_start/pricing, GET /models du 27/10/2026). */
export const DEEPSEEK_DIRECT_FLASH = 'deepseek-flash';
export const DEEPSEEK_DIRECT_PRO = 'deepseek-v4-pro';

/**
 * Ancien nom DeepSeek direct → nom officiel actuel. `deepseek-chat` / `deepseek-reasoner` ne figurent plus ni dans
 * la page officielle des modèles ni dans GET /models ; `deepseek-v4-flash(-vision-exp)` sont des alias retirés
 * servis par deepseek-flash. Un nom inconnu est renvoyé tel quel (jamais de réécriture hasardeuse).
 */
export function normalizeDeepseekDirectModel(model: string | undefined | null): string {
  const raw = String(model ?? '').trim().replace(/^deepseek\//i, '');
  if (!raw) return DEEPSEEK_DIRECT_FLASH;
  const m = raw.toLowerCase();
  if (m === 'deepseek-chat' || m === 'deepseek-reasoner' || m === 'deepseek-v4-flash' || m === 'deepseek-v4-flash-vision-exp') return DEEPSEEK_DIRECT_FLASH;
  return raw;
}

/**
 * Équivalent OpenRouter d'un modèle DeepSeek direct (pour la bascule quand le DeepSeek direct n'a pas de clé, répond 401 ou 402).
 * Renvoie toujours un identifiant OpenRouter (`deepseek/…`).
 */
export function deepseekDirectToOpenRouter(model: string | undefined | null): string {
  const direct = normalizeDeepseekDirectModel(model);
  if (direct === DEEPSEEK_DIRECT_FLASH) return OPENROUTER_DEEPSEEK_FLASH;
  if (direct === DEEPSEEK_DIRECT_PRO) return OPENROUTER_DEEPSEEK_PRO;
  return `deepseek/${direct}`;
}

/** Modèles « à raisonnement » d'OpenRouter : ils consomment des jetons de réflexion avant de répondre. */
export function isOpenRouterReasoningFamily(model: string | undefined | null): boolean {
  return /^(deepseek|moonshotai)\//i.test(String(model ?? '').trim());
}
export const AGNES_IMAGE_PRIMARY = 'agnes-image-2.0-flash';
export const AGNES_IMAGE_SECONDARY = 'agnes-image-2.1-flash';

/** Chaînes de repli par tâche (ordre de tentative). */
export const TASK_CHAINS: Record<TaskKind, ChainEntry[]> = {
  chat: [
    { provider: 'gemini', model: GEMINI_FLASH },
    { provider: 'gemini', model: GEMINI_FLASH_FAST },
    { provider: 'gemini', model: GEMINI_FLASH_LITE },
    { provider: 'groq', model: GROQ_GPT_OSS_120B },
    { provider: 'openrouter', model: OPENROUTER_FALLBACK },
    { provider: 'agnes', model: AGNES_FLASH },
  ],
  notes: [
    { provider: 'gemini', model: GEMINI_FLASH_LITE },
    { provider: 'gemini', model: GEMINI_FLASH_FAST },
    { provider: 'groq', model: GROQ_GPT_OSS_120B },
  ],
  webStudio: [
    { provider: 'gemini', model: GEMINI_FLASH_LITE },
    { provider: 'gemini', model: GEMINI_FLASH_PREVIEW },
  ],
  // STT : le repli Groq est un modèle Whisper (endpoint audio), jamais un modèle de chat.
  stt: [
    { provider: 'gemini', model: GEMINI_FLASH_LITE },
    { provider: 'groq', model: GROQ_WHISPER },
  ],
  orbChat: [
    { provider: 'gemini', model: GEMINI_FLASH_LITE },
    { provider: 'groq', model: GROQ_GPT_OSS_120B },
  ],
  // Images : Agnes d'abord (quota image Gemini épuisé lors des tests).
  image: [
    { provider: 'agnes', model: AGNES_IMAGE_PRIMARY },
    { provider: 'agnes', model: AGNES_IMAGE_SECONDARY },
  ],
};

export const MODEL_DEFAULTS = {
  chat: GEMINI_FLASH,
  notes: GEMINI_FLASH_LITE,
  webStudio: GEMINI_FLASH_LITE,
  stt: GEMINI_FLASH_LITE,
  orbChat: GEMINI_FLASH_LITE,
  live: 'gemini-4-live',
  tts: 'gemini-3.8-flash-lite-tts',
  image: AGNES_IMAGE_PRIMARY,
} as const;

/**
 * Modèles morts ou inutilisables constatés → remplaçant vivant.
 * Les clés sont en minuscules. Ni 404, ni timeout systématique ne doivent être tentés.
 */
export const DEAD_MODEL_REDIRECTS: Record<string, string> = {
  // Gemini 3.8 Flash / 3.7 Flash / 3.1 Flash-Lite : de nouveau en service (appels réels du 30/11/2026, 200 en 0,8-3 s ;
  // Google recommande gemini-3.8-flash). Ils ne sont donc plus redirigés.
  // Gemini 2.x : arrêtés (404 « no longer available »)
  'gemini-2.0-flash': GEMINI_FLASH,
  'gemini-2.0-flash-001': GEMINI_FLASH,
  'gemini-2.0-flash-lite': GEMINI_FLASH_LITE,
  'gemini-2.0-flash-lite-001': GEMINI_FLASH_LITE,
  'gemini-2.5-flash': GEMINI_FLASH,
  'gemini-2.5-flash-lite': GEMINI_FLASH_LITE,
  'gemini-2.5-pro': 'gemini-3.1-pro-preview',
  // Groq : modèles retirés (404 / décommissionnés)
  'llama-3.3-70b-versatile': GROQ_GPT_OSS_120B,
  'llama-3.1-8b-instant': GROQ_GPT_OSS_20B,
  'mixtral-8x7b-32768': GROQ_GPT_OSS_20B,
  'groq/llama-3.3-70b-versatile': `groq/${GROQ_GPT_OSS_120B}`,
  'groq/llama-3.1-8b-instant': `groq/${GROQ_GPT_OSS_20B}`,
  'groq/mixtral-8x7b-32768': `groq/${GROQ_GPT_OSS_20B}`,
  // OpenRouter : slugs morts (404)
  'meta-llama/llama-3.3-70b-instruct:free': 'openrouter/free',
  'openrouter/meta-llama/llama-3.3-70b-instruct:free': 'openrouter/free',
  'anthropic/claude-3.7-sonnet': 'anthropic/claude-sonnet-4.5',
  'openrouter/anthropic/claude-3.7-sonnet': 'openrouter/anthropic/claude-sonnet-4.5',
  'deepseek/deepseek-r1': 'deepseek/deepseek-chat',
  'openrouter/deepseek/deepseek-r1': 'openrouter/deepseek/deepseek-chat',
  'qwen/qwen3.8-27b:free': 'openrouter/free', // absent du catalogue OpenRouter au 26/10/2026
  'openrouter/qwen/qwen3.8-27b:free': 'openrouter/free',
  'anthropic/claude-3.5-haiku': 'anthropic/claude-haiku-4.5',
  'openrouter/anthropic/claude-3.5-haiku': 'openrouter/anthropic/claude-haiku-4.5',
  // OpenAI / Qwen : retirés (404 model_not_found, vérifiés le 26/10/2026)
  'o1-mini': 'gpt-5-mini', // o4-mini aussi absent de GET /models OpenAI au 01/12/2026
  'openai/o1-mini': 'openai/gpt-5-mini',
  'openrouter/openai/o1-mini': 'openrouter/openai/gpt-5-mini',
  'qwen-vl-max': 'qwen3-vl-plus',
  'mistralai/mistral-large-2411': 'mistralai/mistral-large-4-0',
  'openrouter/mistralai/mistral-large-2411': 'openrouter/mistralai/mistral-large-4-0',
  // Relevé GET /models du 29/10/2026 : absents des catalogues
  'codestral-2501': 'codestral-latest',
  'mistral/codestral-2501': 'mistral/codestral-latest',
  'mistralai/codestral-2501': 'mistralai/codestral-2508',
  'openrouter/mistralai/codestral-2501': 'openrouter/mistralai/codestral-2508',
  'openrouter/nvidia/nemotron-3-nano-omni:free': 'openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'nvidia/nemotron-3-nano-omni:free': 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'anthropic/claude-3.5-sonnet': 'anthropic/claude-sonnet-5.5',
  'openrouter/anthropic/claude-3.5-sonnet': 'openrouter/anthropic/claude-sonnet-5.5',
  // o3-mini et o4-mini absents de GET /models OpenAI au 01/12/2026.
  // GPT-5 Nano (0,05 $/0,40 $) et GPT-5 Mini (0,25 $/2,00 $) : encore au catalogue, moins chers que leurs successeurs officiels (retraite le 11/12/2026 : gpt-6-luna / gpt-6.1-terra).
  'o3-mini': 'gpt-5-nano',
  'openai/o3-mini': 'openai/gpt-5-nano',
  'openrouter/openai/o3-mini': 'openrouter/openai/gpt-5-nano',
  'o4-mini': 'gpt-5-mini',
  'openai/o4-mini': 'openai/gpt-5-mini',
  'openrouter/openai/o4-mini': 'openrouter/openai/gpt-5-mini',
  'openai/o3': 'openai/gpt-5-nano',
  'openrouter/openai/o3': 'openrouter/openai/gpt-5-nano',
  'mistralai/mistral-small-24b-instruct-2501:free': 'google/gemma-4-26b-a4b-it:free',
  'openrouter/mistralai/mistral-small-24b-instruct-2501:free': 'openrouter/google/gemma-4-26b-a4b-it:free',
  'qwen-turbo': 'qwen-flash',
  'agnes-2.5-pro': AGNES_FLASH,
  'agnes/agnes-2.5-pro': `agnes/${AGNES_FLASH}`,
  // Agnes : modèles en erreur 500 get_channel_failed
  'agnes-2.0-flash': AGNES_FLASH,
  'agnes-1.5-flash': AGNES_FLASH,
  'agnes/agnes-2.0-flash': `agnes/${AGNES_FLASH}`,
  'agnes/agnes-1.5-flash': `agnes/${AGNES_FLASH}`,
  // Cloudflare : Llama 3.1 8B instruct retiré (HTTP 410, dépréciation 2026-05-30 / catalogue 2026-11-20).
  '@cf/meta/llama-3.1-8b-instruct': CLOUDFLARE_LLAMA_8B,
};

/** Remplace un modèle mort par son remplaçant vivant. Renvoie l'entrée telle quelle sinon. */
export function redirectDeadModel(model: string | undefined | null): string {
  const raw = String(model ?? '').trim();
  if (!raw) return raw;
  return DEAD_MODEL_REDIRECTS[raw.toLowerCase()] ?? raw;
}

export function isDeadModel(model: string | undefined | null): boolean {
  const raw = String(model ?? '').trim().toLowerCase();
  return raw !== '' && Object.prototype.hasOwnProperty.call(DEAD_MODEL_REDIRECTS, raw);
}

/**
 * Déduit le fournisseur d'un identifiant de modèle (préfixe de routage, sinon forme du nom).
 * Un slug OpenRouter `vendeur/modèle` (ex. openai/gpt-oss-120b) n'est PAS un modèle du fournisseur
 * « vendeur » : seuls les préfixes de routage explicites (groq/, agnes/, mistral/ …) comptent.
 * Les modèles `openai/gpt-oss-*` sont servis par Groq (ou OpenRouter via le préfixe openrouter/).
 */
export type InferredProvider =
  | 'gemini' | 'groq' | 'openrouter' | 'agnes' | 'mistral' | 'qwen'
  | 'openai' | 'anthropic' | 'deepseek' | 'venice' | 'cloudflare' | 'pollinations' | 'ifm' | 'zai' | 'meta';

export function inferProviderFromModelId(model: string | undefined | null): InferredProvider | null {
  const m = String(model ?? '').trim().toLowerCase();
  if (!m) return null;
  if (m.startsWith('openrouter/') || m === 'free' || m.includes(':free')) return 'openrouter';
  if (m.startsWith('groq/')) return 'groq';
  if (m.startsWith('agnes/') || m.startsWith('agnes-')) return 'agnes';
  if (m.startsWith('mistral/')) return 'mistral';
  if (m.startsWith('qwen/') && !m.startsWith('qwen/qwen3.8-27b')) return 'qwen';
  if (m.startsWith('dashscope/')) return 'qwen';
  if (m.startsWith('venice/') || m.includes('venice')) return 'venice';
  if (m.startsWith('deepseek/')) return 'deepseek';
  if (m.startsWith('anthropic/')) return 'anthropic';
  if (m.startsWith('google/') || m.startsWith('gemini')) return 'gemini';
  if (m.startsWith('@cf/')) return 'cloudflare';
  if (m.startsWith('ifm/') || m.includes('k2-horizon')) return 'ifm';
  if (m.startsWith('glm-') || m.startsWith('zai/')) return 'zai';
  if (m.startsWith('meta/') || /^muse-(wonder|spark|ember)-/.test(m)) return 'meta';
  if (m.startsWith('pollinations/')) return 'pollinations';
  // Modèles servis par Groq : gpt-oss, qwen3.8-27b, whisper, llama restants
  if (m.startsWith('openai/gpt-oss') || m.startsWith('qwen/qwen3.8-27b') || m.startsWith('whisper-')) return 'groq';
  // Slug « vendeur/modèle » sans préfixe de routage : passerelle OpenRouter.
  if (m.includes('/')) return 'openrouter';
  if (m.startsWith('claude')) return 'anthropic';
  if (/^(gpt-|o1|o3|o4|chatgpt)/.test(m)) return 'openai';
  if (m.startsWith('deepseek')) return 'deepseek';
  if (m.startsWith('qwen')) return 'qwen';
  if (/^(mistral|open-mistral|codestral|ministral|pixtral)/.test(m)) return 'mistral';
  return null;
}

/** Retire le préfixe de routage « groq/ » : l'API Groq attend l'identifiant nu (ex. openai/gpt-oss-120b). */
export function stripRoutingPrefix(model: string, provider: string): string {
  // `openrouter/free` et `openrouter/auto` sont de vrais identifiants OpenRouter : on les garde.
  // Un slug `openrouter/vendeur/modèle` (id du catalogue de l'app) n'est PAS valide chez OpenRouter (HTTP 400) : on retire le préfixe.
  if (provider === 'openrouter') {
    const m = model.trim();
    return /^openrouter\/.+\//i.test(m) ? m.replace(/^openrouter\//i, '') : model;
  }
  // L'identifiant officiel IFM inclut le préfixe `IFM/` (IFM/K2-Horizon-…). Le retirer donne un 404/403.
  if (provider === 'ifm') return model;
  const prefix = `${provider}/`;
  return model.toLowerCase().startsWith(prefix) ? model.slice(prefix.length) : model;
}
