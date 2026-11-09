import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { saveWebProject, loadWebProject, webProjectStorageKey } from '../src/components/webStudio/webProjectStorage';

test('réponse HTML Chat → stockage chat:uid:conv repris pour le nouveau studio', async () => {
  const uid = 'user-chat-studio';
  const conv = 'conv-apex';
  const key = `chat:${webProjectStorageKey(uid)}:${conv}`;
  const files = [{ path: 'index.html', content: '<!doctype html><html><body><h1>APEX MOTORS</h1></body></html>' }];
  await saveWebProject(key, { files, name: 'APEX MOTORS', revisions: [{ id: 'r1', timestamp: 1, prompt: 'site vitrine', model: 'test', files, summary: 'créé' }], assets: null });
  const restored = await loadWebProject(key);
  assert.ok(restored);
  assert.match(restored.files[0].content, /APEX MOTORS/);
  assert.equal(restored.revisions.length, 1);
  assert.equal(restored.name, 'APEX MOTORS');
});

test('ORB/Chat : openLivePreview et cockpit_load_web_code ouvrent le panneau nouveau studio', () => {
  const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
  const orb = readFileSync('src/components/NexusVoiceOrbScreen.tsx', 'utf8');
  const home = readFileSync('src/components/NexusOrbHomeView.tsx', 'utf8');
  const md = readFileSync('src/components/MarkdownRenderer.tsx', 'utf8');
  assert.match(orch, /cockpit_load_web_code/);
  assert.match(orch, /setIsLivePreviewOpen\(true\)/);
  assert.match(orch, /openLivePreview/);
  assert.match(orb, /openLivePreview: intent\.openLivePreview/);
  assert.match(home, /openLivePreview: intent\.openLivePreview/);
  assert.match(md, /cockpit_load_web_code/);
  assert.match(md, /Ouvrir dans Nouveau site/);
  assert.match(orch, /<WebLiveSandboxChat/);
  assert.equal(orch.includes('<ProWebBuilderStudio'), false);
});

test('ancien ProWebBuilderStudio désactivé et non monté depuis les parcours Chat/ORB', () => {
  const studio = readFileSync('src/components/webStudio/ProWebBuilderStudio.tsx', 'utf8');
  const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
  const factory = readFileSync('src/components/webStudio/WebFactoryStudioView.tsx', 'utf8');
  const project = readFileSync('src/components/ProjectAuditorView.tsx', 'utf8');
  assert.match(studio, /USE_LEGACY_PRO_WEB_BUILDER = false/);
  for (const src of [orch, factory, project]) {
    assert.equal(src.includes('ProWebBuilderStudio'), false);
  }
});
