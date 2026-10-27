/**
 * MULTI-PROVIDER AI ROUTER — ROUTER ENGINE
 * 
 * Production-grade master routing engine optimizing quality, reliability,
 * cost, latency, and security across Google Gemini, OpenRouter, Groq, and Mistral.
 */

import {
  RouterGenerateRequest,
  RouterGenerateResponse,
  RouterSelectionDecision,
  ModelMetadata,
  RoutingStrategy,
  TaskClassification,
  RouterTelemetryRecord,
} from './types';
import { classifyTask } from './taskClassifier';
import { ModelCatalog } from './modelCatalog';
import { modelMatchesCapabilities, VERIFIED_MODELS_REGISTRY } from './capabilityRegistry';
import { CircuitBreaker } from './circuitBreaker';
import { CostController } from './costController';
import { QualityGate } from './qualityGate';
import { ApiKeyRecord } from '../../types';
import { getStoredApiKeysFromStorage } from '../pricing';
import { apiKeyRecordsToMap, findProviderKeyRecord } from '../accountState';
import { isZeroRetentionActive } from '../zeroRetention';

// Task timeout configuration
function getTimeoutForIntent(classification: TaskClassification): number {
  if (classification.isFastPathCandidate) return 15000;
  if (classification.intent === 'REASONING' || classification.intent === 'DEBUGGING') return 75000;
  if (classification.intent === 'CODING') return 60000;
  if (classification.intent === 'VISION_ANALYSIS' || classification.intent === 'DOCUMENT_ANALYSIS') return 50000;
  if (classification.intent === 'WEB_RESEARCH') return 40000;
  return 35000;
}

export class RouterEngine {
  private static instance: RouterEngine;

  public static getInstance(): RouterEngine {
    if (!RouterEngine.instance) {
      RouterEngine.instance = new RouterEngine();
    }
    return RouterEngine.instance;
  }

  /**
   * Model Selection Pipeline:
   * Task -> Required Capabilities -> Eligible Models -> Budget Filter -> Circuit Breaker -> Ranking -> Selected Model
   */
  public async selectModel(
    classification: TaskClassification,
    strategy: RoutingStrategy = 'ECO',
    preferredModelId?: string,
    apiKeys: ApiKeyRecord[] = []
  ): Promise<RouterSelectionDecision> {
    const catalog = await ModelCatalog.getInstance().getAvailableModels();
    const allModels = Object.values(catalog);

    // 1. If explicit preferred model requested and exists
    if (preferredModelId && catalog[preferredModelId]) {
      const preferred = catalog[preferredModelId];
      const isCompatible = modelMatchesCapabilities(preferred, classification.requiredCapabilities);
      if (isCompatible) {
        const estCost = CostController.calculateEstimate(
          preferred,
          classification.estimatedTokens.input,
          classification.estimatedTokens.output
        );
        return {
          selectedModel: preferred,
          strategy,
          classification,
          routingReason: `Sélection manuelle prioritaire : ${preferred.name}`,
          fallbackChain: this.buildFallbackChain(preferred, allModels, classification),
          isFastPath: classification.isFastPathCandidate,
          estimatedCostEur: estCost.estimatedCostEur,
          isFreeTier: preferred.pricing.isVerifiedFree,
        };
      }
    }

    // 2. Filter eligible models by REQUIRED capabilities (Strict Capability Safety)
    const eligibleModels = allModels.filter((m) =>
      modelMatchesCapabilities(m, classification.requiredCapabilities)
    );

    const candidates = eligibleModels.length > 0 ? eligibleModels : allModels;

    // 3. Filter by Circuit Breaker Health (deprioritize unavailable models)
    const healthyCandidates = candidates.filter(
      (m) => CircuitBreaker.getHealth(m.id) !== 'TEMPORARILY_UNAVAILABLE'
    );
    const usablePool = healthyCandidates.length > 0 ? healthyCandidates : candidates;

    // 4. Ranking based on Strategy
    let ranked: ModelMetadata[] = [];

    if (strategy === 'FREE') {
      // Strictly prefer verified free models
      const freeModels = usablePool.filter((m) => m.pricing.isVerifiedFree);
      if (freeModels.length > 0) {
        ranked = [...freeModels].sort((a, b) => (b.tokensPerSec || 100) - (a.tokensPerSec || 100));
      } else {
        // Fallback to lowest cost model if no free model supports the required capabilities
        ranked = [...usablePool].sort(
          (a, b) => a.pricing.promptPerMillionEur - b.pricing.promptPerMillionEur
        );
      }
    } else if (strategy === 'ECO') {
      // Cheapest model capable of fulfilling requirements reliably
      ranked = [...usablePool].sort((a, b) => {
        // Prefer free first, then lowest prompt cost
        if (a.pricing.isVerifiedFree && !b.pricing.isVerifiedFree) return -1;
        if (!a.pricing.isVerifiedFree && b.pricing.isVerifiedFree) return 1;
        return a.pricing.promptPerMillionEur - b.pricing.promptPerMillionEur;
      });
    } else if (strategy === 'MAX_QUALITY') {
      // Top performing model
      ranked = [...usablePool].sort((a, b) => {
        const aScore = a.capabilities.includes('REASONING') ? 10 : 5;
        const bScore = b.capabilities.includes('REASONING') ? 10 : 5;
        return bScore - aScore;
      });
    } else {
      // BALANCED: Balance quality, latency and cost
      ranked = [...usablePool].sort((a, b) => {
        if (a.pricing.isVerifiedFree && a.tokensPerSec && a.tokensPerSec > 130) return -1;
        if (b.pricing.isVerifiedFree && b.tokensPerSec && b.tokensPerSec > 130) return 1;
        return (a.latencyScoreMs || 400) - (b.latencyScoreMs || 400);
      });
    }

    const selectedModel = ranked[0] || VERIFIED_MODELS_REGISTRY['gemini-3.5-flash'];
    const fallbackChain = this.buildFallbackChain(selectedModel, ranked, classification);

    const estCost = CostController.calculateEstimate(
      selectedModel,
      classification.estimatedTokens.input,
      classification.estimatedTokens.output
    );

    // Build human-readable routing reason
    const routingReason = classification.isFastPathCandidate
      ? `Fast Path : Débit instantané via ${selectedModel.name} (Requête simple sans outils)`
      : `Routage ${strategy} : ${selectedModel.name} (Capacités requises : [${classification.requiredCapabilities.join(', ')}], Coût estimé : ${estCost.estimatedCostEur === 0 ? '0€ (Gratuit)' : `${estCost.estimatedCostEur}€`})`;

    return {
      selectedModel,
      strategy,
      classification,
      routingReason,
      fallbackChain,
      isFastPath: classification.isFastPathCandidate,
      estimatedCostEur: estCost.estimatedCostEur,
      isFreeTier: selectedModel.pricing.isVerifiedFree,
    };
  }

