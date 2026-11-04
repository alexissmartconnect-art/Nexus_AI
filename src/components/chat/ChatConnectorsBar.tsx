/**
 * Barre « connecteurs branchés » au-dessus de la zone de saisie du chat.
 *
 * Comme dans Arena, l'utilisateur voit D'UN COUP D'ŒIL quels services (MCP) sont
 * connectés à SON compte et quels outils l'assistant peut utiliser — pour travailler
 * dessus en connaissance de cause. Lecture seule ici : la gestion (connexion, pause,
 * outils autorisés) se fait sur la page Connecteurs.
 *
 * - Affichage instantané depuis le cache local, puis le serveur fait foi (`/api/mcp/servers`).
 * - Se met à jour à la connexion/déconnexion (événement `cockpit_mcp_changed`) et au
 *   retour de fenêtre (focus). Aucun secret n'est affiché (jetons masqués côté serveur).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plug, ChevronDown, ChevronUp, Settings2 } from 'lucide-react';
import {
  accountHeaders,
  cacheMcpServersLocally,
  getStoredMcpServers,
  usableMcpTools,
  type McpServerConfig,
} from '../../lib/mcpConnectors';

interface ChatConnectorsBarProps {
  /** Identifiant du compte connecté : on ne montre QUE ses connecteurs (isolation stricte). */
  userId?: string;
  onNavigateTab?: (tab: string) => void;
}

const STATUS_DOT: Record<string, string> = {
  ok: 'bg-emerald-400',
  reconnect: 'bg-amber-400',
  error: 'bg-rose-400',
};

export function ChatConnectorsBar({ userId, onNavigateTab }: ChatConnectorsBarProps) {
  const [servers, setServers] = useState<McpServerConfig[]>(() => getStoredMcpServers(userId));
  const [expanded, setExpanded] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    // Cache local d'abord (instantané), puis le serveur fait foi.
    setServers(getStoredMcpServers(userId));
    if (!userId) {
      setLoaded(true);
      return;
    }
    try {
      const res = await fetch('/api/mcp/servers', { headers: accountHeaders(userId) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.servers)) {
        setServers(data.servers);
        cacheMcpServersLocally(userId, data.servers);
      }
    } catch {
      /* Silencieux : le cache local reste affiché, pas de bulle d'erreur dans le chat. */
    } finally {
      setLoaded(true);
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
    const onChanged = () => {
      void refresh();
    };
    window.addEventListener('cockpit_mcp_changed', onChanged);
    window.addEventListener('focus', onChanged);
    return () => {
      window.removeEventListener('cockpit_mcp_changed', onChanged);
      window.removeEventListener('focus', onChanged);
    };
  }, [refresh]);

  const connected = servers.filter((s) => s.enabled !== false);
  const totalTools = connected.reduce((n, s) => n + usableMcpTools(s).length, 0);

  // Rien de branché : lien discret vers la page Connecteurs (pas de bruit).
  if (connected.length === 0) {
    if (!loaded) return null;
    return (
      <div className="flex items-center gap-2 px-1 pb-1.5 text-[11px] text-zinc-500" data-testid="chat-connectors-bar">
        <Plug className="h-3.5 w-3.5" />
        <span>Aucun connecteur branché.</span>
        {onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab('connecteurs')}
            className="text-teal-400 underline underline-offset-2 hover:text-teal-300"
          >
            Connecter un service
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="pb-1.5" data-testid="chat-connectors-bar">
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-teal-500/40 hover:bg-white/[0.07]"
          title="Connecteurs MCP branchés à ce compte — l'assistant peut les utiliser"
        >
          <Plug className="h-3.5 w-3.5 text-teal-400" />
          <span className="font-semibold">
            {connected.length} connecteur{connected.length > 1 ? 's' : ''}
          </span>
          <span className="text-zinc-500">
            · {totalTools} outil{totalTools > 1 ? 's' : ''}
          </span>
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
        {connected.map((s) => (
          <span
            key={s.id}
            className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-zinc-400"
          >
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[s.status || 'ok'] || 'bg-emerald-400'}`} />
            {s.name}
          </span>
        ))}
        {onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab('connecteurs')}
            className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] text-zinc-500 hover:text-teal-300"
            title="Gérer les connecteurs"
          >
            <Settings2 className="h-3 w-3" /> Gérer
          </button>
        )}
      </div>
      {expanded && (
        <div className="mt-1.5 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2">
          {connected.map((s) => {
            const tools = usableMcpTools(s);
            return (
              <div key={s.id}>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                  <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[s.status || 'ok'] || 'bg-emerald-400'}`} />
                  {s.name}
                  <span className="font-normal text-zinc-500">
                    ({tools.length} outil{tools.length > 1 ? 's' : ''})
                  </span>
                </div>
                {s.status === 'reconnect' && (
                  <p className="text-[10px] text-amber-400/80">Connexion expirée — à reconnecter depuis la page Connecteurs.</p>
                )}
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {tools.slice(0, 30).map((t) => (
                    <span
                      key={t.name}
                      className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${
                        t.readOnly === false ? 'bg-amber-500/10 text-amber-300' : 'bg-sky-500/10 text-sky-300'
                      }`}
                      title={t.description || t.name}
                    >
                      {t.name}
                    </span>
                  ))}
                  {tools.length > 30 && <span className="text-[9px] text-zinc-500">+{tools.length - 30}…</span>}
                </div>
              </div>
            );
          })}
          <p className="text-[9px] text-zinc-600">Les outils « écriture » (ambre) demandent toujours votre accord avant d'agir.</p>
        </div>
      )}
    </div>
  );
}

export default ChatConnectorsBar;
