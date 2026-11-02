/**
 * Disposition du stockage cloud par compte (logique pure + magasin injectable, testable sans Firebase).
 *
 * Avant : tout l'espace (conversations complètes avec pièces jointes en base64, notes, prompts…)
 * tenait dans UN document `users/{uid}/data/workspace`, limité à 1 Mio par Firestore.
 * Maintenant :
 *  - `users/{uid}/conversations/{id}` : une conversation par document, SANS base64 (pièces jointes,
 *    images, images de vidéo). Une conversation trop longue est découpée en morceaux
 *    `users/{uid}/conversations/{id}/chunks/{n}` (chaque document reste sous la limite).
 *  - `users/{uid}/notes/{id}` : une note par document (contenu découpé de la même façon si besoin).
 *  - `users/{uid}/data/workspace` : seulement les petites données (prompts perso, tombstones,
 *    dépenses, profils, réglages). Les anciens champs `conversations` / `notes` sont lus pour la
 *    migration puis retirés une fois les documents individuels écrits avec succès.
 * Les contenus lourds restent intacts sur l'appareil et sont réinjectés au rechargement.
 */
import type { Conversation, Message, NoteItem } from '../types';
import { estimateDocBytes } from './workspaceSync';

/** Taille visée par document (marge sous 1 Mio pour les métadonnées Firestore). */
export const CLOUD_PART_BYTES = 700_000;
/** Texte extrait d'une pièce jointe gardé au cloud (le reste reste sur l'appareil). */
export const CLOUD_ATTACHMENT_TEXT_CHARS = 20_000;

export interface CloudStore {
  get(path: string[]): Promise<Record<string, any> | null>;
  set(path: string[], data: Record<string, any>, opts?: { merge?: boolean; deleteFields?: string[] }): Promise<void>;
  delete(path: string[]): Promise<void>;
  /** Documents directs d'une collection : [id, données]. */
  list(path: string[]): Promise<Array<[string, Record<string, any>]>>;
}

const isDataUrl = (v: unknown): boolean => typeof v === 'string' && v.startsWith('data:');
const isHeavyString = (v: unknown): boolean => isDataUrl(v) || (typeof v === 'string' && v.startsWith('blob:'));

/** Retire tout base64 / blob d'un message (le reste est conservé tel quel). */
export function stripMessageForCloud(m: Message): Message {
  const out: any = { ...m };
  delete out.isStreaming;
  if (Array.isArray(m.attachments)) {
    out.attachments = m.attachments.map((a) => {
      const b: any = { ...a };
      if (isHeavyString(b.dataUrl)) {
        b.dataUrl = null;
        b.cloudStripped = true;
      }
      if (Array.isArray(b.frames)) {
        b.frames = undefined;
        b.cloudStripped = true;
      }
      if (typeof b.text === 'string' && b.text.length > CLOUD_ATTACHMENT_TEXT_CHARS) {
        b.text = b.text.slice(0, CLOUD_ATTACHMENT_TEXT_CHARS);
        b.cloudStripped = true;
      }
      return b;
    });
  }
  if (Array.isArray(m.imageUrls)) out.imageUrls = m.imageUrls.filter((u) => !isHeavyString(u));
  if (Array.isArray(m.media)) {
    out.media = m.media
      .map((x) => ({ ...x, posterUrl: isHeavyString(x.posterUrl) ? undefined : x.posterUrl }))
      .filter((x) => !isHeavyString(x.url) || (x.proxyUrl && !isHeavyString(x.proxyUrl)));
  }
  return out;
}

