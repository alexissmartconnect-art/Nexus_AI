import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { run as runGemini } from '../server/ai/adapters/gemini';
import { geminiChunkText, parseSseChunk, resetGeminiStreamSupport, runGeminiStream } from '../server/ai/adapters/geminiStream';
import { AiProviderError } from '../server/ai/types';

const sse = (...objs: unknown[]) => objs.map((o) => `data: ${JSON.stringify(o)}\n\n`).join('');
const chunk = (text: string, extra: Record<string, unknown> = {}) => ({ candidates: [{ content: { parts: [{ text }] } }], ...extra });
function streamResponse(parts: string[], status = 200): Response {
  const enc = new TextEncoder();
  let i = 0;
  const body = new ReadableStream<Uint8Array>({ pull(c) { if (i >= parts.length) return c.close(); c.enqueue(enc.encode(parts[i++])); } });
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } });
}
const REQ: any = { provider: 'gemini', model: 'gemini-3.5-flash-lite', messages: [{ role: 'user', content: 'Salut' }], maxOutputTokens: 500 };
const ctxOf = (fetchImpl: any, deltas?: string[]): any => ({ decision: {}, apiKey: 'k', fetchImpl, timeoutMs: 5000, ...(deltas ? { onDelta: (c: string) => deltas.push(c) } : {}) });

beforeEach(() => resetGeminiStreamSupport());

describe('Gemini en flux : lecture SSE', () => {
  it('parseSseChunk garde la ligne incomplète et ignore le bruit', () => {
    const a = parseSseChunk('data: {"a":1}\n\ndata: {"b"');
    assert.deepEqual(a.events, [{ a: 1 }]);
    assert.equal(a.rest, 'data: {"b"');
    assert.deepEqual(parseSseChunk(': ping\ndata: [DONE]\ndata: {oops\n').events, []);
  });
  it('geminiChunkText ignore les pensées', () => {
    assert.equal(geminiChunkText({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'secret', thought: true }, { text: 'b' }] } }] }), 'ab');
  });
});

describe('Gemini en flux : adaptateur', () => {
  it('envoie chaque morceau à onDelta dès son arrivée (même coupé en plein milieu) et rend le texte complet + l\'usage', async () => {
    const deltas: string[] = [];
    const payload = sse(chunk('Bonjour. '), chunk('Ça va ?', { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } }));
    const cut = Math.floor(payload.length / 3);
    const fetchImpl = async (url: string, init: any) => {
      assert.match(url, /:streamGenerateContent\?alt=sse$/);
      assert.equal(JSON.parse(init.body).generationConfig.maxOutputTokens, 500);
      return streamResponse([payload.slice(0, cut), payload.slice(cut, 2 * cut), payload.slice(2 * cut)]);
    };
    const out = await runGeminiStream('gemini-3.5-flash-lite', REQ, 'sys', ctxOf(fetchImpl, deltas));
    assert.deepEqual(deltas, ['Bonjour. ', 'Ça va ?']);
    assert.equal(out.text, 'Bonjour. Ça va ?');
    assert.deepEqual([out.usage.promptTokens, out.usage.completionTokens, out.usage.measured], [10, 5, true]);
  });
  it('erreur HTTP à l\'ouverture : erreur typée (429 = rate_limit), rien envoyé au client', async () => {
    const deltas: string[] = [];
    const fetchImpl = async () => new Response('{"error":{"message":"quota"}}', { status: 429, headers: { 'retry-after': '3' } });
    await assert.rejects(runGeminiStream('m', REQ, '', ctxOf(fetchImpl, deltas)), (e: any) => e instanceof AiProviderError && e.kind === 'rate_limit');
    assert.deepEqual(deltas, []);
  });
  it('flux ouvert mais vide : erreur « empty » (l\'adaptateur retombe sur le chemin habituel)', async () => {
    await assert.rejects(runGeminiStream('m', REQ, '', ctxOf(async () => streamResponse([sse({ candidates: [] })]), [])), (e: any) => e.kind === 'empty');
  });
  it('flux coupé APRÈS des jetons : on rend le partiel au lieu de tout perdre', async () => {
    const enc = new TextEncoder();
    let n = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (n++ === 0) c.enqueue(enc.encode(sse(chunk('Début de réponse. ')))); else c.error(new Error('reset')); } });
    const out = await runGeminiStream('m', REQ, '', ctxOf(async () => new Response(body, { status: 200 }), []));
    assert.equal(out.text, 'Début de réponse. ');
  });
});

describe('Gemini : choix du chemin dans l\'adaptateur', () => {
  it('avec onDelta : flux d\'abord (une seule requête, pas d\'Interactions)', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string) => { urls.push(url); return streamResponse([sse(chunk('Oui.'))]); };
    const out = await runGemini(REQ, ctxOf(fetchImpl, []));
    assert.equal(out.text, 'Oui.');
    assert.equal(urls.length, 1);
    assert.match(urls[0], /streamGenerateContent/);
  });
  it('sans onDelta : chemin habituel inchangé (Interactions), aucun appel en flux', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string) => { urls.push(url); return new Response(JSON.stringify({ output_text: 'Oui.', usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } }); };
    const out = await runGemini(REQ, ctxOf(fetchImpl));
    assert.equal(out.text, 'Oui.');
    assert.deepEqual(urls.map((u) => /interactions$/.test(u)), [true]);
  });
  it('modèle qui ne gère pas le flux (404/400) : repli sur Interactions, et on ne retente plus le flux ensuite', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string) => {
      urls.push(url);
      if (/streamGenerateContent/.test(url)) return new Response('{"error":{"message":"not supported"}}', { status: 400 });
      return new Response(JSON.stringify({ output_text: 'Repli.', usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    assert.equal((await runGemini(REQ, ctxOf(fetchImpl, []))).text, 'Repli.');
    assert.equal(urls.length, 2);
    assert.equal((await runGemini(REQ, ctxOf(fetchImpl, []))).text, 'Repli.');
    assert.equal(urls.length, 3, 'la 2e requête saute directement le flux');
  });
  it('quota (429) à l\'ouverture du flux : propagé tel quel (la cascade passe au fournisseur suivant)', async () => {
    const fetchImpl = async () => new Response('{"error":{"message":"quota"}}', { status: 429 });
    await assert.rejects(runGemini(REQ, ctxOf(fetchImpl, [])), (e: any) => e.kind === 'rate_limit');
  });
});
