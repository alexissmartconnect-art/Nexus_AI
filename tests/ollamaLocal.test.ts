/** Ollama local (navigateur → 127.0.0.1:11434) : détection, préférences, streaming, repli. Fetch simulé. */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectOllama, streamOllamaChat, loadOllamaPrefs, saveOllamaPrefs, preferredLocalOllamaModel,
  isSafariBrowser, isOllamaModel, isAutoModelChoice, ollamaPrefsKey, OLLAMA_ORIGINS_HELP, OLLAMA_SITE_ORIGIN,
} from '../src/lib/ollamaLocal';

class MemStore { m = new Map<string, string>(); getItem(k: string) { return this.m.get(k) ?? null; } setItem(k: string, v: string) { this.m.set(k, v); } }
const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

function ndjson(lines: object[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      // découpe volontairement au milieu d'une ligne
      const all = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
      c.enqueue(enc.encode(all.slice(0, 17)));
      c.enqueue(enc.encode(all.slice(17)));
      c.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('Ollama local', () => {
  let store: MemStore;
  beforeEach(() => { store = new MemStore(); });

  it('détecte et lit la liste des modèles en direct (/api/tags)', async () => {
    let url = '';
    const st = await detectOllama({ userAgent: CHROME, fetchImpl: (async (u: any) => { url = String(u); return Response.json({ models: [{ name: 'llama3.2:latest' }, { name: 'qwen3:8b' }] }); }) as any });
    assert.equal(url, 'http://127.0.0.1:11434/api/tags');
    assert.deepEqual(st, { ok: true, models: ['llama3.2:latest', 'qwen3:8b'] });
  });

  it('non démarré / CORS refusé => injoignable (repli gracieux)', async () => {
    const st = await detectOllama({ userAgent: CHROME, fetchImpl: (async () => { throw new TypeError('Failed to fetch'); }) as any });
    assert.equal(st.ok, false);
    assert.equal((st as any).reason, 'unreachable');
    assert.match((st as any).message, /OLLAMA_ORIGINS/);
  });

  it('aucun modèle installé et Safari signalés clairement', async () => {
    const empty = await detectOllama({ userAgent: CHROME, fetchImpl: (async () => Response.json({ models: [] })) as any });
    assert.equal((empty as any).reason, 'no_models');
    let called = false;
    const saf = await detectOllama({ userAgent: SAFARI, fetchImpl: (async () => { called = true; return Response.json({}); }) as any });
    assert.equal((saf as any).reason, 'unsupported_browser');
    assert.equal(called, false);
    assert.equal(isSafariBrowser(CHROME), false);
  });

  it('délai de détection borné', async () => {
    const st = await detectOllama({ userAgent: CHROME, timeoutMs: 30, fetchImpl: ((_u: any, init: any) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))))) as any });
    assert.equal((st as any).reason, 'unreachable');
  });

  it('streaming NDJSON : morceaux dans l’ordre + jetons', async () => {
    let sent: any;
    const chunks: string[] = [];
    const out = await streamOllamaChat({
      model: 'ollama/llama3.2', system: 'sys', messages: [{ role: 'user', content: 'salut' }],
      onChunk: (t) => chunks.push(t),
      fetchImpl: (async (_u: any, init: any) => { sent = JSON.parse(init.body); return ndjson([{ message: { content: 'Bon' } }, { message: { content: 'jour' } }, { done: true, prompt_eval_count: 5, eval_count: 2 }]); }) as any,
    });
    assert.equal(sent.model, 'llama3.2');
    assert.equal(sent.stream, true);
    assert.equal(sent.messages[0].role, 'system');
    assert.deepEqual(chunks, ['Bon', 'jour']);
    assert.deepEqual(out, { text: 'Bonjour', promptTokens: 5, completionTokens: 2 });
  });

  it('erreur Ollama (modèle absent) => exception lisible', async () => {
    await assert.rejects(
      streamOllamaChat({ model: 'x', messages: [{ role: 'user', content: 'a' }], fetchImpl: (async () => new Response('model not found', { status: 404 })) as any }),
      /Ollama local : erreur 404/
    );
  });

  it('préférences par utilisateur/navigateur, gratuit-d’abord seulement si activé et détecté récemment', () => {
    assert.notEqual(ollamaPrefsKey('alice@x.fr'), ollamaPrefsKey('bob@x.fr'));
    saveOllamaPrefs({ enabled: true, model: 'llama3.2', lastOkAt: 1000 }, 'alice@x.fr', store as any);
    assert.equal(loadOllamaPrefs('bob@x.fr', store as any).enabled, false);
    const alice = loadOllamaPrefs('alice@x.fr', store as any);
    let rechecks = 0;
    const recheck = async () => { rechecks++; };
    assert.equal(preferredLocalOllamaModel(2000, alice, recheck), 'llama3.2');
    assert.equal(preferredLocalOllamaModel(1000 + 11 * 60_000, alice, recheck), null, 'détection périmée');
    assert.equal(rechecks, 1, 'revérification lancée en arrière-plan');
    assert.equal(preferredLocalOllamaModel(2000, { ...alice, enabled: false }, recheck), null);
  });

  it('sélection de modèle et aide OLLAMA_ORIGINS', () => {
    assert.equal(isOllamaModel('ollama/llama3.2'), true);
    assert.equal(isOllamaModel('gpt-4o', 'ollama'), true);
    assert.equal(isOllamaModel('groq/llama'), false);
    assert.equal(isAutoModelChoice(''), true);
    assert.equal(isAutoModelChoice('openai/gpt-4o'), false);
    for (const cmd of Object.values(OLLAMA_ORIGINS_HELP)) assert.ok(cmd.includes(OLLAMA_SITE_ORIGIN));
  });
});
