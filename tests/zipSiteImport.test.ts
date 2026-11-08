/**
 * Import d'un site depuis un ZIP : analyse, détection du point d'entrée, réécriture des chemins,
 * budget de l'aperçu et garde-fous du bac à sable. Aucun réseau, aucun vrai ZIP volumineux.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';
import {
  countDuplicates,
  detectEntry,
  detectWrapperPrefix,
  isBackupPath,
  isJunkPath,
  isSensitivePath,
  normalizeEntryPath,
} from '../src/components/webStudio/zipPaths.ts';
import {
  SiteIndex,
  collectReferencedFileNames,
  isAssetReferenced,
  rewriteCssForVfs,
  rewriteHtmlForVfs,
} from '../src/components/webStudio/siteAssetResolver.ts';
import { PREVIEW_ASSET_LIMITS, selectPreviewAssets } from '../src/components/webStudio/siteAssetStore.ts';
import { buildVfsBootstrapSrcdoc } from '../src/components/webStudio/siteVfsRuntime.ts';
import { PREVIEW_SANDBOX_STUDIO } from '../src/lib/previewSandbox.ts';
import { ZipImportError, analyzeAndExtractZip } from '../src/components/webStudio/zipProjectAnalyzer.ts';

async function buildZip(entries: Record<string, string | Uint8Array>): Promise<ArrayBuffer> {
  const zip = new JSZip();
  for (const [p, c] of Object.entries(entries)) zip.file(p, c);
  const u8 = await zip.generateAsync({ type: 'uint8array' });
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);

describe('zipPaths — normalisation et filtrage', () => {
  it('normalise les chemins et refuse les chemins dangereux', () => {
    assert.equal(normalizeEntryPath('./a\\b/c.html'), 'a/b/c.html');
    assert.equal(normalizeEntryPath('../etc/passwd'), null);
    assert.equal(normalizeEntryPath('a/../../b'), null);
    assert.equal(normalizeEntryPath('C:/windows/x'), null);
  });

  it('reconnaît déchets, secrets et sauvegardes', () => {
    assert.ok(isJunkPath('__MACOSX/site/._index.html'));
    assert.ok(isJunkPath('site/.DS_Store'));
    assert.ok(isJunkPath('node_modules/x/index.js'));
    assert.ok(!isJunkPath('site/index.html'));
    assert.ok(isSensitivePath('api/config.local.php'));
    assert.ok(isSensitivePath('kwark/api/config.local.php'));
    assert.ok(isSensitivePath('.env.production'));
    assert.ok(isSensitivePath('keys/server.pem'));
    assert.ok(!isSensitivePath('config.php.html'));
    assert.ok(isBackupPath('index.pre-sharp-fix-20260723.html'));
    assert.ok(isBackupPath('css/site.css.bak'));
    assert.ok(isBackupPath('page.html~'));
    assert.ok(!isBackupPath('index.html'));
    assert.ok(!isBackupPath('preview.html'));
  });

  it('retire le dossier enveloppe puis le webroot (public_html)', () => {
    assert.equal(detectWrapperPrefix(['mon-site/index.html', 'mon-site/css/a.css']), 'mon-site/');
    assert.equal(detectWrapperPrefix(['mon-site/public_html/index.html', 'mon-site/public_html/a.css']), 'mon-site/public_html/');
    assert.equal(detectWrapperPrefix(['index.html', 'css/a.css']), '');
    assert.equal(detectWrapperPrefix(['a/index.html', 'b/index.html']), '');
  });

  it('compte les doublons de contenu (taille + CRC32)', () => {
    const r = countDuplicates([
      { size: 100, crc: 5 },
      { size: 100, crc: 5 },
      { size: 100, crc: 6 },
      { size: 0, crc: 0 },
      { size: 0, crc: 0 },
    ]);
    assert.deepEqual(r, { duplicateFiles: 1, duplicateBytes: 100 });
  });
});

describe('détection du point d\'entrée', () => {
  it('préfère index.html à la racine plutôt qu\'une sauvegarde ou un sous-dossier', () => {
    const r = detectEntry([
      'index.before-pocket-rollback-20260723.html',
      'index.pre-sharp-fix-20260723.html',
      'kwark/index.html',
      'kwark/kwark/index.html',
      'index.html',
      'cgu.html',
    ]);
    assert.equal(r.entryPath, 'index.html');
    assert.equal(r.webRoot, '');
    assert.deepEqual(r.otherIndexes.sort(), ['kwark/index.html', 'kwark/kwark/index.html']);
  });

  it('retombe sur la page la moins profonde sans index', () => {
    assert.equal(detectEntry(['pages/a.html', 'accueil.html']).entryPath, 'accueil.html');
    assert.equal(detectEntry(['css/a.css']).entryPath, null);
  });

  it('prend le webroot du point d\'entrée', () => {
    const r = detectEntry(['site/index.html', 'site/a.css']);
    assert.equal(r.webRoot, 'site/');
  });
});

describe('résolution et réécriture des chemins', () => {
  const index = new SiteIndex(
    ['index.html', 'cgu.html', 'blog/index.html', 'css/site.css', 'img/Logo.PNG', '_next/static/a.js', 'kwark/index.html', 'kwark/img/a.jpg'],
    '',
  );

  it('résout relatif, absolu, URL propres et casse', () => {
    assert.equal(index.resolve('css/site.css', ''), 'css/site.css');
    assert.equal(index.resolve('../css/site.css', 'kwark/'), 'css/site.css');
    assert.equal(index.resolve('/cgu', 'kwark/'), 'cgu.html');
    assert.equal(index.resolve('/blog/', ''), 'blog/index.html');
    assert.equal(index.resolve('img/logo.png', ''), 'img/Logo.PNG');
    assert.equal(index.resolve('img/a.jpg?v=3#x', 'kwark/'), 'kwark/img/a.jpg');
    assert.equal(index.resolve('/_next/static/a.js', 'kwark/'), '_next/static/a.js');
    assert.equal(index.resolve('https://cdn.example.com/x.js', ''), null);
    assert.equal(index.resolve('mailto:a@b.fr', ''), null);
    assert.equal(index.resolve('../../etc/passwd', ''), null);
    assert.equal(index.resolve('absent.png', ''), null);
  });

  it('respecte le webroot pour les URL absolues', () => {
    const rooted = new SiteIndex(['public_html/index.html', 'public_html/a.css'], 'public_html/');
    assert.equal(rooted.resolve('/a.css', 'public_html/'), 'public_html/a.css');
  });

  it('réécrit le HTML : ressources, srcset, style inline, base et preload', () => {
    const missing: string[] = [];
    const html = [
      '<html><head><base href="/x/"><link rel="preload" href="/_next/static/a.js" as="script">',
      '<link rel="stylesheet" href="css/site.css"></head><body style="background:url(img/Logo.PNG)">',
      '<img src="img/logo.png" srcset="img/logo.png 1x, img/absent.png 2x"><a href="/cgu">CGU</a>',
      '<script src="https://cdn.example.com/lib.js"></script><script src="/_next/static/a.js"></script>',
      '</body></html>',
    ].join('');
    const out = rewriteHtmlForVfs(html, 'index.html', index, (u) => missing.push(u));
    assert.ok(!/<base/i.test(out));
    assert.ok(!/rel="preload"/i.test(out));
    assert.match(out, /href="nxvfs:\/css\/site\.css"/);
    assert.match(out, /src="nxvfs:\/img\/Logo\.PNG"/);
    assert.match(out, /src="nxvfs:\/_next\/static\/a\.js"/);
    assert.match(out, /background:url\(nxvfs:\/img\/Logo\.PNG\)/);
    assert.match(out, /src="https:\/\/cdn\.example\.com\/lib\.js"/);
    assert.match(out, /<a href="\/cgu">/, 'les liens de navigation restent pour le runtime');
    assert.ok(missing.some((m) => m.includes('absent.png')));
  });

  it('réécrit les url() et @import des feuilles de style, relativement à leur dossier', () => {
    const css = '@import "base.css"; .a{background:url("../img/Logo.PNG")} .b{src:url(data:image/png;base64,AAAA)} .c{background:url(https://x.fr/a.png)}';
    const idx = new SiteIndex(['css/base.css', 'css/site.css', 'img/Logo.PNG'], '');
    const out = rewriteCssForVfs(css, 'css/', idx);
    assert.match(out, /@import "nxvfs:\/css\/base\.css"/);
    assert.match(out, /url\(("?)nxvfs:\/img\/Logo\.PNG\1\)/);
    assert.ok(out.includes('url(data:image/png;base64,AAAA)'));
    assert.ok(out.includes('url(https://x.fr/a.png)'));
  });

  it('détecte les médias lourds cités par leur nom de fichier', () => {
    const refs = new Set<string>();
    collectReferencedFileNames('<video src="/kwark/clips/intro.mp4"></video> <script>play("loop-1.mp3")</script>', refs);
    assert.ok(isAssetReferenced('kwark/clips/intro.mp4', refs));
    assert.ok(isAssetReferenced('audio/loop-1.mp3', refs));
    assert.ok(!isAssetReferenced('kwark/clips/autre.mp4', refs));
  });
});

describe('budget des ressources de l\'aperçu', () => {
  it('garde les petits fichiers, les gros seulement s\'ils sont cités, dans le budget', () => {
    const MB = 1024 * 1024;
    const entries = [
      { path: 'small.png', size: 100 * 1024 },
      { path: 'cited.mp4', size: 200 * MB },
      { path: 'uncited.mp4', size: 10 * MB },
      { path: 'cited2.mp4', size: 150 * MB },
    ];
    const r = selectPreviewAssets(entries, (p) => p.startsWith('cited'), PREVIEW_ASSET_LIMITS);
    assert.ok(r.selected.includes('small.png'));
    assert.ok(!r.selected.includes('uncited.mp4'));
    assert.ok(r.selected.includes('cited2.mp4'));
    assert.deepEqual(r.skippedForBudget, ['cited.mp4']);
  });
});

describe('analyzeAndExtractZip — site statique', () => {
  it('extrait le code, garde les binaires hors des fichiers texte et choisit le bon index', async () => {
    const buf = await buildZip({
      '__MACOSX/mon-site/._index.html': 'junk',
      'mon-site/index.html': '<html><head><link rel="stylesheet" href="css/a.css"></head><body><img src="img/a.png"></body></html>',
      'mon-site/index.pre-fix-20260101.html': '<html>backup</html>',
      'mon-site/css/a.css': 'body{background:url(../img/a.png)}',
      'mon-site/img/a.png': PNG,
      'mon-site/img/copie.png': PNG,
      'mon-site/api/config.local.php': '<?php // SECRET_NE_DOIT_PAS_APPARAITRE',
      'mon-site/.env': 'TOKEN=secret',
      'mon-site/kwark/index.html': '<html>sous-site</html>',
    });
    const r = await analyzeAndExtractZip(buf, 'mon-site.zip');
    const paths = r.files.map((f) => f.path).sort();
    assert.deepEqual(paths, ['css/a.css', 'index.html', 'kwark/index.html']);
    assert.equal(r.projectType, 'static_website');
    assert.equal(r.site.entryPath, 'index.html');
    assert.equal(r.site.assetCount, 2);
    assert.equal(r.site.duplicateFiles, 1);
    assert.equal(r.site.ignoredBackups, 1);
    assert.deepEqual([...r.site.sensitiveSkipped].sort(), ['mon-site/.env', 'mon-site/api/config.local.php']);
    assert.ok(r.site.warnings.some((w) => /sensible/i.test(w)));
    assert.ok(r.assetStore && r.assetStore.entries.has('img/a.png'));
    const dump = JSON.stringify(r.files) + JSON.stringify(r.site);
    assert.ok(!dump.includes('SECRET_NE_DOIT_PAS_APPARAITRE'));
    assert.ok(!dump.includes('TOKEN=secret'));
  });

  it('retire le webroot public_html', async () => {
    const buf = await buildZip({
      'public_html/index.html': '<html><body>ok</body></html>',
      'public_html/style.css': 'a{}',
    });
    const r = await analyzeAndExtractZip(buf, 'h.zip');
    assert.equal(r.site.entryPath, 'index.html');
    assert.ok(r.files.some((f) => f.path === 'index.html'));
    // Avec un fichier hors webroot, l'arborescence reste intacte et le webroot est détecté.
    const mixed = await analyzeAndExtractZip(
      await buildZip({ 'public_html/index.html': '<html>ok</html>', 'public_html/a.css': 'a{}', 'notes.txt': 'x' }),
      'm.zip',
    );
    assert.equal(mixed.site.entryPath, 'public_html/index.html');
    assert.equal(mixed.site.webRoot, 'public_html/');
  });

  it('signale en français une archive vide ou corrompue', async () => {
    await assert.rejects(
      () => analyzeAndExtractZip(new ArrayBuffer(0), 'vide.zip'),
      (e: unknown) => e instanceof ZipImportError && e.code === 'empty' && /vide/i.test(e.message),
    );
    await assert.rejects(
      () => analyzeAndExtractZip(new TextEncoder().encode('ceci n\'est pas un zip').buffer as ArrayBuffer, 'faux.zip'),
      (e: unknown) => e instanceof ZipImportError && e.code === 'corrupt' && /ZIP/i.test(e.message),
    );
  });
});

describe('aperçu — bac à sable', () => {
  it('le bootstrap embarque la session et n\'autorise pas l\'origine du studio', () => {
    const doc = buildVfsBootstrapSrcdoc('vfs_test1');
    assert.ok(doc.includes('"vfs_test1"'));
    assert.ok(doc.includes('NX_VFS_READY'));
    assert.ok(!PREVIEW_SANDBOX_STUDIO.split(/\s+/).includes('allow-same-origin'));
  });

  it('le composant d\'aperçu n\'ajoute pas allow-same-origin', () => {
    const src = fs.readFileSync(new URL('../src/components/webStudio/GoogleStudioLivePreview.tsx', import.meta.url), 'utf-8');
    assert.ok(!/allow-same-origin/.test(src));
  });

  it('la regex de navigation du script de télémétrie survit à l\'échappement du gabarit', () => {
    const src = fs.readFileSync(new URL('../src/components/webStudio/GoogleStudioLivePreview.tsx', import.meta.url), 'utf-8');
    const start = src.indexOf('function buildTelemetryScript');
    const end = src.indexOf('interface GoogleStudioLivePreviewProps');
    const fnSource = src.slice(start, end);
    // Rejoue l'évaluation du gabarit : le script produit doit rester du JavaScript valide.
    const template = fnSource.slice(fnSource.indexOf('return `') + 'return '.length, fnSource.lastIndexOf('`;') + 1);
    const evaluated = new Function('knownPages', 'session', `return ${template};`)('[]', 'revision-test') as string;
    assert.ok(evaluated.includes('session: "revision-test"'));
    const scriptBody = evaluated.replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');
    assert.doesNotThrow(() => new Function(scriptBody));
  });
});
