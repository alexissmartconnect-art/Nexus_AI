/**
 * NEXUS — Mémoire automatique inter-conversations (faits durables sur l'utilisateur).
 *
 * Même logique que chatCompaction : un modèle GRATUIT (strategy FREE, réponse payante écartée)
 * lit les nouveaux messages d'une conversation et en extrait les faits durables (préférences,
 * métier, projets en cours, style). Les faits sont fusionnés sans doublon et réinjectés dans le
 * prompt système des conversations suivantes.
 *
 * - Isolation stricte : un état par compte (`cockpit_usr_<uid>_auto_memory`). Sans uid, rien.
 * - Données sensibles : la transcription est nettoyée avant envoi et tout fait ressemblant à une
 *   clé, un mot de passe ou une donnée bancaire est refusé.
 * - Conversations sur modèle local (Ollama) : jamais envoyées au cloud pour extraction.
 * - Échec du modèle : repli silencieux, la mémoire existante reste intacte.
 * - L'utilisateur voit, supprime, efface tout ou désactive (Académie de compétences).
 *
 * Distincte de la « Mémoire de profil » manuelle (MemoryManagerModal) et des méthodes de l'Académie.
 */
import type { Message } from '../types';
import { getUserStorageKey } from './userStorageKeys';
import { scrubSensitiveDataFromPrompt } from './zeroRetention';
import { runFreeTextModel, toTranscript } from './chatCompaction';

export type MemoryCategory = 'preference' | 'metier' | 'projet' | 'style' | 'autre';
export const MEMORY_CATEGORIES: MemoryCategory[] = ['preference', 'metier', 'projet', 'style', 'autre'];
export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: 'Préférence',
  metier: 'Métier',
  projet: 'Projet en cours',
  style: 'Style',
  autre: 'Autre',
};

export interface MemoryFact {
  id: string;
  text: string;
  category: MemoryCategory;
  createdAt: string;
  updatedAt: string;
}

export interface UserMemoryState {
  version: 1;
  enabled: boolean;
  facts: MemoryFact[];
  /** Nombre de messages déjà lus par conversation (extraction incrémentale). */
  processed: Record<string, number>;
}

export const USER_MEMORY_LIMITS = { maxFacts: 40, factChars: 240, promptChars: 4000, maxConversations: 200 };
export const MEMORY_PROMPT_MARKER = '## Ce que tu sais de l’utilisateur';
export const USER_MEMORY_EVENT = 'cockpit_user_memory_updated';

export const userMemoryStorageKey = (uid: string) => getUserStorageKey(uid, 'auto_memory');

const validUid = (uid: string | null | undefined): uid is string => typeof uid === 'string' && uid.trim().length > 0;
const defaultStorage = (): Storage | null => {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
};
const emptyState = (): UserMemoryState => ({ version: 1, enabled: true, facts: [], processed: {} });

// ───────────────────────── Filtrage des données sensibles ─────────────────────────

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b(sk-|sk_|pk_|rk_|gsk_|xai-|AIza|ghp_|gho_|github_pat_|hf_|AKIA|eyJ)[A-Za-z0-9_\-]{8,}/,
  /\b[A-Za-z0-9_\-]{32,}\b/, // jetons longs opaques
  /\b(mot de passe|mdp|password|passwd|passphrase|code pin|\bpin\b|cvv|cvc|cryptogramme|clé api|cle api|api[ _-]?key|token|jeton|secret|identifiants? de connexion|2fa|otp)\b/i,
  /\b(iban|bic|swift|rib|num[ée]ro de carte|carte bancaire|carte de cr[ée]dit|s[ée]curit[ée] sociale|num[ée]ro fiscal|passeport)\b/i,
  /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/, // IBAN
  /\b(?:\d[ -]?){13,19}\b/, // numéro de carte
];

/** Vrai si le texte ressemble à une donnée qu'on ne doit jamais mémoriser. */
export function isSensitiveFact(text: string): boolean {
  return SENSITIVE_PATTERNS.some((re) => re.test(text));
}

