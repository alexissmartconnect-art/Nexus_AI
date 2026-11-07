/**
 * Connecteur GitHub intégré (couche d'outils compatible MCP).
 *
 * Choix : appels directs à l'API REST officielle (https://api.github.com) avec le jeton
 * personnel (fine-grained PAT) de CHAQUE compte, plutôt qu'une dépendance au serveur MCP
 * distant de GitHub. Raisons : hôte fixe (aucun SSRF possible), pas de session MCP à
 * maintenir, schémas d'outils stables et testables, contrôle fin des écritures (chaque
 * écriture exige une confirmation explicite). Le serveur MCP officiel reste utilisable via
 * l'option générique « serveur MCP distant » (https://api.githubcopilot.com/mcp/).
 *
 * Le jeton n'est jamais journalisé ni renvoyé : seules les réponses GitHub filtrées sortent.
 */

export const GITHUB_API = 'https://api.github.com';
export const GITHUB_TIMEOUT_MS = 15_000;

export interface GithubArgSpec {
  type: 'string' | 'number';
  description: string;
  required?: boolean;
  max?: number;
  /** Conserver les espaces et accepter un fichier vide. */
  preserve?: boolean;
}

export interface GithubToolDef {
  name: string;
  description: string;
  /** true : modifie GitHub, confirmation explicite obligatoire. */
  write: boolean;
  args: Record<string, GithubArgSpec>;
}

const repo: GithubArgSpec = { type: 'string', description: 'Dépôt au format propriétaire/nom', required: true, max: 200 };

export const GITHUB_TOOLS: GithubToolDef[] = [
  { name: 'github_list_repos', write: false, description: 'Liste mes dépôts GitHub (les plus récents).', args: { query: { type: 'string', description: 'Filtre optionnel sur le nom de la page', max: 100 }, page: { type: 'number', description: 'Page de 50 dépôts (1 par défaut)' } } },
  { name: 'github_list_branches', write: false, description: 'Liste les branches d’un dépôt.', args: { repo } },
  { name: 'github_read_file', write: false, description: "Lit un fichier d'un dépôt.", args: { repo, path: { type: 'string', description: 'Chemin du fichier', required: true, max: 500 }, ref: { type: 'string', description: 'Branche ou commit (optionnel)', max: 200 } } },
  { name: 'github_search_code', write: false, description: 'Cherche du code dans un dépôt.', args: { repo, query: { type: 'string', description: 'Texte à chercher', required: true, max: 200 } } },
  { name: 'github_list_issues', write: false, description: 'Liste les tickets ouverts.', args: { repo } },
  { name: 'github_list_prs', write: false, description: 'Liste les pull requests ouvertes.', args: { repo } },
  { name: 'github_update_file', write: true, description: 'Modifie un fichier texte existant sur une branche avec son SHA (confirmation requise).', args: { repo, path: { type: 'string', description: 'Chemin du fichier', required: true, max: 500 }, branch: { type: 'string', description: 'Branche cible', required: true, max: 200 }, sha: { type: 'string', description: 'SHA du fichier lu', required: true, max: 40 }, content: { type: 'string', description: 'Contenu texte complet', required: true, max: 60000, preserve: true }, message: { type: 'string', description: 'Message de commit', required: true, max: 256 } } },
  { name: 'github_create_issue', write: true, description: 'Crée un ticket (confirmation requise).', args: { repo, title: { type: 'string', description: 'Titre', required: true, max: 256 }, body: { type: 'string', description: 'Description', max: 20_000 } } },
  { name: 'github_open_pr', write: true, description: 'Ouvre une pull request (confirmation requise).', args: { repo, title: { type: 'string', description: 'Titre', required: true, max: 256 }, head: { type: 'string', description: 'Branche source', required: true, max: 200 }, base: { type: 'string', description: 'Branche cible', required: true, max: 200 }, body: { type: 'string', description: 'Description', max: 20_000 } } },
  { name: 'github_comment', write: true, description: 'Commente un ticket ou une PR (confirmation requise).', args: { repo, number: { type: 'number', description: 'Numéro du ticket ou de la PR', required: true }, body: { type: 'string', description: 'Commentaire', required: true, max: 20_000 } } },
];

export const GITHUB_TOOL_MAP: Record<string, GithubToolDef> = Object.fromEntries(GITHUB_TOOLS.map((t) => [t.name, t]));

export class GithubError extends Error {
  constructor(message: string, readonly status = 502, readonly code = 'GITHUB_ERROR') {
    super(message);
    this.name = 'GithubError';
  }
}

const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

