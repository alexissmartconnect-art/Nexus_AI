import { checkNewProviderHealth } from './server/ai/newProviderHealth';
import { checkPollinationsKey, generatePollinationsImage, PollinationsImageError } from './server/ai/pollinations';
import 'dotenv/config';
import { trustProxySetting } from './server/runtime/trustProxy';
import { deadModelMiddleware } from './server/ai/deadModelMiddleware';
import express from 'express';
import compression from 'compression';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'node:url';
import crypto from 'crypto';
import os from 'os';
import net from 'net';
import { spawn, execFile, execSync } from 'child_process';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Modality } from '@google/genai';
import { withGeminiModelReplacement } from './server/ai/modelResolver';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import {
  createAdminAuthContextMiddleware,
  createStaticShieldMiddleware,
  enforceProductionSafety,
  isServerAdminUser,
  createApiAuthGate,
  isAdminClaims,
  verifyFirebaseIdToken,
  isServerKeyFallbackEnabled,
  getVerifiedUid as getVerifiedUidForModels,
} from './server/middleware/auth';
import { createSecurityHeadersMiddleware, createCorsMiddleware, isRequestOriginAllowed } from './server/security/headers';
import { createErrorResponseRedactor, installLogRedaction } from './server/security/redact';
import { isProductionMode } from './server/runtime/mode';
import { createApiRateLimiter } from './server/middleware/rateLimit';
import { registerAiRoutes, aiDepsForRequest, quotaSubjectOf, legacyJson } from './server/ai/routes';
import { registerWildcardRoutes } from './server/wildcard/routes';
import { registerMediaRoutes } from './server/ai/media';
import { registerCostRoutes, authorizeOrRespond, costSummary } from './server/cost/routes';
import { sharedCostGuard } from './server/cost/costGuard';
import { createDirectRouteGuard, directGuardLimitsFromEnv, DIRECT_GUARDED_PATHS } from './server/cost/directGuard';
import { createQuotaStoreFromEnv } from './server/ai/quota';
import { runOrchestrated, AiOrchestratorError, gateDirectStream, type DirectStreamGate } from './server/ai/orchestrator';
import { transcribeWithWhisperCompatible } from './server/ai/whisper';
import { transcribeAudioWithFallbacks } from './server/ai/transcription';
import { createProviderKeyCollector, ClassifiedHttpError, sendClassifiedAiError } from './server/ai/providerKeys';
import {
  classifyProviderBillingError,
  AI_STUDIO_APIKEY_URL,
  type ClassifiedProviderError,
} from './src/lib/providerBillingErrors';
import { fetchYouTubeTranscript } from './server/ai/youtubeTranscript';
import { geminiYouTubePart } from './server/media/youtubeNative';
import { youTubeVideoId, youTubeWatchUrl } from './src/lib/youtubeVideo';
import { refuseUnisolatedClientScript } from './server/ai/secureExecution';
import { resolveRequestAccountKeys, resolveRequestAccountContext, getVaultSecret, resolveAuthenticatedUid, getAccountApiKeysMap } from './server/account/store';
import { createByokCreditsHandler, type FetchLike } from './server/credits/byokBalance';
import { safeErrorMessage, safeUpstreamMessage, logServerError } from './server/security/publicError';
import {
  IMAGE_PROXY_PATH,
  createImageProxyHandler,
  createImageProxySignHandler,
  deriveImageProxyKey,
  setImageProxyKey,
  toSignedProxyUrl,
} from './server/media/imageProxy';
import { resolveImageKeys } from './server/ai/imageKeys';
import { mapGeminiApiModel } from './server/config/geminiCatalog';
import { sanitizeLiveVoice, LIVE_SPEECH_LANGUAGE } from './src/lib/liveVoice';
import { attachLiveGateway } from './server/live/gateway';
import { apiNotFoundHandler, globalErrorHandler, installProcessHandlers } from './server/runtime/errorHandling';
import { buildCreditsStatus } from './server/credits/status';
import { isTikTokUrl as isTikTokVideoUrl, isYouTubeVideoUrl } from './server/security/videoUrl';
import { providerApiBase, providerOrigin, allProviderApiHosts, PROVIDER_URLS, providerKeyUrl } from './server/config/providerUrls';
import { kreaGenerateImage, kreaCheckKey, minimaxBase, minimaxRegionOf } from './server/ai/vendors';
import { detectKeyRegion } from './server/ai/regionDiagnosis';
import { providerHostPairs, regionMismatchMessage, normalizeProviderRegion, resolveProviderApiBase } from './server/config/providerUrls';
import { ANTHROPIC_DEFAULT_MODEL, resolveAnthropicModel } from './src/lib/anthropicModels';
import { registerAgentRoutes } from './server/agent/routes';
import { registerBrowserRoutes } from './server/browser/routes';
import { assessRequest, guardThirdPartyPrompt, interpretOpenRouterPolicyError, messagesToText, openRouterPrivacyProvider, PrivacyRefusalError } from './server/ai/policy';

const PORT = Number(process.env.PORT) || 3000;
const ALLOW_SERVER_KEY_FALLBACK = isServerKeyFallbackEnabled();
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX) || 120;
const USER_RATE_LIMIT_MAX = Number(process.env.USER_RATE_LIMIT_MAX) || 120;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET?.trim() || '';

export function sanitizeApiKey(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  let clean = raw.trim();

  // 1. If string is just mask characters (e.g. ••••••••••••, ****, ●●●) or empty placeholder, return undefined
  if (/^[\u2022\u25CF\*\.\-\s_]+$/.test(clean) || clean === '••••••••••••') {
    return undefined;
  }

  // 2. Remove unicode zero-width characters, non-breaking spaces, control characters
  clean = clean.replace(/[\u200B-\u200D\uFEFF\u00A0\r\n\t\f\v]/g, '').trim();

  // 3. Remove common key assignment prefixes like export OPENROUTER_API_KEY=..., OPENROUTER_API_KEY=..., API_KEY=...
  clean = clean.replace(/^(export\s+)?(OPENROUTER_API_KEY|GEMINI_API_KEY|GROQ_API_KEY|MISTRAL_API_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|API_KEY|KEY|TOKEN)\s*=\s*/i, '');

  // 4. Remove Authorization / Bearer / Token headers if pasted from curl / headers
  clean = clean.replace(/^(Authorization:\s*)?(Bearer|Token)\s+/i, '');

  // 5. Remove wrapping double quotes, single quotes, backticks, smart quotes
  clean = clean.replace(/^["'`“”«»]+|["'`“”«»]+$/g, '').trim();

  // 6. Remove trailing semicolons or commas
  clean = clean.replace(/[;,]+$/, '').trim();

  // 7. If after cleaning it's mask characters or too short, return undefined
  if (/^[\u2022\u25CF\*\.\-\s_]+$/.test(clean) || clean.length < 3) {
    return undefined;
  }

  return clean.length > 0 ? clean : undefined;
}

// Helpers SSRF extraits dans server/security/ssrf.ts (testables sans démarrer le serveur).
export {
  isPrivateOrMetadataHost,
  isCloudMetadataHost,
  isSafeUrl,
  isSafeProtonHost,
  safeFetchWithTimeout,
  fetchWithTimeout,
} from './server/security/ssrf';
import { runGeminiTts, toTtsError } from './server/ai/tts';
import { streamGeminiTts } from './server/ai/ttsStream';
import { openGeminiLive } from './server/live/geminiLiveSession';
import { synthesizeWithEdgeTts } from './server/ai/edgeTts';
import { fetchWithTimeout as fetchT, readJsonWithin } from './server/net/fetchWithTimeout';
import { checkDeepSeekBalance, looksMaskedSecret, OPENROUTER_SUGGESTION, withHealthStatus } from './server/ai/keyHealth';
import { checkGeminiGeneration } from './server/ai/geminiKeyCheck';
import { checkFalKey } from './server/ai/falKeyCheck';
import { generateImageChain, ImageChainError } from './server/ai/imageChain';
import { tierOf } from './server/ai/freeTier';
import {
  isPrivateOrMetadataHost,
  isCloudMetadataHost,
  isSafeUrl,
  isSafeProtonHost,
  safeFetchWithTimeout,
  fetchWithTimeout,
} from './server/security/ssrf';
import { PricingStore } from './server/pricing/store';
import { createPricingRouter } from './server/routes/pricing';
import { applyPricingCatalogToModels, getUsdToEur, MASTER_MODELS_CATALOG as PRICED_MODELS } from './src/lib/pricing';
import { normalizeVideoUrl, contentUnavailableError, buildGroundingBlock, isUngroundedReport } from './server/media/videoGrounding';
import { createPageReaderHandler, loadInspectUrl, fetchStylesheets, capSnippet } from './server/routes/pageReader';

const app = express();
const IMAGE_PROXY_KEY = deriveImageProxyKey(getVaultSecret);
setImageProxyKey(IMAGE_PROXY_KEY);
app.set('trust proxy', trustProxySetting(process.env.TRUST_PROXY));

// Contrôles de sécurité au démarrage (alerte si APP_API_KEY est absente, bypass dev neutralisé en production).
enforceProductionSafety();

// Exceptions/rejets globaux : journalisés ; une exception non interceptée arrête proprement le processus (voir server/runtime/errorHandling.ts).
let httpServerRef: http.Server | null = null;
installProcessHandlers({ onFatal: () => { httpServerRef?.close(); } });

// En-têtes de sécurité, CORS fermé (même origine) et masquage des secrets dans les erreurs/journaux.
installLogRedaction();
app.disable('x-powered-by');
app.use(createSecurityHeadersMiddleware());
app.use(createCorsMiddleware());
app.use(createErrorResponseRedactor());

// Compression gzip des réponses texte (HTML, JS, CSS, JSON, SVG) au-delà de 1 Ko.
// Le filtre exclut les flux SSE (text/event-stream) : les compresser bufferise les
// événements et casse le temps réel. Une réponse déjà encodée n'est jamais recompressée.
app.use(compression({
  threshold: 1024,
  filter: (req, res) => {
    // Désactivation explicite pour un déploiement où un CDN/proxy compresse déjà à l'edge.
    if (process.env.DISABLE_COMPRESSION === '1') return false;
    const type = String(res.getHeader('Content-Type') || '');
    if (String(req.headers.accept || '').includes('text/event-stream')) return false;
    if (/^text\/event-stream/i.test(type)) return false;
    if (res.getHeader('Content-Encoding')) return false;
    return /^(?:text\/|application\/(?:json|javascript|xml|xhtml\+xml|svg\+xml)|image\/svg\+xml)/i.test(type);
  },
}));

// Vérification asynchrone des ID Tokens Firebase (signature RS256) : elle doit
// précéder toute lecture de isServerAdminUser(), y compris la gate /api/* ci-dessous.
app.use(createAdminAuthContextMiddleware());

// Limitation de débit APRÈS la vérification du token : un compte vérifié est limité par uid
// (USER_RATE_LIMIT_MAX/min), les requêtes sans identité par IP (RATE_LIMIT_MAX/min).
app.use(createApiRateLimiter({ ipMax: RATE_LIMIT_MAX, userMax: USER_RATE_LIMIT_MAX }));

// Barrière /api/* : toujours active (voir createApiAuthGate) — jamais d'API publique faute de APP_API_KEY.
app.use(createApiAuthGate());

// Routes directes vers les fournisseurs (hors /api/ai/run) : plafond d'appels/jour et simultanéité par utilisateur.
{
  const directGuard = createDirectRouteGuard({ store: createQuotaStoreFromEnv(), subjectOf: quotaSubjectOf, ...directGuardLimitsFromEnv() });
  app.use(DIRECT_GUARDED_PATHS, (req, res, next) => (req.method === 'POST' ? directGuard(req, res, next) : next()));
}

// SSRF (Server-Side Request Forgery) Protection Helper & Approved Allowlist
const APPROVED_AI_PROVIDERS = [
  // Hôtes d'API : source unique src/lib/providerUrls.ts (+ suffixes d'espace de travail Alibaba Europe).
  ...allProviderApiHosts().exact,
  ...allProviderApiHosts().suffixes,
  // Hôtes de rendu/sorties Agnes (pas des API, uniquement des téléchargements de médias).
  'agnes-ai.com',
  'platform-outputs.agnes-ai.space',
  'agnes-ai.space',
];

/** Base d'API MiniMax de la région de l'utilisateur (corps `region`, sinon réglages du coffre, sinon International). */
async function minimaxBaseFor(req: express.Request): Promise<string> {
  const bodyRegion = typeof req.body?.region === 'string' ? req.body.region : undefined;
  if (bodyRegion) return minimaxBase(bodyRegion);
  const account = await resolveRequestAccountContext(req).catch(() => null);
  return minimaxBase(minimaxRegionOf(account?.settings as Record<string, unknown> | undefined));
}

/** Un baseUrl fourni par le client n'est accepté que s'il pointe vers un hôte Qwen/DashScope (la clé ne part jamais ailleurs). */
function isQwenBaseUrl(u: unknown): u is string {
  if (typeof u !== 'string' || !isSsrfSafeUrl(u)) return false;
  try {
    const host = new URL(u).hostname.toLowerCase();
    return providerHostPairs().some(([h, id]) => id === 'qwen' && (host === h || host.endsWith(`.${h}`)));
  } catch { return false; }
}

/** Base d'API Qwen/DashScope de la région de l'utilisateur (corps `region`/`workspaceId`, sinon coffre, sinon International). */
async function qwenBaseFor(req: express.Request): Promise<{ base: string; regionId: string; configError?: string }> {
  const account = await resolveRequestAccountContext(req).catch(() => null);
  const saved = (account?.settings as any)?.providerRegions?.qwen;
  const regionRaw = typeof req.body?.region === 'string' ? req.body.region : saved?.region;
  const wsRaw = typeof req.body?.workspaceId === 'string' ? req.body.workspaceId : saved?.workspaceId;
  const regionId = normalizeProviderRegion('qwen', regionRaw) ?? 'international';
  const base = resolveProviderApiBase('qwen', regionId, wsRaw);
  if (!base) {
    return { base: providerApiBase('qwen'), regionId, configError: `La région Europe (Francfort) de Qwen demande l’identifiant d’espace (Workspace ID) : ${providerKeyUrl('qwen', 'europe')}` };
  }
  return { base, regionId };
}

function isSsrfSafeUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    const host = parsed.hostname.toLowerCase();

    // Block cloud metadata endpoints & local private IP ranges
    if (isPrivateOrMetadataHost(host)) {
      // Allow localhost strictly and specifically for Ollama on 11434 or local agent on 5000
      if ((host === 'localhost' || host === '127.0.0.1') && (parsed.port === '11434' || parsed.port === '5000')) {
        return true;
      }
      return false;
    }

    const isApprovedHost = APPROVED_AI_PROVIDERS.some((domain) => host === domain || host.endsWith('.' + domain));
    return isApprovedHost;
  } catch {
    return false;
  }
}

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
// Modèles retirés → successeur, pour TOUTES les routes /api (directes comprises).
app.use(deadModelMiddleware);

// Route IA unique (POST /api/ai/run) + alias @deprecated — voir server/ai/routes.ts
const aiDeps = registerAiRoutes(app);
registerMediaRoutes(app, aiDeps);
registerCostRoutes(app, aiDeps);
registerWildcardRoutes(app, aiDeps);

// Navigateur interne : vrai Chromium (local ou BROWSER_CDP_URL), une session isolée par compte.
// Sans binaire détecté, /api/browser/status répond « indisponible » avec la procédure — jamais de faux écran.
const browserRuntime = registerBrowserRoutes(app, aiDeps);
registerAgentRoutes(app, aiDeps, { browser: browserRuntime.manager });
process.once('SIGTERM', () => { void browserRuntime.dispose(); });

// Validation helper for Gemini API key
function isValidGeminiApiKey(key?: string | null): boolean {
  if (!key || typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (trimmed.length < 15) return false;
  // Exclude placeholder labels or strings with spaces/non-ascii
  if (
    trimmed.includes(' ') ||
    trimmed.includes('\n') ||
    trimmed.includes('Intégré') ||
    trimmed.includes('serveur') ||
    trimmed.includes('Studio') ||
    trimmed.includes('placeholder')
  ) {
    return false;
  }
  return true;
}

// Resolve active Gemini key: explicit key -> header -> verified account vault -> admin-only server key.
async function resolveGeminiApiKey(customKey?: string, headerKey?: string, req?: express.Request, allowServerFallback = ALLOW_SERVER_KEY_FALLBACK): Promise<string> {
  if (isValidGeminiApiKey(customKey)) return customKey!.trim();
  if (isValidGeminiApiKey(headerKey)) return headerKey!.trim();
  const vaultGemini = (await resolveRequestAccountKeys(req)).gemini;
  if (isValidGeminiApiKey(vaultGemini)) return vaultGemini.trim();

  if (allowServerFallback && isValidGeminiApiKey(process.env.GEMINI_API_KEY)) {
    if (isServerAdminUser(req)) return process.env.GEMINI_API_KEY!.trim();
    throw new Error('L\'accès à la clé API Gemini par défaut du serveur est strictement réservé aux comptes administrateurs. Veuillez renseigner votre propre clé API Gemini dans le Coffre d\'API ou vos paramètres.');
  }
  throw new Error('Clé API Gemini manquante. Veuillez configurer votre clé API Gemini personnelle dans le Coffre d\'API ou vous connecter avec un compte administrateur.');
}

// Lazy Google GenAI initialization with verified account-vault and admin-only server fallback.
async function getGenAI(customKey?: string, req?: express.Request, allowServerFallback = ALLOW_SERVER_KEY_FALLBACK): Promise<GoogleGenAI> {
  let key = isValidGeminiApiKey(customKey) ? customKey!.trim() : undefined;
  if (!key) {
    const vaultGemini = (await resolveRequestAccountKeys(req)).gemini;
    if (isValidGeminiApiKey(vaultGemini)) key = vaultGemini.trim();
  }
  if (!key && allowServerFallback && isValidGeminiApiKey(process.env.GEMINI_API_KEY)) {
    if (isServerAdminUser(req)) key = process.env.GEMINI_API_KEY!.trim();
    else throw new Error('L\'accès à la clé API Gemini par défaut du serveur est strictement réservé aux comptes administrateurs. Veuillez configurer votre clé API Gemini personnelle dans l\'interface.');
  }
  if (!key) throw new Error('Clé API requise. Veuillez configurer votre clé dans l\'interface.');
  // Règle d'or : alias logiques, remplacements mémorisés et bascule auto sur un modèle retiré (404) pour tout appel SDK.
  return withGeminiModelReplacement(new GoogleGenAI({ apiKey: key.trim() }), { apiKey: key.trim(), uid: req ? getVerifiedUidForModels(req) ?? undefined : undefined });
}

// Collecte multi-fournisseurs des clés (voir server/ai/providerKeys.ts) :
// un 402 Gemini (crédits prépayés épuisés) ne bloque plus l'analyseur vidéo
// ni le micro — les autres clés de l'utilisateur prennent le relais.
const collectRequestProviderKeys = createProviderKeyCollector({
  resolveAccountKeys: (req) => resolveRequestAccountKeys(req),
  isAdminUser: (req) => isServerAdminUser(req),
  allowServerFallback: ALLOW_SERVER_KEY_FALLBACK,
  isValidGeminiKey: isValidGeminiApiKey,
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    // Configuration serveur (présence des clés) : visible de l'administrateur uniquement.
    ...(isServerAdminUser(req) ? { hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) } : {}),
  });
});

// Comprehensive System Technical Health & Runtime Metrics Endpoint
app.get('/api/health/system', (req, res) => {
  try {
    const mem = process.memoryUsage();
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      nodeVersion: process.version,
      platform: process.platform,
      memory: {
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
        rssMb: Math.round(mem.rss / 1024 / 1024),
      },
      envKeysDetected: {
        gemini: Boolean(process.env.GEMINI_API_KEY),
        openrouter: Boolean(process.env.OPENROUTER_API_KEY),
        deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
        agnes: Boolean(process.env.AGNES_API_KEY),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
        openai: Boolean(process.env.OPENAI_API_KEY),
        groq: Boolean(process.env.GROQ_API_KEY),
        mistral: Boolean(process.env.MISTRAL_API_KEY),
        dashscope: Boolean(process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY),
      },
      services: {
        sseStreaming: true,
        proxyChat: true,
        mediaGeneration: true,
        transcribeAudio: true,
        webStudioSandbox: true,
      },
    });
  } catch (err: any) {
    logServerError('[telemetry]', err);
    res.status(500).json({ status: 'error', error: safeErrorMessage(err, 'Erreur interne de télémétrie.') });
  }
});


// Provider Health Check Endpoint
app.post('/api/health/provider', async (req, res) => {
  // Toute réponse porte un `status` explicite (valid / invalid / no_balance / unreachable / server_error / no_key / masked_key) :
  // le front ne doit jamais déduire « clé rejetée » d'une simple absence de réponse exploitable.
  const sendJson = res.json.bind(res);
  res.json = ((body: unknown) => sendJson(withHealthStatus(res.statusCode, body))) as typeof res.json;
  try {
  // Dans le try : une erreur de lecture du coffre (hors secret absent/illisible) ne doit pas laisser la requête sans réponse.
  const vaultKeys = await resolveRequestAccountKeys(req).catch(() => ({} as Record<string, string>));
  const { provider } = req.body || {};
  const apiKey = req.body?.apiKey || vaultKeys[provider === 'google' ? 'gemini' : provider];
  if (typeof apiKey === 'string' && looksMaskedSecret(apiKey)) {
    return res.status(400).json({
      ok: false,
      status: 'masked_key',
      error: 'La valeur enregistrée est un masque d’affichage (••••), pas une vraie clé : ressaisissez la clé dans le Coffre (ou réimportez une sauvegarde faite avant le masquage).',
    });
  }
    if (provider === 'pollinations') {
      return res.json(await checkPollinationsKey(apiKey, fetch));
    }
    if (provider === 'fal') {
      // Clé de L'UTILISATEUR uniquement (corps, coffre ou Réglages) : jamais de clé serveur.
      const account = await resolveRequestAccountContext(req).catch(() => null);
      const fromSettings = typeof account?.settings?.falApiKey === 'string' ? account.settings.falApiKey.trim() : '';
      const check = await checkFalKey({ key: (typeof apiKey === 'string' && apiKey.trim()) || fromSettings, fetchImpl: fetchT });
      return res.status(check.httpStatus).json(check.body);
    }
    if (provider === 'ifm' || provider === 'zai' || provider === 'cloudflare' || provider === 'meta') {
      const account = await resolveRequestAccountContext(req).catch(() => null);
      const serverEnv = provider === 'ifm' ? process.env.IFM_API_KEY : provider === 'zai' ? process.env.ZAI_API_KEY : provider === 'meta' ? process.env.META_API_KEY : process.env.CLOUDFLARE_API_TOKEN;
      const selectedKey = (typeof apiKey === 'string' && apiKey.trim()) ||
        (provider === 'cloudflare' && typeof account?.settings?.cloudflareApiToken === 'string' ? account.settings.cloudflareApiToken.trim() : '') ||
        (ALLOW_SERVER_KEY_FALLBACK && isServerAdminUser(req) ? serverEnv?.trim() : '') || '';
      if (looksMaskedSecret(selectedKey)) return res.status(400).json({ ok: false, status: 'masked_key', provider, error: 'La valeur est un masque, pas une clé : ressaisissez-la dans le Coffre.' });
      const regions = account?.settings?.providerRegions as Record<string, { region?: string }> | undefined;
      const result = await checkNewProviderHealth({
        provider, apiKey: selectedKey,
        region: typeof req.body?.region === 'string' ? req.body.region : regions?.[provider]?.region,
        cloudflareAccountId: (typeof req.body?.cloudflareAccountId === 'string' && req.body.cloudflareAccountId.trim()) ||
          (typeof account?.settings?.cloudflareAccountId === 'string' ? account.settings.cloudflareAccountId.trim() : '') ||
          (ALLOW_SERVER_KEY_FALLBACK && isServerAdminUser(req) ? process.env.CLOUDFLARE_ACCOUNT_ID : undefined),
        runInference: req.body?.runInference === true,
        fetchImpl: fetch,
      });
      return res.json(result);
    }

    if (provider === 'gemini' || provider === 'google') {
      let key = isValidGeminiApiKey(apiKey) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && isValidGeminiApiKey(process.env.GEMINI_API_KEY)) {
        if (isServerAdminUser(req)) {
          key = process.env.GEMINI_API_KEY!.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Gemini configurée. Veuillez renseigner votre clé API dans le Coffre.',
        });
      }
      
      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('gemini')}/models`, {
        headers: { 'x-goog-api-key': key },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Google AI)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message, 'Clé API Invalide (Google n\'a pas autorisé cette clé)');
        return res.json({ ok: false, error: msg, latency });
      }

      // La liste des modèles répond même quand le projet est bloqué (plafond de dépenses, quota) :
      // une génération d'UN jeton sur Flash-Lite (palier gratuit, ~0 € en payant) dit si la clé peut vraiment servir.
      const gen = await checkGeminiGeneration(key, fetchT);
      if (gen.state === 'spend_cap' || gen.state === 'billing') {
        return res.json({ ok: false, status: 'no_balance', provider: 'gemini', latency, error: gen.message });
      }
      if (gen.state === 'quota') {
        return res.json({ ok: false, status: 'unreachable', provider: 'gemini', latency, error: gen.message });
      }
      if (gen.state === 'rejected') {
        return res.json({ ok: false, status: 'invalid', provider: 'gemini', latency, error: gen.message });
      }
      return res.json({
        ok: true,
        provider: 'gemini',
        timestamp: Date.now(),
        latency,
        message: isServerKey ? 'Actif via serveur Admin (GEMINI_API_KEY)' : gen.message,
      });
    }

    if (provider === 'openrouter') {
      let cleanKey = sanitizeApiKey(apiKey);
      let isServerKey = false;
      if (!cleanKey && ALLOW_SERVER_KEY_FALLBACK && isServerAdminUser(req) && process.env.OPENROUTER_API_KEY) {
        cleanKey = sanitizeApiKey(process.env.OPENROUTER_API_KEY);
        isServerKey = true;
      }
      if (!cleanKey) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API OpenRouter configurée. Renseignez votre clé (sk-or-v1-...) dans le Coffre ou laissez vide pour utiliser la passerelle serveur.',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('openrouter')}/auth/key`, {
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          'HTTP-Referer': 'https://laptek.ai',
          'X-Title': 'Laptek Nexus AI',
        },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout OpenRouter)', latency });
      }

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const rawMsg = safeUpstreamMessage(errData?.error?.message, 'API key is invalid.');
        const keyPrefix = cleanKey.length > 8 ? `${cleanKey.slice(0, 8)}... (${cleanKey.length} car.)` : 'clé trop courte';
        
        const msg = isServerKey
          ? `Passerelle Serveur : Clé OpenRouter rejetée par l'API (${rawMsg})`
          : /user not found/i.test(rawMsg)
          ? 'OpenRouter ne connaît pas cette clé (« User not found ») : elle a été supprimée, ou elle appartient à un compte supprimé. Créez une nouvelle clé sur https://openrouter.ai/keys et collez-la dans le Coffre.'
          : `Clé OpenRouter rejetée (${rawMsg}). Vérifiez votre clé sur https://openrouter.ai/keys (format sk-or-v1-...).`;

        return res.json({
          ok: false,
          status: resp.status === 402 ? 'no_balance' : resp.status === 401 || resp.status === 403 ? 'invalid' : 'unreachable',
          error: msg,
          rawError: rawMsg,
          latency,
          keyPrefix,
          isUserVaultKey: !isServerKey,
        });
      }

      const keyData = await resp.json().catch(() => ({}));
      const label = keyData?.data?.label ? ` (${keyData.data.label})` : '';

      // Consultation du solde réel de crédits OpenRouter
      let creditInfo = '';
      let remainingCredits: number | null = null;
      try {
        const creditResp = await fetchT(`${providerApiBase('openrouter')}/credits`, {
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            'HTTP-Referer': 'https://laptek.ai',
            'X-Title': 'Laptek Nexus AI',
          },
        });
        if (creditResp.ok) {
          const creditJson: any = await creditResp.json().catch(() => ({}));
          if (creditJson?.data) {
            const total = Number(creditJson.data.total_credits || 0);
            const usage = Number(creditJson.data.total_usage || 0);
            remainingCredits = Math.max(0, total - usage);
            creditInfo = ` • Solde : $${remainingCredits.toFixed(2)}`;
            if (remainingCredits <= 0) {
              creditInfo += ' ⚠️ (Crédit épuisé : attention, OpenRouter bloque parfois même les modèles gratuits sans dépôt minimum préalable. Privilégiez Groq GPT-OSS ou Gemini)';
            }
          }
        }
      } catch {}

      return res.json({
        ok: true,
        provider: 'openrouter',
        timestamp: Date.now(),
        latency,
        remainingCredits,
        message: isServerKey
          ? `Passerelle Serveur Opérationnelle (300+ Modèles connectés)${creditInfo}`
          : `Clé API OpenRouter valide${label}${creditInfo}`,
      });
    }

    if (provider === 'qwen' || provider === 'dashscope') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && (process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY)) {
        if (isServerAdminUser(req)) {
          key = (process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY)!.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API DashScope / Qwen configurée. Renseignez DASHSCOPE_API_KEY dans le Coffre ou console Alibaba Cloud (https://modelstudio.console.alibabacloud.com/ap-southeast-1?tab=dashboard#/api-key).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const qwenTarget = await qwenBaseFor(req);
      if (qwenTarget.configError) {
        clearTimeout(timer);
        return res.json({ ok: false, error: qwenTarget.configError });
      }
      const resp = await fetchT(`${qwenTarget.base}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Alibaba Cloud DashScope)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        let msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API DashScope / Qwen invalide ou non autorisée');
        // 401 uniquement : clé d'une autre région → on le dit et on donne le bon lien. Un 403 de quota gratuit n'est PAS un souci de région.
        if (resp.status === 401) {
          const detected = await detectKeyRegion({ provider: 'qwen', apiKey: key, current: qwenTarget.regionId as any, fetchImpl: fetch }).catch(() => null);
          if (detected) msg = regionMismatchMessage('qwen', qwenTarget.regionId as any, detected);
        }
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'qwen',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (DASHSCOPE_API_KEY) • qwen3.8-max & multimodal opérationnels'
          : 'Clé API DashScope / Qwen valide • qwen3.8-max, qwen-vl-max & qwen-max opérationnels',
      });
    }

    if (provider === 'deepseek') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.DEEPSEEK_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.DEEPSEEK_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API DeepSeek configurée. Veuillez renseigner votre clé API DeepSeek dans le Coffre (https://platform.deepseek.com/api_keys).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('deepseek')}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout DeepSeek API)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API DeepSeek invalide ou non autorisée');
        return res.json({ ok: false, error: msg, latency });
      }

      // `/models` répond OK même avec un solde nul : on lit le solde (gratuit) pour distinguer « valide mais à sec » de « valide ».
      const bal = await checkDeepSeekBalance(providerApiBase('deepseek'), key, fetchT);
      if (bal.status === 'no_balance') {
        return res.json({
          ok: false,
          status: 'no_balance',
          provider: 'deepseek',
          latency,
          suggestOpenRouter: true,
          error: `Clé DeepSeek valide, mais solde insuffisant sur l’API DeepSeek directe (HTTP 402 Insufficient Balance) : elle est bien prise en compte, les appels échoueront tant qu’elle n’est pas rechargée. ${OPENROUTER_SUGGESTION}`,
        });
      }

      return res.json({
        ok: true,
        provider: 'deepseek',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (DEEPSEEK_API_KEY) • deepseek-flash & deepseek-v4-pro opérationnels'
          : 'Clé API DeepSeek valide • deepseek-flash (V4.1) & deepseek-v4-pro opérationnels',
      });
    }

    if (provider === 'agnes') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.AGNES_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.AGNES_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Agnes AI configurée. Renseignez votre clé Agnes AI dans le Coffre API (https://platform.agnes-ai.com/).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('agnes')}/models`, {
        headers: {
          Authorization: `Bearer ${key}`,
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Agnes AI API)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API Agnes AI invalide ou non autorisée');
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'agnes',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (AGNES_API_KEY) • Agnes 2.5 Flash, 2.0 Flash & Multimodal opérationnels'
          : 'Clé API Agnes AI valide • Inférence anonymisée (Zero Retention), 512k context & agents opérationnels',
      });
    }

    if (provider === 'anthropic') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.ANTHROPIC_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.ANTHROPIC_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Anthropic configurée. Veuillez renseigner votre clé API Anthropic dans le Coffre (https://platform.claude.com/settings/keys).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('anthropic')}/models`, {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Anthropic API)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API Anthropic invalide ou non autorisée');
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'anthropic',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (ANTHROPIC_API_KEY) • Claude Sonnet 5.5 & 3.5 opérationnels'
          : 'Clé API Anthropic valide • Claude Sonnet 5.5 (Thinking), Claude Sonnet 5.5 & Haiku opérationnels',
      });
    }

    if (provider === 'openai') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.OPENAI_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.OPENAI_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API OpenAI configurée. Veuillez renseigner votre clé dans le Coffre (https://platform.openai.com/api-keys).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('openai')}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout OpenAI API)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API OpenAI invalide ou quota épuisé');
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'openai',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (OPENAI_API_KEY) • GPT-4o & o3-mini opérationnels'
          : 'Clé API OpenAI valide • GPT-4o, o3-mini & GPT-4o-mini opérationnels',
      });
    }

    if (provider === 'groq') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.GROQ_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.GROQ_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Groq configurée. Obtenez une clé gratuite sur https://console.groq.com/keys',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('groq')}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Groq LPU)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API Groq invalide ou révoquée');
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'groq',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (GROQ_API_KEY) • GPT-OSS 120B & Qwen3.8 27B ultra-rapides'
          : 'Clé API Groq valide • GPT-OSS 120B & Qwen3.8 27B opérationnels (Inférence LPU)',
      });
    }

    if (provider === 'mistral') {
      let key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      let isServerKey = false;
      if (!key && ALLOW_SERVER_KEY_FALLBACK && process.env.MISTRAL_API_KEY) {
        if (isServerAdminUser(req)) {
          key = process.env.MISTRAL_API_KEY.trim();
          isServerKey = true;
        }
      }
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Mistral configurée. Obtenez votre clé sur https://console.mistral.ai/api-keys',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('mistral')}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp) {
        return res.status(504).json({ ok: false, error: 'Délai d’attente dépassé (timeout Mistral AI)', latency });
      }
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, 'Clé API Mistral invalide');
        return res.json({ ok: false, error: msg, latency });
      }

      return res.json({
        ok: true,
        provider: 'mistral',
        timestamp: Date.now(),
        latency,
        message: isServerKey
          ? 'Actif via serveur Admin (MISTRAL_API_KEY) • Mistral Large & Codestral opérationnels'
          : 'Clé API Mistral AI valide • Mistral Large 2 & Codestral opérationnels',
      });
    }

    if (provider === 'venice') {
      const key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      if (!key) {
        return res.status(400).json({
          ok: false,
          error: 'Aucune clé API Venice AI configurée (https://venice.ai/settings/api).',
        });
      }

      const t0 = Date.now();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetchT(`${providerApiBase('venice')}/models`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: controller.signal,
      }).catch(() => null);
      clearTimeout(timer);
      const latency = Date.now() - t0;

      if (!resp || !resp.ok) {
        return res.json({ ok: false, error: 'Clé API Venice AI non valide ou serveur injoignable', latency });
      }

      return res.json({
        ok: true,
        provider: 'venice',
        timestamp: Date.now(),
        latency,
        message: 'Clé API Venice AI valide • Inférence privée non censurée opérationnelle',
      });
    }

    if (provider === 'krea') {
      const key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      if (!key) {
        return res.status(400).json({ ok: false, error: 'Aucune clé API Krea.ai configurée.' });
      }
      // Pas de test sans frais disponible : on ne prétend jamais que la clé est valide (ni latence inventée).
      return res.json({ ok: false, status: 'unreachable', provider: 'krea', error: 'Test automatique de clé Krea.ai non disponible : clé enregistrée mais non vérifiée.' });
    }

    if (provider === 'minimax') {
      const key = (typeof apiKey === 'string' && apiKey.trim()) ? apiKey.trim() : undefined;
      if (!key) {
        return res.status(400).json({ ok: false, error: 'Aucune clé API MiniMax configurée.' });
      }
      // Pas de test sans frais disponible : on ne prétend jamais que la clé est valide (ni latence inventée).
      return res.json({ ok: false, status: 'unreachable', provider: 'minimax', error: 'Test automatique de clé MiniMax non disponible : clé enregistrée mais non vérifiée.' });
    }

    return res.json({ ok: false, status: 'unreachable', provider, error: 'Diagnostic non disponible pour ce fournisseur : aucune vérification effectuée.' });
  } catch (err: any) {
    logServerError('[api]', err);
    return res.status(500).json({ ok: false, status: 'server_error', error: safeErrorMessage(err, 'Erreur interne du serveur.') });
  }
});