/** Masque, avant envoi au modèle, les valeurs annoncées comme secrètes (« mot de passe : … », « code PIN 1234 »…). */
export function redactSecrets(text: string): string {
  return scrubSensitiveDataFromPrompt(text)
    .replace(/\b(mot de passe|mdp|password|passwd|passphrase|code pin|pin|cvv|cvc|cryptogramme|cl[ée] api|api[ _-]?key|token|jeton|secret|iban|rib)((?:\s+[\wÀ-ÿ'’-]+){0,3}?)\s*(est|=|:|c['’]est)\s*[«"']?\S+/gi, '$1$2 $3 [MASQUÉ]')
    .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}\b/g, '[IBAN MASQUÉ]');
}

// ───────────────────────── Normalisation / dédoublonnage ─────────────────────────

function cleanText(value: unknown): string {
  const t = String(value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/^[\s\-•*]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > USER_MEMORY_LIMITS.factChars ? `${t.slice(0, USER_MEMORY_LIMITS.factChars - 1).trimEnd()}…` : t;
}

function tokens(text: string): Set<string> {
  return new Set(
    text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 2),
  );
}

/** Deux faits disent-ils la même chose ? (mêmes mots significatifs à ≥ 80 %) */
export function sameFact(a: string, b: string): boolean {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return a.trim().toLowerCase() === b.trim().toLowerCase();
  let inter = 0;
  A.forEach((w) => { if (B.has(w)) inter++; });
  return inter / Math.min(A.size, B.size) >= 0.8 && inter / Math.max(A.size, B.size) >= 0.6;
}

const newId = () => `fact_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function normalizeState(raw: unknown): UserMemoryState {
  const s = emptyState();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Partial<UserMemoryState>;
  s.enabled = r.enabled !== false;
  if (Array.isArray(r.facts)) {
    for (const f of r.facts) {
      const text = cleanText((f as MemoryFact)?.text);
      if (!text || isSensitiveFact(text)) continue;
      const category = MEMORY_CATEGORIES.includes((f as MemoryFact).category) ? (f as MemoryFact).category : 'autre';
      s.facts.push({
        id: typeof (f as MemoryFact).id === 'string' ? (f as MemoryFact).id : newId(),
        text,
        category,
        createdAt: String((f as MemoryFact).createdAt || new Date().toISOString()),
        updatedAt: String((f as MemoryFact).updatedAt || new Date().toISOString()),
      });
    }
    s.facts = s.facts.slice(0, USER_MEMORY_LIMITS.maxFacts);
  }
  if (r.processed && typeof r.processed === 'object') {
    for (const [k, v] of Object.entries(r.processed)) if (typeof v === 'number' && v >= 0) s.processed[k] = v;
  }
  return s;
}

// ───────────────────────── Lecture / écriture par compte ─────────────────────────

export function readUserMemory(uid: string | null | undefined, storage?: Storage | null): UserMemoryState {
  const st = storage ?? defaultStorage();
  if (!st || !validUid(uid)) return { ...emptyState(), enabled: false };
  try {
    const raw = st.getItem(userMemoryStorageKey(uid));
    return raw ? normalizeState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

export function writeUserMemory(uid: string | null | undefined, state: UserMemoryState, storage?: Storage | null): boolean {
  const st = storage ?? defaultStorage();
  if (!st || !validUid(uid)) return false;
  const clean = normalizeState(state);
  const convs = Object.entries(clean.processed);
  if (convs.length > USER_MEMORY_LIMITS.maxConversations) {
    clean.processed = Object.fromEntries(convs.slice(-USER_MEMORY_LIMITS.maxConversations));
  }
  try {
    st.setItem(userMemoryStorageKey(uid), JSON.stringify(clean));
  } catch {
    return false;
  }
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(USER_MEMORY_EVENT, { detail: { uid } }));
  } catch { /* hors navigateur */ }
  return true;
}

export function setUserMemoryEnabled(uid: string | null | undefined, enabled: boolean, storage?: Storage | null): boolean {
  const s = readUserMemory(uid, storage);
  return writeUserMemory(uid, { ...s, enabled }, storage);
}

export function deleteMemoryFact(uid: string | null | undefined, factId: string, storage?: Storage | null): boolean {
  const s = readUserMemory(uid, storage);
  return writeUserMemory(uid, { ...s, facts: s.facts.filter((f) => f.id !== factId) }, storage);
}

/** Efface tous les faits ET l'historique de lecture (rien n'est ré-extrait des anciennes conversations). */
export function clearUserMemory(uid: string | null | undefined, storage?: Storage | null, knownConversationIds: string[] = []): boolean {
  const s = readUserMemory(uid, storage);
  // Les conversations déjà lues restent marquées comme lues pour ne pas réapprendre ce qui vient d'être effacé.
  const processed = { ...s.processed };
  for (const id of knownConversationIds) processed[id] = Number.MAX_SAFE_INTEGER;
  for (const id of Object.keys(processed)) processed[id] = Number.MAX_SAFE_INTEGER;
  return writeUserMemory(uid, { ...s, facts: [], processed }, storage);
}

// ───────────────────────── Fusion ─────────────────────────

export interface ExtractedFact { text: string; category?: string; replaces?: string }

/** Fusion incrémentale : met à jour un fait remplacé, ignore les doublons et les données sensibles. */
export function mergeFacts(existing: MemoryFact[], incoming: ExtractedFact[], now = new Date().toISOString()): MemoryFact[] {
  const out = existing.map((f) => ({ ...f }));
  for (const inc of incoming) {
    const text = cleanText(inc?.text);
    if (!text || text.length < 4 || isSensitiveFact(text)) continue;
    const category: MemoryCategory = MEMORY_CATEGORIES.includes(inc.category as MemoryCategory) ? (inc.category as MemoryCategory) : 'autre';
    const target = (inc.replaces && out.find((f) => f.id === inc.replaces)) || out.find((f) => sameFact(f.text, text));
    if (target) {
      if (target.text !== text) { target.text = text; target.category = category; }
      target.updatedAt = now;
      continue;
    }
    out.push({ id: newId(), text, category, createdAt: now, updatedAt: now });
  }
  // Les plus récemment confirmés d'abord, dans la limite autorisée.
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, USER_MEMORY_LIMITS.maxFacts);
}

/** Lit la réponse JSON du modèle de façon tolérante. */
export function parseExtraction(raw: string): ExtractedFact[] {
  const text = String(raw || '').replace(/```(?:json)?/gi, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  try {
    const data = JSON.parse(text.slice(start, end + 1));
    const list = Array.isArray(data?.facts) ? data.facts : [];
    return list
      .filter((f: unknown) => f && typeof (f as ExtractedFact).text === 'string')
      .map((f: ExtractedFact) => ({ text: f.text, category: f.category, replaces: typeof f.replaces === 'string' ? f.replaces : undefined }));
  } catch {
    return [];
  }
}

