#!/usr/bin/env node
// Real production server + real Python tools, with ephemeral test-only credentials and storage.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as pause } from 'node:timers/promises';

const reservation = createServer();
await new Promise((resolve, reject) => { reservation.once('error', reject); reservation.listen(0, '127.0.0.1', resolve); });
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const directory = mkdtempSync(join(tmpdir(), 'nexus-video-check-'));
const key = randomBytes(32).toString('hex');
const env = { ...process.env, NODE_ENV: 'production', PORT: String(port), APP_API_KEY: key,
  ACCOUNT_VAULT_SECRET: randomBytes(48).toString('base64'), ACCOUNT_VAULT_DIR: directory };
const server = spawn(process.execPath, ['build/server.cjs'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
let startupError;
server.on('error', error => { startupError = error; });
server.stderr.on('data', () => {}); // No credentials or provider responses in CI output.
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (startupError || server.exitCode !== null) throw new Error('Le serveur de vérification ne démarre pas.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await pause(250);
  }
  if (!ready) throw new Error('Délai de démarrage du serveur dépassé.');
  const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--test', 'tests/pythonVideoAgent.test.ts'], {
    env: { ...process.env, NODE_ENV: 'test', NEXUS_TEST: '1', STRICT_VIDEO_DEPS: '1', TEST_SERVER_URL: `http://127.0.0.1:${port}`, TEST_APP_API_KEY: key }, stdio: 'inherit',
  });
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
  try {
    process.exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve(code ?? 1)); });
  } finally { clearTimeout(timer); }
} catch (error) {
  console.error(error.message); process.exitCode = 1;
} finally {
  if (server.exitCode === null) {
    const exited = new Promise(resolve => server.once('exit', resolve));
    server.kill('SIGTERM');
    const timer = setTimeout(() => server.kill('SIGKILL'), 5000);
    await exited;
    clearTimeout(timer);
  }
  rmSync(directory, { recursive: true, force: true });
}
