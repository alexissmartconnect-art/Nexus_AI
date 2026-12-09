/**
 * Politique de confidentialité des requêtes IA — SOURCE DE VÉRITÉ UNIQUE (serveur).
 *
 * Règles :
 *  - Le prompt destiné aux fournisseurs sérieux (payants, ZDR) n'est jamais réécrit.
 *  - Ce qui part chez un tiers gratuit ou dans une URL est masqué (redactText) ;
 *    un contenu « secret » est REFUSÉ (guardThirdPartyPrompt lève PrivacyRefusalError).
 *  - La rétention zéro est décidée ici, côté serveur. Un secret impose ZDR même si le
 *    curseur client est éteint ; l'absence d'avis compte comme protégé.
 *  - Ce module ne journalise jamais le contenu d'un prompt.
 */

export type PrivacyLevel = 'public' | 'personal' | 'secret';
export type RetentionClass = 'zero' | 'paid-only' | 'collects';

export interface SensitiveFinding {
  kind:
    | 'api_key'
    | 'jwt'
    | 'password'
    | 'iban'
    | 'card'
    | 'private_key'
    | 'seed_phrase'
    | 'email'
    | 'phone_fr';
  count: number;
}

export interface PrivacyAssessment {
  level: PrivacyLevel;
  zeroRetention: boolean;
  allowedProviders: string[];
  reasons: string[];
}

export class PrivacyRefusalError extends Error {
  readonly code = 'PRIVACY_REFUSED';
  readonly findings: SensitiveFinding[];
  constructor(findings: SensitiveFinding[]) {
    super(
      'Contenu sensible détecté (clé, mot de passe, coordonnées bancaires ou phrase de récupération) : ' +
        'la requête n’est pas envoyée à un fournisseur tiers gratuit ou à une URL tierce.'
    );
    this.name = 'PrivacyRefusalError';
    this.findings = findings;
  }
}

// ---------------------------------------------------------------------------
// Validateurs
// ---------------------------------------------------------------------------

/** Algorithme de Luhn : évite de masquer un numéro de dossier pris pour une carte. */
export function luhnValid(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Contrôle IBAN ISO 13616 (mod 97). */
export function ibanValid(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const v = ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const digit of v) {
      remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
    }
  }
  return remainder === 1;
}

// ---------------------------------------------------------------------------
// Détection / masquage
// ---------------------------------------------------------------------------

type Rule = {
  kind: SensitiveFinding['kind'];
  /** Retourne le texte de remplacement, ou null si le motif n'est pas validé. */
  replace: (match: string, ...groups: string[]) => string | null;
  pattern: RegExp;
};

const MASK = {
  api_key: '[CLÉ_API_MASQUÉE]',
  jwt: '[JWT_MASQUÉ]',
  private_key: '[CLÉ_PRIVÉE_MASQUÉE]',
  seed_phrase: '[SEED_PHRASE_MASQUÉE]',
  iban: '[IBAN_MASQUÉ]',
  card: '[CARTE_MASQUÉE]',
  email: '[EMAIL_MASQUÉ]',
  phone_fr: '[TÉLÉPHONE_MASQUÉ]',
} as const;

