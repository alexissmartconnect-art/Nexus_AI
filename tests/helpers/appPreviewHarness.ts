/**
 * Exécute le VRAI document d'aperçu (buildReactLivePreviewHtml + script de cycle de vie) dans jsdom.
 * Les scripts CDN sont remplacés par les fichiers UMD identiques installés dans node_modules
 * (même paquet, même version : vérifié), React/ReactDOM par ceux du dépôt, Babel par TypeScript.
 * Aucun réseau. Le succès = message « ready » du cycle de vie (premier rendu réel), comme dans l'iframe.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import ts from 'typescript';
import { buildReactLivePreviewHtml } from '../../src/components/webStudio/webStudioPreviewBuilder';
import { previewLifecycleScript } from '../../src/lib/previewLifecycle';
import type { WebProjectFile } from '../../src/components/webStudio/webStudioTypes';
import type { RenderOutcome } from '../../src/lib/appBuilder/pipeline';

const root = join(import.meta.dirname, '..', '..');
const SHELL_PROVIDED = /cdn\.tailwindcss\.com|@tailwindcss\/browser@|unpkg\.com\/(react@|react-dom@|@babel\/standalone@|lucide@)/;

/** URL unpkg → fichier local du même paquet ; lève si la version installée diffère. */
export function localFileForCdn(url: string): string {
  const m = url.match(/^https:\/\/unpkg\.com\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/(.+)$/);
  if (!m) throw new Error(`URL CDN inattendue : ${url}`);
  const [, pkg, version, file] = m;
  // L'aperçu utilise React Router 6 en UMD, indépendamment de la version de l'application.
  const localPackage = pkg === 'react-router' || pkg === 'react-router-dom' || pkg === 'react-is' ? `preview-${pkg}` : pkg;
  const packageDir = join(root, 'node_modules', localPackage);
  const installed = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8'));
  if (installed.name !== pkg || installed.version !== version) throw new Error(`${pkg} : aperçu ${version} ≠ installé ${installed.name}@${installed.version}`);
  return join(packageDir, file);
}

export function scriptUrls(html: string): string[] {
  return [...html.matchAll(/<script src="([^"]+)"[^>]*><\/script>/g)].map((m) => m[1]);
}

let reactDom: typeof import('react-dom') & typeof import('react-dom/client');
let react: typeof import('react');

async function ensureReact(): Promise<void> {
  if (react) return;
  const boot = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
  Object.assign(globalThis, { window: boot.window, document: boot.window.document });
  react = (await import('react')).default as unknown as typeof import('react');
  const dom = (await import('react-dom')).default;
  const client = await import('react-dom/client');
  reactDom = Object.assign({}, dom, { createRoot: client.createRoot, hydrateRoot: client.hydrateRoot }) as typeof reactDom;
}

export async function renderPreviewInJsdom(files: WebProjectFile[], opts: { timeoutMs?: number; inspect?: (doc: Document) => void | Promise<void> } = {}): Promise<RenderOutcome & { html: string; text: string; scripts: string[] }> {
  await ensureReact();
  const original = buildReactLivePreviewHtml(files, 'Test');
  const scripts = scriptUrls(original);
  const libs = scripts.filter((u) => !SHELL_PROVIDED.test(u));
  const html = original
    .replace(/<script src="[^"]+"[^>]*><\/script>/g, '')
    .replace('<head>', `<head>${previewLifecycleScript('jsdom', true)}`);
  const messages: { state: string; message?: string }[] = [];
  const vc = new VirtualConsole();
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(win) {
      Object.assign(globalThis, { window: win, document: win.document });
      const w = win as unknown as Record<string, unknown> & Window;
      w.React = react;
      w.ReactDOM = reactDom;
      w.Babel = {
        transform: (src: string) => ({
          code: ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }).outputText,
        }),
      };
      w.postMessage = ((data: { state: string; message?: string }) => { messages.push(data); }) as Window['postMessage'];
      // Après le cycle de vie (capture) : évite que React réimprime l'erreur dans la console Node.
      win.addEventListener('error', (e) => e.preventDefault());
      for (const url of libs) win.eval(readFileSync(localFileForCdn(url), 'utf8'));
    },
  });
  const deadline = Date.now() + (opts.timeoutMs ?? 5000);
  try {
    while (Date.now() < deadline) {
      const end = messages.find((m) => m.state === 'ready' || m.state === 'error');
      if (end) {
        // Laisse React terminer un éventuel second rendu puis relit l'état final.
        await new Promise((r) => setTimeout(r, 30));
        const err = messages.find((m) => m.state === 'error');
        const text = dom.window.document.getElementById('root')?.textContent || '';
        await opts.inspect?.(dom.window.document);
        return err ? { ok: false, error: err.message || 'erreur', html: original, text, scripts } : { ok: true, html: original, text, scripts };
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    return { ok: false, error: 'Délai de rendu dépassé (jsdom).', html: original, text: '', scripts };
  } finally {
    dom.window.close();
  }
}
