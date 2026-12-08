import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { streamGeminiTts, audioPartsOf } from '../server/ai/ttsStream';
import { TtsError } from '../server/ai/tts';

const audioChunk = (data: string, mimeType?: string) => ({ candidates: [{ content: { parts: [{ inlineData: { data, ...(mimeType ? { mimeType } : {}) } }] } }] });
async function* gen(items: any[], failAfter?: Error) {
  for (const it of items) { await Promise.resolve(); yield it; }
  if (failAfter) throw failAfter;
}
function sink() {
  const lines: string[] = [];
  let started = 0, ended = 0;
  return { lines, get started() { return started; }, get ended() { return ended; }, start: () => { started++; }, write: (l: string) => { lines.push(l); }, end: () => { ended++; } };
}

describe('TTS en flux : format NDJSON', () => {
  it('audioPartsOf ignore les parties sans audio', () => {
    assert.deepEqual(audioPartsOf({ candidates: [{ content: { parts: [{ text: 'x' }, { inlineData: { data: 'QQ==', mimeType: 'audio/l16' } }] } }] }), [{ data: 'QQ==', mime: 'audio/l16' }]);
    assert.deepEqual(audioPartsOf({}), []);
  });
  it('écrit chaque morceau, le mime une seule fois, puis la marque de fin', async () => {
    const s = sink();
    const r = await streamGeminiTts({ generateStream: async () => gen([audioChunk('AA==', 'audio/l16; rate=24000'), { candidates: [{ content: { parts: [{ text: 'ignoré' }] } }] }, audioChunk('BB==')]), start: s.start, write: s.write, end: s.end });
    assert.equal(r, 'streamed');
    assert.equal(s.started, 1);
    assert.equal(s.ended, 1);
    assert.deepEqual(s.lines.map((l) => JSON.parse(l)), [{ a: 'AA==', m: 'audio/l16; rate=24000' }, { a: 'BB==' }, { d: 1 }]);
  });
  it('les en-têtes ne partent qu\'au 1er morceau audio (start avant la 1re écriture)', async () => {
    const order: string[] = [];
    await streamGeminiTts({ generateStream: async () => gen([audioChunk('AA==')]), start: () => order.push('start'), write: () => order.push('write'), end: () => order.push('end') });
    assert.deepEqual(order, ['start', 'write', 'write', 'end']);
  });
  it('erreur AVANT le 1er morceau : rien n\'est écrit, l\'erreur remonte (repli JSON possible)', async () => {
    const s = sink();
    await assert.rejects(
      streamGeminiTts({ generateStream: async () => gen([], Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 })), start: s.start, write: s.write, end: s.end }),
      (e: any) => e instanceof TtsError && e.status === 429,
    );
    assert.equal(s.started, 0);
    assert.deepEqual(s.lines, []);
  });
  it('flux vide : TTS_EMPTY sans rien écrire', async () => {
    const s = sink();
    await assert.rejects(streamGeminiTts({ generateStream: async () => gen([]), start: s.start, write: s.write, end: s.end }), (e: any) => e.code === 'TTS_EMPTY');
    assert.equal(s.started, 0);
  });
  it('erreur APRÈS le début : l\'audio reçu est conservé, une ligne d\'erreur est ajoutée et la réponse est fermée', async () => {
    const s = sink();
    const r = await streamGeminiTts({ generateStream: async () => gen([audioChunk('AA==', 'audio/l16')], new Error('503 unavailable')), start: s.start, write: s.write, end: s.end });
    assert.equal(r, 'streamed');
    const parsed = s.lines.map((l) => JSON.parse(l));
    assert.equal(parsed[0].a, 'AA==');
    assert.ok(typeof parsed[1].e === 'string');
    assert.equal(parsed.some((p) => p.d), false, 'pas de marque de fin normale');
    assert.equal(s.ended, 1);
  });
  it('délai sur le 1er morceau : TTS_TIMEOUT 504, rien écrit', async () => {
    const s = sink();
    await assert.rejects(
      streamGeminiTts({ firstChunkTimeoutMs: 30, generateStream: async () => (async function* () { await new Promise((r) => setTimeout(r, 500)); yield audioChunk('AA=='); })(), start: s.start, write: s.write, end: s.end }),
      (e: any) => e.status === 504,
    );
    assert.equal(s.started, 0);
  });
  it('client parti (Stop) avant le 1er morceau : abandon sans rien écrire', async () => {
    const s = sink();
    const gone = new AbortController();
    setTimeout(() => gone.abort(), 20);
    await assert.rejects(
      streamGeminiTts({ signal: gone.signal, generateStream: async () => (async function* () { await new Promise((r) => setTimeout(r, 400)); yield audioChunk('AA=='); })(), start: s.start, write: s.write, end: s.end }),
    );
    assert.equal(s.started, 0);
  });
});