/** Valide et normalise les arguments ; lève GithubError(400) sinon. */
export function validateGithubArgs(tool: GithubToolDef, raw: unknown): Record<string, string | number> {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, string | number> = {};
  for (const [k, spec] of Object.entries(tool.args)) {
    const v = input[k];
    if (v === undefined || v === null || (v === '' && !spec.preserve)) {
      if (spec.required) throw new GithubError(`Champ « ${k} » requis.`, 400, 'BAD_ARGS');
      continue;
    }
    if (spec.type === 'number') {
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isInteger(n) || n < 1) throw new GithubError(`Champ « ${k} » : entier positif attendu.`, 400, 'BAD_ARGS');
      out[k] = n;
    } else {
      if (typeof v !== 'string') throw new GithubError(`Champ « ${k} » : texte attendu.`, 400, 'BAD_ARGS');
      const s = spec.preserve ? v : v.trim();
      if (spec.required && !spec.preserve && !s) throw new GithubError(`Champ « ${k} » requis.`, 400, 'BAD_ARGS');
      if (spec.max && s.length > spec.max) throw new GithubError(`Champ « ${k} » trop long.`, 400, 'BAD_ARGS');
      out[k] = s;
    }
  }
  if (typeof out.repo === 'string' && (!REPO_RE.test(out.repo) || ['.', '..'].includes(out.repo.split('/')[1]))) throw new GithubError('Dépôt invalide (attendu : propriétaire/nom).', 400, 'BAD_ARGS');
  if (typeof out.path === 'string' && (out.path.startsWith('/') || /[\\\x00-\x1f]/.test(out.path) || (out.path !== '.' && out.path.split('/').some(p => !p || p === '.' || p === '..')))) throw new GithubError('Chemin de fichier invalide.', 400, 'BAD_ARGS');
  if (nameIsUpdate(tool) && (out.path === '.' || !/^[a-f0-9]{40}$/i.test(String(out.sha || '')))) throw new GithubError('Chemin ou SHA de fichier invalide.', 400, 'BAD_ARGS');
  return out;
}

function nameIsUpdate(tool: GithubToolDef): boolean { return tool.name === 'github_update_file'; }