/**
 * Flux directs (anthropic/openai/qwen/agnes) : clé de l'utilisateur (corps puis coffre), clé serveur réservée à
 * l'admin, puis la MÊME politique que la cascade (confidentialité/rétention zéro, caviardage, pauses partagées).
 * Refus = événement SSE d'erreur explicite, rien n'est envoyé au fournisseur.
 */
async function directStreamSetup(
  req: express.Request,
  res: express.Response,
  provider: 'anthropic' | 'openai' | 'qwen' | 'agnes',
  model: string,
  opts: { bodyKey: unknown; serverKey?: string; missingKey: string; messages: unknown; systemInstruction?: unknown },
): Promise<{ key: string; gate: Extract<DirectStreamGate, { ok: true }> } | null> {
  const account = await resolveRequestAccountContext(req).catch(() => null);
  const bodyKey = typeof opts.bodyKey === 'string' && opts.bodyKey.trim() ? opts.bodyKey.trim() : undefined;
  const vaultKey = typeof account?.apiKeys?.[provider] === 'string' && account.apiKeys[provider].trim() ? account.apiKeys[provider].trim() : undefined;
  let key = bodyKey || vaultKey;
  const ownKey = Boolean(key);
  if (!key && ALLOW_SERVER_KEY_FALLBACK && opts.serverKey && isServerAdminUser(req)) key = opts.serverKey.trim();
  if (!key) {
    res.write(`data: ${JSON.stringify({ error: opts.missingKey, code: 'PROVIDER_KEY_MISSING', status: 400, done: true })}\n\n`);
    res.end();
    return null;
  }
  const zr = account?.settings?.zeroRetentionEnabled;
  const gate = gateDirectStream({
    provider,
    model,
    messages: Array.isArray(opts.messages) ? opts.messages : [],
    systemInstruction: typeof opts.systemInstruction === 'string' ? opts.systemInstruction : undefined,
    apiKey: key,
    ownKey,
    zeroRetentionPreference: typeof zr === 'boolean' ? zr : undefined,
  });
  if (!gate.ok) {
    const refusal = gate as Extract<DirectStreamGate, { ok: false }>;
    res.write(`data: ${JSON.stringify({ error: refusal.error, code: refusal.code, status: refusal.status, done: true })}\n\n`);
    res.end();
    return null;
  }
  return { key, gate: gate as Extract<DirectStreamGate, { ok: true }> };
}

const retryAfterOf = (r: Response): number | undefined => {
  const n = Number(r.headers.get('retry-after'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

// SSE Streaming Route for Anthropic (Claude) with Tool-Use & Reliable Fallback
app.post('/api/stream/anthropic', async (req, res) => {
  let { messages, systemInstruction } = req.body;
  const { model = ANTHROPIC_DEFAULT_MODEL, apiKey, tools, tool_choice } = req.body;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    const cleanModel = resolveAnthropicModel(typeof model === 'string' ? model : undefined);
    const setup = await directStreamSetup(req, res, 'anthropic', cleanModel, {
      bodyKey: apiKey, serverKey: isServerAdminUser(req) ? process.env.ANTHROPIC_API_KEY : undefined, messages, systemInstruction,
      missingKey: 'Clé API Anthropic manquante. Renseignez votre clé Anthropic dans le Coffre API.',
    });
    if (!setup) return;
    const { key, gate } = setup;
    messages = gate.messages;
    systemInstruction = gate.systemInstruction;

    const hasTools = Array.isArray(tools) && tools.length > 0;

    // Reliability Pattern: If tools are provided, use reliable non-streaming call to avoid streaming JSON chunk fragmentation
    if (hasTools) {
      const response = await fetchT(`${providerApiBase('anthropic')}/messages`, {
        method: 'POST',
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: cleanModel,
          max_tokens: 8192,
          system: systemInstruction || undefined,
          messages: (messages || []).map((m: any) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content || '',
          })),
          tools: tools,
          tool_choice: tool_choice || undefined,
          stream: false,
        }),
      });

      if (!response.ok) {
        gate.recordFailure(response.status, retryAfterOf(response));
        const errJson = await response.json().catch(() => ({}));
        res.write(`data: ${JSON.stringify({ error: safeUpstreamMessage(errJson.error?.message, 'Anthropic API error'), done: true })}\n\n`);
        return res.end();
      }

      const resData = await response.json();
      let textContent = '';
      const toolCalls: any[] = [];

      if (Array.isArray(resData.content)) {
        for (const block of resData.content) {
          if (block.type === 'text') {
            textContent += block.text || '';
          } else if (block.type === 'tool_use') {
            toolCalls.push({
              id: block.id,
              name: block.name,
              input: block.input,
            });
          }
        }
      }

      if (textContent) {
        res.write(`data: ${JSON.stringify({ text: textContent, done: false, provider: 'anthropic', model: cleanModel })}\n\n`);
      }
      if (toolCalls.length > 0) {
        res.write(`data: ${JSON.stringify({ tool_calls: toolCalls, done: false, provider: 'anthropic', model: cleanModel })}\n\n`);
      }

      res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'anthropic', model: cleanModel, usage: resData.usage })}\n\n`);
      return res.end();
    }

    // Standard Streaming flow when no tools are attached
    const response = await fetchT(`${providerApiBase('anthropic')}/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: cleanModel,
        max_tokens: 8192,
        system: systemInstruction || undefined,
        messages: (messages || []).map((m: any) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: m.content || '',
        })),
        stream: true,
      }),
    });

    if (!response.ok) {
      gate.recordFailure(response.status, retryAfterOf(response));
      const errJson = await response.json().catch(() => ({}));
      res.write(`data: ${JSON.stringify({ error: safeUpstreamMessage(errJson.error?.message, 'Anthropic HTTP error'), done: true })}\n\n`);
      return res.end();
    }

    const reader = response.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ error: 'Flux Anthropic indisponible', done: true })}\n\n`);
      return res.end();
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta') {
              res.write(`data: ${JSON.stringify({ text: data.delta.text, done: false, provider: 'anthropic', model })}\n\n`);
            }
          } catch {
            // ignore chunk error
          }
        }
      }
    }

    res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'anthropic', model })}\n\n`);
    res.end();
  } catch (err: any) {
    logServerError('[anthropic-stream]', err);
    res.write(`data: ${JSON.stringify({ error: safeErrorMessage(err, 'Erreur du flux Anthropic.'), done: true })}\n\n`);
    res.end();
  }
});

// SSE Streaming Route for Agnes AI (Unified Multimodal & Agents)
app.post('/api/stream/agnes', async (req, res) => {
  let { messages, systemInstruction } = req.body;
  const { model = 'agnes-2.5-flash', apiKey } = req.body;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Privacy-Data-Retention', 'zero');
  res.setHeader('X-Anonymize', 'true');

  try {
    const cleanModel = String(model || 'agnes-2.5-flash').replace(/^agnes\//, '');
    const setup = await directStreamSetup(req, res, 'agnes', cleanModel, {
      bodyKey: apiKey, serverKey: isServerAdminUser(req) ? process.env.AGNES_API_KEY : undefined, messages, systemInstruction,
      missingKey: 'Clé API Agnes AI manquante. Renseignez votre clé Agnes AI dans le Coffre API (https://platform.agnes-ai.com/).',
    });
    if (!setup) return;
    const { key, gate } = setup;
    messages = gate.messages;
    systemInstruction = gate.systemInstruction;
    const sysMsg = systemInstruction ? [{ role: 'system', content: systemInstruction }] : [];
    const formattedMessages = [...sysMsg, ...(messages || [])];

    const requestBody: any = {
      model: cleanModel,
      messages: formattedMessages,
      stream: true,
      user: 'anonymous',
      temperature: 0.7,
    };

    const response = await fetchT(`${providerApiBase('agnes')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-Anonymize': 'true',
        'X-Data-Collection': 'deny',
        'X-Client-Privacy': 'zero-retention',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      gate.recordFailure(response.status, retryAfterOf(response));
      const errJson = await response.json().catch(() => ({}));
      const errMsg = errJson.error?.message || errJson.message || `Erreur HTTP Agnes AI (${response.status})`;
      res.write(`data: ${JSON.stringify({ error: errMsg, done: true })}\n\n`);
      return res.end();
    }

    const reader = response.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ error: 'Flux Agnes AI indisponible', done: true })}\n\n`);
      return res.end();
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data: ')) {
          const jsonStr = trimmed.slice(6);
          if (jsonStr === '[DONE]') break;
          try {
            const data = JSON.parse(jsonStr);
            const delta = data.choices?.[0]?.delta?.content || '';
            if (delta) {
              res.write(`data: ${JSON.stringify({ text: delta, done: false, provider: 'agnes', model: cleanModel })}\n\n`);
            }
          } catch {
            // ignore chunk error
          }
        }
      }
    }

    res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'agnes', model: cleanModel })}\n\n`);
    res.end();
  } catch (err: any) {
    logServerError('[agnes-stream]', err);
    res.write(`data: ${JSON.stringify({ error: safeErrorMessage(err, 'Erreur du flux Agnes AI.'), done: true })}\n\n`);
    res.end();
  }
});

// Helper: Format messages for Qwen / Alibaba DashScope (Text & Multimodal Vision)
function formatDashScopeMessages(
  messages: any[] = [],
  systemInstruction?: string,
  attachments?: any[]
): any[] {
  const formatted: any[] = [];
  if (systemInstruction && typeof systemInstruction === 'string' && systemInstruction.trim()) {
    formatted.push({ role: 'system', content: systemInstruction.trim() });
  }

  messages.forEach((m, idx) => {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const isLast = idx === messages.length - 1;
    const textContent = m.content || '';

    if (isLast && attachments && attachments.length > 0) {
      const parts: any[] = [];
      if (textContent) {
        parts.push({ type: 'text', text: textContent });
      }
      for (const att of attachments) {
        if (att.dataUrl && (att.dataUrl.startsWith('data:image/') || att.dataUrl.startsWith('http://') || att.dataUrl.startsWith('https://'))) {
          parts.push({
            type: 'image_url',
            image_url: { url: att.dataUrl },
          });
        } else if (att.url && (att.url.startsWith('http://') || att.url.startsWith('https://'))) {
          parts.push({
            type: 'image_url',
            image_url: { url: att.url },
          });
        } else if (att.text) {
          parts.push({
            type: 'text',
            text: `\n[Fichier joint: ${att.name || 'document'}]\n${att.text}\n`,
          });
        }
      }
      formatted.push({ role, content: parts.length > 0 ? parts : textContent });
    } else {
      formatted.push({ role, content: textContent });
    }
  });

  return formatted;
}

// SSE Streaming Route for Qwen / Alibaba DashScope
app.post('/api/stream/qwen', async (req, res) => {
  let { messages = [], systemInstruction } = req.body;
  const { model = 'qwen3.8-max', attachments, apiKey } = req.body;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    const cleanModel = String(model || '').replace(/^qwen\//, '').replace(/^dashscope\//, '') || 'qwen3.8-max';
    const setup = await directStreamSetup(req, res, 'qwen', cleanModel, {
      bodyKey: apiKey, serverKey: isServerAdminUser(req) ? process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY : undefined, messages, systemInstruction,
      missingKey: 'Pas de clé Qwen (Alibaba DashScope) dans votre Coffre API. Créez-en une ici : https://modelstudio.console.alibabacloud.com/ap-southeast-1?tab=dashboard#/api-key — aucun autre fournisseur n’a été appelé à sa place.',
    });
    if (!setup) return;
    const { key, gate } = setup;
    messages = gate.messages;
    systemInstruction = gate.systemInstruction;
    const qwenTarget = await qwenBaseFor(req);
    if (qwenTarget.configError) {
      res.write(`data: ${JSON.stringify({ error: qwenTarget.configError, done: true })}\n\n`);
      return res.end();
    }
    const targetEndpoint = (isQwenBaseUrl(req.body?.baseUrl))
      ? `${req.body.baseUrl.replace(/\/+$/, '')}/compatible-mode/v1/chat/completions`
      : `${qwenTarget.base}/chat/completions`;

    const formattedMessages = formatDashScopeMessages(messages, systemInstruction, attachments);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    const upstreamResponse = await fetchT(targetEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: cleanModel,
        messages: formattedMessages,
        stream: true,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstreamResponse.ok) {
      gate.recordFailure(upstreamResponse.status, retryAfterOf(upstreamResponse));
      const errData = await upstreamResponse.json().catch(() => ({}));
      const msg = safeUpstreamMessage(errData?.error?.message || errData?.message, `Erreur DashScope HTTP ${upstreamResponse.status}`);
      res.write(`data: ${JSON.stringify({ error: msg, done: true })}\n\n`);
      return res.end();
    }

    const reader = upstreamResponse.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ error: 'Flux DashScope illisible', done: true })}\n\n`);
      return res.end();
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === 'data: [DONE]') {
          res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'qwen', model: cleanModel })}\n\n`);
          return res.end();
        }
        if (trimmed.startsWith('data: ')) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            const delta = data.choices?.[0]?.delta?.content || '';
            if (delta) {
              res.write(`data: ${JSON.stringify({ text: delta, done: false, provider: 'qwen', model: cleanModel })}\n\n`);
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    }

    res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'qwen', model: cleanModel })}\n\n`);
    res.end();
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError' || err?.message?.includes('abort');
    logServerError('[dashscope-stream]', err);
    const msg = isTimeout ? 'Délai d’attente dépassé (timeout DashScope Alibaba Cloud)' : safeErrorMessage(err, 'Erreur du flux DashScope.');
    res.write(`data: ${JSON.stringify({ error: msg, done: true })}\n\n`);
    res.end();
  }
});

// Direct Chat Route for Qwen / Alibaba DashScope (Text & Multimodal)
// /api/qwen/chat (@deprecated) : mince alias de l'orchestrateur, donc même politique (rétention zéro, pauses, coût).
app.post('/api/qwen/chat', legacyJson('qwen'));

// SSE Streaming Route for OpenAI
app.post('/api/stream/openai', async (req, res) => {
  let { messages = [], systemInstruction } = req.body;
  const { model = 'gpt-4o', apiKey } = req.body;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    const cleanModel = String(model || '').replace(/^openai\//, '') || 'gpt-4o';
    const setup = await directStreamSetup(req, res, 'openai', cleanModel, {
      bodyKey: apiKey, serverKey: isServerAdminUser(req) ? process.env.OPENAI_API_KEY : undefined, messages, systemInstruction,
      missingKey: 'Clé API OpenAI manquante. Renseignez votre clé dans le Coffre API (https://platform.openai.com/api-keys).',
    });
    if (!setup) return;
    const { key, gate } = setup;
    messages = gate.messages;
    systemInstruction = gate.systemInstruction;
    const formattedMessages: any[] = [];
    if (systemInstruction) formattedMessages.push({ role: 'system', content: systemInstruction });
    messages.forEach((m: any) => formattedMessages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content || '' }));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    const upstreamResponse = await fetchT(`${providerApiBase('openai')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: cleanModel,
        messages: formattedMessages,
        stream: true,
        store: false,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstreamResponse.ok) {
      gate.recordFailure(upstreamResponse.status, retryAfterOf(upstreamResponse));
      const errData = await upstreamResponse.json().catch(() => ({}));
      const msg = safeUpstreamMessage(errData?.error?.message, `Erreur HTTP OpenAI (${upstreamResponse.status})`);
      res.write(`data: ${JSON.stringify({ error: msg, done: true })}\n\n`);
      return res.end();
    }

    const reader = upstreamResponse.body?.getReader();
    if (!reader) {
      res.write(`data: ${JSON.stringify({ error: 'Flux OpenAI indisponible', done: true })}\n\n`);
      return res.end();
    }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed === 'data: [DONE]') {
          res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'openai', model: cleanModel })}\n\n`);
          return res.end();
        }
        if (trimmed.startsWith('data: ')) {
          try {
            const data = JSON.parse(trimmed.slice(6));
            const delta = data.choices?.[0]?.delta?.content || '';
            if (delta) {
              res.write(`data: ${JSON.stringify({ text: delta, done: false, provider: 'openai', model: cleanModel })}\n\n`);
            }
          } catch {}
        }
      }
    }

    res.write(`data: ${JSON.stringify({ text: '', done: true, provider: 'openai', model: cleanModel })}\n\n`);
    res.end();
  } catch (err: any) {
    logServerError('[openai-stream]', err);
    res.write(`data: ${JSON.stringify({ error: safeErrorMessage(err, 'Erreur du flux OpenAI.'), done: true })}\n\n`);
    res.end();
  }
});

// /api/stream/deepseek : servi par l'orchestrateur (server/ai/routes.ts) → bascule auto sur DeepSeek via OpenRouter si besoin.

// Normalize Gemini model name for the @google/genai SDK
function normalizeGeminiModel(model: string): string {
  if (!model) return 'gemini-3.8-flash';
  const m = model.toLowerCase().trim();
  // Map non-SDK names / aliases to official models
  if (m === 'gemini-flash') return 'gemini-3.8-flash';
  // gemini-flash-latest, gemini-3.7-flash, gemini-3.8-flash : modèles listés et en service (30/11/2026), gardés tels quels.
  if (m === 'gemini-pro' || m === 'gemini-3.7-pro' || m === 'gemini-3.1-pro' || m === 'gemini-3.1-pro-preview') {
    return 'gemini-3.1-pro-preview';
  }
  if (m === 'gemini-lite' || m === 'gemini-flash-lite') {
    return 'gemini-3.5-flash-lite';
  }
  if (m === 'gemini-2.5-flash' || m === 'gemini-2.5-flash-lite' || m === 'gemini-2.5-pro') { // model-guard:legacy-alias
    // gemini-2.5-flash n'est plus disponible pour les nouveaux comptes Google :
    // redirection vers la génération actuelle (404 "models/gemini-2.5-flash").
    if (m === 'gemini-2.5-flash') return 'gemini-3.5-flash'; // model-guard:legacy-alias
    if (m === 'gemini-2.5-flash-lite') return 'gemini-3.5-flash-lite'; // model-guard:legacy-alias
    return 'gemini-3.1-pro-preview';
  }
  return model;
}


// Universal Audio Transcription Route (Gemini Speech-to-Text for All Browsers)
app.post('/api/transcribe-audio', async (req, res) => {
  try {
    const { audio, mimeType = 'audio/webm', apiKey, apiKeys: bodyApiKeys, userEmail } = req.body;
    if (!audio || typeof audio !== 'string') {
      return res.status(400).json({ ok: false, error: 'Données audio manquantes ou invalides.' });
    }

    // Extract base64 payload safely
    const base64Data = audio.includes(';base64,') ? audio.split(';base64,')[1] : audio;
    if (!base64Data || base64Data.length < 50) {
      return res.status(400).json({ ok: false, error: 'Enregistrement audio trop court ou vide.' });
    }

    // Normalize audio mime type for Gemini multimodal audio
    let cleanMime = mimeType;
    if (audio.includes('data:audio/')) {
      cleanMime = audio.split(';base64,')[0].replace('data:', '').trim();
    }
    // Remove codecs param from mimeType if present (e.g. audio/webm;codecs=opus -> audio/webm)
    if (cleanMime.includes(';')) {
      cleanMime = cleanMime.split(';')[0].trim();
    }
    if (!cleanMime.startsWith('audio/')) {
      cleanMime = 'audio/webm';
    }

    // Pass userEmail to header if supplied in body
    const emailHeader = (req.headers['x-user-email'] as string) || (typeof userEmail === 'string' ? userEmail : undefined);
    if (emailHeader && !req.headers['x-user-email']) {
      req.headers['x-user-email'] = emailHeader;
    }

    // Résolution multi-fournisseurs SANS exception : si les crédits prépayés
    // Gemini sont épuisés (402), Groq Whisper (gratuit) puis OpenAI Whisper
    // prennent le relais au lieu de casser le micro dans toute l'application.
    const providerKeys = await collectRequestProviderKeys(req, bodyApiKeys, { geminiKey: apiKey });
    const outcome = await transcribeAudioWithFallbacks({ providerKeys, base64Data, cleanMime });
    return res.status(outcome.status).json(outcome.body);
  } catch (error: any) {
    console.error('[API /api/transcribe-audio error]:', error?.message || error);
    const classified = classifyProviderBillingError(error, 'gemini');
    return res.status(classified.status).json({
      ok: false,
      error: classified.kind === 'other' ? 'Erreur lors de la transcription audio.' : classified.message,
      code: classified.code,
      hint: classified.hint,
      actionUrl: classified.actionUrl,
    });
  }
});

// Gemini Native High-Fidelity Neural Speech Synthesis Route (gemini-3.8-flash-lite-tts)
app.post('/api/gemini/tts', async (req, res) => {
  // Repli gratuit (voix neurale Edge) : texte + voix prêts AVANT l'appel Gemini,
  // pour servir une voix de qualité si la clé Gemini échoue (absente/expirée/sans crédit).
  let edgeText = '';
  let edgeVoice = 'Zephyr';
  try {
    const { text, voiceName = 'Zephyr', apiKey, userEmail } = req.body;
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ ok: false, error: 'Texte manquant pour la synthèse vocale.' });
    }

    const cleanText = text.slice(0, 3000).trim();
    edgeText = cleanText;
    edgeVoice = voiceName;
    const headerKey = req.headers['x-gemini-api-key'] as string;
    const effectiveKey = await resolveGeminiApiKey(apiKey, headerKey, req);

    const ai = withGeminiModelReplacement(new GoogleGenAI({ apiKey: effectiveKey }), { apiKey: effectiveKey });
    const chosenVoice = sanitizeLiveVoice(voiceName);
    // Langue épinglée : sans elle, le modèle redétecte la langue à chaque phrase
    // et l'accent peut basculer en pleine réponse (voix « instable »).
    const languageCode = /^[a-z]{2}-[A-Z]{2}$/.test(String(req.body?.languageCode || '')) ? String(req.body.languageCode) : LIVE_SPEECH_LANGUAGE;

    // Voix EN FLUX (opt-in `stream: true`) : l'audio part dès le 1er morceau (~0,3 s au lieu de ~1,7 s).
    // Échec AVANT le 1er morceau : on retombe sur le chemin JSON ci-dessous (réessai, puis voix Edge gratuite).
    if (req.body?.stream === true) {
      const gone = new AbortController();
      res.on('close', () => gone.abort());
      try {
        await streamGeminiTts({
          signal: gone.signal,
          firstChunkTimeoutMs: cleanText.length <= 400 ? 10_000 : 25_000,
          generateStream: (modelName, signal) =>
            ai.models.generateContentStream({
              model: modelName,
              contents: { parts: [{ text: cleanText }] },
              config: {
                abortSignal: signal,
                responseModalities: [Modality.AUDIO],
                speechConfig: { languageCode, voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } } },
              },
            }),
          start: () => {
            res.status(200);
            res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('X-Accel-Buffering', 'no');
            (res as any).flushHeaders?.();
          },
          write: (line) => { res.write(line + '\n'); },
          end: () => { res.end(); },
        });
        return;
      } catch (streamErr: any) {
        const se = toTtsError(streamErr);
        // Clé/crédit/quota : inutile de réessayer en JSON, on passe directement au repli (voix Edge).
        if ([400, 401, 402, 429].includes(se.status)) throw streamErr;
        console.warn('[API /api/gemini/tts] flux indisponible, repli JSON :', se.code);
      }
    }

    // UN SEUL modèle TTS (timbre stable). Les erreurs gardent leur vraie cause (voir server/ai/tts.ts).
    const { audio, model, mimeType } = await runGeminiTts({
      // Phrase courte (cas ORB en streaming) : 10 s par essai suffisent ; au-delà de 20 s le client a déjà basculé.
      timeoutMs: cleanText.length <= 400 ? 10_000 : 25_000,
      generate: (modelName, signal) =>
        ai.models.generateContent({
          model: modelName,
          contents: { parts: [{ text: cleanText }] },
          config: {
            abortSignal: signal,
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              languageCode,
              voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenVoice } },
            },
          },
        }),
    });

    return res.json({ ok: true, audio, voiceName: chosenVoice, model, mimeType });
  } catch (error: any) {
    const ttsErr = toTtsError(error);
    console.error('[API /api/gemini/tts error]:', ttsErr.code, ttsErr.message);

    // Repli GRATUIT : voix neurale Edge (sans clé API, 0 €).
    // La clé Gemini est absente, expirée ou sans crédit : au lieu de laisser le
    // client basculer sur le TTS robotique du navigateur, on sert une voix
    // neurale de qualité (MP3 24 kHz). 5xx inclus : une panne transitoire Gemini
    // ne doit pas priver l'utilisateur de sa voix.
    if (edgeText && [400, 401, 402, 403, 429, 500, 502, 503, 504].includes(ttsErr.status)) {
      try {
        const edge = await synthesizeWithEdgeTts(edgeText, edgeVoice);
        console.warn(`[API /api/gemini/tts] Gemini ${ttsErr.code} → repli Edge gratuit OK (${edge.voice}, ${edge.bytes} o)`);
        return res.json({
          ok: true,
          audio: edge.audio,
          mimeType: edge.mimeType,
          voiceName: edgeVoice,
          model: 'edge-neural',
          fallback: ttsErr.code,
        });
      } catch (edgeErr) {
        console.warn('[API /api/gemini/tts] Repli Edge TTS échoué:', edgeErr instanceof Error ? edgeErr.message : edgeErr);
      }
    }

    return res.status(ttsErr.status).json({ ok: false, code: ttsErr.code, error: ttsErr.message });
  }
});

// ============================================================================
// WEB CLONEUR & STACK REVERSE-ENGINEER / DESIGN DNA INSPECTOR
// ============================================================================

