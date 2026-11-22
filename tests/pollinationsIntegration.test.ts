import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { checkPollinationsKey, generatePollinationsImage, PollinationsImageError } from '../server/ai/pollinations';
import { normalizeVaultProviderId } from '../src/lib/vaultProvider';
import { generateHoloImage } from '../src/lib/holospin/generation';

const key = 'sk_fictif_pour_test_uniquement';
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(128, 1)]);
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

describe('Pollinations : clé et image, aucune connexion réelle', () => {
  it('conserve le fournisseur et vérifie la clé via /account/key, pas le catalogue public', async () => {
    assert.equal(normalizeVaultProviderId('Pollinations', 'sk-or-exemple'), 'pollinations');
    let calls = 0;
    const fetchImpl: typeof fetch = async (url, init) => {
      calls++;
      assert.equal(String(url), 'https://gen.pollinations.ai/account/key');
      assert.equal((init?.headers as Record<string, string>).Authorization, `Bearer ${key}`);
      assert.equal(init?.redirect, 'error');
      return json({ valid: true, type: 'secret', name: key });
    };
    const result = await checkPollinationsKey(key, fetchImpl);
    assert.equal(result.status, 'valid');
    assert.match(result.message!, /solde et génération non vérifiés/);
    assert.ok(!JSON.stringify(result).includes(key));
    assert.equal((await checkPollinationsKey('pk_test', fetchImpl)).status, 'invalid');
    assert.equal(calls, 1);
  });
  it('ne confond pas panne, permissions, budget ou réponse publique avec une clé valide', async () => {
    for (const [response, expected] of [[json({}, 401), 'invalid'], [json({}, 403), 'unreachable'], [json({}, 402), 'unreachable'], [json({ valid: false, type: 'secret' }), 'invalid'], [json({ data: [] }), 'unreachable']] as const) {
      const result = await checkPollinationsKey(key, async () => response);
      assert.equal(result.status, expected);
      assert.ok(!JSON.stringify(result).includes(key));
    }
    assert.equal((await checkPollinationsKey(key, async () => { throw Error(key); })).status, 'unreachable');
  });
  it('génère avec la clé en en-tête, sans envoi de photo ni reprise', async () => {
    let calls = 0;
    const out = await generatePollinationsImage({ key, prompt: 'robot rouge', width: 720, height: 1280, fetchImpl: async (url, init) => {
      calls++;
      assert.equal(String(url), 'https://gen.pollinations.ai/v1/images/generations');
      assert.equal((init?.headers as Record<string, string>).Authorization, `Bearer ${key}`);
      assert.equal(init?.redirect, 'error');
      assert.equal(JSON.parse(String(init?.body)).model, 'black-forest-labs/flux.1-schnell');
      assert.doesNotMatch(String(url), /sk_/);
      return json({ data: [{ b64_json: png.toString('base64') }] });
    } });
    assert.equal(calls, 1);
    assert.match(out.image, /^data:image\/png;base64,/);
  });
  it('envoie la référence en multipart au modèle de retouche, sans URL extérieure', async () => {
    const out = await generatePollinationsImage({ key, prompt: 'habits rouges', width: 1024, height: 1024, reference: `data:image/png;base64,${png.toString('base64')}`, fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://gen.pollinations.ai/v1/images/edits');
      const form = init?.body as FormData;
      assert.equal(form.get('model'), 'openai/gpt-image-1-mini');
      assert.equal(form.get('prompt'), 'habits rouges');
      assert.equal((form.get('image') as Blob).type, 'image/png');
      assert.deepEqual(Buffer.from(await (form.get('image') as Blob).arrayBuffer()), png);
      return json({ data: [{ b64_json: png.toString('base64') }] });
    } });
    assert.equal(out.model, 'openai/gpt-image-1-mini');
    await assert.rejects(generatePollinationsImage({ key, prompt: 'x', width: 1, height: 1, reference: 'https://evil.example/x', fetchImpl: async () => { throw Error('appel interdit'); } }), PollinationsImageError);
  });
  it('un délai ou un rejet ne relance jamais automatiquement et ne révèle pas la clé', async () => {
    let calls = 0;
    await assert.rejects(generatePollinationsImage({ key, prompt: 'x', width: 1, height: 1, fetchImpl: async () => { calls++; throw Error(key); } }), (e: any) => !e.message.includes(key) && /facturée/.test(e.message));
    assert.equal(calls, 1);
    await assert.rejects(generatePollinationsImage({ key, prompt: 'x', width: 1, height: 1, fetchImpl: async () => json({ error: key }, 402) }), (e: any) => e.status === 402 && !e.message.includes(key));
  });
  it('HoloSpin exige le consentement et transmet sa propre clé et la référence', async () => {
    const keys = [{ id: 'p', provider: 'pollinations' as const, key, service: 'Pollinations', date: '' }];
    let calls = 0;
    const fetcher: typeof fetch = async (_url, init) => { calls++; const body = JSON.parse(String(init?.body));
      assert.equal(body.engine, 'pollinations'); assert.equal(body.pollinationsCostConsent, true); assert.equal(body.pollinationsApiKey, key);
      assert.deepEqual(body.images, ['data:image/png;base64,AA']);
      return json({ ok: true, imageUrl: 'data:image/png;base64,AA' });
    };
    const opts = { prompt: 'robes rouges', aspectRatio: '1:1', imageProvider: 'pollinations' as const, reference: 'data:image/png;base64,AA', keys, signal: new AbortController().signal, fetcher };
    await assert.rejects(generateHoloImage(opts), /frais possibles/);
    assert.equal(calls, 0);
    await generateHoloImage({ ...opts, pollinationsConsent: true });
    assert.equal(calls, 1);
    const masked = [{ ...keys[0], key: 'sk_••••1234' }];
    await generateHoloImage({ ...opts, keys: masked, pollinationsConsent: true, fetcher: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.pollinationsApiKey, undefined, 'le serveur doit utiliser la vraie clé du coffre');
      return json({ ok: true, imageUrl: 'data:image/png;base64,AA' });
    } });
  });
});
