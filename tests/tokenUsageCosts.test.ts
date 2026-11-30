/**
 * Jetons consommés : uniquement ceux renvoyés par le fournisseur (usageMetadata Gemini, usage OpenAI-compatible),
 * réflexion comptée au tarif de sortie, « non communiqué » sinon. Coût au tarif payant officiel Gemini (30/11/2026).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { run as runGemini } from '../server/ai/adapters/gemini';
import { formatExpenseTokens } from '../src/lib/expenseTokens';
import { geminiPaidCostUsd, geminiVideoCostUsd, GEMINI_PAID_TOKEN_PRICES } from '../src/lib/geminiOfficialPricing';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ctx = (fetchImpl: typeof fetch): any => ({ apiKey: 'K', fetchImpl, timeoutMs: 5000, maxAttempts: 1, decision: { level: 'public', zeroRetention: false } });

describe('usageMetadata Gemini', () => {
  it('generateContent : thoughtsTokenCount compté en sortie et transmis à part', async () => {
    const impl = (async () => json(200, {
      candidates: [{ content: { parts: [{ text: 'Bonjour' }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4, thoughtsTokenCount: 6, totalTokenCount: 20 },
    })) as unknown as typeof fetch;
    const out = await runGemini({ provider: 'gemini', model: 'gemini-3.8-flash', messages: [{ role: 'user', content: 'x', media: [{ mimeType: 'image/png', data: 'AA==' }] }] } as any, ctx(impl));
    assert.deepEqual(out.usage, { promptTokens: 10, completionTokens: 10, thoughtsTokens: 6, totalTokens: 20, measured: true });
  });

  it('sans usageMetadata : measured=false (aucune valeur inventée)', async () => {
    const impl = (async () => json(200, { candidates: [{ content: { parts: [{ text: 'ok' }] } }] })) as unknown as typeof fetch;
    const out = await runGemini({ provider: 'gemini', model: 'gemini-3.8-flash', webSearch: true, messages: [{ role: 'user', content: 'x' }] } as any, ctx(impl));
    assert.equal(out.usage.measured, false);
    assert.equal(out.usage.thoughtsTokens, undefined);
  });

  it('404 « no longer available » : une nouvelle tentative avec le modèle recommandé par Google', async () => {
    const seen: string[] = [];
    const impl = (async (url: any, init: any) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      const model = body.model ?? decodeURIComponent(String(url).match(/models\/([^:]+):/)?.[1] ?? '');
      seen.push(model);
      if (model === 'gemini-9.0-flash') return json(404, { error: { message: 'This model models/gemini-9.0-flash is no longer available to new users. Please update your code to use models/gemini-9.8-flash for the latest features.' } });
      return json(200, { output_text: 'ok', usage: { total_input_tokens: 1, total_output_tokens: 1, total_tokens: 2 } });
    }) as unknown as typeof fetch;
    const out = await runGemini({ provider: 'gemini', model: 'gemini-9.0-flash', messages: [{ role: 'user', content: 'x' }] } as any, ctx(impl));
    assert.equal(out.model, 'gemini-9.8-flash');
    assert.equal(seen.filter((m) => m === 'gemini-9.8-flash').length, 1);
  });
});

describe('journal Coûts : affichage des jetons', () => {
  const base = { id: 1, date: '30/11/2026', amount: 0, desc: 'Appel', model: 'gemini-3.8-flash' };
  it('détail entrée / sortie / réflexion et coût officiel', () => {
    const line = formatExpenseTokens({ ...base, tokens: 20, tokensIn: 10, tokensOut: 10, tokensThoughts: 6, tokensReported: true, officialCostEur: 0.0000414 });
    assert.match(line, /20 tokens/);
    assert.match(line, /entrée 10 · sortie 10 · dont réflexion 6/);
    assert.match(line, /tarif payant officiel/);
  });
  it('« tokens non communiqués » quand le fournisseur ne renvoie rien', () => {
    assert.equal(formatExpenseTokens({ ...base, tokensReported: false }), '• tokens non communiqués');
  });
});

describe('grille officielle Gemini (palier payant, 30/11/2026)', () => {
  it('jetons → USD, réflexion au tarif de sortie', () => {
    assert.equal(geminiPaidCostUsd('gemini-3.8-flash', { promptTokens: 1_000_000, completionTokens: 1_000_000 }), 0.75 + 3.75);
    assert.equal(geminiPaidCostUsd('gemini-3.1-pro-preview', { promptTokens: 1_000_000, completionTokens: 0 }), 2);
    assert.equal(geminiPaidCostUsd('modele-inconnu', { promptTokens: 1, completionTokens: 1 }), null);
    assert.equal(geminiPaidCostUsd('gemini-3.8-flash', { promptTokens: undefined, completionTokens: 1 }), null);
    assert.ok(GEMINI_PAID_TOKEN_PRICES['gemini-3.5-flash-lite']);
  });
  it('vidéo Omni Flash : jetons/s publiés × 12 $/M (exact), rien pour Veo (arrêté dans l\'API Gemini)', () => {
    assert.equal(geminiVideoCostUsd('gemini-omni-1.2-flash', 10), 0.695); // 5 792 × 10 × 12 / 1e6
    assert.equal(geminiVideoCostUsd('gemini-omni-1.2-flash', 8, '1080p'), 0.834); // 8 688 × 8 × 12 / 1e6
    assert.equal(geminiVideoCostUsd('gemini:gemini-omni-1.2-flash', 8, '720P'), 0.556);
    assert.equal(geminiVideoCostUsd('gemini-omni-1.2-flash', 8, '480p'), null);
    assert.equal(geminiVideoCostUsd('modele-video-inconnu', 8), null);
    assert.equal(geminiVideoCostUsd('veo-3.1-generate-preview', 8), null);
  });
});
