// Garde-fou anti-503 : Hostinger démarre `dist/server.cjs`. Le build doit le produire
// et ce relais doit réellement démarrer le serveur (/api/health répond).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';

const root = process.cwd();
const entry = join(root, 'dist', 'server.cjs');
let entryReady = false;

test('build:server produit le relais dist/server.cjs attendu par Hostinger', () => {
  if (!existsSync(join(root, 'build', 'server.cjs'))) {
    // L'API évite npm.cmd sous Windows et fonctionne aussi lorsque le CLI
    // esbuild est un binaire natif (et non un script JavaScript) sous Linux.
    // Garder ces options alignées sur build:server dans package.json.
    buildSync({
      entryPoints: [join(root, 'server.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      packages: 'external',
      sourcemap: 'external',
      outfile: join(root, 'build', 'server.cjs'),
    });
  }
  execFileSync(process.execPath, ['scripts/prune-server-artifacts.cjs'], { cwd: root, stdio: 'pipe' });
  assert.ok(existsSync(entry), 'dist/server.cjs absent : Hostinger répondra 503');
  assert.match(readFileSync(entry, 'utf8'), /require\('\.\.\/build\/server\.cjs'\)/);
  entryReady = true;
});

test('démarrage via dist/server.cjs sans clés : /api/health répond 200', async (t) => {
  if (!entryReady) {
    t.skip('le build du relais a échoué');
    return;
  }
  const port = 39000 + Math.floor(Math.random() * 500);
  let childStderr = '';
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    env: { PATH: process.env.PATH ?? '', NODE_ENV: 'production', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'], // pipe stderr pour détecter crash rapide
  });
  child.stderr.on('data', d => { childStderr += d.toString().slice(0, 2048); });
  try {
    // Timeout étendu à 90s pour CI lente (GitHub runners parfois saturés).
    let status = 0;
    for (let i = 0; i < 180 && status !== 200; i++) {
      if (childStderr.includes('Error:') && !childStderr.includes('no keys')) {
        throw new Error(`Serveur crashé au démarrage : ${childStderr.slice(0, 512)}`);
      }
      await new Promise((r) => setTimeout(r, 500));
      try { status = (await fetch(`http://127.0.0.1:${port}/api/health`)).status; } catch { /* pas encore prêt */ }
    }
    assert.equal(status, 200);
  } finally {
    child.kill('SIGKILL');
  }
});