  /**
   * Build capability-safe fallback chain
   */
  private buildFallbackChain(
    primary: ModelMetadata,
    pool: ModelMetadata[],
    classification: TaskClassification
  ): ModelMetadata[] {
    return pool
      .filter((m) => m.id !== primary.id)
      .filter((m) => modelMatchesCapabilities(m, classification.requiredCapabilities))
      .slice(0, 3);
  }

  /**
   * Master Execution Entrypoint with fallback cascade, real cancellation, and quality validation
   */
  public async execute(
    req: RouterGenerateRequest,
    onChunk?: (chunk: string) => void
  ): Promise<RouterGenerateResponse> {
    const startTime = Date.now();
    const requestId = `req_${Math.random().toString(36).substring(2, 9)}`;

    // 1. Task Classification
    const classification = classifyTask(
      req.messages,
      Boolean(req.structuredSchema),
      Boolean(req.tools && req.tools.length > 0)
    );

    // 2. Model Selection
    const decision = await this.selectModel(
      classification,
      req.strategy || 'ECO',
      req.preferredModelId
    );

    const candidateModels = [decision.selectedModel, ...decision.fallbackChain];
    let lastError: any = null;
    let fallbackCount = 0;

    // Timeout duration based on task complexity
    const timeoutMs = getTimeoutForIntent(classification);

    for (let i = 0; i < candidateModels.length; i++) {
      const currentModel = candidateModels[i];
      if (i > 0) fallbackCount++;

      // Real cancellation controller
      const timeoutController = new AbortController();
      const timeoutHandle = setTimeout(() => {
        timeoutController.abort();
      }, timeoutMs);

      // Link external signal if provided
      if (req.signal) {
        req.signal.addEventListener('abort', () => timeoutController.abort(), { once: true });
      }

      try {
        const callStartTime = Date.now();

        // Dispatch call to server proxy route
        const resultText = await this.callProviderEndpoint(
          currentModel,
          req,
          timeoutController.signal,
          onChunk
        );

        clearTimeout(timeoutHandle);
        const generationDurationMs = Date.now() - callStartTime;
        const totalDurationMs = Date.now() - startTime;

        // Record Circuit Breaker success
        CircuitBreaker.recordSuccess(currentModel.id);

        // Quality Gate Evaluation
        const qualityReport = QualityGate.evaluate(
          classification.intent,
          resultText,
          req.structuredSchema
        );

        // Token & Cost Accounting (MEASURED vs ESTIMATED)
        const measuredInTok = classification.estimatedTokens.input;
        const measuredOutTok = Math.ceil(resultText.length / 4);
        const usage = CostController.recordUsage(currentModel, measuredInTok, measuredOutTok);

        const telemetry: RouterTelemetryRecord = {
          requestId,
          timestamp: startTime,
          taskIntent: classification.intent,
          strategy: decision.strategy,
          provider: currentModel.provider,
          modelId: currentModel.id,
          isFastPath: decision.isFastPath,
          fallbackCount,
          generationDurationMs,
          totalDurationMs,
          tokens: usage.tokens,
          cost: usage.cost,
          toolsUsed: req.tools?.map((t) => t.name) || [],
          qualityStatus: qualityReport.status,
          qualityNotes: qualityReport.notes,
        };

        return {
          text: resultText,
          model: currentModel.id,
          provider: currentModel.provider,
          decision,
          telemetry,
        };
      } catch (err: any) {
        clearTimeout(timeoutHandle);
        lastError = err;

        const isTimeout = timeoutController.signal.aborted;
        const status = err.status || (isTimeout ? 408 : undefined);
        const message = err.message || (isTimeout ? 'Request timed out' : 'Unknown error');

        const { isRetryable } = CircuitBreaker.recordFailure(currentModel.id, status, message);

        // Non-recoverable auth or user input error -> abort cascade immediately
        if (!isRetryable) {
          throw new Error(`Erreur d'authentification ou requête invalide (${currentModel.name}) : ${message}`);
        }

        console.warn(`[RouterEngine] Model ${currentModel.name} failed (${message}). Escalating to fallback...`);
      }
    }

    // All candidates failed
    throw new Error(
      `Échec de la cascade multi-fournisseurs après ${fallbackCount + 1} tentatives : ${lastError?.message || 'Services temporairement indisponibles'}`
    );
  }

