import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ApiKeyRecord } from '../src/types';
import { generateHoloImage, holoKey, holoTextKeys, HoloVideoFailedError, pollHoloVideo, startHoloVideo, uploadHoloReference } from '../src/lib/holospin/generation';

const keys: ApiKeyRecord[] = [
  { id: 'a', provider: 'agnes', service: 'Agnes', key: 'agnes-test-key', date: '' },
  { id: 'g', provider: 'google', service: 'Google', key: 'google-test-key', date: '' },
  { id: 'q', provider: 'qwen', service: 'Qwen', key: 'qwen-test-key', date: '' },
  { id: 'or', provider: 'openrouter', service: 'OpenRouter', key: 'openrouter-test-key', date: '' },
];
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

describe('HoloSpin : intégration des studios', () => {
  it('transmet seulement les clés du compte courant au routeur texte', () => {
    assert.equal(holoKey(keys, 'gemini'), 'google-test-key');
    assert.deepEqual(holoTextKeys(keys), { openrouter: 'openrouter-test-key', gemini: 'google-test-key', qwen: 'qwen-test-key', agnes: 'agnes-test-key' });
    assert.deepEqual(holoTextKeys([]), {});
  });
  it('transmet prompt, format, photo et clés au même endpoint image que le Studio', async () => {
    let body: any; let headers: any;
    const fetcher: typeof fetch = async (url, init) => {
      assert.equal(url, '/api/media/generate-image'); body = JSON.parse(String(init?.body)); headers = init?.headers;
      return json({ ok: true, imageUrl: 'https://cdn.example/image.png', proxyUrl: '/api/media/image-proxy?signed=yes', creditInfo: 'Agnes' });
    };
    const result = await generateHoloImage({ prompt: 'robot', aspectRatio: '9:16', reference: 'data:image/jpeg;base64,AAA', keys, signal: new AbortController().signal, fetcher });
    assert.equal(body.prompt, 'robot'); assert.equal(body.aspectRatio, '9:16');
    assert.deepEqual(body.images, ['data:image/jpeg;base64,AAA']); assert.equal(body.engine, 'auto');
    assert.equal(body.customApiKey, 'agnes-test-key'); assert.equal(body.openrouterApiKey, 'openrouter-test-key'); assert.equal(headers['x-gemini-api-key'], 'google-test-key');
    assert.equal(result.url, '/api/media/image-proxy?signed=yes');
  });
  it('renvoie une erreur image authentique, sans faux média', async () => {
    await assert.rejects(generateHoloImage({ prompt: 'x', aspectRatio: '1:1', keys: [], signal: new AbortController().signal,
      fetcher: async () => json({ ok: false, error: 'Clé absente' }, 400) }), /Clé absente/);
  });
  it('envoie la référence au stockage temporaire puis démarre une seule tâche vidéo', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return String(url).endsWith('reference-image') ? json({ ok: true, path: '/api/media/reference-image/abcdefghijklmnopqrstuv' }) : json({ ok: true, taskId: 'job-42', creditInfo: 'Agnes' });
    };
    const signal = new AbortController().signal;
    const ref = await uploadHoloReference('data:image/jpeg;base64,AAA', signal, 'https://nexus.example', fetcher);
    const started = await startHoloVideo({ prompt: 'robot', aspectRatio: '1:1', model: 'agnes-video-2.5', seconds: 5,
      key: 'agnes-test-key', referenceUrl: ref, costConfirmToken: 'cost-token', signal, fetcher });
    assert.equal(calls.length, 2);
    const body = JSON.parse(String(calls[1].init?.body));
    assert.equal(body.customApiKey, 'agnes-test-key'); assert.equal(body.mode, 'reference');
    assert.deepEqual(body.images, ['https://nexus.example/api/media/reference-image/abcdefghijklmnopqrstuv']);
    assert.equal(body.costConfirmToken, 'cost-token'); assert.equal(started.job?.id, 'job-42');
    assert.ok(!JSON.stringify(started.job).includes('agnes-test-key'), 'clé non persistée dans la tâche');
  });
  it('suit le même identifiant et la même clé jusqu’au résultat', async () => {
    const urls: string[] = [];
    const job = { id: 'job/42', model: 'agnes-video-2.5-flash', prompt: 'x', aspectRatio: '1:1' };
    const fetcher: typeof fetch = async (url, init) => {
      urls.push(String(url)); assert.equal((init?.headers as Record<string, string>)['x-api-key'], 'agnes-test-key');
      return urls.length === 1 ? json({ ok: true, status: 'processing' }) : json({ ok: true, status: 'completed', videoUrl: 'https://cdn.example/video.mp4' });
    };
    const out = await pollHoloVideo({ job, key: 'agnes-test-key', signal: new AbortController().signal, fetcher, intervalMs: 1 });
    assert.equal(out, 'https://cdn.example/video.mp4'); assert.equal(urls.length, 2);
    assert.match(urls[0], /video_id=job%2F42&model=agnes-video-2.5-flash/);
  });
  it('distingue échec définitif, erreur réseau et arrêt sans recréer de tâche', async () => {
    const job = { id: '42', model: 'agnes-video-2.5-flash', prompt: 'x', aspectRatio: '1:1' };
    await assert.rejects(pollHoloVideo({ job, key: '', signal: new AbortController().signal, fetcher: async () => json({ ok: true, status: 'failed', error: 'Fournisseur indisponible' }) }), HoloVideoFailedError);
    let calls = 0;
    await assert.rejects(startHoloVideo({ prompt: 'x', aspectRatio: '1:1', model: job.model, seconds: 5, key: '', signal: new AbortController().signal,
      fetcher: async () => { calls++; throw new Error('réseau'); } }), /vérifie ton compte Agnes/);
    assert.equal(calls, 1);
    const ctrl = new AbortController(); ctrl.abort();
    await assert.rejects(pollHoloVideo({ job, key: '', signal: ctrl.signal }), { name: 'AbortError' });
  });
  it('refuse les chemins de référence inattendus', async () => {
    await assert.rejects(uploadHoloReference('x', new AbortController().signal, 'https://nexus.example', async () => json({ ok: true, path: 'https://evil.example/' })), /photo impossible/);
  });
});

it('clé image OpenRouter locale : prioritaire sur le coffre, sans utiliser une clé serveur étrangère', async () => {
  const { resolveImageKeys } = await import('../server/ai/imageKeys');
  const result = resolveImageKeys({ accountKeys: { openrouter: 'account-key' }, accountSettings: {}, body: { openrouterApiKey: 'local-key' }, serverKeys: { openrouter: 'server-key' }, isAdmin: false, env: {} });
  assert.equal(result.openrouterKey, 'local-key');
  assert.equal(resolveImageKeys({ accountKeys: {}, accountSettings: {}, body: {}, serverKeys: { openrouter: 'server-key' }, isAdmin: false, env: {} }).openrouterKey, undefined);
});
