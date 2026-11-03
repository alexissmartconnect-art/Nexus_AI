// Crédit BYOK (chiffres fournisseur uniquement, cache par utilisateur) + économies vs référence payante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { getByokBalances, clearByokBalanceCache, type FetchLike } from '../server/credits/byokBalance';
import { computeSavings, usageRowsFromConversations, referenceCostEur, getReference, type UsageRow } from '../src/lib/savings';
import type { Conversation } from '../src/types';

const KEY = 'sk-test-SECRET-123';
const resp = (status: number, body: unknown, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
  json: async () => body,
});

function mockFetch(log: Array<{ url: string; auth?: string }>): FetchLike {
  return async (url, init) => {
    log.push({ url, auth: init?.headers?.Authorization });
    if (url.endsWith('/api/v1/key')) return resp(200, { data: { limit: 10, limit_remaining: 7.5, usage: 2.5, is_free_tier: false, free_model_daily_requests: 1000 } });
    if (url.endsWith('/api/v1/credits')) return resp(200, { data: { total_credits: 20, total_usage: 4.25 } });
    if (url.includes('deepseek')) return resp(401, { error: 'bad' });
    if (url.includes('groq')) return resp(200, {}, { 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-remaining-requests': '998', 'x-ratelimit-limit-tokens': '6000', 'x-ratelimit-remaining-tokens': '5990' });
    throw new Error('unexpected ' + url);
  };
}

test('BYOK : OpenRouter réel, DeepSeek refusé, Gemini non disponible, Groq seulement sur demande ; cache 5 min', async () => {
  clearByokBalanceCache();
  const log: Array<{ url: string; auth?: string }> = [];
  let t = 1_000_000;
  const keys = { openrouter: KEY, deepseek: KEY, gemini: KEY, groq: KEY, unknownprov: KEY };
  const r = await getByokBalances('u1', keys, { fetch: mockFetch(log), now: () => t });
  const by = Object.fromEntries(r.providers.map((p) => [p.provider, p]));
  assert.equal(by.openrouter.available, true);
  assert.deepEqual(by.openrouter.metrics.find((m) => m.label === 'Crédits restants'), { label: 'Crédits restants', value: 15.75, unit: 'USD', of: 20 });
  assert.equal(by.deepseek.available, false);
  assert.match(by.deepseek.note, /refusée/);
  assert.equal(by.gemini.available, false);
  assert.match(by.gemini.note, /non disponible via l'API/);
  assert.match(by.gemini.consoleUrl, /aistudio/);
  assert.equal(by.groq.available, false);
  assert.equal(by.groq.probeable, true);
  assert.equal(by.unknownprov, undefined);
  assert.ok(!log.some((l) => l.url.includes('groq')), 'aucun appel Groq sans demande');
  assert.ok(!JSON.stringify(r).includes(KEY), 'la clé n’est jamais renvoyée');

  const n = log.length;
  const again = await getByokBalances('u1', keys, { fetch: mockFetch(log), now: () => t + 60_000 });
  assert.equal(again.cached, true);
  assert.equal(log.length, n, 'cache utilisé');
  const other = await getByokBalances('u2', { openrouter: KEY }, { fetch: mockFetch(log), now: () => t + 60_000 });
  assert.equal(other.cached, false, 'cache propre à chaque utilisateur');

  const probed = await getByokBalances('u1', keys, { fetch: mockFetch(log), probeLimits: true, now: () => t + 61_000 });
  const groq = probed.providers.find((p) => p.provider === 'groq')!;
  assert.equal(groq.available, true);
  assert.deepEqual(groq.metrics[0], { label: 'Requêtes restantes (jour)', value: 998, unit: 'requêtes', of: 1000 });
  t += 10 * 60_000;
  const expired = await getByokBalances('u1', keys, { fetch: mockFetch(log), now: () => t });
  assert.equal(expired.cached, false);
});

test('économies : gratuit vs référence, agrégats jour/mois, coût inconnu ignoré', () => {
  const day1 = new Date(2026, 10, 2, 10).getTime();
  const day2 = new Date(2026, 10, 3, 10).getTime();
  const rows: UsageRow[] = [
    { at: day1, model: 'gemini-3.5-flash', tokensIn: 1_000_000, tokensOut: 0, actualEur: 0 },
    { at: day2, model: 'gemini-3.5-flash', tokensIn: 0, tokensOut: 1_000_000, actualEur: 0 },
    { at: day2, model: 'paid-x', tokensIn: 1_000_000, tokensOut: 0, actualEur: 0.05 },
    { at: day2, model: 'mystery', tokensIn: 10, tokensOut: 10, actualEur: undefined },
  ];
  const ref = getReference('gpt-4o-mini');
  assert.equal(referenceCostEur(ref, 1_000_000, 1_000_000, 1), 0.75);
  const rep = computeSavings(rows, { referenceId: 'gpt-4o-mini', period: 'jour', usdToEur: 1 });
  assert.equal(rep.calls, 3);
  assert.equal(rep.skippedUnknownCost, 1);
  assert.ok(Math.abs(rep.totalReferenceEur - 0.9) < 1e-9);
  assert.ok(Math.abs(rep.totalSavedEur - 0.85) < 1e-9);
  assert.equal(rep.buckets.length, 2);
  assert.equal(rep.byModel[0].model, 'gemini-3.5-flash');
  assert.equal(rep.byModel[0].free, true);
  assert.equal(computeSavings(rows, { referenceId: 'gpt-4o-mini', period: 'mois', usdToEur: 1 }).buckets.length, 1);
  assert.equal(computeSavings(rows, { referenceId: 'nope', period: 'jour' }).reference.id, 'gpt-4o-mini');
});

test('usageRowsFromConversations : date depuis l’id du message, appels gratuits inclus', () => {
  const at = new Date(2026, 10, 3, 9).getTime();
  const conv = { id: 'c', title: '', model: '', created: '2026-01-01T00:00:00Z', profileId: 'p', messages: [
    { id: 'u', role: 'user', content: 'hi' },
    { id: `msg_${at}_resp`, role: 'assistant', content: 'ok', model: 'gemini-3.5-flash', provider: 'gemini', usage: { promptTokens: 100, candidatesTokens: 50 } },
    { id: 'x', role: 'assistant', content: 'sans usage', model: 'm' },
  ] } as unknown as Conversation;
  const rows = usageRowsFromConversations([conv]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].at, at);
  assert.equal(rows[0].actualEur, 0);
});

async function setupDom() {
  const dom = new JSDOM('<html><body><div id="app"></div></body></html>', { url: 'https://nexus.example' });
  const keys = ['window', 'document', 'localStorage', 'navigator', 'HTMLElement', 'Event', 'IS_REACT_ACT_ENVIRONMENT'];
  const prev = keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  const vals: Record<string, unknown> = { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, navigator: dom.window.navigator, HTMLElement: dom.window.HTMLElement, Event: dom.window.Event, IS_REACT_ACT_ENVIRONMENT: true };
  for (const k of keys) Object.defineProperty(globalThis, k, { value: vals[k], writable: true, configurable: true });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app')!);
  return { root, restore: () => { act(() => root.unmount()); for (const [k, d] of prev) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k]; } };
}

test('UI : crédit BYOK affiché / « non disponible via l’API » ; économies avec changement de référence persistant', async () => {
  const { root, restore } = await setupDom();
  const { ByokCreditsCard } = await import('../src/components/ByokCreditsCard');
  const { SavingsCard } = await import('../src/components/SavingsCard');
  const urls: string[] = [];
  const fakeFetch = (async (u: string) => {
    urls.push(u);
    return { ok: true, json: async () => ({ ok: true, data: { generatedAt: new Date().toISOString(), cached: false, providers: [
      { provider: 'openrouter', name: 'OpenRouter', available: true, kind: 'balance', metrics: [{ label: 'Crédits restants', value: 15.75, unit: 'USD', of: 20 }], note: 'x', consoleUrl: 'https://openrouter.ai', checkedAt: '' },
      { provider: 'gemini', name: 'Google Gemini', available: false, kind: 'none', metrics: [], note: 'y', consoleUrl: 'https://aistudio.google.com', checkedAt: '' },
    ] } }) };
  }) as unknown as typeof fetch;
  const at = new Date(2026, 10, 3, 9).getTime();
  const conv = { id: 'c', title: '', model: '', created: '', profileId: 'p', messages: [
    { id: `msg_${at}_resp`, role: 'assistant', content: 'ok', model: 'gemini-3.5-flash', provider: 'gemini', usage: { promptTokens: 1_000_000, candidatesTokens: 0, estimatedCostEur: 0 } },
  ] } as unknown as Conversation;
  try {
    await act(async () => root.render(<div><ByokCreditsCard uid="u1" fetchImpl={fakeFetch} /><SavingsCard conversations={[conv]} /></div>));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const txt = document.body.textContent || '';
    assert.equal(urls[0], '/api/credits/byok');
    assert.match(txt, /15,75 \/ 20 \$/);
    assert.match(txt, /non disponible via l'API/);
    const before = document.querySelector('[data-testid="savings-total"]')!.textContent;
    const sel = document.querySelector('select[aria-label="Modèle de référence"]') as HTMLSelectElement;
    await act(async () => { sel.value = 'gemini-3.5-flash'; sel.dispatchEvent(new window.Event('change', { bubbles: true })); });
    const after = document.querySelector('[data-testid="savings-total"]')!.textContent;
    assert.notEqual(before, after);
    assert.equal(localStorage.getItem('nexus_savings_reference_model'), 'gemini-3.5-flash');
  } finally {
    restore();
  }
});

test('route /api/credits/byok : 401 sans connexion, toujours no-store, aucune clé renvoyée', async () => {
  const { createByokCreditsHandler } = await import('../server/credits/byokBalance');
  clearByokBalanceCache();
  const mk = () => { const r: any = { headers: {} as Record<string, string>, code: 200, body: undefined as any };
    r.setHeader = (k: string, v: string) => { r.headers[k.toLowerCase()] = v; }; r.status = (c: number) => { r.code = c; return r; }; r.json = (b: unknown) => { r.body = b; return r; }; return r; };
  const h = createByokCreditsHandler({ resolveUid: async () => null, getKeys: () => ({ openrouter: KEY }), fetch: mockFetch([]) });
  const r1 = mk(); await h({ query: {} }, r1);
  assert.equal(r1.code, 401); assert.equal(r1.headers['cache-control'], 'no-store');
  const h2 = createByokCreditsHandler({ resolveUid: async () => 'u9', getKeys: () => ({ openrouter: KEY }), fetch: mockFetch([]) });
  const r2 = mk(); await h2({ query: {} }, r2);
  assert.equal(r2.code, 200); assert.equal(r2.headers['cache-control'], 'no-store'); assert.equal(r2.body.ok, true);
  assert.ok(!JSON.stringify(r2.body).includes(KEY));
});
