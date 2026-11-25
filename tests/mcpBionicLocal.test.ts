// Connecteurs MCP — fiabilité (décision du 24/11/2026) :
// « Bionic / LM Studio » a été RETIRÉ des préréglages. LM Studio est un HÔTE MCP (client) :
// il n'expose AUCUN serveur MCP, donc le preset fictif http://localhost:1235/mcp ne pouvait
// jamais fonctionner (1235 = serveur interne Bionic, qui refuse /mcp : « Unexpected endpoint »).
// Règle de fiabilité : la liste ne contient QUE des serveurs MCP distants officiels (https),
// et si un utilisateur pointe malgré tout vers un hôte local, l'erreur reste actionnable
// (cas : serveur MCP local qu'il a lui-même lancé — port/chemin à vérifier).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MCP_PRESETS } from '../server/mcp/presets';
import { describeMcpError } from '../server/mcp/routes';
import { McpError } from '../server/mcp/client';

describe('Connecteurs MCP — fiabilité', () => {
  it('aucun preset ne pointe sur un hôte local (tous sont des serveurs MCP distants officiels)', () => {
    assert.ok(MCP_PRESETS.length >= 10, 'au moins 10 connecteurs officiels');
    for (const p of MCP_PRESETS) {
      const u = new URL(p.url);
      assert.notEqual(u.hostname.toLowerCase(), 'localhost', `${p.id} ne doit pas pointer sur localhost`);
      assert.ok(!u.hostname.toLowerCase().startsWith('127.'), `${p.id} ne doit pas pointer sur 127.x`);
    }
  });

  it('tous les presets utilisent https (aucune adresse http locale)', () => {
    for (const p of MCP_PRESETS) assert.match(p.url, /^https:\/\//, `${p.id} doit être https`);
  });

  it('erreur non-MCP sur hôte local → phrase actionnable (LM Studio + port)', () => {
    // Cas réel : LM Studio/Bionic répond 200 {"error":"Unexpected endpoint or method."}
    // → le client lève MCP_INVALID_RESPONSE ; le message doit être honnête et actionnable.
    const err = new McpError('Réponse MCP invalide ou sans réponse à initialize. Vérifiez l’adresse du serveur.', 'MCP_INVALID_RESPONSE');
    const r = describeMcpError(err, 'http://localhost:1235/mcp');
    assert.equal(r.status, 'error');
    assert.match(r.detail, /LM Studio/i, 'cible LM Studio');
    assert.match(r.detail, /1235/, 'cite le port saisi');
    assert.match(r.detail, /1234/, 'indique le vrai port du serveur LM Studio');
  });

  it('injoignable sur hôte local → phrase actionnable ; hôte distant → pas de conseil local', () => {
    const local = describeMcpError(new McpError('fetch failed', 'MCP_UNREACHABLE'), 'http://localhost:1235/mcp');
    assert.match(local.detail, /port/i);
    assert.match(local.detail, /LM Studio/i);

    // Hôte distant : pas de conseil « local ».
    const remote = describeMcpError(new McpError('Réponse MCP invalide.', 'MCP_INVALID_RESPONSE'), 'https://mcp.notion.com/mcp');
    assert.doesNotMatch(remote.detail, /localhost/i);

    // Sans contexte URL : anciens messages conservés (tests existants).
    const legacy = describeMcpError(new McpError('x', 'MCP_UNREACHABLE'));
    assert.match(legacy.detail, /ne répond pas/);
  });
});
