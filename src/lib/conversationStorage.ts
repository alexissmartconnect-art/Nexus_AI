/**
 * Historique des conversations sur l'appareil : lecture sans perte et écriture protégée.
 *
 * Règles :
 * - l'historique local s'affiche toujours, même si le cloud échoue ;
 * - on n'écrit dans la clé d'un compte qu'après l'avoir relue (sinon la liste « Session Principale »
 *   vide affichée pendant le chargement écrasait l'historique) ;
 * - les anciennes clés encore présentes (autres profils du compte, session invité du même navigateur)
 *   sont récupérées par union, sans jamais être supprimées.
 */
import type { Conversation } from '../types';

export interface ConvStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  readonly length: number;
  key(index: number): string | null;
}

export const GUEST_CONVERSATIONS_KEY = 'cockpit_session_unauth_conversations';

export function conversationsStorageKey(uid: string | null | undefined, profileId: string): string {
  if (!uid) return GUEST_CONVERSATIONS_KEY;
  return `cockpit_usr_${uid}_${profileId}_conversations`;
}

export function isConversationsStorageKey(key: string): boolean {
  return /^cockpit_(usr_.+|session_unauth)_conversations$/.test(key);
}

function readList(storage: ConvStorageLike, key: string): Conversation[] {
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c) => c && typeof c.id === 'string') : [];
  } catch {
    return [];
  }
}

const hasMessages = (c: Conversation) => Array.isArray(c.messages) && c.messages.length > 0;

/**
 * Toutes les conversations locales du compte : clé du profil courant d'abord, puis les autres profils
 * du compte, puis (si ce navigateur était celui de ce compte ou d'aucun) les conversations non vides
 * de la session invité. Doublons par id : la version la plus fournie gagne.
 */
export function readAllLocalConversations(
  storage: ConvStorageLike,
  uid: string,
  profileId: string,
  previousActiveUid: string | null | undefined
): Conversation[] {
  const primary = conversationsStorageKey(uid, profileId);
  const keys = [primary];
  const prefix = `cockpit_usr_${uid}_`;
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k !== primary && k.startsWith(prefix) && k.endsWith('_conversations')) keys.push(k);
    }
  } catch {}
  const lists = keys.map((k) => readList(storage, k));
  if (!previousActiveUid || previousActiveUid === uid) {
    lists.push(readList(storage, GUEST_CONVERSATIONS_KEY).filter(hasMessages));
  }
  const byId = new Map<string, Conversation>();
  for (const list of lists) {
    for (const c of list) {
      const prev = byId.get(c.id);
      if (!prev || (c.messages?.length || 0) > (prev.messages?.length || 0)) byId.set(c.id, c);
    }
  }
  return [...byId.values()];
}

/** Portée d'écriture d'un compte (toutes ses clés de profil) ou de la session invité. */
export function conversationsScope(uid: string | null | undefined): string {
  return uid ? `cockpit_usr_${uid}_` : GUEST_CONVERSATIONS_KEY;
}

/**
 * Écrit la liste seulement si l'historique de ce compte a déjà été relu (`hydratedScope`),
 * jamais pendant le chargement. Renvoie vrai si l'écriture a eu lieu.
 */
export function writeConversationsIfHydrated(
  storage: ConvStorageLike,
  key: string,
  hydratedScope: string | null,
  conversations: Conversation[]
): boolean {
  if (!hydratedScope || !isConversationsStorageKey(key)) return false;
  const inScope = hydratedScope === GUEST_CONVERSATIONS_KEY ? key === GUEST_CONVERSATIONS_KEY : key.startsWith(hydratedScope);
  if (!inScope) return false;
  try {
    storage.setItem(key, JSON.stringify(conversations));
    return true;
  } catch {
    return false;
  }
}
