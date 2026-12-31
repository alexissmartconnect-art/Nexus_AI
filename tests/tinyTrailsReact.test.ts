import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as React from 'react';
import * as ReactDOMClient from 'react-dom/client';
import ts from 'typescript';
import JSZip from 'jszip';
import { detectIntent } from '../src/lib/webStudioFree';
import { TINY_TRAILS_TEMPLATE } from '../src/components/webStudio/tinyTrailsTemplate';
import { generateSiteFromPrompt } from '../src/components/webStudio/webStudioSimpleGenerator';
import { buildReactLivePreviewHtml, isReactSourceEntryPage } from '../src/components/webStudio/webStudioPreviewBuilder';
import { createExportZipBlob } from '../src/components/webStudio/webStudioExportEngine';

const videoUrl = 'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260713_234424_b1332b69-2e69-4302-8dbc-40f86846afbd.mp4';
const prompt = `Build a full-screen animated 404 page in React, Tailwind CSS, and Lucide React. Video source URL: ${videoUrl} Font: https://fonts.googleapis.com/css2?family=Inter. Return App.tsx.`;

test('une URL de média dans un cahier des charges est une génération, pas un clonage', () => {
  assert.deepEqual(detectIntent(prompt), { kind: 'generate', prompt });
  assert.equal(detectIntent('https://stripe.com').kind, 'clone');
  assert.equal(detectIntent('cloner https://stripe.com en sombre').kind, 'clone');
});

test('le cahier des charges React passe intégralement au modèle et le projet est exécutable', async () => {
  let received = '';
  const site = await generateSiteFromPrompt({ prompt, chat: async ({ system, user }) => {
    assert.match(system, /React senior/); received = user;
    return { model: 'test-model', provider: 'test-provider', text: `=== FILE: src/App.tsx ===\nimport React from 'react';\nexport default function App() { return <h1>TinyTrails</h1>; }\n=== END FILE ===` };
  }});
  assert.equal(received, prompt);
  assert.equal(site.model, 'test-model');
  assert.ok(isReactSourceEntryPage(site.files, 'index.html'));
  assert.ok(site.files.some(f => f.path === 'package.json'));
  assert.match(buildReactLivePreviewHtml(site.files), /__PREVIEW_B64/);
});

test('une réponse sans composant React échoue plutôt que de produire un faux site', async () => {
  await assert.rejects(generateSiteFromPrompt({ prompt, chat: async () => ({ model: 'test', provider: 'test', text: 'aucun composant' }) }));
});

test('TinyTrails : rendu réel, ouverture, Escape et fermeture du menu', async () => {
  const files = TINY_TRAILS_TEMPLATE.defaultFiles;
  assert.ok(isReactSourceEntryPage(files, 'index.html'));
  const html = buildReactLivePreviewHtml(files);
  const match = html.match(/window\.__PREVIEW_B64 = "([^"]+)"/);
  assert.ok(match);
  const src = Buffer.from(match[1], 'base64').toString('utf8');
  const output = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None }, reportDiagnostics: true });
  assert.deepEqual(output.diagnostics, []);
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window as any;
  w.React = React; w.ReactDOM = ReactDOMClient;
  w.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  w.HTMLMediaElement.prototype.pause = () => {};
  const prevDoc = (globalThis as any).document, prevWin = (globalThis as any).window;
  (globalThis as any).window = w; (globalThis as any).document = w.document;
  try {
    new Function('window', 'document', 'React', 'ReactDOM', output.outputText)(w, w.document, React, ReactDOMClient);
    await new Promise(r => setTimeout(r, 80));
    assert.match(w.document.body.textContent, /Oops, something went wrong!/);
    assert.equal(w.document.querySelector('video').getAttribute('src'), videoUrl);
    const open = w.document.querySelector('[aria-label="Open menu"]');
    open.click(); await new Promise(r => setTimeout(r, 30));
    assert.equal(open.getAttribute('aria-expanded'), 'true');
    assert.equal(w.document.body.style.overflow, 'hidden');
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(r => setTimeout(r, 30));
    assert.equal(open.getAttribute('aria-expanded'), 'false');
    assert.equal(w.document.body.style.overflow, '');
  } finally {
    (globalThis as any).window = prevWin; (globalThis as any).document = prevDoc; dom.window.close();
  }
});

test('export React conserve le composant source et la configuration Vite', async () => {
  const files = TINY_TRAILS_TEMPLATE.defaultFiles;
  const { blob } = await createExportZipBlob({ files, format: 'react_vite', projectName: 'TinyTrails' });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.equal(await zip.file('src/App.tsx')!.async('string'), files.find(f => f.path === 'src/App.tsx')!.content);
  assert.match(await zip.file('index.html')!.async('string'), /404 - Page Not Found/);
  assert.ok(zip.file('vite.config.mjs'), 'config Vite generee par le scaffold moderne');
  assert.match(await zip.file('package.json')!.async('string'), /@tailwindcss\/vite/, 'Tailwind v4 via le plugin Vite (plus de PostCSS)');
});
