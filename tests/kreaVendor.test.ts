/** Krea : API officielle POST /generate/image/{vendor}/{model} puis GET /jobs/{id}. AUCUN réseau (fetch injecté). */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kreaImageRequest, kreaModelPath, kreaGenerateImage, minimaxBase } from '../server/ai/vendors';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Krea', () => {
  it('chemins officiels et hôte api.krea.ai uniquement (https)', () => {
    assert.equal(kreaModelPath('krea-1'), 'krea/krea-3');
    assert.equal(kreaModelPath('flux'), 'bfl/flux-1-dev');
    const r = kreaImageRequest({ model: 'flux', prompt: 'x', width: 512, height: 512 });
    assert.match(r.url, /^https:\/\/api\.krea\.ai\/generate\/image\/bfl\/flux-1-dev$/);
    assert.deepEqual(r.body, { prompt: 'x', width: 512, height: 512 });
    assert.equal(kreaImageRequest({ prompt: 'x', aspectRatio: '16:9' }).body.aspect_ratio, '16:9');
    assert.equal(kreaImageRequest({ prompt: 'x', aspectRatio: '7:3' }).body.aspect_ratio, undefined);
  });

  it('crée la tâche puis interroge /jobs/{id} jusqu\'à result.urls[0]', async () => {
    const seen: string[] = [];
    let polls = 0;
    const impl = (async (url: any, init: any) => {
      seen.push(`${init?.method ?? 'GET'} ${url}`);
      assert.equal(init.headers.Authorization, 'Bearer K');
      assert.equal(init.cache, 'no-store');
      if (init?.method === 'POST') return json(200, { job_id: 'j1', status: 'queued' });
      polls++;
      return polls < 2 ? json(200, { status: 'processing' }) : json(200, { status: 'completed', result: { urls: ['https://cdn.krea.ai/a.png'] } });
    }) as unknown as typeof fetch;
    const out = await kreaGenerateImage({ apiKey: 'K', fetchImpl: impl, prompt: 'chat', sleep: async () => {} });
    assert.deepEqual(out, { ok: true, imageUrl: 'https://cdn.krea.ai/a.png', jobId: 'j1', status: 'completed' });
    assert.match(seen[0], /^POST https:\/\/api\.krea\.ai\/generate\/image\/krea\/krea-3$/);
    assert.match(seen[1], /^GET https:\/\/api\.krea\.ai\/jobs\/j1$/);
  });

  it('échec de la tâche, refus HTTP et délai dépassé (jobId rendu pour reprise)', async () => {
    const failed = (async (_u: any, init: any) => (init?.method === 'POST' ? json(200, { job_id: 'j2' }) : json(200, { status: 'failed', result: { error: 'nsfw' } }))) as unknown as typeof fetch;
    const a = await kreaGenerateImage({ apiKey: 'K', fetchImpl: failed, prompt: 'x', sleep: async () => {} });
    assert.equal(a.ok, false);
    assert.equal(a.error, 'nsfw');
    const denied = (async () => json(401, { message: 'bad key' })) as unknown as typeof fetch;
    const b = await kreaGenerateImage({ apiKey: 'K', fetchImpl: denied, prompt: 'x' });
    assert.deepEqual([b.ok, b.httpStatus, b.error], [false, 401, 'bad key']);
    const slow = (async (_u: any, init: any) => (init?.method === 'POST' ? json(200, { job_id: 'j3' }) : json(200, { status: 'processing' }))) as unknown as typeof fetch;
    const c = await kreaGenerateImage({ apiKey: 'K', fetchImpl: slow, prompt: 'x', waitMs: 0, sleep: async () => {} });
    assert.deepEqual([c.ok, c.jobId, c.imageUrl], [true, 'j3', undefined]);
  });

  it('MiniMax : hôte de la région choisie uniquement', () => {
    assert.equal(minimaxBase(), 'https://api.minimax.io');
    assert.equal(minimaxBase('china'), 'https://api.minimaxi.com');
  });
});