// L'ordre compte : les secrets d'abord, les coordonnées ensuite.
const RULES: Rule[] = [
  {
    kind: 'private_key',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replace: () => MASK.private_key,
  },
  {
    kind: 'api_key',
    pattern:
      /\b(?:sk-or-v1-[A-Za-z0-9]{32,}|sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|gsk_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|xox[abprs]-[A-Za-z0-9-]{10,})\b/g,
    replace: () => MASK.api_key,
  },
  {
    kind: 'jwt',
    pattern: /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g,
    replace: () => MASK.jwt,
  },
  {
    // Mot de passe / secret assigné : on garde le mot-clé, on masque la valeur.
    kind: 'password',
    pattern:
      /\b(mot de passe|mdp|password|passwd|pwd|secret|api[_ -]?key|token)(\s*[:=]\s*)(?!\[)(\S{4,})/gi,
    replace: (_m, kw, sep) => `${kw}${sep}[VALEUR_MASQUÉE]`,
  },
  {
    // Phrase de récupération : ANCRÉE sur un mot-clé pour ne pas masquer une simple liste de mots.
    kind: 'seed_phrase',
    pattern:
      /\b(seed phrase|phrase de r[ée]cup[ée]ration|phrase secr[èe]te|recovery phrase|mnemonic|mn[ée]monique)\b([^\n]{0,20}?[:=]?\s*)((?:[a-z]{3,9}\s+){11,23}[a-z]{3,9})\b/gi,
    replace: (_m, kw, sep) => `${kw}${sep}${MASK.seed_phrase}`,
  },
  {
    kind: 'iban',
    pattern: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b/g,
    replace: (m) => (ibanValid(m) ? MASK.iban : null),
  },
  {
    kind: 'card',
    pattern: /\b\d(?:[ -]?\d){12,18}\b/g,
    replace: (m) => (luhnValid(m.replace(/[ -]/g, '')) ? MASK.card : null),
  },
  {
    kind: 'email',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g,
    replace: () => MASK.email,
  },
  {
    kind: 'phone_fr',
    pattern: /(?<![\d+])(?:\+33\s?[1-9]|0[1-9])(?:[ .-]?\d{2}){4}(?!\d)/g,
    replace: () => MASK.phone_fr,
  },
];

/**
 * Masque les données sensibles. Toutes les substitutions sont des FONCTIONS :
 * un texte contenant « $1 » ou « $& » n'est jamais corrompu.
 */
export function redactText(input: string): { text: string; findings: SensitiveFinding[] } {
  if (typeof input !== 'string' || input.length === 0) {
    return { text: typeof input === 'string' ? input : '', findings: [] };
  }
  const counts = new Map<SensitiveFinding['kind'], number>();
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match: string, ...args: any[]) => {
      // Les groupes capturés sont les arguments entre le match et l'offset.
      const groups = args.slice(0, -2).filter((g) => typeof g === 'string') as string[];
      const out = rule.replace(match, ...groups);
      if (out === null) return match;
      counts.set(rule.kind, (counts.get(rule.kind) || 0) + 1);
      return out;
    });
  }
  const findings: SensitiveFinding[] = [...counts.entries()].map(([kind, count]) => ({ kind, count }));
  return { text, findings };
}

export function classifyFindings(findings: SensitiveFinding[]): PrivacyLevel {
  const kinds = new Set(findings.map((f) => f.kind));
  const secretKinds: SensitiveFinding['kind'][] = [
    'api_key',
    'jwt',
    'password',
    'iban',
    'card',
    'private_key',
    'seed_phrase',
  ];
  if (secretKinds.some((k) => kinds.has(k))) return 'secret';
  if (kinds.has('email') || kinds.has('phone_fr')) return 'personal';
  return 'public';
}

// ---------------------------------------------------------------------------
// Garde pour les tiers (URL ou fournisseur gratuit)
// ---------------------------------------------------------------------------

/**
 * Renvoie le texte masqué à envoyer à un tiers gratuit / une URL.
 * Lève PrivacyRefusalError si le contenu est « secret » : jamais de repli non protégé.
 */
export function guardThirdPartyPrompt(prompt: string): string {
  const { text, findings } = redactText(prompt);
  if (classifyFindings(findings) === 'secret') {
    throw new PrivacyRefusalError(findings);
  }
  return text;
}

// ---------------------------------------------------------------------------
// Fournisseurs : classification de rétention
// ---------------------------------------------------------------------------

/**
 * Classification déclarée. « paid-only » = rétention zéro uniquement sur offre payante.
 * Un fournisseur absent de cette table est classé « collects » (conservateur).
 */
