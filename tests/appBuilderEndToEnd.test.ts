import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { renderPreviewInJsdom } from './helpers/appPreviewHarness';
import { buildApp, iterateApp, AppBuildError, validateAppFiles, createAppToolbox, type AppProgressEvent, type RenderCheck } from '../src/lib/appBuilder/pipeline';
import { createMonoAgentEngine, type AppBuilderEngine, type AppBuilderEngineRequest } from '../src/lib/appBuilder/engine';
import { AGENT_TOOL_IDS, MAX_AUTO_FIXES, detectSkills } from '../src/lib/appBuilder/registry';
import { loadWebProject, saveWebProject, webProjectStorageKey } from '../src/components/webStudio/webProjectStorage';
import { createExportZipBlob } from '../src/components/webStudio/webStudioExportEngine';

/** Modèle SIMULÉ : réponses scriptées par étape, journal des requêtes (aucun appel IA réel). */
function scriptedEngine(script: Partial<Record<AppBuilderEngineRequest['purpose'], string[]>>) {
  const calls: AppBuilderEngineRequest[] = [];
  const engine: AppBuilderEngine = {
    kind: 'mono',
    async complete(req) {
      calls.push(req);
      if (req.signal?.aborted) throw new DOMException('Annulé', 'AbortError');
      const next = script[req.purpose]?.shift();
      if (next === undefined) throw new Error(`Pas de réponse simulée pour ${req.purpose}`);
      return { text: next, provider: 'simulé', model: `sim-${req.purpose}` };
    },
  };
  return { engine, calls };
}

const PLAN = JSON.stringify({
  name: 'Budget Facile', summary: 'Suivi de dépenses avec graphique.', features: ['ajout', 'graphique'],
  libraries: ['recharts', 'axios'],
  files: [{ path: 'src/App.tsx', role: 'écran principal' }, { path: 'src/lib/format.ts', role: 'formatage' }, { path: 'package.json', role: 'interdit' }],
});

const BROKEN_CODE = `=== FILE: src/App.tsx ===
import { useState } from 'react';
import { BarChart, Bar, XAxis } from 'recharts';
export default function App() {
  const [items] = useState([{ c: 'Courses', v: 40 }]);
  return <main><h1>Budget Facile</h1><p>{formatEuro(items[0].v)}</p><BarChart width={240} height={160} data={items}><XAxis dataKey="c" /><Bar dataKey="v" /></BarChart></main>;
}
=== END FILE ===
=== FILE: src/lib/format.ts ===
export function formatEuro(n: number): string { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n); }
=== END FILE ===
=== FILE: package.json ===
{"dependencies":{"evil":"1"}}
=== END FILE ===
=== SUMMARY ===
Suivi de budget avec un graphique.`;

const FIX = `=== FILE: src/App.tsx ===
import { useState } from 'react';
import { BarChart, Bar, XAxis } from 'recharts';
import { formatEuro } from './lib/format';
export default function App() {
  const [items] = useState([{ c: 'Courses', v: 40 }]);
  return <main><h1>Budget Facile</h1><p>{formatEuro(items[0].v)}</p><BarChart width={240} height={160} data={items}><XAxis dataKey="c" /><Bar dataKey="v" /></BarChart></main>;
}
=== END FILE ===`;

const jsdomRender: RenderCheck = async (files) => {
  const r = await renderPreviewInJsdom(files);
  return r.ok ? { ok: true } : { ok: false, error: (r as { error: string }).error };
};

