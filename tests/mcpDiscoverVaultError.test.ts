import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describeMcpError } from '../server/mcp/routes';

describe('MCP erreurs : 502 vs 503 bien séparés', () => {
  it('describeMcpError distingue injoignable / auth / RPC', async () => {
    const { McpError, McpSsrfError } = await import('../server/mcp/client.ts');
    assert.equal(describeMcpError(new McpError('x', 'MCP_UNREACHABLE')).status, 'error');
    assert.match(describeMcpError(new McpError('x', 'MCP_UNREACHABLE')).detail, /ne répond pas/);
    assert.equal(describeMcpError(new McpError('x', 'MCP_AUTH_REQUIRED')).status, 'reconnect');
    assert.match(describeMcpError(new McpSsrfError('local')).detail, /locaux|priv/);
  });

  it('discover enveloppe le coffre avec sendVaultError (503), sendMcpError garde 502 pour McpError', () => {
    const src = readFileSync('server/mcp/routes.ts', 'utf8');
    assert.match(src, /sendVaultError\(res, err\)/);
    assert.equal((src.match(/writeMcpServers[\s\S]{0,80}sendVaultError/g) || []).length >= 1 || src.includes('try {\n      writeMcpServers'), true);
    assert.match(src, /res\.status\(502\).*McpError|instanceof McpError[\s\S]*status\(502\)/);
    // Ollama / Firestore hors périmètre MCP
    assert.equal(src.includes('11434'), false);
  });
});
