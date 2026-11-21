import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runOrchestrated, defaultModelFor } from '../server/ai/orchestrator';
import { parseRunBody } from '../server/ai/routes';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';
import type { ProviderId } from '../server/ai/types';
import {
  currentDateContext,
  isDateTimeQuestion,
  isTimeSensitivePrompt,
  needsLiveSearch,
  safeTimeZone,
} from '../src/lib/liveFreshness';

// Samedi 21 novembre 2026, 15:40 à Paris (14:40 UTC).
const NOW = Date.UTC(2026, 10, 21, 14, 40, 0);
const ISO = '2026-11-21';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function deps(fetchImpl: typeof fetch, env: Record<string, string> = { AI_ZDR_MODE: 'client' }) {
  CircuitBreaker.reset();
  resetSharedAiState();
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl,
    timeoutMs: 3000,
    maxAttempts: 1,
    serverKeys: {},
    cloudflareAccountId: 'acc-test',
    now: () => NOW,
    env: env as unknown as NodeJS.ProcessEnv,
  } as never;
}

/** Réponse au format du fournisseur (OpenAI-compatible par défaut). */
function replyFor(url: string, text: string): Response {
  if (/generativelanguage/.test(url)) return json({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3, totalTokenCount: 8 } });
  if (/anthropic/.test(url)) return json({ content: [{ type: 'text', text }], model: 'claude', usage: { input_tokens: 5, output_tokens: 3 } });
  if (/cloudflare/.test(url) && !/v1\/chat/.test(url)) return json({ success: true, result: { response: text, usage: { prompt_tokens: 5, completion_tokens: 3 } } });
  return json({ choices: [{ message: { role: 'assistant', content: text } }], model: 'm', usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 } });
}

