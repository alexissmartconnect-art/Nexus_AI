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

import { groundContactDetails, normalizeLocalPlan, CONTACT_PLACEHOLDERS, buildLocalProSite } from '../src/components/webStudio/localProSite';
import { planSystemPrompt } from '../src/components/webStudio/webStudioSimpleGenerator';
import { redactText, classifyFindings, openRouterProviderFilter } from '../server/ai/policy';

test.describe('Sites : coordonnées jamais inventées', () => {
  const plan = normalizeLocalPlan({ businessName: 'Test', phone: '05 56 12 34 56', email: 'contact@test.fr', street: '3 rue des Lilas', postalCode: '33000', siret: '123 456 789 00012' });
  test.it('coordonnées absentes du brief → marqueurs à compléter, sans lien tel:/mailto: factice', () => {
    const g = groundContactDetails(plan, 'Coiffeuse à Bordeaux');
    assert.equal(g.phone, CONTACT_PLACEHOLDERS.phone);
    assert.equal(g.email, CONTACT_PLACEHOLDERS.email);
    assert.equal(g.street, CONTACT_PLACEHOLDERS.street);
    assert.equal(g.siret, CONTACT_PLACEHOLDERS.siret);
    const html = Object.values(buildLocalProSite(g) as any).map((f: any) => (typeof f === 'string' ? f : f?.content ?? '')).join('\n');
    assert.ok(!/tel:\+?\d/.test(html) && !/mailto:[^"?]*@/.test(html));
  });
  test.it('coordonnées fournies (PDF/photo/brief) → conservées', () => {
    const g = groundContactDetails(plan, 'Tél. 05.56.12.34.56 — contact@test.fr — 3 rue des Lilas 33000 Bordeaux — SIRET 12345678900012');
    assert.equal(g.phone, '05 56 12 34 56'); assert.equal(g.email, 'contact@test.fr'); assert.equal(g.street, '3 rue des Lilas'); assert.equal(g.postalCode, '33000'); assert.equal(g.siret, '123 456 789 00012');
  });
  test.it("le prompt système du plan n'est plus classé « secret » (faux positif carte/e-mail)", () => {
    assert.equal(classifyFindings(redactText(planSystemPrompt('local', false)).findings), 'public');
  });
});

test.describe('OpenRouter : exception ZDR limitée aux modèles :free sur contenu public', () => {
  test.it('règles', () => {
    assert.equal(openRouterProviderFilter(['nvidia/x:free'], { zeroRetention: true, level: 'public' }), undefined);
    assert.equal(openRouterProviderFilter(['openrouter/free'], { zeroRetention: true, level: 'public' }), undefined);
    assert.deepEqual(openRouterProviderFilter(['nvidia/x:free'], { zeroRetention: true, level: 'personal' }), { data_collection: 'deny', zdr: true });
    assert.deepEqual(openRouterProviderFilter(['nvidia/x:free', 'openai/gpt-4o'], { zeroRetention: true, level: 'public' }), { data_collection: 'deny', zdr: true });
    assert.deepEqual(openRouterProviderFilter(['openai/gpt-4o'], { zeroRetention: true, level: 'public' }), { data_collection: 'deny', zdr: true });
  });
});