/** Réinjecte les contenus lourds de la copie locale (même id de message) dans la version cloud. */
export function restoreHeavyFromLocal(cloud: Message, local: Message | undefined): Message {
  if (!local) return cloud;
  const out: any = { ...cloud };
  if (Array.isArray(cloud.attachments) && Array.isArray(local.attachments)) {
    out.attachments = cloud.attachments.map((a: any, i) => {
      const l: any = local.attachments!.find((x) => x.name === a.name && x.size === a.size) ?? local.attachments![i];
      if (!a?.cloudStripped || !l) return a;
      const { cloudStripped, ...rest } = a;
      return { ...rest, dataUrl: l.dataUrl ?? rest.dataUrl, frames: l.frames ?? rest.frames, text: (l.text?.length ?? 0) > (rest.text?.length ?? 0) ? l.text : rest.text };
    });
  }
  if (Array.isArray(local.imageUrls) && local.imageUrls.some(isHeavyString)) {
    const set = new Set([...(cloud.imageUrls || []), ...local.imageUrls]);
    out.imageUrls = [...set];
  }
  if (Array.isArray(local.media)) {
    const ids = new Set((cloud.media || []).map((x) => x.id));
    out.media = [...(cloud.media || []).map((x) => {
      const l = local.media!.find((y) => y.id === x.id);
      return l && !x.posterUrl && l.posterUrl ? { ...x, posterUrl: l.posterUrl } : x;
    }), ...local.media.filter((x) => !ids.has(x.id))];
  }
  return out;
}

/** Découpe une liste en morceaux dont la taille JSON reste sous `max`. Un élément seul trop gros est gardé seul. */
export function chunkBySize<T>(items: T[], max = CLOUD_PART_BYTES): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let size = 2;
  for (const it of items) {
    const s = estimateDocBytes(it) + 1;
    if (cur.length && size + s > max) {
      out.push(cur);
      cur = [];
      size = 2;
    }
    cur.push(it);
    size += s;
  }
  if (cur.length || out.length === 0) out.push(cur);
  return out;
}

function splitString(s: string, maxChars: number): string[] {
  const parts: string[] = [];
  for (let i = 0; i < s.length; i += maxChars) parts.push(s.slice(i, i + maxChars));
  return parts.length ? parts : [''];
}

/** Message dont le texte seul dépasse la limite : son contenu est coupé en plusieurs messages-morceaux. */
function splitOversizedMessage(m: Message, max: number): Message[] {
  if (estimateDocBytes(m) <= max) return [m];
  // Caractères UTF-8 jusqu'à 4 octets : marge prudente.
  const pieces = splitString(m.content || '', Math.floor(max / 4));
  return pieces.map((content, i) => ({ ...(i === 0 ? m : { id: m.id, role: m.role }), content, cloudPart: i, cloudParts: pieces.length } as any));
}

function joinSplitMessages(list: any[]): Message[] {
  const out: any[] = [];
  for (const m of list) {
    const prev = out[out.length - 1];
    if (typeof m.cloudPart === 'number' && m.cloudPart > 0 && prev && prev.id === m.id) {
      prev.content = (prev.content || '') + (m.content || '');
      continue;
    }
    out.push({ ...m });
  }
  for (const m of out) {
    delete m.cloudPart;
    delete m.cloudParts;
  }
  return out;
}

export interface CloudConversationParts {
  head: Record<string, any>;
  chunks: Message[][];
}

export function conversationToCloudParts(conv: Conversation, max = CLOUD_PART_BYTES): CloudConversationParts {
  const messages = (conv.messages || []).map(stripMessageForCloud).flatMap((m) => splitOversizedMessage(m, max));
  const { messages: _m, ...meta } = conv as any;
  const metaBytes = estimateDocBytes(meta);
  const groups = chunkBySize(messages, Math.max(50_000, max - metaBytes));
  const [first, ...rest] = groups;
  return {
    head: { ...meta, messages: first, cloudChunks: rest.length, cloudLayout: 2 },
    chunks: rest,
  };
}

export function conversationFromCloudParts(head: Record<string, any>, chunks: Message[][]): Conversation {
  const { cloudChunks, cloudLayout, updatedAt, ...meta } = head;
  const all = [...(Array.isArray(head.messages) ? head.messages : []), ...chunks.flat()];
  return { ...(meta as Conversation), messages: joinSplitMessages(all) };
}

