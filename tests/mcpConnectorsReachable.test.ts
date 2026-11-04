import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPublicApiPath } from '../server/middleware/auth';

test("retour OAuth MCP : non bloqué par la barrière d'identité (navigation sans jeton)", () => {
  assert.equal(isPublicApiPath('/api/mcp/oauth/callback'), true);
  assert.equal(isPublicApiPath('/api/mcp/oauth/start'), false);
  assert.equal(isPublicApiPath('/api/mcp/servers'), false);
});

test('clic sur un connecteur : toujours un retour visible (formulaire amené à l’écran, erreur si pas de page OAuth)', () => {
  const src = readFileSync('src/components/McpConnectorsPanel.tsx', 'utf8');
  assert.match(src, /tokenFormRef\.current\?\.scrollIntoView/);
  assert.match(src, /noticeRef\.current\?\.scrollIntoView/);
  assert.match(src, /if \(!d\?\.authorizeUrl\) throw new Error/);
});
