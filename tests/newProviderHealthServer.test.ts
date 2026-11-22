import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer(); s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); });
  });
}
function waitFor(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error(`Démarrage serveur : ${output.slice(-1000)}`)), 60_000);
    const onData = (chunk: Buffer) => { output += chunk.toString(); if (/Running on/.test(output)) { clearTimeout(timer); resolve(); } };
    child.stdout?.on('data', onData); child.stderr?.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Serveur arrêté ${code} : ${output.slice(-1000)}`)); });
  });
}

test('route réelle de diagnostic : chaque fournisseur reçoit sa propre clé et son contexte', async () => {
  const port = await freePort();
  const vault = mkdtempSync(join(tmpdir(), 'nexus-provider-test-'));
  const child = spawn(process.execPath, ['--require', './tests/setup/noExternalNetwork.cjs', '--require', './tests/setup/mockNewProviderFetch.cjs', '--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(), env: { ...process.env, PORT: String(port), NODE_ENV: 'development', AI_ZDR_MODE: 'client', ACCOUNT_VAULT_DIR: vault, ACCOUNT_VAULT_SECRET: 'cle-de-test-locale-sans-donnee-reelle'  }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    await waitFor(child);
    const check = async (body: unknown) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/health/provider`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal(res.status, 200); const text = await res.text(); assert.ok(!text.includes('cle-fictive-12345678')); return JSON.parse(text);
    };
    const apiKey = 'cle-fictive-12345678';
    assert.equal((await check({ provider: 'ifm' })).status, 'no_key');
    assert.equal((await check({ provider: 'ifm', apiKey })).status, 'unreachable');
    assert.equal((await check({ provider: 'ifm', apiKey, runInference: true })).status, 'valid');
    assert.equal((await check({ provider: 'zai', apiKey, region: 'china', runInference: true })).status, 'valid');
    assert.equal((await check({ provider: 'cloudflare', apiKey })).status, 'unreachable');
    const cf = await check({ provider: 'cloudflare', apiKey, cloudflareAccountId: '0123456789abcdef0123456789abcdef' });
    assert.equal(cf.status, 'valid'); assert.match(cf.message, /permission Write/);
    assert.equal((await check({ provider: 'fournisseur-inconnu', apiKey })).status, 'unreachable');
    // La route de chat utilise réellement la région et le jeton Workers AI des réglages de ce compte.
    const headers = { 'content-type': 'application/json', 'x-account-uid': 'compte-test' };
    const save = await fetch(`http://127.0.0.1:${port}/api/account/state`, { method: 'POST', headers, body: JSON.stringify({
      apiKeys: [{ id: 'k_zai', provider: 'zai', key: apiKey }, { id: 'k_ifm', provider: 'ifm', key: apiKey }],
      settings: { providerRegions: { zai: { region: 'china' } }, cloudflareAccountId: '0123456789abcdef0123456789abcdef', cloudflareApiToken: apiKey },
    }) });
    assert.equal(save.status, 200);
    for (const [provider, model] of [['ifm', 'IFM/K2-Horizon-375B-A23B'], ['zai', 'glm-4.7-flash'], ['cloudflare', '@cf/meta/llama-3.1-8b-instruct-fp8-fast']]) {
      const response = await fetch(`http://127.0.0.1:${port}/api/ai/run`, { method: 'POST', headers, body: JSON.stringify({
        provider, model, pinnedOnly: true, freeOnly: true, zeroRetention: false, messages: [{ role: 'user', content: 'Bonjour' }],
      }) });
      const payload = await response.json();
      assert.equal(response.status, 200, JSON.stringify(payload));
      assert.equal(payload.provider, provider);
      assert.equal(payload.text, 'ok');
    }

  } finally {
    if (child.exitCode === null) {
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      child.kill('SIGKILL');
      await exited;
    }
    rmSync(vault, { recursive: true, force: true });
  }
});
