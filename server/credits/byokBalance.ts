/**
 * Crédit restant par fournisseur, pour les clés PERSONNELLES (BYOK) d'un utilisateur.
 * Règles :
 *  - on n'utilise que les clés du compte demandeur (jamais celles du serveur) ;
 *  - on ne publie que des chiffres renvoyés par l'API du fournisseur, jamais une estimation ;
 *  - un fournisseur sans API de solde → available:false + lien console ;
 *  - aucune clé n'est jamais renvoyée ni journalisée ;
 *  - cache par utilisateur (5 min) pour ne pas solliciter les fournisseurs à chaque affichage.
 * Les quotas Groq/Mistral ne sont lisibles que dans les en-têtes d'une réponse : on ne fait ce
 * mini-appel (1 jeton, modèle gratuit) que sur demande explicite (`probeLimits`).
 */
export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export interface BalanceMetric {
  label: string;
  value: number;
  unit: 'USD' | 'CNY' | 'EUR' | 'requêtes' | 'jetons';
  /** Total associé quand le fournisseur le donne (ex. limite de la clé). */
  of?: number;
}

export interface ProviderBalance {
  provider: string;
  name: string;
  /** true = chiffres réels renvoyés par l'API du fournisseur. */
  available: boolean;
  kind: 'balance' | 'rate_limit' | 'none';
  metrics: BalanceMetric[];
  /** Explication en français (« non disponible via l'API », « clé refusée »…). */
  note: string;
  consoleUrl: string;
  /** Quota lisible seulement via un mini-appel : l'UI propose un bouton. */
  probeable?: boolean;
  checkedAt: string;
}

export interface ByokBalanceResult {
  providers: ProviderBalance[];
  cached: boolean;
  generatedAt: string;
}

const UNAVAILABLE = "non disponible via l'API";

