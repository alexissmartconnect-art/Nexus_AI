/**
 * Raccourcis du chat : copier, coller, envoyer vers une note.
 * Logique pure (sans React) pour rester testable avec node:test.
 */
import type { NoteItem } from '../types';

export type CopyMethod = 'clipboard' | 'legacy';
export type CopyResult = { ok: true; method: CopyMethod } | { ok: false };

export interface CopyEnv {
  /** API presse-papiers moderne (absente en HTTP simple ou refusée). */
  writeText?: (text: string) => Promise<void>;
  /** Repli : textarea cachée + execCommand('copy'). */
  legacyCopy?: (text: string) => boolean;
}

/** Repli navigateur ancien / contexte non sécurisé. Ne fait rien hors navigateur. */
export function legacyCopyToClipboard(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  const previous = document.activeElement as HTMLElement | null;
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(area);
    try {
      previous?.focus?.();
    } catch {}
  }
}

export function defaultCopyEnv(): CopyEnv {
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  return {
    writeText: clip && typeof clip.writeText === 'function' ? (t) => clip.writeText(t) : undefined,
    legacyCopy: legacyCopyToClipboard,
  };
}

/** Copie avec repli : l'API moderne d'abord, puis la méthode historique. Ne lève jamais d'exception. */
export async function copyText(text: string, env: CopyEnv = defaultCopyEnv()): Promise<CopyResult> {
  if (!text) return { ok: false };
  if (env.writeText) {
    try {
      await env.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch {
      // permission refusée ou page non sécurisée : on tente le repli
    }
  }
  if (env.legacyCopy) {
    try {
      if (env.legacyCopy(text)) return { ok: true, method: 'legacy' };
    } catch {}
  }
  return { ok: false };
}

export type PasteFailure = 'unsupported' | 'denied' | 'empty' | 'error';
export type PasteResult = { ok: true; text: string } | { ok: false; reason: PasteFailure };

export interface PasteEnv {
  readText?: () => Promise<string>;
}

export function defaultPasteEnv(): PasteEnv {
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  return { readText: clip && typeof clip.readText === 'function' ? () => clip.readText() : undefined };
}

/** Lit le presse-papiers (permission demandée par le navigateur). Ne lève jamais d'exception. */
export async function readClipboardText(env: PasteEnv = defaultPasteEnv()): Promise<PasteResult> {
  if (!env.readText) return { ok: false, reason: 'unsupported' };
  try {
    const text = await env.readText();
    if (!text || !text.trim()) return { ok: false, reason: 'empty' };
    return { ok: true, text };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return { ok: false, reason: 'denied' };
    return { ok: false, reason: 'error' };
  }
}

export function pasteFailureMessage(reason: PasteFailure): string {
  switch (reason) {
    case 'denied':
      return 'Accès au presse-papiers refusé. Autorise-le dans le navigateur ou utilise Ctrl+V.';
    case 'unsupported':
      return 'Le navigateur ne permet pas le bouton Coller ici. Utilise Ctrl+V.';
    case 'empty':
      return 'Le presse-papiers est vide.';
    default:
      return 'Impossible de lire le presse-papiers. Utilise Ctrl+V.';
  }
}

/** Insère `text` à la sélection (remplace la sélection) et renvoie la nouvelle valeur et la position du curseur. */
export function insertTextAt(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  text: string,
): { value: string; caret: number } {
  const len = value.length;
  const start = Math.max(0, Math.min(Number.isFinite(selectionStart) ? selectionStart : len, len));
  const end = Math.max(start, Math.min(Number.isFinite(selectionEnd) ? selectionEnd : start, len));
  return { value: value.slice(0, start) + text + value.slice(end), caret: start + text.length };
}

// ------------------------------------------------------------------ notes

const SEPARATOR = '\n\n---\n\n';

function stripMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim();
}

/** Titre de note court tiré de la première ligne utile d'une réponse. */
export function noteTitleFromText(text: string, now: Date = new Date(), maxLen = 60): string {
  const fallback = `Réponse IA du ${now.toLocaleDateString('fr-FR')}`;
  for (const raw of (text || '').split('\n')) {
    const line = stripMarkdownLine(raw);
    if (line && !/^[-=]{3,}$/.test(line) && !line.startsWith('```')) {
      return line.length > maxLen ? `${line.slice(0, maxLen - 1).trimEnd()}…` : line;
    }
  }
  return fallback;
}

export function newNoteFromText(text: string, id: string, now: number, profileId?: string): NoteItem {
  const note: NoteItem = {
    id,
    title: noteTitleFromText(text, new Date(now)),
    content: text,
    updated: now,
  };
  if (profileId) note.profileId = profileId;
  return note;
}

/** Ajoute `text` à la fin d'une note existante (sans rien écraser). */
export function appendTextToNote(note: NoteItem, text: string, now: number): NoteItem {
  const current = note.content || '';
  const content = current.trim() ? `${current.replace(/\s+$/, '')}${SEPARATOR}${text}` : text;
  return { ...note, content, updated: now };
}

export interface AddToNotesTarget {
  /** Absent : nouvelle note. */
  noteId?: string;
}

export interface AddToNotesOutcome {
  notes: NoteItem[];
  noteId: string;
  title: string;
  created: boolean;
}

/**
 * Ajoute du texte aux notes : nouvelle note ou ajout à une note choisie (celle-ci passe en tête
 * de liste pour qu'elle s'ouvre directement). Une note introuvable devient une nouvelle note.
 */
export function addTextToNotes(
  notes: NoteItem[],
  text: string,
  target: AddToNotesTarget,
  opts: { now: number; newId: string; profileId?: string },
): AddToNotesOutcome {
  const existing = target.noteId ? notes.find((n) => n.id === target.noteId) : undefined;
  if (existing) {
    const updated = appendTextToNote(existing, text, opts.now);
    return {
      notes: [updated, ...notes.filter((n) => n.id !== existing.id)],
      noteId: updated.id,
      title: updated.title || 'Sans titre',
      created: false,
    };
  }
  const created = newNoteFromText(text, opts.newId, opts.now, opts.profileId);
  return { notes: [created, ...notes], noteId: created.id, title: created.title, created: true };
}

/** Les notes les plus récentes (sélecteur « Ajouter à… »). */
export function pickRecentNotes(notes: NoteItem[], limit = 5): NoteItem[] {
  return [...notes].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, limit);
}

/** Texte envoyé vers une note : la réponse seule, sans habillage technique. */
export function noteTextFromMessage(content: string): string {
  return (content || '').trim();
}

// ------------------------------------------------------------------ clavier

export type ChatShortcut = 'copy_last' | 'note_last' | 'paste';

export interface KeyEventLike {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  code?: string;
  key?: string;
}

export const CHAT_SHORTCUT_LABELS: Record<ChatShortcut, string> = {
  copy_last: 'Alt+Maj+C',
  note_last: 'Alt+Maj+N',
  paste: 'Alt+Maj+V',
};

/**
 * Raccourcis du chat : Alt+Maj+C (copier la dernière réponse), Alt+Maj+N (l'envoyer vers une note),
 * Alt+Maj+V (coller dans la saisie). Alt+Maj n'est utilisé par aucun raccourci d'outil (Alt+lettre).
 */
export function chatShortcutFromKeyEvent(e: KeyEventLike): ChatShortcut | undefined {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return undefined;
  const code = e.code || '';
  const key = (e.key || '').toLowerCase();
  if (code === 'KeyC' || key === 'c') return 'copy_last';
  if (code === 'KeyN' || key === 'n') return 'note_last';
  if (code === 'KeyV' || key === 'v') return 'paste';
  return undefined;
}
