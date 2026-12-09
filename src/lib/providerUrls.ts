/**
 * SOURCE UNIQUE des URLs de fournisseurs IA : hôtes d'API, consoles « obtenir une clé », docs, régions.
 * Module pur (aucune dépendance) partagé par le serveur et le client.
 *
 * Règles (appliquées par tests/providerUrls.test.ts) :
 *  - toutes les URLs sont en https ;
 *  - une URL de fournisseur n'est écrite qu'ici : le reste du code importe ces constantes ;
 *  - les clés de plusieurs fournisseurs régionaux (Qwen/Model Studio, MiniMax…) NE SONT PAS interchangeables
 *    entre régions : chaque région a sa propre console, ses propres clés et son propre hôte.
 *
 * Vérifié le 26/10/2026 sur les documentations officielles (liens ci-dessous) et par sondage réel des hôtes.
 */

export type ProviderRegionId = 'international' | 'europe' | 'china' | 'coding';

export interface ProviderRegionSpec {
  id: ProviderRegionId;
  /** Libellé affiché dans le menu « Région ». */
  label: string;
  /** Base d'API compatible OpenAI/native ; `{workspaceId}` est remplacé pour les régions à hôte dédié. */
  apiBase: string;
  /** Console où créer une clé POUR CETTE RÉGION (les clés ne sont pas interchangeables). */
  consoleUrl: string;
  /** Une région « workspace » exige un identifiant d'espace de travail (hôte dédié). */
  needsWorkspaceId?: boolean;
  /** URL GET `/models` (sans identifiant d'espace) utilisable pour détecter la région d'une clé. */
  probeUrl?: string;
}

export interface ProviderUrlSpec {
  /** Base d'API par défaut (région par défaut incluse). */
  apiBase: string;
  /** Page où créer/gérer la clé (région par défaut). */
  keyUrl: string;
  docsUrl: string;
  pricingUrl?: string;
  /** Hôtes d'API supplémentaires légitimes (ex. région Chine) : alimente la liste SSRF. */
  extraHosts?: string[];
  regions?: Partial<Record<ProviderRegionId, ProviderRegionSpec>>;
  defaultRegion?: ProviderRegionId;
}

