/**
 * Usine Web : logique « un champ, un bouton » (pure, testée).
 *
 * - detectIntent : une URL → cloner, du texte → générer un site.
 * - routeStudioInput : la décision unique (cloner / créer site / créer appli / modifier)
 *   pour TOUTES les entrées du studio (onglet « Créer » + chat « Modifier »).
 * - webModelChain : choix de l'utilisateur, puis routeur automatique (gratuit d'abord),
 *   puis routeur gratuit OpenRouter. Jamais de modèle payant ajouté en silence.
 * - modelBadge : libellé honnête du modèle RÉELLEMENT utilisé + indication gratuit/payant.
 * - friendlyAiError : message français clair (jamais de faux résultat).
 * - autoSiteCategory : type de site déduit de la demande (gabarit automatique).
 */
import { isFreeReliableModel, FREE_OPENROUTER_MODEL, RESCUE_PROVIDER } from './freeModelPolicy';

// ---------------------------------------------------------------------------
// Intention : URL ou description ?
// ---------------------------------------------------------------------------

export type WebIntent =
  | { kind: 'empty' }
  | { kind: 'clone'; url: string; extra: string }
  | { kind: 'generate'; prompt: string };

/** Extensions de fichiers qui ressemblent à un domaine (« style.css ») mais n'en sont pas. */
const FILE_EXTENSIONS = new Set([
  'css', 'js', 'jsx', 'ts', 'tsx', 'json', 'html', 'htm', 'md', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'svg',
  'webp', 'ico', 'pdf', 'zip', 'php', 'py', 'xml', 'yml', 'yaml', 'map', 'mjs', 'cjs', 'scss', 'less', 'mp4', 'mp3',
]);

const BARE_DOMAIN = /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(\/[^\s]*)?$/i;

function normalizeUrlToken(token: string): string | null {
  const t = token.replace(/[),.;!?»"']+$/g, '');
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
    } catch {
      return null;
    }
  }
  const m = BARE_DOMAIN.exec(t);
  if (!m) return null;
  const tld = m[1].split('.').pop()!.toLowerCase();
  if (FILE_EXTENSIONS.has(tld)) return null;
  try {
    return new URL(`https://${t}`).toString();
  } catch {
    return null;
  }
}

/**
 * Une adresse seule (ou « cloner https://… en plus sombre ») est un clonage.
 * Tout autre texte est une description de site à générer.
 */
