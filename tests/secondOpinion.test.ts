/**
 * Tests du mode Second Opinion (panel + arbitre).
 * AUCUN RÉSEAU : selectModel et executeFn sont injectés.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  runSecondOpinion,
  computeAgreementRate,
  parseArbiterJson,
  type PanelLeg,
} from '../src/lib/aiRouter/secondOpinion';
import type {
  ModelMetadata,
  RouterGenerateRequest,
  RouterGenerateResponse,
  RouterSelectionDecision,
  TaskClassification,
} from '../src/lib/aiRouter/types';

function fakeModel(id: string, provider: ModelMetadata['provider']): ModelMetadata {
  return {
    id,
    name: id,
    provider,
    capabilities: ['TEXT', 'REASONING'],
    contextWindow: 1_000_000,
    maxOutputTokens: 8192,
    pricing: { promptPerMillionEur: 0, completionPerMillionEur: 0, isVerifiedFree: true },
    latencyScoreMs: 300,
    tokensPerSec: 120,
    status: 'active',
  };
}

const GEMINI = fakeModel('gemini-3.8-flash', 'gemini');
const LLAMA = fakeModel('openrouter/meta-llama/llama-3.3-70b-instruct:free', 'openrouter');
const GEMMA = fakeModel('openrouter/google/gemma-4-31b-it:free', 'openrouter'); // même fournisseur que LLAMA
const LLAMA_GROQ = fakeModel('groq/llama-3.3-70b-versatile', 'groq');

const CLASSIFICATION: TaskClassification = {
  intent: 'REASONING',
  requiredCapabilities: ['TEXT'],
  isFastPathCandidate: false,
  requiresFreshness: false,
  hasStrictTimeWindow: false,
  complexityScore: 2,
  estimatedTokens: { input: 500, output: 600 },
};

function fakeDecision(): RouterSelectionDecision {
  return {
    selectedModel: GEMINI,
    strategy: 'BALANCED',
    classification: CLASSIFICATION,
    routingReason: 'test',
    fallbackChain: [LLAMA, GEMMA, LLAMA_GROQ],
    isFastPath: false,
    estimatedCostEur: 0,
    isFreeTier: true,
  };
}

const BASE_REQ: RouterGenerateRequest = {
  messages: [{ id: 'm1', role: 'user', content: 'Quelle est la capitale de la France ?' }],
};

function textRes(model: string, provider: string, text: string, costEur = 0): RouterGenerateResponse {
  return {
    text,
    model,
    provider: provider as any,
    decision: fakeDecision(),
    telemetry: {
      requestId: 'r1',
      timestamp: Date.now(),
      taskIntent: 'REASONING',
      strategy: 'BALANCED',
      provider: provider as any,
      modelId: model,
      isFastPath: false,
      fallbackCount: 0,
      generationDurationMs: 100,
      totalDurationMs: 100,
      tokens: { input: 10, output: 20, total: 30, accounting: 'ESTIMATED' },
      cost: { amountEur: costEur, type: 'ESTIMATED_COST' },
      toolsUsed: [],
      qualityStatus: 'PASS',
    },
  };
}

interface Call { preferredModelId?: string; systemInstruction?: string; text?: string }

function makeExecute(
  legTexts: Record<string, string>,
  arbiterText: string,
  calls: Call[] = []
) {
  return async (req: RouterGenerateRequest): Promise<RouterGenerateResponse> => {
    calls.push({ preferredModelId: req.preferredModelId, systemInstruction: req.systemInstruction });
    if (req.systemInstruction?.includes('Arbitre')) {
      return textRes('arbiter', 'gemini', arbiterText);
    }
    const id = req.preferredModelId || 'primary';
    if (legTexts[id] === undefined) throw new Error(`modèle inattendu : ${id}`);
    return textRes(id, 'test', legTexts[id]);
  };
}

describe('computeAgreementRate', () => {
  it('accord parfait → 1', () => {
    assert.equal(computeAgreementRate(['La capitale est Paris.', 'La capitale est Paris.']), 1);
  });
  it('textes disjoints → proche de 0', () => {
    assert.ok(computeAgreementRate(['alpha beta gamma delta epsilon', 'zut pip poiuytre qsdfgh']) < 0.2);
  });
  it('un seul texte → 1', () => {
    assert.equal(computeAgreementRate(['seul texte ici']), 1);
  });
});

describe('parseArbiterJson', () => {
  it('JSON valide complet', () => {
    const r = parseArbiterJson(`Voici le résultat : {"consensus":["a"],"contradictions":[],"confidence_score":92,"final_response":"Paris"} fin.`);
    assert.equal(r.ok, true);
    assert.equal(r.value?.finalResponse, 'Paris');
    assert.equal(r.value?.confidenceScore, 92);
  });
  it('JSON invalide → ok=false', () => {
    assert.equal(parseArbiterJson('pas de json ici').ok, false);
  });
  it('final_response manquante → ok=false', () => {
    assert.equal(parseArbiterJson('{"consensus":[],"contradictions":[],"confidence_score":50}').ok, false);
  });
  it('confidence hors plage → ok=false', () => {
    assert.equal(parseArbiterJson('{"consensus":[],"contradictions":[],"confidence_score":140,"final_response":"x"}').ok, false);
  });
});

describe('runSecondOpinion', () => {
  it('construit un panel diversifié (1 fournisseur par modèle) et appelle l’arbitre en cas de désaccord', async () => {
    const calls: Call[] = [];
    const legTexts: Record<string, string> = {
      'gemini-3.8-flash': 'Paris est la capitale de la France et la Tour Eiffel mesure trois cents mètres environ.',
      'openrouter/meta-llama/llama-3.3-70b-instruct:free': 'Lyon est une grande ville française connue pour sa gastronomie.',
      'groq/llama-3.3-70b-versatile': 'Marseille est le port principal de la côte méditerranéenne française.',
    };
    const arbiterJson = JSON.stringify({
      consensus: ['Les modèles citent des villes françaises.'],
      contradictions: [{ subject: 'capitale', model_a_claim: 'Paris', model_b_claim: 'Lyon' }],
      confidence_score: 71,
      final_response: 'La capitale de la France est Paris.',
    });
    const executeFn = makeExecute(legTexts, arbiterJson, calls);

    const res = await runSecondOpinion(BASE_REQ, {}, {
      selectModel: async () => fakeDecision(),
      executeFn,
    });

    // Panel : Gemini + LLama (OpenRouter) + Llama Groq — Gemma ignorée (même fournisseur que LLama)
    const panelIds = res.panel.map((l: PanelLeg) => l.modelId);
    assert.deepEqual(panelIds, ['gemini-3.8-flash', 'openrouter/meta-llama/llama-3.3-70b-instruct:free', 'groq/llama-3.3-70b-versatile']);
    assert.equal(res.arbiterUsed, true);
    assert.equal(res.finalResponse, 'La capitale de la France est Paris.');
    assert.equal(res.confidenceScore, 71);
    assert.equal(res.contradictions.length, 1);
    assert.ok(res.contradictions[0].includes('capitale'));
    assert.equal(res.degradedToSingleModel, null);
    // 3 jambes + 1 arbitre
    assert.equal(calls.length, 4);
  });

  it('saute l’arbitre en cas de consensus fort (économie de quota)', async () => {
    const calls: Call[] = [];
    const same = 'Paris est la capitale de la France située au bord de la Seine.';
    const executeFn = makeExecute(
      { 'gemini-3.8-flash': same, 'openrouter/meta-llama/llama-3.3-70b-instruct:free': same, 'groq/llama-3.3-70b-versatile': same },
      '{"consensus":[],"contradictions":[],"confidence_score":99,"final_response":"jamais utilisé"}',
      calls
    );
    const res = await runSecondOpinion(BASE_REQ, {}, {
      selectModel: async () => fakeDecision(),
      executeFn,
    });
    assert.equal(res.arbiterUsed, false);
    assert.equal(calls.length, 3); // pas d’arbitre
    assert.equal(res.finalResponse, same);
    assert.equal(res.confidenceScore, null, 'un accord lexical ne doit pas être présenté comme une confiance factuelle');
    assert.ok(res.agreementRate >= 0.85);
  });

  it('additionne les coûts estimés des jambes et de l’arbitre', async () => {
    const executeFn = async (req: RouterGenerateRequest): Promise<RouterGenerateResponse> => {
      if (req.systemInstruction?.includes('Arbitre')) return textRes('arbiter', 'gemini', '{"consensus":[],"contradictions":[],"confidence_score":70,"final_response":"Synthèse"}', 0.02);
      const id = req.preferredModelId || 'primary';
      return textRes(id, 'test', `Réponse distincte de ${id}.`, 0.01);
    };
    const result = await runSecondOpinion(BASE_REQ, { skipArbiterOnStrongConsensus: false }, {
      selectModel: async () => fakeDecision(),
      executeFn,
    });
    assert.equal(result.estimatedCostEur, 0.05);
  });

  it('échoue honnêtement si toutes les jambes échouent', async () => {
    const executeFn = async () => {
      throw new Error('429 quota épuisé');
    };
    await assert.rejects(
      () => runSecondOpinion(BASE_REQ, {}, { selectModel: async () => fakeDecision(), executeFn }),
      /SECOND_OPINION_EXHAUSTION_ERROR/
    );
  });

  it('une seule jambe viable → résultat sans arbitre, drapeau honnête', async () => {
    const calls: Call[] = [];
    const executeFn = async (req: RouterGenerateRequest) => {
      calls.push({ preferredModelId: req.preferredModelId });
      if (req.preferredModelId === 'gemini-3.8-flash') return textRes('gemini-3.8-flash', 'gemini', 'Paris.');
      throw new Error('indisponible');
    };
    const res = await runSecondOpinion(BASE_REQ, {}, {
      selectModel: async () => fakeDecision(),
      executeFn,
    });
    assert.equal(res.arbiterUsed, false);
    assert.equal(res.finalResponse, 'Paris.');
    assert.equal(res.panel.filter((l) => l.ok).length, 1);
    assert.equal(calls.length, 3);
  });

  it('interdit les outils dans le panel (effet de bord ×N) → modèle unique', async () => {
    const calls: Call[] = [];
    const executeFn = makeExecute({ primary: 'Réponse unique avec outil.' }, '{}', calls);
    const res = await runSecondOpinion(
      { ...BASE_REQ, tools: [{ name: 'search', description: 'd', parameters: {} }] },
      {},
      { selectModel: async () => fakeDecision(), executeFn }
    );
    assert.equal(res.degradedToSingleModel, 'tool_calls_non_multiplicables');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].preferredModelId, undefined);
  });

  it('arbitre renvoyant du JSON invalide → réponse du principal + raison explicite', async () => {
    const calls: Call[] = [];
    const executeFn = makeExecute(
      {
        'gemini-3.8-flash': 'Réponse A sur le climat.',
        'openrouter/meta-llama/llama-3.3-70b-instruct:free': 'Réponse B totalement différente sur l’économie.',
        'groq/llama-3.3-70b-versatile': 'Réponse C autre sujet sur la géographie.',
      },
      'Je ne peux pas répondre en JSON, désolé.',
      calls
    );
    const res = await runSecondOpinion(BASE_REQ, {}, {
      selectModel: async () => fakeDecision(),
      executeFn,
    });
    assert.equal(res.arbiterUsed, false);
    assert.ok(res.arbiterFallbackReason);
    assert.equal(res.finalResponse, 'Réponse A sur le climat.');
  });
});
