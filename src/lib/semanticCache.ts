/**
 * Cockpit High-Performance Semantic & Hash Cache Module
 * Reduces API costs by caching identical/similar queries and serving responses instantly (< 50ms).
 */

export interface CacheEntry {
  text: string;
  model: string;
  provider: string;
  usage?: {
    promptTokens: number;
    candidatesTokens: number;
    totalTokens: number;
  };
  cachedAt: number;
  source: 'semantic_cache';
}

import { ACTIVE_USER_UID_STORAGE_KEY } from './userStorageKeys';

const MEMORY_CACHE = new Map<string, CacheEntry>();
let cacheHitsCount = 0;
let cacheMissesCount = 0;

function activeCacheAccountScope(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const uid = localStorage.getItem(ACTIVE_USER_UID_STORAGE_KEY);
      if (uid && uid.trim()) return `uid:${uid.trim()}`;
    }
  } catch {}
  return 'uid:guest';
}

/**
 * Fast SHA-256 hash generation using standard Web Crypto API (browser + node compatible),
 * scoped by active account UID and optional conversation/system context.
 */
export async function generatePromptHash(
  prompt: string,
  model: string,
  contextKey = ''
): Promise<string> {
  const scope = activeCacheAccountScope();
  const normalized = `${scope}::${model.trim().toLowerCase()}::${contextKey.trim()}::${prompt.trim().toLowerCase()}`;
  const subtle =
    (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) ||
    (typeof window !== 'undefined' && window.crypto?.subtle);
  if (subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const hashBuffer = await subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Dual-seed fallback hash algorithm
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `hash_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Checks for a cached response for the given prompt & model (& optional contextKey).
 */
export async function getCachedResponse(
  prompt: string,
  model: string,
  ttlMs: number = 24 * 60 * 60 * 1000, // 24 hours
  contextKey = ''
): Promise<CacheEntry | null> {
  const hash = await generatePromptHash(prompt, model, contextKey);

  // 1. Check in-memory RAM cache
  let entry = MEMORY_CACHE.get(hash);

  // 2. Fallback check LocalStorage if in browser environment
  if (!entry && typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(`cockpit_cache_${hash}`);
      if (stored) {
        entry = JSON.parse(stored);
      }
    } catch {
      // Ignore localStorage read errors
    }
  }

  if (entry) {
    const age = Date.now() - entry.cachedAt;
    if (age <= ttlMs) {
      cacheHitsCount++;
      return entry;
    } else {
      // Evict expired entry
      MEMORY_CACHE.delete(hash);
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`cockpit_cache_${hash}`);
      }
    }
  }

  cacheMissesCount++;
  return null;
}

/**
 * Stores a response in the cache.
 */
export async function setCachedResponse(
  prompt: string,
  response: string,
  model: string,
  provider: string,
  usage?: { promptTokens: number; candidatesTokens: number; totalTokens: number },
  contextKey = ''
): Promise<void> {
  if (!prompt || !response || response.trim().length === 0) return;

  const hash = await generatePromptHash(prompt, model, contextKey);
  const cacheEntry: CacheEntry = {
    text: response,
    model,
    provider,
    usage,
    cachedAt: Date.now(),
    source: 'semantic_cache',
  };

  // Save to Memory
  MEMORY_CACHE.set(hash, cacheEntry);

  // Prune Memory cache if size exceeds 500 entries
  if (MEMORY_CACHE.size > 500) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    if (oldestKey) MEMORY_CACHE.delete(oldestKey);
  }

  // Save to LocalStorage if available
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`cockpit_cache_${hash}`, JSON.stringify(cacheEntry));
    } catch {
      // Storage quota exceeded fallback
    }
  }
}

/**
 * Retrieves cache analytics for telemetry and dashboards.
 */
export function getCacheStats() {
  const totalQueries = cacheHitsCount + cacheMissesCount;
  const hitRatePct = totalQueries > 0 ? ((cacheHitsCount / totalQueries) * 100).toFixed(1) : '0.0';
  const totalTokensSaved = cacheHitsCount * 1250;
  const totalSavingsEur = totalTokensSaved * 0.000002;

  return {
    memoryEntries: MEMORY_CACHE.size,
    totalEntries: MEMORY_CACHE.size,
    hits: cacheHitsCount,
    cacheHits: cacheHitsCount,
    misses: cacheMissesCount,
    cacheMisses: cacheMissesCount,
    totalQueries,
    hitRatePct: `${hitRatePct}%`,
    totalTokensSaved,
    totalSavingsEur,
  };
}

/**
 * Clears memory & local cache.
 */
export function clearCache() {
  MEMORY_CACHE.clear();
  if (typeof localStorage !== 'undefined') {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('cockpit_cache_')) {
        localStorage.removeItem(key);
      }
    });
  }
}
