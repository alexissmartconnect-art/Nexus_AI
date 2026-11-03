/**
 * Ollama LOCAL : le navigateur de l'utilisateur parle directement à SON Ollama
 * (http://127.0.0.1:11434). Rien ne transite par le serveur Hostinger (qui ne
 * peut de toute façon pas joindre le localhost de l'utilisateur) : gratuit, privé.
 *
 * Pré-requis côté utilisateur : OLLAMA_ORIGINS doit autoriser l'origine du site.
 * Safari bloque http://localhost depuis une page https (non pris en charge) ;
 * Chrome peut afficher une demande d'accès au réseau local.
 *
 * Réglage stocké par utilisateur ET par navigateur (localStorage), jamais côté serveur.
 */

export const OLLAMA_LOCAL_BASE = 'http://127.0.0.1:11434';
/** Repli : certains Ollama (Windows/WSL, IPv6) ne répondent que sur « localhost ». */
export const OLLAMA_LOCALHOST_BASE = 'http://localhost:11434';
export const OLLAMA_BASES = [OLLAMA_LOCAL_BASE, OLLAMA_LOCALHOST_BASE] as const;
/** Délai max avant la PREMIÈRE réponse d'Ollama au chat (chargement du modèle compris). */
const CHAT_CONNECT_TIMEOUT_MS = 45_000;
export const OLLAMA_SITE_ORIGIN = 'https://rosybrown-bee-361798.hostingersite.com';
export const OLLAMA_PREFIX = 'ollama/';
const DETECT_TIMEOUT_MS = 2500;
/** Une détection réussie reste valable 10 min pour le routage gratuit-d'abord. */
const DETECTION_TTL_MS = 10 * 60 * 1000;

export interface OllamaLocalPrefs {
  enabled: boolean;
  model?: string;
  models?: string[];
  lastOkAt?: number;
  /** Adresse qui a répondu à la dernière détection (127.0.0.1 ou localhost). */
  base?: string;
}

export type OllamaStatus =
  | { ok: true; models: string[]; version?: string; base?: string }
  | {
      ok: false;
      /** not_running : rien n'écoute sur 11434 ; cors_refused : Ollama tourne mais refuse ce site (OLLAMA_ORIGINS). */
      reason: 'unsupported_browser' | 'unreachable' | 'not_running' | 'cors_refused' | 'no_models' | 'bad_response';
      message: string;
    };

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function currentUserKey(): string {
  try {
    const email = storage()?.getItem('cockpit_last_user_email') || '';
    return email.includes('@') ? email.trim().toLowerCase() : 'anonyme';
  } catch {
    return 'anonyme';
  }
}

export function ollamaPrefsKey(user = currentUserKey()): string {
  return `nexus_ollama_local::${user}`;
}

export function loadOllamaPrefs(user?: string, store: StorageLike | null = storage()): OllamaLocalPrefs {
  try {
    const raw = store?.getItem(ollamaPrefsKey(user));
    const p = raw ? JSON.parse(raw) : null;
    if (p && typeof p === 'object') {
      return {
        enabled: p.enabled === true,
        model: typeof p.model === 'string' ? p.model : undefined,
        models: Array.isArray(p.models) ? p.models.filter((m: unknown) => typeof m === 'string').slice(0, 200) : undefined,
        lastOkAt: typeof p.lastOkAt === 'number' ? p.lastOkAt : undefined,
        base: (OLLAMA_BASES as readonly string[]).includes(p.base) ? p.base : undefined,
      };
    }
  } catch {
    /* préférences corrompues : valeurs par défaut */
  }
  return { enabled: false };
}

export function saveOllamaPrefs(prefs: OllamaLocalPrefs, user?: string, store: StorageLike | null = storage()): void {
  try {
    store?.setItem(ollamaPrefsKey(user), JSON.stringify(prefs));
  } catch {
    /* stockage plein / interdit : sans effet */
  }
}

export function isSafariBrowser(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /Safari\//.test(ua) && !/(Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Android)/.test(ua);
}

