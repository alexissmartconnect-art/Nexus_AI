import { useEffect, useRef, useState } from 'react';
import { setMcpConfirmHandler, type McpConfirmRequest } from '../lib/mcpConnectors';

/** Fenêtre de confirmation affichée avant toute action MCP qui peut modifier des données. */
export default function McpConfirmHost() {
  const [req, setReq] = useState<(McpConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMcpConfirmHandler((r) => new Promise<boolean>((resolve) => setReq({ ...r, resolve })));
    return () => setMcpConfirmHandler(null);
  }, []);

  useEffect(() => {
    if (!req) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = (ok: boolean) => { req?.resolve(ok); setReq(null); };
  if (!req) return null;
  const args = JSON.stringify(req.args, null, 2);
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/60 p-3" onClick={() => close(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="mcp-confirm-title" aria-describedby="mcp-confirm-desc"
        className="w-full max-w-md rounded-2xl bg-zinc-900 border border-amber-500/40 p-5 text-zinc-100 shadow-xl"
        onClick={(e) => e.stopPropagation()}>
        <h2 id="mcp-confirm-title" className="text-lg font-semibold">Autoriser cette action ?</h2>
        <p id="mcp-confirm-desc" className="mt-2 text-sm text-zinc-300">
          L’assistant veut utiliser <strong>{req.tool}</strong> sur <strong>{req.serverName}</strong>.
          Cette action peut <strong>créer, modifier ou supprimer</strong> des données dans ce service.
        </p>
        {req.description && <p className="mt-2 text-xs text-zinc-400">{req.description.slice(0, 240)}</p>}
        {args !== '{}' && (
          <details className="mt-3 text-xs"><summary className="cursor-pointer text-zinc-400">Voir les détails envoyés</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded bg-black/40 p-2 whitespace-pre-wrap break-all">{args.slice(0, 2000)}</pre>
          </details>
        )}
        <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button type="button" className="min-h-11 rounded-lg px-4 py-2 bg-zinc-800 hover:bg-zinc-700" onClick={() => close(false)}>Refuser</button>
          <button ref={okRef} type="button" className="min-h-11 rounded-lg px-4 py-2 bg-amber-500 text-black font-semibold hover:bg-amber-400" onClick={() => close(true)}>Autoriser une fois</button>
        </div>
      </div>
    </div>
  );
}
