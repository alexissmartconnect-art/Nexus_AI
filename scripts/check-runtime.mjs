#!/usr/bin/env node
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { accessSync, constants, existsSync } from 'node:fs';
import path from 'node:path';

// Read-only checks: never generate/replace secrets or print their values.
const video = process.argv.includes('--video');
const prod = process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test';
let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log(`OK — ${name}`); }
  catch { failures++; console.error(`ERREUR — ${name}`); }
};
check('Node >= 22.14', () => {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 14)) throw new Error();
});
if (prod && (process.env.ACCOUNT_VAULT_SECRET?.trim().length || 0) < 24) {
  console.log('RECOMMANDATION — ACCOUNT_VAULT_SECRET absent ou < 24 caractères : le serveur auto-génère un secret long, persisté dans le dossier du coffre (.vault-secret), et l’utilise pour le coffre. Pour le contrôler explicitement, définissez-le (≥ 24 caractères, aléatoire, ex. `openssl rand -base64 48`) puis redémarrez le serveur.');
}
check('Dossier du coffre ou parent existant accessible en écriture', () => {
  let directory = path.resolve(process.env.ACCOUNT_VAULT_DIR || '.data/accounts');
  while (!existsSync(directory)) directory = path.dirname(directory);
  accessSync(directory, constants.W_OK | constants.X_OK);
});
if (video) {
  for (const command of ['ffmpeg', 'ffprobe']) check(`${command} disponible`, () => execFileSync(command, ['-version'], { timeout: 10000, stdio: 'ignore' }));
  check('Python 3 + numpy, Pillow, requests, psutil disponibles', () => execFileSync('python3', ['-c', 'import numpy, PIL, requests, psutil'], { timeout: 15000, stdio: 'ignore' }));
}
console.log('Rappel : sauvegarder le coffre et son secret ensemble ; vérifier le montage persistant et TRUST_PROXY sur l’hôte.');
console.log('Aucun appel fournisseur ni validation des identifiants externes effectué.');
process.exitCode = failures ? 1 : 0;
