import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React, { act } from 'react';
import { HologramFanSimulator } from '../src/components/holospin/HologramFanSimulator';

test('simulation LED : masque circulaire seulement pour une hélice, média non étiré et formats mur/totem', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://nexus.example', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLVideoElement']) {
    Object.defineProperty(globalThis, key, { configurable: true, value: Reflect.get(dom.window, key) });
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
  class FakeImage { crossOrigin = ''; src = ''; complete = true; naturalWidth = 400; naturalHeight = 200; }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  let nextFrame: FrameRequestCallback | null = null;
  Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: (fn: FrameRequestCallback) => { nextFrame = fn; return 1; } });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, value: () => {} });
  let clips = 0; const draws: number[][] = [];
  const ctx = { fillStyle: '', font: '', textAlign: '', fillRect() {}, save() {}, restore() {}, beginPath() {}, arc() {}, clip() { clips++; }, drawImage(_source: unknown, ...args: number[]) { draws.push(args); }, fillText() {} };
  Object.defineProperty(dom.window.HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => ctx });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('root')!);
  const props = { mediaUrl: 'image.png', isVideo: false, bladeCount: 4, rpm: 600, isSpinning: false, popOutIntensity: 1.5, showBladeGhost: false, fovAngle: 24 };
  const render = async (aspectRatio: string) => {
    await act(async () => root.render(<HologramFanSimulator {...props} aspectRatio={aspectRatio} />));
    assert.ok(nextFrame); (nextFrame as FrameRequestCallback)(100);
    return dom.window.document.querySelector('canvas')!;
  };
  try {
    const square = await render('1:1');
    assert.deepEqual([square.width, square.height], [640, 640]);
    assert.equal(clips, 1);
    assert.deepEqual(draws.at(-1), [0, 160, 640, 320]);
    const wall = await render('16:9');
    assert.deepEqual([wall.width, wall.height], [640, 360]);
    assert.equal(clips, 1);
    assert.deepEqual(draws.at(-1), [0, 20, 640, 320]);
    const totem = await render('9:16');
    assert.deepEqual([totem.width, totem.height], [360, 640]);
    assert.equal(clips, 1);
    assert.deepEqual(draws.at(-1), [0, 230, 360, 180]);
    assert.match(dom.window.document.body.textContent!, /Simulation · 9:16/);
  } finally { await act(async () => root.unmount()); dom.window.close(); }
});
