import type { WebProjectFile } from './webStudioTypes';

/** Fichiers d'exécution autour d'un composant React généré, sans remplacer les fichiers fournis par l'IA. */
export function scaffoldReactSite(files: Map<string, string>): WebProjectFile[] {
  const out = new Map(files);
  const appPath = out.has('src/App.tsx') ? 'src/App.tsx' : out.has('App.tsx') ? 'App.tsx' : '';
  if (!appPath || !/\bexport\s+default\b/.test(out.get(appPath) || '')) {
    throw new Error("Le modèle n'a pas fourni de composant App.tsx avec export default.");
  }
  // Le modèle peut nommer le fichier CSS global à la racine. Le point d'entrée Vite l'attend dans src/.
  if (!out.has('src/index.css') && out.has('index.css')) out.set('src/index.css', out.get('index.css')!);
  const defaults: Record<string, string> = {
    'index.html': '<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>React App</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>',
    'src/main.tsx': `import React from 'react';\nimport { createRoot } from 'react-dom/client';\nimport App from '${appPath === 'src/App.tsx' ? './App' : '../App'}';\nimport './index.css';\ncreateRoot(document.getElementById('root')!).render(<App />);\n`,
    'src/index.css': '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n',
    'package.json': JSON.stringify({ name: 'web-studio-react-site', private: true, version: '1.0.0', type: 'module', scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' }, dependencies: { react: '^19.0.1', 'react-dom': '^19.0.1', 'lucide-react': '^0.546.0' }, devDependencies: { vite: '^6.2.3', '@vitejs/plugin-react': '^4.3.4', typescript: '~5.8.2', tailwindcss: '^3.4.17', postcss: '^8.5.3', autoprefixer: '^10.4.21' } }, null, 2),
    'vite.config.mjs': "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nexport default defineConfig({ plugins: [react()] });\n",
    'tailwind.config.mjs': "export default { content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}', './App.tsx'], theme: { extend: {} }, plugins: [] };\n",
    'postcss.config.mjs': "export default { plugins: { tailwindcss: {}, autoprefixer: {} } };\n",
  };
  for (const [path, content] of Object.entries(defaults)) if (!out.has(path)) out.set(path, content);
  // Une réponse IA peut fournir le head demandé sans le conteneur et l'entrée Vite.
  let html = out.get('index.html')!;
  if (!/\bid=["']root["']/i.test(html)) {
    html = /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, '<div id="root"></div></body>') : html + '<div id="root"></div>';
  }
  if (!/<script\b[^>]*\bsrc=["'][^"']*main\.(?:tsx|jsx|ts|js)["']/i.test(html)) {
    html = /<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, '<script type="module" src="/src/main.tsx"></script></body>') : html + '<script type="module" src="/src/main.tsx"></script>';
  }
  out.set('index.html', html);
  return [...out].map(([path, content]) => ({ path, content, isModified: true }));
}

export const REACT_SITE_SYSTEM_PROMPT = `Tu es développeur React senior. Réalise fidèlement le cahier des charges de l'utilisateur, sans le réduire à un site vitrine générique.
Réponds avec les fichiers complets au format === FILE: chemin === puis === END FILE ===. Fournis impérativement src/App.tsx avec un export default, en React, Tailwind CSS et lucide-react. Utilise uniquement les dépendances explicitement demandées ou React, react-dom et lucide-react. N'utilise pas de fichiers qui ne sont pas fournis. Si demandé, fournis aussi index.html et src/index.css. Le système ajoute automatiquement un point d'entrée Vite et les fichiers de configuration manquants.
Respecte les URLs de médias et polices fournies, les textes, couleurs, dimensions, interactions, responsive et la langue demandée. Une ressource externe n'est pas une demande de clonage. N'invente pas de contenu ou de résultat réseau. Inclue une navigation accessible au clavier, les libellés des boutons et respecte prefers-reduced-motion. N'inclus pas de markdown autour des fichiers.`;
