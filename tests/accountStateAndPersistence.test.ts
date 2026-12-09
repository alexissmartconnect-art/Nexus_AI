import { describe, it, beforeEach } from 'node:test';
import { sharedCostGuard } from '../server/cost/costGuard';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { INITIAL_API_KEYS } from '../src/data/defaultData';
import { getOrchestratorLeadModel, getStoredApiKeysFromStorage } from '../src/lib/pricing';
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
import {
  clearTransientStoragePreservingAccount,
  isProtectedAccountStorageKey,
} from '../src/lib/userStorageKeys';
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

/**
 * Garde-fou de coût : un palier PAYANT (même avec une clé personnelle) exige un plafond > 0 puis une confirmation à usage
 * unique. Ces tests vérifient la plomberie des clés, pas la facturation : on joue donc le parcours « Continuer » complet.
 */
async function postRunConfirmed(base: string, headers: Record<string, string>, body: Record<string, unknown>, subject: string): Promise<Response> {
  await sharedCostGuard().setCaps(subject, { perGenerationEur: 1, perDayEur: 5 });
  const send = (extra: Record<string, unknown> = {}) => fetch(`${base}/api/ai/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ ...body, ...extra }),
  });
  const first = await send();
  if (first.status !== 402) return first;
  const payload: any = await first.json();
  assert.equal(payload.code, 'PAID_CONFIRMATION_REQUIRED');
  assert.ok(payload.paid?.confirmToken, 'le 402 doit fournir le jeton de confirmation');
  return send({ paidConfirmToken: payload.paid.confirmToken });
}

describe('Persistance des clés API et paramètres par compte utilisateur', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('INITIAL_API_KEYS contient les fournisseurs officiels avec des IDs canoniques k_<provider>', () => {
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
      'k_ifm',
      'k_zai',
      'k_meta',
      'k_cloudflare',
      'k_pollinations',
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
      assert.equal(savedDeepseek?.key, '', 'le GET ne renvoie jamais la clé en clair');
      assert.equal(savedDeepseek?.hasKey, true);
      assert.doesNotMatch(JSON.stringify(getBody), /sk-personal-deepseek-account-key-999/);
      assert.equal(getBody.state.settings.orchestratorLead, 'deepseek-chat');
      assert.equal(getBody.state.settings.dailyBudgetEur, 15);

      // 3. Appeler /api/ai/run SANS repasser apiKeys dans le body et SANS .env serveur :
      // le coffre serveur du compte injecte automatiquement la clé DeepSeek de l'utilisateur !
      const runRes = await postRunConfirmed(base, { 'x-user-uid': uid }, {
        provider: 'deepseek',
        model: 'deepseek-chat',
        messages: [{ role: 'user', content: 'Bonjour DeepSeek' }],
      }, `uid:${uid}`);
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
    // Politique gratuit d'abord : le Chef AUTOMATIQUE n'est jamais un modèle
    // payant, même si seule une clé payante est présente (le modèle payant
    // reste choisissable explicitement — voir les requêtes provider= plus bas).
    const anthropicOnlyKeys = upsertApiKeyRecord(INITIAL_API_KEYS, {
      id: 'k_anthropic',
      provider: 'anthropic',
      service: 'Anthropic Claude',
      key: 'sk-ant-api03-personal-key',
      date: '15/10/2026',
    });
    assert.equal(getOrchestratorLeadModel(anthropicOnlyKeys), 'openrouter/free');

    const openaiOnlyKeys = upsertApiKeyRecord(INITIAL_API_KEYS, {
      id: 'k_openai',
      provider: 'openai',
      service: 'OpenAI',
      key: 'sk-proj-personal-key',
      date: '15/10/2026',
    });
    assert.equal(getOrchestratorLeadModel(openaiOnlyKeys), 'openrouter/free');

    // Avec une clé Groq (gratuite), le Chef automatique devient Llama/Groq.
    const groqKeys = upsertApiKeyRecord(INITIAL_API_KEYS, {
      id: 'k_groq',
      provider: 'groq',
      service: 'Groq',
      key: 'gsk_personal-key',
      date: '15/10/2026',
    });
    assert.equal(getOrchestratorLeadModel(groqKeys), 'groq/openai/gpt-oss-120b');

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
        const res = await postRunConfirmed(base, { 'x-user-uid': `uid-providers-${prov}` }, {
          provider: prov,
          messages: [{ role: 'user', content: `Test ${prov}` }],
          apiKeys: { [prov]: `key-for-${prov}-123456789` },
        }, `uid:uid-providers-${prov}`);
        assert.equal(res.status, 200, `Attendu 200 pour ${prov}`);
        const body = await res.json();
        assert.equal(body.provider, prov);
        assert.ok(body.text.length > 0);
      }
    });
  });
});

describe('Isolation stricte multi-comptes des clés API (getStoredApiKeysFromStorage)', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('lit en priorité la partition du compte actif et ne scanne JAMAIS les clés d’un autre compte', () => {
    const ls = (globalThis as any).localStorage as MemoryStorage;
    ls.setItem(
      'cockpit_api_keys_usr_uid-alice',
      JSON.stringify([
        { id: 'k_gemini', provider: 'gemini', service: 'Google AI Studio', key: 'AIzaAliceKey123456789' },
      ])
    );
    ls.setItem(
      'cockpit_api_keys_usr_uid-bob',
      JSON.stringify([
        { id: 'k_gemini', provider: 'gemini', service: 'Google AI Studio', key: 'AIzaBobKey987654321' },
        { id: 'k_openai', provider: 'openai', service: 'OpenAI', key: 'sk-proj-BobSecretKey999' },
      ])
    );

    // Compte actif = Alice : uniquement ses clés
    ls.setItem('cockpit_active_user_uid', 'uid-alice');
    let keys = getStoredApiKeysFromStorage();
    const gemini = keys.find((k) => k.provider === 'gemini');
    assert.equal(gemini?.key, 'AIzaAliceKey123456789');
    assert.ok(!keys.some((k) => k.key?.includes('Bob')), 'fuite des clés de Bob !');

    // Compte actif = Bob : uniquement ses clés
    ls.setItem('cockpit_active_user_uid', 'uid-bob');
    keys = getStoredApiKeysFromStorage();
    assert.equal(keys.find((k) => k.provider === 'gemini')?.key, 'AIzaBobKey987654321');
    assert.equal(keys.find((k) => k.provider === 'openai')?.key, 'sk-proj-BobSecretKey999');
    assert.ok(!keys.some((k) => k.key?.includes('Alice')), 'fuite des clés d’Alice !');
  });

  it('utilise cockpit_last_active_uid en secours et ignore les partitions des autres comptes même vides', () => {
    const ls = (globalThis as any).localStorage as MemoryStorage;
    ls.setItem('cockpit_last_active_uid', 'uid-alice');
    ls.setItem(
      'cockpit_api_keys_usr_uid-alice',
      JSON.stringify([{ id: 'k_anthropic', provider: 'anthropic', key: 'sk-ant-alice-key-0001' }])
    );
    ls.setItem(
      'cockpit_api_keys_usr_uid-bob',
      JSON.stringify([{ id: 'k_anthropic', provider: 'anthropic', key: 'sk-ant-bob-key-0002' }])
    );
    const keys = getStoredApiKeysFromStorage();
    assert.equal(keys.find((k) => k.provider === 'anthropic')?.key, 'sk-ant-alice-key-0001');
    assert.ok(!keys.some((k) => k.key === 'sk-ant-bob-key-0002'));

    // Partition du compte actif vide -> AUCUN repli sur la clé legacy partagée (jamais écrite par l'app,
    // elle pouvait appartenir à un autre compte du même navigateur) ni sur les partitions des autres.
    ls.setItem('cockpit_api_keys_usr_uid-alice', JSON.stringify([]));
    ls.setItem('cockpit_api_keys', JSON.stringify([{ id: 'k_groq', provider: 'groq', key: 'gsk_legacy_shared_key' }]));
    const fallback = getStoredApiKeysFromStorage();
    assert.ok(!fallback.some((k) => k.key === 'gsk_legacy_shared_key'), 'clé legacy partagée réutilisée !');
    assert.ok(!fallback.some((k) => k.key === 'sk-ant-bob-key-0002'), 'fallback a scanné la partition de Bob !');
    assert.ok(!fallback.some((k) => k.key === 'sk-ant-alice-key-0001'));
  });

  it('sans compte actif, aucune partition utilisateur n’est lue (session invité strictement isolée)', () => {
    const ls = (globalThis as any).localStorage as MemoryStorage;
    ls.setItem(
      'cockpit_api_keys_usr_uid-alice',
      JSON.stringify([{ id: 'k_gemini', provider: 'gemini', key: 'AIzaAliceKey123456789' }])
    );
    ls.setItem('cockpit_api_keys_unauth', JSON.stringify([{ id: 'k_mistral', provider: 'mistral', key: 'sk-invite-key-42' }]));
    const keys = getStoredApiKeysFromStorage();
    assert.equal(keys.find((k) => k.provider === 'mistral')?.key, 'sk-invite-key-42');
    assert.ok(!keys.some((k) => k.key === 'AIzaAliceKey123456789'));
  });
});

describe('Synchronisation complète des préférences personnelles par compte', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = new MemoryStorage();
  });

  it('collectRuntimeAccountSettings / applyAccountSettingsToRuntime couvrent budget, privacy cloak, thème, studio, orb, brandKit, connaissances, skills, mémoires, outils et MCP', () => {
    const settings = {
      zeroRetentionEnabled: true,
      dlpScrubbingEnabled: false,
      privacyCloakEnabled: true,
      dailyBudgetEur: 7,
      monthlyBudgetEur: 77,
      budgetKillSwitchActive: true,
      budgetHardLimitEur: 55,
      theme: 'light' as const,
      mainInternModel: 'groq/openai/gpt-oss-120b',
      studioParams: {
        temperature: 0.4,
        topP: 0.9,
        maxTokens: 2048,
        systemPrompt: 'Précis et concis',
        modelId: 'gemini-3.8-flash',
      },
      voiceOrbEngineMode: 'live_api',
      voiceOrbLiveVoice: 'Zephyr',
      voiceOrbLiveThinking: true,
      voiceOrbVoiceTts: false,
      voiceOrbContinuous: true,
      brandKit: { brandName: 'Alice Corp', primaryColor: '#123456' },
      enterpriseKnowledge: { docs: ['procédure interne'] },
      aiSkills: [{ id: 'sk_audit', title: 'audit', rules: ['Vérifier les sources'], isActive: true }],
      persistentMemories: [{ id: 'm1', text: 'Préfère le français' }],
      toolFavorites: ['studio', 'budget'],
      toolLayout: { grid: 'compact' },
      mcpServers: [
        { id: 'mcp_gh', name: 'GitHub', url: 'https://mcp.github.com/mcp', enabled: true, authToken: 'tok-alice' },
      ],
    };

    saveLocalAccountSettings('uid-alice', settings);

    // Instantané par compte isolé
    const aliceStored = loadLocalAccountSettings('uid-alice');
    assert.equal(aliceStored.privacyCloakEnabled, true);
    assert.equal(aliceStored.budgetKillSwitchActive, true);
    assert.equal(aliceStored.budgetHardLimitEur, 55);
    assert.equal(aliceStored.mainInternModel, 'groq/openai/gpt-oss-120b');
    assert.equal(aliceStored.voiceOrbEngineMode, 'live_api');
    assert.equal(aliceStored.voiceOrbLiveVoice, 'Zephyr');
    assert.equal(aliceStored.voiceOrbLiveThinking, true);
    assert.equal(aliceStored.voiceOrbVoiceTts, false);
    assert.equal(aliceStored.voiceOrbContinuous, true);
    assert.equal((aliceStored.brandKit as any)?.brandName, 'Alice Corp');
    assert.deepEqual(aliceStored.mcpServers, settings.mcpServers);

    // Clés runtime synchronisées
    const ls = (globalThis as any).localStorage as MemoryStorage;
    assert.equal(ls.getItem('cockpit_privacy_cloak_enabled'), 'true');
    assert.equal(ls.getItem('cockpit_budget_killswitch_active'), 'true');
    assert.equal(ls.getItem('cockpit_budget_hard_limit'), '55');
    assert.equal(ls.getItem('laptek_studio_theme'), 'light');
    assert.equal(ls.getItem('nexus_theme_mode'), 'light');
    assert.equal(ls.getItem('cockpit_usr_uid-alice_main_intern_model'), 'groq/openai/gpt-oss-120b');
    assert.equal(ls.getItem('nexus_orb_engine_mode'), 'live_api');
    assert.equal(ls.getItem('nexus_orb_live_voice'), 'Zephyr');
    assert.equal(ls.getItem('nexus_orb_live_thinking'), 'true');
    assert.equal(ls.getItem('nexus_orb_voice_tts'), 'false');
    assert.equal(ls.getItem('nexus_orb_continuous'), 'true');
    assert.equal(ls.getItem('cockpit_brand_kit_v1'), JSON.stringify(settings.brandKit));
    assert.ok(ls.getItem('cockpit_laptek_knowledge_base')?.includes('procédure interne'));
    assert.ok(ls.getItem('cockpit_usr_uid-alice_ai_skills')?.includes('audit'));
    assert.equal(ls.getItem('cockpit_ai_skills_v1'), null);
    assert.equal(ls.getItem('cockpit_usr_uid-bob_ai_skills'), null);
    // Ancienne mémoire de profil : importée sous CE compte, jamais en clé globale
    assert.equal(ls.getItem('cockpit_persistent_memories'), null);
    assert.ok(ls.getItem('cockpit_usr_uid-alice_auto_memory')?.includes('Préfère le français'));
    assert.equal(ls.getItem('cockpit_usr_uid-bob_auto_memory'), null);
    assert.ok(ls.getItem('nexus_tools_favorites_v1')?.includes('studio'));
    assert.ok(ls.getItem('nexus_tools_layout_v1')?.includes('compact'));
    // MCP isolé par compte
    assert.ok(ls.getItem('cockpit_mcp_servers_usr_uid-alice')?.includes('mcp_gh'));
    assert.equal(ls.getItem('cockpit_mcp_servers_usr_uid-bob'), null);

    // Roundtrip collect -> apply -> collect
    const collected = collectRuntimeAccountSettings('uid-alice');
    assert.equal(collected.privacyCloakEnabled, true);
    assert.equal(collected.budgetHardLimitEur, 55);
    assert.equal(collected.theme, 'light');
    assert.equal(collected.voiceOrbContinuous, true);
    assert.equal((collected.brandKit as any)?.brandName, 'Alice Corp');
    assert.equal(collected.studioParams?.modelId, 'gemini-3.8-flash');

    // Bob ne récupère aucune préférence d'Alice
    const bobStored = loadLocalAccountSettings('uid-bob');
    assert.equal(bobStored.brandKit, undefined);
    assert.equal(bobStored.mcpServers, undefined);
    assert.equal(bobStored.budgetHardLimitEur, undefined);
    assert.equal(bobStored.voiceOrbEngineMode, undefined);
  });

  it('le reset d’interface (ErrorBoundary) ne supprime jamais clés API, sessions auth ni préférences de compte', () => {
    const ls = (globalThis as any).localStorage as MemoryStorage;
    // Données protégées
    ls.setItem('cockpit_api_keys_usr_uid-alice', JSON.stringify([{ id: 'k_gemini', provider: 'gemini', key: 'AIzaKeepMe' }]));
    ls.setItem('cockpit_api_keys_unauth', JSON.stringify([]));
    ls.setItem('cockpit_account_settings_legacy', JSON.stringify({ keep: true }));
    ls.setItem('cockpit_usr_uid-alice_account_settings', JSON.stringify({ keep: true }));
    ls.setItem('firebase:authUser:AIzaXYZ:DEFAULT', JSON.stringify({ uid: 'uid-alice' }));
    ls.setItem('cockpit_active_user_uid', 'uid-alice');
    ls.setItem('cockpit_last_active_uid', 'uid-alice');
    // Cache transitoire supprimable
    ls.setItem('nexus_ui_cache_xyz', 'temp');
    ls.setItem('some_transient_flag', '1');

    clearTransientStoragePreservingAccount(ls);

    assert.ok(ls.getItem('cockpit_api_keys_usr_uid-alice'));
    assert.ok(ls.getItem('cockpit_api_keys_unauth'));
    assert.ok(ls.getItem('cockpit_account_settings_legacy'));
    assert.ok(ls.getItem('cockpit_usr_uid-alice_account_settings'));
    assert.ok(ls.getItem('firebase:authUser:AIzaXYZ:DEFAULT'));
    assert.ok(ls.getItem('cockpit_active_user_uid'));
    assert.ok(ls.getItem('cockpit_last_active_uid'));
    assert.equal(ls.getItem('nexus_ui_cache_xyz'), null);
    assert.equal(ls.getItem('some_transient_flag'), null);

    // Le prédicat de protection est explicite
    assert.equal(isProtectedAccountStorageKey('cockpit_api_keys_usr_uid-bob'), true);
    assert.equal(isProtectedAccountStorageKey('firebase:authUser:x:y'), true);
    assert.equal(isProtectedAccountStorageKey('cockpit_account_settings'), true);
    assert.equal(isProtectedAccountStorageKey('theme_cache'), false);
  });
});
