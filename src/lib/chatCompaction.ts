/**
 * Compactage automatique de l'historique du chat.
 *
 * Idée reprise de deepseek-harness (packages/compaction, licence MIT,
 * https://github.com/deepseek-ai/deepseek-harness) : au-delà d'un seuil, les anciens
 * tours sont condensés en un résumé, les N derniers messages restent intacts.
 * Aucune ligne de code n'est copiée ; l'implémentation est propre à Nexus.
 *
 * Garanties :
 * - résumé produit uniquement par la cascade GRATUITE du serveur (strategy FREE, jamais de
 *   jeton de confirmation payant ⇒ un palier payant est refusé en 402) ; toute réponse non
 *   gratuite est écartée ;
 * - mêmes règles de confidentialité que la conversation : en-têtes ZDR, nettoyage DLP,
 *   politique serveur (policy.ts) ; jamais de résumé cloud d'une conversation locale (Ollama) ;
 * - cache par (utilisateur, conversation) : aucune clé partagée entre comptes, pas de
 *   recalcul à chaque message (mise à jour incrémentale par lots) ;
 * - repli : en cas d'échec, l'historique est envoyé comme avant (le chat ne casse jamais).
 */
import type { Message } from '../types';
import { applyZeroRetentionToPayload, getZeroRetentionHeaders, isZeroRetentionActive } from './zeroRetention';

export interface CompactionConfig {
  /** Seuil de tokens estimés de l'historique au-delà duquel on compacte. */
  tokenThreshold: number;
  /** Seuil de nombre de messages au-delà duquel on compacte. */
  messageThreshold: number;
  /** Messages récents toujours envoyés intacts. */
  keepRecent: number;
  /** Nombre minimal de nouveaux messages anciens avant de refaire le résumé (sinon envoyés bruts). */
  refreshBatch: number;
  /** Taille max (caractères) du résumé conservé. */
  maxSummaryChars: number;
}

export const DEFAULT_COMPACTION: CompactionConfig = {
  tokenThreshold: 12_000,
  messageThreshold: 30,
  keepRecent: 8,
  refreshBatch: 8,
  maxSummaryChars: 6_000,
};

export interface CompactionEntry {
  /** Id du dernier message couvert par le résumé. */
  coveredUntilId: string;
  coveredCount: number;
  /** Empreinte des messages couverts (invalide le cache si un ancien message est modifié). */
  fingerprint: string;
  summary: string;
  updatedAt: number;
}

export interface CompactionStore {
  get(key: string): CompactionEntry | undefined;
  set(key: string, entry: CompactionEntry): void;
}

export type Summarizer = (input: { previousSummary?: string; transcript: string; signal?: AbortSignal }) => Promise<string>;

export interface CompactionResult {
  messages: Message[];
  /** Bloc à ajouter au prompt système (vide si aucun compactage). */
  summaryBlock: string;
  compacted: boolean;
  /** 'none' | 'cached' | 'refreshed' | 'failed' | 'skipped-local' */
  status: 'none' | 'cached' | 'refreshed' | 'failed' | 'skipped-local';
}

export function estimateTokens(messages: Message[]): number {
  let chars = 0;
  for (const m of messages) {
    chars += (m.content || '').length + 8;
    for (const a of m.attachments || []) chars += (a.text?.length || 0) + (a.name?.length || 0);
  }
  return Math.ceil(chars / 4);
}