// ───────────────────────── Extraction (modèle gratuit) ─────────────────────────

export const EXTRACTION_INSTRUCTIONS = `Tu tiens la mémoire à long terme d'un assistant sur SON utilisateur.
Lis les nouveaux messages et retiens UNIQUEMENT les faits durables sur l'utilisateur, utiles dans de futures conversations :
préférences (langue, ton, format de réponse), métier et compétences, projets en cours (noms, objectifs, état), style de travail.
Ignore : le contenu ponctuel des demandes, les connaissances générales, ce que dit l'assistant, les suppositions.
INTERDIT : clés API, mots de passe, codes, jetons, données bancaires, numéros d'identité, santé, adresses, téléphones.
Si un nouveau fait corrige un fait connu, mets son identifiant dans "replaces". N'ajoute pas un fait déjà connu.
Formule chaque fait en une phrase courte à la 3e personne (« L'utilisateur… »), en français, en gardant les noms propres exacts.
Réponds UNIQUEMENT en JSON : {"facts":[{"text":"…","category":"preference|metier|projet|style|autre","replaces":"id facultatif"}]}
S'il n'y a rien de durable : {"facts":[]}`;

export interface ExtractInput { knownFacts: MemoryFact[]; transcript: string; signal?: AbortSignal }
export type FactExtractor = (input: ExtractInput) => Promise<ExtractedFact[]>;