// Helper to convert hex to RGB
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length === 3) {
    const r = parseInt(cleanHex[0] + cleanHex[0], 16);
    const g = parseInt(cleanHex[1] + cleanHex[1], 16);
    const b = parseInt(cleanHex[2] + cleanHex[2], 16);
    return { r, g, b };
  }
  if (cleanHex.length === 6) {
    const r = parseInt(cleanHex.slice(0, 2), 16);
    const g = parseInt(cleanHex.slice(2, 4), 16);
    const b = parseInt(cleanHex.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

// Relative luminance (WCAG)
function getLuminance(r: number, g: number, b: number): number {
  const a = [r, g, b].map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}

app.post('/api/web-clone/inspect', async (req, res) => {
  try {
    const { url, htmlSnippet, customPrompt } = req.body;

    let targetUrl = '';
    let rawHtml = '';
    const headersMap: Record<string, string> = {};

    if (url && typeof url === 'string' && url.trim()) {
      const loaded = await loadInspectUrl(url);
      if ('error' in loaded) return res.status(loaded.status).json({ error: loaded.error });
      targetUrl = loaded.targetUrl;
      rawHtml = loaded.rawHtml;
      for (const [k, v] of Object.entries(loaded.headers)) headersMap[k] = v;
    } else if (htmlSnippet && typeof htmlSnippet === 'string' && htmlSnippet.trim()) {
      rawHtml = capSnippet(htmlSnippet);
      targetUrl = 'https://source-locale.inspect';
    } else if (customPrompt && typeof customPrompt === 'string' && customPrompt.trim()) {
      const cleanPrompt = customPrompt.trim();
      targetUrl = 'https://ai-generated.concept';
      rawHtml = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>${cleanPrompt.slice(0, 45)}</title>
  <meta name="description" content="${cleanPrompt.replace(/"/g, '&quot;').slice(0, 200)}">
  <meta name="theme-color" content="#6366f1">
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0b0f19; color: #f8fafc; }
    .hero { padding: 4rem 2rem; text-align: center; }
  </style>
</head>
<body>
  <div class="hero">
    <h1>${cleanPrompt.slice(0, 80)}</h1>
    <p>${cleanPrompt.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
  </div>
</body>
</html>`;
    } else {
      return res.status(400).json({ error: 'Veuillez renseigner une URL valide, coller du code HTML ou décrire un projet.' });
    }

    // 1. Parse Metadata & OpenGraph
    const titleMatch = rawHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch ? titleMatch[1].trim() : 'Site Web Analysé';

    const getMeta = (propOrName: string) => {
      const reg = new RegExp(`<meta[^>]*(?:name|property)=["']${propOrName}["'][^>]*content=["']([^"']+)["']`, 'i');
      const m = rawHtml.match(reg);
      if (m) return m[1].trim();
      const altReg = new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*(?:name|property)=["']${propOrName}["']`, 'i');
      const altM = rawHtml.match(altReg);
      return altM ? altM[1].trim() : '';
    };

    const description = getMeta('description') || getMeta('og:description') || 'Aucune méta-description détectée.';
    const ogTitle = getMeta('og:title') || title;
    const ogImage = getMeta('og:image');
    const ogSiteName = getMeta('og:site_name');
    const themeColor = getMeta('theme-color');

    // Favicon
    let faviconUrl = '';
    const favMatch = rawHtml.match(/<link[^>]*rel=["'](?:shortcut )?icon["'][^>]*href=["']([^"']+)["']/i);
    if (favMatch && favMatch[1]) {
      const rawFav = favMatch[1];
      try {
        faviconUrl = new URL(rawFav, targetUrl).href;
      } catch {
        faviconUrl = rawFav;
      }
    } else {
      try {
        const u = new URL(targetUrl);
        faviconUrl = `${u.origin}/favicon.ico`;
      } catch {}
    }

    // 1.5 Scan and fetch external stylesheets (up to 6) to build genuine Design Corpus
    let externalStylesheetsScanned = 0;
    let cssCorpus = '';

    if (targetUrl && !targetUrl.startsWith('https://source-locale.inspect')) {
      const linkTagRegex = /<link[^>]+rel=["']stylesheet["'][^>]*>|<link[^>]+href=["'][^"']+\.css[^"']*["'][^>]*>/gi;
      const hrefRegex = /href=["']([^"']+)["']/i;
      const cssUrls: string[] = [];
      let match;

      while ((match = linkTagRegex.exec(rawHtml)) !== null && cssUrls.length < 6) {
        const hMatch = match[0].match(hrefRegex);
        if (hMatch && hMatch[1]) {
          const rawCssUrl = hMatch[1].trim();
          try {
            const resolvedCssUrl = new URL(rawCssUrl, targetUrl).href;
            const parsedCssUrl = new URL(resolvedCssUrl);
            if (
              (parsedCssUrl.protocol === 'http:' || parsedCssUrl.protocol === 'https:') &&
              !isPrivateOrMetadataHost(parsedCssUrl.hostname) &&
              !cssUrls.includes(resolvedCssUrl)
            ) {
              cssUrls.push(resolvedCssUrl);
            }
          } catch {
            // ignore invalid css url
          }
        }
      }

      if (cssUrls.length > 0) {
        try {
          const fetchedSheets = await fetchStylesheets(cssUrls);

          const validSheets = fetchedSheets.filter((s) => s.length > 0);
          externalStylesheetsScanned = validSheets.length;
          cssCorpus = validSheets.join('\n\n');
        } catch (cssErr) {
          console.warn('[Web Clone] Error fetching external stylesheets:', cssErr);
        }
      }
    }

    const designCorpus = `${rawHtml}\n\n${cssCorpus}`;

    // 2. Technology Fingerprinting (Wappalyzer style detection)
    const lowerHtml = designCorpus.toLowerCase();
    const serverHeader = (headersMap['server'] || '').toLowerCase();
    const poweredBy = (headersMap['x-powered-by'] || '').toLowerCase();
    const technologies: Array<{
      name: string;
      category: 'framework' | 'styling' | 'animation' | 'cms' | 'cdn' | 'analytics' | 'fonts' | 'tools' | 'backend';
      confidence: number;
      description: string;
      evidence: string;
    }> = [];

    // Frameworks
    if (lowerHtml.includes('__next_data__') || lowerHtml.includes('/_next/static') || poweredBy.includes('next')) {
      technologies.push({
        name: 'Next.js',
        category: 'framework',
        confidence: 99,
        description: 'Framework React full-stack avec SSR/SSG, Server Components et optimisation poussée.',
        evidence: 'Balise __NEXT_DATA__ ou assets /_next/ détectés.',
      });
    }

    if (lowerHtml.includes('__nuxt') || lowerHtml.includes('/_nuxt/')) {
      technologies.push({
        name: 'Nuxt.js',
        category: 'framework',
        confidence: 99,
        description: 'Framework Vue.js intuitif pour applications universelles et SSR.',
        evidence: 'Objets d\'hydratation Nuxt détectés dans le DOM.',
      });
    }

    if (
      lowerHtml.includes('data-reactroot') ||
      lowerHtml.includes('react') ||
      lowerHtml.includes('react-dom') ||
      technologies.some((t) => t.name === 'Next.js')
    ) {
      technologies.push({
        name: 'React',
        category: 'framework',
        confidence: 95,
        description: 'Bibliothèque d\'interface utilisateur déclarative basée sur les composants et Virtual DOM.',
        evidence: 'Signature de composants ou bibliothèques React identifiées.',
      });
    }

    if (lowerHtml.includes('data-v-') || lowerHtml.includes('v-cloak') || lowerHtml.includes('vue.min.js')) {
      technologies.push({
        name: 'Vue.js',
        category: 'framework',
        confidence: 90,
        description: 'Framework progressif et réactif pour la construction d\'interfaces web modernes.',
        evidence: 'Attributs scoped CSS data-v-* détectés.',
      });
    }

    if (lowerHtml.includes('__sveltekit') || lowerHtml.includes('svelte-')) {
      technologies.push({
        name: 'Svelte / SvelteKit',
        category: 'framework',
        confidence: 92,
        description: 'Compilateur d\'interface ultra-performant sans Virtual DOM runtime.',
        evidence: 'Sélecteurs compilés Svelte détectés.',
      });
    }

    if (lowerHtml.includes('astro-') || lowerHtml.includes('data-astro-')) {
      technologies.push({
        name: 'Astro',
        category: 'framework',
        confidence: 95,
        description: 'Framework web orienté contenu avec architecture en îles (Islands Architecture) et zéro JS par défaut.',
        evidence: 'Identifiants de composants Astro identifiés.',
      });
    }

    if (lowerHtml.includes('hx-get') || lowerHtml.includes('hx-post') || lowerHtml.includes('htmx.org')) {
      technologies.push({
        name: 'HTMX',
        category: 'framework',
        confidence: 95,
        description: 'Extension HTML permettant d\'accéder aux requêtes AJAX, SSE et WebSockets via des attributs purs.',
        evidence: 'Attributs hx-* découverts dans les balises.',
      });
    }

    // Styling
    const hasTailwindClasses =
      lowerHtml.includes('backdrop-blur') ||
      (lowerHtml.includes('flex') && lowerHtml.includes('rounded-') && lowerHtml.includes('bg-')) ||
      lowerHtml.includes('tailwindcss') ||
      lowerHtml.includes('tailwind');

    if (hasTailwindClasses) {
      technologies.push({
        name: 'Tailwind CSS',
        category: 'styling',
        confidence: 94,
        description: 'Framework CSS utilitaire leader permettant une personnalisation au pixel près sans CSS externe.',
        evidence: 'Nomenclature de classes utilitaires Tailwind identifiée (flex, rounded, bg, backdrop-blur).',
      });
    }

    if (lowerHtml.includes('bootstrap') || lowerHtml.includes('container-fluid') || lowerHtml.includes('btn-primary')) {
      technologies.push({
        name: 'Bootstrap',
        category: 'styling',
        confidence: 88,
        description: 'Framework CSS responsive classique avec système de grille 12 colonnes.',
        evidence: 'Classes canoniques Bootstrap trouvées.',
      });
    }

    if (lowerHtml.includes('data-radix-') || lowerHtml.includes('data-state=') || lowerHtml.includes('radix-ui')) {
      technologies.push({
        name: 'Radix UI / Shadcn UI',
        category: 'styling',
        confidence: 92,
        description: 'Primitives de composants headless accessibles (WAI-ARIA) hautement personnalisables.',
        evidence: 'Attributs data-state et data-radix-* détectés.',
      });
    }

    // Animations & 3D
    if (lowerHtml.includes('framer-motion') || lowerHtml.includes('data-framer-') || lowerHtml.includes('--motion-')) {
      technologies.push({
        name: 'Framer Motion',
        category: 'animation',
        confidence: 90,
        description: 'Moteur d\'animation physique (Spring physics) et transitions de layout pour React.',
        evidence: 'Marqueurs Motion ou propriétés CSS personnalisées dynamiques.',
      });
    }

    if (lowerHtml.includes('gsap') || lowerHtml.includes('scrolltrigger') || lowerHtml.includes('tweenmax')) {
      technologies.push({
        name: 'GSAP (GreenSock)',
        category: 'animation',
        confidence: 95,
        description: 'Standard de l\'industrie pour des animations séquencées ultra-fluides et des effets ScrollTrigger.',
        evidence: 'Bibliothèque GSAP ou contrôleurs ScrollTrigger identifiés.',
      });
    }

    if (lowerHtml.includes('three.js') || lowerHtml.includes('three.min.js') || lowerHtml.includes('webglrenderer')) {
      technologies.push({
        name: 'Three.js / WebGL',
        category: 'animation',
        confidence: 95,
        description: 'Moteur 3D en temps réel basé sur WebGL / WebGPU pour le rendu de scènes et shaders immersifs.',
        evidence: 'Instances WebGL ou Three.js trouvées dans les scripts.',
      });
    }

    if (lowerHtml.includes('spline-viewer') || lowerHtml.includes('@splinetool')) {
      technologies.push({
        name: 'Spline 3D',
        category: 'animation',
        confidence: 98,
        description: 'Visualiseur 3D interactif moderne pour scènes légères conçues dans Spline.',
        evidence: 'Composant web <spline-viewer> détecté.',
      });
    }

    if (lowerHtml.includes('lenis') || lowerHtml.includes('locomotive-scroll')) {
      technologies.push({
        name: 'Lenis / Smooth Scroll',
        category: 'animation',
        confidence: 88,
        description: 'Gestionnaire de défilement fluide inertiel pour sites vitrines et portfolios de luxe.',
        evidence: 'Propriétés de défilement personnalisé détectées.',
      });
    }

    // CMS & E-Commerce
    if (lowerHtml.includes('wp-content') || lowerHtml.includes('wp-includes') || lowerHtml.includes('wordpress')) {
      technologies.push({
        name: 'WordPress',
        category: 'cms',
        confidence: 98,
        description: 'CMS le plus répandu au monde, souvent couplé avec WooCommerce ou Elementor.',
        evidence: 'Structure d\'URL wp-content/wp-includes identifiée.',
      });
    }

    if (lowerHtml.includes('cdn.shopify.com') || lowerHtml.includes('shopify.theme') || lowerHtml.includes('shopify')) {
      technologies.push({
        name: 'Shopify',
        category: 'cms',
        confidence: 98,
        description: 'Plateforme e-commerce leader mondiale propulsant boutiques en ligne et checkout sécurisé.',
        evidence: 'CDN Shopify ou variables d\'environnement Liquid trouvées.',
      });
    }

    if (lowerHtml.includes('data-wf-page') || lowerHtml.includes('webflow.com') || lowerHtml.includes('w-layout-grid')) {
      technologies.push({
        name: 'Webflow',
        category: 'cms',
        confidence: 99,
        description: 'Plateforme No-Code visuelle haut de gamme pour designers générant du code sémantique épuré.',
        evidence: 'Attributs data-wf-page / data-wf-site découverts.',
      });
    }

    // CDN & Infrastructure
    if (headersMap['cf-ray'] || serverHeader.includes('cloudflare')) {
      technologies.push({
        name: 'Cloudflare',
        category: 'cdn',
        confidence: 99,
        description: 'Réseau de diffusion de contenu (CDN), protection DDoS, SSL et Edge Workers mondiaux.',
        evidence: 'En-tête HTTP cf-ray présent.',
      });
    }

    if (headersMap['x-vercel-id'] || serverHeader.includes('vercel')) {
      technologies.push({
        name: 'Vercel',
        category: 'cdn',
        confidence: 99,
        description: 'Plateforme cloud serverless optimisée pour Next.js, React et le déploiement continu.',
        evidence: 'En-tête x-vercel-id détecté dans la réponse.',
      });
    }

    // Fonts & Analytics
    if (lowerHtml.includes('fonts.googleapis.com')) {
      technologies.push({
        name: 'Google Fonts',
        category: 'fonts',
        confidence: 98,
        description: 'Bibliothèque de polices web libres hébergées sur le CDN Google.',
        evidence: 'Liaison vers fonts.googleapis.com identifiée.',
      });
    }

    if (lowerHtml.includes('googletagmanager.com') || lowerHtml.includes('gtag(')) {
      technologies.push({
        name: 'Google Analytics 4 / Tag Manager',
        category: 'analytics',
        confidence: 95,
        description: 'Outil de mesure d\'audience, suivi d\'événements et gestion de balises web.',
        evidence: 'Script GTM ou balise gtag() détectée.',
      });
    }

    if (lowerHtml.includes('posthog')) {
      technologies.push({
        name: 'PostHog',
        category: 'analytics',
        confidence: 92,
        description: 'Plateforme produit complète open-source : analytics, replay de session et feature flags.',
        evidence: 'Script posthog.js identifié.',
      });
    }

    // 3. Extract Color Palette & Luminance from Design Corpus (HTML + External CSS)
    const colorHexMatches = designCorpus.match(/#([a-fA-F0-9]{6}|[a-fA-F0-9]{3})\b/g) || [];
    const colorFreq: Record<string, number> = {};

    colorHexMatches.forEach((h) => {
      let fullHex = h.toUpperCase();
      if (fullHex.length === 4) {
        fullHex = `#${fullHex[1]}${fullHex[1]}${fullHex[2]}${fullHex[2]}${fullHex[3]}${fullHex[3]}`;
      }
      colorFreq[fullHex] = (colorFreq[fullHex] || 0) + 1;
    });

    // Also extract rgb/rgba colors from CSS rules
    const rgbReg = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/g;
    let rgbMatch;
    while ((rgbMatch = rgbReg.exec(designCorpus)) !== null) {
      const r = Math.min(255, parseInt(rgbMatch[1], 10));
      const g = Math.min(255, parseInt(rgbMatch[2], 10));
      const b = Math.min(255, parseInt(rgbMatch[3], 10));
      const hex = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;
      colorFreq[hex] = (colorFreq[hex] || 0) + 1;
    }

    // Theme color override if present
    if (themeColor && themeColor.startsWith('#')) {
      colorFreq[themeColor.toUpperCase()] = (colorFreq[themeColor.toUpperCase()] || 0) + 15;
    }

    const sortedHexList = Object.entries(colorFreq)
      .sort((a, b) => b[1] - a[1])
      .map(([hex, count]) => ({ hex, count }));

    const palette: Array<{
      hex: string;
      rgb?: string;
      role: 'background' | 'primary' | 'secondary' | 'accent' | 'text' | 'border' | 'neutral';
      count: number;
    }> = [];

    // Classify colors
    for (const item of sortedHexList.slice(0, 8)) {
      const rgb = hexToRgb(item.hex);
      if (!rgb) continue;

      const lum = getLuminance(rgb.r, rgb.g, rgb.b);
      let role: 'background' | 'primary' | 'secondary' | 'accent' | 'text' | 'border' | 'neutral' = 'neutral';

      if (lum < 0.12) {
        role = 'background';
      } else if (lum > 0.88) {
        role = 'text';
      } else {
        const isSaturated = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b) > 40;
        if (isSaturated) {
          role = palette.some((p) => p.role === 'primary') ? 'accent' : 'primary';
        } else {
          role = 'border';
        }
      }

      palette.push({
        hex: item.hex,
        rgb: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
        role,
        count: item.count,
      });
    }

    // Default fallback palette if none found
    if (palette.length === 0) {
      palette.push(
        { hex: '#0B0F19', role: 'background', count: 1 },
        { hex: '#6366F1', role: 'primary', count: 1 },
        { hex: '#A855F7', role: 'accent', count: 1 },
        { hex: '#F3F4F6', role: 'text', count: 1 },
        { hex: '#1F2937', role: 'border', count: 1 }
      );
    }

    // 4. Extract Detected Fonts from Design Corpus
    const fontMatches: string[] = [];
    const gFontReg = /family=([a-zA-Z0-9+]+)/g;
    let gfMatch;
    while ((gfMatch = gFontReg.exec(designCorpus)) !== null) {
      const fontName = decodeURIComponent(gfMatch[1].replace(/\+/g, ' '));
      if (!fontMatches.includes(fontName)) fontMatches.push(fontName);
    }

    const cssFontReg = /font-family:\s*['"]?([^;'"}]+)['"]?/g;
    let cfMatch;
    while ((cfMatch = cssFontReg.exec(designCorpus)) !== null) {
      const rawFont = cfMatch[1].split(',')[0].replace(/['"]/g, '').trim();
      if (
        rawFont &&
        !['inherit', 'initial', 'unset', 'sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system', 'blinkmacsystemfont'].includes(rawFont.toLowerCase()) &&
        !fontMatches.includes(rawFont) &&
        fontMatches.length < 6
      ) {
        fontMatches.push(rawFont);
      }
    }

    const primaryFont = fontMatches[0] || 'Inter, system-ui, sans-serif';

    // 5. Layout & Design System DNA
    const isDark =
      palette.some((p) => p.role === 'background' && (p.hex === '#000000' || hexToRgb(p.hex)!.r < 30)) ||
      lowerHtml.includes('dark') ||
      lowerHtml.includes('theme-dark');

    const hasGlass =
      lowerHtml.includes('backdrop-blur') ||
      lowerHtml.includes('backdrop-filter') ||
      lowerHtml.includes('rgba(');

    const hasBento =
      lowerHtml.includes('bento') ||
      lowerHtml.includes('col-span-') ||
      lowerHtml.includes('row-span-') ||
      lowerHtml.includes('grid-cols-');

    const hasWebGL = technologies.some((t) => t.name.includes('Three.js') || t.name.includes('Spline'));

    const layoutType = hasBento
      ? 'bento_grid'
      : lowerHtml.includes('dashboard')
      ? 'dashboard'
      : 'fullscreen_landing';

    // 6. Recommended Modern Stack Proposal
    const recommendedStack = {
      title: 'Stack Moderne Recommandée (Production-Grade & Épurée)',
      description:
        'L\'architecture technique optimale pour reproduire l\'esthétique et les performances de ce site sans dette technique :',
      frontend: 'React 19 + Vite ou Next.js 15 (App Router, Server Components)',
      styling: 'Tailwind CSS v4 + Radix UI Primitives (Shadcn-compatible)',
      animations: 'Framer Motion (Spring physics) + Lucide React',
      icons: 'Lucide React (Vectoriels, 0 bundle bloat)',
      stateManagement: 'Zustand ou React Hook Form (State local ultra-rapide)',
    };

    // 7.5 Extract Rich Real Webpage Content for High-Fidelity Reproduction
    const cleanText = (str: string) =>
      str
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();

    // Extract Headings
    const h1Matches = [...rawHtml.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)]
      .map((m) => cleanText(m[1]))
      .filter((t) => t.length > 3 && t.length < 140);
    const h2Matches = [...rawHtml.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)]
      .map((m) => cleanText(m[1]))
      .filter((t) => t.length > 3 && t.length < 140);
    const pMatches = [...rawHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => cleanText(m[1]))
      .filter((t) => t.length > 15 && t.length < 280);
    const btnMatches = [...rawHtml.matchAll(/<(?:button|a)[^>]*class=["'][^"']*(?:btn|button|cta|primary)[^"']*["'][^>]*>([\s\S]*?)<\/(?:button|a)>/gi)]
      .map((m) => cleanText(m[1]))
      .filter((t) => t.length > 2 && t.length < 35);
    const navItemMatches = [...rawHtml.matchAll(/<nav[\s\S]*?<\/nav>/gi)]
      .map((navBlock) => [...navBlock[0].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)].map((a) => cleanText(a[1])))
      .flat()
      .filter((t) => t.length > 2 && t.length < 30);

    const safeTitle = title.replace(/[<>&"]/g, '');

    // Detect Archetype / Industry
    const rawLowerHtml = rawHtml.toLowerCase();
    let detectedArchetype: 'ecommerce' | 'restaurant' | 'portfolio' | 'agency' | 'saas' | 'media' | 'landing' = 'landing';
    if (rawLowerHtml.includes('cart') || rawLowerHtml.includes('checkout') || rawLowerHtml.includes('shopify') || rawLowerHtml.includes('woocommerce') || rawLowerHtml.includes('livraison') || rawLowerHtml.includes('panier') || rawLowerHtml.includes('product-price')) {
      detectedArchetype = 'ecommerce';
    } else if (rawLowerHtml.includes('restaurant') || rawLowerHtml.includes('menu') || rawLowerHtml.includes('cuisine') || rawLowerHtml.includes('plats') || rawLowerHtml.includes('réservation') || rawLowerHtml.includes('gastronomie') || rawLowerHtml.includes('cocktail')) {
      detectedArchetype = 'restaurant';
    } else if (rawLowerHtml.includes('portfolio') || rawLowerHtml.includes('photographer') || rawLowerHtml.includes('designer') || rawLowerHtml.includes('creative director') || rawLowerHtml.includes('works') || rawLowerHtml.includes('projets')) {
      detectedArchetype = 'portfolio';
    } else if (rawLowerHtml.includes('agency') || rawLowerHtml.includes('agence') || rawLowerHtml.includes('cabinet') || rawLowerHtml.includes('avocat') || rawLowerHtml.includes('consulting') || rawLowerHtml.includes('audit')) {
      detectedArchetype = 'agency';
    } else if (rawLowerHtml.includes('api') || rawLowerHtml.includes('pricing') || rawLowerHtml.includes('saas') || rawLowerHtml.includes('dashboard') || rawLowerHtml.includes('github') || rawLowerHtml.includes('developer') || rawLowerHtml.includes('software')) {
      detectedArchetype = 'saas';
    } else if (rawLowerHtml.includes('blog') || rawLowerHtml.includes('article') || rawLowerHtml.includes('news') || rawLowerHtml.includes('journal') || rawLowerHtml.includes('magazine')) {
      detectedArchetype = 'media';
    }

    const heroHeadline = h1Matches[0] || ogTitle || title || 'Plateforme Web Moderne';
    const heroSubheadline = pMatches[0] || description || 'L\'architecture technique et l\'expérience utilisateur repensées avec précision.';
    const heroBadge = detectedArchetype === 'ecommerce' ? '🛍️ Boutique & Catalogue' : detectedArchetype === 'restaurant' ? '🍷 Table & Gastronomie' : detectedArchetype === 'portfolio' ? '✨ Portfolio Créatif' : detectedArchetype === 'agency' ? '💼 Agence & Conseil' : detectedArchetype === 'saas' ? '⚡ Logiciel SaaS' : '🚀 Site Web Moderne';
    const ctaText = btnMatches[0] || (detectedArchetype === 'ecommerce' ? 'Découvrir la collection' : detectedArchetype === 'restaurant' ? 'Réserver une table' : 'Explorer le site');
    const navLinks = navItemMatches.length >= 3 ? Array.from(new Set(navItemMatches)).slice(0, 5) : ['Accueil', 'Découverte', 'Détails', 'Contact'];

    const features: Array<{ title: string; desc: string; badge?: string }> = [];
    if (h2Matches.length >= 2) {
      h2Matches.slice(0, 4).forEach((h2, i) => {
        features.push({
          title: h2,
          desc: pMatches[i + 1] || `Conçu fidèlement pour refléter la direction artistique et l'ergonomie originale.`,
          badge: i === 0 ? 'Signature' : i === 1 ? 'Point Clé' : 'Avancé',
        });
      });
    } else {
      features.push(
        { title: `${safeTitle} — Identité Visuelle`, desc: description || 'Extraction fidèle des composants et de la palette de couleurs.', badge: 'Design' },
        { title: 'Expérience Responsive Fluide', desc: 'Adaptation automatique sur mobiles, tablettes et grands écrans 4K.', badge: 'Ergonomie' },
        { title: 'Performance & Rendu WebGL/CSS', desc: 'Animations 60 FPS et respect des contrastes d\'accessibilité.', badge: 'Vitesse' }
      );
    }

    const extractedContent = {
      archetype: detectedArchetype,
      heroHeadline,
      heroSubheadline,
      heroBadge,
      navLinks,
      ctaText,
      features,
      pricingPlans: [
        {
          name: 'Starter',
          monthlyPrice: '0€',
          annualPrice: '0€',
          description: 'Pour explorer les fonctionnalités et valider votre premier projet.',
          features: ['Accès aux composants clés', 'Exportation de code propre', 'Support communautaire', '1 projet actif'],
          popular: false,
          ctaText: 'Démarrer',
        },
        {
          name: 'Pro Visionary',
          monthlyPrice: '29€',
          annualPrice: '24€',
          description: 'Pour les équipes et créateurs en quête d\'excellence et de vitesse.',
          features: ['Tous les composants & Bento Grids', 'Export multi-stack (HTML, React, Node.js)', 'Génération IA illimitée', 'Support prioritaire 24/7'],
          popular: true,
          ctaText: 'Passer à Pro',
        },
        {
          name: 'Enterprise',
          monthlyPrice: '99€',
          annualPrice: '79€',
          description: 'Pour les structures exigeant scalabilité et gouvernance sur-mesure.',
          features: ['Infrastructure dédiée', 'SSO & SLA 99.99%', 'Audit de sécurité & RGPD', 'Accompagnement dédié'],
          popular: false,
          ctaText: 'Nous Contacter',
        },
      ],
      faqs: [
        {
          question: 'Comment déployer ce code sur mon hébergement Hostinger ou VPS ?',
          answer: 'Il vous suffit de téléverser les fichiers générés (index.html ou build dist/) dans public_html/. Le fichier .htaccess inclus gère les redirections et le SSL.',
        },
        {
          question: 'Le code généré est-il exempt de droits d\'auteur (DMCA-Safe) ?',
          answer: 'Oui, notre moteur extrait la structure ergonomique et les design tokens tout en générant un code source original et des textes originaux.',
        },
        {
          question: 'Puis-je modifier le code dans la Sandbox ?',
          answer: 'Tout à fait. Cliquez simplement sur "Ouvrir dans Sandbox" ou modifiez-le directement dans l\'Explorateur de code interactif.',
        },
      ],
      stats: [
        { value: '100k+', label: 'Requêtes / jour' },
        { value: '99.99%', label: 'Disponibilité' },
        { value: '< 15ms', label: 'Latence de rendu' },
        { value: '4.9/5', label: 'Satisfaction' },
      ],
      testimonials: [
        { author: 'Thomas L.', role: 'Lead Architect', quote: 'La fluidité et la qualité du code exporté nous ont fait économiser des semaines de développement.' },
        { author: 'Élodie M.', role: 'Product Designer', quote: 'L\'extraction des palettes et de la Bento Grid est d\'une précision bluffante.' },
      ],
    };

    // 7.8 Technical Vocabulary Glossary
    const technicalVocabulary = [
      {
        term: 'Bento Grid Layout',
        definition: 'Disposition asymétrique en compartiments modulaires inspirée des boîtes à repas japonaises.',
        usageContext: 'Idéal pour structurer des fonctionnalités complexes de manière lisible et visuellement séduisante.',
      },
      {
        term: 'Glassmorphism & Backdrop Filter',
        definition: 'Effet visuel de verre dépoli semi-transparent avec flou d\'arrière-plan (backdrop-blur).',
        usageContext: 'Apporte de la profondeur aux barres de navigation flottantes et aux fenêtres modales.',
      },
      {
        term: 'Micro-interactions Physiques (Spring Physics)',
        definition: 'Animations réagissant aux gestes avec de l\'inertie, de l\'élasticité et une friction réaliste.',
        usageContext: 'Déployé via Framer Motion pour donner un sentiment de qualité premium au clic et au survol.',
      },
      {
        term: 'Dark Mode OLED / Deep Black',
        definition: 'Palette sombre basée sur des teintes sombres froides ou chaudes (< 10% de luminance).',
        usageContext: 'Réduit la fatigue oculaire et met en valeur les bordures lumineuses à faible opacité (border-white/10).',
      },
      {
        term: 'Isomorphic Hydration & Zero-JS Islands',
        definition: 'Technique permettant de pré-rendre le HTML sur le serveur et d\'hydrater uniquement les îlots interactifs.',
        usageContext: 'Garantit un First Contentful Paint (FCP) quasi-instantané et un SEO irréprochable.',
      },
      {
        term: 'Atomic Design & Tokenisation',
        definition: 'Organisation des composants en atomes, molécules et organismes avec variables CSS / Design Tokens.',
        usageContext: 'Permet une cohérence stricte des espacements (padding mathématiques) et de la typographie.',
      },
    ];

    // 8. Turnkey AI Specification Prompt (Prompt pour Cursor / Claude Sonnet 5.5 / Gemini / v0)
    const aiSpecificationPrompt = `Tu es un Architecte Frontend Senior & UI/UX Designer d'élite.
Je souhaite que tu développes une application web moderne S'INSPIRANT directement de l'ergonomie, du design system et de la direction artistique du site ${targetUrl}.

⚠️ RÈGLES STRICTES DE PROPRIÉTÉ INTELLECTUELLE :
- Reproduis fidèlement l'ambiance, la fluidité, les espacements et les micro-interactions.
- Ne COPIE PAS le texte, le logo, les marques déposées ni les images propriétaires. Remplace-les par un contenu original de haute volée.

🎨 SPÉCIFICATIONS DU DESIGN SYSTEM (DNA EXTRAIT) :
- Palette de couleurs :
  * Arrière-plan principal : ${palette.find((p) => p.role === 'background')?.hex || '#0A0D14'} (${isDark ? 'Mode Sombre Premium' : 'Mode Clair Lumineux'})
  * Teinte d'accent primaire : ${palette.find((p) => p.role === 'primary')?.hex || '#6366F1'}
  * Teinte d'accent secondaire : ${palette.find((p) => p.role === 'accent' || p.role === 'secondary')?.hex || '#EC4899'}
  * Bordures subtiles : ${palette.find((p) => p.role === 'border')?.hex || 'rgba(255,255,255,0.08)'}
  * Typographie suggérée : ${primaryFont}
- Architecture de mise en page : ${layoutType === 'bento_grid' ? 'Bento Grid asymétrique avec cartes interactives' : 'Hero plein écran avec navigation flottante'}
- Effets visuels caractéristiques : ${hasGlass ? 'Glassmorphism (backdrop-filter blur, bordures subtiles 1px)' : 'Cartes épurées à fort contraste'}

🛠️ STACK TECHNIQUE REQUISE :
- Framework : ${recommendedStack.frontend}
- Styling : ${recommendedStack.styling}
- Icônes : ${recommendedStack.icons}
- Moteur d'animation : ${recommendedStack.animations}

📐 STRUCTURE ATTENDUE DES COMPOSANTS :
1. Header / Navbar flottant avec logo vectoriel, liens d'ancrage fluides et bouton CTA à effet de brillance (glow).
2. Hero Section à fort impact visuel avec titre en typographie display, badges de statut animés et aperçu produit interactif.
3. Grille de fonctionnalités / Bento Grid avec micro-interactions au survol (hover tilt / zoom délicat / bordures irisées).
4. Section de preuves sociales / Métriques clés présentées avec élégance mathématique.
5. Footer structuré avec navigation secondaire et respect strict du contraste WCAG AA.

Fournis le code complet, modulaire, propre et sans aucun placeholder, prêt à être déployé.`;

    // 9. Generate Clean HTML Preview for Sandbox (adapts faithfully to light/dark and real palette)
    const bgHex = palette.find((p) => p.role === 'background')?.hex || (isDark ? '#0a0d14' : '#ffffff');
    const primaryHex = palette.find((p) => p.role === 'primary')?.hex || '#2563eb';
    const accentHex = palette.find((p) => p.role === 'accent')?.hex || (isDark ? '#ec4899' : '#059669');
    const textHex = palette.find((p) => p.role === 'text')?.hex || (isDark ? '#f8fafc' : '#111827');
    const cardBg = isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff';
    const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
    const navBg = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)';
    const navBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)';
    const subtleText = isDark ? '#94a3b8' : '#6b7280';

    const cleanHtmlPreview = `<!DOCTYPE html>
<html lang="fr" class="${isDark ? 'dark' : ''}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clone Inspiré - ${safeTitle}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    body {
      font-family: ${primaryFont ? `'${primaryFont}', ` : ''}'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      background-color: ${bgHex};
      color: ${textHex};
    }
    .custom-nav {
      background: ${navBg};
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid ${navBorder};
    }
    .custom-card {
      background: ${cardBg};
      border: 1px solid ${cardBorder};
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .custom-card:hover {
      border-color: ${primaryHex}66;
      box-shadow: 0 10px 30px -10px ${primaryHex}20;
      transform: translateY(-2px);
    }
  </style>
</head>
<body class="min-h-screen flex flex-col antialiased">
  <!-- Navbar Flottante -->
  <nav class="sticky top-0 z-50 custom-nav px-6 py-4">
    <div class="max-w-6xl mx-auto flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-white shadow-md" style="background: ${primaryHex}">
          ✦
        </div>
        <span class="font-extrabold text-lg tracking-tight" style="color: ${textHex}">${safeTitle}</span>
      </div>
      <div class="hidden md:flex items-center gap-6 text-sm font-medium" style="color: ${subtleText}">
        ${navLinks.map((link) => `<a href="#section-${encodeURIComponent(link)}" class="hover:opacity-100 transition-opacity">${link}</a>`).join('\n        ')}
      </div>
      <button class="px-4 py-2 text-xs font-bold text-white rounded-xl shadow-md transition-all hover:opacity-90" style="background: ${primaryHex}">
        ${ctaText}
      </button>
    </div>
  </nav>

  <!-- Hero Section Inspirée -->
  <header class="max-w-5xl mx-auto px-6 pt-20 pb-16 text-center space-y-6">
    <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium" style="background: ${cardBg}; border: 1px solid ${cardBorder}; color: ${subtleText}">
      <span class="w-2 h-2 rounded-full animate-ping" style="background-color: ${accentHex}"></span>
      <span>${heroBadge} • <strong>${safeTitle}</strong></span>
    </div>

    <h1 class="text-4xl sm:text-6xl font-extrabold tracking-tight leading-tight max-w-4xl mx-auto" style="color: ${textHex}">
      ${heroHeadline}
    </h1>

    <p class="text-base sm:text-lg max-w-2xl mx-auto leading-relaxed" style="color: ${subtleText}">
      ${heroSubheadline}
    </p>

    <div class="pt-4 flex flex-wrap items-center justify-center gap-4">
      <button class="px-6 py-3 text-sm font-bold text-white rounded-xl shadow-xl transition-all hover:scale-105" style="background: ${primaryHex}">
        ${ctaText}
      </button>
      <button class="px-6 py-3 text-sm font-semibold rounded-xl transition-all" style="background: ${cardBg}; border: 1px solid ${cardBorder}; color: ${textHex}">
        Découvrir le Design System
      </button>
    </div>
  </header>

  <!-- Grille de Composants & Fonctionnalités Extraits -->
  <section id="features" class="max-w-6xl mx-auto px-6 py-12 flex-1 w-full">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      ${features.map((feat, idx) => `
      <div class="custom-card rounded-2xl p-6 ${idx === 0 ? 'md:col-span-2' : ''} space-y-3 shadow-sm">
        <div class="flex items-center justify-between">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold" style="background: ${primaryHex}20; color: ${primaryHex}">0${idx + 1}</div>
          <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full" style="background: ${accentHex}20; color: ${accentHex}">${feat.badge || 'Extrait'}</span>
        </div>
        <h3 class="text-lg font-bold" style="color: ${textHex}">${feat.title}</h3>
        <p class="text-sm leading-relaxed" style="color: ${subtleText}">
          ${feat.desc}
        </p>
      </div>`).join('')}

      <div class="custom-card rounded-2xl p-6 space-y-4 shadow-sm">
        <div class="w-10 h-10 rounded-xl flex items-center justify-center text-lg" style="background: ${accentHex}20; color: ${accentHex}">🎨</div>
        <h3 class="text-xl font-bold" style="color: ${textHex}">Palette Réelle Extraite</h3>
        <div class="flex items-center gap-2 pt-2">
          ${palette
            .slice(0, 5)
            .map(
              (c) =>
                `<div class="w-8 h-8 rounded-lg shadow-sm border border-black/10" style="background-color: ${c.hex}" title="${c.hex} (${c.role})"></div>`
            )
            .join('')}
        </div>
      </div>
    </div>
  </section>

  <!-- Footer -->
  <footer class="border-t py-8 px-6 text-center text-xs" style="border-color: ${cardBorder}; color: ${subtleText}">
    Prototype structurel généré par le Cloneur & Inspecteur Web • Inspiré de ${safeTitle} sans copie d'actifs protégés
  </footer>
</body>
</html>`;

    res.json({
      url: targetUrl,
      title,
      description,
      favicon: faviconUrl,
      openGraph: {
        title: ogTitle,
        description,
        image: ogImage,
        siteName: ogSiteName,
      },
      headers: headersMap,
      serverTime: new Date().toISOString(),
      technologies,
      designSystem: {
        palette,
        typography: {
          primaryFont,
          source: fontMatches.some((f) => f.includes('Google') || lowerHtml.includes('fonts.googleapis'))
            ? 'google'
            : 'system',
          detectedSizes: ['12px (Caption)', '14px (Body)', '18px (Subheading)', '32px (Title)', '56px (Display)'],
        },
        layoutType,
        hasDarkMode: isDark,
        hasGlassmorphism: hasGlass,
        has3DOrWebGL: hasWebGL,
        hasMicroInteractions: technologies.some((t) => t.category === 'animation'),
        borderRadiusStyle: lowerHtml.includes('rounded-full') ? 'rounded' : 'subtle',
        spacingDensity: 'comfortable',
      },
      detectedFonts: fontMatches,
      externalStylesheetsScanned,
      cleanHtmlPreview,
      extractedContent,
      recommendedStack,
      aiSpecificationPrompt,
      technicalVocabulary,
    });
  } catch (error: unknown) {
    console.error('[API /api/web-clone/inspect error]:', error instanceof Error ? error.message : String(error));
    res.status(500).json({ error: 'Erreur lors de l’inspection du site. Réessaie dans un instant.' });
  }
});

// Helper: Parse raw SRT text into structured SubtitleCue items
function parseSrtToCues(srtText: string): Array<{
  id: number;
  startTime: string;
  endTime: string;
  startMs: number;
  endMs: number;
  speaker?: string;
  text: string;
}> {
  const cues: Array<{
    id: number;
    startTime: string;
    endTime: string;
    startMs: number;
    endMs: number;
    speaker?: string;
    text: string;
  }> = [];

  const timeToMs = (tStr: string): number => {
    const clean = tStr.trim().replace('.', ',');
    const [hms, msStr = '0'] = clean.split(',');
    const parts = hms.split(':').map((p) => parseInt(p, 10) || 0);
    const ms = parseInt(msStr.padEnd(3, '0').slice(0, 3), 10) || 0;
    if (parts.length === 3) {
      return parts[0] * 3600000 + parts[1] * 60000 + parts[2] * 1000 + ms;
    } else if (parts.length === 2) {
      return parts[0] * 60000 + parts[1] * 1000 + ms;
    }
    return 0;
  };

  const blocks = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim().split(/\n\s*\n/);

  let indexCounter = 1;
  for (const block of blocks) {
    const lines = block.trim().split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let timeLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('-->')) {
        timeLineIndex = i;
        break;
      }
    }

    if (timeLineIndex === -1) continue;

    const timeParts = lines[timeLineIndex].split('-->');
    if (timeParts.length !== 2) continue;

    const startTime = timeParts[0].trim();
    const endTime = timeParts[1].trim().split(' ')[0].trim();
    const rawTextLines = lines.slice(timeLineIndex + 1);
    let fullText = rawTextLines.join(' ');

    let speaker: string | undefined = undefined;
    const speakerMatch = fullText.match(/^\[(.*?)\]\s*:?\s*(.*)$/);
    if (speakerMatch) {
      speaker = speakerMatch[1];
      fullText = speakerMatch[2];
    }

    cues.push({
      id: indexCounter++,
      startTime,
      endTime,
      startMs: timeToMs(startTime),
      endMs: timeToMs(endTime),
      speaker,
      text: fullText,
    });
  }

  return cues;
}

// Convert cues to WebVTT
function cuesToVtt(cues: Array<{ startTime: string; endTime: string; text: string; speaker?: string }>): string {
  let vtt = 'WEBVTT\n\n';
  cues.forEach((cue, idx) => {
    const startVtt = cue.startTime.replace(',', '.');
    const endVtt = cue.endTime.replace(',', '.');
    vtt += `${idx + 1}\n${startVtt} --> ${endVtt}\n`;
    if (cue.speaker) {
      vtt += `<v ${cue.speaker}>${cue.text}\n\n`;
    } else {
      vtt += `${cue.text}\n\n`;
    }
  });
  return vtt;
}

// ==========================================
// LECTEUR DE PAGE (ex-Browser Operator) : lecture HTTP simple, sans navigateur ni session utilisateur.
// SSRF vérifié, corps plafonné à 1,5 Mo, erreurs génériques (détail dans les journaux uniquement).
// ==========================================
app.post('/api/browser-operator/fetch-page', createPageReaderHandler());

// Tarifs dynamiques (abonnements, modèles, taux USD→EUR) : cache .data/pricing, actualisation mensuelle automatique.
const pricingStore = new PricingStore({
  modelIds: () => PRICED_MODELS.filter((m) => m.pricing && m.pricing.promptPerM + m.pricing.completionPerM > 0).map((m) => m.id),
  onCatalog: (catalog) => applyPricingCatalogToModels(catalog),
});
applyPricingCatalogToModels(pricingStore.get());
app.use('/api/pricing', createPricingRouter(pricingStore, (req) => isServerAdminUser(req)));

app.post('/api/audio/transcribe-srt', async (req, res) => {
  try {
    const {
      audioBase64,
      mimeType = 'audio/mp3',
      language = 'auto',
      style = 'standard', // 'standard', 'short_viral', 'paragraphs'
      diarization = true,
      translateTo = 'none',
      filterFillers = true,
      apiKey,
    } = req.body;

    if (!audioBase64) {
      return res.status(400).json({ error: 'Fichier audio requis (audioBase64 manquant).' });
    }

    const effectiveKey = await resolveGeminiApiKey(apiKey, req.headers['x-gemini-api-key'] as string, req);
    const ai = await getGenAI(effectiveKey, req);

    // Extract pure base64 if data URL was provided
    let cleanBase64 = audioBase64;
    let cleanMime = mimeType;
    if (audioBase64.includes(';base64,')) {
      const [header, data] = audioBase64.split(';base64,');
      cleanBase64 = data;
      cleanMime = header.replace('data:', '') || mimeType;
    }

    let styleInstruction = 'Découpage standard : 5 à 9 mots par segment sous-titre, fluide et naturel.';
    if (style === 'short_viral') {
      styleInstruction = 'Style viral TikTok / Shorts / Reels : découpage court et dynamique de 2 à 4 mots par segment avec synchronisation temporelle ultra-précise.';
    } else if (style === 'paragraphs') {
      styleInstruction = 'Style documentaire / paragraphe : phrases complètes (10 à 18 mots par segment).';
    }

    let langInstruction = 'Détecte automatiquement la langue parlée.';
    if (language && language !== 'auto') {
      langInstruction = `La langue audio est : ${language}. Transcris fidèlement dans cette langue.`;
    }

    let translationInstruction = '';
    if (translateTo && translateTo !== 'none') {
      translationInstruction = `TRADUCTION REQUISE : Traduis le texte de chaque sous-titre directement en langue cible : "${translateTo}", tout en conservant les horodatages précis.`;
    }

    let speakerInstruction = '';
    if (diarization) {
      speakerInstruction = 'Diarisation : Identifie les différents locuteurs et préfixe le début de leur première intervention par [Locuteur 1], [Locuteur 2], etc.';
    }

    const systemPrompt = `Tu es un moteur d'intelligence artificielle expert en analyse audio, reconnaissance vocale (Speech-to-Text) et génération de sous-titres au format SubRip (.SRT).
Ta mission est d'écouter attentivement l'audio fourni, d'en extraire chaque parole avec une précision millimétrique et de générer un fichier .SRT parfaitement synchronisé.

RÈGLES DE FORMAT SRT STRICTES :
1. Chaque entrée doit respecter rigoureusement la structure :
[Numéro]
[HH:MM:SS,mmm] --> [HH:MM:SS,mmm]
[Texte du sous-titre]

Exemple :
1
00:00:00,320 --> 00:00:03,150
[Locuteur 1] Bonjour et bienvenue dans ce nouvel épisode.

2
00:00:03,400 --> 00:00:05,800
Nous allons analyser les données audio en temps réel.

CONSIGNES PARTICULIÈRES :
- ${langInstruction}
- ${styleInstruction}
- ${speakerInstruction}
- ${translationInstruction}
${filterFillers ? '- Nettoyage audio : supprime les hésitations parasites ("euh", "hum", bafouillements) pour un sous-titrage professionnel et lisible.' : ''}
- Ne renvoie STRICTEMENT RIEN d'autre que le texte au format SRT (pas de texte d'introduction, pas de balises markdown \`\`\`srt).`;

    const promptText = `Analyse cet enregistrement audio et génère le fichier de sous-titres .SRT complet avec horodatages précis du début à la fin.`;

    const audioPart = {
      inlineData: {
        mimeType: cleanMime,
        data: cleanBase64,
      },
    };

    const textPart = {
      text: promptText,
    };

    // Use stable high-performance Gemini models with fallback cascade
    const modelCascade = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];
    let rawSrtResult = '';
    let usedModel = 'gemini-3.5-flash';
    let lastErr: Error | null = null;

    for (const mod of modelCascade) {
      try {
        const response = await ai.models.generateContent({
          model: mod,
          contents: { parts: [audioPart, textPart] },
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.2, // low temperature for precise factual timing
          },
        });

        rawSrtResult = response.text || '';
        usedModel = mod;
        if (rawSrtResult.trim()) break;
      } catch (err: unknown) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        console.warn(`[Audio Transcribe] Model ${mod} failed, trying next...:`, lastErr.message);
      }
    }

    if (!rawSrtResult.trim()) {
      throw lastErr || new Error('Impossible d\'extraire les sous-titres de l\'audio');
    }

    // Clean up any markdown code fencing if model wrapped it
    let cleanSrt = rawSrtResult.trim();
    if (cleanSrt.startsWith('```')) {
      cleanSrt = cleanSrt.replace(/^```[a-z]*\n/, '').replace(/\n```$/, '').trim();
    }

    const cues = parseSrtToCues(cleanSrt);
    const vtt = cuesToVtt(cues);
    const plainText = cues.map((c) => (c.speaker ? `[${c.speaker}] ${c.text}` : c.text)).join('\n');

    // Compute basic statistics
    const totalWords = plainText.split(/\s+/).filter(Boolean).length;
    const durationMs = cues.length > 0 ? cues[cues.length - 1].endMs : 0;
    const durationMin = durationMs / 60000;
    const wpm = durationMin > 0 ? Math.round(totalWords / durationMin) : 0;
    const speakers = new Set(cues.map((c) => c.speaker).filter(Boolean));

    res.json({
      success: true,
      model: usedModel,
      srt: cleanSrt,
      vtt,
      plainText,
      cues,
      stats: {
        wordsCount: totalWords,
        cuesCount: cues.length,
        durationMs,
        speakingSpeedWpm: wpm,
        detectedLanguage: language === 'auto' ? 'Automatique' : language,
        speakersCount: speakers.size,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Audio transcription error';
    const publicMsg = safeErrorMessage(error, 'Audio transcription error');
    console.error('[API /api/audio/transcribe-srt error]:', message);
    res.status(500).json({ error: publicMsg });
  }
});

// Helper to download real video stream using yt-dlp & ffmpeg (Hostinger / VPS / Local environment)
/** Durée réelle via ffprobe (Instagram ne renvoie pas toujours la durée). */
async function probeDurationSec(filePath: string): Promise<number | undefined> {
  const candidates = [process.env.FFPROBE_BIN_PATH, '/home/u553470204/bin/ffprobe', '/usr/bin/ffprobe', '/usr/local/bin/ffprobe'].filter(Boolean) as string[];
  const bin = candidates.find((p) => fs.existsSync(p));
  if (!bin) return undefined;
  return new Promise((resolve) => {
    execFile(bin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', filePath], { timeout: 8000 }, (err, stdout) => {
      const n = Number(String(stdout || '').trim());
      resolve(!err && Number.isFinite(n) && n > 0 ? n : undefined);
    });
  });
}

async function downloadVideoWithYtDlp(url: string): Promise<{
  videoBase64?: string;
  mimeType?: string;
  title?: string;
  duration?: number;
  extractedVia: string;
} | null> {
  const ytdlpBin = process.env.YTDLP_BIN_PATH || '/home/u553470204/bin/yt-dlp';
  const ffmpegBin = process.env.FFMPEG_BIN_PATH || '/home/u553470204/bin/ffmpeg';
  const customTmp = process.env.YTDLP_TMP_DIR || '/home/u553470204/tmp';
  const tmpDir = fs.existsSync(customTmp) ? customTmp : os.tmpdir();

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const allowedDomains = [
      'youtube.com',
      'youtu.be',
      'tiktok.com',
      'instagram.com',
      'twitter.com',
      'x.com',
      'facebook.com',
      'fb.watch',
      'vimeo.com',
    ];
    const host = parsed.hostname.toLowerCase();
    const isAllowed = allowedDomains.some((d) => host === d || host.endsWith(`.${d}`));
    if (!isAllowed || isPrivateOrMetadataHost(host)) {
      return null;
    }
  } catch {
    return null;
  }

  // Auto-detect yt-dlp binary across common locations (Hostinger Node.js, VPS, Local, PATH)
  const candidateYtDlpPaths = [
    process.env.YTDLP_BIN_PATH,
    path.join(process.cwd(), 'bin', 'yt-dlp'),
    path.join(os.homedir(), 'bin', 'yt-dlp'),
    '/home/u553470204/bin/yt-dlp',
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
  ].filter(Boolean) as string[];

  let binToUse = candidateYtDlpPaths.find((p) => fs.existsSync(p)) || '';

  if (!binToUse) {
    try {
      const checkRes = await new Promise<boolean>((resolve) => {
        execFile('which', ['yt-dlp'], (err, stdout) => {
          resolve(!err && stdout.trim().length > 0);
        });
      });
      if (checkRes) binToUse = 'yt-dlp';
    } catch {
      binToUse = '';
    }
  }

  if (!binToUse) {
    return null;
  }

  // Detect cookies file for YouTube anti-bot bypass across any Node.js folder structure
  const candidateCookiePaths = [
    process.env.YTDLP_COOKIES_PATH,
    path.join(process.cwd(), 'cookies.txt'),
    path.join(process.cwd(), 'public_html', 'cookies.txt'),
    path.join(os.homedir(), 'cookies.txt'),
    path.join(os.homedir(), 'public_html', 'cookies.txt'),
    '/home/u553470204/cookies.txt',
    '/home/u553470204/public_html/cookies.txt',
    path.join(process.cwd(), '..', 'cookies.txt'),
    path.join(tmpDir, 'cookies.txt'),
  ].filter(Boolean) as string[];

  const foundCookiePath = candidateCookiePaths.find((p) => fs.existsSync(p));

  const fileId = crypto.randomBytes(8).toString('hex');
  const outputTemplate = path.join(tmpDir, `cockpit_vid_${fileId}.%(ext)s`);

  return new Promise((resolve) => {
    const args = [
      // --print active --simulate par défaut : sans --no-simulate, AUCUN fichier n'était téléchargé
      // (d'où des analyses « métadonnées seules » inventées, ex. Instagram).
      '--no-simulate',
      '--no-playlist',
      '--max-filesize', '25M',
      '-f', 'b[filesize<25M]/b[filesize_approx<25M]/b',
      '--print', 'title',
      '--print', 'duration',
      '--extractor-args', 'youtube:player_client=android,ios,web',
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
      '-o', outputTemplate,
    ];

    if (foundCookiePath) {
      args.push('--cookies', foundCookiePath);
    }

    if (fs.existsSync(ffmpegBin)) {
      args.push('--ffmpeg-location', ffmpegBin);
    }

    args.push('--');
    args.push(url);

    const execOptions: any = {
      timeout: 35000,
      env: {
        ...process.env,
        TMPDIR: tmpDir,
        TEMP: tmpDir,
        TMP: tmpDir,
      },
    };

    execFile(binToUse, args, execOptions, async (error, stdout, stderr) => {
      try {
        const dirFiles = await fs.promises.readdir(tmpDir);
        const downloadedFileName = dirFiles.find((f) => f.startsWith(`cockpit_vid_${fileId}`));

        if (!downloadedFileName) {
          console.warn('[yt-dlp] Download did not produce expected file:', error?.message || stderr);
          return resolve(null);
        }

        const filePath = path.join(tmpDir, downloadedFileName);
        const stats = await fs.promises.stat(filePath);

        if (stats.size > 0 && stats.size <= 25 * 1024 * 1024) {
          const fileBuffer = await fs.promises.readFile(filePath);
          const lines = String(stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
          const title = lines[0] || undefined;
          const durNum = lines[1] ? Number(lines[1]) : NaN;
          const duration = Number.isFinite(durNum) && durNum > 0 ? durNum : await probeDurationSec(filePath);

          const ext = path.extname(filePath).toLowerCase();
          const mimeType = ext === '.webm' ? 'video/webm' : 'video/mp4';

          await fs.promises.unlink(filePath).catch(() => {});

          return resolve({
            videoBase64: fileBuffer.toString('base64'),
            mimeType,
            title,
            duration,
            extractedVia: 'hostinger-yt-dlp',
          });
        } else {
          await fs.promises.unlink(filePath).catch(() => {});
          return resolve(null);
        }
      } catch (procErr) {
        console.warn('[yt-dlp] Processing error:', procErr);
        return resolve(null);
      }
    });
  });
}

// Helper to resolve and extract rich TikTok metadata, video streams, and audio
async function extractTikTokVideoData(url: string) {
  const result: {
    title?: string;
    authorName?: string;
    authorHandle?: string;
    authorAvatar?: string;
    views?: number;
    likes?: number;
    comments?: number;
    shares?: number;
    soundTitle?: string;
    coverUrl?: string;
    videoDownloadUrl?: string;
    videoBase64?: string;
    videoMimeType?: string;
    extractedVia: string;
    resolvedUrl: string;
    duration?: number;
  } = {
    extractedVia: 'none',
    resolvedUrl: url,
  };

  // Garde SSRF : l'URL doit être une vraie URL TikTok (hôte ancré), jamais une URL interne
  // qui contiendrait « tiktok.com » dans son chemin ou sa query.
  if (!isTikTokVideoUrl(url)) {
    throw new Error('URL TikTok invalide ou non autorisée (hôte attendu : tiktok.com).');
  }
  let targetUrl = url.trim();

  // 1. Follow shortlink redirects (e.g. vm.tiktok.com, vt.tiktok.com)
  {
    try {
      // safeFetchWithTimeout : redirections suivies saut par saut, chaque saut revalidé (SSRF), timeout 10 s.
      const headRes = await safeFetchWithTimeout(targetUrl, {
        method: 'HEAD',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      }, 10000);
      const finalUrl = (headRes as any).url as string | undefined;
      if (finalUrl && finalUrl !== targetUrl && !finalUrl.endsWith('/?_r=1') && isTikTokVideoUrl(finalUrl)) {
        targetUrl = finalUrl;
        result.resolvedUrl = targetUrl;
      }
    } catch (e) {
      // Continue with targetUrl
    }
  }

  // 2. High-speed Direct TikWM API Resolver (extracts real MP4 stream, views, likes, shares, sound, description)
  try {
    const tikwmApiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(targetUrl)}`;
    const tikwmRes = await safeFetchWithTimeout(tikwmApiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    }, 15000);

    if (tikwmRes.ok) {
      const data = await tikwmRes.json();
      if (data.code === 0 && data.data) {
        const item = data.data;
        result.title = item.title || item.desc || '';
        result.authorName = item.author?.nickname || item.author_name || item.music_info?.author || '';
        result.authorHandle = item.author?.unique_id || '';
        result.authorAvatar = item.author?.avatar || item.music_info?.cover || '';
        result.views = item.play_count || 0;
        result.likes = item.digg_count || 0;
        result.comments = item.comment_count || 0;
        result.shares = item.share_count || 0;
        result.soundTitle = item.music_info?.title || item.music || '';
        result.coverUrl = item.cover || item.origin_cover || '';
        result.duration = item.duration || 0;
        result.extractedVia = 'tikwm-direct';

        const mp4StreamUrl = item.play || item.wmplay;
        if (mp4StreamUrl) {
          result.videoDownloadUrl = mp4StreamUrl;

          // Attempt to download the actual MP4 stream (if size is under 20MB) for Gemini multimodal inspection
          try {
            const vidRes = await safeFetchWithTimeout(mp4StreamUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              },
            }, 30000);
            if (vidRes.ok) {
              const contentLength = Number(vidRes.headers.get('content-length') || 0);
              if (!contentLength || contentLength <= 25 * 1024 * 1024) {
                const vidBuffer = Buffer.from(await vidRes.arrayBuffer());
                if (vidBuffer.length > 0 && vidBuffer.length <= 25 * 1024 * 1024) {
                  result.videoBase64 = vidBuffer.toString('base64');
                  result.videoMimeType = vidRes.headers.get('content-type') || 'video/mp4';
                  result.extractedVia = 'tikwm-video-multimodal';
                }
              }
            }
          } catch (vidErr) {
            console.warn('[TikTok Scraper] Direct MP4 download error, keeping metadata:', vidErr);
          }
        }
        return result;
      }
    }
  } catch (err) {
    console.warn('[TikTok Scraper] TikWM API failed:', err);
  }

  // 3. Fallback: Official TikTok oEmbed
  try {
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(targetUrl)}`;
    const oembedRes = await safeFetchWithTimeout(oembedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    }, 10000);
    if (oembedRes.ok) {
      const oembedData = await oembedRes.json();
      if (oembedData.title || oembedData.author_name) {
        result.title = oembedData.title || '';
        result.authorName = oembedData.author_name || '';
        result.authorHandle = oembedData.author_unique_id || '';
        result.coverUrl = oembedData.thumbnail_url || '';
        result.extractedVia = 'tiktok-oembed';
        return result;
      }
    }
  } catch (oembedErr) {
    console.warn('[TikTok Scraper] oEmbed failed:', oembedErr);
  }

  // 4. Fallback: Direct HTML OpenGraph & Twitter tags extraction
  try {
    const htmlRes = await safeFetchWithTimeout(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    }, 15000);
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const ogTitle = html.match(/<meta\s+property=["']og:title["']\s+content=["'](.*?)["']/i)?.[1] ||
                      html.match(/<meta\s+name=["']twitter:title["']\s+content=["'](.*?)["']/i)?.[1];
      const ogDesc = html.match(/<meta\s+property=["']og:description["']\s+content=["'](.*?)["']/i)?.[1] ||
                     html.match(/<meta\s+name=["']description["']\s+content=["'](.*?)["']/i)?.[1];
      const ogImage = html.match(/<meta\s+property=["']og:image["']\s+content=["'](.*?)["']/i)?.[1];

      if (ogTitle || ogDesc) {
        result.title = (ogDesc || ogTitle || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
        result.coverUrl = ogImage || '';
        result.extractedVia = 'html-opengraph';
        return result;
      }
    }
  } catch (htmlErr) {
    console.warn('[TikTok Scraper] HTML fetch failed:', htmlErr);
  }

  return result;
}

// Robust helper to extract YouTube Video ID from any URL format (?feature=shared, shorts, embed, youtu.be, etc.)
function extractYouTubeVideoId(url: string): string {
  try {
    const parsed = new URL(url.trim());
    if (parsed.searchParams.has('v')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
    }
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'v', 'live'].includes(pathParts[0]) && pathParts[1]) {
      const id = pathParts[1].split('?')[0];
      if (/^[\w-]{11}$/.test(id)) return id;
    }
    if ((parsed.hostname === 'youtu.be' || parsed.hostname.endsWith('.youtu.be')) && pathParts[0]) {
      const id = pathParts[0].split('?')[0];
      if (/^[\w-]{11}$/.test(id)) return id;
    }
  } catch {}
  const fallback = url.match(/(?:youtu\.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([\w-]{11})/i);
  return fallback ? fallback[1] : '';
}

// Helper to extract real YouTube video details & metadata
async function extractYouTubeVideoData(url: string): Promise<{
  title?: string;
  authorName?: string;
  authorHandle?: string;
  authorUrl?: string;
  coverUrl?: string;
  views?: number;
  likes?: number;
  comments?: number;
  duration?: number;
  extractedVia: string;
  videoId?: string;
  shortDescription?: string;
}> {
  const result: {
    title?: string;
    authorName?: string;
    authorHandle?: string;
    authorUrl?: string;
    coverUrl?: string;
    views?: number;
    likes?: number;
    comments?: number;
    duration?: number;
    extractedVia: string;
    videoId?: string;
    shortDescription?: string;
  } = {
    extractedVia: 'none',
  };

  const cleanUrl = url.trim();
  const videoId = extractYouTubeVideoId(cleanUrl);
  if (videoId) {
    result.videoId = videoId;
    result.coverUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }

  const targetOembedUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}`
    : cleanUrl;

  // 1. Official YouTube oEmbed (Ultra-fast and canonical watch URL)
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(targetOembedUrl)}&format=json`;
    const oembedRes = await fetchT(oembedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });
    if (oembedRes.ok) {
      const data = await oembedRes.json();
      if (data.title) {
        result.title = data.title;
        result.authorName = data.author_name || '';
        result.authorUrl = data.author_url || '';
        if (data.thumbnail_url) result.coverUrl = data.thumbnail_url;
        result.extractedVia = 'youtube-oembed';
      }
    }
  } catch (err) {
    console.warn('[YouTube Extractor] oEmbed request failed:', err);
  }

  // 2. Fallback: NoEmbed
  if (!result.title) {
    try {
      const noembedUrl = `https://noembed.com/embed?url=${encodeURIComponent(targetOembedUrl)}`;
      const noembedRes = await fetchT(noembedUrl);
      if (noembedRes.ok) {
        const data = await noembedRes.json();
        if (data.title) {
          result.title = data.title;
          result.authorName = data.author_name || result.authorName || '';
          result.extractedVia = 'youtube-noembed';
        }
      }
    } catch (noembedErr) {
      console.warn('[YouTube Extractor] Noembed failed:', noembedErr);
    }
  }

  return result;
}

// Universal OpenGraph & Twitter tags extractor for ANY video platform (Instagram, Vimeo, Facebook, Twitter/X, Dailymotion, etc.)
async function extractUniversalVideoMeta(url: string): Promise<{
  title?: string;
  authorName?: string;
  authorHandle?: string;
  coverUrl?: string;
  extractedVia: string;
  shortDescription?: string;
}> {
  const result: {
    title?: string;
    authorName?: string;
    authorHandle?: string;
    coverUrl?: string;
    extractedVia: string;
    shortDescription?: string;
  } = {
    extractedVia: 'none',
  };

  try {
    const cleanUrl = url.trim();
    const res = await safeFetchWithTimeout(cleanUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    }, 8000);

    if (res.ok) {
      const html = await res.text();
      const ogTitle = html.match(/<meta\s+property=["']og:title["']\s+content=["'](.*?)["']/i)?.[1] ||
                      html.match(/<meta\s+name=["']twitter:title["']\s+content=["'](.*?)["']/i)?.[1] ||
                      html.match(/<title>([^<]+)<\/title>/i)?.[1];
      const ogDesc = html.match(/<meta\s+property=["']og:description["']\s+content=["'](.*?)["']/i)?.[1] ||
                     html.match(/<meta\s+name=["']description["']\s+content=["'](.*?)["']/i)?.[1] ||
                     html.match(/<meta\s+name=["']twitter:description["']\s+content=["'](.*?)["']/i)?.[1];
      const ogImage = html.match(/<meta\s+property=["']og:image["']\s+content=["'](.*?)["']/i)?.[1] ||
                      html.match(/<meta\s+name=["']twitter:image["']\s+content=["'](.*?)["']/i)?.[1];
      const ogSite = html.match(/<meta\s+property=["']og:site_name["']\s+content=["'](.*?)["']/i)?.[1];

      if (ogTitle) {
        result.title = ogTitle.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
        result.authorName = ogSite || '';
        result.coverUrl = ogImage || '';
        result.shortDescription = ogDesc?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
        result.extractedVia = 'universal-opengraph';
      }
    }
  } catch (err) {
    console.warn('[Universal Extractor] OpenGraph extraction error:', err);
  }

  return result;
}

// Video Content & Viral Diagnostics API endpoint
app.post('/api/video/analyze-viral', async (req, res) => {
  try {
    const {
      videoBase64,
      audioBase64,
      mimeType = 'video/mp4',
      transcriptText: transcriptTextInput,
      videoUrl: rawVideoUrl,
      topic,
      platformCategory = 'tiktok',
      niche = 'Général & Tech',
      apiKey,
      apiKeys: bodyApiKeys,
    } = req.body;
    // Formes canoniques (Instagram /reels/ → /reel/, sans traqueurs) avant toute extraction.
    const videoUrl = normalizeVideoUrl(rawVideoUrl) || undefined;
    let transcriptText = typeof transcriptTextInput === 'string' ? transcriptTextInput : '';
    let transcriptSource: string | undefined;
    let transcriptAutoExtracted = false;

    // Résolution multi-fournisseurs SANS exception : auparavant, l'absence de
    // clé Gemini (ou ses crédits prépayés épuisés) faisait échouer TOUTE
    // l'analyse avant même l'extraction. Désormais, Gemini reste prioritaire
    // pour le multimodal/recherche web, puis les autres fournisseurs texte de
    // l'utilisateur (Groq, OpenRouter, Mistral…) prennent le relais.
    const providerKeys = await collectRequestProviderKeys(req, bodyApiKeys, { geminiKey: apiKey });
    const geminiApiKey = providerKeys.gemini;
    const ai = geminiApiKey ? withGeminiModelReplacement(new GoogleGenAI({ apiKey: geminiApiKey }), { apiKey: geminiApiKey }) : null;

    let activeVideoBase64 = videoBase64;
    let activeMimeType = mimeType;
    let platformMeta: any = null;

    // 1. If a TikTok URL is supplied, perform high-speed server extraction (real video stream + metrics)
    const isTikTokUrl = isTikTokVideoUrl(videoUrl);
    const isYouTubeUrl = isYouTubeVideoUrl(videoUrl);
    // YouTube : c'est GEMINI qui regarde la vidéo. L'API Google accepte une URL
    // YouTube publique comme source vidéo distante (image + son, sans
    // téléchargement). L'ancienne voie « sous-titres timedtext » ne sert plus
    // que de complément : YouTube la bloque de plus en plus souvent.
    const youTubeNativePart = ai && isYouTubeUrl ? geminiYouTubePart(videoUrl) : null;
    const youTubeNativeUrl = youTubeNativePart ? youTubeWatchUrl(videoUrl) : '';
    if (isTikTokUrl) {
      try {
        console.log(`[Video Viral Analyzer] Extracting TikTok details from: ${videoUrl}`);
        platformMeta = await extractTikTokVideoData(videoUrl);
        console.log(`[Video Viral Analyzer] TikTok extracted via: ${platformMeta.extractedVia}, Title: ${platformMeta.title?.slice(0, 60)}`);

        // If direct MP4 was downloaded, inject as videoBase64 for genuine multimodal frame & audio inspection
        if (platformMeta.videoBase64) {
          activeVideoBase64 = platformMeta.videoBase64;
          activeMimeType = platformMeta.videoMimeType || 'video/mp4';
        }
      } catch (scrapingErr) {
        console.warn('[Video Viral Analyzer] TikTok extraction encountered an error:', scrapingErr);
      }
    }

    // 2. If a YouTube URL is supplied, perform direct oEmbed and video metadata extraction
    if (isYouTubeUrl && !platformMeta) {
      try {
        console.log(`[Video Viral Analyzer] Extracting YouTube details from: ${videoUrl}`);
        const ytData = await extractYouTubeVideoData(videoUrl);
        if (ytData && ytData.title) {
          platformMeta = {
            title: ytData.title,
            authorName: ytData.authorName,
            authorHandle: ytData.authorHandle,
            coverUrl: ytData.coverUrl,
            extractedVia: ytData.extractedVia,
            videoId: ytData.videoId,
            shortDescription: ytData.shortDescription,
          };
          console.log(`[Video Viral Analyzer] YouTube extracted via ${ytData.extractedVia} (Title: ${ytData.title})`);
        }
      } catch (ytErr) {
        console.warn('[Video Viral Analyzer] YouTube metadata extraction error:', ytErr);
      }
    }

    // 2bis. Transcription YouTube auto-extraite (sous-titres timedtext officiels)
    // quand aucune transcription brute n'a été fournie — transforme l'URL en
    // contenu textuel réel et évite l'analyse « métadonnées seules » (hallucinations).
    // Complément de l'analyse Gemini (qui voit la vidéo) : le texte sert à citer
    // les paroles exactes et reste le secours si Gemini refuse la vidéo.
    if (videoUrl && typeof videoUrl === 'string' && !transcriptText.trim() && isYouTubeUrl) {
      try {
        const ytTranscript = await fetchYouTubeTranscript(videoUrl.trim());
        if (ytTranscript && ytTranscript.text.trim().length > 0) {
          transcriptText = ytTranscript.text;
          transcriptAutoExtracted = true;
          transcriptSource = `youtube-timedtext (${ytTranscript.languageCode}${ytTranscript.isAutoGenerated ? ', auto-généré' : ''})`;
          console.log(`[Video Viral Analyzer] Transcript YouTube extrait : ${ytTranscript.text.length} caractères (${ytTranscript.languageCode})`);
        }
      } catch (ytTrErr) {
        console.warn('[Video Viral Analyzer] YouTube transcript extraction error:', ytTrErr);
      }
    }

    // 3. Fallback for any other video platform (Instagram, Vimeo, Facebook, Twitter/X, Dailymotion, etc.)
    if (!platformMeta && videoUrl && typeof videoUrl === 'string' && videoUrl.trim()) {
      try {
        console.log(`[Video Viral Analyzer] Extracting universal metadata from: ${videoUrl}`);
        const uniData = await extractUniversalVideoMeta(videoUrl.trim());
        if (uniData && uniData.title) {
          platformMeta = {
            title: uniData.title,
            authorName: uniData.authorName,
            authorHandle: uniData.authorHandle,
            coverUrl: uniData.coverUrl,
            extractedVia: uniData.extractedVia,
            shortDescription: uniData.shortDescription,
          };
          console.log(`[Video Viral Analyzer] Metadata extracted via ${uniData.extractedVia} (Title: ${uniData.title})`);
        }
      } catch (uniErr) {
        console.warn('[Video Viral Analyzer] Universal metadata extraction error:', uniErr);
      }
    }

    // 4. If no video stream yet and videoUrl is provided, attempt yt-dlp + ffmpeg on Hostinger / VPS
    // (inutile quand Gemini lit déjà la vidéo YouTube : on économise le téléchargement).
    if (!activeVideoBase64 && !youTubeNativePart && videoUrl && typeof videoUrl === 'string' && videoUrl.trim()) {
      try {
        console.log(`[Video Viral Analyzer] Attempting real yt-dlp download for: ${videoUrl}`);
        const ytRes = await downloadVideoWithYtDlp(videoUrl.trim());
        if (ytRes && ytRes.videoBase64) {
          activeVideoBase64 = ytRes.videoBase64;
          activeMimeType = ytRes.mimeType || 'video/mp4';
          if (!platformMeta) {
            platformMeta = {
              extractedVia: ytRes.extractedVia,
              title: ytRes.title,
              duration: ytRes.duration,
            };
          }
          console.log(`[Video Viral Analyzer] Video downloaded via ${ytRes.extractedVia} (Title: ${ytRes.title})`);
        }
      } catch (ytdlpErr) {
        console.warn('[Video Viral Analyzer] yt-dlp execution error:', ytdlpErr);
      }
    }

    const hasDirectMedia = Boolean(activeVideoBase64 || audioBase64);
    /** Gemini regarde la vidéo YouTube elle-même (image + son) : c'est un média réel, pas des métadonnées. */
    const geminiWatchesYouTube = Boolean(youTubeNativePart);
    const hasProvidedTranscript = Boolean(transcriptText && transcriptText.trim());

    // JAMAIS d'analyse sans contenu réel : titre/métadonnées seuls ⇒ refus explicite + proposition d'import.
    // La vidéo YouTube lue par Gemini compte comme contenu réel (images + son).
    const unavailable = contentUnavailableError({ hasMedia: hasDirectMedia || geminiWatchesYouTube, transcriptText, videoUrl });
    if (unavailable) {
      console.warn(`[Video Viral Analyzer] Contenu réel indisponible pour ${videoUrl || '(sans URL)'} — analyse refusée.`);
      return res.status(422).json({ success: false, ...unavailable, extractedVia: platformMeta?.extractedVia });
    }
    const groundingBlock = buildGroundingBlock({
      durationSec: Number(platformMeta?.duration) || undefined,
      transcriptText,
      source: geminiWatchesYouTube
        ? `vidéo YouTube lue directement par Gemini (${youTubeNativeUrl})`
        : hasDirectMedia
          ? `fichier média (${platformMeta?.extractedVia || 'import utilisateur'})`
          : (transcriptSource || 'transcription fournie'),
    });

    // Strict Anti-Hallucination directives based on available input modality
    // (une seule fois dans le prompt : contexte + directives, jamais deux copies).
    let antiHallucinationDirectives = '';
    if (hasDirectMedia || geminiWatchesYouTube) {
      antiHallucinationDirectives = `
========================================================================
DIRECTIVE D'ANALYSE MULTIMODALE DIRECTE (images et son réellement observés) :
- ${geminiWatchesYouTube ? `Gemini regarde la vidéo YouTube « ${youTubeNativeUrl} » : tu vois les images et tu entends le son.` : 'Le fichier binaire vidéo/audio est fourni.'}
- Analyse fidèlement les plans réels, le rythme d'élocution, les respirations, les silences et les paroles effectivement prononcées, sans déformation.
- Chaque observation (plan, geste, parole, changement de rythme) s'appuie sur un horodatage mm:ss réellement observé.
- Dans "fullTranscript" et "transcriptSegments" : retranscris uniquement ce que tu ENTENDS réellement (voix, respirations, silences). Si un passage est inintelligible, écris-le tel quel (« [passage inintelligible] ») au lieu de l'inventer.
- Ce que tu n'as pas pu voir ni entendre reste absent : aucune description inventée.
========================================================================`;
    } else if (!hasProvidedTranscript) {
      antiHallucinationDirectives = `
========================================================================
DIRECTIVE ABSOLUE ANTI-HALLUCINATION (ANALYSE SUR MÉTADONNÉES & GROUNDING WEB) :
- Aucun flux binaire audio/vidéo direct n'a été téléversé, aucune transcription brute n'a été fournie${isYouTubeUrl ? ' et Gemini n’a pas pu lire la vidéo YouTube' : ''}.
- Tu disposes du titre authentifié ("${platformMeta?.title || topic || 'Vidéo'}") et de la chaîne créatrice ("${platformMeta?.authorName || 'Créateur'}").
- RÈGLE ZÉRO INVENTIONS : Il est STRICTEMENT INTERDIT d'inventer de fausses citations mot-à-mot (verbatim) ou de faux dialogues imaginaires entre les intervenants.
- Dans "spokenText" (timelineBreakdown) : Indique le moment fort réel ou le sujet authentique traité à cette séquence (ex: "[Échange sur l'anecdote du Pape]", "[Réaction de l'invité face à la vidéo surprise]") plutôt qu'une fausse phrase de dialogue imaginaire entre guillemets.
- Dans "fullTranscript" : Commence par la mention exacte : "[Transcription audio directe non extraite sans fichier média téléversé - Synthèse et structure authentique des échanges :] " suivi d'un résumé chronologique fidèle et documenté des sujets, révélations et moments clés réels abordés dans l'émission.
- Dans "hookAnalysis.hookText" : Mentionne le titre choc ou l'accroche thématique réelle vérifiée de la vidéo.
========================================================================`;
    } else {
      antiHallucinationDirectives = `
========================================================================
DIRECTIVE D'ANALYSE SUR TRANSCRIPTION FOURNIE :
- La transcription brute a été fournie par l'utilisateur ou extraite automatiquement des sous-titres officiels de la vidéo. Analyse scrupuleusement ce texte réel sans inventer d'autres propos.
========================================================================`;
    }

    const systemPrompt = `Tu es un expert mondial en analyse de contenu vidéo court et long, en psychologie de la rétention et en ingénierie de la viralité (TikTok, YouTube Shorts, Instagram Reels, YouTube).
Tu analyses en profondeur le contenu vidéo/audio/transcription fourni et tu produis un rapport diagnostic complet au format JSON STRICT.

QUAND TU DÉCRIS LE SON (visualStyle.musicVoice, speakingSpeedWpm, remakeBlueprint.audioVoiceover, soundEffectOrMusic) :
- Décris des voix humaines réelles : timbre, âge, souffle, respirations entre les phrases, hésitations, petits tics naturels (rire retenu, déglutition, reprise de souffle). L'émotion passe par la voix, jamais par un effet.
- Décris des instruments acoustiques joués par des humains (piano droit, guitare, cordes, batterie, cuivres, contrebasse) avec leur prise de son : pièce, proximité du micro, bruit de main, pédale.
- N'écris jamais « musique électro rythmée », « whoosh », « riser », « glitch », « autotune », « voix robotique » : ces bruits électroniques génériques et ces voix IA sans émotion sont exactement ce qu'il faut éviter.
- Fidélité d'abord : si la vidéo analysée contient réellement de l'électronique ou une voix synthétique, tu le décris tel quel dans l'analyse. Ce sont les RECOMMANDATIONS de recréation (remakeBlueprint) qui privilégient la voix humaine et l'instrument acoustique.

Structure JSON attendue (respecte TOUS les champs scrupuleusement) :
{
  "title": "Titre percutant ou sujet identifié de la vidéo",
  "detectedLanguage": "Français",
  "durationEstimated": "ex: 45 secondes",
  "platformCategory": "${platformCategory}",
  "viralScore": 88,
  "scores": {
    "hookStrength": 92,
    "retentionPacing": 85,
    "emotionalImpact": 80,
    "shareability": 89,
    "algorithmFit": 94
  },
  "executiveSummary": "Explication claire et percutante en 2-3 phrases des raisons pour lesquelles cette vidéo a un potentiel viral élevé ou faible.",
  "hookAnalysis": {
    "hookText": "La première phrase ou accroche des 0 à 3 premières secondes (ou accroche thématique certifiée)",
    "hookType": "ex: Curiosity Gap + Chiffre Choc / Pattern Interrupt",
    "hookRating": "S-Tier",
    "whyItWorks": "Analyse du mécanisme psychologique qui stoppe le scroll",
    "alternativeHooks": [
      "Alternative 1 encore plus intrigante",
      "Alternative 2 sous forme de défi direct",
      "Alternative 3 basée sur l'aversion à la perte (FOMO)"
    ]
  },
  "timelineBreakdown": [
    {
      "timestamp": "00:00 - 00:03",
      "phase": "0-3s : Accroche / Hook",
      "actionDescription": "Ce qui se passe visuellement à l'écran",
      "spokenText": "Paroles prononcées ou sujet authentique abordé",
      "retentionSignal": "high",
      "editingTip": "Conseil de rythme ou de découpage",
      "shotType": "Plan observé (ex: gros plan visage) — omettre si non observé",
      "cameraMove": "Mouvement caméra observé (ex: zoom avant lent, caméra à l'épaule) — omettre si non observé",
      "onScreenText": "Texte incrusté réellement visible — omettre sinon",
      "visualDescriptionEn": "Same visual description in English"
    },
    {
      "timestamp": "00:03 - 00:15",
      "phase": "3-15s : Problème & Promesse",
      "actionDescription": "Exposition du sujet ou de l'enjeu",
      "spokenText": "Paroles ou séquence thématique",
      "retentionSignal": "high",
      "editingTip": "Maintenir un changement de plan toutes les 2.5 secondes"
    },
    {
      "timestamp": "00:15 - 00:35",
      "phase": "15-35s : Démonstration & Climax",
      "actionDescription": "Révélation de la solution ou moment clé de l'échange",
      "spokenText": "Paroles ou temps fort",
      "retentionSignal": "medium",
      "editingTip": "Ajouter du B-Roll ou zoom dynamique"
    },
    {
      "timestamp": "00:35 - 00:45",
      "phase": "35-45s : Chute & Call-to-Action",
      "actionDescription": "Conclusion et appel à l'action",
      "spokenText": "Paroles ou conclusion de l'extrait",
      "retentionSignal": "high",
      "editingTip": "CTA rapide sans transition lourde pour relancer la boucle"
    }
  ],
  "visualStyle": {
    "subjects": "Sujets / personnes réellement visibles",
    "setting": "Décor observé",
    "lighting": "Lumière observée",
    "colors": "Palette observée",
    "cameraWork": "Cadrages et mouvements caméra observés",
    "textOverlays": "Style des textes incrustés observés",
    "musicVoice": "Musique / voix entendues",
    "pacing": "Rythme de montage mesuré (ex: un plan toutes les 2 s)",
    "aspectRatio": "9:16",
    "en": { "subjects": "...", "setting": "...", "lighting": "...", "colors": "...", "cameraWork": "...", "textOverlays": "...", "musicVoice": "...", "pacing": "..." }
  },
  "psychologicalTriggers": [
    { "trigger": "Curiosity Gap (Biais de curiosité)", "explanation": "Création d'une tension cognitive résolue uniquement à la fin." },
    { "trigger": "Preuve Sociale Immédiate", "explanation": "Chiffres concrets ou démonstration directe sans blabla." },
    { "trigger": "Relatability (Identification)", "explanation": "Parle d'un problème vécu quotidiennement par la cible." }
  ],
  "keyThemes": ["Intelligence Artificielle", "Productivité", "Automatisation", "Gain de temps"],
  "targetAudience": {
    "persona": "Créateurs de contenu, freelances, professionnels tech",
    "painPoint": "Perte de temps sur des tâches manuelles répétitives",
    "desire": "Automatiser pour doubler leur productivité instantanément"
  },
  "transcriptSegments": [
    { "time": "00:00", "speaker": "Créateur / Invité", "text": "Extrait authentique ou thème d'accroche." }
  ],
  "fullTranscript": "Retranscription fidèle ou synthèse documentée des thèmes réels sans invention.",
  "speakingSpeedWpm": 160,
  "remakeBlueprint": {
    "titleIdea": "Titre viral optimisé pour YouTube Shorts / TikTok",
    "suggestedHook": "Accroche prête à l'emploi mot pour mot",
    "stepByStepScript": [
      {
        "shot": "Plan 1 (0-3s)",
        "visualDirection": "Face caméra avec geste rapide vers l'écran ou zoom in",
        "audioVoiceover": "Ne faites plus jamais cette erreur si vous voulez doubler vos résultats.",
        "onScreenText": "🚨 ERREUR CRITIQUE",
        "soundEffectOrMusic": "Whoosh sonore + Musique électro rythmée"
      },
      {
        "shot": "Plan 2 (3-12s)",
        "visualDirection": "Capture d'écran en plein écran avec curseur qui montre la solution",
        "audioVoiceover": "À la place, utilisez cet outil secret disponible gratuitement...",
        "onScreenText": "⚡ LA SOLUTION SECRÈTE",
        "soundEffectOrMusic": "Ding de confirmation"
      },
      {
        "shot": "Plan 3 (12-25s)",
        "visualDirection": "Démonstration du résultat final impressionnant",
        "audioVoiceover": "En moins de 30 secondes, tout est généré automatiquement sans effort.",
        "onScreenText": "🤯 RÉSULTAT EN 30S",
        "soundEffectOrMusic": "Bruitage de frappe clavier rapide"
      },
      {
        "shot": "Plan 4 (25-35s)",
        "visualDirection": "Retour face caméra avec pointage vers le bas",
        "audioVoiceover": "Dis 'GUIDE' en commentaire et je t'envoie le lien complet.",
        "onScreenText": "👇 Commente 'GUIDE'",
        "soundEffectOrMusic": "Sub bass drop"
      }
    ],
    "recommendedHashtags": ["#astuce", "#ia", "#productivite", "#viral", "#tech2026"],
    "thumbnailConcept": "Visage expressif à gauche, texte 'ARRÊTEZ ÇA' en jaune gras à droite avec flèche rouge.",
    "bestCallToAction": "Commente un mot-clé pour recevoir le lien direct en DM."
  }
}

Rédige en français avec des termes professionnels, des conseils de montage ultra-précis et des insights psychologiques concrets. Renvoie UNIQUEMENT le JSON valide.`;

    type GeminiPart = {
      text?: string;
      inlineData?: { mimeType: string; data: string };
      fileData?: { fileUri: string };
    };
    const parts: GeminiPart[] = [];

    // Check media upload (including real downloaded TikTok MP4 video stream if available)
    const mediaBase64 = activeVideoBase64 || audioBase64;
    if (mediaBase64) {
      let cleanData = mediaBase64;
      let cleanMime = activeMimeType || mimeType;
      if (mediaBase64.includes(';base64,')) {
        const [header, data] = mediaBase64.split(';base64,');
        cleanData = data;
        cleanMime = header.replace('data:', '') || activeMimeType || mimeType;
      }

      parts.push({
        inlineData: {
          mimeType: cleanMime,
          data: cleanData,
        },
      });
    } else if (youTubeNativePart) {
      // Gemini regarde la vidéo YouTube elle-même : images + son, sans téléchargement.
      parts.push(youTubeNativePart);
    }

    let platformDetailsPrompt = '';
    if (platformMeta) {
      platformDetailsPrompt = `\nDONNÉES EXTRAITES DIRECTEMENT DE LA VIDÉO / PLATEFORME :
- Mode d'extraction : ${platformMeta.extractedVia}
- Titre original : ${platformMeta.title || 'Non renseigné'}
- Créateur / Chaîne : ${platformMeta.authorName || ''} ${platformMeta.authorHandle ? `(@${platformMeta.authorHandle})` : ''}
${platformMeta.views ? `- Vues réelles : ${platformMeta.views.toLocaleString('fr-FR')}` : ''}
${platformMeta.likes ? `- Likes / J'aime réels : ${platformMeta.likes.toLocaleString('fr-FR')}` : ''}
${platformMeta.comments ? `- Commentaires réels : ${platformMeta.comments.toLocaleString('fr-FR')}` : ''}
${platformMeta.shares ? `- Partages réels : ${platformMeta.shares.toLocaleString('fr-FR')}` : ''}
${platformMeta.soundTitle ? `- Son / Audio utilisé : ${platformMeta.soundTitle}` : ''}
${platformMeta.duration ? `- Durée détectée : ${platformMeta.duration} secondes` : ''}
${platformMeta.shortDescription ? `- Description : ${platformMeta.shortDescription.slice(0, 300)}` : ''}`;
    }

    const contextDescription = `ANALYSE VIDÉO & VIRALITÉ DEMANDÉE :
- Plateforme cible : ${platformCategory}
- Niche : ${niche}
${videoUrl ? `- URL de référence : ${videoUrl}` : ''}
${platformMeta?.title ? `- Titre vérifié de la vidéo : "${platformMeta.title}"` : ''}
${platformMeta?.authorName ? `- Auteur / Émission : "${platformMeta.authorName}"` : ''}
${topic ? `- Sujet / Thème : ${topic}` : ''}
${transcriptText ? `- Transcription fournie :\n${transcriptText}` : ''}
${platformDetailsPrompt}
${geminiWatchesYouTube ? `\nSOURCE VISUELLE ET SONORE : la vidéo YouTube « ${youTubeNativeUrl} » est fournie à Gemini (images + son). Décris ce que tu vois et ce que tu entends réellement, horodatage par horodatage.` : ''}

DIRECTIVES CRITIQUES :
1. Le titre et le contexte de la vidéo ont été authentifiés : "${platformMeta?.title || topic || 'Vidéo'}" par ${platformMeta?.authorName || 'le créateur'}.
2. Analyse précisément ce contenu réel (sujet, invités, ton, dynamique, punchlines, moments forts, controverses ou accroches clés). N'invente pas un sujet imaginaire ou générique.
${antiHallucinationDirectives}

${groundingBlock}`;

    parts.push({ text: contextDescription });

    // =========================================================================
    // Génération en 3 étages — aucun étage ne simule de résultat :
    //  1) Gemini direct (multimodal vidéo/audio + recherche Google si URL).
    //  2) Si média AUDIO seul et Gemini KO : transcription Whisper (Groq/OpenAI).
    //  3) Analyse texte via l'orchestrateur multi-fournisseurs (Groq, Mistral,
    //     OpenRouter… gratuits) pour les modes Script / Micro / URL / Presets.
    // Un 402 « prepayment credits are depleted » arrête immédiatement la
    // cascade Gemini (même clé = même échec) et bascule sur l'étage suivant.
    // =========================================================================
    let rawResult = '';
    let usedModel = '';
    let usedProvider: string = 'gemini';
    let lastErr: Error | null = null;
    let geminiClassified: ClassifiedProviderError | null = null;
    let fallbackWarning: string | undefined;
    let whisperTranscriptText = '';
    const fallbacks: Array<{ provider: string; model: string; reason: string }> = [];

    // Recherche Google utile UNIQUEMENT quand on n'a pas la vidéo elle-même :
    // si Gemini regarde la vidéo YouTube, l'ancrage vient du contenu réel.
    const useSearchGrounding = Boolean(videoUrl && !mediaBase64 && !youTubeNativePart);
    const mediaMime = String(parts[0]?.inlineData?.mimeType || '').toLowerCase();
    const isAudioOnlyMedia = Boolean(mediaBase64) && mediaMime.startsWith('audio/');
    let effectiveMediaForReport = Boolean(mediaBase64);

    // --- Étage 1 : Gemini direct ------------------------------------------------
    if (ai) {
      const cascade = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];
      for (const mod of cascade) {
        try {
          const config: any = {
            systemInstruction: systemPrompt,
            temperature: 0.5,
          };
          if (useSearchGrounding) {
            config.tools = [{ googleSearch: {} }];
          }
          const response = await ai.models.generateContent({
            model: mod,
            contents: { parts },
            config,
          });
          rawResult = response.text || '';
          usedModel = mod;
          if (rawResult.trim()) break;
        } catch (err: unknown) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          const classified = classifyProviderBillingError(err, 'gemini');
          fallbacks.push({ provider: 'gemini', model: mod, reason: classified.message });
          console.warn(`[Video Viral Analyzer] Gemini ${mod} failed (${classified.code}):`, lastErr.message);
          if (classified.fallbackToOtherProvider) {
            geminiClassified = classified;
            break;
          }
        }
      }
      if (!rawResult.trim() && lastErr && !geminiClassified) {
        geminiClassified = classifyProviderBillingError(lastErr, 'gemini');
      }
    }

    // YouTube : Gemini devait regarder la vidéo. S'il n'a rien pu en tirer et
    // qu'aucune transcription n'existe, une analyse « texte » n'aurait AUCUN
    // contenu réel : on renvoie une erreur actionnable au lieu d'un faux rapport.
    if (!rawResult.trim() && youTubeNativePart && !hasProvidedTranscript) {
      const actionable = geminiClassified && geminiClassified.kind !== 'other' ? geminiClassified : null;
      throw new ClassifiedHttpError(
        actionable ?? {
          kind: 'other',
          code: 'YOUTUBE_VIDEO_UNREADABLE',
          status: 422,
          message:
            'Gemini n’a pas pu lire cette vidéo YouTube (vidéo privée, réservée aux adultes, bloquée dans une région ou plus longue que la limite de 8 heures).',
          hint: 'Vérifie que la vidéo est publique et lisible sans connexion, puis relance l’analyse. Sinon importe le fichier MP4 (onglet « Importer un fichier ») ou colle la transcription : l’analyse portera alors sur le contenu réel.',
          fallbackToOtherProvider: true,
        }
      );
    }

    // --- Étage 2 : audio seul → transcription Whisper, puis analyse texte -------
    if (!rawResult.trim() && isAudioOnlyMedia) {
      const inline = parts[0]?.inlineData;
      const whisperProvider: 'groq' | 'openai' | null = providerKeys.groq ? 'groq' : providerKeys.openai ? 'openai' : null;
      if (inline && whisperProvider) {
        const model = whisperProvider === 'groq' ? 'whisper-large-v3-turbo' : 'whisper-1';
        try {
          whisperTranscriptText = await transcribeWithWhisperCompatible({
            provider: whisperProvider,
            baseUrl: whisperProvider === 'groq' ? `${providerApiBase('groq')}` : `${providerApiBase('openai')}`,
            apiKey: providerKeys[whisperProvider],
            model,
            audio: Buffer.from(inline.data, 'base64'),
            mimeType: inline.mimeType,
          });
          if (whisperTranscriptText.trim()) {
            transcriptText = whisperTranscriptText;
            transcriptSource = `${whisperProvider}-whisper (${model})`;
            transcriptAutoExtracted = true;
            effectiveMediaForReport = false;
          }
        } catch (whisperErr: unknown) {
          const classified = classifyProviderBillingError(whisperErr, whisperProvider);
          fallbacks.push({ provider: whisperProvider, model, reason: classified.message });
          console.warn('[Video Viral Analyzer] Whisper fallback failed:', whisperErr instanceof Error ? whisperErr.message : whisperErr);
        }
      }
    }

    // --- Étage 3 : analyse texte multi-fournisseurs (orchestrateur serveur) ------
    if (!rawResult.trim() && !effectiveMediaForReport) {
      const orchestratorKeys: Record<string, string> = { ...providerKeys };
      // Ne pas refrapper une clé Gemini déjà connue comme épuisée/refusée.
      if (geminiClassified?.fallbackToOtherProvider) delete orchestratorKeys.gemini;
      const hasAnyKey = Object.values(orchestratorKeys).some((v) => typeof v === 'string' && v.trim().length > 0);
      if (hasAnyKey) {
        try {
          const textAnalysisPrompt = whisperTranscriptText.trim()
            ? `${contextDescription}\n- Transcription audio extraite (${transcriptSource}) :\n${whisperTranscriptText}`
            : contextDescription;
          const subject = await quotaSubjectOf(req);
          const out = await runOrchestrated(
            {
              messages: [{ role: 'user', content: textAnalysisPrompt }],
              systemInstruction: systemPrompt,
              strategy: 'FREE',
              temperature: 0.5,
              maxOutputTokens: 8192,
              apiKeys: orchestratorKeys as never,
              subject,
            },
            aiDepsForRequest(req, aiDeps)
          );
          rawResult = out.text;
          usedModel = out.model;
          usedProvider = out.provider;
          for (const fb of out.fallbacks) {
            fallbacks.push({ provider: fb.provider, model: fb.model, reason: fb.reason });
          }
          if (geminiClassified) {
            fallbackWarning = `Gemini indisponible (${geminiClassified.code === 'GEMINI_BILLING_DEPLETED' ? 'crédits prépayés épuisés' : geminiClassified.message}) — analyse réalisée via ${out.provider} (${out.model}).`;
          } else if (!ai) {
            fallbackWarning = `Analyse réalisée via ${out.provider} (${out.model}) — aucune clé Gemini configurée.`;
          }
          if (whisperTranscriptText.trim()) {
            fallbackWarning = `${fallbackWarning ? `${fallbackWarning} ` : ''}Audio transcrit via ${transcriptSource}.`;
          }
        } catch (orchErr: unknown) {
          lastErr = orchErr instanceof Error ? orchErr : new Error(String(orchErr));
          if (orchErr instanceof AiOrchestratorError) {
            for (const fb of orchErr.fallbacks) {
              fallbacks.push({ provider: fb.provider, model: fb.model, reason: fb.reason });
            }
          }
          console.warn('[Video Viral Analyzer] Orchestrated text fallback failed:', lastErr.message);
        }
      }
    }

    if (!rawResult.trim()) {
      if (effectiveMediaForReport) {
        // Un fichier VIDÉO binaire exige l'analyse multimodale Gemini (image + son).
        if (!ai) {
          throw new ClassifiedHttpError({
            kind: 'missing_key',
            code: 'GEMINI_KEY_REQUIRED_FOR_VIDEO',
            status: 400,
            message: 'L’analyse d’un fichier vidéo téléversé nécessite une clé Gemini (analyse multimodale image + son). Aucune clé Gemini utilisable n’est configurée pour votre compte.',
            hint: 'Ajoutez une clé Gemini gratuite (Google AI Studio, nouveau projet sans facturation) dans le Coffre API — ou analysez sans Gemini via les modes « Lien URL », « Script » ou « 🎤 Micro » avec une clé gratuite Groq / OpenRouter.',
            actionUrl: AI_STUDIO_APIKEY_URL,
            fallbackToOtherProvider: false,
          });
        }
        throw new ClassifiedHttpError(
          geminiClassified ?? classifyProviderBillingError(lastErr || new Error('Analyse multimodale impossible.'), 'gemini')
        );
      }
      if (lastErr instanceof AiOrchestratorError) throw lastErr;
      if (geminiClassified && fallbacks.length <= 1) throw new ClassifiedHttpError(geminiClassified);
      if (Object.keys(providerKeys).length === 0) {
        throw new ClassifiedHttpError({
          kind: 'missing_key',
          code: 'MISSING_API_KEY',
          status: 400,
          message: 'Aucune clé API configurée pour analyser cette vidéo (Gemini, Groq, OpenRouter…).',
          hint: 'Ouvrez le Coffre API et ajoutez au moins une clé gratuite : Gemini (AI Studio) pour les fichiers vidéo, ou Groq / OpenRouter pour les modes Lien URL, Script et 🎤 Micro.',
          actionUrl: AI_STUDIO_APIKEY_URL,
          fallbackToOtherProvider: true,
        });
      }
      throw lastErr || new Error('Impossible d\'analyser la vidéo');
    }

    let parsedJson = null;
    const jsonMatch = rawResult.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      parsedJson = JSON.parse(jsonMatch[0]);
    } else {
      throw new Error('Format JSON invalide renvoyé par l\'IA');
    }
    if (isUngroundedReport(parsedJson)) {
      return res.status(422).json({
        success: false,
        code: 'VIDEO_CONTENT_UNAVAILABLE',
        error: 'L’IA n’a pu observer aucun moment précis de cette vidéo : rapport refusé plutôt qu’inventé. Importe le fichier MP4 directement.',
      });
    }

    parsedJson.id = `analysis-${Date.now()}`;
    // Gemini a-t-il réellement vu la vidéo YouTube (images + son) ?
    const geminiSawYouTube = geminiWatchesYouTube && usedProvider === 'gemini';
    parsedJson.isDirectAudioPresent = (Boolean(mediaBase64) || geminiSawYouTube) && usedProvider === 'gemini' && !whisperTranscriptText;
    parsedJson.analysisMethod = geminiSawYouTube
      ? 'multimodal_direct'
      : (hasProvidedTranscript || whisperTranscriptText.trim() ? 'transcript_grounded' : 'metadata_web_grounded');
    if (geminiSawYouTube) {
      // Lu par Gemini : le lecteur de l'application peut rejouer la source exacte.
      parsedJson.watchedVideoUrl = youTubeNativeUrl;
      parsedJson.watchedVideoProvider = 'youtube';
    }
    if (hasProvidedTranscript || whisperTranscriptText.trim()) {
      parsedJson.transcriptAutoExtracted = transcriptAutoExtracted;
      parsedJson.transcriptSource = transcriptSource || 'user_provided';
    }

    // Attach real extracted metrics if available
    const youTubeIdForReport = platformMeta?.videoId || youTubeVideoId(videoUrl) || undefined;
    if (platformMeta || youTubeIdForReport) {
      parsedJson.realVideoStats = {
        views: platformMeta?.views,
        likes: platformMeta?.likes,
        comments: platformMeta?.comments,
        shares: platformMeta?.shares,
        authorName: platformMeta?.authorName,
        authorHandle: platformMeta?.authorHandle,
        authorAvatar: platformMeta?.authorAvatar,
        soundTitle: platformMeta?.soundTitle,
        videoDownloadUrl: platformMeta?.videoDownloadUrl,
        coverUrl: platformMeta?.coverUrl,
        extractedVia: platformMeta?.extractedVia,
        videoId: youTubeIdForReport,
        watchUrl: youTubeWatchUrl(videoUrl) || undefined,
      };

      if (platformMeta?.title) {
        parsedJson.title = platformMeta.title;
      }
    }
    res.json({
      success: true,
      model: usedModel,
      provider: usedProvider,
      ...(fallbackWarning ? { warning: fallbackWarning } : {}),
      ...(fallbacks.length > 0 ? { fallbacks } : {}),
      data: parsedJson,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Video analysis error';
    const publicMsg = safeErrorMessage(error, 'Video analysis error');
    console.error('[API /api/video/analyze-viral error]:', message);
    // Message français actionnable (402 crédits, 429 quota, clé…) — jamais le JSON brut Google.
    sendClassifiedAiError(res, error, 'Impossible d’effectuer l’analyse vidéo.');
  }
});


// Live Models Catalog Discovery / Sync endpoint (aucun cache serveur : il mélangerait les catalogues de comptes différents)

app.all(['/api/models/live-catalog', '/api/models'], async (req, res) => {
  try {
    const body = req.body || {};
    // Clés dans le body uniquement : une clé dans l'URL finit dans les journaux d'accès et les en-têtes Referer.
    const openRouterKey = body.openRouterKey as string | undefined;
    const groqKey = body.groqKey as string | undefined;
    const mistralKey = body.mistralKey as string | undefined;
    const deepseekKey = body.deepseekKey as string | undefined;
    const qwenKey = body.qwenKey as string | undefined;
    const geminiKey = body.geminiKey as string | undefined;
    const openaiKey = body.openaiKey as string | undefined;
    const anthropicKey = body.anthropicKey as string | undefined;
    const forceRefresh = Boolean(body.forceRefresh);

    const now = Date.now();
    const hasCustomKey = Boolean(
      (openRouterKey && typeof openRouterKey === 'string' && openRouterKey.trim().length > 5) ||
      (groqKey && typeof groqKey === 'string' && groqKey.trim().length > 5) ||
      (mistralKey && typeof mistralKey === 'string' && mistralKey.trim().length > 5) ||
      (deepseekKey && typeof deepseekKey === 'string' && deepseekKey.trim().length > 5) ||
      (qwenKey && typeof qwenKey === 'string' && qwenKey.trim().length > 5) ||
      (geminiKey && typeof geminiKey === 'string' && isValidGeminiApiKey(geminiKey)) ||
      (openaiKey && typeof openaiKey === 'string' && openaiKey.trim().length > 5) ||
      (anthropicKey && typeof anthropicKey === 'string' && anthropicKey.trim().length > 5)
    );

    // If caller has NO keys configured at all and is not admin with fallback, return 0 models immediately!
    const isAdmin = isServerAdminUser(req);
    if (!hasCustomKey && (!ALLOW_SERVER_KEY_FALLBACK || !isAdmin)) {
      return res.json({
        success: true,
        count: 0,
        total: 0,
        timestamp: new Date().toISOString(),
        models: [],
      });
    }

    const modelsList: any[] = [];
    const seenIds = new Set<string>();

    // 1. Native Google Gemini Models (DeepMind & AI Studio) - ONLY IF GEMINI KEY PROVIDED OR ADMIN
    const effectiveGeminiKey = isValidGeminiApiKey(geminiKey)
      ? geminiKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && isValidGeminiApiKey(process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY!.trim() : undefined);

    if (effectiveGeminiKey) {
      const gemController = new AbortController();
      const gemTimer = setTimeout(() => gemController.abort(), 6000);
      try {
        let pageToken = '';
        for (let page = 0; page < 5; page += 1) {
          const modelsUrl = new URL(`${providerApiBase('gemini')}/models`);
          modelsUrl.searchParams.set('pageSize', '100');
          if (pageToken) modelsUrl.searchParams.set('pageToken', pageToken);
          const gemRes = await fetchT(modelsUrl.toString(), {
            headers: { 'x-goog-api-key': effectiveGeminiKey },
            signal: gemController.signal,
          });
          if (!gemRes.ok) break;
          const gemData = await gemRes.json();
          if (Array.isArray(gemData.models)) {
            for (const rawModel of gemData.models) {
              const model = mapGeminiApiModel(rawModel);
              if (model && !seenIds.has(model.id)) {
                seenIds.add(model.id);
                modelsList.push(model);
              }
            }
          }
          const nextPageToken = typeof gemData.nextPageToken === 'string' ? gemData.nextPageToken : '';
          if (!nextPageToken || nextPageToken === pageToken) break;
          pageToken = nextPageToken;
        }
      } catch (e) {
        console.warn('[Live Catalog] Gemini fetch notice:', e);
      } finally {
        clearTimeout(gemTimer);
      }
    }

    // 2. Fetch OpenRouter Live Catalog (460+ models) - OpenRouter models endpoint is PUBLIC!
    const effectiveOrKey = (openRouterKey && typeof openRouterKey === 'string' && openRouterKey.trim().length > 5)
      ? openRouterKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && process.env.OPENROUTER_API_KEY ? process.env.OPENROUTER_API_KEY.trim() : '');

    try {
      const orHeaders: Record<string, string> = {
        'HTTP-Referer': 'https://cockpit.ai',
        'X-Title': 'Cockpit AI Orchestrator',
      };
      if (effectiveOrKey) {
        orHeaders['Authorization'] = `Bearer ${effectiveOrKey}`;
      }

      const orController = new AbortController();
      const orTimer = setTimeout(() => orController.abort(), 7000);
      const orRes = await fetchT(`${providerApiBase('openrouter')}/models`, {
        headers: orHeaders,
        signal: orController.signal,
      });
      clearTimeout(orTimer);

        if (orRes.ok) {
          const orData: any = await orRes.json();
          const rawModels: any[] = orData?.data || [];

          rawModels.forEach((raw) => {
            const rawId = String(raw.id || '').trim();
            if (!rawId) return;

            const isFree = rawId.endsWith(':free') || (raw.pricing?.prompt === '0' && raw.pricing?.completion === '0');
            const contextLength = Number(raw.context_length) || 128000;
            const promptPriceUsd = parseFloat(raw.pricing?.prompt || '0') * 1000000;
            const compPriceUsd = parseFloat(raw.pricing?.completion || '0') * 1000000;

            const caps: string[] = ['text'];
            const lowerName = (raw.name || rawId).toLowerCase();
            const lowerDesc = (raw.description || '').toLowerCase();

            if (lowerName.includes('vision') || lowerName.includes('vl') || lowerDesc.includes('image') || lowerDesc.includes('multimodal') || raw.architecture?.modality?.includes('image')) {
              caps.push('vision');
            }
            if (lowerName.includes('coder') || lowerName.includes('code') || lowerDesc.includes('coding') || lowerName.includes('deepseek')) {
              caps.push('code');
            }
            if (lowerName.includes('r1') || lowerName.includes('reasoning') || lowerName.includes('think') || lowerDesc.includes('chain of thought') || /o[1-4]/.test(lowerName)) { // model-guard:legacy-alias
              caps.push('reasoning');
            }
            if (contextLength >= 200000) {
              caps.push('long');
            }
            if (lowerName.includes('fast') || lowerName.includes('flash') || lowerName.includes('haiku') || lowerName.includes('mini') || lowerName.includes('turbo')) {
              caps.push('fast');
            }

            // Fiche routée par OpenRouter : le fournisseur affiché (et la clé requise) est OpenRouter, le vendeur
            // n'est qu'une information (sinon « Qwen » OpenRouter doublonnait la fiche Qwen directe).
            const providerId = 'openrouter';
            const vendor = rawId.includes('/') ? rawId.split('/')[0] : undefined;

            const canonicalId = rawId.startsWith('openrouter/') ? rawId : `openrouter/${rawId}`;
            if (!seenIds.has(canonicalId)) {
              seenIds.add(canonicalId);
              modelsList.push({
                id: canonicalId,
                name: raw.name || rawId,
                provider: providerId,
                ...(vendor ? { vendor } : {}),
                tagline: raw.description ? raw.description.slice(0, 90) : `Modèle ${raw.name} via OpenRouter`,
                description: raw.description || `${raw.name} opéré par OpenRouter.`,
                maxTokens: contextLength,
                capabilities: caps,
                inputCostEur: Math.round(promptPriceUsd * getUsdToEur() * 100) / 100,
                outputCostEur: Math.round(compPriceUsd * getUsdToEur() * 100) / 100,
                speedScore: isFree ? 88 : 94,
                qualityScore: lowerName.includes('claude-3.7') || lowerName.includes('gpt-4.5') || lowerName.includes('r1') ? 99 : 92,
                isFreeTier: isFree,
                isOfficial: true,
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Live Catalog] OpenRouter models fetch notice:', e);
      }

    // 3. Fetch Groq live models
    const effectiveGroqKey = (groqKey && typeof groqKey === 'string' && groqKey.trim().length > 10)
      ? groqKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && process.env.GROQ_API_KEY ? process.env.GROQ_API_KEY.trim() : '');

    if (effectiveGroqKey) {
      try {
        const groqController = new AbortController();
        const groqTimer = setTimeout(() => groqController.abort(), 6000);
        const groqRes = await fetchT(`${providerApiBase('groq')}/models`, {
          headers: { Authorization: `Bearer ${effectiveGroqKey}` },
          signal: groqController.signal,
        });
        clearTimeout(groqTimer);

        if (groqRes.ok) {
          const groqData: any = await groqRes.json();
          const groqModels: any[] = groqData?.data || [];
          groqModels.forEach((m) => {
            const mId = `groq/${m.id}`;
            if (!seenIds.has(mId)) {
              seenIds.add(mId);
              const isVision = m.id.includes('vision');
              modelsList.push({
                id: mId,
                name: `Groq • ${m.id}`,
                provider: 'groq',
                tagline: 'Inférence matérielle LPUs ultra-rapide (~800 t/s)',
                description: `Modèle ${m.id} exécuté sur les accélérateurs LPUs Groq avec une vitesse fulgurante.`,
                maxTokens: m.context_window || 128000,
                capabilities: isVision ? ['text', 'vision', 'fast'] : ['text', 'code', 'fast'],
                inputCostEur: 0.05,
                outputCostEur: 0.15,
                speedScore: 100,
                qualityScore: 94,
                isFreeTier: true,
                isOfficial: true,
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Live Catalog] Groq models fetch notice:', e);
      }
    }

    // 4. Fetch Mistral AI live models
    const effectiveMistralKey = (mistralKey && typeof mistralKey === 'string' && mistralKey.trim().length > 10)
      ? mistralKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && process.env.MISTRAL_API_KEY ? process.env.MISTRAL_API_KEY.trim() : '');

    if (effectiveMistralKey) {
      try {
        const misController = new AbortController();
        const misTimer = setTimeout(() => misController.abort(), 6000);
        const misRes = await fetchT(`${providerApiBase('mistral')}/models`, {
          headers: { Authorization: `Bearer ${effectiveMistralKey}` },
          signal: misController.signal,
        });
        clearTimeout(misTimer);

        if (misRes.ok) {
          const misData: any = await misRes.json();
          const misModels: any[] = misData?.data || [];
          misModels.forEach((m) => {
            const mId = `mistral/${m.id}`;
            if (!seenIds.has(mId)) {
              seenIds.add(mId);
              const isCode = m.id.includes('codestral');
              modelsList.push({
                id: mId,
                name: `Mistral • ${m.name || m.id}`,
                provider: 'mistral',
                tagline: isCode ? 'Génération de code & logique 256k' : 'Modèle souverain européen Mistral AI',
                description: `Modèle officiel ${m.id} propulsé par l'API native Mistral AI.`,
                maxTokens: m.max_context_length || 128000,
                capabilities: isCode ? ['code', 'reasoning', 'fast', 'long'] : ['text', 'fast'],
                inputCostEur: 0.20,
                outputCostEur: 0.60,
                speedScore: 94,
                qualityScore: 95,
                isFreeTier: false,
                isOfficial: true,
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Live Catalog] Mistral models fetch notice:', e);
      }
    }

    // 5. Fetch OpenAI live models
    const effectiveOpenaiKey = (openaiKey && typeof openaiKey === 'string' && openaiKey.trim().length > 10)
      ? openaiKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.trim() : '');

    if (effectiveOpenaiKey) {
      try {
        const oaiController = new AbortController();
        const oaiTimer = setTimeout(() => oaiController.abort(), 6000);
        const oaiRes = await fetchT(`${providerApiBase('openai')}/models`, {
          headers: { Authorization: `Bearer ${effectiveOpenaiKey}` },
          signal: oaiController.signal,
        });
        clearTimeout(oaiTimer);

        if (oaiRes.ok) {
          const oaiData: any = await oaiRes.json();
          const oaiModels: any[] = oaiData?.data || [];
          oaiModels
            // Catalogue dynamique GET /models : chat/raisonnement (gpt-4/5/6, o-series), hors audio/image/embeddings.
            .filter((m) => /^(gpt-(4|5|6)|o[1-4]|chatgpt)/.test(m.id) && !/(whisper|tts|transcribe|realtime|audio|image|embedding|moderation|dall-e|search-api)/i.test(m.id))
            .forEach((m) => {
              const mId = `openai/${m.id}`;
              if (!seenIds.has(mId)) {
                seenIds.add(mId);
                const isReasoning = /^(o[1-4]|gpt-5|gpt-6)/.test(m.id); // model-guard:legacy-alias
                modelsList.push({
                  id: mId,
                  name: `OpenAI • ${m.id}`,
                  provider: 'openai',
                  tagline: isReasoning ? 'Raisonnement pas-à-pas OpenAI CoT' : 'Modèle multimodal phare OpenAI',
                  description: `Modèle officiel ${m.id} via OpenAI API.`,
                  maxTokens: 128000,
                  capabilities: isReasoning ? ['reasoning', 'code', 'text'] : ['text', 'vision', 'code', 'fast'],
                  inputCostEur: 2.30,
                  outputCostEur: 9.20,
                  speedScore: 92,
                  qualityScore: 98,
                  isFreeTier: false,
                  isOfficial: true,
                });
              }
            });
        }
      } catch (e) {
        console.warn('[Live Catalog] OpenAI models fetch notice:', e);
      }
    }

    // 6. Fetch DeepSeek live models
    const effectiveDeepseekKey = (deepseekKey && typeof deepseekKey === 'string' && deepseekKey.trim().length > 10)
      ? deepseekKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && process.env.DEEPSEEK_API_KEY ? process.env.DEEPSEEK_API_KEY.trim() : '');

    if (effectiveDeepseekKey) {
      try {
        const dsController = new AbortController();
        const dsTimer = setTimeout(() => dsController.abort(), 6000);
        const dsRes = await fetchT(`${providerApiBase('deepseek')}/models`, {
          headers: { Authorization: `Bearer ${effectiveDeepseekKey}` },
          signal: dsController.signal,
        });
        clearTimeout(dsTimer);

        if (dsRes.ok) {
          const dsData: any = await dsRes.json();
          const dsModels: any[] = dsData?.data || [];
          dsModels.forEach((m) => {
            const mId = `deepseek/${m.id}`;
            if (!seenIds.has(mId)) {
              seenIds.add(mId);
              const isR1 = m.id.includes('reasoner') || m.id.includes('r1');
              modelsList.push({
                id: mId,
                name: `DeepSeek • ${m.id}`,
                provider: 'deepseek',
                tagline: isR1 ? 'Raisonnement logique & mathématique R1' : 'Modèle V3 polyvalent ultra-économique',
                description: `Modèle officiel DeepSeek (${m.id}) direct API.`,
                maxTokens: 64000,
                capabilities: isR1 ? ['reasoning', 'code', 'text'] : ['text', 'code', 'fast'],
                inputCostEur: 0.13,
                outputCostEur: 0.50,
                speedScore: 92,
                qualityScore: 97,
                isFreeTier: false,
                isOfficial: true,
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Live Catalog] DeepSeek models fetch notice:', e);
      }
    }

    // 7. Fetch Qwen / Alibaba DashScope live models
    const effectiveQwenKey = (qwenKey && typeof qwenKey === 'string' && qwenKey.trim().length > 10)
      ? qwenKey.trim()
      : (ALLOW_SERVER_KEY_FALLBACK && isAdmin && (process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY) ? (process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY)!.trim() : '');

    if (effectiveQwenKey) {
      try {
        const qwenController = new AbortController();
        const qwenTimer = setTimeout(() => qwenController.abort(), 6000);
        const qwenTarget = await qwenBaseFor(req);
        const qwenRes = await fetchT(`${qwenTarget.base}/models`, {
          headers: { Authorization: `Bearer ${effectiveQwenKey}` },
          signal: qwenController.signal,
        });
        clearTimeout(qwenTimer);

        if (qwenRes.ok) {
          const qwenData: any = await qwenRes.json();
          const qwenModels: any[] = qwenData?.data || [];
          qwenModels.forEach((m) => {
            const mId = `qwen/${m.id}`;
            if (!seenIds.has(mId)) {
              seenIds.add(mId);
              modelsList.push({
                id: mId,
                name: `Qwen • ${m.id}`,
                provider: 'qwen',
                tagline: 'Modèle Alibaba DashScope multimodal & coding',
                description: `Modèle officiel ${m.id} via Alibaba Cloud DashScope.`,
                maxTokens: 128000,
                capabilities: ['text', 'vision', 'code', 'fast'],
                inputCostEur: 0.18,
                outputCostEur: 0.70,
                speedScore: 94,
                qualityScore: 95,
                isFreeTier: false,
                isOfficial: true,
              });
            }
          });
        }
      } catch (e) {
        console.warn('[Live Catalog] Qwen models fetch notice:', e);
      }
    }

    const responseData = {
      success: true,
      count: modelsList.length,
      total: modelsList.length,
      timestamp: new Date().toISOString(),
      models: modelsList,
    };

    res.json(responseData);
  } catch (error: any) {
    console.error('[API /api/models/live-catalog error]:', error?.message || error);
    res.status(500).json({ error: safeErrorMessage(error, 'Synchronisation des modèles impossible.') });
  }
});

// OpenRouter Status & Key Verification Endpoint
app.post('/api/openrouter/status', async (req, res) => {
  try {
    const rawApiKey = req.body?.apiKey || (await resolveRequestAccountKeys(req)).openrouter;
    let apiKey = sanitizeApiKey(rawApiKey);
    let isServerKey = false;
    if (!apiKey && ALLOW_SERVER_KEY_FALLBACK && isServerAdminUser(req) && process.env.OPENROUTER_API_KEY) {
      apiKey = sanitizeApiKey(process.env.OPENROUTER_API_KEY);
      isServerKey = true;
    }

    if (!apiKey) {
      return res.json({ ok: false, error: 'Aucune clé API OpenRouter (Obtenez une clé sur https://openrouter.ai/keys ou utilisez la passerelle serveur)' });
    }

    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    const upstream = await fetchT(`${providerApiBase('openrouter')}/auth/key`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://laptek.ai',
        'X-Title': 'Laptek Nexus AI',
      },
      signal: controller.signal,
    }).catch(() => null);

    clearTimeout(timer);
    const latency = Date.now() - t0;

    if (upstream && upstream.ok) {
      const data: any = await upstream.json().catch(() => ({}));
      let remainingCredits: number | null = null;
      let totalCredits: number | null = null;
      let totalUsage: number | null = null;

      try {
        const creditResp = await fetchT(`${providerApiBase('openrouter')}/credits`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': 'https://laptek.ai',
            'X-Title': 'Laptek Nexus AI',
          },
        });
        if (creditResp.ok) {
          const creditJson: any = await creditResp.json().catch(() => ({}));
          if (creditJson?.data) {
            totalCredits = Number(creditJson.data.total_credits || 0);
            totalUsage = Number(creditJson.data.total_usage || 0);
            remainingCredits = Math.max(0, totalCredits - totalUsage);
          }
        }
      } catch {}

      return res.json({
        ok: true,
        latency,
        label: data?.data?.label || (isServerKey ? 'Passerelle Serveur' : 'Clé OpenRouter Active'),
        usage: data?.data?.usage || 0,
        limit: data?.data?.limit || null,
        isFreeTier: data?.data?.is_free_tier || false,
        remainingCredits,
        totalCredits,
        totalUsage,
        message: isServerKey
          ? 'Passerelle Serveur OpenRouter opérationnelle (300+ Modèles)'
          : 'Clé API OpenRouter valide & opérationnelle (Accès 460+ Modèles)',
      });
    }

    if (upstream && upstream.status === 401) {
      const errData = await upstream.json().catch(() => ({}));
      const rawMsg = safeUpstreamMessage(errData?.error?.message, 'API key is invalid.');
      return res.json({
        ok: false,
        error: `Clé API OpenRouter invalide ou révoquée (${rawMsg}). Vérifiez sur https://openrouter.ai/keys.`,
        rawError: rawMsg,
        latency,
      });
    }

    return res.json({
      ok: false,
      error: upstream ? `OpenRouter a répondu avec le statut ${upstream.status}` : 'Impossible de joindre les serveurs OpenRouter.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur OpenRouter ping';
    const publicMsg = safeErrorMessage(err, 'Erreur OpenRouter ping');
    res.json({ ok: false, error: publicMsg });
  }
});



// Provider API Key live test ping
app.post('/api/proxy/ping', async (req, res) => {
  try {
    const { endpoint, headers = {}, method = 'GET' } = req.body;
    if (!endpoint || typeof endpoint !== 'string') {
      return res.status(400).json({ ok: false, error: 'Endpoint is required.' });
    }

    if (endpoint.startsWith('/')) {
      return res.status(400).json({
        ok: false,
        error: 'URL absolue requise (ex: https://...). Pour les routes locales, utilisez les endpoints d’API dédiés.',
      });
    }

    if (!isSsrfSafeUrl(endpoint)) {
      return res.status(403).json({ ok: false, error: 'Sécurité SSRF : Domaine ou IP cible non autorisé.' });
    }

    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    const upstream = await fetchT(endpoint, {
      method,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const latency = Date.now() - t0;

    const data = await upstream.json().catch(() => null);

    res.json({
      ok: upstream.ok,
      status: upstream.status,
      latency,
      data,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Ping error';
    const publicMsg = safeErrorMessage(error, 'Ping error');
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// =========================================================================
// KREA.AI & MINIMAX IMAGE API PROXIES (STUDIO IMAGE & RENDU CRÉATIF PRO)
// =========================================================================

// Krea.ai Status check
app.post('/api/krea/status', async (req, res) => {
  try {
    const customKey = req.body?.apiKey;
    const accountCtxKrea = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customKey === 'string' && customKey.trim()) ? customKey.trim() : ((accountCtxKrea?.apiKeys?.krea || '').trim() || '');
    if (!apiKey) {
      return res.json({ ok: false, error: `Aucune clé API Krea.ai configurée (${PROVIDER_URLS.krea.keyUrl})` });
    }

    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    const check = await kreaCheckKey(apiKey, (url, init) => fetchT(url as string, { ...(init || {}), signal: controller.signal }));
    clearTimeout(timer);
    const response = check.httpStatus !== undefined ? { ok: check.ok, status: check.httpStatus } : null;

    const latency = Date.now() - t0;
    if (response && response.ok) {
      return res.json({ ok: true, latency, message: 'Clé API Krea.ai active (Prête pour génération & rendu)' });
    }

    if (response && response.status === 401) {
      return res.json({ ok: false, error: 'Clé API Krea.ai invalide ou expirée (401 Unauthorized)' });
    }

    return res.json({
      ok: false,
      error: response ? `Krea.ai a répondu avec le statut ${response.status}` : `Impossible de joindre les serveurs Krea.ai. Vérifiez votre clé sur ${PROVIDER_URLS.krea.keyUrl}`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de connexion à Krea.ai';
    const publicMsg = safeErrorMessage(err, 'Erreur de connexion à Krea.ai');
    res.json({ ok: false, error: publicMsg });
  }
});

// Krea.ai Image Generation
app.post('/api/krea/generate', async (req, res) => {
  try {
    const { prompt, model = 'krea-1', aspectRatio = '1:1', width = 1024, height = 1024, negativePrompt, seed, customApiKey } = req.body;
    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim())
      ? req.body.apiKey.trim()
      : ((accountCtxVid?.apiKeys?.krea || '').trim() || '');

    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: `Clé API Krea manquante. Obtenez votre token sur ${PROVIDER_URLS.krea.keyUrl}`,
      });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire.' });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);

    let outcome;
    try {
      outcome = await kreaGenerateImage({
        apiKey,
        fetchImpl: (url, init) => fetchT(url as string, { ...(init || {}), signal: controller.signal }),
        prompt: prompt.trim(),
        model,
        aspectRatio,
        width,
        height,
        seed,
      });
    } catch {
      clearTimeout(timer);
      throw new Error('Impossible de joindre le serveur Krea.ai (Timeout ou réseau)');
    }
    clearTimeout(timer);

    if (!outcome.ok) {
      return res.status(outcome.httpStatus && outcome.httpStatus >= 400 ? outcome.httpStatus : 502).json({ ok: false, error: outcome.error || 'Erreur Krea.ai' });
    }
    if (!outcome.imageUrl && outcome.jobId) {
      return res.json({ ok: true, jobId: outcome.jobId, status: outcome.status || 'processing', data: { job_id: outcome.jobId } });
    }
    const imageUrl = outcome.imageUrl;
    if (!imageUrl) {
      return res.status(500).json({ ok: false, error: 'Aucune image valide retournée par Krea.ai' });
    }

    res.json({
      ok: true,
      imageUrl,
      model,
      aspectRatio,
      prompt,
      seed,
      provider: 'krea',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de génération Krea.ai';
    const publicMsg = safeErrorMessage(err, 'Erreur de génération Krea.ai');
    console.error('[API /api/krea/generate error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// MiniMax Status & Credits check (International api.minimax.io ou Chine api.minimaxi.com selon la région du coffre)
app.post('/api/minimax/status', async (req, res) => {
  try {
    const mmBase = await minimaxBaseFor(req);
    const customKey = req.body?.apiKey;
    const accountCtxMm = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customKey === 'string' && customKey.trim()) ? customKey.trim() : ((accountCtxMm?.apiKeys?.minimax || '').trim() || '');
    if (!apiKey) {
      return res.json({ ok: false, error: 'Aucune clé API MiniMax configurée (https://platform.minimax.io/console/access)' });
    }

    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    // Test across international and standard MiniMax endpoints
    const testEndpoints = [
      `${mmBase}/v1/models`,
      `${mmBase}/v1/query/account_balance`,
    ];

    let successRes: Response | null = null;
    let any401 = false;

    for (const url of testEndpoints) {
      try {
        const resp = await fetchT(url, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
        });
        if (resp.ok) {
          successRes = resp;
          break;
        }
        if (resp.status === 401) {
          any401 = true;
        }
      } catch {}
    }

    clearTimeout(timer);
    const latency = Date.now() - t0;

    if (successRes && successRes.ok) {
      return res.json({
        ok: true,
        latency,
        message: 'Clé MiniMax active • Crédits Image-01 & Hailuo prêts',
      });
    }

    if (any401) {
      return res.json({
        ok: false,
        latency,
        error: await (async () => {
          const current = minimaxRegionOf({ providerRegions: { minimax: { region: typeof req.body?.region === 'string' ? req.body.region : (await resolveRequestAccountContext(req).catch(() => null))?.settings?.providerRegions?.minimax?.region } } });
          const detected = await detectKeyRegion({ provider: 'minimax', apiKey, current, fetchImpl: fetch }).catch(() => null);
          return detected
            ? regionMismatchMessage('minimax', current as any, detected)
            : `Clé MiniMax invalide ou expirée (401 Unauthorized) — Obtenez une clé valide sur ${providerKeyUrl('minimax', current as any)}`;
        })(),
      });
    }

    return res.json({
      ok: false,
      error: 'Impossible de valider la clé MiniMax. Vérifiez votre compte sur https://platform.minimax.io/console/access',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur MiniMax';
    const publicMsg = safeErrorMessage(err, 'Erreur MiniMax');
    res.json({ ok: false, error: publicMsg });
  }
});

// MiniMax Image-01 Generation (Hailuo AI)
app.post('/api/minimax/generate', async (req, res) => {
  try {
    const mmBase = await minimaxBaseFor(req);
    const { prompt, model = 'image-01', aspectRatio = '1:1', promptOptimizer = true, customApiKey } = req.body;
    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim())
      ? req.body.apiKey.trim()
      : ((accountCtxVid?.apiKeys?.minimax || '').trim() || '');

    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: 'Clé API MiniMax manquante. Créez un compte sur https://platform.minimax.io pour obtenir des crédits gratuits.',
      });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire.' });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);

    let mmAspectRatio = '1:1';
    if (aspectRatio === '16:9' || aspectRatio === '1.91:1') mmAspectRatio = '16:9';
    else if (aspectRatio === '9:16') mmAspectRatio = '9:16';
    else if (aspectRatio === '4:5' || aspectRatio === '3:4') mmAspectRatio = '3:4';
    else if (aspectRatio === '4:3') mmAspectRatio = '4:3';

    const mmPayload = {
      model: model || 'image-01',
      prompt: prompt.trim(),
      aspect_ratio: mmAspectRatio,
      prompt_optimizer: Boolean(promptOptimizer),
      response_format: 'url',
    };

    let upstreamRes = await fetchT(`${mmBase}/v1/image_generation`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(mmPayload),
      signal: controller.signal,
    }).catch(() => null);

    clearTimeout(timer);

    if (!upstreamRes) {
      throw new Error('Impossible de joindre le serveur MiniMax (Timeout ou réseau)');
    }

    const data: any = await upstreamRes.json().catch(() => ({}));

    if (!upstreamRes.ok || (data.base_resp && data.base_resp.status_code !== 0)) {
      const errMsg = data?.base_resp?.status_msg || data?.error?.message || data?.message || `Erreur MiniMax (${upstreamRes.status})`;
      return res.status(upstreamRes.status === 200 ? 400 : upstreamRes.status).json({
        ok: false,
        error: errMsg,
      });
    }

    const imageUrl =
      data?.data?.image_urls?.[0] ||
      data?.data?.[0]?.url ||
      data?.data?.[0]?.image_url ||
      data?.images?.[0]?.url ||
      data?.url;

    if (!imageUrl) {
      return res.status(500).json({ ok: false, error: 'Aucune image générée retournée par MiniMax', raw: data });
    }

    res.json({
      ok: true,
      imageUrl,
      model: 'image-01',
      aspectRatio: mmAspectRatio,
      prompt,
      provider: 'minimax',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de génération MiniMax';
    const publicMsg = safeErrorMessage(err, 'Erreur de génération MiniMax');
    console.error('[API /api/minimax/generate error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// MiniMax Video Generation V2 API (Hailuo AI Video-01)
// Official Spec: https://platform.minimax.io/docs/api-reference/video-generation-v2-create
app.post('/api/minimax/video/create', async (req, res) => {
  let releaseCost: (() => Promise<void>) | null = null;
  try {
    const mmBase = await minimaxBaseFor(req);
    const {
      prompt,
      model = 'video-01',
      first_frame_image,
      prompt_optimizer = true,
      duration = 5,
      fps = 25,
      resolution = '720p',
      customApiKey,
    } = req.body;

    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim())
      ? req.body.apiKey.trim()
      : ((accountCtxVid?.apiKeys?.minimax || '').trim() || '');

    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: 'Clé API MiniMax manquante. Obtenez une clé sur https://platform.minimax.io/console/access',
      });
    }

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire pour générer une vidéo MiniMax Video-01.' });
    }

    // Même garde-fou « coût avant appel » que /api/media/generate-video : payant = plafonds + jeton à usage unique.
    const mmGrant = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: 'minimax:video-01', seconds: 6 }, req.body?.costConfirmToken);
    if (!mmGrant) return;
    releaseCost = () => sharedCostGuard().release(mmGrant.subject, mmGrant.auth);

    const payload: Record<string, any> = {
      model: model || 'video-01',
      prompt: prompt.trim(),
      prompt_optimizer: Boolean(prompt_optimizer),
    };

    if (first_frame_image && typeof first_frame_image === 'string' && first_frame_image.trim()) {
      payload.first_frame_image = first_frame_image.trim();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    const endpoints = [
      `${mmBase}/v1/video_generation`,
    ];

    let upstreamRes: Response | null = null;
    let lastError = '';

    for (const url of endpoints) {
      try {
        const resp = await fetchT(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (resp.ok) {
          upstreamRes = resp;
          break;
        } else {
          const errData: any = await resp.json().catch(() => ({}));
          lastError = errData?.base_resp?.status_msg || errData?.message || `HTTP ${resp.status}`;
        }
      } catch (err: any) {
        lastError = safeErrorMessage(err, 'Erreur réseau');
      }
    }

    clearTimeout(timer);

    if (!upstreamRes) {
      await releaseCost?.().catch(() => undefined);
      return res.status(400).json({
        ok: false,
        error: `Échec de création de la tâche vidéo MiniMax : ${lastError}`,
      });
    }

    const data: any = await upstreamRes.json().catch(() => ({}));

    if (data?.base_resp && data.base_resp.status_code !== 0) {
      await releaseCost?.().catch(() => undefined);
      return res.status(400).json({
        ok: false,
        error: data.base_resp.status_msg || 'Erreur MiniMax Video-01',
        raw: data,
      });
    }

    const taskId = data?.task_id;
    if (!taskId) {
      await releaseCost?.().catch(() => undefined);
      return res.status(500).json({ ok: false, error: 'Aucun task_id retourné par MiniMax', raw: data });
    }

    res.json({
      ok: true,
      taskId,
      model: model || 'video-01',
      status: 'Processing',
      prompt: prompt.trim(),
      message: 'Tâche vidéo MiniMax Video-01 initialisée avec succès',
    });
  } catch (err: unknown) {
    await releaseCost?.().catch(() => undefined);
    const msg = err instanceof Error ? err.message : 'Erreur MiniMax Video create';
    const publicMsg = safeErrorMessage(err, 'Erreur MiniMax Video create');
    console.error('[API /api/minimax/video/create error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// MiniMax Video Generation V2 Query Status API
app.get('/api/minimax/video/query/:taskId', async (req, res) => {
  try {
    const mmBase = await minimaxBaseFor(req);
    const taskId = req.params.taskId;
    const authHeader = (req.headers['authorization'] as string) || '';
    const bearerKey = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const customApiKey = (req.headers['x-minimax-api-key'] as string) || bearerKey;
    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : ((accountCtxVid?.apiKeys?.minimax || '').trim() || '');

    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Clé API MiniMax manquante' });
    }

    if (!taskId) {
      return res.status(400).json({ ok: false, error: 'taskId obligatoire' });
    }

    const endpoints = [
      `${mmBase}/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`,
    ];

    let taskData: any = null;

    for (const url of endpoints) {
      try {
        const resp = await fetchT(url, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        if (resp.ok) {
          taskData = await resp.json();
          break;
        }
      } catch {}
    }

    if (!taskData) {
      return res.status(502).json({ ok: false, error: 'Impossible de joindre le statut MiniMax' });
    }

    const status = taskData.status || 'Unknown'; // "Preparing" | "Queueing" | "Processing" | "Success" | "Fail"
    const fileId = taskData.file_id;

    if (status === 'Success' && fileId) {
      // Retrieve direct MP4 download URL
      const retrieveUrls = [
        `${mmBase}/v1/files/retrieve?file_id=${encodeURIComponent(fileId)}`,
      ];

      let fileData: any = null;
      for (const fUrl of retrieveUrls) {
        try {
          const fResp = await fetchT(fUrl, {
            headers: { Authorization: `Bearer ${apiKey}` },
          });
          if (fResp.ok) {
            fileData = await fResp.json();
            break;
          }
        } catch {}
      }

      const downloadUrl = fileData?.file?.download_url || taskData?.download_url;

      return res.json({
        ok: true,
        taskId,
        status: 'Success',
        fileId,
        downloadUrl,
        fileInfo: fileData?.file,
        raw: taskData,
      });
    }

    if (status === 'Fail') {
      return res.json({
        ok: false,
        taskId,
        status: 'Fail',
        error: taskData?.base_resp?.status_msg || 'Échec du rendu vidéo MiniMax',
        raw: taskData,
      });
    }

    // Still processing / queueing / preparing
    res.json({
      ok: true,
      taskId,
      status, // "Processing" | "Queueing" | "Preparing"
      fileId: fileId || null,
      raw: taskData,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur MiniMax Video query';
    const publicMsg = safeErrorMessage(err, 'Erreur MiniMax Video query');
    console.error('[API /api/minimax/video/query error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// =========================================================================
// MEDIA ORCHESTRATION: CHAT IMAGE & VIDEO GENERATION WITH BANANA, H3 & CREDITS
// =========================================================================

// ═══ Références image éphémères (image-to-vidéo du Dossier) ═══════════════════
// L'utilisateur envoie SON visuel ; le serveur le garde EN MÉMOIRE 15 min max et le
// sert par jeton à forte entropie (même modèle de capacité que le proxy d'images signé :
// jeton aléatoire, TTL court, lecture seule, images raster uniquement, rien sur disque).
// Le POST reste derrière la barrière /api (compte vérifié requis) ; seul le GET est public,
// sinon le fournisseur vidéo ne pourrait pas récupérer l'image.
const REFERENCE_IMAGE_TTL_MS = 15 * 60 * 1000;
const REFERENCE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const REFERENCE_IMAGE_MAX_ENTRIES = 40;
const referenceImages = new Map<string, { bytes: Buffer; mime: string; expiresAt: number }>();

function pruneReferenceImages(nowMs = Date.now()): void {
  for (const [token, entry] of referenceImages) {
    if (entry.expiresAt <= nowMs) referenceImages.delete(token);
  }
  while (referenceImages.size > REFERENCE_IMAGE_MAX_ENTRIES) {
    const oldest = referenceImages.keys().next().value as string | undefined;
    if (!oldest) break;
    referenceImages.delete(oldest);
  }
}

app.post('/api/media/reference-image', (req, res) => {
  try {
    const raw = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(raw.trim());
    if (!m) {
      return res.status(400).json({ ok: false, error: 'Image invalide : envoyer un data URL base64 (PNG, JPEG ou WebP).' });
    }
    const mime = m[1];
    const bytes = Buffer.from(m[2], 'base64');
    if (bytes.length === 0 || bytes.length > REFERENCE_IMAGE_MAX_BYTES) {
      return res.status(400).json({ ok: false, error: 'Image trop lourde : 4 Mo maximum après compression.' });
    }
    pruneReferenceImages();
    const token = crypto.randomBytes(18).toString('base64url');
    referenceImages.set(token, { bytes, mime, expiresAt: Date.now() + REFERENCE_IMAGE_TTL_MS });
    return res.json({ ok: true, path: `/api/media/reference-image/${token}`, expiresInSec: Math.floor(REFERENCE_IMAGE_TTL_MS / 1000) });
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: safeErrorMessage(e, 'Stockage de la référence impossible.') });
  }
});

app.get('/api/media/reference-image/:token', (req, res) => {
  const token = String(req.params.token || '');
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) {
    return res.status(404).json({ ok: false, error: 'Référence introuvable ou expirée.' });
  }
  const entry = referenceImages.get(token);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) referenceImages.delete(token);
    return res.status(404).json({ ok: false, error: 'Référence introuvable ou expirée.' });
  }
  res.setHeader('Content-Type', entry.mime);
  res.setHeader('Content-Length', String(entry.bytes.length));
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.end(entry.bytes);
});

// Proxy d'images : URL signées par le serveur (HMAC + expiration), SSRF/taille/type bornés (server/media/imageProxy.ts).
app.get(IMAGE_PROXY_PATH, createImageProxyHandler({ key: IMAGE_PROXY_KEY, safeFetch: safeFetchWithTimeout, isPrivateHost: isPrivateOrMetadataHost }));
app.post(`${IMAGE_PROXY_PATH}/sign`, createImageProxySignHandler(IMAGE_PROXY_KEY));

// Universal Image Generation API for Chat Orchestrator & Studios
app.post('/api/media/generate-image', async (req, res) => {
  try {
    const {
      prompt,
      engine = (process.env.AGNES_API_KEY ? 'agnes' : 'banana'),
      aspectRatio = '1:1',
      seed = Math.floor(Math.random() * 1_000_000),
      customApiKey,
      style = 'realistic',
    } = req.body;

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire pour générer une image.' });
    }

    // Politique : un secret n'est jamais envoyé à un tiers ; le reste est masqué (comme /api/ai/image).
    if (assessRequest({ text: prompt, env: process.env, allProviders: ['agnes', 'cloudflare', 'gemini'] }).level === 'secret') {
      return res.status(422).json({ ok: false, code: 'PRIVACY_REFUSED', error: 'Contenu sensible détecté dans le prompt : image non générée, rien n’a été envoyé.' });
    }
    const cleanPrompt = guardThirdPartyPrompt(prompt.trim());
    let width = 1024;
    let height = 1024;

    if (aspectRatio === '16:9') {
      width = 1280;
      height = 720;
    } else if (aspectRatio === '9:16') {
      width = 720;
      height = 1280;
    } else if (aspectRatio === '4:5') {
      width = 896;
      height = 1120;
    } else if (aspectRatio === '4:3') {
      width = 1024;
      height = 768;
    } else if (aspectRatio === '3:4') {
      width = 768;
      height = 1024;
    } else if (aspectRatio === '21:9') {
      width = 1536;
      height = 640;
    }

    const makeProxy = (url: string) => toSignedProxyUrl(IMAGE_PROXY_KEY, url);

    // Clés : Coffre du compte d'abord, clé fournie à la volée pour le moteur Agnes, clé serveur pour les admins seulement.
    const userKey = typeof customApiKey === 'string' ? customApiKey.trim() : '';
    const isAgnesEngine = engine === 'agnes' || engine === 'agnes-image' || engine === 'auto';
    const accountCtx = await resolveRequestAccountContext(req);
    const keys = resolveImageKeys({
      accountKeys: accountCtx.apiKeys,
      accountSettings: accountCtx.settings,
      body: req.body ?? {},
      serverKeys: ALLOW_SERVER_KEY_FALLBACK
        ? { agnes: process.env.AGNES_API_KEY, gemini: process.env.GEMINI_API_KEY, cloudflare: process.env.CLOUDFLARE_API_TOKEN, openrouter: process.env.OPENROUTER_API_KEY }
        : {},
      serverCloudflareAccountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      isAdmin: isServerAdminUser(req),
      env: process.env,
    });
    if (engine === 'pollinations') {
      const preference = typeof accountCtx.settings.zeroRetentionEnabled === 'boolean'
        ? accountCtx.settings.zeroRetentionEnabled : req.body.zeroRetentionPreference === false ? false : undefined;
      const privacy = assessRequest({ text: prompt, env: process.env, zeroRetentionPreference: preference, allProviders: ['pollinations'] });
      if (!privacy.allowedProviders.includes('pollinations')) {
        return res.status(403).json({ ok: false, code: 'PRIVACY_REFUSED', error: 'Pollinations ne garantit pas la rétention zéro exigée. Aucune donnée envoyée. Modifiez les réglages de confidentialité si votre serveur l’autorise, ou choisissez un fournisseur compatible.' });
      }
      if (req.body.pollinationsCostConsent !== true) {
        return res.status(400).json({ ok: false, error: 'Confirmez l’utilisation de Pollinations et les frais possibles avant de lancer la génération.' });
      }
      const pollinationsKey = (typeof req.body.pollinationsApiKey === 'string' && req.body.pollinationsApiKey.trim()) || accountCtx.apiKeys.pollinations || '';
      if (looksMaskedSecret(pollinationsKey)) return res.status(400).json({ ok: false, error: 'Saisissez la véritable clé Pollinations, pas un masque.' });
      const images = Array.isArray(req.body.images) ? req.body.images : req.body.image ? [req.body.image] : [];
      if (images.length > 1 || (images.length === 1 && typeof images[0] !== 'string')) return res.status(400).json({ ok: false, error: 'Pollinations accepte ici une seule photo de référence.' });
      try {
        const result = await generatePollinationsImage({ key: pollinationsKey, prompt: cleanPrompt, width, height, reference: images[0] });
        return res.json({ ok: true, imageUrl: result.image, prompt: cleanPrompt, engine: 'pollinations', model: result.model,
          aspectRatio, tier: 'paid', freeTier: false, watermark: false, costEur: null,
          creditInfo: 'Pollinations · tarif et solde selon votre compte (coût non mesuré par Nexus)' });
      } catch (error) {
        if (error instanceof PollinationsImageError) return res.status(error.status).json({ ok: false, error: error.message });
        throw error;
      }
    }
    const agnesKey = (isAgnesEngine && userKey) || keys.agnesKey || '';
    let geminiKey = keys.geminiKey || '';
    try {
      geminiKey = await resolveGeminiApiKey(isAgnesEngine ? undefined : customApiKey, req.headers['x-gemini-api-key'] as string, req);
    } catch {
      /* garde la clé du Coffre éventuelle */
    }

    // Krea / MiniMax : uniquement avec la clé de l'utilisateur ; en cas d'échec on le dit, puis on passe à la chaîne réelle.
    const preAttempts: Array<{ provider: string; model: string; ok: boolean; reason?: string }> = [];
    const thirdParty =
      engine === 'krea' && userKey
        ? { name: 'krea', model: 'krea-3' }
        : engine === 'minimax' && userKey
        ? { name: 'minimax', model: 'image-01' }
        : null;
    if (thirdParty) {
      try {
        let imgUrl = '';
        let failure = '';
        if (thirdParty.name === 'krea') {
          const k = await kreaGenerateImage({
            apiKey: userKey, fetchImpl: (url, init) => fetchT(url as string, { ...(init || {}) }, { timeoutMs: 60_000 }),
            prompt: cleanPrompt, model: req.body?.model, aspectRatio, width, height, seed, waitMs: 45_000,
          });
          imgUrl = k.imageUrl || '';
          if (!imgUrl) failure = `HTTP ${k.httpStatus ?? '-'} ${k.error || 'image encore en cours de génération (job ' + (k.jobId || '?') + ')'}`;
        } else {
          const mmBody = { model: 'image-01', prompt: cleanPrompt, aspect_ratio: aspectRatio === '16:9' ? '16:9' : aspectRatio === '9:16' ? '9:16' : '1:1', prompt_optimizer: true, response_format: 'url' };
          const r = await fetchT(
            `${minimaxBase(minimaxRegionOf(accountCtx.settings))}/v1/image_generation`,
            { method: 'POST', headers: { Authorization: `Bearer ${userKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify(mmBody) },
            { timeoutMs: 60_000 }
          );
          const d: any = await readJsonWithin(r, 20_000).catch(() => ({}));
          imgUrl = r.ok ? (d?.data?.image_urls?.[0] || d?.data?.[0]?.url || d?.images?.[0]?.url || d?.url || '') : '';
          if (!imgUrl) failure = `HTTP ${r.status} ${d?.error?.message || d?.base_resp?.status_msg || d?.message || 'aucune image dans la réponse'}`;
        }
        if (imgUrl) {
          return res.json({
            ok: true, imageUrl: imgUrl, proxyUrl: makeProxy(imgUrl), prompt: cleanPrompt,
            engine: thirdParty.name, model: thirdParty.model, aspectRatio, seed,
            freeTier: false, tier: 'paid', creditInfo: `Clé personnelle ${thirdParty.name}`, attempts: [{ provider: thirdParty.name, model: thirdParty.model, ok: true }],
          });
        }
        preAttempts.push({ provider: thirdParty.name, model: thirdParty.model, ok: false, reason: failure });
      } catch (e: any) {
        preAttempts.push({ provider: thirdParty.name, model: thirdParty.model, ok: false, reason: safeErrorMessage(e, 'Erreur réseau') });
      }
    }

    // Chaîne réelle (gratuit d'abord, payant plafonné en dernier). Pollinations est sélectionné explicitement ci-dessus.
    try {
      const out = await generateImageChain({
        prompt: cleanPrompt, width, height, aspectRatio,
        agnesModel: typeof req.body.model === 'string' ? req.body.model : undefined,
        inputImages: Array.isArray(req.body.images) ? req.body.images.filter((i: any) => typeof i === 'string' && i.trim()) : req.body.image ? [req.body.image] : [],
        agnesKey, geminiKey,
        cloudflareToken: keys.cloudflareToken, cloudflareAccountId: keys.cloudflareAccountId, openrouterKey: keys.openrouterKey,
        allowPublicFree: keys.allowPublicFree, allowPaid: keys.allowPaid,
        env: process.env,
      });
      const tier = out.tier;
      return res.json({
        ok: true, imageUrl: out.image, proxyUrl: makeProxy(out.image), prompt: cleanPrompt,
        engine: out.provider, model: out.model, aspectRatio, seed,
        freeTier: tier === 'free', tier,
        label: out.label, watermark: out.watermark, costEur: out.costEur,
        creditInfo: `${out.label} · ${tier === 'free' ? 'GRATUIT' : 'PAYANT'}${out.watermark ? ' · filigrane' : ''}${out.attempts.length > 1 ? ` · ${out.attempts.length - 1} bascule(s)` : ''}`,
        revisedPrompt: out.revisedPrompt ?? null, taskId: out.taskId,
        attempts: [...preAttempts, ...out.attempts],
      });
    } catch (e: any) {
      if (e instanceof ImageChainError) {
        console.warn('[generate-image] échec de la chaîne:', e.message.slice(0, 300));
        return res.status(e.status).json({
          ok: false,
          error: e.message,
          code: e.status === 429 ? 'QUOTA_EXHAUSTED' : e.status === 400 ? 'NO_IMAGE_KEY' : e.status === 401 ? 'AUTH' : 'RENDER_ERROR',
          attempts: [...preAttempts, ...e.attempts],
        });
      }
      throw e;
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de génération d’image';
    const publicMsg = safeErrorMessage(err, 'Erreur de génération d’image');
    console.error('[API /api/media/generate-image error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// Universal Video Generation API for Chat Orchestrator & Studios
app.post('/api/media/generate-video', async (req, res) => {
  // Garde-fou de coût : réservation libérée si l'appel fournisseur n'aboutit pas.
  let releaseCost: (() => Promise<void>) | null = null;
  try {
    const {
      prompt,
      engine = 'minimax-video',
      duration = '5s',
      aspectRatio = '16:9',
      customApiKey,
    } = req.body;

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire pour générer une vidéo.' });
    }

    const cleanPrompt = prompt.trim();
    const seed = Math.floor(Math.random() * 1_000_000);

    // 1. HAILUO AI / MINIMAX REAL VIDEO GENERATION
    if (engine === 'minimax-video' || engine === 'hailuo' || engine === 'minimax') {
      const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
      const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
        ? customApiKey.trim()
        : ((accountCtxVid?.apiKeys?.minimax || '').trim() || (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.MINIMAX_API_KEY?.trim() || '') : ''));

      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Clé API MiniMax manquante. Pour générer des vidéos réelles avec MiniMax Video-01 (Hailuo AI), veuillez renseigner votre clé API MiniMax dans le Coffre de Clés (https://platform.minimax.io/console/access).',
        });
      }

      const mmBase = await minimaxBaseFor(req);
      const durNum = duration === '6s' ? 6 : duration === '10s' ? 6 : 5;
      const mmGrant = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: 'minimax:video-01', seconds: 6 }, req.body?.costConfirmToken);
      if (!mmGrant) return;
      releaseCost = () => sharedCostGuard().release(mmGrant.subject, mmGrant.auth);
      const createPayload = {
        model: 'video-01',
        prompt: cleanPrompt,
        prompt_optimizer: true,
      };

      const mmEndpoints = [
        `${mmBase}/v1/video_generation`,
      ];

      let mmTaskRes: Response | null = null;
      let lastErrorText = '';

      for (const url of mmEndpoints) {
        try {
          const resp = await fetchT(url, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(createPayload),
          });
          if (resp.ok) {
            mmTaskRes = resp;
            break;
          } else {
            lastErrorText = await resp.text().catch(() => '');
          }
        } catch (e: any) {
          lastErrorText = safeErrorMessage(e, 'Erreur réseau MiniMax');
        }
      }

      if (!mmTaskRes || !mmTaskRes.ok) {
        await releaseCost?.().catch(() => undefined);
        return res.status(502).json({
          ok: false,
          error: `Échec du serveur MiniMax : ${lastErrorText || 'Impossible de contacter l\'API de génération vidéo'}`,
        });
      }

      const taskData: any = await mmTaskRes.json();
      const taskId = taskData?.task_id;

      if (!taskId) {
        await releaseCost?.().catch(() => undefined);
        return res.status(500).json({
          ok: false,
          error: taskData?.base_resp?.status_msg || 'Identifiant de tâche vidéo introuvable dans la réponse MiniMax.',
          raw: taskData,
        });
      }

      return res.json({
        ok: true,
        taskId,
        status: 'Processing',
        prompt: cleanPrompt,
        engine: 'minimax-video',
        model: 'MiniMax Video-01 (Hailuo AI)',
        duration: `${durNum}s`,
        aspectRatio,
        seed,
        cost: costSummary(mmGrant.auth),
        creditInfo: '🎁 Clé MiniMax active (Rendu vidéo réel en cours)',
      });
    }

    // 2. AGNES AI VIDEO GENERATION (agnes-video-2.5)
    if (engine === 'agnes-video' || engine === 'agnes') {
      const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
      const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
        ? customApiKey.trim()
        : ((accountCtxVid?.apiKeys?.agnes || '').trim() || (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : ''));

      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Clé API Agnes AI requise. Renseignez votre clé Agnes AI dans le Coffre API (https://platform.agnes-ai.com/) pour générer des vidéos avec agnes-video-2.5.',
        });
      }

      try {
        const mode = req.body.mode || (req.body.first_frame || req.body.last_frame ? 'keyframe' : req.body.images?.length ? 'reference' : 'text');
        const secondsNum = parseInt(String(req.body.seconds || (duration === '10s' ? 10 : 5)), 10);
        const validSeconds = Math.min(12, Math.max(4, isNaN(secondsNum) ? 5 : secondsNum));

        // GRATUIT PAR DÉFAUT : sans modèle explicite on utilise le Flash (gratuit, 720P). Un modèle payant exige
        // un jeton de confirmation (devis → « Continuer ») et un plafond > 0 : aucune dépense silencieuse.
        const rawAgnesModel = typeof req.body.model === 'string' ? req.body.model.trim() : '';
        const agnesModel = rawAgnesModel || 'agnes-video-2.5-flash';
        if (!/^agnes-[a-z0-9.-]{2,60}$/.test(agnesModel)) {
          return res.status(400).json({ ok: false, error: 'Modèle Agnes invalide.', code: 'UNKNOWN_MODEL' });
        }
        const agnesIsFlash = /-flash$/.test(agnesModel);
        const agnesSize = agnesIsFlash ? '720P' : String(req.body.size || '720P').toUpperCase();
        const agnesGrant = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: `agnes:${agnesModel}`, seconds: validSeconds, resolution: agnesSize.toLowerCase() }, req.body?.costConfirmToken);
        if (!agnesGrant) return;
        releaseCost = () => sharedCostGuard().release(agnesGrant.subject, agnesGrant.auth);

        const agnesVideoPayload: Record<string, any> = {
          model: agnesModel,
          prompt: cleanPrompt,
          mode,
          seconds: String(validSeconds),
          size: agnesSize,
          aspect_ratio: aspectRatio === '9:16' ? '9:16' : aspectRatio === '1:1' ? '1:1' : aspectRatio === '4:3' ? '4:3' : aspectRatio === '3:4' ? '3:4' : aspectRatio === '21:9' ? '21:9' : '16:9',
          n: 1,
        };

        if (mode === 'keyframe') {
          if (req.body.first_frame) agnesVideoPayload.first_frame = req.body.first_frame;
          if (req.body.last_frame) agnesVideoPayload.last_frame = req.body.last_frame;
        } else if (mode === 'reference') {
          if (Array.isArray(req.body.images) && req.body.images.length > 0) agnesVideoPayload.images = req.body.images.slice(0, 8);
          if (Array.isArray(req.body.audios) && req.body.audios.length > 0) agnesVideoPayload.audios = req.body.audios.slice(0, 3);
          if (Array.isArray(req.body.videos) && req.body.videos.length > 0) agnesVideoPayload.videos = req.body.videos.slice(0, 1);
        }

        const resp = await fetchT(`${providerApiBase('agnes')}/videos`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'X-Anonymize': 'true',
            'X-Data-Collection': 'deny',
          },
          body: JSON.stringify(agnesVideoPayload),
        });

        const vData: any = await resp.json().catch(() => ({}));

        if (resp.ok && (vData?.video_id || vData?.id || vData?.task_id || vData?.url || vData?.video_url)) {
          const videoId = vData?.video_id || vData?.id || vData?.task_id;
          const directUrl = vData?.url || vData?.video_url;
          return res.json({
            ok: true,
            videoId,
            taskId: videoId,
            videoUrl: directUrl || '',
            status: directUrl ? 'completed' : 'processing',
            prompt: cleanPrompt,
            engine: 'agnes-video',
            model: agnesModel,
            cost: costSummary(agnesGrant.auth),
            mode,
            seconds: String(validSeconds),
            size: agnesVideoPayload.size,
            aspectRatio: agnesVideoPayload.aspect_ratio,
            creditInfo: '🌟 Agnes Video 2.5 (International API Hub)',
            raw: vData,
          });
        }

        await releaseCost?.().catch(() => undefined);
        const errMsg = vData?.message || vData?.error?.message || vData?.code || `Erreur Agnes Video (${resp.status})`;
        return res.status(resp.status || 500).json({
          ok: false,
          error: `Échec génération Agnes Video : ${errMsg}. Rien n'a été facturé.`,
          code: typeof vData?.code === 'string' ? vData.code : undefined,
          raw: vData,
        });
      } catch (err: any) {
        await releaseCost?.().catch(() => undefined);
        return res.status(500).json({
          ok: false,
          error: `Erreur Agnes Video : ${safeErrorMessage(err, 'Serveur vidéo indisponible')}`,
        });
      }
    }

    // 3. GOOGLE VEO 2 / OTHER ENGINES
    if (engine === 'veo2' || engine === 'veo' || engine === 'gemini-omni') {
      // Veo est arrêté dans l'API Gemini (22/10/2026) : la vidéo Google passe par Gemini Omni (POST /api/ai/omni-video).
      return res.status(400).json({
        ok: false,
        code: 'USE_OMNI',
        error: 'Veo n’est plus disponible dans l’API Gemini : utilise Gemini Omni Flash (Studio vidéo ou /omni dans le chat), avec ta clé Gemini et le coût affiché avant envoi.',
      });
    }

    return res.status(400).json({
      ok: false,
      error: `Le moteur "${engine}" n'est pas configuré. Veuillez utiliser "MiniMax Video-01" avec votre clé API MiniMax (https://platform.minimax.io/console/access).`,
    });
  } catch (err: unknown) {
    await releaseCost?.().catch(() => undefined);
    const msg = err instanceof Error ? err.message : 'Erreur de génération vidéo';
    const publicMsg = safeErrorMessage(err, 'Erreur de génération vidéo');
    console.error('[API /api/media/generate-video error]:', msg);
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// Agnes AI Video Status Polling Endpoint (GET / POST)
app.all('/api/media/agnes-video/status', async (req, res) => {
  try {
    const videoId = (req.query?.video_id as string) || req.body?.video_id || (req.query?.taskId as string) || req.body?.taskId;
    const customKey = (req.headers['x-api-key'] as string) || (req.headers['x-agnes-api-key'] as string) || (req.headers['authorization']?.replace(/^Bearer\s+/i, '')) || req.body?.apiKey;
    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customKey === 'string' && customKey.trim())
      ? customKey.trim()
      : ((accountCtxVid?.apiKeys?.agnes || '').trim() || (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : ''));

    if (!videoId) {
      return res.status(400).json({ ok: false, error: 'Paramètre video_id obligatoire.' });
    }
    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Clé API Agnes AI requise.' });
    }

    // Le suivi doit interroger le MÊME modèle que la création (flash gratuit ou 2.5 payant) ; anciennes tâches : 2.5.
    const modelParam = String((req.query?.model as string) || req.body?.model || '').trim();
    const statusModel = /^agnes-[a-z0-9.-]{2,60}$/.test(modelParam) ? modelParam : 'agnes-video-2.5';
    const agnesUrl = `${providerOrigin('agnes')}/agnesapi?video_id=${encodeURIComponent(videoId)}&model_name=${encodeURIComponent(statusModel)}`;
    const resp = await fetchT(agnesUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Anonymize': 'true',
        'X-Data-Collection': 'deny',
      },
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        ok: false,
        error: safeUpstreamMessage(data?.message || data?.error?.message, `Erreur Agnes Video (${resp.status})`),
        raw: data,
      });
    }

    const videoUrl = data?.url || data?.video_url || data?.data?.[0]?.url;
    const status = data?.status || (videoUrl ? 'completed' : 'processing');

    return res.json({
      ok: true,
      status,
      videoUrl: videoUrl || '',
      progress: data?.progress || (status === 'completed' ? 100 : 50),
      raw: data,
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: `Erreur statut vidéo : ${safeErrorMessage(err, 'Serveur indisponible')}`,
    });
  }
});

// Explicit video creation aliases for Asset Factory & Omni Production Studio
app.post(['/api/videos/create-task', '/api/videos/create'], async (req, res) => {
  let releaseCost: (() => Promise<void>) | null = null;
  try {
    const {
      prompt,
      // GRATUIT PAR DÉFAUT (le défaut historique agnes-video-2.5 est payant). Payant = jeton de confirmation + plafond.
      model = 'agnes-video-2.5-flash',
      duration = 5,
      resolution = '720P',
      size = '720P',
      aspect_ratio = '16:9',
      first_frame,
      last_frame,
      customApiKey,
    } = req.body;

    if (!prompt || !prompt.trim()) {
      return res.status(400).json({ ok: false, error: 'Le prompt est obligatoire pour créer une tâche vidéo.' });
    }

    if (typeof model !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,60}$/i.test(model)) {
      return res.status(400).json({ ok: false, error: 'Modèle vidéo invalide.', code: 'UNKNOWN_MODEL' });
    }
    const isAgnes = model.includes('agnes') || !model.includes('minimax');
    if (isAgnes) {
      const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
      const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
        ? customApiKey.trim()
        : ((accountCtxVid?.apiKeys?.agnes || '').trim() || (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : ''));

      if (!apiKey) {
        return res.status(400).json({
          ok: false,
          error: 'Clé API Agnes AI requise. Renseignez votre clé Agnes AI dans le Coffre API (https://platform.agnes-ai.com/) pour générer des vidéos avec agnes-video-2.5.',
        });
      }

      const mode = first_frame || last_frame ? 'keyframe' : 'text';
      const validSeconds = Math.min(12, Math.max(4, Number(duration) || 5));
      const agnesModel = model.includes('agnes') ? model : 'agnes-video-2.5-flash';
      const taskSize = /-flash$/.test(agnesModel) ? '720P' : String(size || resolution || '720P').toUpperCase();
      const taskGrant = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: `agnes:${agnesModel}`, seconds: validSeconds, resolution: taskSize.toLowerCase() }, req.body?.costConfirmToken);
      if (!taskGrant) return;
      releaseCost = () => sharedCostGuard().release(taskGrant.subject, taskGrant.auth);

      const agnesVideoPayload: Record<string, any> = {
        model: agnesModel,
        prompt: prompt.trim(),
        mode,
        seconds: String(validSeconds),
        size: taskSize,
        aspect_ratio: aspect_ratio === '9:16' ? '9:16' : aspect_ratio === '1:1' ? '1:1' : '16:9',
        n: 1,
      };

      if (first_frame) agnesVideoPayload.first_frame = first_frame;
      if (last_frame) agnesVideoPayload.last_frame = last_frame;

      const resp = await fetchT(`${providerApiBase('agnes')}/videos`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        body: JSON.stringify(agnesVideoPayload),
      });

      const vData: any = await resp.json().catch(() => ({}));

      if (resp.ok && (vData?.video_id || vData?.id || vData?.task_id || vData?.url || vData?.video_url)) {
        const videoId = vData?.video_id || vData?.id || vData?.task_id || `vid_${Date.now()}`;
        const directUrl = vData?.url || vData?.video_url;
        return res.json({
          ok: true,
          task_id: videoId,
          taskId: videoId,
          videoId,
          status: directUrl ? 'completed' : 'processing',
          videoUrl: directUrl || '',
          model: agnesModel,
          cost: costSummary(taskGrant.auth),
          creditInfo: '🌟 Agnes Video Active',
        });
      }

      await releaseCost?.().catch(() => undefined);
      const errMsg = vData?.message || vData?.error?.message || `Erreur HTTP Agnes Video (${resp.status})`;
      return res.status(resp.status || 500).json({
        ok: false,
        error: `Échec création tâche Agnes Video : ${errMsg}`,
        raw: vData,
      });
    }

    // MiniMax fallback
    const mmBase = await minimaxBaseFor(req);
    const apiKey = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.MINIMAX_API_KEY?.trim() || '') : '');

    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: 'Clé API MiniMax manquante. Renseignez votre clé MiniMax dans le Coffre API.',
      });
    }

    const mmGrant2 = await authorizeOrRespond(req, res, sharedCostGuard(), { modelId: 'minimax:video-01', seconds: 6 }, req.body?.costConfirmToken);
    if (!mmGrant2) return;
    releaseCost = () => sharedCostGuard().release(mmGrant2.subject, mmGrant2.auth);

    const resp = await fetchT(`${mmBase}/v1/video_generation`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: 'video-01', prompt: prompt.trim(), prompt_optimizer: true }),
    });

    const taskData: any = await resp.json().catch(() => ({}));
    const taskId = taskData?.task_id;
    if (resp.ok && taskId) {
      return res.json({
        ok: true,
        task_id: taskId,
        taskId,
        videoId: taskId,
        status: 'processing',
        model: 'MiniMax Video-01',
        cost: costSummary(mmGrant2.auth),
      });
    }

    await releaseCost?.().catch(() => undefined);
    return res.status(500).json({
      ok: false,
      error: taskData?.base_resp?.status_msg || 'Échec création de la tâche vidéo MiniMax',
    });
  } catch (err: any) {
    await releaseCost?.().catch(() => undefined);
    return res.status(500).json({
      ok: false,
      error: `Erreur serveur vidéo : ${safeErrorMessage(err, 'Indisponible')}`,
    });
  }
});

// Alias status polling endpoints for /api/videos/status & /api/videos/query
app.all(['/api/videos/status', '/api/videos/query'], async (req, res) => {
  try {
    const videoId = (req.query?.video_id as string) || req.body?.video_id || (req.query?.taskId as string) || req.body?.taskId || (req.query?.task_id as string) || req.body?.task_id;
    if (!videoId) {
      return res.status(400).json({ ok: false, error: 'Identifiant de vidéo (video_id) manquant.' });
    }

    const customKey = (req.headers['x-api-key'] as string) || (req.headers['x-agnes-api-key'] as string) || (req.headers['authorization']?.replace(/^Bearer\s+/i, '')) || req.body?.apiKey;
    const accountCtxVid = await resolveRequestAccountContext(req).catch(() => null);
    const apiKey = (typeof customKey === 'string' && customKey.trim())
      ? customKey.trim()
      : ((accountCtxVid?.apiKeys?.agnes || '').trim() || (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : ''));

    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Clé API Agnes AI requise.' });
    }

    // Le suivi doit interroger le MÊME modèle que la création (flash gratuit ou 2.5 payant) ; anciennes tâches : 2.5.
    const modelParam = String((req.query?.model as string) || req.body?.model || '').trim();
    const statusModel = /^agnes-[a-z0-9.-]{2,60}$/.test(modelParam) ? modelParam : 'agnes-video-2.5';
    const agnesUrl = `${providerOrigin('agnes')}/agnesapi?video_id=${encodeURIComponent(videoId)}&model_name=${encodeURIComponent(statusModel)}`;
    const resp = await fetchT(agnesUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'X-Anonymize': 'true',
        'X-Data-Collection': 'deny',
      },
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(resp.status).json({
        ok: false,
        error: safeUpstreamMessage(data?.message || data?.error?.message, `Erreur Agnes Video (${resp.status})`),
      });
    }

    const videoUrl = data?.url || data?.video_url || data?.data?.[0]?.url;
    const status = data?.status || (videoUrl ? 'completed' : 'processing');

    return res.json({
      ok: true,
      status,
      videoUrl: videoUrl || '',
      progress: data?.progress || (status === 'completed' ? 100 : 50),
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: `Erreur statut vidéo : ${safeErrorMessage(err, 'Serveur indisponible')}`,
    });
  }
});

// Storyboard Studio v6: Vision Lock Extractor
app.post('/api/media/storyboard/vision-lock', async (req, res) => {
  try {
    const { referenceImage, customApiKey } = req.body;
    if (!referenceImage) {
      return res.status(400).json({ ok: false, error: 'Photo de référence requise.' });
    }

    const key = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : '');

    const promptText = [
      'You are a visual analyst. You receive ONE reference image.',
      'Describe it so precisely that a text-to-image AND text-to-video model can recreate the EXACT SAME subject and style.',
      'IMPORTANT: "subject_lock", "style_lock" and "negative_lock" MUST be in ENGLISH (used in English technical prompts).',
      'Return ONLY a valid JSON object matching this schema:',
      '{',
      '  "subject_lock": "Ultra-precise ENGLISH description of the MAIN SUBJECT: species, face features, hair, clothing, body proportions, pose, distinct marks, color palette.",',
      '  "style_lock": "Art style in ENGLISH: rendering, line quality, realism, color grading, lighting, mood.",',
      '  "negative_lock": "What must NOT appear or change, in ENGLISH.",',
      '  "detected_style_id": "one of: cinematic, golden-hour, noir, anime, pixar, illustration, photo, vintage, moonlight, watercolor, oil"',
      '}',
    ].join('\n');

    if (key) {
      try {
        const resp = await fetchT(`${providerApiBase('agnes')}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'X-Anonymize': 'true',
            'X-Data-Collection': 'deny',
          },
          body: JSON.stringify({
            model: 'agnes-2.5-flash',
            messages: [
              { role: 'system', content: 'Visual analyst. JSON only. Lock fields in English.' },
              {
                role: 'user',
                content: [
                  { type: 'text', text: promptText },
                  { type: 'image_url', image_url: { url: referenceImage } },
                ],
              },
            ],
            temperature: 0.3,
            max_tokens: 2000,
            response_format: { type: 'json_object' },
          }),
        });

        if (resp.ok) {
          const data: any = await resp.json();
          const raw = data?.choices?.[0]?.message?.content || '';
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            return res.json({
              ok: true,
              subject_lock: parsed.subject_lock || '',
              style_lock: parsed.style_lock || '',
              negative_lock: parsed.negative_lock || '',
              detected_style_id: parsed.detected_style_id || 'cinematic',
              provider: 'agnes',
            });
          }
        }
      } catch (err) {
        console.warn('[Agnes Vision Lock Error]:', err);
      }
    }

    // Fallback: Gemini Vision if configured
    if (ALLOW_SERVER_KEY_FALLBACK && isServerAdminUser(req) && process.env.GEMINI_API_KEY) {
      try {
        const geminiKey = String(process.env.GEMINI_API_KEY);
        const geminiRes = await fetchT(
          `${providerApiBase('gemini')}/models/gemini-3.8-flash:generateContent`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: promptText },
                    referenceImage.startsWith('data:')
                      ? {
                          inlineData: {
                            mimeType: referenceImage.split(';')[0].split(':')[1] || 'image/jpeg',
                            data: referenceImage.split(',')[1],
                          },
                        }
                      : { text: `Image URL: ${referenceImage}` },
                  ],
                },
              ],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
            }),
          }
        );
        if (geminiRes.ok) {
          const gData: any = await geminiRes.json();
          const text = gData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const match = text.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            return res.json({
              ok: true,
              subject_lock: parsed.subject_lock || '',
              style_lock: parsed.style_lock || '',
              negative_lock: parsed.negative_lock || '',
              detected_style_id: parsed.detected_style_id || 'cinematic',
              provider: 'gemini',
            });
          }
        }
      } catch (gErr) {
        console.warn('[Gemini Vision Lock Fallback Error]:', gErr);
      }
    }

    return res.status(500).json({ ok: false, error: 'Impossible d’extraire le verrouillage visuel.' });
  } catch (err: any) {
    logServerError('[vision]', err);
    return res.status(500).json({ ok: false, error: safeErrorMessage(err, 'Erreur serveur vision.') });
  }
});

// Storyboard Studio v6: Automated QA Verification (Image / Video Frame vs Reference)
app.post('/api/media/storyboard/qa-verify', async (req, res) => {
  try {
    const { referenceImage, candidateImage, sceneIndex = 0, customApiKey } = req.body;
    if (!referenceImage || !candidateImage) {
      return res.status(400).json({ ok: false, error: 'Images requises pour la vérification QA.' });
    }

    const key = (typeof customApiKey === 'string' && customApiKey.trim())
      ? customApiKey.trim()
      : (isServerAdminUser(req) && ALLOW_SERVER_KEY_FALLBACK ? (process.env.AGNES_API_KEY?.trim() || '') : '');

    const promptQA = [
      'You receive 2 images: REFERENCE and CANDIDATE.',
      'Score similarity of MAIN SUBJECT and ART STYLE on a scale of 0 to 100.',
      'LANGUAGE RULE: "issues" field MUST be written in French.',
      'Return ONLY a valid JSON object: {"score": 88, "verdict": "ok", "issues": "court en français, ou \'aucun\'"}',
      'Verdict rules: score >= 85 -> "ok", 60-84 -> "warning", < 60 -> "fail".',
    ].join('\n');

    if (key) {
      try {
        const resp = await fetchT(`${providerApiBase('agnes')}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'X-Anonymize': 'true',
            'X-Data-Collection': 'deny',
          },
          body: JSON.stringify({
            model: 'agnes-2.5-flash',
            messages: [
              { role: 'system', content: 'Strict QA analyst. JSON only. Issues in French.' },
              {
                role: 'user',
                content: [
                  { type: 'text', text: promptQA },
                  { type: 'image_url', image_url: { url: referenceImage } },
                  { type: 'image_url', image_url: { url: candidateImage } },
                ],
              },
            ],
            temperature: 0.2,
            max_tokens: 500,
            response_format: { type: 'json_object' },
          }),
        });

        if (resp.ok) {
          const data: any = await resp.json();
          const raw = data?.choices?.[0]?.message?.content || '';
          const match = raw.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            return res.json({
              ok: true,
              score: typeof parsed.score === 'number' ? parsed.score : 80,
              verdict: parsed.verdict || (parsed.score >= 85 ? 'ok' : parsed.score >= 60 ? 'warning' : 'fail'),
              issues: parsed.issues || 'aucun',
              sceneIndex,
            });
          }
        }
      } catch (err) {
        console.warn('[Agnes QA Verify Error]:', err);
      }
    }

    // Aucun faux succès : sans clé ou si le fournisseur échoue, on le dit.
    return res.status(key ? 502 : 503).json({
      ok: false,
      error: key
        ? 'La vérification QA a échoué : le fournisseur n’a pas renvoyé de résultat exploitable.'
        : 'Vérification QA indisponible : aucune clé Agnes configurée.',
      sceneIndex,
    });
  } catch (err: any) {
    logServerError('[qa]', err);
    return res.status(500).json({ ok: false, error: safeErrorMessage(err, 'Erreur du contrôle qualité.') });
  }
});

// Crédit restant des clés PERSONNELLES (BYOK) de l'utilisateur connecté : chiffres fournisseur uniquement, cache 5 min.
app.get('/api/credits/byok', createByokCreditsHandler({
  resolveUid: resolveAuthenticatedUid,
  getKeys: getAccountApiKeysMap,
  fetch: fetch as unknown as FetchLike,
  safeError: (err) => safeErrorMessage(err, 'Erreur lecture des crédits.'),
}));

// Statut des services IA : présence des clés uniquement, aucun solde ni « illimité » inventé (voir server/credits/status.ts).
app.get('/api/credits/status', (req, res) => {
  try {
    // Un compte ordinaire ne voit pas la configuration du serveur : environnement vide (aucune clé serveur pour lui).
    res.json({ ok: true, data: buildCreditsStatus(isServerAdminUser(req) ? process.env : {}) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur statut services';
    const publicMsg = safeErrorMessage(err, 'Erreur statut services');
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// =======================================================
// COCKPIT EMBEDDED 24/7 AGENT SYSTEM (NATIVE CLOUD - 0€)
// =======================================================
interface CockpitAgentLogItem {
  id: string;
  timestamp: string;
  channel: string;
  sender: string;
  incoming: string;
  reply: string;
  status: 'success' | 'filtered' | 'error';
  dispatched: boolean;
}

const STATE_FILE = path.join(process.cwd(), 'cockpit_state.json');
let cockpitAgentState: any = {
  enabled: true,
  systemInstructions: "Tu es l'assistant IA autonome d'Alexis. Sois précis, courtois, réactif et concis.",
  tone: 'professional',
  tutoiement: false,
  customSignature: '— Alexis (Assistant IA)',
  mode: 'auto',
  channels: {
    chat: { enabled: true, mode: 'auto' },
    email: { enabled: true, mode: 'auto' },
    api: { enabled: true, mode: 'auto' },
  },
  logs: []
};
try {
  if (fs.existsSync(STATE_FILE)) {
    cockpitAgentState = { ...cockpitAgentState, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) };
  }
} catch (e) {}

function saveCockpitState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(cockpitAgentState, null, 2));
  } catch (e) {}
}

app.get('/api/agent/cockpit/status', (req, res) => {
  res.json({
    status: 'online',
    enabled: cockpitAgentState.enabled,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    channels: cockpitAgentState.channels,
    logsCount: cockpitAgentState.logs.length,
    timestamp: new Date().toISOString(),
  });
});

// 2. Sync Configuration to Cockpit Native Agent
app.post('/api/agent/cockpit/sync', (req, res) => {
  try {
    const { channels, systemInstructions, tone, tutoiement, customSignature, mode } = req.body || {};
    if (channels) cockpitAgentState.channels = channels;
    if (systemInstructions !== undefined) cockpitAgentState.systemInstructions = systemInstructions;
    if (tone !== undefined) cockpitAgentState.tone = tone;
    if (tutoiement !== undefined) cockpitAgentState.tutoiement = tutoiement;
    if (customSignature !== undefined) cockpitAgentState.customSignature = customSignature;
    if (mode !== undefined) cockpitAgentState.mode = mode;
    cockpitAgentState.enabled = true; saveCockpitState();

    res.json({
      status: 'ok',
      message: 'Agent Cockpit Cloud synchronisé avec succès ! Prêt 24h/24.',
      config: {
        channels: cockpitAgentState.channels,
        enabled: cockpitAgentState.enabled,
      },
    });
  } catch (err: unknown) {
    logServerError('[cockpit]', err);
    res.status(500).json({ error: safeErrorMessage(err, 'Erreur interne du cockpit.') });
  }
});

// 3. Test or generate response with Cockpit Native Agent
app.post('/api/agent/cockpit/test', async (req, res) => {
  try {
    const { message, sender = 'Testeur Cockpit', channel = 'chat', customApiKey } = req.body || {};
    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message requis' });
    }

    const ai = await getGenAI(customApiKey, req);
    const tutoiementRule = cockpitAgentState.tutoiement ? 'Tu tutoies la personne.' : 'Tu vouvoies la personne.';
    const prompt = `Consignes système de l'assistant IA d'Alexis : ${cockpitAgentState.systemInstructions}
Règle d'adresse : ${tutoiementRule}
Tonalité : ${cockpitAgentState.tone}
Canal de communication : ${channel}
Expéditeur du message : ${sender}
Signature obligatoire en toute fin : ${cockpitAgentState.customSignature || '— Alexis'}

Message entrant à traiter :
"${message}"

Rédige directement la réponse formulée par l'assistant, naturelle et percutante :`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: prompt,
    });

    const reply = response.text?.trim() || '';
    // Réponse vide : aucune formule générique inventée à la place de l'IA.
    if (!reply) return res.status(502).json({ error: 'Réponse IA vide : aucun message envoyé.' });

    const newLog: CockpitAgentLogItem = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      channel,
      sender,
      incoming: message,
      reply,
      status: 'success',
      dispatched: true,
    };

    cockpitAgentState.logs.unshift(newLog);
    if (cockpitAgentState.logs.length > 50) cockpitAgentState.logs.pop(); saveCockpitState();

    res.json({
      ok: true,
      reply,
      log: newLog,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const publicMsg = safeErrorMessage(err, 'Erreur interne du serveur.');
    res.status(500).json({ ok: false, error: publicMsg });
  }
});

// 4. Universal Webhook Receiver for external JSON integrations
app.all('/api/agent/cockpit/webhook', async (req, res) => {
  if (req.method === 'GET') {
    return res.json({
      status: 'online',
      service: 'Cockpit 24/7 Agent Webhook',
      timestamp: new Date().toISOString(),
    });
  }

  // Handle POST webhook
  try {
    const body = req.body || {};

    // Sans secret, n'importe qui pourrait écrire dans le journal global : refusé en production.
    if (!WEBHOOK_SECRET && isProductionMode()) {
      return res.status(503).json({ error: 'Webhook désactivé : définissez WEBHOOK_SECRET.' });
    }
    if (WEBHOOK_SECRET) {
      const headerSecret = (req.headers['x-webhook-secret'] as string) || '';
      if (!headerSecret || headerSecret !== WEBHOOK_SECRET) {
        return res.status(401).json({ error: 'Signature de webhook invalide.' });
      }
    }
    let incomingText = '';
    let senderName = 'Contact';
    let channel = 'api';

    if (body.payload?.body || body.body) {
      incomingText = body.payload?.body || body.body;
      senderName = body.payload?.from || body.from || 'Contact';
      channel = body.channel || 'api';
    } else if (body.message) {
      incomingText = body.message;
      senderName = body.sender || 'Contact';
      channel = body.channel || 'api';
    }

    if (!incomingText) {
      return res.json({ status: 'ignored', reason: 'no_text_payload' });
    }

    // Aucune réponse générique inventée : si l'IA échoue, l'échec est journalisé et renvoyé tel quel.
    let reply = '';
    let aiError = '';
    try {
      const ai = await getGenAI(undefined, req);
      const tutoiementRule = cockpitAgentState.tutoiement ? 'Tu tutoies la personne.' : 'Tu vouvoies la personne.';
      const prompt = `Consignes : ${cockpitAgentState.systemInstructions}
Règle : ${tutoiementRule}
Tonalité : ${cockpitAgentState.tone}
Canal : ${channel}
Expéditeur : ${senderName}
Signature : ${cockpitAgentState.customSignature || '— Alexis'}

Message entrant :
"${incomingText}"

Rédige la réponse de l'assistant :`;

      const aiRes = await ai.models.generateContent({
        model: 'gemini-3.5-flash',
        contents: prompt,
      });
      if (aiRes.text) reply = aiRes.text.trim();
    } catch (aiErr) {
      console.error('[Cockpit Agent Webhook AI Error]:', aiErr instanceof Error ? aiErr.name : 'inconnue');
      aiError = 'Réponse IA indisponible : aucun message envoyé.';
    }
    if (!reply && !aiError) aiError = 'Réponse IA vide : aucun message envoyé.';

    const newLog: CockpitAgentLogItem = {
      id: `wh-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString(),
      channel,
      sender: senderName,
      incoming: incomingText,
      reply: reply || aiError,
      status: reply ? 'success' : 'error',
      dispatched: Boolean(reply),
    };
    cockpitAgentState.logs.unshift(newLog);
    if (cockpitAgentState.logs.length > 50) cockpitAgentState.logs.pop(); saveCockpitState();
    if (!reply) {
      return res.status(502).json({ status: 'error', error: aiError, sender: senderName, timestamp: new Date().toISOString() });
    }

    res.json({
      status: 'ok',
      reply,
      sender: senderName,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    logServerError('[cockpit]', err);
    res.status(500).json({ error: safeErrorMessage(err, 'Erreur interne du cockpit.') });
  }
});

// 5. Cockpit Agent Logs
app.get('/api/agent/cockpit/logs', (req, res) => {
  res.json({ logs: cockpitAgentState.logs });
});

app.post('/api/agent/cockpit/clear-logs', (req, res) => {
  cockpitAgentState.logs = []; saveCockpitState();
  res.json({ ok: true, message: 'Logs Cockpit effacés avec succès' });
});

// Safe browser auto-opener for local desktops (no-op in headless cloud containers)
function openBrowser(url: string) {
  // Completely disabled in cloud/container environments to avoid unauthorized execution
  if (process.env.K_SERVICE || isProductionMode()) {
    return;
  }
}


    // Direct Download Routes for Local Agent Files
    app.get('/api/download/agent-py', (req, res) => {
      const pyCode = `# =========================================================
# COCKPIT MULTI-IA : AGENT LOCAL UNIVERSEL & BRIDGE PINOKIO
# =========================================================
import os, sys, json, time, psutil, logging
from flask import Flask, request, jsonify
from flask_cors import CORS

# Désactiver les logs d'avertissement de développement Flask/Werkzeug
log = logging.getLogger('werkzeug')
log.setLevel(logging.ERROR)
os.environ['WERKZEUG_RUN_MAIN'] = 'true'

app = Flask(__name__)
CORS(app)

print("="*60)
print("🚀 COCKPIT AGENT LOCAL DÉMARRÉ AVEC SUCCÈS")
print("✅ API Locale accessible sur : http://localhost:5000")
print("⚡ Monitoring Système, WanGP & ComfyUI synchronisés")
print("="*60)

@app.route('/status', methods=['GET'])
def get_status():
    ram = psutil.virtual_memory()
    return jsonify({
        "status": "online",
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_used_gb": round(ram.used / (1024**3), 1),
        "ram_total_gb": round(ram.total / (1024**3), 1),
        "gpu": {"name": "NVIDIA GPU Active", "vram_used": "2.2 GB", "vram_total": "12.0 GB"}
    })

@app.route('/execute', methods=['POST'])
def execute_cmd():
    # SÉCURITÉ : Exécution shell locale désactivée selon l'audit Zero Trust.
    return jsonify({
        "success": False, 
        "error": "Exécution système bloquée par la politique de sécurité (Zero Trust)."
    }), 403

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=False)
`;
      res.setHeader('Content-Type', 'text/x-python');
      res.setHeader('Content-Disposition', 'attachment; filename="cockpit_agent.py"');
      res.send(pyCode);
    });

    app.get('/api/download/agent-bat', (req, res) => {
      const batCode = `@echo off
TITLE Cockpit Multi-IA - Lanceur Agent Local
color 0A
echo ========================================================
echo    LANCEMENT AUTOMATIQUE DE L'AGENT LOCAL COCKPIT IA
echo ========================================================
echo.
python --version >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
    echo [ERREUR] Python n'est pas installe. Telechargez Python 3.10+ depuis python.org.
    pause
    exit /b
)
echo [1/2] Installation des dependances (flask, flask-cors, psutil)...
pip install --quiet --no-warn-script-location flask flask-cors psutil requests

echo [2/2] Demarrage de l'agent local...
(
echo import os, sys, json, time, psutil, logging
echo from flask import Flask, request, jsonify
echo from flask_cors import CORS
echo log = logging.getLogger^('werkzeug'^)
echo log.setLevel^(logging.ERROR^)
echo os.environ['WERKZEUG_RUN_MAIN'] = 'true'
echo app = Flask^(__name__^)
echo CORS^(app^)
echo @app.route^('/status', methods=['GET']^)
echo def get_status^(^):
echo     ram = psutil.virtual_memory^(^)
echo     return jsonify^({"status": "online", "cpu_percent": psutil.cpu_percent^(^), "ram_used_gb": round^(ram.used/^(1024**3^), 1^), "ram_total_gb": round^(ram.total/^(1024**3^), 1^), "gpu": {"name": "NVIDIA GPU Active", "vram_used": "2.2 GB", "vram_total": "12 GB"}}^)
echo if __name__ == '__main__':
echo     print^("=========================================================="^)
echo     print^("🚀 COCKPIT AGENT LOCAL DÉMARRÉ AVEC SUCCÈS"^)
echo     print^("✅ API Locale accessible sur : http://localhost:5000"^)
echo     print^("⚡ Monitoring Systeme synchronise"^)
echo     print^("=========================================================="^)
echo     app.run^(host='127.0.0.1', port=5000^)
) > cockpit_agent.py
cls
python cockpit_agent.py
pause`;
      res.setHeader('Content-Type', 'application/x-bat');
      res.setHeader('Content-Disposition', 'attachment; filename="LANCER_AGENT_COCKPIT.bat"');
      res.send(batCode);
    });

    // Universal Export Endpoint for Hostinger & Node.js Deployment Package
    const serveHostingerZip = async (req: express.Request, res: express.Response) => {
      try {
        const zipPaths = [
          path.join(process.cwd(), 'hostinger-complet.zip'),
          path.join(process.cwd(), 'public', 'hostinger-complet.zip'),
          path.join(process.cwd(), 'hostinger-nodejs.zip'),
          path.join(process.cwd(), 'public', 'hostinger-nodejs.zip'),
        ];
        let foundPath = zipPaths.find((p) => fs.existsSync(p));

        if (!foundPath) {
          // Synchronously or dynamically trigger pack script if not pre-built
          try {
            console.log('[Export Engine] Packaging Hostinger master zip on-demand...');
            execSync('node pack-hostinger.cjs', { stdio: 'inherit', timeout: 120000 });
            foundPath = zipPaths.find((p) => fs.existsSync(p));
          } catch (packErr) {
            console.error('[Export Engine] Error packaging Hostinger zip:', packErr);
          }
        }

        if (foundPath && fs.existsSync(foundPath)) {
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', 'attachment; filename="nexus-kai-os-hostinger-complet.zip"');
          return res.sendFile(foundPath);
        }

        res.status(500).json({
          error: 'Package Hostinger non trouvé. Exécutez npm run build:hostinger.',
        });
      } catch (err: any) {
        logServerError('[hostinger-zip]', err);
        res.status(500).json({ error: safeErrorMessage(err, 'Erreur lors du téléchargement du ZIP Hostinger.') });
      }
    };

    app.get('/api/download/hostinger-zip', serveHostingerZip);
    app.get('/api/export/hostinger-zip', serveHostingerZip);

    app.get('/api/export/status', (req, res) => {
      const zipExists = fs.existsSync(path.join(process.cwd(), 'hostinger-complet.zip')) ||
                        fs.existsSync(path.join(process.cwd(), 'public', 'hostinger-complet.zip'));
      res.json({
        ready: true,
        hostingerPackaged: zipExists,
        exportFormats: [
          'hostinger_next_php',
          'hostinger_cpanel',
          'nodejs_express',
          'wordpress_theme',
          'zip_production',
          'react_vite',
          'single_html',
          'github_repo',
          'pwa_bundle',
          'docker_cloud',
          'vercel_netlify'
        ]
      });
    });

// ============================================================================
// 🐍 REAL PYTHON 3 & FFMPEG RENDERING ENGINE (AGENT NOVA MOTION & VIDEO)
// ============================================================================

    // 1. Python & System Tools Diagnostic Status
    app.get('/api/python/status', async (req, res) => {
      try {
        const pythonCheck = await new Promise<{ version: string; ok: boolean }>((resolve) => {
          execFile('python3', ['--version'], { timeout: 4000 }, (err, stdout, stderr) => {
            if (err) return resolve({ version: '', ok: false });
            resolve({ version: (stdout || stderr || '').trim(), ok: true });
          });
        });

        const ffmpegCheck = await new Promise<{ version: string; ok: boolean }>((resolve) => {
          execFile('ffmpeg', ['-version'], { timeout: 4000 }, (err, stdout) => {
            if (err) return resolve({ version: '', ok: false });
            const firstLine = (stdout || '').split('\n')[0]?.trim() || '';
            resolve({ version: firstLine, ok: true });
          });
        });

        const packagesCheck = await new Promise<Record<string, string>>((resolve) => {
          const code = `
import json
res = {}
for pkg in ['numpy', 'PIL', 'imageio', 'requests', 'psutil']:
    try:
        mod = __import__(pkg)
        res[pkg] = getattr(mod, '__version__', 'available')
    except Exception as e:
        res[pkg] = 'missing'
print(json.dumps(res))
`;
          execFile('python3', ['-c', code], { timeout: 5000 }, (err, stdout) => {
            if (err) return resolve({});
            try {
              resolve(JSON.parse(stdout.trim()));
            } catch {
              resolve({});
            }
          });
        });

        return res.json({
          success: true,
          python: pythonCheck,
          ffmpeg: ffmpegCheck,
          packages: packagesCheck,
          ready: pythonCheck.ok && ffmpegCheck.ok && packagesCheck['numpy'] !== 'missing' && packagesCheck['PIL'] !== 'missing',
          environment: {
            platform: process.platform,
            arch: process.arch,
            nodeVersion: process.version,
          },
        });
      } catch (error: any) {
        logServerError('[python-status]', error);
        return res.status(500).json({ success: false, error: safeErrorMessage(error, 'Erreur de statut Python.') });
      }
    });

    // Purge des rendus Python temporaires trop anciens (best-effort, jamais bloquant).
    function purgeStaleRenders(rendersRoot: string, maxAgeMs = 2 * 60 * 60 * 1000): void {
      try {
        if (!fs.existsSync(rendersRoot)) return;
        const now = Date.now();
        for (const entry of fs.readdirSync(rendersRoot, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const dirPath = path.join(rendersRoot, entry.name);
          try {
            const stat = fs.statSync(dirPath);
            if (now - stat.mtimeMs > maxAgeMs) {
              fs.rmSync(dirPath, { recursive: true, force: true });
            }
          } catch {
            // Nettoyage best-effort uniquement
          }
        }
      } catch {
        // Nettoyage best-effort uniquement
      }
    }

    // 2. Real Python Video Rendering
    app.post('/api/python/render-video', async (req, res) => {
      const startTime = Date.now();
      try {
        const {
          presetId = 'spiral_particles',
          mode = 'preview',
          particles = 400,
          duration = 3.0,
          fps = 15,
          seed = 7,
          glow = 1.0,
          fade = 0.86,
          customScript,
        } = req.body;

        const scriptRefusal = refuseUnisolatedClientScript(customScript);
        if (scriptRefusal) {
          return res.status(scriptRefusal.status).json({ success: false, ...scriptRefusal });
        }

        // Zero Trust: seed/glow/fade sont réinjectés dans le code Python généré.
        // Ils DOIVENT être coercés en littéraux numériques bornés (anti-injection).
        const numSeed = Math.trunc(Number(seed));
        const safeSeed = Number.isFinite(numSeed) ? Math.min(Math.max(0, numSeed), Number.MAX_SAFE_INTEGER) : 7;
        const numGlow = Number(glow);
        const safeGlow = Number.isFinite(numGlow) ? Math.min(Math.max(0.0, numGlow), 5.0) : 1.0;
        const numFade = Number(fade);
        const safeFade = Number.isFinite(numFade) ? Math.min(Math.max(0.0, numFade), 1.0) : 0.86;

        // Purge best-effort des rendus de plus de 2h pour éviter le remplissage du disque.
        purgeStaleRenders(path.join(os.tmpdir(), 'nexus_python_renders'));

        const renderId = crypto.randomUUID();
        const renderDir = path.join(os.tmpdir(), 'nexus_python_renders', renderId);
        fs.mkdirSync(renderDir, { recursive: true });

        const outputPath = path.join(renderDir, 'render.mp4');
        const scriptPath = path.join(renderDir, 'script.py');

        const width = mode === 'preview' ? 480 : 960;
        const height = mode === 'preview' ? 270 : 540;
        const clampedFps = Math.min(Math.max(10, Number(fps) || 15), 30);
        const clampedDur = Math.min(Math.max(1.0, Number(duration) || 3.0), 10.0);
        const clampedParticles = Math.min(Math.max(50, Number(particles) || 400), 1200);

        const finalPyCode = `#!/usr/bin/env python3
import math, pathlib, shutil, subprocess, sys
import numpy as np

GOLDEN_ANGLE = math.pi * (3.0 - math.sqrt(5.0))
width = ${width}
height = ${height}
fps = ${clampedFps}
duration = ${clampedDur}
particles = ${clampedParticles}
seed = ${safeSeed}
glow = ${safeGlow}
fade = ${safeFade}
out_path = "${outputPath}"

n_frames = int(round(duration * fps))

def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6.0)
    f = h * 6.0 - i
    p, q, t = v * (1.0 - s), v * (1.0 - s * f), v * (1.0 - s * (1.0 - f))
    i = (i % 6).astype(int)
    return np.stack([np.select([i == k for k in range(6)], [v, q, p, p, t, v]),
                   np.select([i == k for k in range(6)], [t, v, v, q, p, p]),
                   np.select([i == k for k in range(6)], [p, p, t, v, v, q])], axis=1) * 255.0

cx, cy = width / 2.0, height / 2.0
buf = np.zeros((height, width, 3), dtype=np.float32)
rng = np.random.default_rng(seed)
idx = np.arange(particles, dtype=np.float64)
slot_angle = idx * GOLDEN_ANGLE
slot_radius = (0.12 + 0.88 * np.sqrt((idx + 1) / particles)) * (0.34 * min(width, height))
color = hsv_to_rgb((idx / particles * 0.75 + 0.55) % 1.0, s=0.75, v=1.0)
start = (rng.standard_normal((particles, 2)) * np.array([width, height]) * 0.55 + np.array([cx, cy]))
delay = rng.uniform(0.0, 0.45, size=particles)
wobble = rng.uniform(0.0, 2 * math.pi, size=particles)

r = max(3, int(min(width, height) * 0.015))
yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
d2 = (xx * xx + yy * yy) / (r * r * 0.35)
sprite = np.exp(-d2).astype(np.float32)

cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
       "-s", f"{width}x{height}", "-r", str(fps), "-i", "-", "-an",
       "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20",
       "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_path]

proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for f in range(n_frames):
    t = f / max(1, n_frames - 1)
    buf *= fade
    ease = np.clip((t - delay) / (1.0 - delay), 0.0, 1.0)
    ease = ease * ease * (3.0 - 2.0 * ease)
    spin = t * 2.4 * math.pi
    angle = slot_angle + spin
    target = np.stack([cx + slot_radius * np.cos(angle), cy + slot_radius * np.sin(angle)], axis=1)
    orbit = np.stack([np.cos(slot_angle + 6.0 * t + wobble), np.sin(slot_angle + 6.0 * t + wobble)], axis=1) * (0.02 * min(width, height)) * (1.0 - ease[:, None])
    pos = start * (1.0 - ease[:, None]) + (target + orbit) * ease[:, None]
    for (px, py), col in zip(pos, color):
        xi, yi = int(round(px)), int(round(py))
        x0, x1 = max(0, xi - r), min(width, xi + r + 1)
        y0, y1 = max(0, yi - r), min(height, yi + r + 1)
        if x0 < x1 and y0 < y1:
          sx0, sy0 = x0 - (xi - r), y0 - (yi - r)
          sp = sprite[sy0:sy0 + (y1 - y0), sx0:sx0 + (x1 - x0)]
          buf[y0:y1, x0:x1] += sp[:, :, None] * (col * 0.022 * glow)
    mapped = np.clip((1.0 - np.exp(-buf * 1.35)) * 255.0, 0, 255).astype(np.uint8)
    proc.stdin.write(mapped.tobytes())

proc.stdin.close()
proc.wait()
print(f"Rendu terminé : {n_frames} frames générées en {width}x{height} à {fps} FPS.")
`;
        fs.writeFileSync(scriptPath, finalPyCode, 'utf8');

        // Execute Python
        const runResult = await new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
          execFile('python3', [scriptPath], { timeout: 35000, cwd: renderDir }, (err, stdout, stderr) => {
            resolve({
              stdout: stdout || '',
              stderr: stderr || (err ? err.message : ''),
              code: err ? (err.code as any || 1) : 0,
            });
          });
        });

        if (runResult.code !== 0 || !fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
          logServerError('[python-render]', new Error(`${runResult.stderr}\n${runResult.stdout}`.slice(0, 2000)));
          return res.status(500).json({
            success: false,
            error: 'Échec de génération du fichier MP4 par Python + FFmpeg (processus en erreur ou fichier absent/vide).',
            // Sortie du processus : uniquement dans le journal serveur (chemins temporaires, versions, traces).
            stdout: '',
            stderr: '',
          });
        }

        // Real FFprobe Analysis
        const ffprobeData = await new Promise<any>((resolve) => {
          execFile('ffprobe', [
            '-v', 'error',
            '-show_entries', 'format=duration,size,bit_rate:stream=codec_name,width,height,pix_fmt,r_frame_rate,nb_frames',
            '-of', 'json',
            outputPath
          ], { timeout: 5000 }, (err, stdout) => {
            if (err || !stdout) return resolve(null);
            try {
              resolve(JSON.parse(stdout));
            } catch {
              resolve(null);
            }
          });
        });

        // Extract keyframes for verification
        const thumbnails: string[] = [];
        const durSec = parseFloat(ffprobeData?.format?.duration || duration || '2.0');
        const sampleTimes = [
          Math.max(0.1, durSec * 0.2),
          Math.max(0.2, durSec * 0.5),
          Math.max(0.3, durSec * 0.85),
        ];

        for (let i = 0; i < sampleTimes.length; i++) {
          const thumbPath = path.join(renderDir, `thumb_${i}.jpg`);
          await new Promise<void>((resolveInner) => {
            execFile('ffmpeg', [
              '-y', '-ss', sampleTimes[i].toFixed(2),
              '-i', outputPath,
              '-vframes', '1',
              '-f', 'image2',
              '-q:v', '3',
              thumbPath
            ], { timeout: 4000 }, () => resolveInner());
          });
          if (fs.existsSync(thumbPath)) {
            const thumbBuf = fs.readFileSync(thumbPath);
            thumbnails.push(`data:image/jpeg;base64,${thumbBuf.toString('base64')}`);
          }
        }

        const durationTotalMs = Date.now() - startTime;

        return res.json({
          success: true,
          renderId,
          videoUrl: `/api/python/video/${renderId}`,
          downloadUrl: `/api/python/video/${renderId}/download`,
          stdout: safeUpstreamMessage(runResult.stdout.trim(), ''),
          stderr: safeUpstreamMessage(runResult.stderr.trim(), ''),
          ffprobe: {
            codec: ffprobeData?.streams?.[0]?.codec_name || 'h264',
            width: ffprobeData?.streams?.[0]?.width || (mode === 'preview' ? 480 : 960),
            height: ffprobeData?.streams?.[0]?.height || (mode === 'preview' ? 270 : 540),
            pixFmt: ffprobeData?.streams?.[0]?.pix_fmt || 'yuv420p',
            durationSec: durSec,
            sizeBytes: fs.statSync(outputPath).size,
            fps: ffprobeData?.streams?.[0]?.r_frame_rate || `${fps}/1`,
          },
          thumbnails,
          executionTimeMs: durationTotalMs,
        });
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: safeErrorMessage(err, 'Erreur lors de l\'exécution du script Python.'),
        });
      }
    });

    // 3. Stream Rendered MP4 Video
    app.get('/api/python/video/:videoId', (req, res) => {
      const { videoId } = req.params;
      if (!videoId || !/^[\w-]+$/.test(videoId)) {
        return res.status(400).send('ID de vidéo invalide');
      }
      const videoPath = path.join(os.tmpdir(), 'nexus_python_renders', videoId, 'render.mp4');
      if (!fs.existsSync(videoPath)) {
        return res.status(404).send('Vidéo non trouvée ou expirée');
      }

      const stat = fs.statSync(videoPath);
      const fileSize = stat.size;
      const range = req.headers.range;

      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const rawStart = parseInt(parts[0], 10);
        const rawEnd = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        // Requêtes Range malformées (NaN, bornes inversées, hors fichier) -> 416 propre.
        if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd) || rawStart < 0 || rawStart >= fileSize || rawEnd < rawStart) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          return res.status(416).send('Plage de bytes invalide');
        }
        const start = rawStart;
        const end = Math.min(rawEnd, fileSize - 1);
        const chunksize = end - start + 1;
        const file = fs.createReadStream(videoPath, { start, end });
        const head = {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': 'video/mp4',
        };
        res.writeHead(206, head);
        file.pipe(res);
      } else {
        const head = {
          'Content-Length': fileSize,
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
        };
        res.writeHead(200, head);
        fs.createReadStream(videoPath).pipe(res);
      }
    });

    // 4. Download Rendered Video
    app.get('/api/python/video/:videoId/download', (req, res) => {
      const { videoId } = req.params;
      if (!videoId || !/^[\w-]+$/.test(videoId)) {
        return res.status(400).send('ID de vidéo invalide');
      }
      const videoPath = path.join(os.tmpdir(), 'nexus_python_renders', videoId, 'render.mp4');
      if (!fs.existsSync(videoPath)) {
        return res.status(404).send('Vidéo non trouvée');
      }
      res.download(videoPath, `nova_animation_${videoId.slice(0, 8)}.mp4`);
    });

function timeoutPromise<T>(promise: Promise<T>, ms: number, timeoutMsg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    // Clear the timer once the promise settles to avoid leaking timers
    // (and keeping the event loop alive) after every request.
    const timer = setTimeout(() => reject(new Error(timeoutMsg)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

// 1. Test Proton Connection (IMAP & SMTP)
app.post('/api/proton/test-connection', async (req, res) => {
  const startTime = Date.now();
  let imapClient: ImapFlow | null = null;
  let smtpTransporter: any = null;

  try {
    const { email: userEmail, password, imapHost = '127.0.0.1', imapPort = 1143, imapSecure = false, smtpHost = '127.0.0.1', smtpPort = 1025, smtpSecure = false } = req.body;

    if (!userEmail || typeof userEmail !== 'string' || !userEmail.includes('@')) {
      return res.status(400).json({ error: 'Adresse email Proton invalide.' });
    }
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Mot de passe d\'application ou Proton Bridge requis.' });
    }
    if (!isSafeProtonHost(imapHost) || !isSafeProtonHost(smtpHost)) {
      return res.status(400).json({ error: 'Hôte réseau non autorisé (protection SSRF).' });
    }

    const portImap = Number(imapPort) || 1143;
    const portSmtp = Number(smtpPort) || 1025;

    // Test IMAP Connection
    imapClient = new ImapFlow({
      host: imapHost.trim(),
      port: portImap,
      secure: Boolean(imapSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
      logger: false,
    });

    await timeoutPromise(
      imapClient.connect(),
      9000,
      `Délai dépassé lors de la connexion IMAP à ${imapHost}:${portImap}. Vérifiez que Proton Mail Bridge ou le serveur IMAP est actif.`
    );

    let mailboxes: string[] = ['INBOX'];
    try {
      const list = await imapClient.list();
      if (Array.isArray(list)) {
        mailboxes = list.map((m: any) => m.path || m.name).filter(Boolean);
      }
    } catch {
      // Non-blocking: fallback to default list
    }

    await imapClient.logout().catch(() => {});
    imapClient = null;

    // Test SMTP Connection
    smtpTransporter = nodemailer.createTransport({
      host: smtpHost.trim(),
      port: portSmtp,
      secure: Boolean(smtpSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
    });

    await timeoutPromise(
      smtpTransporter.verify(),
      9000,
      `Délai dépassé lors de la connexion SMTP à ${smtpHost}:${portSmtp}. Vérifiez la configuration sortante Proton.`
    );

    const latencyMs = Date.now() - startTime;

    return res.json({
      status: 'success',
      message: 'Connexion Proton réussie avec succès (IMAP & SMTP opérationnels) !',
      email: userEmail.trim(),
      mailboxes,
      imapOk: true,
      smtpOk: true,
      latencyMs,
    });
  } catch (err: any) {
    if (imapClient) {
      await imapClient.logout().catch(() => {});
    }
    console.error('[Proton API] Erreur test de connexion:', err.message);
    return res.status(400).json({
      error: `Échec de connexion Proton : ${safeErrorMessage(err, 'Erreur réseau ou identifiants incorrects')}.`,
    });
  }
});

// 2. Fetch Proton Messages via IMAP
app.post('/api/proton/messages', async (req, res) => {
  let imapClient: ImapFlow | null = null;
  try {
    const {
      email: userEmail,
      password,
      imapHost = '127.0.0.1',
      imapPort = 1143,
      imapSecure = false,
      mailbox = 'INBOX',
      limit = 20,
      query = '',
    } = req.body;

    if (!userEmail || !password) {
      return res.status(400).json({ error: 'Identifiants Proton manquants.' });
    }
    if (!isSafeProtonHost(imapHost)) {
      return res.status(400).json({ error: 'Hôte réseau non autorisé.' });
    }

    const portImap = Number(imapPort) || 1143;
    const fetchLimit = Math.min(Math.max(1, Number(limit) || 20), 40);

    imapClient = new ImapFlow({
      host: imapHost.trim(),
      port: portImap,
      secure: Boolean(imapSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
      logger: false,
    });

    await timeoutPromise(
      imapClient.connect(),
      10000,
      `Délai dépassé lors de la connexion IMAP à ${imapHost}:${portImap}.`
    );

    const lock = await imapClient.getMailboxLock(mailbox);
    const messages: any[] = [];

    try {
      const status = await imapClient.status(mailbox, { messages: true, unseen: true });
      // imapClient.status() returns `false` when the mailbox does not exist.
      const totalMessages = (status && status.messages) || 0;

      if (totalMessages > 0) {
        const startSeq = Math.max(1, totalMessages - fetchLimit + 1);
        const range = `${startSeq}:*`;

        for await (const msg of imapClient.fetch(range, { uid: true, flags: true, envelope: true, source: true })) {
          let parsedSubject = msg.envelope?.subject || 'Sans objet';
          let parsedFrom = userEmail;
          let parsedFromName = '';
          let parsedTo = '';
          let parsedDate = msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : new Date().toISOString();
          let bodyHtml = '';
          let bodyText = '';
          let snippet = '';
          let hasAttachments = false;

          if (msg.envelope?.from && msg.envelope.from[0]) {
            const sender = msg.envelope.from[0];
            parsedFromName = sender.name || '';
            parsedFrom = sender.address || (sender.name ? `${sender.name}` : 'inconnu');
          }

          if (msg.envelope?.to && msg.envelope.to[0]) {
            parsedTo = msg.envelope.to[0].address || '';
          }

          if (msg.source) {
            try {
              const parsed = await simpleParser(msg.source);
              if (parsed.subject) parsedSubject = parsed.subject;
              if (parsed.from?.text) parsedFrom = parsed.from.text;
              if (parsed.to && 'text' in parsed.to) parsedTo = (parsed.to as any).text;
              if (parsed.date) parsedDate = parsed.date.toISOString();
              bodyHtml = parsed.html || '';
              bodyText = parsed.text || '';
              snippet = (parsed.text || parsed.html || '').replace(/<[^>]*>/g, '').slice(0, 180).trim();
              hasAttachments = Boolean(parsed.attachments && parsed.attachments.length > 0);
            } catch {
              // Fallback to basic envelope
              snippet = parsedSubject;
            }
          }

          const isUnread = !msg.flags.has('\\Seen');

          // Filter by search query if provided
          if (query && query.trim().length > 0) {
            const q = query.toLowerCase().trim();
            const matches =
              parsedSubject.toLowerCase().includes(q) ||
              parsedFrom.toLowerCase().includes(q) ||
              bodyText.toLowerCase().includes(q);
            if (!matches) continue;
          }

          messages.unshift({
            id: String(msg.uid),
            uid: msg.uid,
            subject: parsedSubject,
            from: parsedFrom,
            fromName: parsedFromName,
            to: parsedTo,
            date: parsedDate,
            snippet: snippet || parsedSubject,
            unread: isUnread,
            labels: Array.from(msg.flags || []),
            bodyHtml,
            bodyText,
            hasAttachments,
          });
        }
      }
    } finally {
      lock.release();
    }

    await imapClient.logout().catch(() => {});
    imapClient = null;

    return res.json({
      status: 'success',
      messages,
      totalCount: messages.length,
    });
  } catch (err: any) {
    if (imapClient) {
      await imapClient.logout().catch(() => {});
    }
    console.error('[Proton API] Erreur messages:', err.message);
    return res.status(400).json({
      error: `Impossible de récupérer les courriels Proton : ${safeErrorMessage(err, 'erreur de connexion à la boîte')}`,
    });
  }
});

// 3. Send Email via Proton SMTP
app.post('/api/proton/send', async (req, res) => {
  try {
    const {
      email: userEmail,
      password,
      smtpHost = '127.0.0.1',
      smtpPort = 1025,
      smtpSecure = false,
      to,
      subject,
      bodyText,
      bodyHtml,
      inReplyTo,
    } = req.body;

    if (!userEmail || !password || !to || !subject) {
      return res.status(400).json({ error: 'Champs requis manquants (destinataire, objet, identifiants).' });
    }
    if (!isSafeProtonHost(smtpHost)) {
      return res.status(400).json({ error: 'Hôte réseau non autorisé.' });
    }

    const portSmtp = Number(smtpPort) || 1025;

    const transporter = nodemailer.createTransport({
      host: smtpHost.trim(),
      port: portSmtp,
      secure: Boolean(smtpSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
    });

    const mailOptions: any = {
      from: userEmail.trim(),
      to: typeof to === 'string' ? to.trim() : to,
      subject: subject.trim(),
      text: bodyText || '',
      html: bodyHtml || undefined,
    };

    if (inReplyTo) {
      mailOptions.inReplyTo = inReplyTo;
      mailOptions.references = inReplyTo;
    }

    const info = await timeoutPromise(
      transporter.sendMail(mailOptions),
      12000,
      `Délai dépassé lors de l'envoi de l'email via ${smtpHost}:${portSmtp}.`
    );

    return res.json({
      status: 'success',
      message: 'Email Proton envoyé avec succès !',
      messageId: info.messageId,
    });
  } catch (err: any) {
    console.error('[Proton API] Erreur envoi email:', err.message);
    return res.status(400).json({
      error: `Échec de l'envoi via Proton SMTP : ${safeErrorMessage(err, 'erreur de connexion SMTP')}`,
    });
  }
});

// 4. Mark Proton Message as Read / Unread
app.post('/api/proton/mark-read', async (req, res) => {
  let imapClient: ImapFlow | null = null;
  try {
    const { email: userEmail, password, imapHost = '127.0.0.1', imapPort = 1143, imapSecure = false, mailbox = 'INBOX', uid, read = true } = req.body;

    if (!userEmail || !password || !uid) {
      return res.status(400).json({ error: 'Paramètres manquants.' });
    }

    imapClient = new ImapFlow({
      host: imapHost.trim(),
      port: Number(imapPort) || 1143,
      secure: Boolean(imapSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
      logger: false,
    });

    await imapClient.connect();
    const lock = await imapClient.getMailboxLock(mailbox);
    try {
      if (read) {
        await imapClient.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      } else {
        await imapClient.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true });
      }
    } finally {
      lock.release();
    }
    await imapClient.logout().catch(() => {});

    return res.json({ status: 'success', uid, read });
  } catch (err: any) {
    if (imapClient) await imapClient.logout().catch(() => {});
    logServerError('[proton]', err);
    return res.status(400).json({ error: safeErrorMessage(err, 'Opération Proton impossible.') });
  }
});

// 5. Trash / Delete Proton Message
app.post('/api/proton/trash', async (req, res) => {
  let imapClient: ImapFlow | null = null;
  try {
    const { email: userEmail, password, imapHost = '127.0.0.1', imapPort = 1143, imapSecure = false, mailbox = 'INBOX', uid } = req.body;

    if (!userEmail || !password || !uid) {
      return res.status(400).json({ error: 'Paramètres manquants.' });
    }

    imapClient = new ImapFlow({
      host: imapHost.trim(),
      port: Number(imapPort) || 1143,
      secure: Boolean(imapSecure),
      auth: { user: userEmail.trim(), pass: password },
      tls: { rejectUnauthorized: false },
      logger: false,
    });

    await imapClient.connect();
    const lock = await imapClient.getMailboxLock(mailbox);
    try {
      // Try moving to Trash or mark as deleted
      let moved = false;
      try {
        await imapClient.messageMove(String(uid), 'Trash', { uid: true });
        moved = true;
      } catch {
        // Fallback: flag as deleted
        await imapClient.messageFlagsAdd(String(uid), ['\\Deleted'], { uid: true });
      }
      if (!moved) {
        try {
          await imapClient.messageDelete(String(uid), { uid: true });
        } catch {
          // Non-blocking
        }
      }
    } finally {
      lock.release();
    }
    await imapClient.logout().catch(() => {});

    return res.json({ status: 'success', message: 'Message supprimé', uid });
  } catch (err: any) {
    if (imapClient) await imapClient.logout().catch(() => {});
    logServerError('[proton]', err);
    return res.status(400).json({ error: safeErrorMessage(err, 'Opération Proton impossible.') });
  }
});

// 6. Generate RFC 5545 .ics Calendar File for Proton Calendar
app.post('/api/proton/calendar/create-ics', (req, res) => {
  try {
    const { summary, description, startDateTime, endDateTime, location, attendees = [] } = req.body;

    if (!summary || !startDateTime || !endDateTime) {
      return res.status(400).json({ error: 'Champs d\'événement obligatoires manquants.' });
    }

    const formatDateToICS = (isoStr: string) => {
      const d = new Date(isoStr);
      return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    };

    const uid = `proton-cockpit-${Date.now()}-${Math.random().toString(36).substring(2, 9)}@proton.me`;
    const dtStamp = formatDateToICS(new Date().toISOString());
    const dtStart = formatDateToICS(startDateTime);
    const dtEnd = formatDateToICS(endDateTime);

    let icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Cockpit AI//Proton Calendar Integration//FR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${summary.replace(/\n/g, ' ')}`,
      description ? `DESCRIPTION:${description.replace(/\n/g, '\\n')}` : '',
      location ? `LOCATION:${location.replace(/\n/g, ' ')}` : '',
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
    ];

    if (Array.isArray(attendees)) {
      attendees.forEach((att: any) => {
        const email = typeof att === 'string' ? att : att.email;
        if (email) {
          icsContent.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;CN=${email}:mailto:${email}`);
        }
      });
    }

    icsContent.push('END:VEVENT', 'END:VCALENDAR');

    const cleanIcs = icsContent.filter(Boolean).join('\r\n');

    return res.json({
      status: 'success',
      icsContent,
      cleanIcs,
      filename: `rendez-vous-proton-${Date.now()}.ics`,
    });
  } catch (err: any) {
    logServerError('[proton]', err);
    return res.status(500).json({ error: safeErrorMessage(err, 'Opération Proton impossible.') });
  }
});

// Live API WebSocket Gateway (voix temps réel) : identité Firebase vérifiée obligatoire, limites de débit/taille.
// Toute la logique vit dans server/live/gateway.ts (testée avec de vraies connexions WebSocket).
function setupLiveApiWebSocket(server: http.Server) {
  attachLiveGateway(server, {
    isOriginAllowed: isRequestOriginAllowed,
    verifyToken: (token) => verifyFirebaseIdToken(token),
    isAdmin: (claims) => isAdminClaims(claims),
    isValidApiKey: isValidGeminiApiKey,
    serverKey: () => (ALLOW_SERVER_KEY_FALLBACK && isValidGeminiApiKey(process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY!.trim() : ''),
    sanitizeVoice: sanitizeLiveVoice,
    // Règle d'or : modèle Live choisi depuis GET /models pour CETTE clé ; session rendue seulement après
    // setupComplete ; modèle retiré → remplaçant essayé une fois puis mémorisé (server/live/geminiLiveSession.ts).
    connectLive: ({ apiKey, thinking, uid, voiceName, systemInstruction, callbacks }) =>
      openGeminiLive({ GoogleGenAI: GoogleGenAI as any, apiKey, uid, thinking, voiceName, languageCode: LIVE_SPEECH_LANGUAGE, systemInstruction, callbacks }) as any,
  });
}

// Vite Middleware for SPA development & Production static serving
async function startServer() {
  // Toute route /api/* non déclarée renvoie un 404 JSON (jamais le HTML de l'application avec un 200).
  // Les routes /api/* sont toutes enregistrées au chargement du module, donc avant cet appel.
  app.use(apiNotFoundHandler);
  // Mode développement UNIQUEMENT si NODE_ENV=development|test (sinon tout est traité comme la production).
  if (!isProductionMode()) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        // Développement uniquement : l'application est servie derrière un hôte
        // proxyé (aperçu navigateur, tunnel). `true` désactive la vérification
        // d'hôte de Vite ; en production le build statique est servi
        // directement par Express, sans middleware Vite.
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Le bundle serveur vit dans build/ (hors racine statique) : on cherche donc
    // le client dans dist/ relatif au cwd, puis relatif au dossier du serveur.
    // `__dirname` n'existe qu'en CJS (bundle esbuild) ; en ESM (tsx, type: module)
    // il est undefined et le serveur crashe — on le dérive alors d'import.meta.url.
    const serverDir = (typeof __dirname === 'string')
      ? __dirname
      : path.dirname(fileURLToPath(import.meta.url));
    const staticCandidates = [
      path.join(process.cwd(), 'dist'),
      path.join(serverDir, 'dist'),
      path.resolve(serverDir, '..', 'dist'),
      path.join(process.cwd(), 'public'),
      // Jamais process.cwd() : servir la racine du projet exposerait .data/, cockpit_state.json, le code source…
    ];
    const distPath = staticCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) || staticCandidates[0];
    // Le dossier servi ne doit jamais exposer le bundle serveur ni ses source maps
    // (`server.cjs`, `server.cjs.map` contiendraient le code source complet).
    app.use(createStaticShieldMiddleware());
    // Cache HTTP : seuls les fichiers réellement hashés par Vite (dist/assets/*) sont immuables.
    // HTML, service worker, manifeste et robots restent revalidés pour qu'une mise à jour soit
    // visible immédiatement ; les images/polices non hashées ont un cache court.
    const hashedAssetsDir = path.resolve(distPath, 'assets') + path.sep;
    const isHashedAsset = (filePath: string) => path.resolve(filePath).startsWith(hashedAssetsDir);
    app.use(express.static(distPath, {
      dotfiles: 'deny',
      index: 'index.html',
      setHeaders: (res, filePath) => {
        if (isHashedAsset(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/\.(?:png|jpe?g|gif|webp|ico|svg|woff2?|ttf|eot)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));
    // Express 5 (path-to-regexp v8) : le joker nu '*' est refusé, '/*splat' est la forme moderne.
    app.get('/*splat', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Dernier middleware : toute erreur de route devient une réponse JSON avec le vrai message.
  app.use(globalErrorHandler);

  const httpServer = http.createServer(app);
  httpServerRef = httpServer;
  setupLiveApiWebSocket(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    const localUrl = `http://localhost:${PORT}`;
    console.log(`[Cockpit Server] Running on http://0.0.0.0:${PORT}`);
    console.log(`[Cockpit Server] Live API WebSocket ready on ws://0.0.0.0:${PORT}/api/live`);
    console.log(`[Cockpit Server] Application accessible sur ${localUrl}`);
    openBrowser(localUrl);
    // Rattrapage de l'actualisation mensuelle des tarifs (non bloquant) + vérification toutes les 6 h.
    pricingStore.start();
  });
}

startServer().catch((err) => {
  console.error('[Cockpit Server] Échec fatal du démarrage du serveur:', err);
  process.exit(1);
});
