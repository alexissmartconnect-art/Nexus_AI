import { useMemo } from 'react';
import type { ApiKeyRecord } from '../types';
import type { ClientToolHandlers } from '../lib/agent/clientTools';
import { DECK_TIMEOUT_MS, generateDeckForAgent } from '../lib/agent/deckTask';

/** Outils client de l'agent : une note (sans navigation) et une présentation (pipeline du Studio). */
export function useAgentHandlers(apiKeys: ApiKeyRecord[], onCreateNote?: (title: string, content: string) => void): ClientToolHandlers {
  return useMemo<ClientToolHandlers>(
    () => ({
      createNote: onCreateNote,
      createPresentation: (input, signal, onProgress) => {
        const guard = new AbortController();
        const onAbort = () => guard.abort();
        signal.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => guard.abort(), DECK_TIMEOUT_MS);
        return generateDeckForAgent(input, apiKeys, guard.signal, onProgress).finally(() => {
          clearTimeout(timer);
          signal.removeEventListener('abort', onAbort);
        });
      },
    }),
    [apiKeys, onCreateNote],
  );
}