const convPath = (uid: string, id: string) => ['users', uid, 'conversations', id];
const notePath = (uid: string, id: string) => ['users', uid, 'notes', id];

/** Écrit une conversation (tête + morceaux) puis supprime les morceaux devenus inutiles. */
export async function saveConversationParts(store: CloudStore, uid: string, conv: Conversation, previousChunks = Infinity): Promise<void> {
  const { head, chunks } = conversationToCloudParts(conv);
  for (let i = 0; i < chunks.length; i += 1) {
    await store.set([...convPath(uid, conv.id), 'chunks', String(i + 1)], { messages: chunks[i] });
  }
  // La tête en dernier : un lecteur ne voit jamais un nombre de morceaux qui n'existent pas encore.
  await store.set(convPath(uid, conv.id), { ...head, updatedAt: new Date().toISOString() });
  const existing = Number.isFinite(previousChunks)
    ? Array.from({ length: Math.max(0, previousChunks - chunks.length) }, (_, k) => String(chunks.length + k + 1))
    : (await store.list([...convPath(uid, conv.id), 'chunks'])).map(([id]) => id).filter((id) => Number(id) > chunks.length);
  for (const id of existing) await store.delete([...convPath(uid, conv.id), 'chunks', id]);
}

export async function deleteConversationParts(store: CloudStore, uid: string, id: string): Promise<void> {
  try {
    for (const [cid] of await store.list([...convPath(uid, id), 'chunks'])) await store.delete([...convPath(uid, id), 'chunks', cid]);
  } catch {}
  await store.delete(convPath(uid, id));
}

export async function loadConversationsParts(store: CloudStore, uid: string): Promise<Conversation[]> {
  const heads = await store.list(['users', uid, 'conversations']);
  const out: Conversation[] = [];
  for (const [id, head] of heads) {
    if (!head?.id) continue;
    const n = Number(head.cloudChunks) || 0;
    const chunks: Message[][] = [];
    for (let i = 1; i <= n; i += 1) {
      const c = await store.get([...convPath(uid, id), 'chunks', String(i)]);
      chunks.push(Array.isArray(c?.messages) ? c!.messages : []);
    }
    out.push(conversationFromCloudParts(head, chunks));
  }
  return out;
}

// ---------------------------------------------------------------- notes

export async function saveNoteParts(store: CloudStore, uid: string, note: NoteItem): Promise<void> {
  const pieces = splitString(note.content || '', Math.floor(CLOUD_PART_BYTES / 4));
  for (let i = 1; i < pieces.length; i += 1) await store.set([...notePath(uid, note.id), 'chunks', String(i)], { content: pieces[i] });
  await store.set(notePath(uid, note.id), { ...note, content: pieces[0], cloudChunks: pieces.length - 1, cloudLayout: 2 });
  for (const [cid] of await store.list([...notePath(uid, note.id), 'chunks'])) {
    if (Number(cid) >= pieces.length) await store.delete([...notePath(uid, note.id), 'chunks', cid]);
  }
}

export async function deleteNoteParts(store: CloudStore, uid: string, id: string): Promise<void> {
  try {
    for (const [cid] of await store.list([...notePath(uid, id), 'chunks'])) await store.delete([...notePath(uid, id), 'chunks', cid]);
  } catch {}
  await store.delete(notePath(uid, id));
}

export async function loadNotesParts(store: CloudStore, uid: string): Promise<NoteItem[]> {
  const out: NoteItem[] = [];
  for (const [id, head] of await store.list(['users', uid, 'notes'])) {
    if (!head?.id) continue;
    let content = typeof head.content === 'string' ? head.content : '';
    for (let i = 1; i <= (Number(head.cloudChunks) || 0); i += 1) {
      const c = await store.get([...notePath(uid, id), 'chunks', String(i)]);
      content += typeof c?.content === 'string' ? c.content : '';
    }
    const { cloudChunks, cloudLayout, ...rest } = head;
    out.push({ ...(rest as NoteItem), content });
  }
  return out;
}

