import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
const studio = readFileSync('src/components/webStudio/ProWebBuilderStudio.tsx', 'utf8');

test('Chat n’injecte plus la démo Bananes quand le prompt contient « banane »', () => {
  assert.equal(orch.includes('BANANA_STORE_PROJECT_FILES'), false);
  assert.equal(/includes\(['"]banane['"]\)/.test(orch), false);
  assert.equal(orch.includes('Boutique Bananes Bio Prime'), false);
});

test('Aperçu Chat : pas de repli sur la démo Bananes si fichiers vides', () => {
  assert.equal(/livePreviewFiles\.length > 0 \? livePreviewFiles : BANANA/.test(orch), false);
  assert.match(orch, /files=\{livePreviewFiles\}/);
  assert.equal(studio.includes('BANANA_STORE'), false);
  assert.match(studio, /DEFAULT_STARTER_FILES/);
});

test('Le studio Outils (Nouveau site) reste WebLiveSandboxChat', () => {
  const factory = readFileSync('src/components/webStudio/WebFactoryStudioView.tsx', 'utf8');
  assert.match(factory, /WebLiveSandboxChat/);
  assert.equal(factory.includes('ProWebBuilderStudio'), false);
});

test('Chat/ORB : panneau Live monte WebLiveSandboxChat, pas ProWebBuilderStudio', () => {
  assert.match(orch, /import \{ WebLiveSandboxChat \}/);
  assert.equal(orch.includes('ProWebBuilderStudio'), false);
  assert.match(orch, /<WebLiveSandboxChat/);
  assert.match(orch, /chat:\$\{webProjectStorageKey\(userId\)\}:\$\{currentConv\.id\}/);
  assert.match(orch, /USE_LEGACY_PRO_WEB_BUILDER|Nouveau site · studio actuel/);
  assert.match(studio, /USE_LEGACY_PRO_WEB_BUILDER = false/);
});