export const PROVIDER_RETENTION: Record<string, RetentionClass> = {
  // « zero » pour les modèles payants : uniquement avec provider.data_collection=deny + zdr=true (voir ci-dessous).
  // Exception décidée par l'opérateur (02/12/2026) : les modèles OpenRouter `:free` n'ont aucun endpoint ZDR (404 « data policy »),
  // l'entraînement est accepté pour eux seuls, sur contenu public (voir openRouterProviderFilter).
  openrouter: 'zero',
  gemini: 'paid-only',
  openai: 'paid-only',
  anthropic: 'paid-only',
  deepseek: 'paid-only',
  mistral: 'paid-only',
  groq: 'paid-only',
  qwen: 'paid-only',
  agnes: 'paid-only',
  // HF ne stocke ni requête ni réponse (docs/inference-providers/security, 30/10/2026) ; fournisseurs aval variables.
  huggingface: 'paid-only',
  pollinations: 'collects',
  cloudflare: 'collects',
  fal: 'collects',
  // IFM : la conversation n'est pas conservée côté serveur (docs.ifm.ai/docs/session-routing.md, session-routing = optimisation sans état).
  ifm: 'zero',
  // Z.ai international (api.z.ai) : pas d'entraînement sur le contenu sauf accord, pas de conservation du contenu (docs.z.ai, vérifié 2026-11).
  // La région Chine (open.bigmodel.cn) n'offre pas les mêmes garanties : voir retentionOf().
  zai: 'zero',
  // Meta Muse : mode Standard = pas d'entraînement, mais le contenu est conservé (store) et Meta peut le traiter contre les abus ;
  // la rétention zéro (ZDR) n'est accordée qu'aux équipes validées par Meta (vente), non vérifiable depuis une clé BYOK
  // (dev.meta.ai/help/policies-and-privacy/zero-data-retention, 09/12/2026). Classe prudente « collects » : jamais choisi quand la
  // rétention zéro est exigée. Ne passer à « paid-only » que si l'opérateur confirme un ZDR activé sur son équipe.
  meta: 'collects',
};

/** Rétention effective, éventuellement selon la région (Z.ai Chine ≠ ZDR). */
export function retentionOf(provider: string, region?: string): RetentionClass {
  if (provider === 'zai' && String(region || '').toLowerCase() === 'china') return 'collects';
  return PROVIDER_RETENTION[provider] ?? 'collects';
}

/** Filtre OpenRouter de rétention zéro (source unique). */
export function openRouterPrivacyProvider(): { data_collection: 'deny'; zdr: true } {
  return { data_collection: 'deny', zdr: true };
}

/** Modèle gratuit OpenRouter (`…:free` ou le routeur `openrouter/free`). */
export function isOpenRouterFreeModel(model: string): boolean {
  const m = String(model ?? '').trim().toLowerCase();
  return m.endsWith(':free') || m === 'openrouter/free';
}

/**
 * Filtre `provider` à envoyer à OpenRouter.
 * Exception décidée par l'opérateur (Alex, 02/12/2026 : « il faut que je puisse utiliser les modèles gratuits ») :
 * les modèles gratuits OpenRouter (qui peuvent entraîner sur les requêtes) sont acceptés SANS filtre ZDR,
 * uniquement pour un contenu « public ».
 * Contenu secret / personnel : filtre ZDR maintenu (le modèle gratuit sera alors refusé).
 * Tous les autres modèles : filtre ZDR strict selon la décision.
 */
export function openRouterProviderFilter(
  models: string[],
  decision: Pick<PrivacyAssessment, 'zeroRetention' | 'level'>,
): { data_collection: 'deny'; zdr: true } | undefined {
  if (!decision.zeroRetention) return undefined;
  const allFree = models.length > 0 && models.every(isOpenRouterFreeModel);
  if (allFree && decision.level === 'public') return undefined;
  return openRouterPrivacyProvider();
}

/**
 * Erreur OpenRouter « aucun endpoint conforme à la politique » : message explicite,
 * jamais de second envoi non protégé. Renvoie null si l'erreur n'est pas de politique.
 */
