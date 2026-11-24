// Connecteurs MCP : préréglages, lecture/écriture, confirmation, test/pause/outils/déconnexion, OAuth, masquage.
import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { registerMcpRoutes } from '../server/mcp/routes';
import { MCP_PRESETS, isReadOnlyTool, findPreset } from '../server/mcp/presets';
import { clearAccountMemoryStoreForTests, getAccountState, saveAccountState, maskAccountSettings, deleteAccountState } from '../server/account/store';

const TOOLS = [
  { name: 'search_pages', description: 'Cherche' },
  { name: 'create_page', description: 'Crée une page' },
  { name: 'fetch', annotations: { readOnlyHint: true } },
];

function mockFetch(opts: { oauth?: boolean; token?: string; seen?: any[] } = {}) {
  const issued = 'at-123';
  return (async (input: any, init?: any) => {
    const url = String(input);
    const body = init?.body ? String(init.body) : '';
    opts.seen?.push({ url, headers: init?.headers || {}, body });
    const json = (o: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...h } });
    if (url.includes('/.well-known/oauth-protected-resource')) return json({ resource: 'https://mcp.notion.com/mcp', authorization_servers: ['https://auth.notion.com'] });
    if (url.includes('/.well-known/oauth-authorization-server')) return json({ authorization_endpoint: 'https://auth.notion.com/authorize', token_endpoint: 'https://auth.notion.com/token', registration_endpoint: 'https://auth.notion.com/register' });
    if (url.endsWith('/register')) return json({ client_id: 'cid-1' }, 201);
    if (url.endsWith('/token')) return json({ access_token: issued, refresh_token: 'rt-secret', expires_in: 3600 });
    let rpc: any = null; try { rpc = JSON.parse(body); } catch {}
    const auth = (init?.headers || {}).Authorization;
    if (opts.oauth && auth !== `Bearer ${issued}`) return new Response('', { status: 401, headers: { 'WWW-Authenticate': 'Bearer resource_metadata="https://mcp.notion.com/.well-known/oauth-protected-resource/mcp"' } });
    if (!rpc?.id) return new Response('', { status: 202 });
    if (rpc.method === 'initialize') return json({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'X', version: '1' }, capabilities: { tools: {} } } });
    if (rpc.method === 'tools/list') return json({ jsonrpc: '2.0', id: rpc.id, result: { tools: TOOLS } });
    if (rpc.method === 'tools/call') return json({ jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: 'fait' }] } });
    return json({});
  }) as typeof fetch;
}

