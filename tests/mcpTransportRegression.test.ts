import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { discoverMcpServer, McpError, McpSsrfError, validateMcpServerUrl } from '../server/mcp/client';
import { executeMcpToolCall } from '../src/lib/mcpConnectors';

const url = 'https://mcp.example.com/mcp';
const json = (body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', ...headers } });

describe('MCP — transport et erreurs', () => {
  it('lit une réponse SSE même si le serveur garde le flux ouvert, puis ferme le flux', async () => {
    const encoder = new TextEncoder();
    let cancelled = 0;
    const calls: any[] = [];
    const fetchImpl = (async (_: any, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body));
      calls.push({ req, headers: init?.headers as Record<string, string> });
      if (req.method === 'notifications/initialized') return new Response(null, { status: 202 });
      const result = req.method === 'initialize'
        ? { protocolVersion: '2025-06-18', serverInfo: { name: 'SSE' } }
        : { tools: [{ name: 'search' }] };
      const data = JSON.stringify({ jsonrpc: '2.0', id: req.id, result });
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(encoder.encode(`: ping\r\ndata: {"jsonrpc":"2.0","id":999999,"result":{}}\r\n\r\n`));
          const split = data.indexOf(',"result"');
          c.enqueue(encoder.encode(`event: message\r\ndata: ${data.slice(0, split + 1)}\r\n`));
          c.enqueue(encoder.encode(`data: ${data.slice(split + 1)}\r\n\r\n`));
          // Le serveur ne ferme volontairement pas la connexion.
        },
        cancel() { cancelled++; },
      });
      return new Response(stream, { headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'session-1' } });
    }) as typeof fetch;
    const result = await discoverMcpServer({ url, fetchImpl, timeoutMs: 500 });
    assert.equal(result.serverInfo.name, 'SSE');
    assert.deepEqual(result.tools.map((t) => t.name), ['search']);
    assert.equal(cancelled, 2);
    assert.equal(calls[2].headers['Mcp-Session-Id'], 'session-1');
    assert.equal(calls[2].headers['MCP-Protocol-Version'], '2025-06-18');
  });

  it('refuse HTML, JSON-RPC sans identifiant correspondant et liste invalide', async () => {
    const responses = [
      async () => new Response('<html>Login</html>', { headers: { 'content-type': 'text/html' } }),
      async () => json({ jsonrpc: '2.0', id: 999999, result: { serverInfo: { name: 'fake' }, protocolVersion: '2025-03-26' } }),
    ];
    for (const fetchImpl of responses) {
      await assert.rejects(discoverMcpServer({ url, fetchImpl: fetchImpl as typeof fetch }), (e: any) => e instanceof McpError && e.code === 'MCP_INVALID_RESPONSE');
    }
    const fetchImpl = (async (_: any, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body));
      if (req.method === 'notifications/initialized') return new Response(null, { status: 202 });
      return json({ jsonrpc: '2.0', id: req.id, result: req.method === 'initialize' ? { protocolVersion: '2025-03-26', serverInfo: { name: 'X' } } : {} });
    }) as typeof fetch;
    await assert.rejects(discoverMcpServer({ url, fetchImpl }), (e: any) => e instanceof McpError && e.code === 'MCP_INVALID_RESPONSE');
  });

  it('refuse les redirections cross-origin et les adresses DNS privées à chaque saut', async () => {
    let calls = 0;
    const redirect = (async () => { calls++; return new Response(null, { status: 307, headers: { location: 'https://evil.example/mcp' } }); }) as typeof fetch;
    await assert.rejects(discoverMcpServer({ url, authToken: 'secret', fetchImpl: redirect, lookup: async () => ['93.184.216.34'] }), /autre origine/);
    assert.equal(calls, 1);

    calls = 0;
    let lookups = 0;
    const sameOrigin = (async () => { calls++; return new Response(null, { status: 307, headers: { location: '/other' } }); }) as typeof fetch;
    await assert.rejects(discoverMcpServer({ url, fetchImpl: sameOrigin, lookup: async () => ++lookups === 1 ? ['93.184.216.34'] : ['127.0.0.1'] }), McpSsrfError);
    assert.equal(calls, 1);
    assert.throws(() => validateMcpServerUrl('https://user:secret@example.com/mcp'), McpSsrfError);
    assert.throws(() => validateMcpServerUrl('https://[::ffff:7f00:1]/mcp'), McpSsrfError);
  });

  it('transmet à l’utilisateur le message réel d’une erreur d’outil MCP', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => json({ ok: false, isError: true, content: [{ type: 'text', text: 'Accès au projet refusé' }] })) as typeof fetch;
    try {
      const result = await executeMcpToolCall('u', { serverId: 's', tool: 'search', args: {} });
      assert.equal(result.ok, false);
      assert.equal(result.error, 'Accès au projet refusé');
    } finally { globalThis.fetch = original; }
  });
});