/** Options fetch vers le réseau local : Chrome (Local Network Access) veut `targetAddressSpace`. */
function localInit(init: RequestInit): RequestInit {
  return { ...init, credentials: 'omit', targetAddressSpace: 'local' } as RequestInit;
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await run(ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Détecte l'Ollama local et récupère la liste des modèles EN DIRECT (/api/tags).
 * Essaie 127.0.0.1 puis localhost. En cas d'échec, une sonde `no-cors` distingue
 * « Ollama ne tourne pas » de « Ollama tourne mais refuse ce site (OLLAMA_ORIGINS) ».
 */
export async function detectOllama(
  opts: { fetchImpl?: typeof fetch; userAgent?: string; timeoutMs?: number; base?: string } = {}
): Promise<OllamaStatus> {
  if (isSafariBrowser(opts.userAgent)) {
    return { ok: false, reason: 'unsupported_browser', message: 'Safari bloque l’accès à http://127.0.0.1 depuis un site https. Utilisez Chrome, Edge ou Firefox.' };
  }
  const f = opts.fetchImpl || ((...a: Parameters<typeof fetch>) => fetch(...a));
  const ms = opts.timeoutMs ?? DETECT_TIMEOUT_MS;
  const bases = opts.base ? [opts.base] : [...OLLAMA_BASES];
  let reachableButRefused = false;
  for (const base of bases) {
    try {
      const res = await withTimeout(ms, (signal) => f(`${base}/api/tags`, localInit({ signal })));
      if (!res.ok) return { ok: false, reason: 'bad_response', message: `Ollama a répondu ${res.status}.` };
      const data: any = await res.json().catch(() => null);
      const models: string[] = Array.isArray(data?.models)
        ? data.models.map((m: any) => String(m?.name || m?.model || '')).filter(Boolean)
        : [];
      if (models.length === 0) {
        return { ok: false, reason: 'no_models', message: 'Ollama tourne mais aucun modèle n’est installé (ex. : ollama pull llama3.2).' };
      }
      return { ok: true, models, base };
    } catch {
      // Requête CORS refusée OU serveur absent : la sonde opaque (sans CORS) tranche.
      try {
        await withTimeout(ms, (signal) => f(`${base}/api/version`, localInit({ signal, mode: 'no-cors' })));
        reachableButRefused = true;
      } catch {
        /* rien n'écoute à cette adresse (ou accès réseau local refusé) */
      }
    }
  }
  if (reachableButRefused) {
    return {
      ok: false,
      reason: 'cors_refused',
      message: `Ollama tourne mais refuse ce site : ajoutez OLLAMA_ORIGINS=${OLLAMA_SITE_ORIGIN} puis QUITTEZ et relancez Ollama.`,
    };
  }
  return {
    ok: false,
    reason: 'not_running',
    message: 'Ollama ne répond pas sur le port 11434 : lancez Ollama (ou autorisez « accès au réseau local » si Chrome le demande).',
  };
}

/** Détecte puis mémorise le résultat (par utilisateur/navigateur). */
export async function refreshOllamaDetection(opts: Parameters<typeof detectOllama>[0] = {}): Promise<OllamaStatus> {
  const status = await detectOllama(opts);
  const prefs = loadOllamaPrefs();
  if (status.ok) {
    const model = prefs.model && status.models.includes(prefs.model) ? prefs.model : status.models[0];
    saveOllamaPrefs({ ...prefs, models: status.models, model, lastOkAt: Date.now(), base: status.base });
  } else {
    saveOllamaPrefs({ ...prefs, lastOkAt: undefined });
  }
  return status;
}

export function isOllamaModel(model?: string, provider?: string): boolean {
  return String(provider || '').toLowerCase() === 'ollama' || String(model || '').toLowerCase().startsWith(OLLAMA_PREFIX);
}

export function stripOllamaPrefix(model: string): string {
  return model.toLowerCase().startsWith(OLLAMA_PREFIX) ? model.slice(OLLAMA_PREFIX.length) : model;
}

/**
 * Modèle Ollama à essayer EN PREMIER (gratuit d'abord) pour cet utilisateur/navigateur,
 * ou null : activé + détection récente réussie + modèle connu.
 */
let backgroundCheck: Promise<unknown> | null = null;

export function preferredLocalOllamaModel(
  now = Date.now(),
  prefs: OllamaLocalPrefs = loadOllamaPrefs(),
  recheck: () => Promise<unknown> = () => refreshOllamaDetection()
): string | null {
  if (!prefs.enabled) return null;
  if (!prefs.model || !prefs.lastOkAt || now - prefs.lastOkAt > DETECTION_TTL_MS) {
    // Détection périmée : on revérifie en arrière-plan pour les prochains messages,
    // sans jamais retarder celui-ci (il part sur le routage cloud gratuit).
    if (!backgroundCheck) backgroundCheck = recheck().catch(() => undefined).finally(() => { backgroundCheck = null; });
    return null;
  }
  return prefs.model;
}

/** Après un échec en mode auto : oublie la détection (revérifiée plus tard). */
export function markOllamaUnavailable(): void {
  const prefs = loadOllamaPrefs();
  if (prefs.lastOkAt) saveOllamaPrefs({ ...prefs, lastOkAt: undefined });
}

/** Vrai si le choix de modèle laisse la main au routage automatique. */
export function isAutoModelChoice(model?: string): boolean {
  const m = String(model || '').trim().toLowerCase();
  return !m || m === 'auto' || m === 'free' || m === 'openrouter/free';
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Chat en streaming (NDJSON /api/chat). Renvoie le texte complet. */
export async function streamOllamaChat(params: {
  model: string;
  messages: OllamaChatMessage[];
  system?: string;
  onChunk?: (text: string) => void;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  base?: string;
  connectTimeoutMs?: number;
}): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const f = params.fetchImpl || fetch;
  const messages = [
    ...(params.system ? [{ role: 'system' as const, content: params.system }] : []),
    ...params.messages.filter((m) => m && typeof m.content === 'string' && m.content.trim()),
  ];
  // Délai de connexion : sans lui, une demande d'accès réseau local en attente ou un Ollama figé
  // bloquait l'envoi indéfiniment (« le message ne part pas »).
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  params.signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), params.connectTimeoutMs ?? CHAT_CONNECT_TIMEOUT_MS);
  let res: Response;
  try {
    res = await f(`${params.base || loadOllamaPrefs().base || OLLAMA_LOCAL_BASE}/api/chat`, localInit({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: stripOllamaPrefix(params.model), messages, stream: true }),
      signal: ctrl.signal,
    }));
  } catch (err) {
    if (params.signal?.aborted) throw err;
    throw new Error('Ollama local : pas de réponse (non démarré, OLLAMA_ORIGINS ou accès réseau local refusé).');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Ollama local : erreur ${res.status}${detail ? ` (${detail.slice(0, 200)})` : ''}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let promptTokens = 0;
  let completionTokens = 0;
  const handle = (line: string) => {
    const l = line.trim();
    if (!l) return;
    let obj: any;
    try {
      obj = JSON.parse(l);
    } catch {
      return;
    }
    if (obj.error) throw new Error(`Ollama local : ${String(obj.error).slice(0, 200)}`);
    const piece = obj.message?.content;
    if (typeof piece === 'string' && piece) {
      text += piece;
      params.onChunk?.(piece);
    }
    if (obj.done) {
      promptTokens = Number(obj.prompt_eval_count) || 0;
      completionTokens = Number(obj.eval_count) || 0;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      handle(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  handle(buffer + decoder.decode());
  return { text, promptTokens, completionTokens };
}

/** Commandes OLLAMA_ORIGINS à montrer à l'utilisateur. */
export const OLLAMA_ORIGINS_HELP = {
  windows: `setx OLLAMA_ORIGINS "${OLLAMA_SITE_ORIGIN}"   (puis quitter Ollama dans la barre des tâches et le relancer)`,
  mac: `launchctl setenv OLLAMA_ORIGINS "${OLLAMA_SITE_ORIGIN}"   (puis quitter et relancer l’app Ollama)`,
  linux: `sudo systemctl edit ollama  →  [Service] Environment="OLLAMA_ORIGINS=${OLLAMA_SITE_ORIGIN}"  puis sudo systemctl daemon-reload && sudo systemctl restart ollama`,
} as const;