interface Def {
  name: string;
  consoleUrl: string;
  probe?: (key: string, f: FetchLike, opts: { probeLimits: boolean }) => Promise<Omit<ProviderBalance, 'provider' | 'name' | 'consoleUrl' | 'checkedAt'>>;
  noApiNote?: string;
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

function refused(status: number) {
  return {
    available: false,
    kind: 'none' as const,
    metrics: [],
    note: status === 401 || status === 403 ? 'Clé refusée par le fournisseur (invalide ou révoquée).' : `Le fournisseur a répondu HTTP ${status}.`,
  };
}

async function openrouterProbe(key: string, f: FetchLike) {
  const headers = { Authorization: `Bearer ${key}` };
  const [k, c] = await Promise.all([
    f('https://openrouter.ai/api/v1/key', { headers }),
    f('https://openrouter.ai/api/v1/credits', { headers }).catch(() => null),
  ]);
  if (!k.ok) return refused(k.status);
  const kd = ((await k.json()) as { data?: Record<string, unknown> })?.data || {};
  const metrics: BalanceMetric[] = [];
  if (c && c.ok) {
    const cd = ((await c.json()) as { data?: Record<string, unknown> })?.data || {};
    const total = num(cd.total_credits);
    const used = num(cd.total_usage);
    if (total !== undefined && used !== undefined) metrics.push({ label: 'Crédits restants', value: +(total - used).toFixed(4), unit: 'USD', of: total });
  }
  const limit = num(kd.limit);
  const remaining = num(kd.limit_remaining);
  if (limit !== undefined && remaining !== undefined) metrics.push({ label: 'Plafond de la clé restant', value: remaining, unit: 'USD', of: limit });
  const usage = num(kd.usage);
  if (usage !== undefined) metrics.push({ label: 'Consommé par la clé', value: usage, unit: 'USD' });
  const freeReq = num(kd.free_model_daily_requests);
  if (freeReq !== undefined) metrics.push({ label: 'Requêtes gratuites / jour', value: freeReq, unit: 'requêtes' });
  return {
    available: metrics.length > 0,
    kind: 'balance' as const,
    metrics,
    note: kd.is_free_tier === true ? 'Compte gratuit (aucun crédit acheté).' : metrics.length ? 'Chiffres renvoyés par OpenRouter.' : UNAVAILABLE,
  };
}

async function deepseekProbe(key: string, f: FetchLike) {
  const r = await f('https://api.deepseek.com/user/balance', { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
  if (!r.ok) return refused(r.status);
  const d = (await r.json()) as { is_available?: boolean; balance_infos?: Array<Record<string, unknown>> };
  const metrics: BalanceMetric[] = [];
  for (const b of d.balance_infos || []) {
    const v = num(b.total_balance);
    const cur = b.currency === 'CNY' ? 'CNY' : 'USD';
    if (v !== undefined) metrics.push({ label: 'Solde', value: v, unit: cur });
  }
  return {
    available: metrics.length > 0,
    kind: 'balance' as const,
    metrics,
    note: d.is_available === false ? 'Solde insuffisant pour appeler l’API.' : metrics.length ? 'Chiffres renvoyés par DeepSeek.' : UNAVAILABLE,
  };
}

function rateLimitProbe(url: string, model: string, h: { reqLimit: string; reqRem: string; tokLimit: string; tokRem: string; period: string }) {
  return async (key: string, f: FetchLike, { probeLimits }: { probeLimits: boolean }) => {
    if (!probeLimits) {
      return {
        available: false,
        kind: 'rate_limit' as const,
        metrics: [],
        note: 'Pas de solde via l’API ; le quota se lit dans les en-têtes d’un appel. Cliquez « Vérifier les quotas » (1 jeton, modèle gratuit).',
        probeable: true,
      };
    }
    const r = await f(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: 'user', content: 'ok' }] }),
    });
    if (!r.ok && r.status !== 429) return { ...refused(r.status), probeable: true };
    const g = (n: string) => num(r.headers.get(n));
    const metrics: BalanceMetric[] = [];
    const rr = g(h.reqRem), rl = g(h.reqLimit), tr = g(h.tokRem), tl = g(h.tokLimit);
    if (rr !== undefined) metrics.push({ label: `Requêtes restantes (${h.period})`, value: rr, unit: 'requêtes', of: rl });
    if (tr !== undefined) metrics.push({ label: `Jetons restants (${h.period === 'jour' ? 'minute' : h.period})`, value: tr, unit: 'jetons', of: tl });
    return {
      available: metrics.length > 0,
      kind: 'rate_limit' as const,
      metrics,
      note: metrics.length ? 'Quota de débit (pas un solde en €).' : UNAVAILABLE,
      probeable: true,
    };
  };
}

export const BYOK_PROVIDERS: Record<string, Def> = {
  openrouter: { name: 'OpenRouter', consoleUrl: 'https://openrouter.ai/settings/credits', probe: openrouterProbe },
  deepseek: { name: 'DeepSeek', consoleUrl: 'https://platform.deepseek.com/usage', probe: deepseekProbe },
  groq: {
    name: 'Groq',
    consoleUrl: 'https://console.groq.com/settings/limits',
    probe: rateLimitProbe('https://api.groq.com/openai/v1/chat/completions', 'openai/gpt-oss-20b', {
      reqLimit: 'x-ratelimit-limit-requests', reqRem: 'x-ratelimit-remaining-requests',
      tokLimit: 'x-ratelimit-limit-tokens', tokRem: 'x-ratelimit-remaining-tokens', period: 'jour',
    }),
  },
  mistral: {
    name: 'Mistral',
    consoleUrl: 'https://console.mistral.ai/usage',
    probe: rateLimitProbe('https://api.mistral.ai/v1/chat/completions', 'ministral-8b-latest', {
      reqLimit: 'x-ratelimit-limit-req-minute', reqRem: 'x-ratelimit-remaining-req-minute',
      tokLimit: 'x-ratelimit-limit-tokens-minute', tokRem: 'x-ratelimit-remaining-tokens-minute', period: 'minute',
    }),
  },
  gemini: { name: 'Google Gemini', consoleUrl: 'https://aistudio.google.com/usage' },
  openai: { name: 'OpenAI', consoleUrl: 'https://platform.openai.com/settings/organization/billing/overview' },
  anthropic: { name: 'Anthropic', consoleUrl: 'https://platform.claude.com/settings/billing' },
  qwen: { name: 'Qwen (DashScope)', consoleUrl: 'https://bailian.console.alibabacloud.com/' },
  minimax: { name: 'MiniMax', consoleUrl: 'https://platform.minimax.io/user-center/basic-information' },
  huggingface: { name: 'Hugging Face', consoleUrl: 'https://huggingface.co/settings/billing' },
  krea: { name: 'Krea', consoleUrl: 'https://www.krea.ai/settings/billing' },
  xai: { name: 'xAI', consoleUrl: 'https://console.x.ai/' },
};