export function cacheKey(userId: string | undefined, conversationId: string): string {
  return `${userId || 'anonymous'}::${conversationId}`;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function fingerprint(messages: Message[]): string {
  return hash(messages.map((m) => `${m.id}|${m.role}|${m.content}`).join('\u0001'));
}

/** Transcription envoyée au résumeur : rôles, texte et noms des pièces jointes. */
export function toTranscript(messages: Message[]): string {
  return messages
    .filter((m) => (m.content || '').trim() || (m.attachments || []).length)
    .map((m) => {
      const who = m.role === 'user' ? 'Utilisateur' : m.role === 'assistant' ? 'Assistant' : 'Système';
      const files = (m.attachments || []).map((a) => a.name).filter(Boolean);
      const pj = files.length ? `\n[Pièces jointes : ${files.join(', ')}]` : '';
      return `${who} : ${(m.content || '').trim()}${pj}`;
    })
    .join('\n\n');
}

export const SUMMARY_INSTRUCTIONS = `Tu condenses le début d'une conversation pour qu'un assistant puisse la poursuivre sans le texte complet.
Écris dans la langue de la conversation, en puces courtes, sans rien inventer. Conserve obligatoirement :
- les faits donnés par l'utilisateur (noms, chiffres, dates, identifiants, lieux) mot pour mot ;
- les décisions prises et les tâches en cours ;
- les préférences et consignes de l'utilisateur (ton, format, langue, contraintes) ;
- les noms exacts des fichiers joints et ce qu'ils contenaient d'important.
Omets les politesses et les répétitions. Si un résumé précédent est fourni, fusionne-le avec les nouveaux messages.`;

/** Coupe : index du premier message conservé intact (commence de préférence par un message utilisateur). */
export function splitIndex(messages: Message[], keepRecent: number): number {
  let cut = Math.max(0, messages.length - keepRecent);
  while (cut > 0 && cut < messages.length && messages[cut].role !== 'user') cut--;
  return cut;
}

export function needsCompaction(messages: Message[], cfg: CompactionConfig = DEFAULT_COMPACTION): boolean {
  return messages.length > cfg.messageThreshold || estimateTokens(messages) > cfg.tokenThreshold;
}

export function formatSummaryBlock(summary: string): string {
  return `\n\n[Mémoire de la conversation — résumé automatique des échanges précédents. Ces faits restent valables ; utilise-les pour répondre.]\n${summary.trim()}`;
}

export async function compactHistory(opts: {
  userId?: string;
  conversationId: string;
  messages: Message[];
  summarize: Summarizer;
  store: CompactionStore;
  config?: Partial<CompactionConfig>;
  /** Vrai si la conversation tourne sur un modèle local : jamais de résumé cloud. */
  localOnly?: boolean;
  signal?: AbortSignal;
}): Promise<CompactionResult> {
  const cfg = { ...DEFAULT_COMPACTION, ...(opts.config || {}) };
  const { messages } = opts;
  const plain: CompactionResult = { messages, summaryBlock: '', compacted: false, status: 'none' };
  if (!opts.conversationId || !needsCompaction(messages, cfg)) return plain;
  if (opts.localOnly) return { ...plain, status: 'skipped-local' };

  const cut = splitIndex(messages, cfg.keepRecent);
  if (cut <= 0) return plain;
  const older = messages.slice(0, cut);
  const key = cacheKey(opts.userId, opts.conversationId);
  const cached = opts.store.get(key);

  // Réutilisation du cache : le préfixe couvert doit être inchangé.
  let base: CompactionEntry | undefined;
  if (cached && cached.coveredCount <= older.length) {
    const prefix = older.slice(0, cached.coveredCount);
    if (prefix.length && prefix[prefix.length - 1].id === cached.coveredUntilId && fingerprint(prefix) === cached.fingerprint) {
      base = cached;
    }
  }

  const uncovered = older.slice(base ? base.coveredCount : 0);
  if (base && uncovered.length < cfg.refreshBatch) {
    // Pas de recalcul : résumé en cache + messages anciens non encore résumés envoyés bruts.
    return { messages: [...uncovered, ...messages.slice(cut)], summaryBlock: formatSummaryBlock(base.summary), compacted: true, status: 'cached' };
  }

  try {
    const raw = await opts.summarize({ previousSummary: base?.summary, transcript: toTranscript(uncovered), signal: opts.signal });
    const summary = (raw || '').trim().slice(0, cfg.maxSummaryChars);
    if (!summary) throw new Error('résumé vide');
    const entry: CompactionEntry = {
      coveredUntilId: older[older.length - 1].id,
      coveredCount: older.length,
      fingerprint: fingerprint(older),
      summary,
      updatedAt: Date.now(),
    };
    opts.store.set(key, entry);
    return { messages: messages.slice(cut), summaryBlock: formatSummaryBlock(summary), compacted: true, status: 'refreshed' };
  } catch {
    if (opts.signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    // Repli : ancien résumé encore valide, sinon historique complet (comportement d'avant).
    if (base) return { messages: [...uncovered, ...messages.slice(cut)], summaryBlock: formatSummaryBlock(base.summary), compacted: true, status: 'failed' };
    return { ...plain, status: 'failed' };
  }
}

/** Cache mémoire + localStorage, cloisonné par utilisateur (clé de stockage par uid). */
export function createBrowserCompactionStore(userId: string | undefined, maxEntries = 50): CompactionStore {
  const mem = new Map<string, CompactionEntry>();
  const storageKey = `nexus.chatCompaction.v1.${userId || 'anonymous'}`;
  const ls = (): Storage | undefined => {
    try { return typeof localStorage !== 'undefined' ? localStorage : undefined; } catch { return undefined; }
  };
  try {
    const parsed = JSON.parse(ls()?.getItem(storageKey) || '{}') as Record<string, CompactionEntry>;
    for (const [k, v] of Object.entries(parsed)) if (k.startsWith(`${userId || 'anonymous'}::`)) mem.set(k, v);
  } catch { /* cache illisible : ignoré */ }
  const persist = () => {
    try {
      const entries = [...mem.entries()].sort((a, b) => b[1].updatedAt - a[1].updatedAt).slice(0, maxEntries);
      ls()?.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
    } catch { /* quota plein : cache mémoire seul */ }
  };
  return {
    get: (k) => (k.startsWith(`${userId || 'anonymous'}::`) ? mem.get(k) : undefined),
    set: (k, v) => {
      if (!k.startsWith(`${userId || 'anonymous'}::`)) return;
      mem.set(k, v);
      persist();
    },
  };
}

const stores = new Map<string, CompactionStore>();
export function compactionStoreFor(userId: string | undefined): CompactionStore {
  const k = userId || 'anonymous';
  let s = stores.get(k);
  if (!s) { s = createBrowserCompactionStore(userId); stores.set(k, s); }
  return s;
}

/**
 * Appel texte à la cascade GRATUITE uniquement (/api/ai/run, strategy FREE, mêmes règles ZDR que le chat).
 * Aucun jeton de confirmation payante n'est envoyé (le serveur répond 402 à tout niveau payant) et
 * toute réponse non gratuite est écartée côté client.
 */
export async function runFreeTextModel(opts: {
  systemInstruction: string;
  content: string;
  fetchImpl?: typeof fetch;
  extraHeaders?: Record<string, string>;
  apiKeys?: Record<string, string>;
  signal?: AbortSignal;
  maxOutputTokens?: number;
}): Promise<string> {
  const payload = applyZeroRetentionToPayload('free', '/api/ai/run', {
    strategy: 'FREE',
    apiKeys: opts.apiKeys,
    systemInstruction: opts.systemInstruction,
    messages: [{ role: 'user', content: opts.content.slice(0, 180_000) }],
    temperature: 0.1,
    maxOutputTokens: opts.maxOutputTokens ?? 1500,
    zeroRetention: isZeroRetentionActive(),
  });
  const res = await (opts.fetchImpl ?? fetch)('/api/ai/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getZeroRetentionHeaders(), ...(opts.extraHeaders ?? {}) },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) throw new Error(`modèle gratuit indisponible (HTTP ${res.status})`);
  if (data.tier && data.tier !== 'free') throw new Error('réponse non gratuite écartée');
  if (typeof data.costEur === 'number' && data.costEur > 0) throw new Error('réponse non gratuite écartée');
  return String(data.text || '');
}

/** Résumeur par défaut : /api/ai/run en stratégie FREE uniquement, mêmes règles ZDR que le chat. */
export function createFreeSummarizer(fetchImpl: typeof fetch = fetch, extraHeaders: Record<string, string> = {}): Summarizer {
  return async ({ previousSummary, transcript, signal }) => {
    const content = `${previousSummary ? `Résumé précédent :\n${previousSummary}\n\n` : ''}Nouveaux messages à intégrer :\n${transcript}`;
    return runFreeTextModel({ systemInstruction: SUMMARY_INSTRUCTIONS, content, fetchImpl, extraHeaders, signal });
  };
}

/** Délai max du compactage avant l'envoi : au-delà, le message part avec l'historique complet. */
export const COMPACTION_TIMEOUT_MS = 8000;

/**
 * Le compactage ne doit JAMAIS bloquer l'envoi d'un message : si le résumé gratuit tarde
 * (cascade saturée, 429 en chaîne…), on rejette après `ms` et l'appelant garde l'historique complet.
 */
export function withCompactionTimeout<T>(work: Promise<T>, ms: number = COMPACTION_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`compactage trop long (> ${ms} ms)`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
