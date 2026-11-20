const fs = require('fs');
const path = require('path');
const JSZip = require('jszip');
const { execSync } = require('child_process');

console.log('==============================================================================');
console.log('      PACKAGING TOUT-EN-UN : COCKPIT AI - HOSTINGER & WINDOWS COMPLET');
console.log('==============================================================================\n');

// 0. Nettoyage préventif des anciens fichiers ZIP temporaires
const cleanZips = [
  'hostinger-complet.zip',
  'hostinger-nodejs.zip',
  'cockpit-ai-complet.zip',
  path.join('public', 'hostinger-complet.zip'),
  path.join('public', 'hostinger-nodejs.zip'),
  path.join('public', 'cockpit-ai-complet.zip'),
  path.join('dist', 'hostinger-complet.zip'),
  path.join('dist', 'hostinger-nodejs.zip'),
  path.join('dist', 'cockpit-ai-complet.zip'),
];

for (const z of cleanZips) {
  if (fs.existsSync(z)) {
    try {
      fs.unlinkSync(z);
    } catch {}
  }
}

// 1. Compilation Frontend + Backend
console.log('[1/3] Compilation complète du projet (Vite + esbuild Node.js)...');
execSync('npm run build', { stdio: 'inherit' });

// 2. Vérification et synchronisation des fichiers d'entrée serveur
//    Le bundle est construit dans build/ (jamais servi) ; on ne copie QUE le
//    .cjs exécutable à la racine. Les source maps sont volontairement exclues :
//    `sourcesContent` contient le code source complet du serveur et serait
//    téléchargeable publiquement sur un Apache mutualisé.
if (fs.existsSync(path.join('build', 'server.cjs'))) {
  fs.copyFileSync(path.join('build', 'server.cjs'), 'server.cjs');
  console.log(' -> server.cjs (entrée Node) synchronisé depuis build/');
} else {
  console.error(' !! build/server.cjs absent : `npm run build` a échoué ?');
  process.exit(1);
}
for (const stale of [path.join('dist', 'server.cjs.map'), 'server.cjs.map']) {
  if (fs.existsSync(stale)) {
    fs.rmSync(stale, { force: true });
    console.log(` -> supprimé ${stale} (ne doit jamais être déployé)`);
  }
}

// 3. Construction de l'archive ZIP unique tout-en-un
console.log('\n[2/3] Création de l\'archive unique tout-en-un avec tous les fichiers à jour...');

async function createMasterZip() {
  const zip = new JSZip();

  const excludeDirs = new Set(['node_modules', '.git', 'dev-dist', 'build', 'release', 'tests']);
  const excludeExts = new Set(['.zip', '.map']);
  const excludeFiles = new Set(['cockpit_state.json']);

  function walk(currentDir, rootFolder = '') {
    const items = fs.readdirSync(currentDir);
    for (const item of items) {
      if (path.resolve(currentDir) === path.resolve('dist/.well-known') && item !== 'assetlinks.json') continue;
      if (item.startsWith('.') && item !== '.env.example' && item !== '.gitignore' && item !== '.htaccess' && !(path.resolve(currentDir) === path.resolve('dist') && item === '.well-known')) {
        continue;
      }
      if (excludeFiles.has(item) || item.endsWith('.enc.json')) continue;
      const fullPath = path.join(currentDir, item);
      const relPath = path.relative(process.cwd(), fullPath).replace(/\\/g, '/');
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        if (excludeDirs.has(item)) continue;
        walk(fullPath);
      } else {
        if (excludeExts.has(path.extname(item))) continue;
        if (relPath.startsWith('public/hostinger-') || relPath.startsWith('dist/hostinger-')) continue;
        const content = fs.readFileSync(fullPath);
        zip.file(relPath, content);
      }
    }
  }

  walk(process.cwd());

  // Ajouter également un dossier public_html dédié pour les utilisateurs hébergement web simple
  if (fs.existsSync('dist')) {
    const distItems = fs.readdirSync('dist');
    for (const item of distItems) {
      if (item.endsWith('.zip') || item.endsWith('.map')) continue;
      if (item === 'server.cjs') continue; // entrée serveur hors racine statique
      const fullPath = path.join('dist', item);
      const stat = fs.statSync(fullPath);
      if (stat.isFile()) {
        zip.file(`public_html/${item}`, fs.readFileSync(fullPath));
      } else if (stat.isDirectory()) {
        const subItems = fs.readdirSync(fullPath);
        for (const sub of subItems) {
          const subFull = path.join(fullPath, sub);
          if (sub.endsWith('.map') || sub.endsWith('.zip')) continue;
          if (fs.statSync(subFull).isFile()) {
            zip.file(`public_html/${item}/${sub}`, fs.readFileSync(subFull));
          }
        }
      }
    }
  }

  const data = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 },
  });

  // Sauvegarder UNIQUEMENT hors de public/ et dist/ (jamais dans un dossier servi publiquement !)
  fs.writeFileSync('hostinger-complet.zip', data);
  fs.writeFileSync('hostinger-nodejs.zip', data);
  for (const exposed of [
    path.join('public', 'hostinger-complet.zip'),
    path.join('public', 'hostinger-nodejs.zip'),
    path.join('dist', 'hostinger-complet.zip'),
    path.join('dist', 'hostinger-nodejs.zip'),
  ]) {
    if (fs.existsSync(exposed)) {
      try { fs.rmSync(exposed, { force: true }); } catch {}
    }
  }

  const sizeMb = (data.length / 1024 / 1024).toFixed(2);
  console.log(` -> Archive créée : hostinger-complet.zip (${sizeMb} Mo)`);
  console.log(` -> Archive miroir : hostinger-nodejs.zip (${sizeMb} Mo)`);
}

async function run() {
  await createMasterZip();

  console.log('\n[3/3] Finalisation terminée avec succès !');
  console.log('==============================================================================');
  console.log('           VOTRE ARCHIVE TOUT-EN-UN EST PRÊTE DANS UN SEUL ZIP !');
  console.log('==============================================================================');
  console.log('Fichier unique généré à la racine :');
  console.log('  👉 hostinger-complet.zip (et miroir hostinger-nodejs.zip)');
  console.log('');
  console.log('Ce fichier contient TOUT à jour :');
  console.log('  1. Dossier public_html/ : prêt à uploader directement en hébergement web simple');
  console.log('  2. Backend Node.js : server.cjs, package.json, ecosystem.config.cjs pour Hostinger Node.js/VPS');
  console.log('  3. Scripts Windows : lancer-windows.bat, demarrer-console.bat pour usage PC local');
  console.log('  4. Guides pas-à-pas : GUIDE_HOSTINGER.md et GUIDE_WINDOWS.md');
  console.log('==============================================================================\n');
}

run().catch(err => {
  console.error('Erreur lors du packaging :', err);
  process.exit(1);
});
