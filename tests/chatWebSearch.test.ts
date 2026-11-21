import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  extractGeminiGroundingSources,
  extractOpenRouterWebSources,
  formatSourcesFooter,
  supportsWebSearch,
} from '../server/ai/webSearch';
import { runOrchestrated } from '../server/ai/orchestrator';
import { parseRunBody } from '../server/ai/routes';
import { AiQuota, MemoryQuotaStore } from '../server/ai/quota';
import { CircuitBreaker } from '../src/lib/aiRouter/circuitBreaker';
import { resetSharedAiState } from '../server/ai/freeTier';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function makeDeps(fetchImpl: typeof fetch, keys: Record<string, string> = { gemini: 'k-gem', openrouter: 'k-or', groq: 'k-groq', agnes: 'k-ag' }) {
  CircuitBreaker.reset(); resetSharedAiState();
  return {
    quota: new AiQuota({ store: new MemoryQuotaStore(), budgetEurPerDay: 2 }),
    fetchImpl,
    timeoutMs: 5000,
    serverKeys: keys,
    env: { AI_ZDR_MODE: 'strict' } as NodeJS.ProcessEnv,
  } as never;
}

const baseInput = {
  messages: [{ role: 'user' as const, content: 'Quelles sont les actualités du jour ?' }],
  subject: 'user:test-web',
};

describe('Recherche web — extraction des sources réelles', () => {
  it('extrait les sources du grounding Gemini (dédupliquées)', () => {
    const json = {
      candidates: [{
        groundingMetadata: {
          groundingChunks: [
            { web: { uri: 'https://example.fr/news', title: 'Example News' } },
            { web: { uri: 'https://example.fr/news', title: 'Doublon' } },
            { web: { uri: 'https://autre.fr/a', title: 'Autre' } },
            { web: { uri: 'javascript:alert(1)', title: 'Piège' } },
          ],
        },
      }],
    };
    const sources = extractGeminiGroundingSources(json);
    assert.deepEqual(sources, [
      { title: 'Example News', url: 'https://example.fr/news' },
      { title: 'Autre', url: 'https://autre.fr/a' },
    ]);
  });

  it('extrait les citations OpenRouter (plugin web)', () => {
    const json = {
      choices: [{ message: { annotations: [
        { type: 'url_citation', url_citation: { url: 'https://site.fr/x', title: 'Site X' } },
      ] } }],
    };
    assert.deepEqual(extractOpenRouterWebSources(json), [{ title: 'Site X', url: 'https://site.fr/x' }]);
  });

  it('formate un pied de sources uniquement quand il y en a', () => {
    assert.equal(formatSourcesFooter([]), '');
    const footer = formatSourcesFooter([{ title: 'A', url: 'https://a.fr' }]);
    assert.match(footer, /Sources web consultées/);
    assert.match(footer, /\[A\]\(https:\/\/a\.fr\)/);
  });

  it('seuls Gemini et OpenRouter sont déclarés capables', () => {
    assert.equal(supportsWebSearch('gemini'), true);
    assert.equal(supportsWebSearch('openrouter'), true);
    assert.equal(supportsWebSearch('agnes'), false);
    assert.equal(supportsWebSearch('groq'), false);
  });
});

