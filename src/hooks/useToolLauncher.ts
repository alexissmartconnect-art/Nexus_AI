import { useCallback, useRef, useState } from 'react';
import { describeToolError, launchTool, ToolLaunchHandlers, ToolLaunchResult } from '../lib/toolLauncher';

/** Ne ferme la surface qu'après acceptation. Les refus restent visibles. */
export function useToolLauncher(handlers: ToolLaunchHandlers, onSuccess?: () => void) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const launch = useCallback(async (toolId: string): Promise<ToolLaunchResult> => {
    if (busy.current) return { ok: false, error: 'Une ouverture est déjà en cours.' };
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await launchTool(toolId, handlers);
      if (result.ok === false) {
        setError(result.error);
      } else if (result.warning) {
        // Conserver la surface pour que l'avertissement ne disparaisse pas.
        setError(result.warning);
      } else {
        try { onSuccess?.(); }
        catch (cause) { setError(`Outil ouvert, mais fermeture du menu impossible : ${describeToolError(cause)}`); }
      }
      return result;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, [handlers.onNavigate, handlers.onOpenJarvis, handlers.onOpenTranscriber, onSuccess]);
  return { launch, pending, error };
}
