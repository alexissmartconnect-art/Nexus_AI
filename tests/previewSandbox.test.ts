/**
 * Aperçus HTML générés : l'iframe ne doit jamais cumuler allow-scripts et allow-same-origin.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PREVIEW_SANDBOX_CHAT, PREVIEW_SANDBOX_STUDIO, PREVIEW_STORAGE_SHIM, isIsolatedSandbox, isMessageFromFrame, withPreviewStorageShim } from '../src/lib/previewSandbox';
import { createSecurityHeadersMiddleware } from '../server/security/headers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(tsx?|jsx?|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe('sandbox des aperçus', () => {
  it('les constantes d’aperçu sont isolées (pas de same-origin, pas de navigation du parent)', () => {
    assert.equal(isIsolatedSandbox(PREVIEW_SANDBOX_CHAT), true);
    assert.equal(isIsolatedSandbox(PREVIEW_SANDBOX_STUDIO), true);
    assert.match(PREVIEW_SANDBOX_CHAT, /allow-scripts/);
    for (const bad of ['allow-scripts allow-same-origin', 'allow-top-navigation', 'allow-popups-to-escape-sandbox allow-scripts', '']) {
      assert.equal(isIsolatedSandbox(bad), false, bad);
    }
  });

  it('aucun fichier source ne combine allow-scripts et allow-same-origin dans un attribut sandbox', () => {
    const offenders: string[] = [];
    for (const f of [...walk(path.join(root, 'src')), ...walk(path.join(root, 'server')), path.join(root, 'server.ts')]) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/sandbox\s*=\s*(?:\{\s*)?(["'`])([^"'`]*)\1/g)) {
        if (/allow-scripts/.test(m[2]) && /allow-same-origin/.test(m[2])) offenders.push(`${path.relative(root, f)}: ${m[2]}`);
      }
      for (const m of src.matchAll(/setAttribute\(\s*['"]sandbox['"]\s*,\s*(["'`])([^"'`]*)\1/g)) {
        if (/allow-scripts/.test(m[2]) && /allow-same-origin/.test(m[2])) offenders.push(`${path.relative(root, f)}: ${m[2]}`);
      }
    }
    assert.deepEqual(offenders, []);
  });

  it('les trois aperçus utilisent les constantes isolées', () => {
    for (const [f, c] of [
      ['src/components/MarkdownRenderer.tsx', 'PREVIEW_SANDBOX_CHAT'],
      ['src/components/webStudio/GoogleStudioLivePreview.tsx', 'PREVIEW_SANDBOX_STUDIO'],
      ['src/components/webStudio/WebPremiumReactGeneratorTab.tsx', 'PREVIEW_SANDBOX_STUDIO'],
    ]) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      assert.match(src, new RegExp(`sandbox=\\{${c}\\}`), f);
      assert.doesNotMatch(src, /allow-same-origin/, f);
    }
  });

  it('le snapshot visuel n’exécute aucun script : copie inerte allow-same-origin SANS allow-scripts', () => {
    const src = fs.readFileSync(path.join(root, 'src/lib/visualCodeInspector.ts'), 'utf8');
    const m = src.match(/setAttribute\(\s*'sandbox'\s*,\s*'([^']*)'/);
    assert.ok(m, 'copie inerte présente');
    assert.equal(m![1], 'allow-same-origin');
    assert.doesNotMatch(src, /contentDocument\s*\?\.?\s*\.?documentElement|iframe\.contentDocument/);
  });

  it('le shim de stockage est inséré une seule fois, après <head>', () => {
    const once = withPreviewStorageShim('<!DOCTYPE html><html><head><title>x</title></head><body></body></html>');
    assert.ok(once.indexOf('data-nexus-storage-shim') > once.indexOf('<head>'));
    assert.ok(once.indexOf('data-nexus-storage-shim') < once.indexOf('<title>'));
    assert.equal(withPreviewStorageShim(once), once);
    assert.ok(withPreviewStorageShim('<p>nu</p>').startsWith(PREVIEW_STORAGE_SHIM));
  });

  it('le shim remplace localStorage quand l’accès lève une SecurityError', () => {
    const fakeWindow: any = {};
    Object.defineProperty(fakeWindow, 'localStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
    Object.defineProperty(fakeWindow, 'sessionStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
    const code = PREVIEW_STORAGE_SHIM.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    new Function('window', code)(fakeWindow);
    fakeWindow.localStorage.setItem('a', 1);
    assert.equal(fakeWindow.localStorage.getItem('a'), '1');
    assert.equal(fakeWindow.sessionStorage.getItem('zzz'), null);
  });

  it('les messages ne sont acceptés que de la fenêtre de l’iframe', () => {
    const win = {};
    assert.equal(isMessageFromFrame({ source: win }, { contentWindow: win }), true);
    assert.equal(isMessageFromFrame({ source: {} }, { contentWindow: win }), false);
    assert.equal(isMessageFromFrame({ source: win }, null), false);
  });
});

describe('CSP serveur', () => {
  it('impose frame-ancestors, base-uri, object-src et form-action sans restreindre script-src', () => {
    const headers: Record<string, string> = {};
    createSecurityHeadersMiddleware({} as NodeJS.ProcessEnv)(
      { path: '/', headers: {}, secure: false } as never,
      { setHeader: (k: string, v: string) => { headers[k] = v; } } as never,
      () => {},
    );
    const csp = headers['Content-Security-Policy'];
    assert.match(csp, /frame-ancestors 'self'/);
    assert.match(csp, /base-uri 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /form-action 'self'/);
    assert.doesNotMatch(csp, /script-src/);
  });
});
