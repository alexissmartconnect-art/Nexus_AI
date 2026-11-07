/**
 * Connecteur GitHub (couche d'outils intégrée) + durcissement MCP (DNS, liste blanche) + masquage.
 * Aucun appel réseau réel : fetch simulé.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerConnectorRoutes } from '../server/connectors/routes';
import { registerMcpRoutes, isToolAllowed } from '../server/mcp/routes';
import { runGithubTool, validateGithubArgs, GITHUB_TOOL_MAP } from '../server/connectors/github';
import { GITHUB_AGENT_TOOLS } from '../server/agent/tools/github';
import { clearAccountMemoryStoreForTests, getAccountState, maskAccountRecord, saveAccountState } from '../server/account/store';

const TOKEN = 'github_pat_TESTTOKEN_0123456789abcdef';

function fakeGithub(calls: Array<{ url: string; method: string; auth: string; body?: any }>): typeof fetch {
  return (async (url: any, init: any) => {
    const u = String(url);
    calls.push({ url: u, method: init?.method || 'GET', auth: init?.headers?.Authorization || '', body: init?.body ? JSON.parse(init.body) : undefined });
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (!u.startsWith('https://api.github.com/')) return json({ message: 'bad host' }, 500);
    if (init?.headers?.Authorization !== `Bearer ${TOKEN}`) return json({ message: 'Bad credentials' }, 401);
    if (u.endsWith('/user')) return json({ login: 'kwark' });
    if (u.includes('/user/repos')) return json([{ full_name: 'kwark/nexus', private: true, html_url: 'h', updated_at: 'd' }, { full_name: 'kwark/autre', private: false }]);
    if (u.includes('/contents/')) return json({ encoding: 'base64', content: Buffer.from('bonjour').toString('base64'), path: 'README.md', size: 7, sha: 's' });
    if (u.endsWith('/issues') && init?.method === 'POST') return json({ number: 12, html_url: 'https://github.com/kwark/nexus/issues/12' }, 201);
    if (u.includes('/issues?')) return json([{ number: 1, title: 'bug', user: { login: 'a' } }, { number: 2, title: 'pr', pull_request: {} }]);
    return json({ message: 'Not Found' }, 404);
  }) as typeof fetch;
}

async function start(fetchImpl: typeof fetch) {
  const app = express();
  app.use(express.json());
  (app.locals as any).connectorFetchImpl = fetchImpl;
  (app.locals as any).mcpFetchImpl = fetchImpl;
  (app.locals as any).mcpLookup = async (h: string) => (h === 'evil.example.com' ? ['10.0.0.5'] : ['93.184.216.34']);
  registerConnectorRoutes(app);
  registerMcpRoutes(app);
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (uid: string, method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'x-account-uid': uid }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: (await res.json()) as any };
  };
  return { server, call };
}

describe('Connecteur GitHub', () => {
  beforeEach(() => clearAccountMemoryStoreForTests());

  it('valide les arguments (dépôt, chemin)', () => {
    assert.throws(() => validateGithubArgs(GITHUB_TOOL_MAP.github_read_file, { repo: 'pas-un-depot', path: 'a' }));
    assert.throws(() => validateGithubArgs(GITHUB_TOOL_MAP.github_read_file, { repo: 'a/b', path: '../secret' }));
    assert.deepEqual(validateGithubArgs(GITHUB_TOOL_MAP.github_read_file, { repo: 'a/b', path: 'README.md' }), { repo: 'a/b', path: 'README.md' });
  });

  it('lit un fichier et liste les tickets sans PR', async () => {
    const calls: any[] = [];
    const f = await runGithubTool('github_read_file', { repo: 'kwark/nexus', path: 'README.md' }, { token: TOKEN, fetchImpl: fakeGithub(calls) });
    assert.equal((f.data as any).content, 'bonjour');
    const i = await runGithubTool('github_list_issues', { repo: 'kwark/nexus' }, { token: TOKEN, fetchImpl: fakeGithub(calls) });
    assert.equal((i.data as any[]).length, 1);
  });

  it('connexion : jeton vérifié, stocké masqué, comptes hermétiques', async () => {
    const calls: any[] = [];
    const { server, call } = await start(fakeGithub(calls));
    try {
      const bad = await call('alice', 'POST', '/api/connectors/github', { token: 'github_pat_WRONG_0000000000000000' });
      assert.equal(bad.status, 401);
      const ok = await call('alice', 'POST', '/api/connectors/github', { token: TOKEN });
      assert.equal(ok.status, 200);
      assert.equal(ok.data.login, 'kwark');
      assert.ok(!JSON.stringify(ok.data).includes(TOKEN));
      const st = await call('alice', 'GET', '/api/connectors');
      assert.equal(st.data.github.connected, true);
      assert.ok(!JSON.stringify(st.data).includes(TOKEN));
      // Masquage de l'état de compte renvoyé au navigateur
      assert.ok(!JSON.stringify(maskAccountRecord(getAccountState('alice'))).includes(TOKEN));
      // Bob ne voit rien et ne peut rien appeler
      const bob = await call('bob', 'GET', '/api/connectors');
      assert.equal(bob.data.github.connected, false);
      const bobCall = await call('bob', 'POST', '/api/connectors/github/call', { tool: 'github_list_repos' });
      assert.equal(bobCall.status, 401);
      // Déconnexion
      await call('alice', 'DELETE', '/api/connectors/github');
      assert.equal((await call('alice', 'GET', '/api/connectors')).data.github.connected, false);
    } finally {
      server.close();
    }
  });

  it('écriture : refusée sans confirmation explicite, faite avec', async () => {
    const calls: any[] = [];
    const { server, call } = await start(fakeGithub(calls));
    try {
      await call('alice', 'POST', '/api/connectors/github', { token: TOKEN });
      const n = calls.length;
      const pending = await call('alice', 'POST', '/api/connectors/github/call', { tool: 'github_create_issue', args: { repo: 'kwark/nexus', title: 'Test' } });
      assert.equal(pending.status, 409);
      assert.equal(pending.data.code, 'NEEDS_CONFIRMATION');
      assert.equal(calls.length, n, 'aucun appel GitHub sans confirmation');
      const done = await call('alice', 'POST', '/api/connectors/github/call', { tool: 'github_create_issue', args: { repo: 'kwark/nexus', title: 'Test' }, confirmed: true });
      assert.equal(done.status, 200);
      assert.match(done.data.summary, /#12/);
      const read = await call('alice', 'POST', '/api/connectors/github/call', { tool: 'github_list_repos', args: { query: 'nexus' } });
      assert.equal(read.data.data.length, 1);
    } finally {
      server.close();
    }
  });

  it('outil agent : écriture refusée par l’utilisateur => aucun appel GitHub', async () => {
    const calls: any[] = [];
    const tool = GITHUB_AGENT_TOOLS.find((t) => t.name === 'github_comment')!;
    assert.equal(tool.confirm, 'always');
    const out = await tool.run!({ keys: { githubToken: TOKEN }, fetchImpl: fakeGithub(calls), signal: new AbortController().signal, confirm: async () => false } as any, { repo: 'kwark/nexus', number: 3, body: 'hi' });
    assert.equal(out.ok, false);
    assert.equal(calls.length, 0);
    assert.equal(GITHUB_AGENT_TOOLS.find((t) => t.name === 'github_read_file')!.confirm, 'never');
  });
});

describe('MCP générique : durcissement', () => {
  beforeEach(() => clearAccountMemoryStoreForTests());

  it('refuse un hôte qui résout vers une IP privée (DNS)', async () => {
    const { server, call } = await start(fakeGithub([]));
    try {
      const r = await call('alice', 'POST', '/api/mcp/discover', { url: 'https://evil.example.com/mcp' });
      assert.equal(r.status, 400);
      assert.equal(r.data.code, 'MCP_SSRF_BLOCKED');
      const r2 = await call('alice', 'POST', '/api/mcp/discover', { url: 'http://169.254.169.254/' });
      assert.equal(r2.status, 400);
    } finally {
      server.close();
    }
  });

  it('liste blanche : seuls les outils découverts et autorisés passent', async () => {
    const rec = { id: 'm', name: 'x', url: 'https://x/mcp', enabled: true, tools: [{ name: 'a' }, { name: 'b' }], allowedTools: ['a'] };
    assert.equal(isToolAllowed(rec, 'a'), true);
    assert.equal(isToolAllowed(rec, 'b'), false);
    assert.equal(isToolAllowed(rec, 'inconnu'), false);
    assert.equal(isToolAllowed({ ...rec, allowedTools: undefined }, 'b'), true);
  });

  it('une copie masquée ne supprime pas le jeton MCP enregistré', () => {
    saveAccountState('alice', { settings: { mcpServers: [{ id: 'm1', url: 'https://x/mcp', authToken: 'secret-token-123456' }] } });
    const masked = maskAccountRecord(getAccountState('alice'));
    assert.ok(!JSON.stringify(masked).includes('secret-token-123456'));
    saveAccountState('alice', { settings: { mcpServers: (masked.settings as any).mcpServers } });
    assert.equal((getAccountState('alice').settings as any).mcpServers[0].authToken, 'secret-token-123456');
  });
});

describe('Gestion directe des projets GitHub', () => {
  beforeEach(() => clearAccountMemoryStoreForTests());
  const sha = 'a'.repeat(40);
  const repo = 'kwark/nexus';
  const args = { repo, path: 'src/test.txt', branch: 'feature/demo', sha, content: '  Bonjour\n\n', message: 'Modifier le fichier' };
  function projectGithub(calls: any[], conflict = false): typeof fetch {
    return (async (url: any, init: any) => {
      const u = String(url); const method = init.method; const body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ url: u, method, body, auth: init.headers.Authorization });
      const json = (x: any, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
      if (u.endsWith('/user')) return json({ login: 'kwark' });
      if (u.includes('/branches?')) return json([{ name: 'feature/demo', protected: false }]);
      if (method === 'PUT' && u.includes('/contents/')) return conflict ? json({ message: 'sha does not match' }, 409) : json({ content: { path: args.path, sha: 'b'.repeat(40) }, commit: { sha: 'c'.repeat(40) } });
      if (u.includes('/contents/?')) return json([{ name: 'src', path: 'src', type: 'dir' }]);
      if (u.includes('/contents/')) return json({ path: args.path, encoding: 'base64', sha, size: 11, content: Buffer.from(args.content).toString('base64') });
      return json({ message: 'Not found' }, 404);
    }) as typeof fetch;
  }
  it('liste les branches et la racine et conserve la branche encodée', async () => {
    const calls: any[] = [];
    const deps = { token: TOKEN, fetchImpl: projectGithub(calls) };
    assert.equal((await runGithubTool('github_list_branches', { repo }, deps)).data instanceof Array, true);
    const root = await runGithubTool('github_read_file', { repo, path: '.', ref: 'feature/demo' }, deps);
    assert.equal((root.data as any[])[0].path, 'src');
    assert.match(calls[1].url, /contents\/\?ref=feature%2Fdemo$/);
    assert.ok(calls.every(c => c.url.startsWith('https://api.github.com/')));
  });
  it('écriture avec SHA : pas de PUT sans confirmation ; préserve exactement le contenu et la branche', async () => {
    const calls: any[] = []; const { server, call } = await start(projectGithub(calls));
    try {
      await call('alice', 'POST', '/api/connectors/github', { token: TOKEN });
      const pending = await call('alice', 'POST', '/api/connectors/github/call', { tool: 'github_update_file', args });
      assert.equal(pending.status, 409);
      assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
      const result = await call('alice', 'POST', '/api/connectors/github/call', { tool: 'github_update_file', args, confirmed: true });
      assert.equal(result.status, 200);
      const put = calls.find(c => c.method === 'PUT');
      assert.equal(put.body.sha, sha); assert.equal(put.body.branch, 'feature/demo');
      assert.equal(Buffer.from(put.body.content, 'base64').toString(), args.content);
      assert.ok(!JSON.stringify(result.data).includes(TOKEN));
    } finally { server.close(); }
  });
  it('refuse les chemins dangereux et SHA invalides, accepte un fichier vide et rapporte un conflit', async () => {
    assert.throws(() => validateGithubArgs(GITHUB_TOOL_MAP.github_update_file, { ...args, path: '../secrets' }));
    assert.throws(() => validateGithubArgs(GITHUB_TOOL_MAP.github_update_file, { ...args, sha: 'bad' }));
    assert.equal(validateGithubArgs(GITHUB_TOOL_MAP.github_update_file, { ...args, content: '' }).content, '');
    await assert.rejects(runGithubTool('github_update_file', args, { token: TOKEN, fetchImpl: projectGithub([], true) }), (e: any) => e.status === 409 && /rechargez/.test(e.message));
  });
  it('empêche la modification de fichiers binaires et signale les fichiers tronqués', async () => {
    const response = (content: Buffer) => (async () => new Response(JSON.stringify({ encoding: 'base64', content: content.toString('base64'), path: 'a', size: content.length, sha }), { status: 200 })) as typeof fetch;
    await assert.rejects(runGithubTool('github_read_file', { repo, path: 'a' }, { token: TOKEN, fetchImpl: response(Buffer.from([0xff, 0xfe])) }), /binaire/);
    const data = await runGithubTool('github_read_file', { repo, path: 'a' }, { token: TOKEN, fetchImpl: response(Buffer.from('a'.repeat(60001))) });
    assert.equal((data.data as any).truncated, true);
  });
});
