import { describe, test } from 'node:test';
import assert from 'node:assert';
import {
  parseFilesFromAiResponse,
  mergeParsedFilesIntoProject,
  extractAiSummary,
  normalizeProjectPath,
} from '../src/components/webStudio/webStudioParser';
import {
  buildPreviewHtml,
  buildReactLivePreviewHtml,
  stripLocalAssetRefs,
} from '../src/components/webStudio/webStudioPreviewBuilder';
import { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

const mkFile = (path: string, content: string): WebProjectFile => ({ path, content });

describe('Web Studio — Parseur IA partagé (fiabilité de génération)', () => {
  test('1. Récupère les fichiers même quand END FILE est sans nom (cas modèle fréquent)', () => {
    const response = `=== FILE: index.html ===
<!DOCTYPE html><html><body>Hello</body></html>
=== END FILE ===
=== FILE: style.css ===
body { color: red; }
=== END FILE ===
=== SUMMARY ===
Site créé
=== END SUMMARY ===`;
    const { files, paths } = parseFilesFromAiResponse(response);
    assert.strictEqual(files.size, 2);
    assert.deepStrictEqual(paths, ['index.html', 'style.css']);
    assert.ok(files.get('index.html')!.includes('Hello'));
    assert.ok(files.get('style.css')!.includes('color: red'));
  });

  test('2. Récupère les fichiers avec END FILE nommé + chemins normalisés', () => {
    const response = `=== FILE: ./src/App.tsx ===
export default function App() { return null; }
=== END FILE: ./src/App.tsx ===`;
    const { files, paths } = parseFilesFromAiResponse(response);
    assert.strictEqual(paths[0], 'src/App.tsx');
    assert.ok(files.get('src/App.tsx')!.includes('function App'));
  });

  test('3. Repli markdown avec noms de fichiers', () => {
    const response = `Voici le résultat :

\`\`\`html filename=index.html
<!DOCTYPE html><html><body>MD</body></html>
\`\`\`

\`\`\`css
body { margin: 0; }
\`\`\``;
    const { files } = parseFilesFromAiResponse(response);
    assert.ok(files.has('index.html'));
    assert.ok(files.get('index.html')!.includes('MD'));
  });

  test('4. Repli HTML brut -> index.html', () => {
    const { files } = parseFilesFromAiResponse('Voici :\n<!DOCTYPE html><html><body>RAW</body></html>');
    assert.ok(files.get('index.html')!.includes('RAW'));
  });

  test('5. mergeParsedFilesIntoProject lève une erreur RÉELLE si réponse inexploitable (Zero-Mock)', () => {
    assert.throws(
      () => mergeParsedFilesIntoProject('Désolé, je ne peux pas faire ça.', [mkFile('index.html', '<html></html>')]),
      /aucun fichier exploitable/i
    );
  });

  test('6. mergeParsedFilesIntoProject fusionne sans écraser les fichiers non listés', () => {
    const current = [mkFile('index.html', 'old'), mkFile('keep.css', 'keep-me')];
    const { finalFiles, modifiedPaths } = mergeParsedFilesIntoProject(
      '=== FILE: index.html ===\nnew-content\n=== END FILE ===',
      current
    );
    assert.strictEqual(finalFiles.find((f) => f.path === 'index.html')!.content, 'new-content');
    assert.strictEqual(finalFiles.find((f) => f.path === 'keep.css')!.content, 'keep-me');
    assert.deepStrictEqual(modifiedPaths, ['index.html']);
  });

  test('7. extractAiSummary lit le bloc SUMMARY', () => {
    assert.strictEqual(
      extractAiSummary('=== SUMMARY ===\nPoint 1\n=== END SUMMARY ===', 'fallback'),
      'Point 1'
    );
    assert.strictEqual(extractAiSummary('sans summary', 'fallback'), 'fallback');
  });

  test('8. normalizeProjectPath nettoie préfixes et guillemets', () => {
    assert.strictEqual(normalizeProjectPath('  "./src/App.tsx"  '), 'src/App.tsx');
    assert.strictEqual(normalizeProjectPath('/index.html'), 'index.html');
  });
});

describe('Web Studio — Aperçu honnête (rendu des VRAIS fichiers, zéro démo)', () => {
  test('1. buildPreviewHtml injecte les CSS/JS et neutralise les références locales', () => {
    const html = buildPreviewHtml([
      mkFile('index.html', '<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><script src="script.js"></script>OK</body></html>'),
      mkFile('style.css', 'body { color: blue; }'),
      mkFile('script.js', 'window.__ran = true;'),
    ]);
    assert.ok(!html.includes('<link rel="stylesheet" href="style.css"'), 'référence CSS locale doit être retirée');
    assert.ok(!html.includes('<script src="script.js">'), 'référence JS locale doit être retirée');
    assert.ok(html.includes('data-injected-css'), 'CSS projet injecté');
    assert.ok(html.includes('body { color: blue; }'), 'contenu CSS réel présent');
    assert.ok(html.includes('window.__ran = true;'), 'contenu JS réel présent');
    assert.ok(html.includes('OK'));
  });

  test('2. buildPreviewHtml garde les ressources externes (CDN)', () => {
    const html = buildPreviewHtml([
      mkFile('index.html', '<!DOCTYPE html><html><head><script src="https://cdn.tailwindcss.com"></script></head><body>x</body></html>'),
    ]);
    assert.ok(html.includes('https://cdn.tailwindcss.com'));
  });

  test('3. buildReactLivePreviewHtml exécute les VRAIS fichiers (bundle = contenu généré)', () => {
    const files = [
      mkFile('index.html', '<!DOCTYPE html><html><body><div id="root"></div></body></html>'),
      mkFile('src/main.tsx', "import React from 'react';\nimport App from './App';\nconsole.log('MAIN_ENTRY_MARKER');"),
      mkFile('src/App.tsx', "import React from 'react';\nexport default function App() { return <h1>UNIQUE_REAL_CONTENT_42</h1>; }"),
    ];
    const html = buildReactLivePreviewHtml(files, 'Mon Projet');
    const b64Match = html.match(/window\.__PREVIEW_B64 = "([^"]+)"/);
    assert.ok(b64Match, 'le bundle doit être embarqué en base64');
    const bundle = Buffer.from(b64Match![1], 'base64').toString('utf8');
    assert.ok(bundle.includes('UNIQUE_REAL_CONTENT_42'), 'le contenu réel du composant App doit être dans le bundle');
    assert.ok(bundle.includes('MAIN_ENTRY_MARKER'), 'le vrai point d\'entrée main.tsx doit être dans le bundle');
  });

  test('4. buildReactLivePreviewHtml ne contient PLUS l\'ancienne démo factice (Zero-Mock)', () => {
    const files = [
      mkFile('src/App.tsx', "export default function App() { return <p>honest</p>; }"),
      mkFile('src/main.tsx', "console.log('entry');"),
    ];
    const html = buildReactLivePreviewHtml(files, 'Test');
    assert.ok(!html.includes('StandaloneLiveApp'), 'aucun composant démo substitué');
    assert.ok(!html.includes('Demain à 10:00'), 'aucun faux créneau Calendly simulé');
    assert.ok(!html.includes('Créneau'), 'aucun contenu de démo résiduel');
  });

  test('5. React : shims lucide-react / motion / react-dom présents pour exécuter les composants réels', () => {
    const files = [
      mkFile('src/App.tsx', "import { Menu } from 'lucide-react';\nimport { motion } from 'motion/react';\nexport default function App() { return <motion.div><Menu/></motion.div>; }"),
    ];
    const html = buildReactLivePreviewHtml(files, 'Test');
    const bundle = Buffer.from(html.match(/window\.__PREVIEW_B64 = "([^"]+)"/)![1], 'base64').toString('utf8');
    assert.ok(bundle.includes('__icon(') || bundle.includes('__icon("Menu")') || bundle.includes("__icon('Menu')"), 'shim lucide-react requis');
    assert.ok(bundle.includes('__motionShim'), 'shim motion requis');
    assert.ok(bundle.includes('function App'), 'le composant App réel est compilable dans le bundle');
  });

  test('6. stripLocalAssetRefs ne touche jamais aux URLs externes/data', () => {
    const out = stripLocalAssetRefs(
      '<link href="https://fonts.googleapis.com/css?family=Inter"><img src="data:image/png;base64,xx"><script src="app.js"></script>',
      new Set(['app.js'])
    );
    assert.ok(out.includes('https://fonts.googleapis.com'));
    assert.ok(out.includes('data:image/png'));
    assert.ok(!out.includes('app.js'));
  });

  test('7. Projet HTML simple -> buildReactLivePreviewHtml délègue au moteur HTML (pas de faux React)', () => {
    const html = buildReactLivePreviewHtml(
      [mkFile('index.html', '<!DOCTYPE html><html><body>HTML_SIMPLE_MARKER</body></html>')],
      'Test'
    );
    assert.ok(html.includes('HTML_SIMPLE_MARKER'));
  });
});