test('bout en bout : prompt → plan → fichiers → rendu → erreur injectée → auto-correction → succès après rendu → sauvegarde/reprise par uid → ZIP', async () => {
  const { engine, calls } = scriptedEngine({ plan: [PLAN], code: [BROKEN_CODE], fix: [FIX] });
  const events: AppProgressEvent[] = [];
  const renders: boolean[] = [];
  const render: RenderCheck = async (files, signal) => { const r = await jsdomRender(files, signal); renders.push(r.ok); return r; };

  const result = await buildApp({ prompt: 'Une appli de budget avec un graphique des dépenses', engine, render, onProgress: (e) => events.push(e) });

  // Plan : liste de fichiers filtrée (fichier protégé retiré), bibliothèque inconnue refusée explicitement.
  assert.deepEqual(result.plan!.files.map((f) => f.path), ['src/App.tsx', 'src/lib/format.ts']);
  assert.deepEqual(result.plan!.libraries, ['recharts']);
  assert.deepEqual(result.plan!.refusedLibraries, ['axios']);
  // Erreur d'exécution réelle renvoyée au modèle, une seule correction, succès seulement après le rendu.
  assert.deepEqual(renders, [false, true]);
  assert.equal(result.corrections, 1);
  assert.match(result.fixedErrors.join(' '), /formatEuro/);
  const fixCall = calls.find((c) => c.purpose === 'fix')!;
  assert.match(fixCall.user, /formatEuro is not defined/);
  assert.match(fixCall.user, /CORRECTION 1\/3/);
  assert.deepEqual(events.map((e) => e.step), ['plan', 'code', 'validate', 'render', 'fix', 'validate', 'render', 'done']);
  assert.equal(events.filter((e) => e.step === 'done').length, 1);
  assert.ok(events.every((e) => !/%/.test(e.label)), 'aucun pourcentage affiché');
  // Skills injectées selon le besoin (graphiques + socle).
  assert.match(calls[0].system, /Graphiques et tableaux/);
  assert.match(calls[0].system, /Sécurité/);
  // Fichiers protégés : package.json déterministe (le modèle ne peut pas injecter « evil »).
  const pkg = JSON.parse(result.files.find((f) => f.path === 'package.json')!.content);
  assert.equal(pkg.dependencies.evil, undefined);
  assert.equal(pkg.dependencies.recharts, '^3.11.3');
  assert.equal(result.provider, 'simulé');
  assert.equal(result.model, 'sim-fix', 'modèle réellement utilisé pour la dernière écriture');

  // Sauvegarde et reprise par uid, séparées des sites.
  const keyA = webProjectStorageKey('uid-A', 'app');
  assert.equal(keyA, 'app:user:uid-A');
  assert.notEqual(keyA, webProjectStorageKey('uid-A'));
  const revisions = [{ id: 'r1', timestamp: 1, prompt: 'budget', model: result.model, files: result.files, summary: result.summary }];
  await saveWebProject(keyA, { files: result.files, name: result.plan!.name, revisions, assets: null });
  assert.equal(await loadWebProject(webProjectStorageKey('uid-B', 'app')), null, 'un autre compte ne voit rien');
  assert.equal(await loadWebProject(webProjectStorageKey('uid-A')), null, 'le studio site du même compte n’est pas touché');
  const restored = (await loadWebProject(keyA))!;
  assert.equal(restored.name, 'Budget Facile');
  assert.equal(restored.revisions.length, 1);
  assert.deepEqual(restored.files.map((f) => f.path), result.files.map((f) => f.path));
  assert.equal((await jsdomRender(restored.files)).ok, true, 'le projet repris se rend toujours');

  // Export ZIP : projet Vite exportable tel quel.
  const { blob, filename } = await createExportZipBlob({ files: restored.files, projectName: restored.name, format: 'react_vite' });
  assert.match(filename, /\.zip$/);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  for (const p of ['index.html', 'package.json', 'vite.config.ts', 'tsconfig.json', 'src/main.tsx', 'src/App.tsx', 'src/lib/format.ts', 'src/index.css']) assert.ok(zip.file(p), `${p} dans le ZIP`);
  assert.match(await zip.file('src/App.tsx')!.async('string'), /import \{ formatEuro \} from '\.\/lib\/format'/);
});

test('itération par chat : ajoute un bouton, vérifié par rendu réel', async () => {
  const { engine } = scriptedEngine({ plan: [PLAN], code: [BROKEN_CODE], fix: [FIX], edit: [`=== FILE: src/App.tsx ===
import { formatEuro } from './lib/format';
export default function App() { return <main><h1>Budget Facile</h1><p>{formatEuro(40)}</p><button type="button">Exporter CSV</button></main>; }
=== END FILE ===
=== SUMMARY ===
Bouton ajouté.`] });
  const first = await buildApp({ prompt: 'budget', engine, render: jsdomRender });
  let text = '';
  const r = await iterateApp({ instruction: 'ajoute un bouton Exporter CSV', files: first.files, name: 'Budget Facile', engine, render: async (files) => { const x = await renderPreviewInJsdom(files); text = x.text; return x.ok ? { ok: true } : { ok: false, error: (x as { error: string }).error }; } });
  assert.equal(r.corrections, 0);
  assert.match(text, /Exporter CSV/);
  assert.equal(r.summary, 'Bouton ajouté.');
  assert.ok(r.files.some((f) => f.path === 'src/lib/format.ts'), 'les fichiers non modifiés sont conservés');
});

