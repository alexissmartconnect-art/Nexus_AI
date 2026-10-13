import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  instrumentProjectFilesForPreview,
  resolveElementSourceFromManifest,
  cleanInstrumentationFromHtml,
} from '../src/lib/previewSourceInstrumenter';
import { generateInspectorBridgeScript } from '../src/lib/previewInspectorBridge';
import { VisualSelection, RevisionSourceManifest } from '../src/lib/visualInspectorTypes';
import { WebProjectFile } from '../src/components/webStudio/webStudioTypes';

describe('NEXUS / KAI OS — Visual Inspector & Live Targeted Editing Test Suite', () => {
  const sampleFiles: WebProjectFile[] = [
    {
      path: 'index.html',
      content: `<!DOCTYPE html>
<html lang="fr">
<head>
  <title>Test Page</title>
</head>
<body>
  <header>
    <h1 class="text-3xl font-bold">Bienvenue sur NEXUS</h1>
    <p class="subtitle">Créateur universel intelligent</p>
  </header>
  <main>
    <section id="hero">
      <button class="cta-btn bg-amber-500">Commencer</button>
    </section>
  </main>
</body>
</html>`,
    },
    {
      path: 'src/components/Hero.tsx',
      content: `export const Hero = () => {
  return (
    <div className="hero-container">
      <h1>Titre Principal</h1>
    </div>
  );
};`,
    },
  ];

  test('1. Source Instrumentation injects stable data-nexus-source-id and creates manifest', () => {
    const { instrumentedFiles, manifest } = instrumentProjectFilesForPreview(
      sampleFiles,
      'index.html'
    );

    assert.equal(instrumentedFiles.length, 2);

    const instrumentedHtml = instrumentedFiles.find((f) => f.path === 'index.html')?.content || '';

    // Verify data-nexus-source-id was injected into interactive and key semantic elements
    assert.ok(instrumentedHtml.includes('data-nexus-source-id='), 'HTML must contain data-nexus-source-id');
    assert.ok(instrumentedHtml.includes('<h1'), 'HTML preserves h1');
    assert.ok(instrumentedHtml.includes('<button'), 'HTML preserves button');

    // Verify manifest has entries
    const sourceIds = Object.keys(manifest);
    assert.ok(sourceIds.length > 0, 'Manifest must contain source id entries');

    const firstEntry = manifest[sourceIds[0]];
    assert.equal(firstEntry.file, 'index.html');
    assert.ok(firstEntry.line >= 1, 'Line number must be >= 1');
  });

  test('2. Manifest accurately resolves element source file and line from sourceId', () => {
    const mockManifest: RevisionSourceManifest = {
      nx_test_42: {
        sourceId: 'nx_test_42',
        file: 'src/components/Hero.tsx',
        component: 'Hero',
        line: 42,
        column: 7,
        tagName: 'h1',
      },
    };

    // Resolved case
    const resolved = resolveElementSourceFromManifest(mockManifest, 'nx_test_42');
    assert.ok(resolved !== undefined, 'Source must resolve when sourceId exists in manifest');
    assert.equal(resolved?.file, 'src/components/Hero.tsx');
    assert.equal(resolved?.component, 'Hero');
    assert.equal(resolved?.line, 42);

    // Unresolved case (DOM pur / without source attribute)
    const unresolved = resolveElementSourceFromManifest(mockManifest, 'nx_unknown_999');
    assert.equal(unresolved, undefined, 'Unknown sourceId must resolve to undefined (SOURCE_UNRESOLVED)');

    const nullSource = resolveElementSourceFromManifest(mockManifest, null);
    assert.equal(nullSource, undefined, 'Null sourceId must resolve to undefined');
  });

  test('3. HTML cleanup removes instrumentation before export or download', () => {
    const rawHtml = '<h1 data-nexus-source-id="nx_8472" class="text-3xl">Titre</h1>';
    const cleaned = cleanInstrumentationFromHtml(rawHtml);

    assert.ok(!cleaned.includes('data-nexus-source-id'), 'Cleaned HTML must not have data-nexus-source-id');
    assert.ok(cleaned.includes('<h1 class="text-3xl">Titre</h1>'), 'Cleaned HTML must preserve original markup and classes');
  });

  test('4. Inspector bridge script generation creates self-contained code without external deps', () => {
    const bridgeScript = generateInspectorBridgeScript({
      previewSessionId: 'sess_live_123',
      projectId: 'proj_beta',
      revisionId: 'rev_4',
    });

    assert.ok(bridgeScript.length > 500, 'Bridge script must be comprehensive');
    assert.ok(bridgeScript.includes('nexus-inspector-bridge'), 'Bridge script must contain its identifier');
    assert.ok(bridgeScript.includes('NEXUS_INSPECTOR_READY'), 'Bridge script must notify ready state');
    assert.ok(bridgeScript.includes('NEXUS_ELEMENT_SELECTED'), 'Bridge script must handle selection message');
    assert.ok(bridgeScript.includes('NEXUS_SET_INSPECTOR_MODE'), 'Bridge script must handle mode setting');
    assert.ok(bridgeScript.includes('sess_live_123'), 'Bridge script must include session ID');
  });

  test('5. VisualSelection contract conforms to typed contract and safe context', () => {
    const sampleSelection: VisualSelection = {
      projectId: 'proj_gamma',
      revisionId: 'rev_5',
      previewSessionId: 'sess_1',
      sourceId: 'nx_12',
      selector: '#hero > h1.title',
      tagName: 'h1',
      id: undefined,
      classNames: ['title', 'font-bold'],
      text: 'Une retraite confidentielle...',
      viewport: {
        width: 1200,
        height: 800,
      },
      rect: {
        x: 100,
        y: 150,
        width: 400,
        height: 48,
      },
      computedStyle: {
        fontSize: '32px',
        color: 'rgb(255, 255, 255)',
      },
      source: {
        file: 'index.html',
        line: 12,
        component: 'Hero',
      },
    };

    assert.equal(sampleSelection.tagName, 'h1');
    assert.equal(sampleSelection.selector, '#hero > h1.title');
    assert.equal(sampleSelection.source?.file, 'index.html');
    assert.equal(sampleSelection.source?.line, 12);
    assert.equal(sampleSelection.rect.width, 400);
  });
});