describe('Recherche web — acheminement serveur', () => {
  it('parseRunBody lit webSearch (et l\'ancien enableWebSearch)', () => {
    const a = parseRunBody({ messages: [{ role: 'user', content: 'salut' }], webSearch: true });
    assert.equal(a.webSearch, true);
    const b = parseRunBody({ messages: [{ role: 'user', content: 'salut' }], enableWebSearch: true });
    assert.equal(b.webSearch, true);
    const c = parseRunBody({ messages: [{ role: 'user', content: 'salut' }] });
    assert.equal(c.webSearch, undefined);
  });

  it('Gemini : outil googleSearch envoyé, sources renvoyées, applied=true', async () => {
    const seen: { url: string; body: any }[] = [];
    const fetchImpl = (async (url: string, init: any) => {
      seen.push({ url: String(url), body: JSON.parse(init.body) });
      return jsonResponse({
        candidates: [{
          content: { parts: [{ text: 'Voici les actus du jour.' }] },
          groundingMetadata: { groundingChunks: [{ web: { uri: 'https://news.fr/1', title: 'News' } }] },
        }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
      });
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { ...baseInput, provider: 'gemini', model: 'gemini-3.8-flash', webSearch: true, apiKeys: { gemini: 'k' } },
      makeDeps(fetchImpl),
    );
    assert.equal(seen.length, 1);
    assert.match(seen[0].url, /:generateContent/);
    assert.deepEqual(seen[0].body.tools, [{ googleSearch: {} }]);
    assert.equal(out.webSearch.requested, true);
    assert.equal(out.webSearch.applied, true);
    assert.deepEqual(out.webSearch.sources, [{ title: 'News', url: 'https://news.fr/1' }]);
    assert.match(out.text, /Sources web consultées/);
  });

  it('webSearch demandé : un fournisseur capable est essayé avant Agnes même si Agnes est demandé', async () => {
    const hosts: string[] = [];
    const fetchImpl = (async (url: string) => {
      hosts.push(String(url));
      // Gemini échoue (crédits épuisés, comme le cas réel), OpenRouter répond avec citations.
      if (String(url).includes('generativelanguage')) {
        return jsonResponse({ error: { message: 'RESOURCE_EXHAUSTED prepayment credits depleted' } }, 402);
      }
      if (String(url).includes('openrouter.ai')) {
        return jsonResponse({
          model: 'openrouter/free',
          choices: [{ message: { content: 'Réponse avec web.', annotations: [
            { type: 'url_citation', url_citation: { url: 'https://s.fr/1', title: 'S' } },
          ] } }],
          usage: { prompt_tokens: 8, completion_tokens: 4, total_tokens: 12 },
        });
      }
      return jsonResponse({ choices: [{ message: { content: 'Hors-ligne.' } }], usage: { total_tokens: 3 } });
    }) as unknown as typeof fetch;
    const out = await runOrchestrated(
      {
        ...baseInput,
        provider: 'agnes',
        model: 'agnes-2.5-flash',
        webSearch: true,
        apiKeys: { gemini: 'k1', openrouter: 'k2', agnes: 'k3' },
      },
      makeDeps(fetchImpl),
    );
    // Le premier appel réseau doit être un fournisseur capable (Gemini), pas Agnes.
    assert.match(hosts[0], /generativelanguage|openrouter/);
    assert.equal(out.provider, 'openrouter');
    assert.equal(out.webSearch.applied, true);
    assert.equal(out.webSearch.sources.length, 1);
  });

  it('si seul un fournisseur sans web répond : applied=false (honnêteté UI)', async () => {
    const fetchImpl = (async () => jsonResponse({
      choices: [{ message: { content: 'Réponse hors-ligne.' } }],
      usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
    })) as unknown as typeof fetch;
    const out = await runOrchestrated(
      { ...baseInput, provider: 'groq', model: 'groq/llama', webSearch: true, apiKeys: { groq: 'g' } },
      makeDeps(fetchImpl, { groq: 'k-groq' }),
    );
    assert.equal(out.webSearch.requested, true);
    assert.equal(out.webSearch.applied, false);
    assert.deepEqual(out.webSearch.sources, []);
  });
});

describe('Recherche web — câblage client (gardes-fou)', () => {
  const engine = readFileSync(new URL('../src/lib/orchestratorEngine.ts', import.meta.url), 'utf8');

  it('le client envoie le champ canonique webSearch au serveur (une seule requête /api/ai/run)', () => {
    assert.match(engine, /\.\.\.\(req\.webSearch \? \{ webSearch: true \} : \{\}\)/);
  });

  it('plus de cascade client : l’ordre des candidats web est décidé par le serveur', () => {
    assert.doesNotMatch(engine, /c\.provider === 'gemini' \|\| c\.provider === 'openrouter'/);
    assert.doesNotMatch(engine, /async function callOpenRouter/);
  });

  it('le cache sémantique est contourné pour les demandes web', () => {
    assert.match(engine, /Boolean\(opts\.webSearch \|\| opts\.enableWebSearch\)/);
    assert.match(engine, /const cacheable = Boolean\(lastUserPrompt\) && !webSearch/);
  });
});
