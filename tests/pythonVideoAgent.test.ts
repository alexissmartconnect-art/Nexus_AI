import { describe, test } from 'node:test';
import assert from 'node:assert';
import { execFile } from 'child_process';
import http from 'http';

/**
 * Ces tests valident la chaîne outillée du moteur Nova Motion (Python 3 + NumPy/Pillow + FFmpeg).
 * Ils se comportent différemment selon l'environnement :
 *  - prérequis présents   -> assertions strictes (comportement historique) ;
 *  - prérequis absents    -> SKIP explicite avec diagnostic (la suite npm reste verte partout) ;
 *  - STRICT_VIDEO_DEPS=1  -> aucun skip toléré (mode CI quand l'image installe les dépendances).
 *
 * L'état runtime reste vérifiable en production via `GET /api/python/status`
 * (qui expose `ready`, `python`, `ffmpeg`, `packages`).
 */
const STRICT = process.env.STRICT_VIDEO_DEPS === '1';
const TEST_SERVER_URL = (process.env.TEST_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '');

function run(cmd: string, args: string[] = [], timeout = 8000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      if (err) return reject(err);
      resolve((stdout || stderr || '').trim());
    });
  });
}

function available(cmd: string, args: string[] = []): Promise<boolean> {
  return run(cmd, args).then(() => true, () => false);
}

function skipUnless(t: { skip: (msg: string) => void }, ok: boolean, missing: string): boolean {
  if (ok) return true;
  if (STRICT) throw new Error(`Prérequis vidéo manquant : ${missing}`);
  t.skip(
    `Prérequis absent(s) de cet environnement : ${missing}. ` +
    `Installez-les (ou posez STRICT_VIDEO_DEPS=1 en CI) pour activer le moteur Nova Motion.`
  );
  return false;
}

describe('Python 3 & Nova Motion Video Engine Architecture Tests', () => {
  test('1. Python 3 binary is installed and executable', async (t) => {
    const hasPython = await available('python3', ['--version']);
    if (!skipUnless(t, hasPython, 'python3')) return;
    const version = await run('python3', ['--version']);
    assert.match(version, /^Python 3\.\d+/);
  });

  test('2. Essential Python libraries (NumPy, PIL/Pillow) are importable', async (t) => {
    const hasPython = await available('python3', ['--version']);
    if (!skipUnless(t, hasPython, 'python3')) return;
    const hasLibs = await available('python3', ['-c', 'import numpy as np; import PIL; print("LIBS_OK")']);
    if (!skipUnless(t, hasLibs, 'numpy / Pillow (pip install numpy pillow)')) return;
    const output = await run('python3', ['-c', 'import numpy as np; import PIL; print("LIBS_OK")']);
    assert.strictEqual(output, 'LIBS_OK');
  });

  test('3. FFmpeg and FFprobe are installed and accessible in PATH', async (t) => {
    const hasFfmpeg = await available('ffmpeg', ['-version']);
    if (!skipUnless(t, hasFfmpeg, 'ffmpeg')) return;
    const ffmpegOut = await run('ffmpeg', ['-version']);
    assert.match(ffmpegOut, /ffmpeg version/);

    const hasFfprobe = await available('ffprobe', ['-version']);
    if (!skipUnless(t, hasFfprobe, 'ffprobe')) return;
    const ffprobeOut = await run('ffprobe', ['-version']);
    assert.match(ffprobeOut, /ffprobe version/);
  });

  test('4. Server status endpoint /api/python/status reports ready: true', async (t) => {
    const url = `${TEST_SERVER_URL}/api/python/status`;
    const response = await new Promise<{ success: boolean; ready: boolean; packages: any } | null>((resolve) => {
      const req = http.get(url, { timeout: 3000, headers: process.env.TEST_APP_API_KEY ? { 'x-app-key': process.env.TEST_APP_API_KEY } : {} }, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      });
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.on('error', () => resolve(null));
    });

    if (!response) {
      if (!skipUnless(t, false, `serveur injoignable sur ${url} (lancez le serveur ou définissez TEST_SERVER_URL)`)) return;
      assert.fail(`Serveur vidéo indisponible : ${url}`);
    }

    assert.strictEqual(response.success, true);
    assert.ok(response.packages, 'la clé packages doit être exposée');

    // Si l'environnement local est complet, le serveur local doit rapporter ready: true.
    const envReady =
      (await available('python3', ['--version'])) &&
      (await available('python3', ['-c', 'import numpy; import PIL'])) &&
      (await available('ffmpeg', ['-version'])) &&
      (await available('ffprobe', ['-version']));

    if (!skipUnless(t, envReady, 'chaîne Python/FFmpeg complète (python3, numpy, Pillow, ffmpeg, ffprobe)')) return;
    assert.strictEqual(response.ready, true);
    assert.ok(response.packages.numpy);
    assert.ok(response.packages.PIL);
  });
});
