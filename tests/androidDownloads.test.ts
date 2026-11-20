import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { androidDownloads } from '../server/androidDownloads';
import { createStaticShieldMiddleware } from '../server/middleware/auth';

test('APK and exact domain verification are served; missing assets and other dotfiles are not', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-android-'));
  fs.mkdirSync(path.join(root, 'downloads'));
  fs.mkdirSync(path.join(root, '.well-known'));
  fs.writeFileSync(path.join(root, 'downloads/Nexus-Android.apk'), 'apk-test');
  fs.writeFileSync(path.join(root, '.well-known/assetlinks.json'), '[]');
  fs.writeFileSync(path.join(root, '.well-known/private'), 'private');
  const app = express();
  app.use(androidDownloads(root));
  app.use(createStaticShieldMiddleware());
  app.use(express.static(root));
  app.get('*', (_req, res) => res.send('SPA'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const apk = await fetch(`${base}/downloads/Nexus-Android.apk`, { method: 'HEAD' });
    assert.equal(apk.status, 200);
    assert.match(apk.headers.get('content-type') || '', /^application\/vnd\.android\.package-archive/);
    const links = await fetch(`${base}/.well-known/assetlinks.json`);
    assert.equal(links.status, 200);
    assert.deepEqual(await links.json(), []);
    assert.equal((await fetch(`${base}/.well-known/private`)).status, 404);
    fs.rmSync(path.join(root, '.well-known/assetlinks.json'));
    assert.equal((await fetch(`${base}/.well-known/assetlinks.json`)).status, 404);
    fs.rmSync(path.join(root, 'downloads/Nexus-Android.apk'));
    assert.equal((await fetch(`${base}/downloads/Nexus-Android.apk`, { method: 'HEAD' })).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