export const PROVIDER_URLS = {
  gemini: {
    apiBase: 'https://generativelanguage.googleapis.com/v1beta',
    keyUrl: 'https://aistudio.google.com/apikey',
    docsUrl: 'https://ai.google.dev/gemini-api/docs',
    pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing',
  },
  openrouter: {
    apiBase: 'https://openrouter.ai/api/v1',
    keyUrl: 'https://openrouter.ai/keys',
    docsUrl: 'https://openrouter.ai/docs/api_reference/overview',
    pricingUrl: 'https://openrouter.ai/models',
  },
  anthropic: {
    apiBase: 'https://api.anthropic.com/v1',
    keyUrl: 'https://platform.claude.com/settings/keys',
    docsUrl: 'https://platform.claude.com/docs',
    pricingUrl: 'https://platform.claude.com/docs/en/about-claude/pricing',
  },
  openai: {
    apiBase: 'https://api.openai.com/v1',
    keyUrl: 'https://platform.openai.com/api-keys',
    docsUrl: 'https://developers.openai.com/api/docs',
    pricingUrl: 'https://developers.openai.com/api/docs/pricing',
  },
  deepseek: {
    apiBase: 'https://api.deepseek.com',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    docsUrl: 'https://api-docs.deepseek.com/',
    pricingUrl: 'https://api-docs.deepseek.com/quick_start/pricing',
  },
  mistral: {
    apiBase: 'https://api.mistral.ai/v1',
    keyUrl: 'https://console.mistral.ai/api-keys',
    docsUrl: 'https://docs.mistral.ai/',
    pricingUrl: 'https://mistral.ai/pricing',
  },
  /**
   * Hugging Face Inference Providers : routeur compatible OpenAI (docs vérifiées le 30/10/2026).
   * Jeton « fine-grained » avec la permission « Make calls to Inference Providers ».
   */
  huggingface: {
    apiBase: 'https://router.huggingface.co/v1',
    keyUrl: 'https://huggingface.co/settings/tokens/new?ownUserPermissions=inference.serverless.write&tokenType=fineGrained',
    docsUrl: 'https://huggingface.co/docs/inference-providers/index',
    pricingUrl: 'https://huggingface.co/docs/inference-providers/pricing',
  },
  groq: {
    apiBase: 'https://api.groq.com/openai/v1',
    keyUrl: 'https://console.groq.com/keys',
    docsUrl: 'https://console.groq.com/docs/overview',
    pricingUrl: 'https://groq.com/pricing',
  },
  /**
   * Alibaba Cloud Model Studio (DashScope / Qwen). Chaque région a ses propres clés, hôtes et modèles.
   * Docs : https://www.alibabacloud.com/help/en/model-studio/regions
   * Frankfurt : hôte dédié par espace de travail uniquement (`{WorkspaceId}.eu-central-1.maas.aliyuncs.com`).
   * Note officielle : le domaine DashScope historique ne recevra plus de nouvelles fonctions après le 30/09/2026.
   */
  qwen: {
    apiBase: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    keyUrl: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1?tab=dashboard#/api-key',
    docsUrl: 'https://www.alibabacloud.com/help/en/model-studio/get-api-key',
    pricingUrl: 'https://www.alibabacloud.com/help/en/model-studio/model-pricing',
    extraHosts: ['dashscope.aliyuncs.com'],
    defaultRegion: 'international',
    regions: {
      international: {
        id: 'international',
        label: 'International (Singapour)',
        apiBase: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
        consoleUrl: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1?tab=dashboard#/api-key',
        probeUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models',
      },
      europe: {
        id: 'europe',
        label: 'Europe (Francfort) — identifiant d’espace requis',
        apiBase: 'https://{workspaceId}.eu-central-1.maas.aliyuncs.com/compatible-mode/v1',
        consoleUrl: 'https://modelstudio.console.alibabacloud.com/eu-central-1?tab=dashboard#/api-key',
        needsWorkspaceId: true,
      },
      china: {
        id: 'china',
        label: 'Chine (Pékin)',
        apiBase: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        consoleUrl: 'https://bailian.console.aliyun.com/?tab=model#/api-key',
        probeUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models',
      },
    },
  },
  agnes: {
    apiBase: 'https://apihub.agnes-ai.com/v1',
    keyUrl: 'https://platform.agnes-ai.com/',
    docsUrl: 'https://www.agnes-ai.com/en/docs/overview',
  },
  venice: {
    apiBase: 'https://api.venice.ai/api/v1',
    keyUrl: 'https://venice.ai/settings/api',
    docsUrl: 'https://docs.venice.ai/',
  },
  pollinations: {
    apiBase: 'https://gen.pollinations.ai',
    keyUrl: 'https://enter.pollinations.ai/keys',
    docsUrl: 'https://github.com/pollinations/pollinations/blob/main/APIDOCS.md',
  },
  /** Krea : API documentée `POST /generate/image/{vendor}/{model}` + `GET /jobs/{id}`. */
  krea: {
    apiBase: 'https://api.krea.ai',
    keyUrl: 'https://www.krea.ai/settings/api-tokens',
    docsUrl: 'https://www.krea.ai/docs/api-reference/introduction',
  },
  /**
   * MiniMax : DEUX plateformes séparées (clés non interchangeables).
   * International : api.minimax.io / platform.minimax.io — Chine : api.minimaxi.com / platform.minimax.cn (platform.minimaxi.com y redirige).
   */
  minimax: {
    apiBase: 'https://api.minimax.io',
    keyUrl: 'https://platform.minimax.io/console/access',
    docsUrl: 'https://platform.minimax.io/docs/api-reference/api-overview',
    extraHosts: ['api.minimaxi.com'],
    defaultRegion: 'international',
    regions: {
      international: {
        id: 'international',
        label: 'International',
        apiBase: 'https://api.minimax.io',
        consoleUrl: 'https://platform.minimax.io/console/access',
        probeUrl: 'https://api.minimax.io/v1/models',
      },
      china: {
        id: 'china',
        label: 'Chine',
        apiBase: 'https://api.minimaxi.com',
        consoleUrl: 'https://platform.minimax.cn/console/access?tab=api-keys',
        probeUrl: 'https://api.minimaxi.com/v1/models',
      },
    },
  },
  // Meta Muse (Meta Model API) : compatible OpenAI, Bearer. Docs et tarifs vérifiés le 09/12/2026.
  meta: {
    apiBase: 'https://api.meta.ai/v1',
    keyUrl: 'https://dev.meta.ai/',
    docsUrl: 'https://dev.meta.ai/docs/overview',
    pricingUrl: 'https://dev.meta.ai/docs/pricing-rate-limits',
  },
  ifm: {
    apiBase: 'https://api.ifm.ai/v1',
    keyUrl: 'https://platform.ifm.ai/api-keys',
    docsUrl: 'https://docs.ifm.ai/docs/quickstart.md',
    pricingUrl: 'https://docs.ifm.ai/docs/limits.md',
  },
  zai: {
    apiBase: 'https://api.z.ai/api/paas/v4',
    keyUrl: 'https://z.ai/manage-apikey/apikey-list',
    docsUrl: 'https://docs.z.ai/guides/develop/http/introduction',
    pricingUrl: 'https://docs.z.ai/guides/overview/pricing',
    extraHosts: ['open.bigmodel.cn'],
    defaultRegion: 'international',
    regions: {
      international: {
        id: 'international',
        label: 'International (z.ai)',
        apiBase: 'https://api.z.ai/api/paas/v4',
        consoleUrl: 'https://z.ai/manage-apikey/apikey-list',
        probeUrl: 'https://api.z.ai/api/paas/v4/models',
      },
      // Abonnement « GLM Coding Plan » : même clé z.ai, mais le quota de l'abonnement ne s'applique que sur
      // cet endpoint dédié (docs.z.ai/devpack/quick-start). Sur l'endpoint standard, une clé sans solde
      // reçoit « 1113 Insufficient balance » alors qu'elle est valide.
      coding: {
        id: 'coding',
        label: 'GLM Coding Plan (api.z.ai/api/coding)',
        apiBase: 'https://api.z.ai/api/coding/paas/v4',
        consoleUrl: 'https://z.ai/manage-apikey/apikey-list',
        probeUrl: 'https://api.z.ai/api/coding/paas/v4/models',
      },
      china: {
        id: 'china',
        label: 'Chine (open.bigmodel.cn)',
        apiBase: 'https://open.bigmodel.cn/api/paas/v4',
        consoleUrl: 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys',
        probeUrl: 'https://open.bigmodel.cn/api/paas/v4/models',
      },
    },
  },
  cloudflare: {
    apiBase: 'https://api.cloudflare.com/client/v4/accounts',
    keyUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    docsUrl: 'https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/',
    pricingUrl: 'https://developers.cloudflare.com/workers-ai/platform/pricing/',
  },
  fal: {
    apiBase: 'https://queue.fal.run',
    keyUrl: 'https://fal.ai/dashboard/keys',
    docsUrl: 'https://docs.fal.ai/',
  },
} as const satisfies Record<string, ProviderUrlSpec>;

