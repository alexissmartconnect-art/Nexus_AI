import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INITIAL_API_KEYS } from '../src/data/defaultData';
import { getOrchestratorLeadModel } from '../src/lib/pricing';
import {
  normalizeAndMergeApiKeys,
  upsertApiKeyRecord,
  findProviderKeyRecord,
  apiKeyRecordsToMap,
  loadLocalAccountSettings,
  saveLocalAccountSettings,
  applyAccountSettingsToRuntime,
  collectRuntimeAccountSettings,
} from '../src/lib/accountState';
import { buildRouteDeps, registerAiRoutes } from '../server/ai/routes';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const srv: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = (srv.address() as AddressInfo).port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

describe('Persistance des clés API et paramètres par compte utilisateur', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('INITIAL_API_KEYS contient les 9 fournisseurs officiels avec des IDs canoniques k_<provider>', () => {
    const ids = INITIAL_API_KEYS.map((k) => k.id);
    assert.deepEqual(ids, [
      'k_gemini',
      'k_openrouter',
      'k_anthropic',
      'k_openai',
      'k_deepseek',
      'k_mistral',
      'k_groq',
      'k_qwen',
      'k_agnes',
    ]);
  });

  it('normalizeAndMergeApiKeys fusionne k_gemini_server vide et k_gemini / k_<timestamp> sans jamais masquer la vraie clé', () => {
    const legacyTemplate = [
      {
        id: 'k_gemini_server',
        provider: 'gemini' as const,
        service: 'Google Gemini (Serveur AI Studio)',
        key: 'Intégré au serveur AI Studio',
        date: 'Par défaut',
      },
      ...INITIAL_API_KEYS.slice(1),
    ];

    const userSavedKeys = [
      {
        id: 'k_1710000000000',
        provider: 'gemini' as const,
        service: 'Google AI Studio',
        key: 'AIzaSyRealUserGeminiKey123456789',
        date: '15/10/2026',
      },
      {
        id: 'k_openai',
        provider: 'openai' as const,
        service: 'OpenAI',
        key: 'sk-proj-RealOpenAiKey123456789',
        date: '15/10/2026',
      },
    ];

    const merged = normalizeAndMergeApiKeys(INITIAL_API_KEYS, legacyTemplate, userSavedKeys);

    // Aucun doublon pour gemini
    const geminiRecords = merged.filter((k) => k.provider === 'gemini');
    assert.equal(geminiRecords.length, 1);
    assert.equal(geminiRecords[0].id, 'k_gemini');
    assert.equal(geminiRecords[0].key, 'AIzaSyRealUserGeminiKey123456789');

    // findProviderKeyRecord retrouve immédiatement la clé active
    assert.equal(
      findProviderKeyRecord(merged, 'gemini')?.key,
      'AIzaSyRealUserGeminiKey123456789'
    );
    assert.equal(
      findProviderKeyRecord(merged, 'openai')?.key,
      'sk-proj-RealOpenAiKey123456789'
    );

    const map = apiKeyRecordsToMap(merged);
    assert.equal(map.gemini, 'AIzaSyRealUserGeminiKey123456789');
    assert.equal(map.openai, 'sk-proj-RealOpenAiKey123456789');
  });

  it('upsertApiKeyRecord met à jour le slot canonique et permet aussi de vider explicitement une clé', () => {
    let keys = [...INITIAL_API_KEYS];
    keys = upsertApiKeyRecord(keys, {
      id: 'k_999999',
      provider: 'deepseek',
      service: 'DeepSeek',
      key: 'sk-deepseek-secret-key-123456',
      date: '15/10/2026',
    });

    assert.equal(keys.filter((k) => k.provider === 'deepseek').length, 1);
    assert.equal(findProviderKeyRecord(keys, 'deepseek')?.id, 'k_deepseek');
    assert.equal(findProviderKeyRecord(keys, 'deepseek')?.key, 'sk-deepseek-secret-key-123456');

    // Suppression explicite par l'utilisateur
    keys = upsertApiKeyRecord(keys, {
      id: 'k_deepseek',
      provider: 'deepseek',
      service: 'DeepSeek',
      key: '',
      date: '15/10/2026',
    });
    assert.equal(findProviderKeyRecord(keys, 'deepseek')?.key, '');
  });

  it('isole les paramètres personnels par compte (Alice vs Bob) dans le stockage local et runtime', () => {
    saveLocalAccountSettings('uid-alice', {
      orchestratorLead: 'claude-3-7-sonnet-20250219',
      chefDelegationMode: 'economical_free',
      zeroRetentionEnabled: true,
      dlpScrubbingEnabled: true,
      dailyBudgetEur: 12,
      monthlyBudgetEur: 90,
      cloudflareAccountId: 'cf-alice',
    });

    saveLocalAccountSettings('uid-bob', {
      orchestratorLead: 'deepseek-reasoner',
      chefDelegationMode: 'balanced',
      zeroRetentionEnabled: false,
      dlpScrubbingEnabled: false,
      dailyBudgetEur: 5,
      monthlyBudgetEur: 30,
      cloudflareAccountId: 'cf-bob',
    });

    const alice = loadLocalAccountSettings('uid-alice');
    const bob = loadLocalAccountSettings('uid-bob');

    assert.equal(alice.orchestratorLead, 'claude-3-7-sonnet-20250219');
    assert.equal(alice.dailyBudgetEur, 12);
    assert.equal(alice.cloudflareAccountId, 'cf-alice');

    assert.equal(bob.orchestratorLead, 'deepseek-reasoner');
    assert.equal(bob.dailyBudgetEur, 5);
    assert.equal(bob.cloudflareAccountId, 'cf-bob');

    applyAccountSettingsToRuntime('uid-alice', alice);
    const snapshot = collectRuntimeAccountSettings('uid-alice');
    assert.equal(snapshot.orchestratorLead, 'claude-3-7-sonnet-20250219');
    assert.equal(snapshot.chefDelegationMode, 'economical_free');
    assert.equal(snapshot.zeroRetentionEnabled, true);
  });

  it('persiste les clés et paramètres dans le coffre serveur par compte (/api/account/state) et les utilise automatiquement sur /api/ai/run sans fichier .env', async () => {
    const uid = `test-user-${Date.now()}`;
    let calledUrl = '';
    let calledAuth = '';

    const fakeFetch: typeof fetch = async (input, init) => {
      calledUrl = String(input);
      const headers = (init?.headers || {}) as Record<string, string>;
      calledAuth = headers.Authorization || headers['x-api-key'] || '';
      return new Response(
        JSON.stringify({
          model: 'deepseek-chat',
          choices: [{ message: { content: 'Réponse via clé du compte personnel' } }],
          usage: { prompt_tokens: 8, completion_tokens: 6, total_tokens: 14 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const app = express();
    app.use(express.json());
    registerAiRoutes(app, buildRouteDeps({}, fakeFetch));

    await withServer(app, async (base) => {
      // 1. Sauvegarder les clés et paramètres du compte personnel sur le serveur
      const putRes = await fetch(`${base}/api/account/state`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-user-uid': uid,
        },
        body: JSON.stringify({
          replaceKeys: true,
          apiKeys: [
            {
              id: 'k_deepseek',
              provider: 'deepseek',
              service: 'DeepSeek',
              key: 'sk-personal-deepseek-account-key-999',
              date: '15/10/2026',
            },
          ],
          settings: {
            orchestratorLead: 'deepseek-chat',
            dailyBudgetEur: 15,
            zeroRetentionEnabled: true,
          },
        }),
      });
      assert.equal(putRes.status, 200);
      const putBody = await putRes.json();
      assert.equal(putBody.ok, true);

      // 2. Relire l'état du compte (comme après un F5 ou sur un autre appareil)
      const getRes = await fetch(`${base}/api/account/state?uid=${encodeURIComponent(uid)}`, {
        headers: { 'x-user-uid': uid },
      });
      assert.equal(getRes.status, 200);
      const getBody = await getRes.json();
      assert.equal(getBody.ok, true);
      const savedDeepseek = getBody.state.apiKeys.find((k: any) => k.provider === 'deepseek');
      assert.equal(savedDeepseek?.key, 'sk-personal-deepseek-account-key-999');
      assert.equal(getBody.state.settings.orchestratorLead, 'deepseek-chat');
      assert.equal(getBody.state.settings.dailyBudgetEur, 15);

      // 3. Appeler /api/ai/run SANS repasser apiKeys dans le body et SANS .env serveur :
      // le coffre serveur du compte injecte automatiquement la clé DeepSeek de l'utilisateur !
      const runRes = await fetch(`${base}/api/ai/run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-uid': uid,
        },
        body: JSON.stringify({
          provider: 'deepseek',
          model: 'deepseek-chat',
          messages: [{ role: 'user', content: 'Bonjour DeepSeek' }],
        }),
      });
      assert.equal(runRes.status, 200);
      const runBody = await runRes.json();
      assert.equal(runBody.provider, 'deepseek');
      assert.equal(runBody.text, 'Réponse via clé du compte personnel');
      assert.match(calledUrl, /api\.deepseek\.com/);
      assert.equal(calledAuth, 'Bearer sk-personal-deepseek-account-key-999');

      // 4. Nettoyage du compte de test
      await fetch(`${base}/api/account/state`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-user-uid': uid,
        },
        body: JSON.stringify({ uid }),
      });
    });
  });

  it('supporte les 9 fournisseurs officiels (dont OpenAI, Anthropic, Qwen, Agnes) avec les clés du compte et sélectionne dynamiquement le Chef d’Orchestre', async () => {
    // Si l'utilisateur n'a renseigné qu'une clé Anthropic, getOrchestratorLeadModel sélectionne Claude automatiquement
    const anthropicOnlyKeys = upsertApiKeyRecord(INITIAL_API_KEYS, {
      id: 'k_anthropic',
      provider: 'anthropic',
      service: 'Anthropic Claude',
      key: 'sk-ant-api03-personal-key',
      date: '15/10/2026',
    });
    assert.equal(getOrchestratorLeadModel(anthropicOnlyKeys), 'claude-3-7-sonnet-20250219');

    // Si l'utilisateur n'a renseigné qu'une clé OpenAI, getOrchestratorLeadModel sélectionne GPT-4o automatiquement
    const openaiOnlyKeys = upsertApiKeyRecord(INITIAL_API_KEYS, {
      id: 'k_openai',
      provider: 'openai',
      service: 'OpenAI',
      key: 'sk-proj-personal-key',
      date: '15/10/2026',
    });
    assert.equal(getOrchestratorLeadModel(openaiOnlyKeys), 'gpt-4o');

    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('api.anthropic.com')) {
        return new Response(
          JSON.stringify({
            model: 'claude-3-7-sonnet-20250219',
            content: [{ type: 'text', text: 'Réponse Claude personnelle' }],
            usage: { input_tokens: 10, output_tokens: 5 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          model: 'gpt-4o-mini',
          choices: [{ message: { content: `Réponse ${url}` } }],
          usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const app = express();
    app.use(express.json());
    registerAiRoutes(app, buildRouteDeps({}, fakeFetch));

    await withServer(app, async (base) => {
      for (const prov of ['anthropic', 'openai', 'qwen', 'agnes'] as const) {
        const res = await fetch(`${base}/api/ai/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: prov,
            messages: [{ role: 'user', content: `Test ${prov}` }],
            apiKeys: { [prov]: `key-for-${prov}-123456789` },
          }),
        });
        assert.equal(res.status, 200, `Attendu 200 pour ${prov}`);
        const body = await res.json();
        assert.equal(body.provider, prov);
        assert.ok(body.text.length > 0);
      }
    });
  });
});
