/**
 * MODE « SECOND OPINION » — panel multi-IA parallèle + arbitre de synthèse.
 *
 * Réutilise RouterEngine (classification, capacités, disjoncteur, quality gate,
 * télémétrie, politique de confidentialité serveur) au lieu de la contourner :
 * chaque jambe passe par POST /api/ai/run, donc la politique de rétention zéro
 * et le refus de secrets sont appliqués PAR FOURNISSEUR, jamais contournés.
 *
 * Règles de conception :
 * - Le panel est construit à partir de la chaîne de candidats du routeur
 *   (filtrage par capacités + stratégie), jamais par identifiants en dur.
 * - Un seul fournisseur par panel : la diversité d'avis est réelle, pas cosmétique.
 * - Outils/function calls interdits dans le panel (effets de bord ×N) →
 *   dégradation gracieuse en modèle unique.
 * - Consensus fort mesuré (Jaccard phrase) → l'arbitre est sauté (économie de quota).
 * - L'arbitre produit un JSON strict validé à la parse ; en cas d'échec, la réponse
 *   du modèle principal est rendue avec un drapeau explicite (jamais de fabrication).
 */

import { RouterEngine } from './routerEngine';
import { classifyTask } from './taskClassifier';
import type {
  RouterGenerateRequest,
  RouterGenerateResponse,
  RouterSelectionDecision,
  TaskClassification,
  RoutingStrategy,
  ModelMetadata,
} from './types';

export interface PanelLeg {
  modelId: string;
  provider: string;
  ok: boolean;
  latencyMs: number;
  text?: string;
  error?: string;
}

export interface SecondOpinionResult {
  finalResponse: string;
  consensus: string[];
  contradictions: string[];
  confidenceScore: number | null; // score déclaré par l’arbitre, non calibré ; null si l’arbitre ne l’a pas fourni
  agreementRate: number; // 0-1
  usedModel: string;
  panel: PanelLeg[];
  arbiterUsed: boolean;
  arbiterModel?: string;
  arbiterFallbackReason?: string;
  degradedToSingleModel: string | null; // raison si le panel a été réduit à 1 modèle
  estimatedCostEur: number;
  totalDurationMs: number;
}

export interface SecondOpinionOptions {
  panelSize?: number; // défaut 3
  minPanelSize?: number; // défaut 2 (en dessous → modèle unique)
  strategy?: RoutingStrategy;
  skipArbiterOnStrongConsensus?: boolean; // défaut true
  strongConsensusThreshold?: number; // défaut 0.85
  maxLegCharsForArbiter?: number; // défaut 6000 par réponse de jambe
  perLegTimeoutMs?: number; // défaut 90_000
}

export interface SecondOpinionDeps {
  selectModel?: (
    classification: TaskClassification,
    strategy: RoutingStrategy,
    preferredModelId?: string
  ) => Promise<RouterSelectionDecision>;
  executeFn?: (req: RouterGenerateRequest) => Promise<RouterGenerateResponse>;
}

/** Schéma attendu de la réponse de l'arbitre (validé à la parse, jamais deviné). */
const ARBITER_SCHEMA = {
  type: 'object',
  required: ['consensus', 'contradictions', 'confidence_score', 'final_response'],
  properties: {
    consensus: { type: 'array', items: { type: 'string' } },
    contradictions: {
      type: 'array',
      items: {
        type: 'object',
        required: ['subject', 'model_a_claim', 'model_b_claim'],
        properties: {
          subject: { type: 'string' },
          model_a_claim: { type: 'string' },
          model_b_claim: { type: 'string' },
        },
      },
    },
    confidence_score: { type: 'number', minimum: 0, maximum: 100 },
    final_response: { type: 'string' },
  },
};

const ARBITER_SYSTEM_PROMPT = `Tu es l'Arbitre Stratégique du Cockpit Multi-IA.
Tu reçois la question d'origine de l'utilisateur ainsi que les réponses de plusieurs modèles d'IA distincts.

Ton rôle :
1. Identifier les points de CONSENSUS (vérités partagées et validées par plusieurs modèles).
2. Pointer précisément les CONTRADICTIONS ou hallucinations potentielles entre les modèles.
3. Rédiger la RÉPONSE FINALE consolidée, technique et sans redondance.
4. Évaluer le NIVEAU DE CONFIANCE global (en pourcentage de 0 à 100).

Format de sortie JSON obligatoire (et uniquement ce JSON, sans prose autour) :
{
  "consensus": ["point 1", "point 2"],
  "contradictions": [
    { "subject": "sujet du désaccord", "model_a_claim": "...", "model_b_claim": "..." }
  ],
  "confidence_score": 95,
  "final_response": "Réponse technique rédigée prête pour l'utilisateur..."
}`;

