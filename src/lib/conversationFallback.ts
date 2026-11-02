import type { Conversation } from '../types';

/** Conversation garantie : celle fournie, sinon une session vierge (jamais `undefined`). */
export function ensureConversation(conv: Conversation | undefined, profileId = 'default', now = Date.now()): Conversation {
  if (conv) return conv;
  return {
    id: `conv_${now}`,
    title: 'Session Principale',
    messages: [],
    model: 'gemini-3.5-flash',
    created: new Date(now).toISOString(),
    profileId,
  };
}

/** Remplace la conversation de même id, ou l'ajoute en tête si elle n'existe pas encore. */
export function upsertConversation(list: Conversation[], updated: Conversation): Conversation[] {
  return list.some((c) => c.id === updated.id)
    ? list.map((c) => (c.id === updated.id ? updated : c))
    : [updated, ...list];
}
