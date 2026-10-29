/**
 * MULTI-PROVIDER AI ROUTER — MODEL CATALOG & DYNAMIC DISCOVERY
 * 
 * Fetches dynamic models catalog from backend endpoints with TTL caching,
 * graceful fallback to verified registry, and zero phantom models.
 */

import { ModelMetadata } from './types';
import { VERIFIED_MODELS_REGISTRY } from './capabilityRegistry';
import { liveModelLabel, setLiveModelLabels } from '../liveModelLabels';

interface CachedCatalog {
  timestamp: number;
  models: Record<string, ModelMetadata>;
}

const CATALOG_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes TTL
let inMemoryCatalogCache: CachedCatalog | null = null;

export class ModelCatalog {
  private static instance: ModelCatalog;

  public static getInstance(): ModelCatalog {
    if (!ModelCatalog.instance) {
      ModelCatalog.instance = new ModelCatalog();
    }
    return ModelCatalog.instance;
  }

  /**
   * Get all active models (cached or fallback)
   */
  public async getAvailableModels(forceRefresh = false): Promise<Record<string, ModelMetadata>> {
    const now = Date.now();

    if (
      !forceRefresh &&
      inMemoryCatalogCache &&
      now - inMemoryCatalogCache.timestamp < CATALOG_CACHE_TTL_MS
    ) {
      return inMemoryCatalogCache.models;
    }

    try {
      const response = await fetch('/api/models/live-catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRefresh }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.models) && data.models.length > 0) {
          setLiveModelLabels(data.models);
          const liveMap: Record<string, ModelMetadata> = {};
          for (const [k, v] of Object.entries(VERIFIED_MODELS_REGISTRY)) liveMap[k] = { ...v, name: liveModelLabel(k, v.name) };

          for (const m of data.models) {
            if (m.id) {
              const existing = liveMap[m.id];
              liveMap[m.id] = {
                id: m.id,
                name: liveModelLabel(m.id, m.name || m.label || existing?.name || m.id),
                provider: m.provider || existing?.provider || 'openrouter',
                capabilities: Array.isArray(m.capabilities)
                  ? m.capabilities.map((c: string) => c.toUpperCase())
                  : existing?.capabilities || ['TEXT'],
                contextWindow: m.maxTokens || existing?.contextWindow || 32768,
                maxOutputTokens: existing?.maxOutputTokens || 8192,
                pricing: {
                  promptPerMillionEur: m.inputCostEur ?? existing?.pricing.promptPerMillionEur ?? 0.5,
                  completionPerMillionEur: m.outputCostEur ?? existing?.pricing.completionPerMillionEur ?? 1.5,
                  isVerifiedFree: Boolean(m.isFreeTier || existing?.pricing.isVerifiedFree),
                },
                latencyScoreMs: existing?.latencyScoreMs || 400,
                tokensPerSec: existing?.tokensPerSec || 100,
                status: 'active',
              };
            }
          }

          inMemoryCatalogCache = {
            timestamp: now,
            models: liveMap,
          };
          return liveMap;
        }
      }
    } catch (err) {
      console.warn('[ModelCatalog] Dynamic discovery failed, using verified fallback:', err);
    }

    // Fallback to verified static registry
    inMemoryCatalogCache = {
      timestamp: now,
      models: { ...VERIFIED_MODELS_REGISTRY },
    };
    return inMemoryCatalogCache.models;
  }

  /**
   * Find a specific model by ID
   */
  public async getModel(modelId: string): Promise<ModelMetadata | undefined> {
    const models = await this.getAvailableModels();
    return models[modelId] || VERIFIED_MODELS_REGISTRY[modelId];
  }
}
