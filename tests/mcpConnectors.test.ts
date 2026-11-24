/**
 * Tests des Connecteurs MCP (Model Context Protocol) :
 * - Protection anti-SSRF stricte (`validateMcpServerUrl`)
 * - Découverte JSON-RPC 2.0 (`initialize` + `tools/list`) en `application/json` ET SSE
 * - Exécution `tools/call`
 * - Routes Express liées au coffre serveur chiffré du compte (`/api/mcp/*`)
 * - Persistance dans `settings.mcpServers` + isolation multi-comptes
 * - Pont Orchestrateur IA (`<mcp_call>`, prompt système, exécution automatique)
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  validateMcpServerUrl,
  discoverMcpServer,
  callMcpTool,
  McpSsrfError,
} from '../server/mcp/client';
import { registerMcpRoutes } from '../server/mcp/routes';
import { MCP_PRESETS } from '../server/mcp/presets';
import { clearAccountMemoryStoreForTests, getAccountState } from '../server/account/store';
import {
  MCP_PRESETS_CATALOG,
  getStoredMcpServers,
  upsertMcpServer,
  deleteMcpServer,
  extractMcpToolCallsFromText,
  buildActiveMcpToolsSystemPrompt,
  executePendingMcpCallsInResponse,
} from '../src/lib/mcpConnectors';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (srv.address() as AddressInfo).port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

interface MockCallRecord {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body: any;
}

/** Fabrique un fetch factice qui répond au handshake JSON-RPC MCP (JSON ou SSE). */
function makeMcpFetch(opts: {
  mode: 'json' | 'sse';
  tools?: Array<{ name: string; description?: string; inputSchema?: any }>;
  callResult?: unknown;
  serverName?: string;
  rpcError?: { code: number; message: string };
  onCall?: (record: MockCallRecord) => void;
}): { fetchImpl: typeof fetch; calls: MockCallRecord[] } {
  const calls: MockCallRecord[] = [];
  const tools = opts.tools ?? [
    {
      name: 'search_repos',
      description: 'Recherche des dépôts GitHub',
      inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
    },
    { name: 'create_issue', description: 'Crée une issue' },
  ];

  const respond = (id: unknown, result: unknown, error?: { code: number; message: string }) => {
    const payload = error
      ? { jsonrpc: '2.0', id, error }
      : { jsonrpc: '2.0', id, result };
    const body = JSON.stringify(payload);
    if (opts.mode === 'sse') {
      return new Response(`event: message\ndata: ${body}\n\n`, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const fetchImpl = (async (input: any, init?: any) => {
    const url = String(input);
    const headers = ((init?.headers || {}) as Record<string, string>) || {};
    const rawBody = init?.body ? String(init.body) : '';
    let body: any = null;
    try {
      body = rawBody ? JSON.parse(rawBody) : null;
    } catch {}
    const record: MockCallRecord = { url, method: init?.method, headers, body };
    calls.push(record);
    opts.onCall?.(record);

    if (!body || typeof body !== 'object') {
      return new Response('', { status: 200 });
    }
    if (body.method === 'initialize') {
      return respond(body.id, {
        protocolVersion: '2025-03-26',
        serverInfo: { name: opts.serverName || 'Mock MCP Server', version: '9.9.9' },
        capabilities: { tools: {} },
      });
    }
    if (body.method === 'tools/list') {
      return respond(body.id, { tools });
    }
    if (body.method === 'tools/call') {
      if (opts.rpcError) return respond(body.id, null, opts.rpcError);
      return respond(body.id, {
        content: opts.callResult ?? [{ type: 'text', text: 'Résultat outil MCP mocké' }],
        isError: false,
      });
    }
    // notifications/initialized (sans id)
    return new Response('', { status: 200 });
  }) as typeof fetch;

  return { fetchImpl, calls };
}

describe('MCP — Protection anti-SSRF (validateMcpServerUrl)', () => {
  it('bloque localhost, 127.x, IP privées RFC1918 et IP de métadonnées cloud', () => {
    const blocked = [
      'http://localhost:3000/mcp',
      'https://localhost/mcp',
      'http://sub.localhost/mcp',
      'http://127.0.0.1/mcp',
      'http://127.0.0.1:8080/mcp',
      'http://127.5.5.5/mcp',
      'http://10.0.0.5/mcp',
      'http://10.255.255.255/mcp',
      'http://192.168.1.10/mcp',
      'http://192.168.0.1/mcp',
      'http://172.16.0.1/mcp',
      'http://172.31.255.255/mcp',
      'http://169.254.169.254/latest/meta-data/',
      'http://0.0.0.0/mcp',
      'http://[::1]/mcp',
      'http://2130706433/mcp', // 127.0.0.1 en décimal
      'http://0x7f000001/mcp', // 127.0.0.1 en hexadécimal
    ];
    for (const url of blocked) {
      assert.throws(() => validateMcpServerUrl(url), McpSsrfError, `aurait dû bloquer ${url}`);
    }
  });

  it('bloque les protocoles non http(s) et les URLs invalides', () => {
    assert.throws(() => validateMcpServerUrl('file:///etc/passwd'), McpSsrfError);
    assert.throws(() => validateMcpServerUrl('ftp://files.example.com/mcp'), McpSsrfError);
    assert.throws(() => validateMcpServerUrl('pas-une-url'), McpSsrfError);
    assert.throws(() => validateMcpServerUrl(''), McpSsrfError);
  });

  it('autorise les URLs MCP publiques https', () => {
    assert.equal(validateMcpServerUrl('https://mcp.github.com/mcp'), 'https://mcp.github.com/mcp');
    assert.equal(validateMcpServerUrl('https://api.example.com/mcp'), 'https://api.example.com/mcp');
  });

  it('autorise localhost si NEXUS_ALLOW_LOCAL_MCP=1', () => {
    const prev = process.env.NEXUS_ALLOW_LOCAL_MCP;
    process.env.NEXUS_ALLOW_LOCAL_MCP = '1';
    try {
      assert.equal(validateMcpServerUrl('http://localhost:1234/mcp'), 'http://localhost:1234/mcp');
      assert.equal(validateMcpServerUrl('http://127.0.0.1:1234/mcp'), 'http://127.0.0.1:1234/mcp');
      assert.equal(validateMcpServerUrl('http://192.168.1.10:3000/mcp'), 'http://192.168.1.10:3000/mcp');
    } finally {
      if (prev === undefined) delete process.env.NEXUS_ALLOW_LOCAL_MCP;
      else process.env.NEXUS_ALLOW_LOCAL_MCP = prev;
    }
  });

  it('bloque toujours les IP de métadonnées cloud même avec NEXUS_ALLOW_LOCAL_MCP=1', () => {
    const prev = process.env.NEXUS_ALLOW_LOCAL_MCP;
    process.env.NEXUS_ALLOW_LOCAL_MCP = '1';
    try {
      assert.throws(() => validateMcpServerUrl('http://169.254.169.254/latest/meta-data/'), McpSsrfError);
      assert.throws(() => validateMcpServerUrl('http://169.254.0.1/mcp'), McpSsrfError);
    } finally {
      if (prev === undefined) delete process.env.NEXUS_ALLOW_LOCAL_MCP;
      else process.env.NEXUS_ALLOW_LOCAL_MCP = prev;
    }
  });
});

describe('MCP — Découverte JSON-RPC 2.0 (application/json & SSE)', () => {
  it('exécute initialize + tools/list et parse une réponse application/json', async () => {
    const { fetchImpl, calls } = makeMcpFetch({ mode: 'json', serverName: 'GitHub MCP' });
    const result = await discoverMcpServer({
      url: 'https://mcp.example.com/mcp',
      authToken: 'ghp_secret_token_123',
      fetchImpl,
    });
    assert.equal(result.serverInfo.name, 'GitHub MCP');
    assert.equal(result.serverInfo.protocolVersion, '2025-03-26');
    assert.equal(result.tools.length, 2);
    assert.equal(result.tools[0].name, 'search_repos');
    assert.deepEqual(result.tools[0].inputSchema, {
      type: 'object',
      properties: { query: { type: 'string' } },
    });

    const initCall = calls.find((c) => c.body?.method === 'initialize');
    assert.ok(initCall);
    assert.equal(initCall!.headers.Authorization, 'Bearer ghp_secret_token_123');
    assert.match(String(initCall!.headers.Accept), /text\/event-stream/);
    const listCall = calls.find((c) => c.body?.method === 'tools/list');
    assert.ok(listCall);
  });

  it('exécute initialize + tools/list et parse une réponse text/event-stream (SSE)', async () => {
    const { fetchImpl } = makeMcpFetch({
      mode: 'sse',
      serverName: 'Notion MCP SSE',
      tools: [{ name: 'search_pages', description: 'Recherche Notion' }],
    });
    const result = await discoverMcpServer({ url: 'https://mcp.example.com/sse', fetchImpl });
    assert.equal(result.serverInfo.name, 'Notion MCP SSE');
    assert.equal(result.tools.length, 1);
    assert.equal(result.tools[0].name, 'search_pages');
  });

  it('refuse les URLs SSRF même avec un fetch injecté', async () => {
    const { fetchImpl } = makeMcpFetch({ mode: 'json' });
    await assert.rejects(
      () => discoverMcpServer({ url: 'http://127.0.0.1:9999/mcp', fetchImpl }),
      McpSsrfError
    );
    await assert.rejects(
      () => callMcpTool({ url: 'http://169.254.169.254/mcp', tool: 'x', fetchImpl }),
      McpSsrfError
    );
  });
});

describe('MCP — Pagination tools/list & version de protocole négociée (spec MCP)', () => {
  const jsonRes = (id: unknown, result: unknown) =>
    new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  it('suit nextCursor sur plusieurs pages et déduplique les outils', async () => {
    const calls: any[] = [];
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      calls.push(body);
      if (body.method === 'initialize') return jsonRes(body.id, { protocolVersion: '2025-03-26', serverInfo: { name: 'Paginated' } });
      if (body.method === 'tools/list') {
        if (!body.params?.cursor) return jsonRes(body.id, { tools: [{ name: 'a' }, { name: 'b' }], nextCursor: 'page2' });
        if (body.params.cursor === 'page2') return jsonRes(body.id, { tools: [{ name: 'c' }, { name: 'a' }] });
      }
      return new Response('', { status: 200 });
    }) as typeof fetch;
    const r = await discoverMcpServer({ url: 'https://mcp.example.com/mcp', fetchImpl });
    assert.deepEqual(r.tools.map((t) => t.name), ['a', 'b', 'c']); // 'a' présent sur 2 pages : dédupliqué
    const listCalls = calls.filter((c) => c.method === 'tools/list');
    assert.equal(listCalls.length, 2);
    assert.equal(listCalls[1].params.cursor, 'page2');
  });

  it('garde anti-boucle : un curseur répété ne boucle pas indéfiniment', async () => {
    let n = 0;
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      if (body.method === 'initialize') return jsonRes(body.id, { protocolVersion: '2025-03-26', serverInfo: { name: 'Loop' } });
      if (body.method === 'tools/list') { n++; return jsonRes(body.id, { tools: [{ name: `t${n}` }], nextCursor: 'same' }); }
      return new Response('', { status: 200 });
    }) as typeof fetch;
    const r = await discoverMcpServer({ url: 'https://mcp.example.com/mcp', fetchImpl });
    assert.equal(n, 2); // curseur 'same' vu une fois puis stoppé
    assert.equal(r.tools.length, 2);
  });

  it('porte la version négociée sur les requêtes suivantes, pas sur initialize', async () => {
    const headers: Record<string, any> = {};
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}'));
      headers[body.method] = init?.headers;
      if (body.method === 'initialize') return jsonRes(body.id, { protocolVersion: '2025-06-18', serverInfo: { name: 'Negotiated' } });
      if (body.method === 'tools/list') return jsonRes(body.id, { tools: [{ name: 'x' }] });
      return new Response('', { status: 200 });
    }) as typeof fetch;
    const r = await discoverMcpServer({ url: 'https://mcp.example.com/mcp', fetchImpl });
    assert.equal(r.serverInfo.protocolVersion, '2025-06-18');
    assert.equal(headers['initialize']['MCP-Protocol-Version'], undefined);
    assert.equal(headers['tools/list']['MCP-Protocol-Version'], '2025-06-18');
    assert.equal(headers['notifications/initialized']['MCP-Protocol-Version'], '2025-06-18');
  });
});