export function detectIntent(input: string): WebIntent {
  const text = String(input ?? '').trim();
  if (!text) return { kind: 'empty' };
  const tokens = text.split(/\s+/);

  // 1) URL explicite n'importe où dans la phrase.
  const explicit = tokens.find((t) => /^https?:\/\//i.test(t));
  const cloneRequested = /\b(?:clon(?:e|er|ez)?|cop(?:ie|ier|iez)|reprodu(?:is|ire|isez)|clone)\b/i.test(text);
  if (explicit && (tokens.length === 1 || text.startsWith(explicit) || cloneRequested)) {
    const url = normalizeUrlToken(explicit);
    if (url) {
      const extra = tokens.filter((t) => t !== explicit).join(' ').replace(/^(?:cloner?|clone|copie|copier)\s+/i, '').trim();
      return { kind: 'clone', url, extra };
    }
  }
  // 2) Domaine nu : uniquement si c'est tout le texte (évite « style.css » ou « mon-site.fr est lent »).
  if (tokens.length === 1) {
    const url = normalizeUrlToken(tokens[0]);
    if (url) return { kind: 'clone', url, extra: '' };
  }
  return { kind: 'generate', prompt: text };
}

// ---------------------------------------------------------------------------
// Routage studio : UNE seule décision pour toutes les entrées (onglet Créer + chat)
// ---------------------------------------------------------------------------

/** Point d'entrée de la saisie : l'onglet « Créer » (toujours une création) ou le chat « Modifier ». */
export type StudioEntry = 'create' | 'chat';

export interface StudioRouteContext {
  /** `app` : créateur d'applis. `site` : usine web. */
  kind: 'site' | 'app';
  /** false tant que le projet est le starter neutre. */
  hasProject: boolean;
  entry: StudioEntry;
}

export type StudioRoute =
  | { action: 'noop' }
  | { action: 'clone-site'; url: string; extra: string }
  | { action: 'create-site'; prompt: string }
  | { action: 'create-app'; prompt: string }
  | { action: 'edit-site'; text: string }
  | { action: 'edit-app'; text: string };

/**
 * Décision unique et testable de l'action à exécuter, quelle que soit l'entrée.
 *
 * Règles (déterministes, FR/EN) :
 * - Adresse (URL) en mode site → clonage, que ce soit l'onglet Créer ou le chat.
 * - Adresse en mode appli → l'URL n'est JAMAIS clonée : elle inspire une nouvelle appli
 *   (prompt explicite, jamais une URL brute passée au modèle en silence).
 * - Texte + chat + projet existant → modification (site : workflow multi-agents, appli : itération).
 * - Texte sans projet (ou onglet Créer) → création (site ou appli selon le mode).
 */
export function routeStudioInput(raw: string, ctx: StudioRouteContext): StudioRoute {
  const text = String(raw ?? '').trim();
  if (!text) return { action: 'noop' };
  const intent = detectIntent(text);
  if (intent.kind === 'clone') {
    if (ctx.kind === 'app') {
      const prompt = intent.extra
        ? `Crée une application web inspirée du site ${intent.url} — ${intent.extra}`
        : `Crée une application web moderne inspirée du site ${intent.url}`;
      return { action: 'create-app', prompt };
    }
    return { action: 'clone-site', url: intent.url, extra: intent.extra };
  }
  // Texte libre (génération) — `empty` est déjà écarté plus haut (texte vide → noop).
  if (intent.kind !== 'generate') return { action: 'noop' };
  if (ctx.entry === 'chat' && ctx.hasProject) {
    return ctx.kind === 'app'
      ? { action: 'edit-app', text: intent.prompt }
      : { action: 'edit-site', text: intent.prompt };
  }
  return ctx.kind === 'app'
    ? { action: 'create-app', prompt: intent.prompt }
    : { action: 'create-site', prompt: intent.prompt };
}

// ---------------------------------------------------------------------------
// Chaîne de modèles (gratuit d'abord)
// ---------------------------------------------------------------------------

export const AUTO_MODEL = 'auto';

/** Modèle choisi (le cas échéant) → routeur automatique gratuit d'abord → routeur gratuit OpenRouter. */
export function webModelChain(selected?: string): string[] {
  const first = (selected ?? '').trim();
  const chain = [first && first !== AUTO_MODEL ? first : AUTO_MODEL, AUTO_MODEL, FREE_OPENROUTER_MODEL];
  return Array.from(new Set(chain));
}

export interface ModelBadge {
  /** Texte court : « Gemini · gemini-3.5-flash-lite ». */
  label: string;
  free: boolean;
}

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Gemini',
  google: 'Gemini',
  groq: 'Groq',
  mistral: 'Mistral',
  cloudflare: 'Cloudflare',
  openrouter: 'OpenRouter',
  agnes: 'Agnes',
  openai: 'OpenAI',
  anthropic: 'Claude',
  xai: 'Grok',
  deepseek: 'DeepSeek',
};