// ---------------------------------------------------------------- fusion des conversations

function lastStamp(c: Conversation): number {
  const ms = c.messages || [];
  for (let i = ms.length - 1; i >= 0; i -= 1) {
    const t = Date.parse(ms[i].timestamp || '');
    if (Number.isFinite(t)) return t;
  }
  return 0;
}

/**
 * Union par id des conversations (documents individuels, ancien document unique, appareil).
 * Même id : la plus avancée gagne (plus de messages, sinon dernier message le plus récent) ;
 * les contenus lourds de l'appareil sont ensuite réinjectés.
 */
export function mergeConversationSources(sources: Conversation[][], local: Conversation[] = []): Conversation[] {
  const byId = new Map<string, Conversation>();
  const order: string[] = [];
  for (const list of [...sources, local]) {
    for (const c of list || []) {
      if (!c?.id) continue;
      const prev = byId.get(c.id);
      if (!prev) {
        byId.set(c.id, c);
        order.push(c.id);
        continue;
      }
      const a = prev.messages?.length || 0;
      const b = c.messages?.length || 0;
      if (b > a || (b === a && lastStamp(c) > lastStamp(prev))) byId.set(c.id, c);
    }
  }
  const localById = new Map(local.map((c) => [c.id, c]));
  return order.map((id) => {
    const c = byId.get(id)!;
    const l = localById.get(id);
    if (!l || l === c) return c;
    const lm = new Map((l.messages || []).map((m) => [m.id, m]));
    return { ...c, messages: (c.messages || []).map((m) => restoreHeavyFromLocal(m, lm.get(m.id))) };
  });
}

// ---------------------------------------------------------------- synchro incrémentale

/**
 * Pousse conversations et notes en documents individuels, en n'écrivant que ce qui a changé,
 * puis retire les anciens champs du document unique. Ne lève pas : renvoie ok=false au moindre échec
 * (le document unique n'est alors pas nettoyé, rien n'est perdu).
 */
export function createSplitSync(store: CloudStore) {
  const seen = new Map<string, string>();
  let legacyCleared = new Set<string>();
  return async function sync(
    uid: string,
    data: { conversations?: Conversation[]; notes?: NoteItem[]; deletedConversationIds?: string[]; deletedNoteIds?: string[] }
  ): Promise<{ ok: boolean; written: number }> {
    let ok = true;
    let written = 0;
    const run = async (key: string, payload: unknown, fn: () => Promise<void>) => {
      const fp = JSON.stringify(payload);
      if (seen.get(key) === fp) return;
      try {
        await fn();
        seen.set(key, fp);
        written += 1;
      } catch {
        ok = false;
      }
    };
    for (const c of data.conversations || []) {
      await run(`${uid}/c/${c.id}`, c, () => saveConversationParts(store, uid, c));
    }
    for (const n of data.notes || []) {
      await run(`${uid}/n/${n.id}`, n, () => saveNoteParts(store, uid, n));
    }
    for (const id of data.deletedNoteIds || []) {
      await run(`${uid}/n/${id}`, null, () => deleteNoteParts(store, uid, id));
    }
    for (const id of data.deletedConversationIds || []) {
      await run(`${uid}/c/${id}`, null, () => deleteConversationParts(store, uid, id));
    }
    if (ok && !legacyCleared.has(uid)) {
      try {
        await store.set(['users', uid, 'data', 'workspace'], { cloudLayout: 2 }, { merge: true, deleteFields: ['conversations', 'notes'] });
        legacyCleared.add(uid);
      } catch {
        ok = false;
      }
    }
    return { ok, written };
  };
}

/** Champs du document unique qui ne doivent plus y être écrits. */
export function workspaceDocPayload<T extends Record<string, any>>(data: T): Omit<T, 'conversations' | 'notes'> {
  const { conversations, notes, ...rest } = data;
  return rest;
}
