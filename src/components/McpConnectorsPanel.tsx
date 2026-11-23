import { ProgressBar } from './ProgressBar';
import { useCallback, useEffect, useRef, useState } from 'react';
// Liste statique (aucun secret) embarquée : les cartes « en un clic » s'affichent même si /api/mcp/servers échoue.
import { MCP_PRESETS } from '../../server/mcp/presets';
import { accountHeaders, cacheMcpServersLocally, resolveActiveAccountUid, type McpServerConfig, type McpToolDefinition } from '../lib/mcpConnectors';

interface Preset { id: string; name: string; description: string; url: string; auth: 'oauth' | 'token' | 'none'; emoji?: string; tokenUrl?: string; tokenHelp?: string; tokenPlaceholder?: string; tokenOptional?: boolean }

const STATUS: Record<string, { label: string; cls: string }> = {
  ok: { label: 'Connecté', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  reconnect: { label: 'À reconnecter', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  error: { label: 'Erreur', cls: 'bg-red-500/15 text-red-300 border-red-500/40' },
  paused: { label: 'En pause', cls: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/40' },
};

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(path, { ...init, headers: accountHeaders(resolveActiveAccountUid()) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.detail || data?.message || data?.error || `Erreur ${res.status}`);
  return data;
}

export default function McpConnectorsPanel() {
  const [servers, setServers] = useState<McpServerConfig[]>([]);
  const [presets, setPresets] = useState<Preset[]>(() => MCP_PRESETS as Preset[]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [tokenFor, setTokenFor] = useState<Preset | null>(null);
  const [token, setToken] = useState('');
  const [custom, setCustom] = useState({ open: false, name: '', url: '', token: '' });
  const [openTools, setOpenTools] = useState<string | null>(null);
  // Retour visible à chaque clic : le formulaire de clé et les messages s'affichent hors de l'écran
  // (sous/au-dessus de la grille) — on les amène à l'écran et on place le curseur dans la clé.
  const tokenFormRef = useRef<HTMLFormElement | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!tokenFor) return;
    tokenFormRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    tokenFormRef.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [tokenFor]);
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [notice]);

  const refresh = useCallback(async () => {
    try {
      const d = await call('/api/mcp/servers');
      setServers(d.servers || []);
      if (Array.isArray(d.presets) && d.presets.length) setPresets(d.presets);
      cacheMcpServersLocally(resolveActiveAccountUid(), d.servers || []);
      // Previent le chat (ChatConnectorsBar) que la liste des connecteurs a changé.
      window.dispatchEvent(new CustomEvent('cockpit_mcp_changed'));
    } catch (e: any) {
      const auth = /401|authentification/i.test(String(e?.message));
      setNotice({ ok: false, text: auth ? 'Session non reconnue par le serveur : reconnecte-toi (Google) puis réessaie. Les connecteurs restent listés ci-dessous.' : e.message });
    }
  }, []);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const r = p.get('mcp_oauth');
    if (r) {
      setNotice({ ok: r === 'ok', text: p.get('mcp_msg') || (r === 'ok' ? 'Connexion réussie.' : 'La connexion a échoué.') });
      ['mcp_oauth', 'mcp_msg', 'tab'].forEach((k) => p.delete(k));
      const q = p.toString();
      window.history.replaceState(null, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
    }
    refresh();
  }, [refresh]);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key); setNotice(null);
    try { const msg = await fn(); if (msg) setNotice({ ok: true, text: msg }); await refresh(); }
    catch (e: any) { await refresh(); setNotice({ ok: false, text: e.message }); }
    finally { setBusy(null); }
  };

  const connectPreset = (p: Preset, tok?: string) => run(p.id, async () => {
    if (p.auth === 'oauth') {
      const d = await call('/api/mcp/oauth/start', { method: 'POST', body: JSON.stringify({ presetId: p.id }) });
      if (!d?.authorizeUrl) throw new Error(`${p.name} : le serveur n'a pas renvoyé de page de connexion. Réessayez plus tard.`);
      window.location.href = d.authorizeUrl;
      return `Ouverture de la page de connexion ${p.name}…`;
    }
    const d = await call('/api/mcp/discover', { method: 'POST', body: JSON.stringify({ presetId: p.id, name: p.name, url: p.url, authToken: tok || undefined }) });
    setTokenFor(null); setToken('');
    return `${p.name} connecté : ${(d.tools || []).length} outil(s) disponible(s).`;
  });

  const reconnect = (s: McpServerConfig) => {
    if (s.authKind === 'oauth') return run(s.id, async () => {
      const d = await call('/api/mcp/oauth/start', { method: 'POST', body: JSON.stringify({ serverId: s.id }) });
      if (!d?.authorizeUrl) throw new Error(`${s.name} : le serveur n'a pas renvoyé de page de connexion.`);
      window.location.href = d.authorizeUrl;
      return `Ouverture de la page de connexion ${s.name}…`;
    });
    const p = presets.find((x) => x.id === (s as any).presetId);
    setTokenFor(p || { id: s.id, name: s.name, description: '', url: s.url, auth: 'token' });
  };

  const connectedPresetIds = new Set(servers.map((s) => (s as any).presetId).filter(Boolean));

  return (
    <section aria-labelledby="mcp-title" className="space-y-4">
      <div>
        <h3 id="mcp-title" className="text-lg font-semibold">Connecteurs MCP</h3>
        <p className="text-sm text-zinc-400">Branchez vos services pour que l’assistant puisse y lire des informations — et, avec votre accord à chaque fois, y agir.</p>
      </div>

      <ProgressBar
        id="mcpBusyProgress"
        active={!!busy}
        compact
        label={busy && /:t$/.test(busy) ? 'Mise à jour des outils…' : 'Connexion et test du connecteur…'}
      />
      {notice && <div ref={noticeRef} role="status" className={`rounded-lg border p-3 text-sm ${notice.ok ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-red-500/40 bg-red-500/10'}`}>{notice.text}</div>}

      {servers.length > 0 && (
        <ul className="space-y-3" aria-label="Connecteurs branchés">
          {servers.map((s) => {
            const st = STATUS[s.enabled === false ? 'paused' : s.status || 'ok'];
            const tools = s.tools || [];
            const allowed = s.allowedTools;
            const isOn = (t: McpToolDefinition) => !allowed || allowed.includes(t.name);
            const toggle = (t: McpToolDefinition) => {
              const cur = allowed || tools.map((x) => x.name);
              const next = isOn(t) ? cur.filter((n) => n !== t.name) : [...cur, t.name];
              run(`${s.id}:t`, () => call(`/api/mcp/servers/${encodeURIComponent(s.id)}`, { method: 'PATCH', body: JSON.stringify({ allowedTools: next }) }).then(() => undefined));
            };
            return (
              <li key={s.id} className="rounded-xl border border-zinc-700 bg-zinc-900/60 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-base">{s.name}</strong>
                  <span className={`rounded-full border px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                  <span className="text-xs text-zinc-500">{tools.filter(isOn).length}/{tools.length} outils actifs</span>
                </div>
                {s.status && s.status !== 'ok' && s.statusDetail && <p className="mt-1 text-sm text-zinc-300">{s.statusDetail}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="min-h-10 rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700 disabled:opacity-50" disabled={!!busy}
                    onClick={() => run(s.id, async () => { const d = await call(`/api/mcp/servers/${encodeURIComponent(s.id)}/test`, { method: 'POST' }); return `${d.detail || `${s.name} répond.`}${d.newTools?.length ? ` Nouveaux outils : ${d.newTools.join(', ')}.` : ''}`; })}>
                    {busy === s.id ? 'Test…' : 'Tester la connexion'}</button>
                  {s.status === 'reconnect' || s.status === 'error' ? (
                    <button type="button" className="min-h-10 rounded-lg bg-amber-500 px-3 text-sm font-semibold text-black" onClick={() => reconnect(s)}>Reconnecter</button>
                  ) : null}
                  <button type="button" className="min-h-10 rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700" aria-expanded={openTools === s.id} onClick={() => setOpenTools(openTools === s.id ? null : s.id)}>Outils</button>
                  <button type="button" className="min-h-10 rounded-lg bg-zinc-800 px-3 text-sm hover:bg-zinc-700" disabled={!!busy}
                    onClick={() => run(s.id, () => call(`/api/mcp/servers/${encodeURIComponent(s.id)}`, { method: 'PATCH', body: JSON.stringify({ enabled: s.enabled === false }) }).then(() => undefined))}>
                    {s.enabled === false ? 'Réactiver' : 'Mettre en pause'}</button>
                  <button type="button" className="min-h-10 rounded-lg px-3 text-sm text-red-300 hover:bg-red-500/10" disabled={!!busy}
                    onClick={() => { if (window.confirm(`Déconnecter ${s.name} ? Les accès enregistrés seront effacés.`)) run(s.id, () => call(`/api/mcp/servers/${encodeURIComponent(s.id)}`, { method: 'DELETE' }).then(() => `${s.name} déconnecté.`)); }}>
                    Déconnecter</button>
                </div>
                {openTools === s.id && (
                  <fieldset className="mt-3 space-y-1">
                    <legend className="text-xs text-zinc-400">Cochez les outils que l’assistant peut utiliser. Les outils « écriture » demandent toujours votre accord.</legend>
                    {tools.length === 0 && <p className="text-sm text-zinc-500">Aucun outil trouvé — cliquez sur « Tester la connexion ».</p>}
                    {tools.map((t) => (
                      <label key={t.name} className="flex items-start gap-3 rounded-lg p-2 hover:bg-zinc-800/60">
                        <input type="checkbox" className="mt-1 h-4 w-4" checked={isOn(t)} onChange={() => toggle(t)} />
                        <span className="min-w-0">
                          <span className="font-mono text-sm break-all">{t.annotations?.title || t.name}</span>
                          {t.readOnly === false ? <span className="ml-2 rounded bg-amber-500/20 px-1.5 text-[11px] text-amber-300">écriture</span> : <span className="ml-2 rounded bg-sky-500/15 px-1.5 text-[11px] text-sky-300">lecture</span>}
                          {t.description && <span className="block text-xs text-zinc-400">{t.description.slice(0, 160)}</span>}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div>
        <h4 className="mb-2 text-sm font-semibold text-zinc-300">Ajouter en un clic</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {presets.map((p) => (
            <div key={p.id} className="flex flex-col rounded-xl border border-zinc-700 bg-zinc-900/40 p-3">
              <strong><span aria-hidden="true">{p.emoji} </span>{p.name}</strong>
              <p className="flex-1 text-xs text-zinc-400">{p.description}</p>
              <p className="mt-1 text-[11px] text-zinc-500">{p.auth === 'oauth' ? 'Connexion sécurisée avec votre compte' : p.auth === 'token' ? (p.tokenOptional ? 'Clé facultative' : 'Clé d’accès requise') : 'Aucun compte nécessaire'}</p>
              <button type="button" disabled={!!busy || connectedPresetIds.has(p.id)}
                className="mt-2 min-h-10 rounded-lg bg-indigo-500 px-3 text-sm font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                aria-label={`Connecter ${p.name}`}
                onClick={() => (p.auth === 'token' ? (setTokenFor(p), setToken('')) : connectPreset(p))}>
                {connectedPresetIds.has(p.id) ? 'Déjà connecté' : busy === p.id ? 'Connexion…' : p.auth === 'oauth' ? 'Se connecter' : 'Connecter'}</button>
            </div>
          ))}
        </div>
      </div>

      {tokenFor && (
        <form ref={tokenFormRef} className="rounded-xl border border-indigo-500/40 bg-zinc-900 p-4 space-y-2" onSubmit={(e) => { e.preventDefault(); connectPreset(tokenFor, token.trim()); }}>
          <h4 className="font-semibold">Connecter {tokenFor.name}</h4>
          <ol className="list-decimal pl-5 text-sm text-zinc-300 space-y-1">
            <li>Ouvrez la page {tokenFor.tokenUrl ? <a className="text-indigo-300 underline" href={tokenFor.tokenUrl} target="_blank" rel="noreferrer">de création de clé ↗</a> : 'de votre compte'} et créez une clé.{tokenFor.tokenHelp && <span className="block text-xs text-zinc-400">{tokenFor.tokenHelp}</span>}</li>
            <li>Copiez-la puis collez-la ci-dessous. Elle reste chiffrée sur nos serveurs et n’est jamais réaffichée.</li>
          </ol>
          <label className="block text-sm">Clé d’accès{tokenFor.tokenOptional ? ' (facultative)' : ''}
            <input type="password" autoComplete="off" value={token} placeholder={tokenFor.tokenPlaceholder} onChange={(e) => setToken(e.target.value)} className="mt-1 w-full min-h-10 rounded-lg bg-zinc-800 px-3" required={!tokenFor.tokenOptional} />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={!!busy} className="min-h-10 rounded-lg bg-indigo-500 px-4 text-sm font-semibold text-white">{busy ? 'Connexion…' : 'Connecter'}</button>
            <button type="button" className="min-h-10 rounded-lg bg-zinc-800 px-4 text-sm" onClick={() => setTokenFor(null)}>Annuler</button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-zinc-800 p-3">
        <button type="button" className="text-sm text-zinc-300 underline" aria-expanded={custom.open} onClick={() => setCustom({ ...custom, open: !custom.open })}>Autre serveur MCP (avancé)</button>
        {custom.open && (
          <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); run('custom', async () => {
            const d = await call('/api/mcp/discover', { method: 'POST', body: JSON.stringify({ name: custom.name || undefined, url: custom.url.trim(), authToken: custom.token.trim() || undefined }) });
            setCustom({ open: false, name: '', url: '', token: '' });
            return `Serveur ajouté : ${(d.tools || []).length} outil(s).`;
          }); }}>
            <label className="text-sm">Nom<input className="mt-1 w-full min-h-10 rounded-lg bg-zinc-800 px-3" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Mon serveur" /></label>
            <label className="text-sm">Adresse (https)<input type="url" required className="mt-1 w-full min-h-10 rounded-lg bg-zinc-800 px-3" value={custom.url} onChange={(e) => setCustom({ ...custom, url: e.target.value })} placeholder="https://exemple.com/mcp" /></label>
            <label className="text-sm">Clé (facultative)<input type="password" autoComplete="off" className="mt-1 w-full min-h-10 rounded-lg bg-zinc-800 px-3" value={custom.token} onChange={(e) => setCustom({ ...custom, token: e.target.value })} /></label>
            <button type="submit" disabled={!!busy} className="min-h-10 rounded-lg bg-indigo-500 px-4 text-sm font-semibold text-white">{busy === 'custom' ? 'Test…' : 'Tester et ajouter'}</button>
          </form>
        )}
      </div>
    </section>
  );
}
