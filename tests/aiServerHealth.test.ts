/**
 * Test d'intégration : démarre le VRAI serveur (server.ts) et interroge /api/health/privacy.
 * Vérifie qu'aucune valeur de clé n'apparaît dans la réponse.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FAKE_KEY = 'sk-or-v1-' + 'TESTSECRETVALUE'.repeat(3);

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

function waitFor(child: ChildProcess, pattern: RegExp, ms: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`serveur non prêt après ${ms} ms :\n${buf.slice(-800)}`)), ms);
    const onData = (d: Buffer) => {
      buf += d.toString();
      if (pattern.test(buf)) {
        clearTimeout(timer);
        resolve(buf);
      }
    };
    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`serveur arrêté (code ${code}) :\n${buf.slice(-800)}`));
    });
  });
}

describe('intégration : serveur réel', () => {
  it('GET /api/health/privacy répond sans contenu ni valeur de clé', async (t) => {
    let child: ChildProcess | undefined;
    try {
      const port = await freePort();
      child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
        cwd: ROOT,
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'development',
          OPENROUTER_API_KEY: FAKE_KEY,
          AI_ZDR_MODE: 'strict',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      await waitFor(child, /Running on|Application accessible/, 90_000);

      const res = await fetch(`http://127.0.0.1:${port}/api/health/privacy`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const text = await res.text();
      const body = JSON.parse(text);
      assert.equal(body.policyVersion, 'ai-policy-1');
      assert.equal(body.zdrMode, 'strict');
      assert.equal(body.keysConfigured.openrouter, true, 'la présence de la clé est signalée sans sa valeur');
      assert.equal(body.providerRetention.gemini, 'paid-only');
      assert.ok(!text.includes('TESTSECRETVALUE'), 'aucune valeur de clé dans la réponse');
      assert.ok(!text.includes('sk-or-v1'), 'aucun préfixe de clé dans la réponse');
    } finally {
      if (child && child.exitCode === null) child.kill('SIGTERM');
    }
    t.diagnostic('serveur démarré et arrêté proprement');
  });
});