/* ------------------------------------------------------------------ */
/* Heuristiques déterministes (aucune IA pour l'agrégation de base)    */
/* ------------------------------------------------------------------ */

function normalizeSentence(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

function wordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Accord moyen entre toutes les paires de jambes réussies (0 à 1). */
export function computeAgreementRate(texts: string[]): number {
  if (texts.length < 2) return texts.length === 1 ? 1 : 0;
  const sets = texts.map(wordSet);
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      sum += jaccard(sets[i], sets[j]);
      pairs++;
    }
  }
  return pairs === 0 ? 0 : sum / pairs;
}

/** Phrases partagées par au moins `minFraction` des jambes réussies. */
export function extractConsensus(texts: string[], minFraction = 0.5): string[] {
  if (texts.length === 0) return [];
  const needed = Math.max(1, Math.ceil(texts.length * minFraction));
  const counts = new Map<string, { count: number; original: string }>();
  for (const text of texts) {
    const sentences = splitSentences(text);
    const seen = new Set<string>();
    for (const s of sentences) {
      const norm = normalizeSentence(s);
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      const entry = counts.get(norm);
      if (entry) entry.count++;
      else counts.set(norm, { count: 1, original: s });
    }
  }
  return [...counts.entries()]
    .filter(([, v]) => v.count >= needed)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([, v]) => v.original);
}