describe('MCP — Exécution tools/call', () => {
  it('appelle un outil avec ses arguments JSON et renvoie le contenu', async () => {
    let seenToolCall: MockCallRecord | null = null;
    const { fetchImpl } = makeMcpFetch({
      mode: 'json',
      callResult: [{ type: 'text', text: 'Dépôts trouvés : nexus, cockpit' }],
      onCall: (r) => {
        if (r.body?.method === 'tools/call') seenToolCall = r;
      },
    });
    const result = await callMcpTool({
      url: 'https://mcp.example.com/mcp',
      authToken: 'tok_abc',
      tool: 'search_repos',
      args: { query: 'nexus' },
      fetchImpl,
    });
    assert.equal(result.tool, 'search_repos');
    assert.equal(result.isError, false);
    assert.deepEqual(result.content, [{ type: 'text', text: 'Dépôts trouvés : nexus, cockpit' }]);
    assert.ok(seenToolCall);
    assert.equal(seenToolCall!.body.params.name, 'search_repos');
    assert.deepEqual(seenToolCall!.body.params.arguments, { query: 'nexus' });
    assert.equal(seenToolCall!.headers.Authorization, 'Bearer tok_abc');
    assert.equal(seenToolCall!.body.jsonrpc, '2.0');
  });

  it('propage les erreurs JSON-RPC du serveur MCP', async () => {
    const { fetchImpl } = makeMcpFetch({
      mode: 'json',
      rpcError: { code: -32601, message: 'Method not found' },
    });
    await assert.rejects(
      () => callMcpTool({ url: 'https://mcp.example.com/mcp', tool: 'inconnu', fetchImpl }),
      /Method not found/
    );
  });
});

