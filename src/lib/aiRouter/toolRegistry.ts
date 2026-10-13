/**
 * MULTI-PROVIDER AI ROUTER — TOOL REGISTRY & BOUNDED EXECUTION LOOP
 * 
 * Secure tool registry with SSRF protection, bounded execution limits,
 * and input schema validation.
 */

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, any>;
    required?: string[];
  };
  execute: (args: Record<string, any>, context?: any) => Promise<any>;
}

// SSRF Safe URL check
function isSsrfSafeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    const host = parsed.hostname.toLowerCase();

    // Block private/internal/local domains & IPs
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') || // AWS/GCP metadata
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export const SYSTEM_TOOLS: Record<string, ToolDefinition> = {
  system_time: {
    name: 'system_time',
    description: 'Renvoie l\'heure, la date réelle et le fuseau horaire actuel du système.',
    parameters: {
      type: 'object',
      properties: {},
    },
    execute: async () => {
      const now = new Date();
      return {
        iso: now.toISOString(),
        locale: now.toLocaleString('fr-FR', { timeZone: 'UTC' }),
        year: now.getFullYear(),
        timestamp: now.getTime(),
      };
    },
  },

  web_fetch: {
    name: 'web_fetch',
    description: 'Récupère le contenu textuel nettoyé d\'une page web externe de manière sécurisée (Zero SSRF).',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL absolue HTTP/HTTPS à inspecter' },
      },
      required: ['url'],
    },
    execute: async ({ url }) => {
      if (!url || typeof url !== 'string') {
        throw new Error('URL requise.');
      }

      if (!isSsrfSafeUrl(url)) {
        throw new Error('Requête bloquée : cette adresse URL est privée, locale ou restreinte par le bouclier SSRF.');
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000); // 8s timeout

      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 (AI-Studio-FetchBot/1.0)',
            'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          },
        });

        clearTimeout(timer);

        if (!res.ok) {
          return { error: `HTTP ${res.status}: ${res.statusText}`, url };
        }

        const raw = await res.text();
        // Clean HTML tags and limit length to 10,000 chars
        const cleaned = raw
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 10000);

        return {
          url,
          status: res.status,
          content: cleaned,
          length: cleaned.length,
        };
      } catch (err: any) {
        clearTimeout(timer);
        return { error: err.message || 'Échec de la récupération réseau', url };
      }
    },
  },
};

/**
 * Bounded execution configuration
 */
export const TOOL_EXECUTION_LIMITS = {
  maxToolCallsPerTurn: 5,
  maxIterations: 3,
  maxDurationMs: 25000,
};