/** Parse + validation structurelle du JSON de l'arbitre. */
export function parseArbiterJson(raw: string): {
  ok: boolean;
  value?: { consensus: string[]; contradictions: unknown[]; confidenceScore: number; finalResponse: string };
  reason?: string;
} {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return { ok: false, reason: 'Aucun objet JSON dans la réponse de l’arbitre.' };
  let parsed: any;
  try {
    parsed = JSON.parse(match[0]);
  } catch {
    return { ok: false, reason: 'JSON de l’arbitre invalide.' };
  }
  const finalResponse = typeof parsed?.final_response === 'string' ? parsed.final_response.trim() : '';
  if (!finalResponse) return { ok: false, reason: 'final_response manquante dans le JSON de l’arbitre.' };
  const confidence = Number(parsed?.confidence_score);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 100) {
    return { ok: false, reason: 'confidence_score hors de 0-100.' };
  }
  return {
    ok: true,
    value: {
      consensus: Array.isArray(parsed?.consensus) ? parsed.consensus.filter((x: any) => typeof x === 'string') : [],
      contradictions: Array.isArray(parsed?.contradictions) ? parsed.contradictions : [],
      confidenceScore: Math.round(confidence),
      finalResponse,
    },
  };
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…[tronqué]`;
}

function sumEstimatedCosts(responses: Array<RouterGenerateResponse | undefined>): number {
  const total = responses.reduce((sum, response) => {
    const cost = response?.telemetry?.cost?.amountEur;
    return sum + (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : 0);
  }, 0);
  return Number(total.toFixed(6));
}

function buildSingleResult(
  single: RouterGenerateResponse,
  degradedReason: string
): SecondOpinionResult {
  return {
    finalResponse: single.text,
    consensus: [],
    contradictions: [],
    confidenceScore: null,
    agreementRate: 1,
    usedModel: single.model,
    panel: [
      {
        modelId: single.model,
        provider: single.provider,
        ok: true,
        latencyMs: single.telemetry?.generationDurationMs ?? 0,
        text: single.text,
      },
    ],
    arbiterUsed: false,
    degradedToSingleModel: degradedReason,
    estimatedCostEur: single.telemetry?.cost.amountEur ?? 0,
    totalDurationMs: single.telemetry?.totalDurationMs ?? 0,
  };
}

/* ------------------------------------------------------------------ */
/* Point d'entrée                                                      */
/* ------------------------------------------------------------------ */

export async function runSecondOpinion(
  req: RouterGenerateRequest,
  options: SecondOpinionOptions = {},
  deps: SecondOpinionDeps = {}
): Promise<SecondOpinionResult> {
  const t0 = Date.now();
  const panelSize = Math.max(2, options.panelSize ?? 3);
  const minPanelSize = Math.max(2, options.minPanelSize ?? 2);
  const strategy = options.strategy ?? req.strategy ?? 'BALANCED';
  const skipArbiter = options.skipArbiterOnStrongConsensus ?? true;
  const consensusThreshold = options.strongConsensusThreshold ?? 0.85;
  const maxLegChars = options.maxLegCharsForArbiter ?? 6000;

  const selectModel =
    deps.selectModel ??
    ((classification: TaskClassification, s: RoutingStrategy, preferred?: string) =>
      RouterEngine.getInstance().selectModel(classification, s, preferred));
  const executeFn =
    deps.executeFn ?? ((r: RouterGenerateRequest) => RouterEngine.getInstance().execute(r));

  // 0. Garde outils : un function call ne doit jamais être exécuté N fois.
  if (req.tools && req.tools.length > 0) {
    const single = await executeFn(req);
    return buildSingleResult(single, 'tool_calls_non_multiplicables');
  }

  // 1. Chaîne de candidats du routeur (capacités + stratégie + disjoncteur).
  const classification = classifyTask(req.messages, Boolean(req.structuredSchema), false);
  const decision = await selectModel(classification, strategy, req.preferredModelId);
  const chain: ModelMetadata[] = [decision.selectedModel, ...decision.fallbackChain];

  // 2. Diversité réelle : un seul modèle par fournisseur.
  const seenProviders = new Set<string>();
  const panel: ModelMetadata[] = [];
  for (const m of chain) {
    if (seenProviders.has(m.provider)) continue;
    seenProviders.add(m.provider);
    panel.push(m);
    if (panel.length >= panelSize) break;
  }

  // 3. Garde contexte : chaque jambe doit tenir dans sa fenêtre (entrée + marge sortie).
  const estimatedInput = classification.estimatedTokens.input;
  const fitting = panel.filter((m) => m.contextWindow >= estimatedInput * 1.2 + 4096);
  const finalPanel = (fitting.length >= minPanelSize ? fitting : panel).slice(0, panelSize);

  // 4. Panel trop petit → dégradation gracieuse en modèle unique.
  if (finalPanel.length < minPanelSize) {
    const single = await executeFn(req);
    return buildSingleResult(single, 'panel_insuffisant_capacites_ou_fournisseurs');
  }

  // 5. Exécution parallèle tolérante aux pannes (Promise.allSettled : aucune jambe
  //    ne fait échouer le panel ; le signal d'annulation de la requête est propagé).
  const legs = await Promise.allSettled(
    finalPanel.map((m) =>
      executeFn({
        ...req,
        preferredModelId: m.id,
        signal: options.perLegTimeoutMs ? AbortSignal.timeout(options.perLegTimeoutMs) : req.signal,
      })
    )
  );

  const panelLegs: PanelLeg[] = finalPanel.map((m, i) => {
    const settled = legs[i];
    const base = { modelId: m.id, provider: m.provider };
    if (settled.status === 'fulfilled') {
      return { ...base, ok: true, latencyMs: settled.value.telemetry?.generationDurationMs ?? 0, text: settled.value.text };
    }
    const err = settled.reason as Error | undefined;
    return { ...base, ok: false, latencyMs: 0, error: err?.message || 'Échec inconnu' };
  });

  const okLegs = panelLegs.filter((l) => l.ok && l.text && l.text.trim().length > 0);

  // 6. Échec total : erreur honnête (jamais de réponse simulée).
  if (okLegs.length === 0) {
    throw new Error(
      `SECOND_OPINION_EXHAUSTION_ERROR : tous les modèles du panel ont échoué (${panelLegs
        .map((l) => `${l.modelId}: ${l.error}`)
        .join(' ; ')})`
    );
  }

  const successfulResponses = legs.flatMap((leg) => leg.status === 'fulfilled' ? [leg.value] : []);
  const panelCostEur = sumEstimatedCosts(successfulResponses);

  // 7. Une seule jambe viable → on rend son résultat réel, télémétrie incluse.
  if (okLegs.length === 1) {
    const onlyResponse = successfulResponses.find((response) => response.text?.trim());
    if (!onlyResponse) throw new Error('Réponse de panel introuvable après succès déclaré.');
    return {
      ...buildSingleResult(onlyResponse, 'panel_reduit_a_un_seul_modele_viable'),
      panel: panelLegs,
      estimatedCostEur: panelCostEur,
    };
  }

  // 8. Mesure de l'accord (déterministe, sans IA).
  const agreementRate = computeAgreementRate(okLegs.map((l) => l.text!));
  const consensus = extractConsensus(okLegs.map((l) => l.text!));

  // 9. Consensus fort → l'arbitre est sauté : économie de quota et de latence.
  if (skipArbiter && agreementRate >= consensusThreshold) {
    return {
      finalResponse: okLegs[0].text!,
      consensus,
      contradictions: [],
      confidenceScore: null,
      agreementRate,
      usedModel: okLegs[0].modelId,
      panel: panelLegs,
      arbiterUsed: false,
      degradedToSingleModel: null,
      estimatedCostEur: panelCostEur,
      totalDurationMs: Date.now() - t0,
    };
  }

  // 10. Arbitre : synthèse structurée via le même routeur (capacité STRUCTURED_OUTPUT).
  const arbiterPayload = [
    `QUESTION ORIGINALE :`,
    truncate(req.messages[req.messages.length - 1]?.content || '', maxLegChars),
    ``,
    `RÉPONSES DU PANEL D'IA :`,
    ...okLegs.map((l) => `--- ${l.modelId} (${l.provider}) ---\n${truncate(l.text!, maxLegChars)}`),
  ].join('\n');

  const arbiterReq: RouterGenerateRequest = {
    ...req,
    preferredModelId: undefined,
    systemInstruction: ARBITER_SYSTEM_PROMPT,
    messages: [...req.messages, { id: `so-${Date.now()}`, role: 'user', content: arbiterPayload }],
    structuredSchema: ARBITER_SCHEMA,
    tools: undefined,
  };

  try {
    const arbiterRes = await executeFn(arbiterReq);
    const parsed = parseArbiterJson(arbiterRes.text);
    if (parsed.ok && parsed.value) {
      return {
        finalResponse: parsed.value.finalResponse,
        consensus: parsed.value.consensus.length > 0 ? parsed.value.consensus : consensus,
        contradictions: (parsed.value.contradictions as any[]).map((c) =>
          typeof c?.subject === 'string' ? `${c.subject} — « ${c.model_a_claim} » vs « ${c.model_b_claim} »` : String(c)
        ),
        confidenceScore: parsed.value.confidenceScore,
        agreementRate,
        usedModel: arbiterRes.model,
        panel: panelLegs,
        arbiterUsed: true,
        arbiterModel: arbiterRes.model,
        degradedToSingleModel: null,
        estimatedCostEur: sumEstimatedCosts([...successfulResponses, arbiterRes]),
        totalDurationMs: Date.now() - t0,
      };
    }
    // JSON invalide : on ne fabrique rien, on rend le principal avec un drapeau explicite.
    return {
      finalResponse: okLegs[0].text!,
      consensus,
      contradictions: [],
      confidenceScore: null,
      agreementRate,
      usedModel: okLegs[0].modelId,
      panel: panelLegs,
      arbiterUsed: false,
      arbiterFallbackReason: parsed.reason || 'JSON de l’arbitre non valide.',
      degradedToSingleModel: null,
      estimatedCostEur: sumEstimatedCosts([...successfulResponses, arbiterRes]),
      totalDurationMs: Date.now() - t0,
    };
  } catch (err) {
    // L'arbitre lui-même a échoué (toute sa cascade) → réponse du principal, drapeau honnête.
    return {
      finalResponse: okLegs[0].text!,
      consensus,
      contradictions: [],
      confidenceScore: null,
      agreementRate,
      usedModel: okLegs[0].modelId,
      panel: panelLegs,
      arbiterUsed: false,
      arbiterFallbackReason: `Arbitre indisponible : ${err instanceof Error ? err.message : 'erreur inconnue'}`,
      degradedToSingleModel: null,
      estimatedCostEur: panelCostEur,
      totalDurationMs: Date.now() - t0,
    };
  }
}
