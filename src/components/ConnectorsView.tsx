/**
 * Page « Connecteurs » : une carte par connecteur, un champ, un bouton, un voyant d'état.
 * GitHub (outils intégrés) + « Serveur MCP distant » générique (URL + jeton).
 * Les jetons partent au coffre chiffré du compte et ne reviennent jamais en clair.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { OllamaLocalCard } from './OllamaLocalCard';
import { Github, Plug, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';

interface GithubStatus { connected: boolean; hint: string; login: string; tools: { name: string; description: string; write: boolean }[] }
interface McpStatus { id: string; name: string; url: string; enabled: boolean; hasAuthToken: boolean; tools: string[]; allowedTools?: string[] }

const card: React.CSSProperties = { background: 'var(--studio-surface)', border: '1px solid var(--studio-border)', borderRadius: 16, padding: 20 };
const input: React.CSSProperties = { flex: 1, minWidth: 0, background: 'var(--studio-bg)', border: '1px solid var(--studio-border)', borderRadius: 10, padding: '10px 12px', color: 'inherit', fontSize: 14 };
const btn: React.CSSProperties = { background: '#4f46e5', color: '#fff', border: 0, borderRadius: 10, padding: '10px 16px', fontWeight: 600, fontSize: 14, cursor: 'pointer' };

function Dot({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.85 }}>
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 99, background: ok ? '#10b981' : '#94a3b8' }} />
      {label}
    </span>
  );
}

async function api(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `Erreur HTTP ${res.status}`);
  return data;
}

export function ConnectorsView() {
  const [gh, setGh] = useState<GithubStatus | null>(null);
  const [mcp, setMcp] = useState<McpStatus[]>([]);
  const [token, setToken] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const d = await api('/api/connectors');
      setGh(d.github);
      setMcp(d.mcpServers || []);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const run = async (key: string, fn: () => Promise<string>) => {
    setBusy(key); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); await refresh(); }
    catch (e: any) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(null); }
  };

  const connectGithub = () => run('gh', async () => {
    const d = await api('/api/connectors/github', { method: 'POST', body: JSON.stringify({ token: token.trim() }) });
    setToken('');
    return `GitHub connecté (${d.login}).`;
  });
  const disconnectGithub = () => run('gh-off', async () => {
    await api('/api/connectors/github', { method: 'DELETE' });
    return 'GitHub déconnecté.';
  });
  const addMcp = () => run('mcp', async () => {
    const d = await api('/api/mcp/discover', { method: 'POST', body: JSON.stringify({ url: mcpUrl.trim(), authToken: mcpToken.trim() || undefined }) });
    setMcpUrl(''); setMcpToken('');
    return `Serveur MCP ajouté : ${d.tools?.length ?? 0} outil(s).`;
  });

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: 24, display: 'grid', gap: 16 }} data-testid="connectors-view">
      <header>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Connecteurs</h1>
        <p style={{ opacity: 0.7, fontSize: 14, margin: '6px 0 0' }}>Branchez vos outils : l’agent peut les utiliser. Chaque écriture vous est demandée avant d’être faite.</p>
      </header>

      {msg && (
        <div role="status" style={{ ...card, padding: 12, display: 'flex', gap: 8, alignItems: 'center', borderColor: msg.ok ? '#10b981' : '#f59e0b' }}>
          {msg.ok ? <CheckCircle2 size={16} color="#10b981" /> : <AlertTriangle size={16} color="#f59e0b" />}
          <span style={{ fontSize: 14 }}>{msg.text}</span>
        </div>
      )}

      <OllamaLocalCard />

      <section style={card} aria-label="GitHub">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <strong style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Github size={18} /> GitHub</strong>
          <Dot ok={!!gh?.connected} label={gh?.connected ? `Connecté${gh.login ? ` · ${gh.login}` : ''} (${gh.hint})` : 'Non connecté'} />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={input} type="password" autoComplete="off" placeholder={gh?.connected ? 'Remplacer le jeton…' : 'Jeton GitHub (github_pat_…)'} value={token} onChange={(e) => setToken(e.target.value)} aria-label="Jeton GitHub" />
          <button style={btn} disabled={!token.trim() || busy !== null} onClick={connectGithub}>
            {busy === 'gh' ? <Loader2 size={16} className="animate-spin" /> : 'Connecter'}
          </button>
        </div>
        <p style={{ fontSize: 12, opacity: 0.65, margin: '8px 0 0' }}>
          Créez un jeton « fine-grained » sur <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">github.com/settings/tokens</a> (lecture : Contents, Issues, Pull requests ; écriture si vous voulez créer tickets et PR).
          {gh?.connected && <> · <button onClick={disconnectGithub} style={{ background: 'none', border: 0, color: '#ef4444', cursor: 'pointer', fontSize: 12, padding: 0 }}>Déconnecter</button></>}
        </p>
        {gh?.connected && (
          <p style={{ fontSize: 12, opacity: 0.65, margin: '6px 0 0' }}>
            Outils : {gh.tools.map((t) => `${t.name.replace('github_', '')}${t.write ? ' ✋' : ''}`).join(', ')} (✋ = confirmation)
          </p>
        )}
      </section>

      <section style={card} aria-label="Serveur MCP distant">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <strong style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Plug size={18} /> Serveur MCP distant</strong>
          <Dot ok={mcp.length > 0} label={`${mcp.length} serveur(s)`} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input style={input} placeholder="https://… (URL du serveur MCP)" value={mcpUrl} onChange={(e) => setMcpUrl(e.target.value)} aria-label="URL MCP" />
          <input style={{ ...input, flex: '0 1 200px' }} type="password" autoComplete="off" placeholder="Jeton (optionnel)" value={mcpToken} onChange={(e) => setMcpToken(e.target.value)} aria-label="Jeton MCP" />
          <button style={btn} disabled={!mcpUrl.trim() || busy !== null} onClick={addMcp}>
            {busy === 'mcp' ? <Loader2 size={16} className="animate-spin" /> : 'Ajouter'}
          </button>
        </div>
        {mcp.length > 0 && (
          <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gap: 6 }}>
            {mcp.map((s) => (
              <li key={s.id} style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span><Dot ok={s.enabled} label={s.name} /> <span style={{ opacity: 0.6 }}>· {s.tools.length} outil(s){s.hasAuthToken ? ' · jeton ✓' : ''}</span></span>
              </li>
            ))}
          </ul>
        )}
        <p style={{ fontSize: 12, opacity: 0.65, margin: '8px 0 0' }}>Adresses locales ou privées refusées. Délai max 20 s par appel.</p>
      </section>
    </div>
  );
}

export default ConnectorsView;
