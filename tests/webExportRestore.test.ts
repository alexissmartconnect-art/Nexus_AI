import { describe, test } from 'node:test';
import assert from 'node:assert';
import ts from 'typescript';
import JSZip from 'jszip';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import {
  buildReactLivePreviewHtml,
  isBundlerReactProject,
  isReactSourceEntryPage,
} from '../src/components/webStudio/webStudioPreviewBuilder';
import { createExportZipBlob } from '../src/components/webStudio/webStudioExportEngine';
import { setSiteAssets, clearSiteAssets } from '../src/components/webStudio/siteAssetStore';
import { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

/**
 * Régression « site-de-ventre-de-pomme » : projet Vite/React multi-fichiers importé dans le Studio Web.
 * Avant : aperçu noir (index.html charge /src/main.tsx, jamais exécuté) et export Hostinger inutilisable.
 */
const viteProject = (marker: string): WebProjectFile[] => [
  {
    path: 'index.html',
    content: `<!doctype html><html lang="fr"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Pomme</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>`,
  },
  { path: 'package.json', content: '{"name":"pomme","scripts":{"build":"vite build"},"devDependencies":{"vite":"^6.0.0","@vitejs/plugin-react":"^5.0.0"}}' },
  { path: 'vite.config.ts', content: `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });` },
  {
    path: 'src/main.tsx',
    content: `import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from './App.tsx';\nimport './index.css';\ncreateRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);`,
  },
  {
    path: 'src/App.tsx',
    content: `import { useState } from 'react';\nimport Hero from './components/Hero';\nimport type { Props } from './types';\nexport default function App() {\n  const [n] = useState<number>(1);\n  return <main><Hero title="${marker}" />{n}</main>;\n}`,
  },
  {
    path: 'src/components/Hero.tsx',
    content: `import logo from '../assets/logo.svg';\nexport default function Hero({ title }: { title: string }) {\n  return <section><img src={logo} alt="logo" /><img src="/favicon.png" alt="" /><h1>{title}</h1></section>;\n}`,
  },
  { path: 'src/types.ts', content: 'export interface Props { a: string }' },
  { path: 'src/index.css', content: 'body { background: #fff; }' },
];

/** Exécute la page d'aperçu/export comme le navigateur : décodage du bundle, TSX -> JS, rendu React réel. */
async function renderPage(html: string): Promise<Document> {
  const m = html.match(/window\.__PREVIEW_B64 = "([^"]+)"/);
  assert.ok(m, 'bundle embarqué');
  const src = Buffer.from(m![1], 'base64').toString('utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { runScripts: 'outside-only' });
  const w = dom.window as any;
  w.React = React;
  w.ReactDOM = ReactDOMClient;
  const prevDoc = (globalThis as any).document;
  const prevWin = (globalThis as any).window;
  (globalThis as any).window = w;
  (globalThis as any).document = w.document;
  try {
    new Function('window', 'document', 'React', 'ReactDOM', js)(w, w.document, React, ReactDOMClient);
    await new Promise((r) => setTimeout(r, 50));
  } finally {
    (globalThis as any).window = prevWin;
    (globalThis as any).document = prevDoc;
  }
  return w.document;
}

describe('Studio Web — projet Vite/React : aperçu, restauration, export', () => {
  test('le projet est reconnu comme source Vite à compiler', () => {
    assert.ok(isBundlerReactProject(viteProject('A')));
    assert.ok(isReactSourceEntryPage(viteProject('A'), 'index.html'));
    assert.ok(!isBundlerReactProject([{ path: 'index.html', content: '<h1>x</h1>' }, { path: 'app.js', content: '' }]));
  });

  test("l'aperçu d'un projet React multi-fichiers rend du HTML non vide", async () => {
    const doc = await renderPage(buildReactLivePreviewHtml(viteProject('VENTRE_DE_POMME'), 'Aperçu'));
    const root = doc.getElementById('root')!;
    assert.match(root.textContent || '', /VENTRE_DE_POMME/);
    const imgs = [...root.querySelectorAll('img')].map((i) => i.getAttribute('src'));
    assert.deepStrictEqual(imgs, ['/src/assets/logo.svg', '/favicon.png'], 'import d’asset -> URL du fichier');
  });

  test("restaurer une version met à jour l'aperçu", async () => {
    const before = await renderPage(buildReactLivePreviewHtml(viteProject('VERSION_2'), 'Aperçu'));
    const restored = await renderPage(buildReactLivePreviewHtml(viteProject('VERSION_1'), 'Aperçu'));
    assert.match(before.getElementById('root')!.textContent || '', /VERSION_2/);
    assert.match(restored.getElementById('root')!.textContent || '', /VERSION_1/);
  });

  test("l'export Hostinger contient un index.html qui marche et tous les assets", async () => {
    const assetZip = new JSZip();
    assetZip.file('src/assets/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    assetZip.file('public/favicon.png', new Uint8Array([137, 80, 78, 71]));
    const entries = new Map<string, any>();
    for (const p of ['src/assets/logo.svg', 'public/favicon.png']) {
      entries.set(p, { path: p, size: 4, mime: p.endsWith('.svg') ? 'image/svg+xml' : 'image/png', zipObject: assetZip.file(p)! });
    }
    setSiteAssets({ entries, entryPath: 'index.html', webRoot: '', totalBytes: 8 });
    try {
      const { blob, filename } = await createExportZipBlob({ files: viteProject('EXPORT_OK'), format: 'hostinger_cpanel', projectName: 'site-de-ventre-de-pomme' });
      assert.match(filename, /hostinger_cpanel\.zip$/);
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const index = await zip.file('index.html')!.async('string');
      assert.ok(!/src=["']\/src\/main\.tsx/.test(index), 'plus de module .tsx brut dans la page déployée');
      assert.match(index, /<title>site-de-ventre-de-pomme<\/title>/);
      const doc = await renderPage(index);
      assert.match(doc.getElementById('root')!.textContent || '', /EXPORT_OK/);
      for (const p of ['src/assets/logo.svg', 'favicon.png', 'public/favicon.png', '.htaccess', 'package.json', 'src/main.tsx']) {
        assert.ok(zip.file(p), `fichier présent dans l'export : ${p}`);
      }
    } finally {
      clearSiteAssets();
    }
  });
});