const CACHE_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; probeLimits: boolean; data: ProviderBalance[] }>();

export function clearByokBalanceCache(): void {
  cache.clear();
}

export async function getByokBalances(
  uid: string,
  keys: Record<string, string>,
  opts: { fetch: FetchLike; probeLimits?: boolean; now?: () => number; timeoutMs?: number },
): Promise<ByokBalanceResult> {
  const now = opts.now || Date.now;
  const probeLimits = !!opts.probeLimits;
  const hit = cache.get(uid);
  if (hit && now() - hit.at < CACHE_TTL_MS && (hit.probeLimits || !probeLimits)) {
    return { providers: hit.data, cached: true, generatedAt: new Date(hit.at).toISOString() };
  }
  const checkedAt = new Date(now()).toISOString();
  const ids = Object.keys(keys).filter((id) => BYOK_PROVIDERS[id] && typeof keys[id] === 'string' && keys[id].trim());
  const providers = await Promise.all(
    ids.map(async (id): Promise<ProviderBalance> => {
      const def = BYOK_PROVIDERS[id];
      const base = { provider: id, name: def.name, consoleUrl: def.consoleUrl, checkedAt };
      if (!def.probe) return { ...base, available: false, kind: 'none', metrics: [], note: `Solde ${UNAVAILABLE} : consultez la console.` };
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8000);
      try {
        const signalFetch: FetchLike = (u, i) => opts.fetch(u, { ...i, signal: ctrl.signal });
        return { ...base, ...(await def.probe(keys[id].trim(), signalFetch, { probeLimits })) };
      } catch {
        return { ...base, available: false, kind: 'none', metrics: [], note: 'Fournisseur injoignable pour le moment.' };
      } finally {
        clearTimeout(t);
      }
    }),
  );
  providers.sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
  cache.set(uid, { at: now(), probeLimits, data: providers });
  return { providers, cached: false, generatedAt: checkedAt };
}

/** Gestionnaire HTTP de GET /api/credits/byok (dépendances injectées pour les tests). */
export function createByokCreditsHandler(deps: {
  resolveUid: (req: any) => Promise<string | null>;
  getKeys: (uid: string) => Record<string, string>;
  fetch: FetchLike;
  safeError?: (err: unknown) => string;
}) {
  return async (req: any, res: any) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const uid = await deps.resolveUid(req);
      if (!uid) return res.status(401).json({ ok: false, error: 'Connexion requise.' });
      let keys: Record<string, string> = {};
      try { keys = deps.getKeys(uid); } catch { keys = {}; }
      const data = await getByokBalances(uid, keys, { fetch: deps.fetch, probeLimits: req.query?.probe === 'limits' });
      return res.json({ ok: true, data });
    } catch (err: unknown) {
      return res.status(500).json({ ok: false, error: deps.safeError ? deps.safeError(err) : 'Erreur lecture des crédits.' });
    }
  };
}