describe('MCP — Routes /api/mcp/* & coffre serveur chiffré du compte', () => {
  beforeEach(() => {
    clearAccountMemoryStoreForTests();
  });

  it('exige un compte authentifié (401 sans identité)', async () => {
    const app = express();
    app.use(express.json());
    registerMcpRoutes(app);
    await withServer(app, async (base) => {
      const res = await fetch(`${base}/api/mcp/servers`);
      assert.equal(res.status, 401);
      const discover = await fetch(`${base}/api/mcp/discover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://mcp.example.com/mcp' }),
      });
      assert.equal(discover.status, 401);
    });
  });

  it('découvre un serveur, persiste config + jeton + outils dans le coffre, et isole les comptes', async () => {
    const app = express();
    app.use(express.json());
    registerMcpRoutes(app);
    const { fetchImpl } = makeMcpFetch({ mode: 'json', serverName: 'Slack MCP' });
    (app.locals as any).mcpFetchImpl = fetchImpl;
    (app.locals as any).mcpLookup = async () => ['93.184.216.34'];

    await withServer(app, async (base) => {
      const discoverRes = await fetch(`${base}/api/mcp/discover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-alice' },
        body: JSON.stringify({
          name: 'Slack Perso',
          url: 'https://mcp.example.com/slack',
          authToken: 'xoxp-alice-secret',
          presetId: 'slack',
        }),
      });
      assert.equal(discoverRes.status, 200);
      const discoverBody = await discoverRes.json();
      assert.equal(discoverBody.ok, true);
      assert.equal(discoverBody.server.name, 'Slack Perso');
      assert.equal(discoverBody.server.hasAuthToken, true);
      // Le jeton en clair n'est JAMAIS renvoyé
      assert.equal(discoverBody.server.authToken, undefined);
      assert.equal(discoverBody.tools.length, 2);

      // Persistance dans le coffre serveur chiffré du compte (settings.mcpServers)
      const vault = getAccountState('uid-alice');
      const savedServers = (vault.settings as any).mcpServers as any[];
      assert.equal(savedServers.length, 1);
      assert.equal(savedServers[0].id, discoverBody.server.id);
      assert.equal(savedServers[0].authToken, 'xoxp-alice-secret');
      assert.equal(savedServers[0].tools.length, 2);
      assert.equal(savedServers[0].presetId, 'slack');

      // GET liste les serveurs du compte (jeton masqué)
      const listRes = await fetch(`${base}/api/mcp/servers`, {
        headers: { 'x-account-uid': 'uid-alice' },
      });
      const listBody = await listRes.json();
      assert.equal(listBody.ok, true);
      assert.equal(listBody.servers.length, 1);
      assert.equal(listBody.servers[0].hasAuthToken, true);
      assert.equal(listBody.servers[0].authToken, undefined);

      // Isolation : Bob ne voit RIEN du compte d'Alice
      const bobRes = await fetch(`${base}/api/mcp/servers`, {
        headers: { 'x-account-uid': 'uid-bob' },
      });
      const bobBody = await bobRes.json();
      assert.equal(bobBody.ok, true);
      assert.equal(bobBody.servers.length, 0);

      // tools/call résout l'URL + le jeton depuis le coffre (aucun secret dans la requête)
      const callRes = await fetch(`${base}/api/mcp/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-alice' },
        body: JSON.stringify({
          serverId: discoverBody.server.id,
          tool: 'search_repos',
          arguments: { query: 'nexus' },
        }),
      });
      assert.equal(callRes.status, 200);
      const callBody = await callRes.json();
      assert.equal(callBody.ok, true);
      assert.equal(callBody.tool, 'search_repos');

      const toolCall = (fetchImpl as any);
      assert.ok(toolCall);
    });
  });

  it('tools/call transmet bien le jeton enregistré dans le coffre (Authorization: Bearer)', async () => {
    const app = express();
    app.use(express.json());
    registerMcpRoutes(app);
    const seen: MockCallRecord[] = [];
    const { fetchImpl } = makeMcpFetch({
      mode: 'json',
      onCall: (r) => seen.push(r),
    });
    (app.locals as any).mcpFetchImpl = fetchImpl;
    (app.locals as any).mcpLookup = async () => ['93.184.216.34'];

    await withServer(app, async (base) => {
      const discoverRes = await fetch(`${base}/api/mcp/discover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-carol' },
        body: JSON.stringify({ url: 'https://mcp.example.com/db', authToken: 'pg-secret-carol' }),
      });
      const discoverBody = await discoverRes.json();
      seen.length = 0;

      const callRes = await fetch(`${base}/api/mcp/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-carol' },
        body: JSON.stringify({ serverId: discoverBody.server.id, tool: 'search_repos' }),
      });
      assert.equal(callRes.status, 200);
      const toolCall = seen.find((c) => c.body?.method === 'tools/call');
      assert.ok(toolCall);
      assert.equal(toolCall!.headers.Authorization, 'Bearer pg-secret-carol');

      // Serveur inconnu -> 404 (jamais d'appel sortant)
      const missing = await fetch(`${base}/api/mcp/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-carol' },
        body: JSON.stringify({ serverId: 'mcp_inexistant', tool: 'x' }),
      });
      assert.equal(missing.status, 404);
    });
  });

  it('bloque les destinations SSRF dès la découverte (400)', async () => {
    const app = express();
    app.use(express.json());
    registerMcpRoutes(app);
    const { fetchImpl } = makeMcpFetch({ mode: 'json' });
    (app.locals as any).mcpFetchImpl = fetchImpl;
    (app.locals as any).mcpLookup = async () => ['93.184.216.34'];

    await withServer(app, async (base) => {
      for (const url of [
        'http://localhost:3000/mcp',
        'http://127.0.0.1:9999/mcp',
        'http://10.1.2.3/mcp',
        'http://192.168.0.10/mcp',
        'http://172.20.5.5/mcp',
        'http://169.254.169.254/latest/meta-data',
      ]) {
        const res = await fetch(`${base}/api/mcp/discover`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-account-uid': 'uid-dave' },
          body: JSON.stringify({ url }),
        });
        assert.equal(res.status, 400, `SSRF non bloqué: ${url}`);
        const body = await res.json();
        assert.equal(body.ok, false);
        assert.equal(body.code, 'MCP_SSRF_BLOCKED');
      }
    });
  });
});

