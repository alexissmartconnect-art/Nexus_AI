import React from 'react';

/** Pas de toast « réussi » : ouvrir un studio ne prouve pas que son API fonctionne. */
export function ToolFeedback({ error, pending = false }: { error?: string | null; pending?: boolean }) {
  if (error) return <div role="alert" className="m-3 rounded-lg border border-red-500/50 bg-red-950 p-3 text-sm text-red-100">{error}</div>;
  if (pending) return <div role="status" className="m-3 text-sm text-slate-500">Ouverture en cours…</div>;
  return null;
}
