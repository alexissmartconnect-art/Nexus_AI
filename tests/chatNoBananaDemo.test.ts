import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const orch = readFileSync('src/components/OrchestratorView.tsx', 'utf8');
const extractor = readFileSync('src/lib/webArtifactExtractor.ts', 'utf8');

test('Chat n’injecte plus la démo Bananes quand le prompt contient « banane »', () => {
  assert.equal(orch.includes('BANANA_STORE_PROJECT_FILES'), false);
  assert.equal(/includes\(['"]banane['"]\)/.test(orch), false);
  assert.equal(orch.includes('Boutique Bananes Bio Prime'), false);
  // Démo supprimée : aucune donnée factice possible.
  assert.equal(extractor.includes('BANANA_STORE_PROJECT_FILES'), false);
});

test('Le studio Outils (Nouveau site) reste WebLiveSandboxChat', () => {
  const factory = readFileSync('src/components/webStudio/WebFactoryStudioView.tsx', 'utf8');
  assert.match(factory, /WebLiveSandboxChat/);
  assert.equal(factory.includes('ProWebBuilderStudio'), false);
});

test('Le chat ne génère plus de site lui-même (pas de consigne « DÉVELOPPEMENT WEB LIVE » ajoutée au modèle)', () => {
  assert.equal(orch.includes('DÉVELOPPEMENT WEB LIVE'), false);
  assert.equal(orch.includes('ProWebBuilderStudio'), false);
  assert.match(orch, /detectWebBuildRequest\(userText\)/);
});
