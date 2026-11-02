import { describe, test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backupToGoogleDrive, restoreFromGoogleDrive, parseDriveError, DriveError, DRIVE_FILE_SCOPE } from '../src/lib/googleDriveSync.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const r = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const keys: any[] = [{ id: 'k1', provider: 'openai', key: 'sk-test-xxxxxxxx', label: 't' }];
const scope403 = { error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }], details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } };

describe('Google Drive : erreurs 401/403 lisibles', () => {
  test('403 scope insuffisant → kind scope + invite à reconnecter', () => {
    const e = parseDriveError(403, JSON.stringify(scope403));
    assert.equal(e.kind, 'scope');
    assert.match(e.message, /Reconnecter Google Drive/);
  });
  test('403 API désactivée → kind api_disabled + console Google Cloud', () => {
    const e = parseDriveError(403, JSON.stringify({ error: { message: 'Google Drive API has not been used in project 1 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } }));
    assert.equal(e.kind, 'api_disabled');
    assert.match(e.message, /Google Drive API/);
  });
  test('401 → reconnect', () => assert.equal(parseDriveError(401, '').kind, 'reconnect'));
});

describe('Google Drive : jeton rafraîchi puis nouvel essai', () => {
  test('403 scope → un nouveau jeton est demandé et la sauvegarde réussit', async () => {
    const seen: string[] = [];
    globalThis.fetch = (async (url: any, init: any) => {
      const auth = init?.headers?.Authorization;
      seen.push(`${init?.method || 'GET'} ${auth}`);
      if (auth === 'Bearer old') return r(403, scope403);
      if (String(url).includes('/drive/v3/files?q=')) return r(200, { files: [] });
      return r(200, { id: 'f1', modifiedTime: '2026-11-02T17:00:00Z' });
    }) as any;
    const asked: boolean[] = [];
    let current = 'old';
    const res = await backupToGoogleDrive(async (fresh) => { asked.push(fresh); if (fresh) current = 'new'; return current; }, keys, 'motdepasse');
    assert.equal(res.fileId, 'f1');
    assert.equal(asked.filter(Boolean).length, 1);
    assert.ok(seen.some((s) => s.startsWith('POST Bearer new')));
  });
  test('jeton fixe refusé (403) → DriveError claire, aucun contenu en clair', async () => {
    globalThis.fetch = (async () => r(403, scope403)) as any;
    await assert.rejects(backupToGoogleDrive('old', keys, 'motdepasse'), (e: any) => e instanceof DriveError && e.kind === 'scope');
  });
  test('aller-retour chiffré : le fichier envoyé ne contient pas la clé en clair', async () => {
    let stored = '';
    globalThis.fetch = (async (url: any, init: any) => {
      if (init?.method === 'POST') { stored = String(init.body); return r(200, { id: 'f1' }); }
      if (String(url).includes('alt=media')) return r(200, stored.split('\r\n\r\n')[2].split('\r\n--')[0]);
      return r(200, { files: stored ? [{ id: 'f1' }] : [] });
    }) as any;
    await backupToGoogleDrive('tok', keys, 'motdepasse');
    assert.ok(!stored.includes('sk-test-xxxxxxxx'));
    const back = await restoreFromGoogleDrive('tok', 'motdepasse');
    assert.equal(back.apiKeys[0].key, 'sk-test-xxxxxxxx');
  });
});

describe('Portée et interface simplifiée', () => {
  const fb = readFileSync(new URL('../src/lib/firebase.ts', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/components/ApiVaultView.tsx', import.meta.url), 'utf8');
  test('seule la portée drive.file est demandée, avec re-consentement explicite', () => {
    assert.equal(DRIVE_FILE_SCOPE, 'https://www.googleapis.com/auth/drive.file');
    assert.ok(!/auth\/drive['"]/.test(fb) && !fb.includes('drive.appdata'));
    assert.match(fb, /prompt: 'consent'/);
    assert.match(fb, /DRIVE_TOKEN_EXP_KEY/);
  });
  test('un bouton « Sauvegarder maintenant », restauration Drive ou fichier, plus de saisie de jeton', () => {
    assert.match(ui, /Sauvegarder maintenant/);
    assert.match(ui, /Restaurer depuis Drive/);
    assert.match(ui, /Restaurer un fichier/);
    assert.ok(!ui.includes('driveTokenInput') && !ui.includes('driveSubTab'));
  });
});
