import test from 'node:test';
import assert from 'node:assert/strict';
import { requestHasMedia, withPdfText } from '../server/ai/chatMedia';
import { cooldownPlan } from '../server/ai/freeTier';
import { AiProviderError } from '../server/ai/types';

test('PDF avec texte : recopié dans le message, lisible par un modèle texte', async () => {
  const msgs = [{ role: 'user' as const, content: 'Résume', media: [{ mimeType: 'application/pdf', data: 'AAAA', name: 'a.pdf' }] }];
  const out = await withPdfText(msgs, async () => 'Boulangerie Le Fournil, Lyon, 7h-19h30');
  assert.match(out[0].content, /Contenu du PDF joint « a\.pdf »[\s\S]*Fournil/);
  assert.equal(requestHasMedia(out).pdfNeedsNative, false);
});

test('PDF scanné (sans texte) : lecture PDF native exigée', async () => {
  const msgs = [{ role: 'user' as const, content: 'Résume', media: [{ mimeType: 'application/pdf', data: 'AAAA' }] }];
  const out = await withPdfText(msgs, async () => '');
  assert.equal(out[0].content, 'Résume');
  assert.equal(requestHasMedia(out).pdfNeedsNative, true);
});

test('Gemini 429 quota : pause du modèle seulement, pas de tout le compte', () => {
  const err = new AiProviderError('gemini', 'credit', 'gemini : crédit épuisé (HTTP 429).', { status: 429 });
  assert.equal(cooldownPlan(err, {})?.scope, 'model');
  const paid = new AiProviderError('openai', 'credit', 'openai : crédit épuisé (HTTP 402).', { status: 402 });
  assert.equal(cooldownPlan(paid, {})?.scope, 'account');
});
