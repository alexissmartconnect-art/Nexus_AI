import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import JSZip from 'jszip';
import { IMMERSIVE_3D_TEMPLATES, addImmersiveScene, wantsImmersive3d } from '../src/components/webStudio/immersive3d';
import { buildPreviewHtml } from '../src/components/webStudio/webStudioPreviewBuilder';
import { createExportZipBlob } from '../src/components/webStudio/webStudioExportEngine';
import { generateSiteFromPrompt } from '../src/components/webStudio/webStudioSimpleGenerator';
import { DEFAULT_LOCAL_PLAN } from '../src/components/webStudio/localProSite';

test('les modèles autonomes sont navigables, fonctionnent en aperçu et contiennent les fichiers exportables', async () => {
  for (const template of IMMERSIVE_3D_TEMPLATES) {
    const html = template.defaultFiles.find(f => f.path === 'index.html')!.content;
    const doc = new JSDOM(html).window.document;
    assert.ok(doc.querySelector('canvas') && doc.querySelector('[data-scene-toggle]'));
    for (const a of doc.querySelectorAll('a[href^="#"]')) assert.ok(doc.getElementById(a.getAttribute('href')!.slice(1)));
    assert.doesNotMatch(html, /https?:\/\//);
    const preview = buildPreviewHtml(template.defaultFiles);
    assert.match(preview, /data-nexus-scene/);
    assert.match(preview, /requestAnimationFrame/);
    const { blob } = await createExportZipBlob({ files: template.defaultFiles, format: 'hostinger_cpanel', projectName: template.title });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    for (const name of ['index.html', 'style.css', 'script.js']) assert.ok(zip.file(name), name);
    assert.match(await zip.file('script.js')!.async('string'), /requestAnimationFrame/);
  }
});

test('scène interactive : rendu, pause, mouvement réduit et glissement', () => {
  const files = IMMERSIVE_3D_TEMPLATES[0].defaultFiles;
  const dom = new JSDOM(buildPreviewHtml(files), { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  let circles = 0;
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, arc() { circles++; }, fill() {}, ellipse() {}, stroke() {}, fillStyle: '', strokeStyle: '', lineWidth: 1 };
  (win.HTMLCanvasElement.prototype as any).getContext = () => ctx;
  (win.HTMLCanvasElement.prototype as any).setPointerCapture = () => {};
  (win as any).matchMedia = () => ({ matches: true, addEventListener() {} });
  (win as any).requestAnimationFrame = () => 1;
  (win.HTMLElement.prototype as any).getBoundingClientRect = () => ({ width: 500, height: 400 });
  win.eval(files.find(f => f.path === 'script.js')!.content);
  const button = win.document.querySelector('button')!;
  assert.equal(button.textContent, 'Animer');
  assert.ok(circles > 100);
  const canvas = win.document.querySelector('canvas')!;
  canvas.dispatchEvent(new win.MouseEvent('pointerdown', { clientX: 10, clientY: 10 }));
  const before = circles;
  canvas.dispatchEvent(new win.MouseEvent('pointermove', { clientX: 20, clientY: 15 }));
  assert.ok(circles > before);
  button.click();
  assert.equal(button.textContent, 'Pause animation');
  dom.window.close();
});

test('la génération 3D enrichit les fichiers sans affecter les sites ordinaires', async () => {
  assert.ok(wantsImmersive3d('un portfolio 3D interactif'));
  assert.ok(!wantsImmersive3d('site pour un fleuriste'));
  const chat = async () => ({ text: JSON.stringify(DEFAULT_LOCAL_PLAN), model: 'm', provider: 'p' });
  const site = await generateSiteFromPrompt({ prompt: 'site de plombier avec scène 3D', chat });
  assert.match(site.files.find(f => f.path === 'index.html')!.content, /data-nexus-scene/);
  assert.match(site.summary, /Canvas/);
  assert.ok(site.files.some(f => f.path === 'contact.php'));
  const simple = [{path:'index.html',content:'<h1>Bonjour</h1>'}];
  const enriched = addImmersiveScene(simple);
  assert.deepEqual(enriched.map(f => f.path), ['index.html', 'style.css', 'script.js']);
  assert.deepEqual(addImmersiveScene(enriched), enriched);
  assert.equal(simple[0].content, '<h1>Bonjour</h1>');
});
