import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { loadWebProject, saveWebProject, webProjectStorageKey } from '../src/components/webStudio/webProjectStorage';
import { applyEditBlocks, validateSafeEdit, validateResponseCompleteness } from '../src/components/webStudio/webStudioAgentOrchestrator';
import { PREMIUM_WEBGL_TEMPLATE } from '../src/components/webStudio/premiumWebglTemplate';
import { buildPreviewHtml } from '../src/components/webStudio/webStudioPreviewBuilder';
import { createExportZipBlob } from '../src/components/webStudio/webStudioExportEngine';
import { JSDOM } from 'jsdom';

const files = [{ path: 'index.html', content: '<html><body>' + '<p>Important</p>'.repeat(150) + '</body></html>' }, { path: 'style.css', content: 'body{color:red}' }];

test('sauvegarde : fichiers, historique et binaires restaurés ; isolation des comptes et ordre des sauvegardes', async () => {
  const zip = new JSZip(); zip.file('img/logo.png', new Uint8Array([1, 2, 3]));
  const asset = { path:'img/logo.png', size:3, mime:'image/png', zipObject:zip.file('img/logo.png')! };
  const assets = { entries:new Map([[asset.path, asset]]), entryPath:'index.html', webRoot:'', totalBytes:3 };
  const revision = { id:'r1', timestamp:1, prompt:'Avant', model:'test', files, summary:'précédent' };
  const key = webProjectStorageKey('alice');
  const a = saveWebProject(key, { files, name:'Ancien', revisions:[revision], assets });
  const b = saveWebProject(key, { files, name:'Récent', revisions:[revision], assets });
  await Promise.all([a,b]);
  const restored = await loadWebProject(key);
  assert.equal(restored?.name, 'Récent'); assert.deepEqual(restored?.files, files); assert.equal(restored?.revisions[0].prompt, 'Avant');
  assert.deepEqual([...await restored!.assets!.entries.get('img/logo.png')!.zipObject.async('uint8array')], [1,2,3]);
  assert.equal(await loadWebProject(webProjectStorageKey('bob')), null);
  assert.equal(await loadWebProject(webProjectStorageKey()), null);
});

test('modification : refuse un fichier tronqué ou incomplet et conserve les fichiers originaux', () => {
  const short = '<html><body><h1>Perdu</h1></body></html>';
  assert.throws(() => validateSafeEdit(files, [{ path:'index.html', content:short }, files[1]], new Map([['index.html',short]])), /perdrait/);
  const unclosed = files[0].content.replace('</html>', '');
  assert.throws(() => validateSafeEdit(files, [{path:'index.html', content:unclosed}, files[1]], new Map([['index.html',unclosed]])), /incomplet/);
  assert.throws(() => validateSafeEdit(files, files, new Map([['index.html',files[0].content]])), /aucune modification/i);
  assert.ok(files[0].content.includes('Important'));
});

test('modification atomique : un bloc SEARCH introuvable ou ambigu refuse toute la réponse', () => {
  const response = '=== EDIT: style.css ===\n<<<<<<< SEARCH\ncolor:red\n=======\ncolor:blue\n>>>>>>> REPLACE\n=== END EDIT ===\n=== EDIT: index.html ===\n<<<<<<< SEARCH\nintrouvable\n=======\nX\n>>>>>>> REPLACE\n=== END EDIT ===';
  assert.throws(() => applyEditBlocks(files, response, true), /introuvable/);
  assert.throws(() => applyEditBlocks(files, '=== EDIT: index.html ===\n<<<<<<< SEARCH\nImportant\n=======\nX\n>>>>>>> REPLACE\n=== END EDIT ===', true), /ambiguë/);
  assert.throws(() => applyEditBlocks(files, '=== EDIT: index.html ===\n<<<<<<< SEARCH\n=======\nX\n>>>>>>> REPLACE\n=== END EDIT ===', true), /sans cible/);
});

