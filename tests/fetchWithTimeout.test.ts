import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchWithTimeout, FetchTimeoutError } from '../server/net/fetchWithTimeout';

const res = (status: number, headers: Record<string, string> = {}) => new Response('{}', { status, headers });
const hangUntilAbort = (calls: { n: number; aborted: number }) =>
  (async (_u: any, init: any) => {
    calls.n += 1;
    return new Promise<Response>((_r, rej) => init.signal.addEventListener('abort', () => { calls.aborted += 1; const e: any = new Error('abort'); e.name = 'AbortError'; rej(e); }));
  }) as unknown as typeof fetch;

describe('fetchWithTimeout', () => {
  it('interrompt (AbortController) un fetch qui ne répond jamais et lève FetchTimeoutError lisible', async () => {
    const c = { n: 0, aborted: 0 };
    await assert.rejects(
      fetchWithTimeout('https://api.example.test/x', { method: 'POST' }, { timeoutMs: 40, fetchImpl: hangUntilAbort(c) }),
      (e: any) => e instanceof FetchTimeoutError && /Délai dépassé/.test(e.message) && /api\.example\.test/.test(e.message)
    );
    assert.deepEqual(c, { n: 1, aborted: 1 }, 'POST : aucune reprise (pas de double génération)');
  });

  it('GET : une reprise après délai dépassé', async () => {
    const c = { n: 0, aborted: 0 };
    await assert.rejects(fetchWithTimeout('https://a.test/', {}, { timeoutMs: 30, fetchImpl: hangUntilAbort(c), sleep: async () => {} }), FetchTimeoutError);
    assert.equal(c.n, 2);
  });

  it('reprise sur 503 puis succès ; 402/404/401 jamais repris ; 429 long jamais repris', async () => {
    for (const [status, headers, expectedCalls] of [[402, {}, 1], [404, {}, 1], [401, {}, 1], [429, { 'retry-after': '30' }, 1]] as const) {
      let n = 0;
      const f = (async () => { n += 1; return res(status, headers); }) as unknown as typeof fetch;
      const r = await fetchWithTimeout('https://a.test/', {}, { retries: 3, fetchImpl: f, sleep: async () => {} });
      assert.equal(r.status, status);
      assert.equal(n, expectedCalls, `statut ${status}`);
    }
    let n = 0;
    const f = (async () => { n += 1; return n < 3 ? res(503) : res(200); }) as unknown as typeof fetch;
    const r = await fetchWithTimeout('https://a.test/', { method: 'POST' }, { retries: 2, fetchImpl: f, sleep: async () => {} });
    assert.equal(r.status, 200);
    assert.equal(n, 3);
  });

  it('un signal fourni par l\'appelant annule sans reprise', async () => {
    const c = { n: 0, aborted: 0 };
    const ac = new AbortController();
    const p = fetchWithTimeout('https://a.test/', { signal: ac.signal }, { timeoutMs: 5000, retries: 2, fetchImpl: hangUntilAbort(c), sleep: async () => {} });
    setTimeout(() => ac.abort(), 20);
    await assert.rejects(p, (e: any) => e.name === 'AbortError');
    assert.equal(c.n, 1);
  });
});
