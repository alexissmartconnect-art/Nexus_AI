/**
 * Retire les artefacts serveur du dossier web servi (`dist/`).
 *
 * Le bundle Node est désormais écrit dans `build/`, hors de la racine statique.
 * Ce script nettoie les résidus d'anciens builds (`dist/server.cjs`,
 * `dist/server.cjs.map`) pour qu'un déploiement existant ne continue pas à
 * exposer le code source du serveur via une source map.
 *
 * Cross-platform (Windows/Hôteinger) : aucun `rm` shell n'est utilisé.
 */
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const targets = [
  path.join('dist', 'server.cjs.map'),
  path.join('dist', 'server.cjs.link'),
];

let removed = 0;
for (const rel of targets) {
  const abs = path.join(root, rel);
  if (fs.existsSync(abs)) {
    fs.rmSync(abs, { force: true });
    removed += 1;
    console.log(`[prune] supprimé ${rel} (jamais servi au navigateur)`);
  }
}

// Garde-fou : le bundle doit bien se trouver dans build/, sinon le script de
// build est cassé et la racine statique serait de nouveau exposée.
const expected = path.join(root, 'build', 'server.cjs');
if (!fs.existsSync(expected)) {
  console.error(`[prune] ERREUR : ${path.relative(root, expected)} est absent — vérifier le script "build:server".`);
  process.exit(1);
}

// Hostinger (hPanel, Node.js géré) lance `dist/server.cjs` comme fichier d'entrée.
// On y écrit un simple relais vers build/server.cjs (aucun code serveur exposé ;
// le bouclier statique bloque de toute façon /server.cjs). Sans lui : 503.
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'dist', 'server.cjs'),
  "// Relais d'entrée pour Hostinger : le vrai serveur est dans build/server.cjs\nrequire('../build/server.cjs');\n",
);
console.log('[prune] dist/server.cjs = relais vers build/server.cjs (entrée Hostinger)');
console.log(`[prune] dist/ ne contient aucun artefact serveur (${removed} nettoyé(s))`);
