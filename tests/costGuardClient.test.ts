import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { askCostConfirmation, CostRefusedError, installPaidTextConfirmFetch, setCostPrompter, type CostQuote } from '../src/lib/costGuardClient';

const quote = (over: Partial<CostQuote> = {}): CostQuote => ({
  modelId: 'agnes:agnes-video-2.5', kind: 'video', label: 'Agnes Video 2.5', free: false,
  estimate: { eur: 0.12, approx: false } as any, caps: { perGenerationEur: 1, perDayEur: 3 }, spentTodayEur: 0, remainingTodayEur: 3,
  allowed: true, message: 'Cette génération est payante : ≈ 0,12 €. Continuer ?', ...over,
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('client garde-fou de coût', () => {
  afterEach(() => setCostPrompter(null));

  it('gratuit : aucune alerte, aucun jeton demandé', async () => {
    let prompted = false; setCostPrompter(async () => { prompted = true; return { proceed: true }; });
    const urls: string[] = [];
    const f = (async (u: any) => { urls.push(String(u)); return json(200, quote({ free: true })); }) as typeof fetch;
    const r = await askCostConfirmation({ modelId: 'agnes:agnes-video-2.5-flash', seconds: 5 }, f);
    assert.equal(r.token, undefined);
    assert.equal(prompted, false);
    assert.deepEqual(urls, ['/api/cost/quote']);
  });

  it('payant : alerte, puis jeton seulement après « Continuer »', async () => {
    let shown = ''; setCostPrompter(async (p) => { shown = p.quote.message; return { proceed: true }; });
    const urls: string[] = [];
    const f = (async (u: any) => { urls.push(String(u)); return String(u).endsWith('/quote') ? json(200, quote()) : json(200, { token: 'tok-1', quote: quote() }); }) as typeof fetch;
    const r = await askCostConfirmation({ modelId: 'agnes:agnes-video-2.5', seconds: 5 }, f);
    assert.match(shown, /Continuer \?/);
    assert.equal(r.token, 'tok-1');
    assert.deepEqual(urls, ['/api/cost/quote', '/api/cost/confirm']);
  });

  it('Annuler : CostRefusedError, aucune confirmation envoyée', async () => {
    setCostPrompter(async () => ({ proceed: false }));
    const urls: string[] = [];
    const f = (async (u: any) => { urls.push(String(u)); return json(200, quote()); }) as typeof fetch;
    await assert.rejects(askCostConfirmation({ modelId: 'agnes:agnes-video-2.5', seconds: 5 }, f), CostRefusedError);
    assert.deepEqual(urls, ['/api/cost/quote']);
  });

  it('sans fenêtre de confirmation disponible : refus explicite, jamais de jeton', async () => {
    const f = (async () => json(200, quote())) as typeof fetch;
    await assert.rejects(askCostConfirmation({ modelId: 'agnes:agnes-video-2.5', seconds: 5 }, f), /rien n’a été lancé/);
  });

  it('payant désactivé : les plafonds choisis sont enregistrés avant la confirmation', async () => {
    setCostPrompter(async () => ({ proceed: true, caps: { perGenerationEur: 0.5, perDayEur: 2 } }));
    const calls: string[] = [];
    let capsSaved = false;
    const f = (async (u: any, init?: any) => {
      calls.push(String(u));
      if (String(u).endsWith('/caps')) { capsSaved = true; return json(200, {}); }
      if (String(u).endsWith('/quote')) return json(200, capsSaved ? quote() : quote({ allowed: false, blocked: { code: 'PAID_DISABLED', message: 'désactivé' } }));
      return json(200, { token: 'tok-2' });
    }) as typeof fetch;
    const r = await askCostConfirmation({ modelId: 'agnes:agnes-video-2.5', seconds: 5 }, f);
    assert.equal(r.token, 'tok-2');
    assert.deepEqual(calls, ['/api/cost/quote', '/api/cost/caps', '/api/cost/quote', '/api/cost/confirm']);
  });
});

describe('interception 402 texte payant (/api/ai/run)', () => {
  const g = globalThis as any;
  let saved: any;
  beforeEach(() => { saved = { window: g.window }; });
  afterEach(() => { g.window = saved.window; setCostPrompter(null); });

  function setup(handler: (url: string, init: any) => Response) {
    const seen: any[] = [];
    g.window = { fetch: async (u: any, init: any) => { seen.push({ u: String(u), init }); return handler(String(u), init); } };
    g.window.fetch.bind = (x: any) => g.window.fetch;
    installPaidTextConfirmFetch();
    return seen;
  }
  const refusal = (token?: string) => json(402, { code: 'PAID_CONFIRMATION_REQUIRED', error: 'payant', paid: { quote: quote(), code: 'CONFIRMATION_REQUIRED', ...(token ? { confirmToken: token } : {}) } });

  it('Continuer : la même requête est rejouée avec paidConfirmToken', async () => {
    setCostPrompter(async () => ({ proceed: true }));
    let n = 0;
    const seen = setup((_u, init) => (++n === 1 ? refusal('tok-text') : json(200, { ok: true, got: JSON.parse(init.body) })));
    const res = await g.window.fetch('/api/ai/run', { method: 'POST', body: JSON.stringify({ messages: [] }) });
    assert.equal(res.status, 200);
    assert.equal(seen.length, 2);
    assert.equal(JSON.parse(seen[1].init.body).paidConfirmToken, 'tok-text');
  });

  it('Annuler : le 402 explicite remonte, aucune seconde requête', async () => {
    setCostPrompter(async () => ({ proceed: false }));
    const seen = setup(() => refusal('tok-text'));
    const res = await g.window.fetch('/api/ai/run', { method: 'POST', body: JSON.stringify({ messages: [] }) });
    assert.equal(res.status, 402);
    assert.equal(seen.length, 1);
  });

  it('autres routes et autres statuts : jamais interceptés', async () => {
    setCostPrompter(async () => { throw new Error('ne doit pas être appelé'); });
    const seen = setup(() => refusal('t'));
    const res = await g.window.fetch('/api/other', { method: 'POST', body: '{}' });
    assert.equal(res.status, 402);
    assert.equal(seen.length, 1);
  });
});
