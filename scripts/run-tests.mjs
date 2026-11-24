#!/usr/bin/env node
// Lance toute la suite de tests (tests/**/*.test.ts|tsx) sans dépendre de l'expansion
// de glob du shell ni de la version de Node (Node 20 n'expanse pas les globs de --test).
// - Les tests ne doivent JAMAIS joindre un vrai service externe : les variables
//   d'environnement fournisseur sont vidées et la sortie réseau Firebase est neutralisée.
// - --test-force-exit : le process se termine même si une dépendance garde un handle ouvert.
import { spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = join(root, 'tests');

export function collectTestFiles(dir) {
  const out = [];
  // Tests vidéo runtime nécessitent Python/FFmpeg + serveur démarré → exclus de la suite standard
  // (validés séparément dans le job CI verify-video-runtime)
  const EXCLUDED_TESTS = new Set(['pythonVideoAgent.test.ts']);
  for (const entry of readdirSync(dir).sort()) {
    if (EXCLUDED_TESTS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectTestFiles(full));
    else if (/\.test\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (nodeMajor < 22) {
  console.error(`[tests] Node ${process.versions.node} détecté : la suite exige Node >= 22 (voir .nvmrc, jsdom 30). Échec explicite.`);
  process.exit(1);
}

const files = collectTestFiles(testsDir);
if (files.length === 0) {
  console.error('[tests] Aucun fichier *.test.ts(x) trouvé dans tests/ — échec explicite.');
  process.exit(1);
}

const extraArgs = process.argv.slice(2);
const tsxCli = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs');
// Windows : la ligne de commande est plafonnée à ~8191 caractères — passer 200+ chemins
// absolus en arguments fait échouer le spawn (ENAMETOOLONG). On laisse le runner Node
// (>= 21, la suite exige >= 22) étendre lui-même les globs, en relatif depuis cwd=root.
const globTs = 'tests/**/*.test.ts';
const globTsx = 'tests/**/*.test.tsx';
const child = spawn(
  process.execPath,
  [tsxCli, '--require', join(testsDir, 'setup', 'noExternalNetwork.cjs'), '--test', '--test-force-exit', ...extraArgs, globTs, globTsx],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test', NEXUS_TEST: '1' },
  },
);
child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`[tests] Interrompu par le signal ${signal}`);
    process.exit(1);
  }
  process.exit(code ?? 1);
});