test('corrections bornées à 3 : jamais de succès inventé, code conservé pour inspection', async () => {
  const { engine, calls } = scriptedEngine({ plan: [PLAN], code: [BROKEN_CODE], fix: [BROKEN_CODE, BROKEN_CODE, BROKEN_CODE, FIX] });
  const err = await buildApp({ prompt: 'budget', engine, render: jsdomRender }).then(() => null, (e) => e);
  assert.ok(err instanceof AppBuildError);
  assert.match(err.message, /après 3 corrections/);
  assert.equal(calls.filter((c) => c.purpose === 'fix').length, MAX_AUTO_FIXES);
  assert.ok(err.candidateFiles?.some((f: { path: string }) => f.path === 'src/App.tsx'));
});

test('erreur statique (secret, dépendance refusée) corrigée avant tout rendu', async () => {
  const leaky = `=== FILE: src/App.tsx ===
import axios from 'axios';
const KEY = 'sk-proj-abcdefghijklmnopqrstuvwxyz123456';
export default function App() { return <p>{KEY}{String(axios)}</p>; }
=== END FILE ===`;
  const clean = `=== FILE: src/App.tsx ===
export default function App() { return <p>Configure ton proxy</p>; }
=== END FILE ===`;
  const { engine, calls } = scriptedEngine({ plan: [PLAN], code: [leaky], fix: [clean] });
  const renders: number[] = [];
  const r = await buildApp({ prompt: 'appli météo avec une api', engine, render: async (f, s) => { renders.push(1); return jsdomRender(f, s); } });
  assert.equal(renders.length, 1, 'le code avec secret n’est jamais rendu');
  const fixUser = calls.find((c) => c.purpose === 'fix')!.user;
  assert.match(fixUser, /secret détecté/);
  assert.match(fixUser, /Dépendance refusée « axios »/);
  assert.match(calls[0].system, /Appels d'API via un proxy/);
  assert.equal(r.corrections, 1);
});

test('annulation : arrêt immédiat, aucune étape suivante', async () => {
  const ac = new AbortController();
  const { engine, calls } = scriptedEngine({ plan: [PLAN], code: [BROKEN_CODE] });
  const p = buildApp({ prompt: 'budget', engine, render: jsdomRender, signal: ac.signal, onProgress: (e) => { if (e.step === 'code') ac.abort(); } });
  await assert.rejects(p, (e: Error) => e.name === 'AbortError');
  assert.ok(calls.length <= 2);
});

test('outils de l’agent : chaque outil du registre est implémenté et utilisable', async () => {
  const box = createAppToolbox([{ path: 'src/App.tsx', content: 'export default function App(){return <p>x</p>;}' }], async () => ({ ok: false, error: 'TypeError: boom' }));
  for (const id of AGENT_TOOL_IDS) assert.equal(typeof box[id], 'function');
  assert.deepEqual(box.listFiles(), ['src/App.tsx']);
  assert.match(box.readFile('./src/App.tsx')!, /App/);
  box.writeFiles([{ path: 'package.json', content: '{}' }, { path: 'src/x.ts', content: 'export const x=1;' }]);
  assert.deepEqual(box.listFiles(), ['src/App.tsx', 'src/x.ts'], 'fichier protégé ignoré');
  assert.deepEqual(await box.runPreview(), { ok: false, error: 'TypeError: boom' });
  assert.deepEqual(box.readConsoleErrors(), ['TypeError: boom']);
  assert.ok(Array.isArray(validateAppFiles(box.current())));
});

test('moteur mono-agent : cascade gratuite d’abord, modèle réellement utilisé remonté', async () => {
  const tried: string[] = [];
  const engine = createMonoAgentEngine({ chat: async ({ model }) => { tried.push(model); if (tried.length === 1) throw new Error('429 quota'); return { text: 'ok', provider: 'groq', model: 'llama-réel' }; } });
  const r = await engine.complete({ purpose: 'plan', system: 's', user: 'u' });
  assert.equal(tried[0], 'auto', 'routeur gratuit en premier');
  assert.equal(tried.length, 2);
  assert.deepEqual(r, { text: 'ok', provider: 'groq', model: 'llama-réel' });
  assert.deepEqual(detectSkills('formulaire de contact').map((s) => s.id).sort(), ['export', 'forms', 'motion-design', 'security', 'ui-ux', 'webmaster-quality']);
  // Skills MotionSites / webmaster : toujours injectées, finition visuelle sur les demandes de site.
  assert.ok(detectSkills('nimporte quoi').some((s) => s.id === 'motion-design'));
  assert.ok(detectSkills('nimporte quoi').some((s) => s.id === 'webmaster-quality'));
  assert.ok(detectSkills('site vitrine pour mon restaurant').some((s) => s.id === 'visual-polish'));
});