export interface GithubDeps {
  token: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const enc = (s: string) => s.split('/').map(encodeURIComponent).join('/');

async function gh(deps: GithubDeps, method: string, path: string, body?: unknown): Promise<any> {
  const token = (deps.token || '').trim();
  if (!token) throw new GithubError('GitHub non connecté : ajoutez votre jeton dans Connecteurs.', 401, 'NOT_CONNECTED');
  const signals = [AbortSignal.timeout(deps.timeoutMs ?? GITHUB_TIMEOUT_MS)];
  if (deps.signal) signals.push(deps.signal);
  let res: Response;
  try {
    res = await (deps.fetchImpl || fetch)(`${GITHUB_API}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Nexus-III',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.any(signals),
    });
  } catch (err: any) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new GithubError(timeout ? 'GitHub ne répond pas (délai dépassé).' : 'GitHub injoignable.', 504, 'GITHUB_UNREACHABLE');
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const msg = typeof json?.message === 'string' ? json.message.slice(0, 200) : `HTTP ${res.status}`;
    if (res.status === 401) throw new GithubError('Jeton GitHub refusé (expiré ou révoqué).', 401, 'BAD_TOKEN');
    if (res.status === 409 || res.status === 422) throw new GithubError(`GitHub : ${msg}. Le fichier a peut-être changé ou la branche est protégée ; rechargez-le.`, res.status, 'GITHUB_CONFLICT');
    if (res.status === 403 || res.status === 404) throw new GithubError(`Accès refusé ou introuvable : ${msg}. Vérifiez les permissions du jeton.`, res.status, 'FORBIDDEN');
    throw new GithubError(`GitHub : ${msg}`, 502);
  }
  return json;
}

/** Vérifie le jeton ; renvoie l'identifiant GitHub (login). */
export async function verifyGithubToken(deps: GithubDeps): Promise<{ login: string }> {
  const me = await gh(deps, 'GET', '/user');
  return { login: String(me?.login || '') };
}

const MAX_FILE_CHARS = 60_000;

/** Exécute un outil GitHub. Ne vérifie PAS la confirmation : c'est le rôle de l'appelant. */
export async function runGithubTool(name: string, rawArgs: unknown, deps: GithubDeps): Promise<{ summary: string; data: unknown }> {
  const tool = GITHUB_TOOL_MAP[name];
  if (!tool) throw new GithubError(`Outil GitHub inconnu : ${name}`, 400, 'UNKNOWN_TOOL');
  const a = validateGithubArgs(tool, rawArgs);
  const r = typeof a.repo === 'string' ? enc(a.repo) : '';
  switch (name) {
    case 'github_list_repos': {
      const list: any[] = await gh(deps, 'GET', `/user/repos?per_page=50&sort=updated&page=${Number(a.page || 1)}`);
      const q = String(a.query || '').toLowerCase();
      const items = (list || []).filter((x) => !q || String(x.full_name).toLowerCase().includes(q))
        .map((x) => ({ repo: x.full_name, private: !!x.private, description: x.description || '', updated: x.updated_at, url: x.html_url, default_branch: x.default_branch }));
      return { summary: `${items.length} dépôt(s)`, data: items };
    }
    case 'github_list_branches': {
      const list: any[] = await gh(deps, 'GET', `/repos/${r}/branches?per_page=100`);
      return { summary: `${list.length} branche(s) (100 maximum)`, data: list.map(x => ({ name: x.name, protected: !!x.protected })) };
    }
    case 'github_read_file': {
      const ref = a.ref ? `?ref=${encodeURIComponent(String(a.ref))}` : '';
      const f = await gh(deps, 'GET', `/repos/${r}/contents/${a.path === '.' ? '' : enc(String(a.path))}${ref}`);
      if (Array.isArray(f)) return { summary: `Dossier (${f.length} éléments)`, data: f.map((x: any) => ({ name: x.name, type: x.type, path: x.path })) };
      if (f?.encoding !== 'base64' || typeof f.content !== 'string') throw new GithubError('Fichier illisible (trop gros ou binaire).', 422, 'UNREADABLE');
      let content: string;
      try { content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.from(f.content, 'base64')); }
      catch { throw new GithubError('Fichier binaire ou non UTF-8 : modification indisponible.', 422, 'UNREADABLE'); }
      if (content.includes('\0')) throw new GithubError('Fichier binaire : modification indisponible.', 422, 'UNREADABLE');
      return { summary: `${f.path} (${f.size} octets)`, data: { path: f.path, sha: f.sha, truncated: content.length > MAX_FILE_CHARS, content: content.slice(0, MAX_FILE_CHARS) } };
    }
    case 'github_search_code': {
      const q = encodeURIComponent(`${a.query} repo:${a.repo}`);
      const s = await gh(deps, 'GET', `/search/code?per_page=20&q=${q}`);
      const items = (s?.items || []).map((x: any) => ({ path: x.path, url: x.html_url }));
      return { summary: `${items.length} résultat(s)`, data: items };
    }
    case 'github_list_issues': {
      const list: any[] = await gh(deps, 'GET', `/repos/${r}/issues?state=open&per_page=30`);
      const items = (list || []).filter((x) => !x.pull_request).map((x) => ({ number: x.number, title: x.title, author: x.user?.login, updated: x.updated_at, url: x.html_url }));
      return { summary: `${items.length} ticket(s) ouvert(s)`, data: items };
    }
    case 'github_list_prs': {
      const list: any[] = await gh(deps, 'GET', `/repos/${r}/pulls?state=open&per_page=30`);
      const items = (list || []).map((x) => ({ number: x.number, title: x.title, head: x.head?.ref, base: x.base?.ref, author: x.user?.login, url: x.html_url }));
      return { summary: `${items.length} PR ouverte(s)`, data: items };
    }
    case 'github_update_file': {
      const x = await gh(deps, 'PUT', `/repos/${r}/contents/${enc(String(a.path))}`, { message: a.message, content: Buffer.from(String(a.content), 'utf8').toString('base64'), sha: a.sha, branch: a.branch });
      return { summary: `Fichier ${a.path} modifié sur ${a.branch}`, data: { path: x.content?.path, sha: x.content?.sha, commit: x.commit?.sha, url: x.commit?.html_url } };
    }
    case 'github_create_issue': {
      const x = await gh(deps, 'POST', `/repos/${r}/issues`, { title: a.title, body: a.body || '' });
      return { summary: `Ticket #${x.number} créé`, data: { number: x.number, url: x.html_url } };
    }
    case 'github_open_pr': {
      const x = await gh(deps, 'POST', `/repos/${r}/pulls`, { title: a.title, head: a.head, base: a.base, body: a.body || '' });
      return { summary: `PR #${x.number} ouverte`, data: { number: x.number, url: x.html_url } };
    }
    case 'github_comment': {
      const x = await gh(deps, 'POST', `/repos/${r}/issues/${a.number}/comments`, { body: a.body });
      return { summary: `Commentaire ajouté sur #${a.number}`, data: { url: x.html_url } };
    }
  }
  throw new GithubError(`Outil GitHub inconnu : ${name}`, 400, 'UNKNOWN_TOOL');
}

/** Résumé lisible d'une écriture pour la carte de confirmation. */
export function describeGithubWrite(name: string, a: Record<string, unknown>): string {
  if (name === 'github_update_file') return `Modifier ${a.path} sur ${a.repo} (branche ${a.branch}) — commit « ${a.message} »`;
  if (name === 'github_create_issue') return `Créer le ticket « ${a.title} » dans ${a.repo}`;
  if (name === 'github_open_pr') return `Ouvrir la PR « ${a.title} » (${a.head} → ${a.base}) dans ${a.repo}`;
  if (name === 'github_comment') return `Commenter #${a.number} dans ${a.repo}`;
  return `${name} sur ${a.repo}`;
}