/** Badge du modèle réellement utilisé. Gratuit = palier gratuit fiable ou secours Agnes. */
export function modelBadge(provider?: string, model?: string): ModelBadge {
  const p = String(provider ?? '').trim().toLowerCase();
  const m = String(model ?? '').trim();
  if (!p && !m) return { label: 'Routeur automatique', free: true };
  const providerLabel = PROVIDER_LABELS[p] || (p ? p.charAt(0).toUpperCase() + p.slice(1) : '');
  const short = m.replace(/^openrouter\//i, '');
  const label = providerLabel && short ? `${providerLabel} · ${short}` : providerLabel || short;
  const free = p === RESCUE_PROVIDER || isFreeReliableModel(p, m);
  return { label, free };
}

// ---------------------------------------------------------------------------
// Erreurs lisibles
// ---------------------------------------------------------------------------

export class WebStudioAiError extends Error {
  readonly causeMessages: string[];
  readonly candidateFiles?: unknown[];
  constructor(message: string, causeMessages: string[] = [], candidateFiles?: unknown[]) {
    super(message);
    this.name = 'WebStudioAiError';
    this.causeMessages = causeMessages;
    this.candidateFiles = candidateFiles;
  }
}

export function isAbortError(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  return !!e && (e.name === 'AbortError' || /aborted|annul/i.test(String(e.message || '')));
}

/** Préfixe déjà ajouté par un premier passage : friendlyAiError doit rester idempotent. */
const GENERATION_FAILED_PREFIX = 'La génération a échoué :';

/** Traduit une erreur technique en phrase française actionnable (sans jamais inventer de succès). */
export function friendlyAiError(err: unknown): string {
  let raw = String((err as { message?: string } | null)?.message ?? err ?? '').trim();
  // Une erreur déjà traduite (WebStudioAiError de runWithModelChain, ou un message déjà préfixé)
  // ne doit jamais être re-préfixée : « La génération a échoué : La génération a échoué : … ».
  while (raw.startsWith(GENERATION_FAILED_PREFIX)) raw = raw.slice(GENERATION_FAILED_PREFIX.length).trim();
  if (isAbortError(err)) return 'Génération annulée.';
  if (/aucun fournisseur ia/i.test(raw)) {
    return 'Aucun modèle n’a pu répondre pour le moment. Vérifiez vos clés dans le Coffre API (une clé gratuite Gemini, Groq ou OpenRouter suffit), puis réessayez.';
  }
  if (/401|403|unauthori[sz]ed|invalid.*(api )?key|clé.*(invalide|manquante)|no api key|api key/i.test(raw)) {
    return 'Aucune clé IA valide n’a été trouvée. Ajoutez une clé gratuite (Gemini, Groq ou OpenRouter) dans le Coffre API, puis réessayez.';
  }
  if (/429|quota|rate.?limit|resource.?exhausted|too many/i.test(raw)) {
    return 'Le quota gratuit du modèle est atteint pour le moment. Réessayez dans quelques minutes, ou ajoutez une autre clé gratuite dans le Coffre API.';
  }
  if (/vide|empty|aucun fichier|aucune? modification|exploitable/i.test(raw)) {
    return 'Le modèle n’a pas renvoyé de site exploitable. Reformulez votre demande en une ou deux phrases, ou réessayez.';
  }
  if (/\b50[234]\b|délai d’attente dépassé|gateway timeout|bad gateway|service unavailable|réponse invalide du serveur ia/i.test(raw)) {
    return 'Le serveur IA a mis trop de temps à répondre (délai dépassé, erreur 504). Réessaie dans un instant — si ça persiste, reformule ta demande en une phrase plus courte.';
  }
  if (/failed to fetch|network|réseau|timeout|timed out|ECONN|abort/i.test(raw)) {
    return 'Connexion impossible avec le service IA. Vérifiez votre connexion internet puis réessayez.';
  }
  return raw ? `${GENERATION_FAILED_PREFIX} ${raw.slice(0, 220)}` : 'La génération a échoué pour une raison inconnue.';
}

export interface ChainRunOutcome<T> {
  result: T;
  /** Modèle de la chaîne qui a abouti. */
  modelTried: string;
  /** Tentatives échouées avant (messages bruts, pour le diagnostic). */
  failures: string[];
}

/** Échec transitoire (quota, délai, réseau, réponse vide) : un nouvel essai peut aboutir. */
function isTransientFailure(message: string): boolean {
  return /429|quota|rate.?limit|resource.?exhausted|too many|50[0-9]|timeout|timed out|délai|réseau|network|failed to fetch|ECONN|vide|empty|exploitable|aucun fournisseur/i.test(message);
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new WebStudioAiError('Génération annulée.')); return; }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    const onAbort = () => { clearTimeout(timer); reject(new WebStudioAiError('Génération annulée.')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Essaie chaque modèle de la chaîne dans l'ordre. L'annulation interrompt tout.
 * Si toute la chaîne échoue sur des erreurs TRANSITOIRES (quota, délai, réseau),
 * une seconde passe complète est tentée après une courte pause : un quota qui se
 * réinitialise ou un fournisseur qui revient ne doit jamais se traduire par
 * « aucun modèle disponible ». Les erreurs définitives (clé invalide, requête refusée)
 * ne sont pas réessayées.
 * Si tout échoue : une seule erreur française claire (jamais un résultat inventé).
 */
export async function runWithModelChain<T>(
  chain: string[],
  run: (model: string) => Promise<T>,
  signal?: AbortSignal,
): Promise<ChainRunOutcome<T>> {
  const failures: string[] = [];
  let lastCandidateFiles: unknown[] | undefined;
  for (let pass = 0; pass < 2; pass++) {
    if (pass > 0) {
      const lastFailure = failures[failures.length - 1] ?? '';
      if (!isTransientFailure(lastFailure)) break;
      try {
        await sleepAbortable(2500, signal);
      } catch {
        throw new WebStudioAiError('Génération annulée.', failures, lastCandidateFiles);
      }
    }
    for (const model of chain) {
      if (signal?.aborted) throw new WebStudioAiError('Génération annulée.', failures, lastCandidateFiles);
      try {
        const result = await run(model);
        return { result, modelTried: model, failures };
      } catch (err) {
        if (isAbortError(err) || signal?.aborted) throw new WebStudioAiError('Génération annulée.', failures, lastCandidateFiles);
        const maybeCandidate = (err as { candidateFiles?: unknown[] } | null)?.candidateFiles;
        if (Array.isArray(maybeCandidate) && maybeCandidate.length > 0) {
          lastCandidateFiles = maybeCandidate;
        }
        failures.push(String((err as { message?: string } | null)?.message ?? err));
      }
    }
  }
  const last = failures[failures.length - 1] ?? 'erreur inconnue';
  throw new WebStudioAiError(friendlyAiError(new Error(last)), failures, lastCandidateFiles);
}

// ---------------------------------------------------------------------------
// Gabarit automatique
// ---------------------------------------------------------------------------

export type SiteCategory = 'restaurant' | 'ecommerce' | 'portfolio' | 'saas' | 'service' | 'event' | 'vitrine';

const CATEGORY_RULES: { id: SiteCategory; re: RegExp }[] = [
  { id: 'restaurant', re: /restaurant|bistro|brasserie|café|cafe|pizz|boulanger|pâtisserie|patisserie|traiteur|bar\b/i },
  { id: 'ecommerce', re: /boutique|e-?commerce|vendre|produits?|panier|shop|store|catalogue/i },
  { id: 'portfolio', re: /portfolio|photograph|artiste|designer|illustrat|freelance|créatif|creatif/i },
  { id: 'saas', re: /saas|application|app\b|logiciel|startup|plateforme|dashboard|api\b/i },
  { id: 'event', re: /mariage|évén|even[et]|conférence|concert|festival|anniversaire/i },
  { id: 'service', re: /plombier|électricien|electricien|avocat|médecin|medecin|dentiste|coach|cabinet|artisan|coiffeur|garage|agence|consultant|clinique/i },
];

export function autoSiteCategory(prompt: string): SiteCategory {
  for (const r of CATEGORY_RULES) if (r.re.test(prompt)) return r.id;
  return 'vitrine';
}

export const CATEGORY_GUIDANCE: Record<SiteCategory, string> = {
  restaurant: 'Sections : hero accueillant, carte/menu avec prix, horaires et adresse, réservation (formulaire), avis.',
  ecommerce: 'Sections : hero, grille de produits avec prix et bouton « Ajouter au panier » (panier fonctionnel en JavaScript), avantages, FAQ.',
  portfolio: 'Sections : hero sobre, galerie de réalisations en grille, à propos, services, formulaire de contact.',
  saas: 'Sections : hero avec appel à l’action, fonctionnalités, tarifs (3 offres), témoignages, FAQ dépliable, pied de page.',
  event: 'Sections : hero avec date et lieu, programme, intervenants ou infos pratiques, inscription (formulaire), contact.',
  service: 'Sections : hero avec appel à l’action, services, réalisations ou avis, zone d’intervention, formulaire de contact et téléphone.',
  vitrine: 'Sections : hero, présentation, points forts, témoignages, formulaire de contact, pied de page.',
};

/** Nom de projet lisible à partir de la demande (3 à 5 premiers mots utiles). */
export function projectNameFromPrompt(prompt: string): string {
  const words = String(prompt)
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .slice(0, 5);
  const name = words.join(' ').trim();
  if (!name) return 'Mon site';
  return name.charAt(0).toUpperCase() + name.slice(1, 48);
}

// ---------------------------------------------------------------------------
// Liste de modèles (options avancées) : une seule source pour tous les écrans
// ---------------------------------------------------------------------------

export interface WebModelOption {
  value: string;
  label: string;
  free: boolean;
}

export const WEB_MODEL_OPTIONS: WebModelOption[] = [
  { value: AUTO_MODEL, label: 'Automatique (gratuit d’abord, recommandé)', free: true },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (gratuit)', free: true },
  { value: 'groq/openai/gpt-oss-120b', label: 'Groq GPT-OSS 120B (gratuit)', free: true },
  { value: FREE_OPENROUTER_MODEL, label: 'OpenRouter gratuit', free: true },
  { value: 'openrouter/deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash (payant, le moins cher, coût affiché avant)', free: false },
  { value: 'openrouter/moonshotai/kimi-k2.5', label: 'Kimi K2.5 (payant, coût affiché avant)', free: false },
  { value: 'openrouter/anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (payant, votre clé)', free: false },
];