export type ProviderUrlId = keyof typeof PROVIDER_URLS;

/** Aide Cloudflare : où lire l'Account ID et comment créer le jeton (le jeton seul ne suffit pas). */
export const CLOUDFLARE_ACCOUNT_ID_HELP_URL = 'https://developers.cloudflare.com/fundamentals/account/find-account-and-zone-ids/';
export const CLOUDFLARE_TOKEN_HELP_URL = 'https://developers.cloudflare.com/fundamentals/api/get-started/create-token/';
/** Console Workers AI (l'Account ID figure dans l'URL et dans « Workers & Pages > Vue d'ensemble »). */
export const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com/';

/** Fournisseurs asiatiques à clé régionale (documentation, menu et tests). Kimi (Moonshot) : non intégré. Z.ai / Zhipu : intégré sous l'identifiant « zai » (ci-dessus). */
export const NOT_YET_INTEGRATED_REGIONAL_PROVIDERS = {
  moonshot: {
    international: { api: 'https://api.moonshot.ai/v1', console: 'https://platform.kimi.ai/console/api-keys' },
    china: { api: 'https://api.moonshot.cn/v1', console: 'https://platform.kimi.com/console/api-keys' },
  },
  zhipu: {
    international: { api: 'https://api.z.ai/api/paas/v4', console: 'https://z.ai/manage-apikey/apikey-list' },
    china: { api: 'https://open.bigmodel.cn/api/paas/v4', console: 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys' },
  },
} as const;

const SPECS = PROVIDER_URLS as Record<string, ProviderUrlSpec>;

export function hasProviderUrls(provider: string): provider is ProviderUrlId {
  return Object.prototype.hasOwnProperty.call(PROVIDER_URLS, provider);
}

/** Alias historiques → identifiant du registre. */
function canonical(provider: string): string {
  const p = String(provider || '').toLowerCase();
  if (p === 'google') return 'gemini';
  if (p === 'dashscope') return 'qwen';
  return p;
}

export function providerApiBase(provider: string): string {
  const spec = SPECS[canonical(provider)];
  if (!spec) throw new Error(`Fournisseur sans URL enregistrée : ${provider}`);
  return spec.apiBase.replace(/\/+$/, '');
}

/** Origine (schéma + hôte) de l'API par défaut d'un fournisseur. */
export function providerOrigin(provider: string): string {
  return new URL(providerApiBase(provider)).origin;
}

/** Régions proposées par un fournisseur (liste vide = fournisseur à région unique : pas de sélecteur). */
export function listProviderRegions(provider: string): ProviderRegionSpec[] {
  const regions = SPECS[canonical(provider)]?.regions;
  return regions ? (Object.values(regions) as ProviderRegionSpec[]) : [];
}

export function providerHasRegions(provider: string): boolean {
  return listProviderRegions(provider).length > 1;
}

export function defaultProviderRegion(provider: string): ProviderRegionId | undefined {
  const spec = SPECS[canonical(provider)];
  if (!spec?.regions) return undefined;
  return spec.defaultRegion ?? (Object.keys(spec.regions)[0] as ProviderRegionId);
}

/** Région valide pour ce fournisseur, sinon la région par défaut (International, adaptée à un utilisateur européen). */
export function normalizeProviderRegion(provider: string, region: unknown): ProviderRegionId | undefined {
  const spec = SPECS[canonical(provider)];
  if (!spec?.regions) return undefined;
  if (typeof region === 'string' && Object.prototype.hasOwnProperty.call(spec.regions, region)) return region as ProviderRegionId;
  return defaultProviderRegion(provider);
}

/** Identifiant d'espace de travail Alibaba : lettres, chiffres, tiret ou souligné (jamais un hôte arbitraire). */
export function isValidWorkspaceId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{2,62}$/i.test(value.trim());
}