describe('MCP — Catalogue 1-clic & gestion isolée par compte (client)', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('MCP_PRESETS_CATALOG est dérivé du catalogue serveur vérifié (aucune URL inventée) + custom', () => {
    const ids = MCP_PRESETS_CATALOG.map((p) => p.id);
    // Presets vérifiés en direct côté serveur : présents.
    for (const expected of ['github', 'notion', 'supabase', 'linear', 'context7', 'deepwiki', 'custom']) {
      assert.ok(ids.includes(expected), `preset manquant: ${expected}`);
    }
    // Serveurs écartés car non joignables/officiels : NE doivent PAS être réintroduits (URLs inventées).
    for (const gone of ['slack', 'gdrive', 'brave']) {
      assert.ok(!ids.includes(gone), `preset inventé réintroduit: ${gone}`);
    }
    const custom = MCP_PRESETS_CATALOG.find((p) => p.id === 'custom');
    assert.equal(custom?.custom, true);
    // Chaque preset non-custom reflète exactement l'URL + le mode d'auth du serveur (source unique).
    for (const p of MCP_PRESETS_CATALOG.filter((x) => !x.custom)) {
      const src = MCP_PRESETS.find((x) => x.id === p.id);
      assert.ok(src, `preset serveur manquant: ${p.id}`);
      assert.equal(p.defaultUrl, src!.url);
      assert.equal(p.auth, src!.auth);
    }
  });

  it('isole strictement les serveurs MCP par compte (Alice vs Bob)', () => {
    upsertMcpServer('uid-alice', {
      id: 'mcp_gh',
      name: 'GitHub Alice',
      url: 'https://mcp.github.com/mcp',
      enabled: true,
      authToken: 'alice-token',
    });
    upsertMcpServer('uid-bob', {
      id: 'mcp_notion',
      name: 'Notion Bob',
      url: 'https://mcp.notion.com/mcp',
      enabled: true,
      authToken: 'bob-token',
    });

    const aliceServers = getStoredMcpServers('uid-alice');
    assert.equal(aliceServers.length, 1);
    assert.equal(aliceServers[0].id, 'mcp_gh');
    assert.equal(aliceServers[0].authToken, 'alice-token');

    const bobServers = getStoredMcpServers('uid-bob');
    assert.equal(bobServers.length, 1);
    assert.equal(bobServers[0].id, 'mcp_notion');
    assert.equal(bobServers[0].authToken, 'bob-token');

    // Suppression chez Alice n'affecte pas Bob
    deleteMcpServer('uid-alice', 'mcp_gh');
    assert.equal(getStoredMcpServers('uid-alice').length, 0);
    assert.equal(getStoredMcpServers('uid-bob').length, 1);
  });

  it('extrait les balises <mcp_call server tool> et leurs arguments JSON', () => {
    const text = `Voici le résultat.
<mcp_call server="mcp_gh" tool="search_repos">{"query": "nexus-iii"}</mcp_call>
Et aussi :
<mcp_call tool="create_issue" server="mcp_gh">{"title": "Bug"}</mcp_call>
Texte sans appel.`;
    const calls = extractMcpToolCallsFromText(text);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].server, 'mcp_gh');
    assert.equal(calls[0].tool, 'search_repos');
    assert.deepEqual(calls[0].args, { query: 'nexus-iii' });
    // Ordre des attributs inversé géré
    assert.equal(calls[1].tool, 'create_issue');
    assert.deepEqual(calls[1].args, { title: 'Bug' });
    assert.equal(extractMcpToolCallsFromText('aucun appel ici').length, 0);
  });

  it('construit le prompt système des outils MCP actifs (et ignore les serveurs désactivés)', () => {
    (globalThis as any).localStorage.setItem(
      'cockpit_mcp_servers_usr_uid-alice',
      JSON.stringify([
        {
          id: 'mcp_gh',
          name: 'GitHub',
          url: 'https://mcp.github.com/mcp',
          enabled: true,
          tools: [{ name: 'search_repos', description: 'Chercher des dépôts' }],
        },
        {
          id: 'mcp_off',
          name: 'Désactivé',
          url: 'https://mcp.off.example.com/mcp',
          enabled: false,
          tools: [{ name: 'invisible' }],
        },
        {
          id: 'mcp_empty',
          name: 'Sans outils',
          url: 'https://mcp.empty.example.com/mcp',
          enabled: true,
          tools: [],
        },
      ])
    );
    const prompt = buildActiveMcpToolsSystemPrompt(getStoredMcpServers('uid-alice'));
    assert.ok(prompt.includes('mcp_call'));
    assert.ok(prompt.includes('search_repos'));
    assert.ok(prompt.includes('mcp_gh'));
    assert.ok(!prompt.includes('invisible'));
    // Lecture automatique via localStorage (compte actif)
    (globalThis as any).localStorage.setItem('cockpit_active_user_uid', 'uid-alice');
    const autoPrompt = buildActiveMcpToolsSystemPrompt();
    assert.ok(autoPrompt.includes('search_repos'));
  });

  it('exécute automatiquement les appels MCP détectés dans une réponse (executePendingMcpCallsInResponse)', async () => {
    (globalThis as any).localStorage.setItem(
      'cockpit_mcp_servers_usr_uid-alice',
      JSON.stringify([
        {
          id: 'mcp_gh',
          name: 'GitHub',
          url: 'https://mcp.github.com/mcp',
          enabled: true,
          authToken: 'alice-gh-token',
        },
      ])
    );
    (globalThis as any).localStorage.setItem('cockpit_active_user_uid', 'uid-alice');

    const fetched: Array<{ url: string; body: any; headers: any }> = [];
    (globalThis as any).fetch = (async (input: any, init?: any) => {
      const url = String(input);
      const headers = (init?.headers || {}) as Record<string, string>;
      let body: any = null;
      try {
        body = init?.body ? JSON.parse(String(init.body)) : null;
      } catch {}
      fetched.push({ url, body, headers });
      if (url.includes('/api/mcp/call')) {
        return new Response(
          JSON.stringify({
            ok: true,
            content: [{ type: 'text', text: 'outils exécutés' }],
            result: [{ type: 'text', text: 'outils exécutés' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const responseText = `Analyse terminée.
<mcp_call server="mcp_gh" tool="search_repos">{"query": "nexus"}</mcp_call>
<mcp_call server="mcp_inconnu" tool="x">{}</mcp_call>`;
      const outcomes = await executePendingMcpCallsInResponse(responseText);
      assert.equal(outcomes.length, 2);
      assert.equal(outcomes[0].ok, true);
      assert.equal(outcomes[0].tool, 'search_repos');
      assert.equal(outcomes[1].ok, false);
      assert.match(outcomes[1].error || '', /non enregistré/);

      const callReq = fetched.find((f) => f.url.includes('/api/mcp/call'));
      assert.ok(callReq);
      assert.equal(callReq!.body.serverId, 'mcp_gh');
      assert.equal(callReq!.body.tool, 'search_repos');
      assert.deepEqual(callReq!.body.arguments, { query: 'nexus' });
      assert.equal(callReq!.headers['x-account-uid'], 'uid-alice');

      // Aucune balise -> aucun appel réseau
      fetched.length = 0;
      const none = await executePendingMcpCallsInResponse('texte simple');
      assert.equal(none.length, 0);
      assert.equal(fetched.length, 0);
    } finally {
      delete (globalThis as any).fetch;
    }
  });

  it('l’orchestrateur est bien branché sur le pont MCP (contrôle source)', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const src = fs.readFileSync(path.join(root, 'src/lib/orchestratorEngine.ts'), 'utf-8');
    assert.ok(src.includes('buildActiveMcpToolsSystemPrompt'));
    assert.ok(src.includes('executePendingMcpCallsInResponse'));
    assert.ok(src.includes('formatMcpToolCallOutcomes'));
  });
});
