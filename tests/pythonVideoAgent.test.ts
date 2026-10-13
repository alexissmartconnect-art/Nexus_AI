import { describe, test } from 'node:test';
import assert from 'node:assert';
import { execFile, execSync } from 'child_process';
import http from 'http';

describe('Python 3 & Nova Motion Video Engine Architecture Tests', () => {
  test('1. Python 3 binary is installed and executable', async () => {
    const version = await new Promise<string>((resolve, reject) => {
      execFile('python3', ['--version'], (err, stdout, stderr) => {
        if (err) return reject(err);
        resolve((stdout || stderr || '').trim());
      });
    });
    assert.match(version, /^Python 3\.\d+/);
  });

  test('2. Essential Python libraries (NumPy, PIL/Pillow) are importable', async () => {
    const code = 'import numpy as np; import PIL; print("LIBS_OK")';
    const output = await new Promise<string>((resolve, reject) => {
      execFile('python3', ['-c', code], (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.trim());
      });
    });
    assert.strictEqual(output, 'LIBS_OK');
  });

  test('3. FFmpeg and FFprobe are installed and accessible in PATH', async () => {
    const ffmpegOut = await new Promise<string>((resolve, reject) => {
      execFile('ffmpeg', ['-version'], (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.split('\n')[0]);
      });
    });
    assert.match(ffmpegOut, /ffmpeg version/);

    const ffprobeOut = await new Promise<string>((resolve, reject) => {
      execFile('ffprobe', ['-version'], (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout.split('\n')[0]);
      });
    });
    assert.match(ffprobeOut, /ffprobe version/);
  });

  test('4. Server status endpoint /api/python/status reports ready: true', async () => {
    const response = await new Promise<{ success: boolean; ready: boolean; packages: any }>((resolve, reject) => {
      http.get('http://localhost:3000/api/python/status', (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      }).on('error', reject);
    });

    assert.strictEqual(response.success, true);
    assert.strictEqual(response.ready, true);
    assert.ok(response.packages.numpy);
    assert.ok(response.packages.PIL);
  });
});
