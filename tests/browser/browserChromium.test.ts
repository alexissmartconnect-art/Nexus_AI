/**
 * Lanceur Chromium : découverte du binaire, lancement sans vrai navigateur (spawn simulé),
 * échec explicite quand rien n'est installé, et propagation dans le gestionnaire.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserUnavailableError, findChromiumExecutable, launchBrowser, launchLocalChromium, latestVersionedEdge } from '../../server/browser/chromium';
import { BrowserManager, pickReusableSession } from '../../server/browser/manager';

function fakeChild() {
  const child = new EventEmitter() as EventEmitter & {
    stderr: EventEmitter;
    pid: number;
    exitCode: number | null;
    signalCode: NodeJS.Signals | null;
    kill: (signal?: string) => boolean;
    killed: string[];
  };
  child.stderr = new EventEmitter();
  child.pid = 4321;
  child.exitCode = null;
  child.signalCode = null;
  child.killed = [];
  child.kill = (signal?: string) => {
    child.killed.push(signal || 'SIGTERM');
    child.exitCode = 0;
    child.emit('exit', 0, signal ?? 'SIGTERM');
    return true;
  };
  return child;
}

const tmpExecutable = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chrome-bin-'));
  const file = path.join(dir, 'chromium');
  fs.writeFileSync(file, '#!/bin/sh\nexit 0\n');
  fs.chmodSync(file, 0o755);
  return file;
};

describe('lanceur Chromium : découverte', () => {
  it('utilise le chemin explicite fourni par l’environnement', () => {
    const exe = tmpExecutable();
    assert.equal(findChromiumExecutable({ BROWSER_CHROMIUM_PATH: exe } as NodeJS.ProcessEnv), exe);
  });

  it('ignore un chemin explicite qui n’existe pas', () => {
    const found = findChromiumExecutable({ BROWSER_CHROMIUM_PATH: '/chemin/inexistant/chrome', PATH: '/chemin/vide' } as NodeJS.ProcessEnv);
    assert.ok(found === null || fs.existsSync(found));
    assert.notEqual(found, '/chemin/inexistant/chrome');
  });
});

describe('lanceur Chromium : layout Edge versionné (EdgeCore)', () => {
  function fakeVersionDir(base: string, version: string, withExe: boolean): string {
    const dir = path.join(base, version);
    fs.mkdirSync(dir, { recursive: true });
    if (withExe) {
      const exe = path.join(dir, 'msedge.exe');
      fs.writeFileSync(exe, '#!/bin/sh\nexit 0\n');
      fs.chmodSync(exe, 0o755);
    }
    return dir;
  }

  it('retient la version la plus haute et ignore les dossiers non versionnés', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-edgecore-'));
    fakeVersionDir(base, '149.0.4022.97', true);
    fakeVersionDir(base, '158.0.4370.33', true);
    fakeVersionDir(base, '9.1', true);
    fs.mkdirSync(path.join(base, 'Components'), { recursive: true });
    fs.writeFileSync(path.join(base, 'msedge.exe'), 'x');
    assert.equal(latestVersionedEdge(base), path.join(base, '158.0.4370.33', 'msedge.exe'));
  });

  it('tombe sur la version inférieure si la plus haute n’a pas d’exécutable', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-edgecore-'));
    fakeVersionDir(base, '158.0.4370.33', false);
    fakeVersionDir(base, '149.0.4022.97', true);
    assert.equal(latestVersionedEdge(base), path.join(base, '149.0.4022.97', 'msedge.exe'));
  });

  it('renvoie null sur dossier vide, sans version ni sur chemin inexistant', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-edgecore-'));
    assert.equal(latestVersionedEdge(empty), null);
    assert.equal(latestVersionedEdge(path.join(empty, 'n’existe-pas')), null);
  });
});

describe('lanceur Chromium : démarrage', () => {
  it('sans binaire, l’erreur est explicite et contient la procédure', async () => {
    await assert.rejects(
      () => launchLocalChromium({ executablePath: null }),
      (err: unknown) => err instanceof BrowserUnavailableError && /Aucun Chromium/.test(err.message) && /BROWSER_CDP_URL/.test(err.hint),
    );
  });

  it('lit le point de pilotage DevTools et permet une fermeture propre', async () => {
    const child = fakeChild();
    const spawnImpl = (() => {
      setImmediate(() => child.stderr.emit('data', Buffer.from('[\n  ***\n  DevTools listening on ws://127.0.0.1:34567/devtools/browser/abc\n')));
      return child;
    }) as unknown as typeof import('node:child_process').spawn;
    const proc = await launchLocalChromium({ executablePath: '/usr/bin/chromium', spawnImpl, userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-profile-')) });
    assert.equal(proc.wsEndpoint, 'ws://127.0.0.1:34567/devtools/browser/abc');
    assert.equal(proc.engine, 'local-chromium');
    assert.equal(proc.pid, 4321);
    await proc.close();
    assert.deepEqual(child.killed, ['SIGTERM']);
  });

  it('un navigateur distant en ws:// est utilisé tel quel et n’est jamais tué', async () => {
    const proc = await launchBrowser({ env: { BROWSER_CDP_URL: 'ws://10.0.0.9:9222/devtools/browser/remote' } as NodeJS.ProcessEnv });
    assert.equal(proc.engine, 'remote-cdp');
    assert.equal(proc.wsEndpoint, 'ws://10.0.0.9:9222/devtools/browser/remote');
    await proc.close();
  });

  it('une URL de pilotage distante invalide est refusée proprement', async () => {
    await assert.rejects(
      () => launchBrowser({ env: { BROWSER_CDP_URL: 'ftp://nope' } as NodeJS.ProcessEnv }),
      /BROWSER_CDP_URL doit commencer/,
    );
  });
});

describe('gestionnaire : réutilisation de session', () => {
  it('réutilise une session ouverte mais jamais une session morte', () => {
    const alive = { id: 'a', isClosed: false };
    const dead = { id: 'd', isClosed: true };
    assert.equal(pickReusableSession([dead], 1), null);
    assert.equal(pickReusableSession([dead, alive], 1), alive);
    assert.equal(pickReusableSession([alive], 2), null, 'sous le plafond, on ouvre une nouvelle session');
    assert.equal(pickReusableSession([], 1), null);
  });
});

describe('gestionnaire : panne de moteur', () => {
  it('remonte l’indisponibilité, la mémorise et se ferme sans fuite', async () => {
    const manager = new BrowserManager({
      env: {} as NodeJS.ProcessEnv,
      launch: async () => { throw new BrowserUnavailableError('Aucun Chromium/Chrome détecté sur le serveur.', 'Installez Chromium.'); },
      sweepIntervalMs: 60_000,
    });
    try {
      await assert.rejects(() => manager.create('uid-A'), BrowserUnavailableError);
      const status = manager.status();
      assert.match(String(status.launchError), /Aucun Chromium/);
      assert.deepEqual(manager.list('uid-A'), []);
      await assert.rejects(() => manager.create('uid-A'), BrowserUnavailableError);
    } finally {
      await manager.disposeAll();
    }
  });
});