  /**
   * Transport layer to server routes
   */
  private async callProviderEndpoint(
    model: ModelMetadata,
    req: RouterGenerateRequest,
    signal: AbortSignal,
    onChunk?: (chunk: string) => void
  ): Promise<string> {
    // Seule route publique IA : POST /api/ai/run. Fournisseurs servis par l'orchestrateur serveur.
    const SERVED = ['gemini', 'openrouter', 'groq', 'mistral', 'openai', 'anthropic', 'deepseek', 'qwen', 'agnes'];
    if (!SERVED.includes(model.provider)) {
      throw new Error(`Le fournisseur « ${model.provider} » n'est pas encore servi par la route IA unifiée (/api/ai/run).`);
    }
    const storedKeys = getStoredApiKeysFromStorage();
    const apiKeysMap = apiKeyRecordsToMap(storedKeys);
    const providerKey = findProviderKeyRecord(storedKeys, model.provider)?.key?.trim() || apiKeysMap[model.provider];
    const payload = {
      provider: model.provider,
      model: model.id,
      messages: req.messages,
      systemInstruction: req.systemInstruction,
      temperature: req.temperature,
      maxOutputTokens: req.maxTokens || model.maxOutputTokens,
      apiKeys: apiKeysMap,
      ...(providerKey ? { apiKey: providerKey } : {}),
      zeroRetention: isZeroRetentionActive(),
      stream: Boolean(onChunk),
    };

    const response = await fetch('/api/ai/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      const err: any = new Error(errText || `HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }

    if (onChunk && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const textChunk = decoder.decode(value, { stream: true });
        const lines = textChunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            if (dataStr === '[DONE]') continue;
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed && typeof parsed.error === 'string' && parsed.error) {
                const streamErr: any = new Error(parsed.error);
                streamErr.status = typeof parsed.status === 'number' ? parsed.status : 502;
                if (parsed.code) streamErr.code = parsed.code;
                throw streamErr;
              }
              const piece = parsed.text || parsed.content || parsed.delta || '';
              if (piece) {
                fullText += piece;
                onChunk(piece);
              }
            } catch (parseOrStreamError) {
              if ((parseOrStreamError as any)?.status || (parseOrStreamError as any)?.code) throw parseOrStreamError;
              // Raw chunk
              fullText += dataStr;
              onChunk(dataStr);
            }
          }
        }
      }

      if (!fullText.trim()) throw new Error('Réponse vide du fournisseur : aucun texte reçu.');
      return fullText;
    }

    const data = await response.json();
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    if (!text) throw new Error('Réponse vide du fournisseur : aucun texte reçu.');
    return text;
  }
}
