import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { saveWebProject, loadWebProject, webProjectStorageKey } from '../src/components/webStudio/webProjectStorage';

test('ancienne sauvegarde du panneau chat (chat:uid:conv) toujours lisible pour être reprise dans l’Usine Web', async () => {
  const uid = 'user-chat-studio';
  const conv = 'conv-apex';
  const key = `chat:${webProjectStorageKey(uid)}:${conv}`;
  const files = [{ path: 'index.html', content: '<!doctype html><html><body><h1>APEX MOTORS</h1></body></html>' }];
  await saveWebProject(key, { files, name: 'APEX MOTORS', revisions: [{ id: 'r1', timestamp: 1, prompt: 'site vitrine', model: 'test', files, summary: 'créé' }], assets: null });
  const restored = await loadWebProject(key);
  assert.ok(restored);
  assert.match(restored.files[0].content, /APEX MOTORS/);
  const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
  // Le bouton « Usine Web » du chat relit cette sauvegarde et l'ouvre dans le studio unique.
  assert.match(orch, /chat:\$\{webProjectStorageKey\(userId\)\}:\$\{currentConv\.id\}/);
  assert.match(orch, /openLegacyChatStudio/);
});

test('Chat / Orbe / voix / blocs de code : un seul chemin (requestRoute → Usine Web), plus de studio dans le chat', () => {
  const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
  const orb = readFileSync('src/components/NexusVoiceOrbScreen.tsx', 'utf8');
  const home = readFileSync('src/components/NexusOrbHomeView.tsx', 'utf8');
  const md = readFileSync('src/components/MarkdownRenderer.tsx', 'utf8');
  for (const src of [orch, orb, home, md]) {
    assert.equal(src.includes('<WebLiveSandboxChat'), false, 'aucun second studio monté hors de l’Usine Web');
    assert.equal(src.includes('cockpit_inject_prompt'), false, 'plus d’événement perdu ni de second envoi');
    assert.equal(src.includes('cockpit_load_web_code'), false);
    assert.match(src, /requestRoute/);
  }
  assert.match(orb, /routeForIntent\(intent, cleanPrompt, rawModel\)/);
  assert.match(home, /routeForIntent\(intent, cleanPrompt, rawModel\)/);
  assert.match(md, /Ouvrir dans l’Usine Web/);
  assert.equal(/isLivePreviewOpen|livePreviewFiles/.test(orch), false);
});

test('ancien ProWebBuilderStudio supprimé, WebLiveSandboxChat monté UNE fois (Usine Web)', () => {
  assert.equal(existsSync('src/components/webStudio/ProWebBuilderStudio.tsx'), false);
  const factory = readFileSync('src/components/webStudio/WebFactoryStudioView.tsx', 'utf8');
  assert.equal((factory.match(/<WebLiveSandboxChat/g) || []).length, 1);
});
