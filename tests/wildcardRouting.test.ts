import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { SYSTEM_TOOLS_CATALOG } from '../src/lib/toolsCatalog.js';

describe('Wild Card — intégration catalogue et routes', () => {
  it('est dans le catalogue d’outils et routé dans App.tsx', () => {
    const tool = SYSTEM_TOOLS_CATALOG.find((t) => t.id === 'wildcard_3d');
    assert.ok(tool);
    assert.equal(tool?.target, 'wildcard');
    assert.equal(tool?.actionType, 'tab');
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    assert.match(app, /wildcard: 'wildcard'/);
    assert.match(app, /activeTab === 'wildcard'/);
    const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
    assert.match(server, /registerWildcardRoutes/);
    const routes = readFileSync(new URL('../server/wildcard/routes.ts', import.meta.url), 'utf8');
    assert.match(routes, /\/api\/wildcard\/run/);
  });
});
