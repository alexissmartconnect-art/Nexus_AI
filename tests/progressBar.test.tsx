// Barres de progression honnêtes : déterminée seulement si mesurée, sinon indéterminée / par étapes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { toFraction, formatElapsed, formatBytes } from '../src/lib/progress';

async function mountDom() {
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>', { url: 'https://nexus.example' });
  const keys = ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Node'] as const;
  const vals: any = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, localStorage: dom.window.localStorage, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node };
  const prev = keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  for (const k of keys) Object.defineProperty(globalThis, k, { value: vals[k], writable: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app')!);
  return { dom, root, restore: () => { act(() => root.unmount()); for (const [k, d] of prev) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k]; } };
}

async function render(el: React.ReactElement) {
  const m = await mountDom();
  await act(async () => { m.root.render(el); });
  return m;
}

test('toFraction : null quand non mesurable, borné sinon', () => {
  assert.equal(toFraction(0, 0), null);
  assert.equal(toFraction(5, undefined as unknown as number), null);
  assert.equal(toFraction(50, 100), 0.5);
  assert.equal(toFraction(150, 100), 1);
  assert.equal(formatElapsed(4000), '4 s');
  assert.equal(formatElapsed(65000), '1 min 05 s');
  assert.match(formatBytes(12.3 * 1024 * 1024), /12,3 Mo/);
});

test('ProgressBar déterminée : aria-valuenow = vraie valeur', async () => {
  const { ProgressBar } = await import('../src/components/ProgressBar');
  const { dom, restore } = await render(React.createElement(ProgressBar, { id: 'p', active: true, value: 0.42, label: 'Envoi…' }));
  try {
    const el = dom.window.document.getElementById('p')!;
    const bar = el.querySelector('[role="progressbar"]')!;
    assert.equal(el.getAttribute('data-progress-mode'), 'determinate');
    assert.equal(bar.getAttribute('aria-valuenow'), '42');
  } finally { restore(); }
});

test('ProgressBar sans mesure : indéterminée, aucun pourcentage affiché', async () => {
  const { ProgressBar } = await import('../src/components/ProgressBar');
  const { dom, restore } = await render(React.createElement(ProgressBar, { id: 'p', active: true, label: 'Génération…' }));
  try {
    const el = dom.window.document.getElementById('p')!;
    assert.equal(el.getAttribute('data-progress-mode'), 'indeterminate');
    assert.equal(el.querySelector('[role="progressbar"]')!.hasAttribute('aria-valuenow'), false);
    assert.doesNotMatch(el.textContent || '', /\d+\s?%/);
  } finally { restore(); }
});

test('ProgressBar par étapes : étapes réelles + annulation', async () => {
  const { ProgressBar } = await import('../src/components/ProgressBar');
  let cancelled = 0;
  const { dom, restore } = await render(React.createElement(ProgressBar, {
    id: 'p', active: true, stages: ['A', 'B', 'C'], stageIndex: 1, onCancel: () => { cancelled += 1; },
  }));
  try {
    const doc = dom.window.document;
    const el = doc.getElementById('p')!;
    assert.equal(el.getAttribute('data-progress-mode'), 'stepped');
    const states = [...doc.querySelectorAll('[data-stage-state]')].map((n) => n.getAttribute('data-stage-state'));
    assert.ok(states.join() === 'done,current,todo');
    const btn = [...doc.querySelectorAll('button')].find((b) => /annuler/i.test(b.textContent || ''))!;
    await act(async () => { btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
    assert.equal(cancelled, 1);
  } finally { restore(); }
});

test('AiActivityProgress : plus de minuterie ni de 95 % inventés', () => {
  const src = readFileSync('src/components/AiActivityProgress.tsx', 'utf8');
  assert.doesNotMatch(src, /setInterval|2500|Math\.min\(95/);
  const agnes = readFileSync('src/components/videoStudio/AgnesVideoStudioView.tsx', 'utf8');
  assert.doesNotMatch(agnes, /progress:\s*(15|25|50|60)\b|\?\s*60\s*:\s*25|\|\|\s*50/);
});

test('Câblage : chaque attente longue a sa barre', () => {
  const wiring: Array<[string, string]> = [
    ['src/components/VideoViralAnalyzerView.tsx', 'videoAnalysisProgress'],
    ['src/components/VideoViralAnalyzerView.tsx', 'videoFileReadProgress'],
    ['src/components/webStudio/WebBuilderTab.tsx', 'webBuilderProgress'],
    ['src/components/agent/AgentBox.tsx', 'agentRunProgress'],
    ['src/components/ImageStudioView.tsx', 'imageGenProgress'],
    ['src/components/videoStudio/AgnesVideoStudioView.tsx', 'videoGenProgress'],
    ['src/components/ByokCreditsCard.tsx', 'creditsProgress'],
    ['src/components/McpConnectorsPanel.tsx', 'mcpBusyProgress'],
    ['src/components/OrchestratorView.tsx', 'currentStepIndex={chatStage}'],
  ];
  for (const [f, needle] of wiring) assert.ok(readFileSync(f, 'utf8').includes(needle), `${needle} absent de ${f}`);
});