/** Base d'API effective pour (fournisseur, région, espace). `null` si la région exige un espace manquant/invalide. */
export function resolveProviderApiBase(provider: string, region?: unknown, workspaceId?: unknown): string | null {
  const spec = SPECS[canonical(provider)];
  if (!spec) return null;
  const regionId = normalizeProviderRegion(provider, region);
  if (!regionId || !spec.regions) return spec.apiBase.replace(/\/+$/, '');
  const r = spec.regions[regionId] as ProviderRegionSpec;
  if (r.needsWorkspaceId) {
    if (!isValidWorkspaceId(workspaceId)) return null;
    return r.apiBase.replace('{workspaceId}', String(workspaceId).trim().toLowerCase()).replace(/\/+$/, '');
  }
  return r.apiBase.replace(/\/+$/, '');
}

/** Console « obtenir une clé » de la bonne région. */
export function providerKeyUrl(provider: string, region?: unknown): string {
  const spec = SPECS[canonical(provider)];
  if (!spec) return '';
  const regionId = normalizeProviderRegion(provider, region);
  if (regionId && spec.regions) return (spec.regions[regionId] as ProviderRegionSpec).consoleUrl;
  return spec.keyUrl;
}

/** Documentation officielle du fournisseur. */
export function providerDocsUrl(provider: string): string {
  return SPECS[canonical(provider)]?.docsUrl ?? '';
}

/** Page tarifaire officielle, si publiée. */
export function providerPricingUrl(provider: string): string {
  return SPECS[canonical(provider)]?.pricingUrl ?? '';
}

export function regionLabel(provider: string, region: unknown): string {
  const id = normalizeProviderRegion(provider, region);
  const spec = SPECS[canonical(provider)];
  return id && spec?.regions ? (spec.regions[id] as ProviderRegionSpec).label.replace(/ — .*$/, '') : '';
}

/** Tous les hôtes d'API légitimes (liste blanche SSRF). `{workspaceId}` devient un suffixe de domaine. */
export function allProviderApiHosts(): { exact: string[]; suffixes: string[] } {
  const exact = new Set<string>();
  const suffixes = new Set<string>();
  const addUrl = (u: string) => {
    const host = new URL(u.replace('{workspaceId}', 'workspace')).hostname;
    if (u.includes('{workspaceId}')) suffixes.add(host.replace(/^workspace\./, ''));
    else exact.add(host);
  };
  for (const spec of Object.values(SPECS)) {
    addUrl(spec.apiBase);
    for (const h of spec.extraHosts ?? []) exact.add(h);
    for (const r of Object.values(spec.regions ?? {}) as ProviderRegionSpec[]) addUrl(r.apiBase);
  }
  return { exact: [...exact].sort(), suffixes: [...suffixes].sort() };
}

