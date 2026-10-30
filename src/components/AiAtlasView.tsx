import React, { useEffect, useRef, useState } from 'react';
import type { AtlasCommand } from '../lib/aiAtlas';

type AtlasWindow = Window & { nexusAtlas?: { execute: (command: AtlasCommand) => string } };

/** Kept outside the animated tab router: local commands also work while chatting. */
export function AiAtlasView({ visible, onOpenChat }: { visible: boolean; onOpenChat: () => void }) {
  const [loaded, setLoaded] = useState(visible);
  const frame = useRef<HTMLIFrameElement>(null);
  const pending = useRef<Array<{ expiresAt: number; command: AtlasCommand; resolve: (s: string) => void; reject: (e: Error) => void }>>([]);
  const run = (request: typeof pending.current[number]) => {
    try {
      if (Date.now() >= request.expiresAt) throw new Error('Commande AI Atlas expirée, aucune action effectuée.');
      const api = (frame.current?.contentWindow as AtlasWindow | null)?.nexusAtlas;
      if (!api) throw new Error('Impossible de charger AI Atlas. Vérifiez le stockage local du navigateur.');
      request.resolve(api.execute(request.command));
    } catch (error) { request.reject(error instanceof Error ? error : new Error(String(error))); }
  };
  useEffect(() => { if (visible) setLoaded(true); }, [visible]);
  useEffect(() => {
    const listener = (event: Event) => {
      const request = (event as CustomEvent<typeof pending.current[number]>).detail;
      setLoaded(true);
      if ((frame.current?.contentWindow as AtlasWindow | null)?.nexusAtlas) run(request);
      else pending.current.push(request);
    };
    window.addEventListener('nexus_atlas_command', listener);
    return () => {
      window.removeEventListener('nexus_atlas_command', listener);
      pending.current.splice(0).forEach(r => r.reject(new Error('AI Atlas fermé.')));
    };
  }, []);
  return <section hidden={!visible} className="w-full pb-20 lg:pb-6" aria-label="AI Atlas">
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm text-zinc-300">
      <span>AI Atlas · Annuaire, prompts et notes · Pilotage depuis le chat avec <code>/atlas aide</code></span>
      <button className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-black" onClick={onOpenChat}>Piloter depuis le chat</button>
    </div>
    {loaded && <iframe ref={frame} src="/ai-atlas.html" title="AI Atlas — Le cockpit des IA" className="w-full border-0" style={{ height: 'calc(100dvh - 160px)', minHeight: 500 }} onLoad={() => pending.current.splice(0).forEach(run)} />}
  </section>;
}
