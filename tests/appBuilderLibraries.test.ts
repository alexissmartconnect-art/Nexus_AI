import test from 'node:test';
import assert from 'node:assert/strict';
import { renderPreviewInJsdom, localFileForCdn } from './helpers/appPreviewHarness';
import { LIBRARIES, APP_SPECIFIERS, PREVIEW_SPECIFIERS } from '../src/lib/appBuilder/registry';
import { validateWebSources } from '../src/lib/webSourceValidation';
import { validateAppFiles, assembleProject } from '../src/lib/appBuilder/pipeline';
import type { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

const app = (files: Record<string, string>): WebProjectFile[] =>
  assembleProject('Test', Object.entries(files).map(([path, content]) => ({ path, content })));

test('registre : chaque script CDN correspond exactement au paquet installé (même version)', () => {
  for (const lib of LIBRARIES.filter((l) => l.preview === 'cdn')) {
    assert.ok(lib.scripts?.length, `${lib.id} doit déclarer ses scripts`);
    for (const url of lib.scripts!) assert.doesNotThrow(() => localFileForCdn(url), url);
  }
  assert.ok(!APP_SPECIFIERS.has('framer-motion') && !APP_SPECIFIERS.has('motion/react'), 'motion = rendu statique : refusé pour les applis');
  assert.ok(PREVIEW_SPECIFIERS.has('framer-motion'), 'les anciens sites gardent le rendu statique');
});

test('recharts : un vrai graphique SVG est rendu par la bibliothèque UMD', async () => {
  let svgCount = 0;
  const r = await renderPreviewInJsdom(app({
    'src/App.tsx': `import { BarChart, Bar, XAxis, YAxis } from 'recharts';
const data = [{ m: 'Jan', v: 3 }, { m: 'Fév', v: 7 }];
export default function App() {
  return <main><h1>Ventes</h1><BarChart width={300} height={200} data={data}><XAxis dataKey="m" /><YAxis /><Bar dataKey="v" fill="#8884d8" /></BarChart></main>;
}`,
  }), { inspect: (d) => { svgCount = d.querySelectorAll('svg.recharts-surface').length; } });
  assert.deepEqual({ ok: r.ok, err: 'error' in r ? r.error : '' }, { ok: true, err: '' });
  assert.ok(r.scripts.some((s) => s.includes('recharts@3.11.3')), 'script recharts chargé seulement si importé');
  assert.equal(svgCount, 1, 'surface SVG recharts présente');
});

test('zustand : store partagé réel (create + sélecteur + set) dans l’aperçu', async () => {
  let clicked = '';
  const r = await renderPreviewInJsdom(app({
    'src/store.ts': `import { create } from 'zustand';
type S = { n: number; inc: () => void };
export const useCounter = create<S>((set) => ({ n: 1, inc: () => set((s) => ({ n: s.n + 1 })) }));`,
    'src/App.tsx': `import { useCounter } from './store';
export default function App() {
  const n = useCounter((s) => s.n); const inc = useCounter((s) => s.inc);
  return <button id="b" onClick={inc}>Compteur {n}</button>;
}`,
  }), { inspect: async (d) => { (d.getElementById('b') as HTMLButtonElement).click(); await new Promise((r) => setTimeout(r, 40)); clicked = d.getElementById('b')!.textContent || ''; } });
  assert.equal(r.ok, true, 'error' in r ? r.error : '');
  assert.match(r.text, /Compteur 1/);
  assert.ok(!r.scripts.some((s) => s.includes('zustand')), 'zustand natif : aucun script externe');
  assert.equal(clicked, 'Compteur 2', 'set() met à jour tous les abonnés');
});

test('date-fns + locale fr : formatage réel en français', async () => {
  const r = await renderPreviewInJsdom(app({
    'src/App.tsx': `import { format, addDays } from 'date-fns';
import { fr } from 'date-fns/locale';
export default function App() { return <p>{format(addDays(new Date(2026, 0, 1), 1), 'd MMMM yyyy', { locale: fr })}</p>; }`,
  }));
  assert.equal(r.ok, true, 'error' in r ? r.error : '');
  assert.match(r.text, /2 janvier 2026/);
  assert.ok(r.scripts.some((s) => s.includes('date-fns@4.4.0/locale/fr/cdn.js')));
});

test('react-router-dom : version figée 6.30.6 (UMD + @remix-run/router 1.23.4)', () => {
  const lib = LIBRARIES.find((l) => l.id === 'react-router');
  assert.ok(lib);
  assert.equal(lib.version, '6.30.6');
  assert.equal(lib.npm?.['react-router-dom'], '^7.18.8'); // apercu UMD 6.30.6, export branche 7 (v7 n'a plus d'UMD)
  assert.deepEqual(lib.scripts, [
    'https://unpkg.com/@remix-run/router@1.23.4/dist/router.umd.min.js',
    'https://unpkg.com/react-router@6.30.6/dist/umd/react-router.production.min.js',
    'https://unpkg.com/react-router-dom@6.30.6/dist/umd/react-router-dom.production.min.js',
  ]);
  for (const url of lib.scripts!) assert.doesNotThrow(() => localFileForCdn(url), url);
});

test('react-router-dom : routes réelles (BrowserRouter fonctionne en mémoire dans un srcdoc)', async () => {
  const r = await renderPreviewInJsdom(app({
    'src/App.tsx': `import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
function Home() { return <h1>Accueil appli</h1>; }
export default function App() {
  return <BrowserRouter><nav><Link to="/a">A</Link></nav><Routes><Route path="/" element={<Home />} /></Routes></BrowserRouter>;
}`,
  }));
  assert.equal(r.ok, true, 'error' in r ? r.error : '');
  assert.match(r.text, /Accueil appli/);
  assert.ok(r.scripts.some((s) => s.includes('react-router-dom@6.30.6')), 'aperçu charge bien React Router 6.30.6');
});

test('lucide-react : icônes résolues sans erreur', async () => {
  const r = await renderPreviewInJsdom(app({ 'src/App.tsx': `import { Plus } from 'lucide-react';\nexport default function App() { return <button aria-label="Ajouter"><Plus className="h-4 w-4" /> Ajouter</button>; }` }));
  assert.equal(r.ok, true, 'error' in r ? r.error : '');
});

test('dépendance inconnue ou statique : refusée explicitement pour une appli', () => {
  const unknown = app({ 'src/App.tsx': `import axios from 'axios';\nexport default function App() { return <p>{String(axios)}</p>; }` });
  assert.match(validateWebSources(unknown).join(' '), /non prise en charge.*axios/);
  assert.match(validateAppFiles(unknown).join(' '), /Dépendance refusée « axios »/);
  const motion = app({ 'src/App.tsx': `import { motion } from 'framer-motion';\nexport default function App() { return <motion.div>x</motion.div>; }` });
  assert.match(validateAppFiles(motion).join(' '), /Dépendance refusée « framer-motion »/);
});

test('erreur d’exécution réelle : jamais de succès, message console remonté', async () => {
  const r = await renderPreviewInJsdom(app({ 'src/App.tsx': `export default function App() { return <p>{formatPrice(3)}</p>; }` }));
  assert.equal(r.ok, false);
  assert.match('error' in r ? r.error : '', /formatPrice/);
});