/** Couples [hôte, fournisseur] (hôtes exacts et suffixes d'espace de travail) : source de la liste blanche des routes IA. */
export function providerHostPairs(): Array<[string, string]> {
  const out = new Map<string, string>();
  for (const [id, spec] of Object.entries(SPECS)) {
    const urls = [spec.apiBase, ...Object.values(spec.regions ?? {}).map((r) => (r as ProviderRegionSpec).apiBase)];
    for (const u of urls) out.set(new URL(u.replace('{workspaceId}', 'workspace')).hostname.replace(/^workspace\./, ''), id);
    for (const h of spec.extraHosts ?? []) out.set(h, id);
  }
  return [...out.entries()];
}

export type AuthFailureKind = 'region_or_invalid_key' | 'free_quota_exhausted' | 'other';

/**
 * Distingue un échec 401/403 dû à la clé/région d'un 403 de QUOTA. Mesuré en réel (26/10/2026) :
 * Model Studio renvoie 403 `AllocationQuota.FreeTierOnly` quand le quota gratuit d'un modèle est épuisé —
 * ce n'est PAS un problème de région.
 */
export function classifyAuthFailure(status: number, detail: string): AuthFailureKind {
  const d = String(detail || '');
  if (/AllocationQuota|FreeTierOnly|free (?:tier|quota)|quota (?:has been )?exhausted|Arrearage|overdue/i.test(d)) return 'free_quota_exhausted';
  if (status === 401) return 'region_or_invalid_key';
  if (status === 403 && /invalid[_ ]api[_ ]key|incorrect api key|unauthori[sz]ed|authorized_error|login fail/i.test(d)) return 'region_or_invalid_key';
  return 'other';
}

/**
 * Message affiché quand une clé est refusée sur une région qui en propose plusieurs.
 * - `detected` : région où la clé a réellement répondu (sondage /models) → message affirmatif ;
 * - sinon : message prudent avec le lien de création de clé de la région courante.
 */
export function regionMismatchMessage(provider: string, current: unknown, detected?: ProviderRegionId | null): string {
  const cur = normalizeProviderRegion(provider, current);
  const name = (SPECS[canonical(provider)] ? canonical(provider) : provider).toString();
  if (detected && detected !== cur) {
    return `Cette clé semble être pour la région ${regionLabel(provider, detected)} ; choisis la bonne région ou crée une clé ici : ${providerKeyUrl(provider, cur)}`;
  }
  return `Clé ${name} refusée sur la région ${regionLabel(provider, cur) || 'actuelle'} : les clés sont propres à chaque région. Choisis la bonne région ou crée une clé ici : ${providerKeyUrl(provider, cur)}`;
}

export function quotaExhaustedMessage(provider: string, region?: unknown): string {
  return `Quota gratuit épuisé pour ce modèle (${provider}) — ce n'est pas un problème de région. Ajoute un moyen de paiement ou désactive le mode « free tier only » dans la console : ${providerKeyUrl(provider, region)}`;
}

/** Anciennes URLs de console enregistrées dans des coffres existants et qui ne mènent plus à la bonne page de création de clé. */
export const STALE_KEY_URLS: readonly string[] = [
  'https://console.anthropic.com/settings/keys',
  'https://dashscope.console.aliyun.com/',
  'https://bailian.console.alibabacloud.com/',
  'https://agnes-ai.com/',
  'https://www.agnes-ai.com/',
  'https://www.krea.ai/',
  'https://www.krea.ai/app/api/tokens',
  'https://www.minimax.io/',
  'https://platform.moonshot.ai',
  'https://platform.moonshot.cn',
];

/** URL à ouvrir pour créer une clé : l'URL mémorisée sauf si elle est connue comme obsolète (ou vide). */
export function healKeyUrl(provider: string, stored: string | undefined | null, region?: unknown): string {
  const s = (stored ?? '').trim();
  const normalized = s.replace(/\/+$/, '');
  const stale = STALE_KEY_URLS.some((u) => u.replace(/\/+$/, '') === normalized);
  if (s && !stale) return s;
  return providerKeyUrl(provider, region) || s;
}

/** La région exige-t-elle un Workspace ID (hôte dédié) ? */
export function regionNeedsWorkspaceId(provider: string, region?: unknown): boolean {
  const spec = SPECS[canonical(provider)];
  const id = normalizeProviderRegion(provider, region);
  return Boolean(id && spec?.regions && (spec.regions[id] as ProviderRegionSpec | undefined)?.needsWorkspaceId);
}