test('modèle WebGL : fichiers réels dans aperçu et export, repli et mouvement réduit', async () => {
  const project = PREMIUM_WEBGL_TEMPLATE.defaultFiles;
  const preview = buildPreviewHtml(project);
  const dom = new JSDOM(preview);
  assert.ok(dom.window.document.querySelector('canvas#webgl'));
  assert.ok(dom.window.document.querySelector('#toggle-motion'));
  assert.match(preview, /getContext\('webgl'/); assert.match(preview, /prefers-reduced-motion/);
  assert.match(preview, /visual-fallback/);
  const { blob } = await createExportZipBlob({ files:project, projectName:'Forma', format:'hostinger_cpanel' });
  const archive = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.match(await archive.file('script.js')!.async('string'), /drawArrays/);
  assert.ok(archive.file('index.html') && archive.file('style.css'));
});

test('deux onglets : une ancienne version ne peut pas écraser une sauvegarde plus récente', async () => {
  const key = webProjectStorageKey('conflit');
  const snapshot = { files, name:'Initial', revisions:[], assets:null };
  const first = { current: null as string | null };
  await saveWebProject(key, snapshot, first);
  const second = { current: (await loadWebProject(key))!.writeId as string | null };
  await saveWebProject(key, { ...snapshot, name:'Onglet 1' }, first);
  await assert.rejects(saveWebProject(key, { ...snapshot, name:'Onglet 2' }, second), /autre fenêtre/);
  assert.equal((await loadWebProject(key))?.name, 'Onglet 1');
});

test('erreur de sérialisation : la sauvegarde précédente reste intacte', async () => {
  const key = webProjectStorageKey('failure');
  const snapshot = { files, name:'Valide', revisions:[], assets:null };
  await saveWebProject(key, snapshot);
  const entry = { path:'bad.png', size:1, mime:'image/png', zipObject:{ async: async () => { throw new Error('Erreur lecture'); } } } as any;
  const assets = { entries:new Map([['bad.png', entry]]), entryPath:'index.html', webRoot:'', totalBytes:1 };
  await assert.rejects(saveWebProject(key, { ...snapshot, name:'Échec', assets }), /Erreur lecture/);
  assert.equal((await loadWebProject(key))?.name, 'Valide');
});


test('une réponse IA tronquée ne peut appliquer une partie du projet', () => {
  assert.throws(() => validateResponseCompleteness('=== FILE: style.css ===\nbody{}'), /incomplète/);
  assert.throws(() => validateResponseCompleteness('=== EDIT: style.css ===\n<<<<<<< SEARCH\nbody{}\n=======\nbody{color:red}\n>>>>>>> REPLACE'), /incomplète/);
  assert.doesNotThrow(() => validateResponseCompleteness('=== FILE: style.css ===\nbody{}\n=== END FILE ==='));
});

test('échec de transaction IndexedDB : l’ancienne sauvegarde reste disponible', async () => {
  const key = webProjectStorageKey('transaction-failure');
  const snapshot = { files, name:'Précédent', revisions:[], assets:null };
  await saveWebProject(key, snapshot);
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function () { this.transaction.abort(); return {} as IDBRequest<IDBValidKey>; };
  try { await assert.rejects(saveWebProject(key, { ...snapshot, name:'Échec' }), /Sauvegarde locale impossible/); }
  finally { IDBObjectStore.prototype.put = put; }
  assert.equal((await loadWebProject(key))?.name, 'Précédent');
});

test('chaque instantané sérialise ses propres binaires même si le chemin est réutilisé', async () => {
  const { setSiteAssets, getAssetBlob, clearSiteAssets } = await import('../src/components/webStudio/siteAssetStore');
  const make = (byte: number) => {
    const zip = new JSZip(); zip.file('same.png', new Uint8Array([byte]));
    const entry = { path:'same.png', size:1, mime:'image/png', zipObject:zip.file('same.png')! };
    return { entries:new Map([['same.png',entry]]), entryPath:'index.html', webRoot:'', totalBytes:1 };
  };
  const old = make(1), newer = make(2);
  setSiteAssets(newer); await getAssetBlob(newer.entries.get('same.png')!);
  const key = webProjectStorageKey('binary-snapshot');
  await saveWebProject(key, { files, name:'Ancien', revisions:[], assets:old });
  assert.deepEqual([...await (await loadWebProject(key))!.assets!.entries.get('same.png')!.zipObject.async('uint8array')], [1]);
  clearSiteAssets();
});