describe('Fraîcheur : date et heure injectées', () => {
  it('le contexte donne le jour, la date ISO, l’heure et le fuseau (Paris par défaut)', () => {
    const ctx = currentDateContext(NOW);
    assert.match(ctx, /samedi 21 novembre 2026/);
    assert.match(ctx, new RegExp(ISO));
    assert.match(ctx, /15:40/);
    assert.match(ctx, /Europe\/Paris/);
  });

  it('respecte le fuseau de l’utilisateur et refuse un fuseau invalide', () => {
    assert.match(currentDateContext(NOW, 'America/New_York'), /09:40.*America\/New_York/);
    assert.equal(safeTimeZone('Pas/UnFuseau'), 'Europe/Paris');
    assert.equal(safeTimeZone('"; drop'), 'Europe/Paris');
    assert.equal(safeTimeZone(undefined), 'Europe/Paris');
  });

  const providers: ProviderId[] = ['gemini', 'groq', 'openrouter', 'mistral', 'openai', 'anthropic', 'deepseek', 'qwen', 'agnes', 'cloudflare', 'ifm', 'zai'];
  for (const provider of providers) {
    it(`la date du jour est dans la requête envoyée à ${provider}`, async () => {
      const bodies: string[] = [];
      const fetchImpl = (async (url: string, init: any) => {
        if ((init?.method || 'GET') !== 'POST') return json({ data: [] });
        bodies.push(String(init.body));
        return replyFor(String(url), 'Réponse de test');
      }) as unknown as typeof fetch;
      await runOrchestrated(
        { messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:fresh', provider, model: defaultModelFor(provider), pinnedOnly: true, apiKeys: { [provider]: 'k-test' }, zeroRetentionPreference: false },
        deps(fetchImpl),
      ).catch(() => undefined);
      assert.ok(bodies.length >= 1, `aucun appel à ${provider}`);
      assert.ok(bodies[0].includes(ISO), `date absente du corps envoyé à ${provider}`);
      assert.ok(bodies[0].includes('CONTEXTE TEMPOREL'));
    });
  }

  it('en flux (onDelta), la date est aussi envoyée', async () => {
    let body = '';
    const fetchImpl = (async (_url: string, init: any) => {
      body = String(init.body);
      return replyFor('groq', 'ok');
    }) as unknown as typeof fetch;
    await runOrchestrated(
      { messages: [{ role: 'user', content: 'Bonjour' }], subject: 'uid:fresh', provider: 'groq', model: defaultModelFor('groq'), pinnedOnly: true, apiKeys: { groq: 'k' }, zeroRetentionPreference: false },
      { ...(deps(fetchImpl) as object), onDelta: () => undefined } as never,
    ).catch(() => undefined);
    assert.ok(body.includes(ISO));
  });

  it('« quelle est la date ? » : le modèle (simulé) reçoit la date et la réponse donne aujourd’hui', async () => {
    // Modèle simulé : il ne connaît que ce qu'on lui envoie et recopie la date du contexte.
    const fetchImpl = (async (url: string, init: any) => {
      const payload = JSON.parse(init.body);
      const all = JSON.stringify(payload);
      const m = all.match(/Nous sommes le ([^(]+)\((\d{4}-\d{2}-\d{2})\)/);
      return replyFor(String(url), m ? `Nous sommes le ${m[1].trim()}.` : 'Je ne sais pas.');
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { messages: [{ role: 'user', content: 'Quelle est la date ?' }], subject: 'uid:fresh', provider: 'groq', model: defaultModelFor('groq'), apiKeys: { groq: 'k' }, zeroRetentionPreference: false, autoWebSearch: true },
      deps(fetchImpl),
    );
    assert.match(out.text, /samedi 21 novembre 2026/);
    // Pure question de date : aucune recherche web déclenchée.
    assert.equal(out.webSearch.requested, false);
  });

  it('parseRunBody lit timeZone et autoWebSearch', () => {
    const p = parseRunBody({ messages: [{ role: 'user', content: 'x' }], timeZone: 'Europe/Paris', autoWebSearch: true });
    assert.equal(p.timeZone, 'Europe/Paris');
    assert.equal(p.autoWebSearch, true);
    const q = parseRunBody({ messages: [{ role: 'user', content: 'x' }] });
    assert.equal(q.autoWebSearch, undefined);
  });
});

describe('Fraîcheur : détection des questions d’actualité', () => {
  it('déclenche pour météo, infos, cours, scores', () => {
    for (const q of ['Quelle météo à Paris demain ?', 'Les actualités du jour', 'Cours du bitcoin', 'Qui a gagné le match hier soir ?', "Qu'est-ce qui se passe en ce moment en Ukraine ?"]) {
      assert.equal(needsLiveSearch(q), true, q);
    }
  });
  it('ne déclenche pas pour une simple question de date ni une question générale', () => {
    for (const q of ['Quelle est la date ?', 'On est quel jour ?', 'Explique-moi les closures en JavaScript', 'Écris un poème sur la mer']) {
      assert.equal(needsLiveSearch(q), false, q);
    }
    assert.equal(isDateTimeQuestion('quelle heure est-il'), true);
  });
  it('jamais de cache pour une réponse qui dépend du moment', () => {
    assert.equal(isTimeSensitivePrompt('Quelle est la date ?'), true);
    assert.equal(isTimeSensitivePrompt('Météo à Lyon'), true);
    assert.equal(isTimeSensitivePrompt('Traduis « bonjour » en anglais'), false);
  });
});

describe('Fraîcheur : recherche web automatique (Chat/ORB)', () => {
  const news = [{ role: 'user' as const, content: 'Quelles sont les actualités du jour ?' }];

  it('question d’actualité + clé Gemini : grounding Gemini gratuit, sources renvoyées', async () => {
    const seen: Array<{ url: string; body: any }> = [];
    const fetchImpl = (async (url: string, init: any) => {
      seen.push({ url: String(url), body: JSON.parse(init.body) });
      return json({
        candidates: [{ content: { parts: [{ text: 'Les titres du jour.' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://news.fr/1', title: 'News' } }] } }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3, totalTokenCount: 8 },
      });
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { messages: news, subject: 'uid:fresh', apiKeys: { gemini: 'k', groq: 'k' }, zeroRetentionPreference: false, autoWebSearch: true },
      deps(fetchImpl),
    );
    assert.match(seen[0].url, /generativelanguage/);
    assert.deepEqual(seen[0].body.tools, [{ googleSearch: {} }]);
    assert.equal(out.webSearch.requested, true);
    assert.equal(out.webSearch.applied, true);
    assert.equal(out.webSearch.auto, true);
    assert.deepEqual(out.webSearch.sources, [{ title: 'News', url: 'https://news.fr/1' }]);
    assert.match(out.text, /Sources web consultées/);
  });

  it('sans Gemini : aucun plugin web payant, consigne d’honnêteté et applied=false', async () => {
    const bodies: any[] = [];
    const fetchImpl = (async (url: string, init: any) => {
      bodies.push(JSON.parse(init.body));
      return replyFor(String(url), 'Ma réponse peut ne pas être à jour.');
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { messages: news, subject: 'uid:fresh', provider: 'openrouter', model: 'openrouter/free', apiKeys: { openrouter: 'k' }, zeroRetentionPreference: false, autoWebSearch: true },
      deps(fetchImpl),
    );
    assert.equal(bodies[0].plugins, undefined, 'plugin web OpenRouter (facturé) jamais activé automatiquement');
    assert.match(JSON.stringify(bodies[0]), /pas d'accès web|PAS d'accès web/);
    assert.equal(out.webSearch.requested, true);
    assert.equal(out.webSearch.applied, false);
    assert.equal(out.webSearch.auto, true);
  });

  it('sans autoWebSearch (agent, compactage…) : aucune recherche automatique', async () => {
    const seen: string[] = [];
    const fetchImpl = (async (url: string, init: any) => {
      seen.push(String(init.body));
      return replyFor(String(url), 'ok');
    }) as unknown as typeof fetch;
    await runOrchestrated(
      { messages: news, subject: 'uid:fresh', provider: 'gemini', model: defaultModelFor('gemini'), pinnedOnly: true, apiKeys: { gemini: 'k' }, zeroRetentionPreference: false },
      deps(fetchImpl),
    ).catch(() => undefined);
    assert.ok(seen.length >= 1);
    assert.ok(seen.every((b) => !b.includes('googleSearch')));
  });

  it('membre d’équipe épinglé : pas de bascule vers Gemini', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(String(url));
      return replyFor(String(url), 'ok');
    }) as unknown as typeof fetch;
    await runOrchestrated(
      { messages: news, subject: 'uid:fresh', provider: 'groq', model: defaultModelFor('groq'), pinnedOnly: true, apiKeys: { groq: 'k', gemini: 'k' }, zeroRetentionPreference: false, autoWebSearch: true },
      deps(fetchImpl),
    );
    assert.ok(urls.every((u) => !/generativelanguage/.test(u)));
  });
});