export function createFreeFactExtractor(fetchImpl?: typeof fetch, extraHeaders: Record<string, string> = {}): FactExtractor {
  return async ({ knownFacts, transcript, signal }) => {
    const known = knownFacts.length
      ? knownFacts.map((f) => `- [${f.id}] (${f.category}) ${f.text}`).join('\n')
      : '(aucun)';
    const content = `Faits déjà connus :\n${known}\n\nNouveaux messages :\n${transcript}`;
    const raw = await runFreeTextModel({ systemInstruction: EXTRACTION_INSTRUCTIONS, content, fetchImpl, extraHeaders, signal, maxOutputTokens: 800 });
    return parseExtraction(raw);
  };
}

export type MemoryUpdateStatus = 'disabled' | 'skipped-local' | 'not-enough' | 'updated' | 'unchanged' | 'failed';

/**
 * À appeler après une réponse : lit les messages non encore traités de la conversation et
 * met la mémoire à jour. Ne lance jamais d'exception (repli silencieux).
 */
export async function updateUserMemory(opts: {
  userId: string | null | undefined;
  conversationId: string;
  messages: Message[];
  extract: FactExtractor;
  storage?: Storage | null;
  localOnly?: boolean;
  minNewUserMessages?: number;
  signal?: AbortSignal;
}): Promise<MemoryUpdateStatus> {
  if (!validUid(opts.userId)) return 'disabled';
  const state = readUserMemory(opts.userId, opts.storage);
  if (!state.enabled) return 'disabled';
  if (opts.localOnly) return 'skipped-local';
  const done = Math.min(state.processed[opts.conversationId] ?? 0, opts.messages.length);
  const fresh = opts.messages.slice(done).filter((m) => m.role === 'user' || m.role === 'assistant');
  const userCount = fresh.filter((m) => m.role === 'user').length;
  if (userCount < (opts.minNewUserMessages ?? 2)) return 'not-enough';
  const transcript = redactSecrets(toTranscript(fresh)).slice(-60_000);
  try {
    const extracted = await opts.extract({ knownFacts: state.facts, transcript, signal: opts.signal });
    // Relire : l'utilisateur a pu effacer ou désactiver pendant l'appel.
    const latest = readUserMemory(opts.userId, opts.storage);
    if (!latest.enabled) return 'disabled';
    if ((latest.processed[opts.conversationId] ?? 0) > opts.messages.length) return 'unchanged';
    const facts = mergeFacts(latest.facts, extracted);
    const changed = JSON.stringify(facts) !== JSON.stringify(latest.facts);
    writeUserMemory(opts.userId, { ...latest, facts, processed: { ...latest.processed, [opts.conversationId]: opts.messages.length } }, opts.storage);
    return changed ? 'updated' : 'unchanged';
  } catch {
    return 'failed';
  }
}

// ───────────────────────── Bloc injecté dans le prompt système ─────────────────────────

export function buildMemoryPromptBlock(facts: MemoryFact[]): string {
  if (!facts.length) return '';
  const lines: string[] = [];
  let size = 0;
  for (const f of facts) {
    const line = `- ${f.text}`;
    if (size + line.length > USER_MEMORY_LIMITS.promptChars) break;
    lines.push(line);
    size += line.length + 1;
  }
  return `${MEMORY_PROMPT_MARKER}\n(Mémoire automatique, visible et modifiable par l'utilisateur. Utilise ces faits s'ils sont pertinents, sans les réciter.)\n${lines.join('\n')}`;
}

/** Bloc mémoire du compte ('' si désactivée, sans compte ou vide). */
export function getUserMemoryPrompt(uid: string | null | undefined, storage?: Storage | null): string {
  const s = readUserMemory(uid, storage);
  return s.enabled ? buildMemoryPromptBlock(s.facts) : '';
}

export function appendMemoryToSystemPrompt(systemPrompt: string, block: string): string {
  if (!block || systemPrompt.includes(MEMORY_PROMPT_MARKER)) return systemPrompt;
  return systemPrompt ? `${systemPrompt}\n\n${block}` : block;
}