export function interpretOpenRouterPolicyError(status: number, bodyText: string): string | null {
  const body = String(bodyText || '');
  const policyHit = /data policy|data_collection|zero data retention|zdr|no endpoints found matching/i.test(body);
  if (!policyHit) return null;
  return (
    'Aucun endpoint OpenRouter ne respecte la politique de confidentialité exigée ' +
    '(data_collection=deny, zdr=true) pour ce modèle. La requête n’a pas été relancée sans protection. ' +
    'Les modèles gratuits OpenRouter peuvent servir à l’entraînement : ils ne sont utilisés que pour un contenu public. ' +
    'Choisissez un modèle payant conforme ou désactivez explicitement la protection côté opérateur.'
  );
}

// ---------------------------------------------------------------------------
// Décision serveur
// ---------------------------------------------------------------------------

export type ZdrMode = 'strict' | 'client';

/**
 * AI_ZDR_MODE : « strict » (défaut) = ZDR toujours imposée ;
 * « client » = le curseur client est honoré SAUF si le contenu est sensible.
 */
export function readZdrMode(env: NodeJS.ProcessEnv = process.env): ZdrMode {
  return String(env.AI_ZDR_MODE || '').toLowerCase() === 'client' ? 'client' : 'strict';
}

/**
 * Décide le niveau, la rétention zéro et les fournisseurs autorisés.
 * @param text                   contenu envoyé (concaténé) — analysé ici, côté serveur
 * @param zeroRetentionPreference avis du client (undefined = absent = protégé)
 */
export function assessRequest(input: {
  text: string;
  zeroRetentionPreference?: boolean | null;
  env?: NodeJS.ProcessEnv;
  allProviders?: string[];
  paidProviders?: string[];
  /** Région choisie par l'utilisateur (ex. zai/china : pas de ZDR). */
  providerRegions?: Partial<Record<string, { region?: string; workspaceId?: string }>>;
}): PrivacyAssessment {
  const env = input.env ?? process.env;
  const { findings } = redactText(input.text || '');
  const level = classifyFindings(findings);
  const reasons: string[] = findings.map((f) => `${f.kind}×${f.count}`);
  const mode = readZdrMode(env);

  let zeroRetention: boolean;
  if (level !== 'public') {
    zeroRetention = true; // secret ou donnée personnelle : ZDR imposée, curseur ignoré
    reasons.push('zdr_forced_by_content');
  } else if (mode === 'strict') {
    zeroRetention = true;
    reasons.push('zdr_strict_mode');
  } else {
    zeroRetention = input.zeroRetentionPreference !== false; // absence d'avis = protégé
  }

  const all = input.allProviders ?? Object.keys(PROVIDER_RETENTION);
  const paid = input.paidProviders ?? paidProvidersFromEnv(env);
  const allowedProviders = all.filter((p) => {
    const cls = retentionOf(p, input.providerRegions?.[p]?.region);
    if (!zeroRetention) return true;
    if (cls === 'zero') return true;
    // « paid-only » : rétention zéro seulement si l'opérateur déclare un palier payant.
    if (cls === 'paid-only') return paid.includes(p);
    return false; // « collects » ou inconnu : jamais quand la rétention zéro est exigée
  });

  return { level, zeroRetention, allowedProviders, reasons };
}

/** Texte analysé pour une liste de messages (contenu string ou blocs texte). */
export function messagesToText(messages: unknown): string {
  if (!Array.isArray(messages)) return '';
  return messages
    .map((m: any) => {
      if (typeof m?.content === 'string') return m.content;
      if (Array.isArray(m?.content)) {
        return m.content.map((b: any) => (typeof b?.text === 'string' ? b.text : '')).join('\n');
      }
      return '';
    })
    .join('\n');
}

/**
 * Fournisseurs dont l'opérateur déclare un palier PAYANT (rétention zéro effective).
 * AI_PAID_PROVIDERS=gemini,... — vide par défaut : un palier gratuit n'est jamais supposé payant.
 */
export function paidProvidersFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return String(env.AI_PAID_PROVIDERS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** Décision transmise aux adaptateurs : ils ne lisent JAMAIS req.body.zeroRetention. */
export type PrivacyDecision = PrivacyAssessment;
