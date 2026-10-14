import { describe, test } from 'node:test';
import assert from 'node:assert';
import ts from 'typescript';
import { buildReactLivePreviewHtml } from '../src/components/webStudio/webStudioPreviewBuilder';
import { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

/**
 * Valide la chaîne COMPLÈTE de l'aperçu React honnête :
 * fichiers réels -> réécriture imports/exports -> bundle -> transpilation TSX -> JS exécutable.
 * C'est cette chaîne qui remplace l'ancienne "démo" codée en dur (charte Zero-Mock).
 */
describe('Web Studio — Exécution réelle du bundle React (aperçu)', () => {
  const files: WebProjectFile[] = [
    {
      path: 'src/main.tsx',
      content: `import React from 'react';\nimport ReactDOM from 'react-dom/client';\nimport App from './App';\nimport './index.css';\nReactDOM.createRoot(document.getElementById('root')!).render(<App />);`,
    },
    {
      path: 'src/App.tsx',
      content: `import React, { useState, useEffect } from 'react';\nimport { Menu, X } from 'lucide-react';\nimport { motion, AnimatePresence } from 'motion/react';\nimport confetti from 'canvas-confetti';\nimport Navbar, { helper } from './components/Navbar';\n\nexport default function App() {\n  const [n, setN] = useState(0);\n  useEffect(() => { confetti && confetti(); }, []);\n  return (\n    <motion.div className="p-4" onClick={() => setN(n + 1)}>\n      <Navbar />\n      <Menu /> <X />\n      <AnimatePresence>{n > 0 && <span>{helper(n)}</span>}</AnimatePresence>\n    </motion.div>\n  );\n}`,
    },
    {
      path: 'src/components/Navbar.tsx',
      content: `import React from 'react';\nexport function helper(n: number): string { return 'V' + n; }\nexport default function Navbar() { return <nav className="flex">NAV_UNIQUE_MARKER</nav>; }`,
    },
    { path: 'src/index.css', content: `@tailwind base;\nbody { color: red; }` },
    { path: 'package.json', content: '{}' },
  ];

  const extractBundle = (html: string): string => {
    const m = html.match(/window\.__PREVIEW_B64 = "([^"]+)"/);
    assert.ok(m, 'le bundle doit être embarqué en base64');
    return Buffer.from(m![1], 'base64').toString('utf8');
  };

  test('1. Le bundle transpilé (TSX -> JS) est syntaxiquement exécutable', () => {
    const bundle = extractBundle(buildReactLivePreviewHtml(files, 'Smoke'));
    const out = ts.transpileModule(bundle, {
      compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
      reportDiagnostics: true,
    });
    const diags = out.diagnostics || [];
    assert.strictEqual(
      diags.length,
      0,
      `Diagnostics TS: ${diags.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join(' | ')}`
    );
    assert.doesNotThrow(
      () => new Function('window', 'React', 'ReactDOM', out.outputText),
      'le bundle transpilé doit compiler (new Function)'
    );
  });

  test('2. Réécritures critiques présentes (shims lucide/motion, registre de modules, exports)', () => {
    const bundle = extractBundle(buildReactLivePreviewHtml(files, 'Smoke'));
    assert.ok(bundle.includes('__icon("Menu")') || bundle.includes("__icon('Menu')"), 'shim lucide-react');
    assert.ok(bundle.includes('__motionShim'), 'shim motion');
    assert.ok(bundle.includes('NAV_UNIQUE_MARKER'), 'composant Navbar réel embarqué');
    assert.ok(bundle.includes('__mods["src/components/Navbar.tsx"]'), 'module Navbar enregistré');
    assert.ok(bundle.includes('__exports.default'), 'export default réécrit');
    assert.ok(/__exports\.helper = helper/.test(bundle), 'export nommé helper réécrit');
  });

  test('3. Imports CSS typés/side-effect supprimés sans casser le bundle', () => {
    const bundle = extractBundle(buildReactLivePreviewHtml(files, 'Smoke'));
    assert.ok(!bundle.includes("import './index.css'"), 'import CSS retiré (injecté en <style>)');
    const html = buildReactLivePreviewHtml(files, 'Smoke');
    assert.ok(html.includes('@tailwind base'), 'le CSS réel est bien injecté dans la page');
  });

  test('4. Gestion honnête d\'un projet sans point d\'entrée exploitable', () => {
    const html = buildReactLivePreviewHtml(
      [{ path: 'src/utils.ts', content: 'export const x = 1;' }],
      'Test'
    );
    assert.ok(
      html.includes('Aucun point') || html.includes('index.html'),
      'message honnête quand aucun App/main n\'existe'
    );
  });
});
