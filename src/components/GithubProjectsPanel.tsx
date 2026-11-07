import React, { useState } from 'react';
import { ArrowLeft, FileCode, Folder, GitBranch, Github, RefreshCw } from 'lucide-react';

type Repo = { repo: string; private: boolean; description: string; default_branch?: string };
type Branch = { name: string; protected: boolean };
type Entry = { name: string; path: string; type: string };
type FileData = { path: string; sha: string; content: string; truncated: boolean };
type Ticket = { number: number; title: string; url?: string; head?: string; base?: string };

const button = 'rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed';
const field = 'w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-sm text-white placeholder:text-zinc-500';

async function callGithub(tool: string, args: Record<string, unknown> = {}, confirmed = false): Promise<any> {
  const response = await fetch('/api/connectors/github/call', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, args, ...(confirmed ? { confirmed: true } : {}) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error || `Erreur HTTP ${response.status}`);
  return data;
}

/** Navigateur connecté à l'API GitHub via le coffre du compte, jamais au jeton du navigateur. */
export function GithubProjectsPanel() {
  const [repos, setRepos] = useState<Repo[]>([]);
  const [page, setPage] = useState(0);
  const [repo, setRepo] = useState<Repo | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState('');
  const [dir, setDir] = useState('.');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [file, setFile] = useState<FileData | null>(null);
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'files' | 'issues' | 'prs'>('files');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [head, setHead] = useState('');
  const [base, setBase] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const dirty = !!file && draft !== file.content;
  const mixedNewlines = !!file && /\r\n/.test(file.content) && /(^|[^\r])\n/.test(file.content);
  const encodeDraft = () => file && /\r\n/.test(file.content) && !mixedNewlines ? draft.replace(/\r?\n/g, '\r\n') : draft;
  const canLeave = () => !dirty || window.confirm('Abandonner les modifications non enregistrées ?');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : 'Erreur de connexion à GitHub.'); }
    finally { setBusy(false); }
  };
  const listRepos = (next: number) => void run(async () => {
    const result = await callGithub('github_list_repos', { page: next });
    setRepos(result.data); setPage(next);
  });
  const loadDir = async (selected: string, ref: string, path: string) => {
    const result = await callGithub('github_read_file', { repo: selected, path, ref });
    if (!Array.isArray(result.data)) throw new Error('Ce chemin ne désigne pas un dossier.');
    setDir(path); setEntries(result.data); setFile(null); setDraft('');
  };
  const selectRepo = (selected: Repo) => {
    if (!canLeave()) return;
    void run(async () => {
      const result = await callGithub('github_list_branches', { repo: selected.repo });
      const list: Branch[] = result.data;
      const defaultBranch = list.find(b => b.name === selected.default_branch)?.name || list[0]?.name;
      if (!defaultBranch) throw new Error('Aucune branche accessible dans ce dépôt.');
      await loadDir(selected.repo, defaultBranch, '.');
      setRepo(selected); setBranches(list); setBranch(defaultBranch); setTab('files'); setTickets([]); setTitle(''); setBody(''); setHead(''); setBase(defaultBranch);
    });
  };
  const changeBranch = (next: string) => {
    if (!repo || next === branch || !canLeave()) return;
    void run(async () => { await loadDir(repo.repo, next, '.'); setBranch(next); });
  };
  const openEntry = (entry: Entry) => {
    if (!repo || !canLeave()) return;
    void run(async () => {
      if (entry.type === 'dir') { await loadDir(repo.repo, branch, entry.path); return; }
      const result = await callGithub('github_read_file', { repo: repo.repo, path: entry.path, ref: branch });
      if (!result.data || Array.isArray(result.data) || typeof result.data.content !== 'string') throw new Error('Ce fichier ne peut pas être affiché.');
      setFile(result.data); setDraft(result.data.content); setMessage('');
    });
  };
  const save = () => {
    if (!repo || !file || !message.trim() || file.truncated || mixedNewlines || !dirty) return;
    if (!window.confirm(`Enregistrer ${file.path} dans ${repo.repo}, branche ${branch} ?\n\nUn commit sera créé : ${message.trim()}${branch === repo.default_branch ? '\nAttention : branche principale.' : ''}`)) return;
    void run(async () => {
      const result = await callGithub('github_update_file', { repo: repo.repo, path: file.path, branch, sha: file.sha, content: encodeDraft(), message }, true);
      if (!result.data?.sha) { setFile(null); setDraft(''); throw new Error('Commit envoyé, mais GitHub n’a pas renvoyé le SHA. Rechargez le fichier avant de continuer.'); }
      setFile({ ...file, sha: result.data.sha, content: encodeDraft() }); setDraft(encodeDraft()); setMessage(''); setNotice(result.summary);
    });
  };
  const showTab = (next: 'files' | 'issues' | 'prs') => {
    if (!repo || !canLeave()) return;
    void run(async () => {
      if (next === 'files') await loadDir(repo.repo, branch, dir);
      else { const r = await callGithub(next === 'issues' ? 'github_list_issues' : 'github_list_prs', { repo: repo.repo }); setTickets(r.data); setFile(null); setDraft(''); }
      setTab(next); setTitle(''); setBody('');
    });
  };
  const create = () => {
    if (!repo || !title.trim()) return;
    const args = tab === 'issues' ? { repo: repo.repo, title, body } : { repo: repo.repo, title, body, head, base };
    if (tab === 'prs' && (!head || !base || head === base)) { setError('Choisissez deux branches différentes.'); return; }
    if (!window.confirm(tab === 'issues' ? `Créer le ticket « ${title} » dans ${repo.repo} ?` : `Ouvrir la PR « ${title} » dans ${repo.repo} : ${head} → ${base} ?`)) return;
    void run(async () => {
      const r = await callGithub(tab === 'issues' ? 'github_create_issue' : 'github_open_pr', args, true);
      setTitle(''); setBody(''); setNotice(r.summary);
      try { const list = await callGithub(tab === 'issues' ? 'github_list_issues' : 'github_list_prs', { repo: repo.repo }); setTickets(list.data); }
      catch { setNotice(`${r.summary}. Actualisez la liste pour le voir.`); }
    });
  };

  return <section aria-label="Gestionnaire de projets GitHub" className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4" data-testid="github-projects">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-sm font-bold text-white"><Github size={16} /> Mes projets GitHub</h2><p className="mt-1 text-xs text-zinc-400">API GitHub directe · actions d’écriture soumises à confirmation</p></div><button className={button} disabled={busy} onClick={() => { if (canLeave()) { setRepo(null); setFile(null); listRepos(1); } }}><RefreshCw size={14} className="inline" /> Actualiser les dépôts</button></div>
    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-200">{notice}</p>}
    {busy && <p role="status" className="text-xs text-zinc-400">Chargement GitHub…</p>}
    {!repo ? <div className="space-y-2">
      {page === 0 ? <button className={button} disabled={busy} onClick={() => listRepos(1)}>Charger mes dépôts</button> : <><p className="text-xs text-zinc-400">Page {page} · 50 dépôts maximum par page</p>{repos.length === 0 && <p className="text-xs text-zinc-400">Aucun dépôt accessible sur cette page.</p>}
      <ul className="space-y-1">{repos.map(r => <li key={r.repo}><button disabled={busy} onClick={() => selectRepo(r)} className="w-full rounded-lg border border-white/10 px-3 py-2 text-left hover:bg-white/5"><span className="text-sm font-semibold text-white">{r.repo}</span><span className="ml-2 text-xs text-zinc-400">{r.private ? 'Privé' : 'Public'}</span>{r.description && <span className="mt-1 block text-xs text-zinc-400">{r.description}</span>}</button></li>)}</ul>
      <div className="flex gap-2"><button className={button} disabled={busy || page <= 1} onClick={() => listRepos(page - 1)}>Précédent</button><button className={button} disabled={busy || repos.length < 50} onClick={() => listRepos(page + 1)}>Suivant</button></div></>}
    </div> : <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><button className={button} disabled={busy} onClick={() => { if (canLeave()) { setRepo(null); setFile(null); } }}><ArrowLeft size={14} className="inline" /> Dépôts</button><strong className="text-sm text-white">{repo.repo}</strong></div>
      <div className="flex flex-wrap gap-2">{(['files', 'issues', 'prs'] as const).map(t => <button key={t} className={`${button} ${tab === t ? 'border-indigo-400 bg-indigo-500/20' : ''}`} disabled={busy} aria-pressed={tab === t} onClick={() => showTab(t)}>{t === 'files' ? 'Fichiers' : t === 'issues' ? 'Tickets' : 'Pull requests'}</button>)}</div>
      {tab === 'files' ? <div className="space-y-3">
        <label className="block text-xs text-zinc-300"><GitBranch size={14} className="inline" /> Branche (100 premières) <select aria-label="Branche" className={`${field} mt-1`} value={branch} disabled={busy} onChange={e => changeBranch(e.target.value)}>{branches.map(b => <option value={b.name} key={b.name}>{b.name}{b.protected ? ' · protégée' : ''}{b.name === repo.default_branch ? ' · principale' : ''}</option>)}</select></label>
        <div className="flex items-center justify-between gap-2"><span className="break-all text-xs text-zinc-400">/{dir === '.' ? '' : dir}</span>{dir !== '.' && <button className={button} disabled={busy} onClick={() => { if (canLeave()) void run(() => loadDir(repo.repo, branch, dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '.')); }}>Dossier parent</button>}</div>
        <ul className="max-h-64 space-y-1 overflow-auto">{entries.map(e => <li key={e.path}><button className="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-200 hover:bg-white/10 disabled:opacity-40" disabled={busy || !['file','dir'].includes(e.type)} onClick={() => openEntry(e)}>{e.type === 'dir' ? <Folder size={14} className="mr-2 inline" /> : <FileCode size={14} className="mr-2 inline" />}{e.name}</button></li>)}</ul>
        {file && <div className="space-y-2"><div className="break-all text-xs font-semibold text-white">{file.path}</div>{mixedNewlines && <p className="text-xs text-amber-300">Fins de ligne mixtes : modification désactivée pour préserver le fichier.</p>}{file.truncated && <p className="text-xs text-amber-300">Fichier tronqué : modification désactivée pour éviter toute perte.</p>}<textarea aria-label="Contenu du fichier" spellCheck={false} disabled={busy} className={`${field} min-h-64 font-mono text-xs`} value={draft} readOnly={file.truncated || mixedNewlines} onChange={e => setDraft(e.target.value)} /><input className={field} aria-label="Message de commit" disabled={busy} placeholder="Message de commit" value={message} onChange={e => setMessage(e.target.value)} /><button className={button} disabled={busy || file.truncated || mixedNewlines || !dirty || !message.trim() || draft.length > 60000} onClick={save}>Enregistrer sur GitHub</button><p className="text-xs text-zinc-400">Un commit sera créé sur la branche sélectionnée. Limite : 60 000 caractères.</p></div>}
      </div> : <div className="space-y-3"><p className="text-xs text-zinc-400">{tab === 'issues' ? 'Tickets ouverts' : 'Pull requests ouvertes'} · 30 maximum</p><ul className="space-y-2">{tickets.map(t => <li key={t.number} className="text-sm text-zinc-200">#{t.number} · {t.title}{t.head && <span className="block text-xs text-zinc-400">{t.head} → {t.base}</span>}{t.url && /^https:\/\/github\.com\//.test(t.url) && <a className="text-xs text-indigo-300 underline" href={t.url} target="_blank" rel="noreferrer">Voir sur GitHub</a>}</li>)}</ul>{!tickets.length && <p className="text-xs text-zinc-400">Aucun élément ouvert.</p>}
        <h3 className="text-sm font-semibold text-white">{tab === 'issues' ? 'Créer un ticket' : 'Ouvrir une pull request'}</h3><input className={field} aria-label="Titre" disabled={busy} placeholder="Titre" value={title} onChange={e => setTitle(e.target.value)} maxLength={256} /><textarea className={field} aria-label="Description" disabled={busy} placeholder="Description (facultatif)" value={body} onChange={e => setBody(e.target.value)} maxLength={20000} />
        {tab === 'prs' && <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs text-zinc-300">Branche source<select className={`${field} mt-1`} value={head} disabled={busy} onChange={e => setHead(e.target.value)}><option value="">Choisir…</option>{branches.map(b => <option key={b.name}>{b.name}</option>)}</select></label><label className="text-xs text-zinc-300">Branche cible<select className={`${field} mt-1`} value={base} disabled={busy} onChange={e => setBase(e.target.value)}>{branches.map(b => <option key={b.name}>{b.name}</option>)}</select></label></div>}
        <button className={button} disabled={busy || !title.trim()} onClick={create}>{tab === 'issues' ? 'Créer le ticket' : 'Ouvrir la PR'}</button>
      </div>}
    </div>}
  </section>;
}
