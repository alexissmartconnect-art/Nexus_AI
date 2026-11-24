// Connecteur Bionic / LM Studio : le preset doit pointer sur le vrai port local
// (1235 sur ce poste) et les erreurs doivent rester actionnables (toggle MCP, port),
// pour que « Connecteurs » fonctionne du premier coup au lieu de renvoyer « Unexpected endpoint ».
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findPreset, MCP_PRESETS } from '../server/mcp/presets';
import { describeMcpError } from '../server/mcp/routes';
import { McpError } from '../server/mcp/client';

describe('Connecteur Bionic / LM Studio — fiabilité', () => {
  it('le preset pointe sur un port localhost réel (pas 1234 mort) sans jeton', () => {
    const b = findPreset('bionic');
    assert.ok(b, 'le preset bionic existe');
    assert.equal(b.auth, 'none', 'aucun jeton requis pour LM Studio local');
    assert.match(b.url, /^http:\/\/localhost:\d+\/mcp$/, 'adresse http://localhost:<port>/mcp');
    const port = Number(new URL(b.url).port);
    assert.ok(port > 0, 'port explicite');
    assert.notEqual(port, 1234, 'port 1234 n\u2019est pas en écoute sur ce poste (vrai port : 1235)');
    assert.equal(port, 1235, 'port réel LM Studio sur ce poste = 1235');
  });

  it('tokenHelp est actionnable : LM Studio + toggle MCP + port', () => {
    const b = findPreset('bionic')!;
    assert.ok(b.tokenHelp, 'aide au jeton fournie');
    assert.match(b.tokenHelp, /1235/, 'mentionne le port réel');
    assert.match(b.tokenHelp, /MCP/i, 'mentionne l\u2019activation du serveur MCP');
    assert.match(b.tokenHelp, /NEXUS_ALLOW_LOCAL_MCP|dev/i, 'rappelle que le script de dev autorise le local');
  });

  it('erreur non-MCP sur hôte local → phrase actionnable (toggle MCP + port)', () => {
    // Cas réel : LM Studio répond 200 {"error":"Unexpected endpoint or method. (POST /mcp)"}
    // → le client lève MCP_INVALID_RESPONSE.
    const err = new McpError('Réponse MCP invalide ou sans réponse à initialize. Vérifiez l\u2019adresse du serveur.', 'MCP_INVALID_RESPONSE');
    const r = describeMcpError(err, 'http://localhost:1235/mcp');
    assert.equal(r.status, 'error');
    assert.match(r.detail, /MCP/i, 'indique le serveur MCP');
    assert.match(r.detail, /1235|1234/, 'indique le(s) port(s)');
    assert.match(r.detail, /LM Studio/i, 'cible LM Studio');
  });

  it('injoignable sur hôte local → phrase actionnable ; sinon message générique (rétrocompat)', () => {
    const local = describeMcpError(new McpError('fetch failed', 'MCP_UNREACHABLE'), 'http://localhost:1235/mcp');
    assert.match(local.detail, /LM Studio/i);
    assert.match(local.detail, /port/i);

    // Hôte distant : pas de conseil LM Studio.
    const remote = describeMcpError(new McpError('Réponse MCP invalide.', 'MCP_INVALID_RESPONSE'), 'https://mcp.notion.com/mcp');
    assert.doesNotMatch(remote.detail, /toggle/i);

    // Sans contexte URL : anciens messages conservés (tests existants).
    const legacy = describeMcpError(new McpError('x', 'MCP_UNREACHABLE'));
    assert.match(legacy.detail, /ne répond pas/);
  });

  it('aucun autre preset ne pointe sur localhost (le seul local est bionic)', () => {
    const locals = MCP_PRESETS.filter((p) => {
      try { return new URL(p.url).hostname === 'localhost'; } catch { return false; }
    });
    assert.deepEqual(locals.map((p) => p.id), ['bionic']);
  });
});