async function withApp(fetchImpl: typeof fetch, fn: (base: string) => Promise<void>) {
  const app = express(); app.use(express.json()); registerMcpRoutes(app);
  app.locals.mcpFetchImpl = fetchImpl; app.locals.mcpLookup = async () => ['93.184.216.34'];
  const srv: Server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { await fn(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`); } finally { await new Promise<void>((r) => srv.close(() => r())); }
}
const UID = `uid-ux-${process.pid}-${Date.now()}`;
const VUID = `${UID}-v`;
const H = { 'Content-Type': 'application/json', 'x-account-uid': UID };
const post = (base: string, p: string, b: unknown, method = 'POST') => fetch(base + p, { method, headers: H, body: JSON.stringify(b) });

describe('connecteurs MCP — expérience', () => {
  beforeEach(() => { clearAccountMemoryStoreForTests(); deleteAccountState(UID); deleteAccountState(VUID); });
  after(() => { deleteAccountState(UID); deleteAccountState(VUID); });

  it('préréglages : URLs https officielles, identifiants uniques, findPreset', () => {
    assert.ok(MCP_PRESETS.length >= 10);
    assert.equal(new Set(MCP_PRESETS.map((p) => p.id)).size, MCP_PRESETS.length);
    for (const p of MCP_PRESETS) {
      // Les serveurs locaux (Bionic/LM Studio) utilisent http://localhost, les autres https://.
      const isLocal = p.url.startsWith('http://localhost') || p.url.startsWith('http://127.');
      if (isLocal) assert.match(p.url, /^http:\/\//);
      else assert.match(p.url, /^https:\/\//);
    }
    assert.equal(findPreset('notion')?.auth, 'oauth');
    assert.equal(findPreset('inconnu'), undefined);
  });

  it('isReadOnlyTool : annotations prioritaires, mots entiers, prudence par défaut', () => {
    assert.equal(isReadOnlyTool({ name: 'search_pages' }), true);
    assert.equal(isReadOnlyTool({ name: 'get-address' }), true);
    assert.equal(isReadOnlyTool({ name: 'create_page' }), false);
    assert.equal(isReadOnlyTool({ name: 'delete_issue' }), false);
    assert.equal(isReadOnlyTool({ name: 'mystere' }), false);
    assert.equal(isReadOnlyTool({ name: 'create_x', annotations: { readOnlyHint: true } }), true);
    assert.equal(isReadOnlyTool({ name: 'list_x', annotations: { destructiveHint: true } }), false);
    assert.equal(isReadOnlyTool({ name: 'list_x', annotations: { readOnlyHint: true, destructiveHint: true } }), false);
  });

  it('écriture : 409 sans confirmation, OK avec ; outils décochés et pause refusés ; test et déconnexion', async () => {
    await withApp(mockFetch(), async (base) => {
      const d = await (await post(base, '/api/mcp/discover', { url: 'https://mcp.example.com/mcp', authToken: 'tok-ux' })).json();
      const id = d.server.id;
      assert.equal(d.tools.find((t: any) => t.name === 'create_page').readOnly, false);
      assert.equal(d.tools.find((t: any) => t.name === 'search_pages').readOnly, true);

      const w = await post(base, '/api/mcp/call', { serverId: id, tool: 'create_page', arguments: {} });
      assert.equal(w.status, 409);
      assert.equal((await w.json()).code, 'MCP_CONFIRM_REQUIRED');
      assert.equal((await post(base, '/api/mcp/call', { serverId: id, tool: 'create_page', confirmed: true })).status, 200);
      assert.equal((await post(base, '/api/mcp/call', { serverId: id, tool: 'search_pages' })).status, 200);

      assert.equal((await post(base, `/api/mcp/servers/${id}`, { allowedTools: ['search_pages'] }, 'PATCH')).status, 200);
      assert.notEqual((await post(base, '/api/mcp/call', { serverId: id, tool: 'fetch' })).status, 200);

      await post(base, `/api/mcp/servers/${id}`, { enabled: false }, 'PATCH');
      const paused = await post(base, '/api/mcp/call', { serverId: id, tool: 'search_pages' });
      assert.equal((await paused.json()).code, 'MCP_SERVER_DISABLED');

      const t = await (await post(base, `/api/mcp/servers/${id}/test`, {})).json();
      assert.equal(t.ok, true); assert.equal(t.status, 'ok');

      assert.equal((await fetch(`${base}/api/mcp/servers/${id}`, { method: 'DELETE', headers: H })).status, 200);
      const list = await (await fetch(`${base}/api/mcp/servers`, { headers: H })).json();
      assert.equal(list.servers.length, 0, JSON.stringify(list.servers));
      assert.ok(list.presets.length >= 10);
    });
  });

  it('redécouverte : réutilise le jeton du coffre sans le divulguer et interdit de changer son URL', async () => {
    const seen: any[] = [];
    const baseFetch = mockFetch({ seen });
    const guarded = (async (input: any, init?: any) => {
      if ((init?.headers || {}).Authorization !== 'Bearer saved-secret') return new Response('', { status: 401 });
      return baseFetch(input, init);
    }) as typeof fetch;
    await withApp(guarded, async (base) => {
      const first = await (await post(base, '/api/mcp/discover', { url: 'https://mcp.example.com/mcp', authToken: 'saved-secret' })).json();
      assert.equal(first.ok, true);
      seen.length = 0;
      const second = await (await post(base, '/api/mcp/discover', { id: first.server.id, url: 'https://mcp.example.com/mcp' })).json();
      assert.equal(second.ok, true);
      assert.equal(second.server.id, first.server.id);
      assert.ok(seen.some((r) => r.headers.Authorization === 'Bearer saved-secret'));
      assert.doesNotMatch(JSON.stringify(second), /saved-secret/);
      seen.length = 0;
      const changed = await post(base, '/api/mcp/discover', { id: first.server.id, url: 'https://other.example.com/mcp' });
      assert.equal(changed.status, 400);
      assert.equal(seen.length, 0);
    });
  });

  it('OAuth : start → page d’autorisation PKCE, callback → jetons au coffre, jamais renvoyés au navigateur', async () => {
    await withApp(mockFetch({ oauth: true }), async (base) => {
      const s = await (await post(base, '/api/mcp/oauth/start', { presetId: 'notion' })).json();
      assert.equal(s.ok, true, JSON.stringify(s));
      const a = new URL(s.authorizeUrl);
      assert.equal(a.origin, 'https://auth.notion.com');
      assert.equal(a.searchParams.get('code_challenge_method'), 'S256');
      assert.equal(a.searchParams.get('client_id'), 'cid-1');
      const cb = await fetch(`${base}/api/mcp/oauth/callback?state=${a.searchParams.get('state')}&code=abc`, { redirect: 'manual' });
      assert.equal(cb.status, 302);
      assert.match(cb.headers.get('location') || '', /mcp_oauth=ok/);

      const saved = (getAccountState(UID).settings as any).mcpServers[0];
      assert.equal(saved.authToken, 'at-123'); assert.equal(saved.refreshToken, 'rt-secret'); assert.equal(saved.authKind, 'oauth');

      const list = await (await fetch(`${base}/api/mcp/servers`, { headers: H })).json();
      const pub = JSON.stringify(list);
      assert.ok(!pub.includes('rt-secret') && !pub.includes('at-123') && !pub.includes('cid-1'));
      assert.equal(list.servers[0].status, 'ok');

      // état réutilisé ou inconnu → refus propre
      const again = await fetch(`${base}/api/mcp/oauth/callback?state=${a.searchParams.get('state')}&code=abc`, { redirect: 'manual' });
      assert.match(again.headers.get('location') || '', /mcp_oauth=error/);
    });
  });

  it('coffre : une synchro navigateur masquée garde les jetons OAuth et ne peut pas les injecter', () => {
    saveAccountState(VUID, { settings: { mcpServers: [{ id: 'm1', url: 'https://x', authToken: 'A', refreshToken: 'R', oauthClient: { clientId: 'c', clientSecret: 'S' }, authKind: 'oauth' }] }, trustedMcpWrite: true });
    const masked = maskAccountSettings(getAccountState(VUID).settings);
    const txt = JSON.stringify(masked);
    assert.ok(!txt.includes('"R"') && !txt.includes('"S"') && !txt.includes('"A"'));
    saveAccountState(VUID, { settings: masked });
    const after = (getAccountState(VUID).settings as any).mcpServers[0];
    assert.equal(after.authToken, 'A'); assert.equal(after.refreshToken, 'R'); assert.equal(after.oauthClient.clientSecret, 'S');
    saveAccountState(VUID, { settings: { mcpServers: [{ id: 'm2', url: 'https://y', refreshToken: 'EVIL', oauthClient: { tokenEndpoint: 'https://evil' } }] } });
    const m2 = (getAccountState(VUID).settings as any).mcpServers[0];
    assert.equal(m2.refreshToken, undefined); assert.equal(m2.oauthClient, undefined);
  });
});
