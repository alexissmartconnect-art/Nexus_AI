/** Câblage du navigateur interne : aucune route morte, aucun faux navigateur, exposition conditionnelle. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path: string) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('navigateur interne : câblage serveur', () => {
  it('les routes du navigateur sont enregistrées derrière la barrière /api', () => {
    const server = read('server.ts');
    assert.match(server, /import \{ registerBrowserRoutes \} from '\.\/server\/browser\/routes';/);
    assert.match(server, /const browserRuntime = registerBrowserRoutes\(app, aiDeps\);/);
    assert.match(server, /registerAgentRoutes\(app, aiDeps, \{ browser: browserRuntime\.manager \}\)/);
  });

  it('les anciennes routes mortes ne reviennent pas', () => {
    const server = read('server.ts');
    assert.doesNotMatch(server, /['"`]\/api\/browser\/(fetch-page|search)['"`]/);
    const routes = read('server/browser/routes.ts');
    assert.doesNotMatch(routes, /['"`]\/api\/browser\/(fetch-page|search)['"`]/);
    assert.match(routes, /app\.post\('\/api\/browser\/sessions\/:id\/task'/);
    assert.match(routes, /app\.get\('\/api\/browser\/status'/);
    assert.match(routes, /app\.post\('\/api\/browser\/sessions\/:id\/extract'/);
    assert.match(routes, /app\.get\('\/api\/browser\/sessions'/);
  });

  it('les outils browser_* ne sont proposés que si un moteur est branché', () => {
    const agentRoutes = read('server/agent/routes.ts');
    assert.match(agentRoutes, /opts\.browser \? \[\.\.\.\(opts\.tools \?\? DEFAULT_TOOLS\), \.\.\.browserAgentTools\(opts\.browser, env\)\] : opts\.tools/);
    const tools = read('server/agent/tools/index.ts');
    assert.doesNotMatch(tools, /browserAgentTools/);
  });
});

describe('navigateur interne : interface honnête', () => {
  const view = read('src/components/ManusBrowserOperatorView.tsx');

  it('expose les deux modes et garde le Lecteur de page', () => {
    assert.match(view, /Navigateur Chromium/);
    assert.match(view, /Lecteur de page/);
    assert.match(view, /\/api\/browser\/status/);
    assert.match(view, /\/api\/browser\/sessions/);
    assert.match(view, /Extraction structurée/);
    assert.match(view, /browser\/sessions\/\$\{encodeURIComponent\(state\.sessionId\)\}\/extract/);
  });

  it('ne promet pas de fausse capture quand le moteur est absent', () => {
    assert.match(view, /Aucune capture ni page simulée/);
    assert.match(view, /status\?\.hint/, 'la procédure renvoyée par le serveur est affichée');
    assert.doesNotMatch(view, /IP locale authentique|navigateur fonctionne déjà|sessions? actives?/i);
    assert.doesNotMatch(view, /localhost|127\.0\.0\.1/, 'le navigateur du client ne doit jamais appeler un service local');
  });

  it('le code serveur du navigateur ne contient aucune donnée de démonstration', () => {
    for (const path of ['server/browser/session.ts', 'server/browser/manager.ts', 'server/browser/task.ts', 'server/browser/routes.ts']) {
      const source = read(path);
      assert.doesNotMatch(source, /unsplash|big buck bunny|example\.com\/demo|lorem ipsum/i, path);
    }
  });

  it('le déploiement documente l’installation facultative de Chromium', () => {
    assert.match(read('Dockerfile'), /ARG INSTALL_CHROMIUM=0/);
    assert.match(read('Dockerfile'), /apk add --no-cache chromium/);
    assert.match(read('.env.example'), /BROWSER_CDP_URL/);
    assert.match(read('.env.example'), /BROWSER_CHROMIUM_PATH/);
    assert.match(read('docs/NAVIGATEUR_CHROMIUM.md'), /BROWSER_CDP_URL/);
  });
});
