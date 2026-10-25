/**
 * MULTI-PROVIDER AI ROUTER — CIRCUIT BREAKER & HEALTH TRACKER
 * 
 * Tracks recent failures, prevents cascading crashes, implements exponential backoff
 * with jitter, and distinguishes retryable vs non-retryable errors.
 */

import { ProviderHealthStatus } from './types';

interface FailureRecord {
  failureCount: number;
  lastFailureTime: number;
  lastErrorStatus?: number;
  lastErrorMessage?: string;
  circuitState: ProviderHealthStatus;
}

const CIRCUIT_RESET_COOLDOWN_MS = 60 * 1000; // 1 minute cooldown to probe again
const FAILURE_THRESHOLD_DEGRADED = 2;
const FAILURE_THRESHOLD_UNAVAILABLE = 4;

const modelFailureMap = new Map<string, FailureRecord>();

export class CircuitBreaker {
  /**
   * Check health status of a model or provider
   */
  public static getHealth(id: string): ProviderHealthStatus {
    const record = modelFailureMap.get(id);
    if (!record) return 'HEALTHY';

    const timeSinceLastFailure = Date.now() - record.lastFailureTime;
    if (timeSinceLastFailure > CIRCUIT_RESET_COOLDOWN_MS) {
      // Cooldown expired: probe allowed
      return 'DEGRADED';
    }

    return record.circuitState;
  }

  /**
   * Record a successful execution
   */
  public static recordSuccess(id: string): void {
    modelFailureMap.delete(id);
  }

  /** Vide tout l'état (tests, rechargement de configuration). */
  public static reset(): void {
    modelFailureMap.clear();
  }

  /**
   * Un refus de clé (401/403), un crédit épuisé (402) ou une requête invalide (400/404/422)
   * disent que CETTE clé / CE modèle / CETTE requête est refusé — pas que le fournisseur est en panne.
   * Ils ne doivent jamais faire monter le disjoncteur (sinon quelques clés bidon coupent un fournisseur).
   */
  public static isNonSystemicFailure(status?: number, message?: string): boolean {
    if (status === 400 || status === 401 || status === 402 || status === 403 || status === 404 || status === 422) return true;
    if (!status && message) {
      const msg = message.toLowerCase();
      return msg.includes('api key') || msg.includes('invalid key') || /\b(401|403)\b/.test(msg);
    }
    return false;
  }

  /**
   * Record a failure and determine whether it's retryable
   */
  public static recordFailure(id: string, status?: number, message?: string): {
    isRetryable: boolean;
    circuitState: ProviderHealthStatus;
  } {
    if (CircuitBreaker.isNonSystemicFailure(status, message)) {
      return {
        isRetryable: CircuitBreaker.isErrorRetryable(status, message),
        circuitState: modelFailureMap.get(id)?.circuitState ?? 'HEALTHY',
      };
    }
    const now = Date.now();
    const existing = modelFailureMap.get(id) || {
      failureCount: 0,
      lastFailureTime: now,
      circuitState: 'HEALTHY',
    };

    existing.failureCount++;
    existing.lastFailureTime = now;
    existing.lastErrorStatus = status;
    existing.lastErrorMessage = message;

    // Check error type
    const isRetryable = CircuitBreaker.isErrorRetryable(status, message);

    if (existing.failureCount >= FAILURE_THRESHOLD_UNAVAILABLE) {
      existing.circuitState = 'TEMPORARILY_UNAVAILABLE';
    } else if (existing.failureCount >= FAILURE_THRESHOLD_DEGRADED) {
      existing.circuitState = 'DEGRADED';
    }

    modelFailureMap.set(id, existing);

    return {
      isRetryable,
      circuitState: existing.circuitState,
    };
  }

  /**
   * Determines if an error is transient/recoverable
   */
  public static isErrorRetryable(status?: number, message?: string): boolean {
    if (!status && message) {
      const msg = message.toLowerCase();
      if (msg.includes('429') || msg.includes('rate limit') || msg.includes('timeout') || msg.includes('fetch failed')) {
        return true;
      }
      if (msg.includes('api key') || msg.includes('invalid key') || msg.includes('401') || msg.includes('403')) {
        return false;
      }
    }

    if (!status) return true; // Network or unknown transient

    // 429 = Rate limit, 502/503/504 = Temporary provider outage, 408 = Request timeout
    if (status === 429 || status === 502 || status === 503 || status === 504 || status === 408) {
      return true;
    }

    // 400 = Bad Request, 401/403 = Auth/Key error, 404 = Model Not Found, 422 = Unprocessable
    return false;
  }

  /**
   * Bounded backoff with jitter
   */
  public static async waitBackoff(attempt: number, baseMs = 400): Promise<void> {
    const delay = Math.min(3000, baseMs * Math.pow(2, attempt) + Math.random() * 200);
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}
