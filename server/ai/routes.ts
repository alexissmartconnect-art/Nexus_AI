/**
 * Route publique unique : POST /api/ai/run (JSON, ou SSE si Accept: text/event-stream).
 * Les anciennes routes /api/stream/*, /api/chat, /api/gemini/chat, /api/openrouter/chat et
 * /api/proxy/chat sont des alias minces, marqués @deprecated, qui passent par le même orchestrateur.
 *
 * Aucune réponse simulée : une erreur réelle devient un code HTTP explicite.
 * Aucun contenu de prompt n'est journalisé.
 */
import { safeErrorMessage, logServerError } from '../security/publicError';
import { providerHostPairs, providerHasRegions, normalizeProviderRegion, isValidWorkspaceId } from '../config/providerUrls';
import { sharedLiveCatalog, startCatalogSweeper, type LiveModelCatalog } from './liveCatalog';
import { sharedGeminiDirectory } from './modelResolver';
import type { Express, Request, Response } from 'express';
import { getVerifiedUid, idTokenCandidateOf, isServerAdminUser, isServerKeyFallbackEnabled, verifyFirebaseIdToken } from '../middleware/auth';
import { isProductionMode } from '../runtime/mode';
import { probeAllProviders } from './providerProbe';
import { registerAccountRoutes, resolveRequestAccountContext } from '../account/store';
import { registerSkillRoutes } from '../account/skills';
import { registerMcpRoutes } from '../mcp/routes';
import { registerConnectorRoutes } from '../connectors/routes';
import { attachMedia, mediaFromAttachments, mediaFromContent } from './chatMedia';
import { PrivacyRefusalError, messagesToText, paidProvidersFromEnv, PROVIDER_RETENTION, readZdrMode } from './policy';
import { AiQuota, createAiQuotaFromEnv } from './quota';
import { OpenRouterCatalog } from './openrouterCatalog';
import { AiOrchestratorError, runOrchestrated, type OrchestratorInput } from './orchestrator';
import { AiProviderError, type ChatMessage, type ChatRole, type ProviderId } from './types';
import { contentToText } from './adapters/common';

const PROVIDERS: ProviderId[] = [
  'openrouter',
  'gemini',
  'groq',
  'mistral',
  'openai',
  'anthropic',
  'deepseek',
  'qwen',
  'agnes',
  'cloudflare',
  'fal',
  'huggingface',
  'ifm',
  'zai',
  'meta',
];
const STRATEGIES = ['FREE', 'ECO', 'BALANCED', 'MAX_QUALITY'] as const;
const ROLES: ChatRole[] = ['system', 'user', 'assistant'];
const MAX_MESSAGES = 100;
const MAX_CONTENT_CHARS = 200_000;

export interface AiRouteDeps {
  quota: AiQuota;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  serverKeys: Partial<Record<ProviderId, string>>;
  cloudflareAccountId?: string;
  env: NodeJS.ProcessEnv;
  /** Catalogue vivant OpenRouter gratuit (production uniquement ; absent avec un fetch injecté). */
  freeCatalog?: OpenRouterCatalog;
  liveCatalog?: LiveModelCatalog;
}

/** In production, server-owned provider credentials require a verified admin or the application key. */
export function aiDepsForRequest(req: Request, deps: AiRouteDeps, signal?: AbortSignal): AiRouteDeps {
  const base = isServerAdminUser(req) ? deps : { ...deps, serverKeys: {} };
  if (!signal) return base;
  const wrappedFetch: typeof fetch = (input, init) => {
    const combinedSignal = init?.signal ? AbortSignal.any([signal, init.signal]) : signal;
    return base.fetchImpl(input, { ...init, signal: combinedSignal });
  };
  return { ...base, fetchImpl: wrappedFetch };
}

let freeCatalogSingleton: OpenRouterCatalog | null = null;
function sharedFreeCatalog(fetchImpl: typeof fetch): OpenRouterCatalog {
  return (freeCatalogSingleton ??= new OpenRouterCatalog(fetchImpl));
}

export function buildRouteDeps(env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch, quota?: AiQuota): AiRouteDeps {
  const fallbackAllowed = isServerKeyFallbackEnabled(env);
  const serverKeys: Partial<Record<ProviderId, string>> = {};
  if (fallbackAllowed) {
    const map: Record<ProviderId, string | undefined> = {
      openrouter: env.OPENROUTER_API_KEY,
      gemini: env.GEMINI_API_KEY,
      groq: env.GROQ_API_KEY,
      mistral: env.MISTRAL_API_KEY,
      openai: env.OPENAI_API_KEY,
      anthropic: env.ANTHROPIC_API_KEY,
      deepseek: env.DEEPSEEK_API_KEY,
      qwen: env.QWEN_API_KEY,
      agnes: env.AGNES_API_KEY,
      cloudflare: env.CLOUDFLARE_API_TOKEN,
      pollinations: undefined,
      fal: env.FAL_KEY,
      huggingface: env.HF_TOKEN,
      ifm: env.IFM_API_KEY,
      zai: env.ZAI_API_KEY,
      meta: env.META_API_KEY,
    };
    for (const p of PROVIDERS) {
      const v = (map[p] || '').trim();
      if (v) serverKeys[p] = v;
    }
  }
  return {
    quota: quota ?? createAiQuotaFromEnv(env, fetchImpl),
    fetchImpl,
    timeoutMs: Number(env.AI_TIMEOUT_MS) > 0 ? Number(env.AI_TIMEOUT_MS) : 45_000,
    serverKeys,
    cloudflareAccountId: (env.CLOUDFLARE_ACCOUNT_ID || '').trim() || undefined,
    env,
    ...(fetchImpl === globalThis.fetch && env.AI_OR_LIVE_CATALOG !== '0' ? { freeCatalog: sharedFreeCatalog(fetchImpl) } : {}),
    ...(fetchImpl === globalThis.fetch && env.AI_LIVE_CATALOG !== '0' ? { liveCatalog: sharedLiveCatalog, geminiDirectory: sharedGeminiDirectory } : {}),
  };
}

startCatalogSweeper();

/** Sujet de quota : uid vérifié (signature RS256 via auth.ts) sinon IP. */
export async function quotaSubjectOf(req: Request): Promise<string> {
  const verifiedUid = getVerifiedUid(req);
  if (verifiedUid) return `uid:${verifiedUid}`;
  const token = idTokenCandidateOf(req);
  if (token) {
    const claims = await verifyFirebaseIdToken(token).catch(() => null);
    if (claims?.sub) return `uid:${claims.sub}`;
  }
  return `ip:${req.ip || 'inconnue'}`;
}

export class BadRequest extends Error {}

/**
 * Régions par fournisseur lues dans les réglages du compte (coffre) : valeurs validées contre le registre,
 * jamais une URL libre (un identifiant d'espace invalide est ignoré).
 */
export function sanitizeProviderRegions(raw: unknown): Record<string, { region?: string; workspaceId?: string }> {
  const out: Record<string, { region?: string; workspaceId?: string }> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [provider, value] of Object.entries(raw as Record<string, any>)) {
    if (!providerHasRegions(provider)) continue;
    const region = normalizeProviderRegion(provider, value?.region);
    if (!region) continue;
    out[provider] = { region, ...(isValidWorkspaceId(value?.workspaceId) ? { workspaceId: String(value.workspaceId).trim().toLowerCase() } : {}) };
  }
  return out;
}

/**
 * Entrée d'orchestration d'une requête d'un compte : clés du coffre de CE compte (vérifié) complétées
 * par celles de la requête (prioritaires), et quota rattaché à l'uid vérifié. Jamais de clé serveur ici.
 */
export async function withAccountKeys<T extends OrchestratorInput>(req: Request, input: T): Promise<T & { subject: string }> {
  const [subject, ctx] = await Promise.all([quotaSubjectOf(req), resolveRequestAccountContext(req)]);
  return {
    ...input,
    providerRegions: { ...sanitizeProviderRegions(ctx.settings?.providerRegions), ...(input.providerRegions || {}) },
    apiKeys: { ...(ctx.apiKeys as Partial<Record<ProviderId, string>>), ...(input.apiKeys || {}) },
    subject: ctx.uid ? `uid:${ctx.uid}` : subject,
  };
}

/**
 * Anti-doublon de template système : certains clients envoient le même prompt
 * système à la fois comme message `system` ET comme champ `systemInstruction`
 * (le fournisseur le recevait alors en double : prompt ×2, latence ×2).
 * On supprime les messages système strictement identiques au champ, ainsi que
 * les messages système répétés à l'identique.
 */
export function dedupeSystemTemplate(messages: ChatMessage[], systemInstruction?: string): ChatMessage[] {
  const normalizedSystem = (systemInstruction || '').trim();
  const seen = new Set<string>();
  const out = messages.filter((m) => {
    if (m.role !== 'system') return true;
    const content = m.content.trim();
    if (normalizedSystem && content === normalizedSystem) return false;
    if (seen.has(content)) return false;
    seen.add(content);
    return true;
  });
  return out.length > 0 ? out : messages;
}

/** Valide et normalise le corps. Lève BadRequest avec un message clair. */
export function parseRunBody(rawBody: any): OrchestratorInput & { stream: boolean } {
  if (!rawBody || typeof rawBody !== 'object') throw new BadRequest('Corps JSON requis.');
  const body = normalizeEnvelope(rawBody);
  const rawMessages = body.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) throw new BadRequest('messages (tableau non vide) est requis.');
  if (rawMessages.length > MAX_MESSAGES) throw new BadRequest(`Trop de messages (max ${MAX_MESSAGES}).`);
  const messages: ChatMessage[] = rawMessages.map((m: any, i: number) => {
    const role = ROLES.includes(m?.role) ? (m.role as ChatRole) : null;
    if (!role) throw new BadRequest(`messages[${i}].role invalide (system, user ou assistant).`);
    const content = typeof m.content === 'string' ? m.content : contentToText(m.content);
    if (content.length > MAX_CONTENT_CHARS) throw new BadRequest(`messages[${i}] dépasse ${MAX_CONTENT_CHARS} caractères.`);
    const media = role === 'user' ? mediaFromContent(m.content) : [];
    const msg: ChatMessage = media.length ? { role, content, media } : { role, content };
    // IFM : rejouer reasoning_content y compris "" (ne pas omettre, ne pas envoyer null).
    if (role === 'assistant' && Object.prototype.hasOwnProperty.call(m, 'reasoning_content') && typeof m.reasoning_content === 'string') {
      msg.reasoning_content = m.reasoning_content;
    }
    return msg;
  });
  // Pièces jointes envoyées à part (champ `attachments`) : rattachées au dernier message utilisateur.
  const withMedia = attachMedia(messages, mediaFromAttachments(body.attachments));
  const strategy = body.strategy === undefined ? undefined : body.strategy;
  if (strategy !== undefined && !(STRATEGIES as readonly string[]).includes(strategy)) {
    throw new BadRequest(`strategy invalide (${STRATEGIES.join(', ')}).`);
  }
  const provider = body.provider === undefined || body.provider === '' ? undefined : body.provider;
  if (provider !== undefined && !PROVIDERS.includes(provider)) throw new BadRequest(`provider invalide (${PROVIDERS.join(', ')}).`);
  const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim().slice(0, 200) : undefined;
  if (body.temperature !== undefined && (typeof body.temperature !== 'number' || body.temperature < 0 || body.temperature > 2)) {
    throw new BadRequest('temperature doit être un nombre entre 0 et 2.');
  }
  if (body.maxOutputTokens !== undefined && (!Number.isInteger(body.maxOutputTokens) || body.maxOutputTokens < 1 || body.maxOutputTokens > 32768)) {
    throw new BadRequest('maxOutputTokens doit être un entier entre 1 et 32768.');
  }
  const apiKeys: Partial<Record<ProviderId, string>> = {};
  if (body.apiKeys && typeof body.apiKeys === 'object') {
    for (const p of PROVIDERS) {
      const v = body.apiKeys[p];
      if (typeof v === 'string' && v.trim()) apiKeys[p] = v.trim();
    }
  }
  // Compatibilité : une clé unique s'applique au fournisseur demandé.
  if (typeof body.apiKey === 'string' && body.apiKey.trim() && provider) {
    apiKeys[provider as ProviderId] = body.apiKey.trim();
  }
  const rawSystemInstruction =
    typeof body.systemInstruction === 'string' && body.systemInstruction.trim() ? body.systemInstruction : undefined;
  return {
    messages: dedupeSystemTemplate(withMedia, rawSystemInstruction),
    systemInstruction: rawSystemInstruction,
    strategy,
    provider,
    model,
    temperature: body.temperature,
    maxOutputTokens: body.maxOutputTokens,
    // Recherche web explicite de l'utilisateur (bascule « Web Actif ») : noms
    // actuels et hérités acceptés, sinon le drapeau était silencieusement perdu.
    webSearch: body.webSearch === true || body.enableWebSearch === true ? true : undefined,
    // Chat/ORB : recherche web automatique pour les questions d'actualité (Gemini gratuit uniquement, décidé côté serveur).
    ...(body.autoWebSearch === true ? { autoWebSearch: true } : {}),
    // Fuseau de l'utilisateur pour la date injectée (validé côté serveur, repli Europe/Paris).
    ...(typeof body.timeZone === 'string' ? { timeZone: body.timeZone.slice(0, 64) } : {}),
    // Simple AVIS du client. La décision reste serveur (policy.ts).
    zeroRetentionPreference: typeof body.zeroRetention === 'boolean' ? body.zeroRetention : undefined,
    apiKeys,
    subject: '',
    stream: body.stream === true,
    // Garde-fou de coût : tout palier payant exige une estimation + un jeton de confirmation à usage unique
    // (aussi avec une clé personnelle). Le jeton ne s'obtient qu'après l'alerte 402 PAID_CONFIRMATION_REQUIRED.
    requirePaidConfirmation: true,
    paidConfirmToken: typeof body.paidConfirmToken === 'string' && body.paidConfirmToken.trim() ? body.paidConfirmToken.trim().slice(0, 120) : undefined,
    sessionId: opaqueSessionId(body.sessionId || body.conversationId),
    // Mode Équipe : chaque membre reste sur SON fournisseur (aucune cascade) et sur le palier gratuit.
    // Ces deux drapeaux ne font que restreindre la cascade : aucun risque de dépense ou de contournement.
    ...(body.pinnedOnly === true ? { pinnedOnly: true } : {}),
    ...(body.requireChosenKey === true ? { requireChosenKey: true } : {}),
    ...(body.askBeforePaid === true ? { askBeforePaid: true } : {}),
    ...(body.freeOnly === true ? { freeOnly: true } : {}),
    // Priorité personnelle (Réglages > Routeur) : simple ordre de préférence, le palier gratuit d'abord reste appliqué.
    ...(Array.isArray(body.preferredModels)
      ? { preferredModels: body.preferredModels.filter((m: unknown) => typeof m === 'string' && m.trim()).slice(0, 8).map((m: string) => m.trim().slice(0, 200)) }
      : {}),
  };
}


/** Identifiant de session opaque (IFM X-Session-ID) : jamais un e-mail, un uid brut ou un nom. */
export function opaqueSessionId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim().slice(0, 80);
  if (!v || /@/.test(v) || /\s/.test(v) || v.length < 8) return undefined;
  if (!/^[A-Za-z0-9_.:-]+$/.test(v)) return undefined;
  return v;
}

/** Ajoute le champ OpenAI `choices` pour les anciens appelants (même contenu que `text`). */
export function withCompat<T extends { text: string; reasoning_content?: string }>(out: T): T & { choices: { message: { role: 'assistant'; content: string; reasoning_content?: string } }[] } {
  const message: { role: 'assistant'; content: string; reasoning_content?: string } = { role: 'assistant', content: out.text };
  if (out.reasoning_content !== undefined) message.reasoning_content = out.reasoning_content;
  return { ...out, choices: [{ message }] };
}

/**
 * Accepte l'enveloppe héritée { endpoint, headers, body } (ancien proxy) et la convertit
 * en requête normalisée. L'hôte de l'endpoint doit figurer dans la liste blanche.
 */
export function normalizeEnvelope(body: any): any {
  if (!body || typeof body !== 'object' || Array.isArray(body.messages) || !body.endpoint || !body.body) return body;
  let host = '';
  try {
    host = new URL(String(body.endpoint)).hostname.toLowerCase();
  } catch {
    throw new BadRequest('endpoint invalide.');
  }
  const hit = ENDPOINT_HOSTS.find(([h]) => host === h || host.endsWith(`.${h}`));
  if (!hit) throw new BadRequest('Fournisseur non pris en charge par cette route (liste blanche : OpenRouter, Groq, Mistral, Gemini, OpenAI, Anthropic, DeepSeek, Qwen, Agnes).');
  const headers = body.headers || {};
  const auth = String(headers.Authorization || headers.authorization || '');
  const xApiKey = String(headers['x-api-key'] || headers['X-Api-Key'] || '').trim();
  const bearerKey = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const inner = body.body || {};
  return {
    messages: Array.isArray(inner.messages) ? inner.messages : [{ role: 'user', content: String(inner.prompt || '') }],
    systemInstruction: typeof inner.system === 'string' ? inner.system : body.systemInstruction,
    model: inner.model,
    provider: hit[1],
    apiKey: bearerKey || xApiKey || undefined,
    apiKeys: body.apiKeys,
    temperature: inner.temperature,
    maxOutputTokens: inner.max_tokens ?? inner.maxOutputTokens,
    webSearch: inner.webSearch ?? inner.enableWebSearch ?? body.webSearch ?? body.enableWebSearch,
    zeroRetention: body.zeroRetention,
    attachments: body.attachments ?? inner.attachments,
    // Sans ces champs, le rejeu « accord donné » de costGuardClient (paidConfirmToken) était perdu : 402 sans fin.
    paidConfirmToken: body.paidConfirmToken,
    sessionId: body.sessionId,
    conversationId: body.conversationId,
  };
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof BadRequest) {
    res.status(400).json({ error: err.message, code: 'BAD_REQUEST' });
    return;
  }
  if (err instanceof PrivacyRefusalError) {
    res.status(422).json({ error: err.message, code: err.code, blocked: true });
    return;
  }
  if (err instanceof AiOrchestratorError) {
    res.status(err.status).json({ error: err.message, code: err.code, fallbacks: err.fallbacks, ...(err.paid ? { paid: err.paid } : {}) });
    return;
  }
  if (err instanceof AiProviderError) {
    res.status(err.kind === 'rate_limit' ? 429 : 502).json({ error: err.message, code: err.kind.toUpperCase(), provider: err.provider });
    return;
  }
  // En production, le détail d'une erreur inattendue (chemins, SDK, requête) n'est pas renvoyé au navigateur.
  const msg = isProductionMode() ? 'Erreur interne inattendue.' : err instanceof Error ? err.message : 'Erreur interne inattendue.';
  console.error('[api/ai/run] erreur interne :', err instanceof Error ? err.name : 'inconnue');
  res.status(500).json({ error: msg, code: 'INTERNAL' });
}

/** Ouvre le flux SSE le plus tard possible (après le premier jeton, ou en repli bloc). Un 402 reste du JSON. */
function openAiRunSse(res: Response): void {
  if (res.headersSent) return;
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Connection', 'keep-alive');
  const flushHeaders = (res as Response & { flushHeaders?: () => void }).flushHeaders;
  if (typeof flushHeaders === 'function') flushHeaders.call(res);
}

function writeAiRunSse(res: Response, payload: unknown): void {
  openAiRunSse(res);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
  const flush = (res as Response & { flush?: () => void }).flush;
  if (typeof flush === 'function') flush.call(res);
}

/** Exécute une requête normalisée et répond en JSON ou en SSE selon Accept. */
export async function handleRun(req: Request, res: Response, deps: AiRouteDeps, input: OrchestratorInput & { stream: boolean }): Promise<void> {
  const wantsSse = String(req.headers.accept || '').includes('text/event-stream') || input.stream;
  const reqAbort = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) reqAbort.abort();
  };
  res.on('close', onClose);
  try {
    const [subject, accountCtx] = await Promise.all([
      quotaSubjectOf(req),
      resolveRequestAccountContext(req),
    ]);
    const mergedApiKeys: Partial<Record<ProviderId, string>> = {
      ...(accountCtx.apiKeys as Partial<Record<ProviderId, string>>),
      ...(input.apiKeys || {}),
    };
    // Le jeton Workers AI peut aussi être enregistré dans les réglages image du même compte.
    if (!mergedApiKeys.cloudflare && typeof accountCtx.settings.cloudflareApiToken === 'string' && accountCtx.settings.cloudflareApiToken.trim()) {
      mergedApiKeys.cloudflare = accountCtx.settings.cloudflareApiToken.trim();
    }
    const effectiveZeroRetention =
      input.zeroRetentionPreference !== undefined
        ? input.zeroRetentionPreference
        : typeof accountCtx.settings.zeroRetentionEnabled === 'boolean'
        ? accountCtx.settings.zeroRetentionEnabled
        : undefined;
    const effectiveSubject = accountCtx.uid ? `uid:${accountCtx.uid}` : subject;
    const accountCf = typeof accountCtx.settings.cloudflareAccountId === 'string' ? accountCtx.settings.cloudflareAccountId.trim() : '';
    const routeDeps = aiDepsForRequest(req, deps, reqAbort.signal);
    let streamed = false;
    const onDelta = wantsSse
      ? (chunk: string) => {
          if (!chunk || reqAbort.signal.aborted || res.writableEnded) return;
          streamed = true;
          writeAiRunSse(res, { text: chunk, done: false });
        }
      : undefined;
    const out = await runOrchestrated(
      {
        ...input,
        apiKeys: mergedApiKeys,
        providerRegions: { ...sanitizeProviderRegions(accountCtx.settings.providerRegions), ...sanitizeProviderRegions(input.providerRegions) },
        zeroRetentionPreference: effectiveZeroRetention,
        subject: effectiveSubject,
        sessionId: input.sessionId,
      },
      {
        ...routeDeps,
        cloudflareAccountId: accountCf || (isServerAdminUser(req) ? routeDeps.cloudflareAccountId : undefined),
        ...(onDelta ? { onDelta } : {}),
      }
    );
    if (!wantsSse) {
      res.json(withCompat(out));
      return;
    }
    // Aucun jeton en flux : repli en un seul bloc, puis les métadonnées.
    if (!streamed && out.text) writeAiRunSse(res, { text: out.text, done: false });
    writeAiRunSse(res, { ...withCompat(out), done: true });
    res.write('data: [DONE]\n\n');
    res.end();
  } catch (err) {
    // Refus « palier payant » AVANT tout octet SSE : vrai statut 402 + JSON, pour que le client (intercepteur de
    // confirmation) le voie. En SSE-dans-un-200, il était invisible et l'utilisateur lisait « réponse vide ».
    if (wantsSse && !res.headersSent && err instanceof AiOrchestratorError && err.status === 402 && err.paid) {
      sendError(res, err);
      return;
    }
    if (wantsSse && !res.headersSent) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
    }
    if (wantsSse) {
      const message = err instanceof Error ? err.message : 'Erreur interne.';
      const extra = err instanceof AiOrchestratorError ? { code: err.code, status: err.status, fallbacks: err.fallbacks, ...(err.paid ? { paid: err.paid } : {}) } : {};
      res.write(`data: ${JSON.stringify({ error: message, done: true, ...extra })}\n\n`);
      res.end();
      return;
    }
    sendError(res, err);
  } finally {
    res.off('close', onClose);
  }
}

/** Déduit le fournisseur à partir du nom de modèle (alias uniquement). */
export function inferProviderFromModel(model: string | undefined): ProviderId {
  const m = String(model || '').toLowerCase();
  if (m.startsWith('@cf/')) return 'cloudflare';
  if (m.startsWith('ifm/') || m.includes('k2-horizon')) return 'ifm';
  if (m.startsWith('glm-') || m.startsWith('zai/')) return 'zai';
  if (m.startsWith('meta/') || /^muse-(wonder|spark|ember)-/.test(m)) return 'meta';
  if (m.startsWith('huggingface/')) return 'huggingface';
  if (m.startsWith('gemini')) return 'gemini';
  if (m.startsWith('claude')) return 'anthropic';
  if (m.startsWith('gpt-') || /^o[1-4]/.test(m)) return 'openai'; // model-guard:legacy-alias
  if (m.startsWith('deepseek')) return 'deepseek';
  if (m.startsWith('qwen')) return 'qwen';
  if (m.startsWith('agnes')) return 'agnes';
  if (m.startsWith('openrouter/') || m.includes(':free') || m.includes('/')) return 'openrouter';
  if (/^(mistral|open-mistral|codestral|ministral|pixtral)/.test(m)) return 'mistral';
  return 'groq';
}

/** Hôtes autorisés pour les routes de compatibilité : dérivés de la source unique des URLs fournisseurs. */
const ENDPOINT_HOSTS: Array<[string, ProviderId]> = providerHostPairs().filter(([, id]) =>
  (PROVIDERS as readonly string[]).includes(id)
) as Array<[string, ProviderId]>;

/** Alias /api/stream/<fournisseur>. @deprecated — utiliser POST /api/ai/run. */
export function legacyStream(provider: ProviderId | null) {
  return async (req: Request, res: Response) => {
    const deps = (req.app.locals.aiDeps as AiRouteDeps);
    const body = req.body || {};
    let input: OrchestratorInput;
    try {
      input = parseRunBody({
        ...body,
        provider: provider ?? body.provider,
        messages: Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: String(body.message || '') }],
      });
    } catch (err) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ error: err instanceof BadRequest ? err.message : 'Requête invalide.', done: true })}\n\n`);
      return res.end();
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Connection', 'keep-alive');
    const reqAbort = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) reqAbort.abort();
    };
    res.on('close', onClose);
    try {
      const prepared = await withAccountKeys(req, input);
      const out = await runOrchestrated(prepared, aiDepsForRequest(req, deps, reqAbort.signal));
      if (!reqAbort.signal.aborted) {
        res.write(`data: ${JSON.stringify({ text: out.text, done: false })}\n\n`);
        res.write(`data: ${JSON.stringify({ done: true, model: out.model, provider: out.provider, usage: out.usage, costEur: out.costEur, tier: out.tier, paidBudget: out.paidBudget, costNotice: out.costNotice, privacy: out.privacy, fallbacks: out.fallbacks, quota: out.quota, webSearch: out.webSearch })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } catch (err) {
      if (!reqAbort.signal.aborted) {
        const message = err instanceof Error ? err.message : 'Erreur interne.';
        const extra = err instanceof AiOrchestratorError ? { code: err.code, status: err.status, fallbacks: err.fallbacks, ...(err.paid ? { paid: err.paid } : {}) } : {};
        res.write(`data: ${JSON.stringify({ error: message, done: true, ...extra })}\n\n`);
        res.end();
      }
    } finally {
      res.off('close', onClose);
    }
  };
}

/** Alias JSON (/api/chat, /api/gemini/chat, /api/openrouter/chat). @deprecated. */
export function legacyJson(provider: ProviderId | null) {
  return async (req: Request, res: Response) => {
    const deps = req.app.locals.aiDeps as AiRouteDeps;
    const headerKey = String(req.headers['x-gemini-api-key'] || req.headers['x-openrouter-key'] || '').trim();
    let input: OrchestratorInput;
    try {
      const resolved = provider ?? req.body?.provider ?? inferProviderFromModel(req.body?.model);
      input = parseRunBody({
        ...(req.body || {}),
        provider: resolved,
        apiKey: req.body?.apiKey || headerKey || undefined,
      });
    } catch (err) {
      return sendError(res, err);
    }
    await handleRun(req, res, deps, { ...input, stream: false });
  };
}

/** Alias /api/proxy/chat : endpoint -> fournisseur par liste blanche d'hôtes. @deprecated. */
export function legacyProxy() {
  return async (req: Request, res: Response) => {
    const deps = req.app.locals.aiDeps as AiRouteDeps;
    const { endpoint, headers = {}, body } = req.body || {};
    if (typeof endpoint !== 'string' || !body) return res.status(400).json({ error: 'endpoint et body sont requis.' });
    let host = '';
    try {
      host = new URL(endpoint).hostname.toLowerCase();
    } catch {
      return res.status(400).json({ error: 'endpoint invalide.' });
    }
    const hit = ENDPOINT_HOSTS.find(([h]) => host === h || host.endsWith(`.${h}`));
    if (!hit) return res.status(403).json({ error: 'Sécurité SSRF : fournisseur non autorisé pour ce proxy.' });
    const auth = String(headers.Authorization || headers.authorization || '');
    const apiKey = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const messages = Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: String(body.prompt || '') }];
    let input: OrchestratorInput;
    try {
      input = parseRunBody({ messages, model: body.model, provider: hit[1], apiKey, temperature: body.temperature, maxOutputTokens: body.max_tokens });
    } catch (err) {
      return sendError(res, err);
    }
    try {
      const prepared = await withAccountKeys(req, input);
      const out = await runOrchestrated(prepared, aiDepsForRequest(req, deps));
      // Forme compatible OpenAI pour les anciens appelants, plus les champs normalisés.
      res.json({ ...out, choices: [{ message: { role: 'assistant', content: out.text } }] });
    } catch (err) {
      sendError(res, err);
    }
  };
}

export function registerAiRoutes(app: Express, deps: AiRouteDeps = buildRouteDeps()): AiRouteDeps {
  app.locals.aiDeps = deps;
  registerAccountRoutes(app);
  registerSkillRoutes(app);
  // Connecteurs MCP par compte (découverte / exécution d'outils, coffre chiffré).
  registerMcpRoutes(app);
  registerConnectorRoutes(app);

  app.post('/api/ai/run', async (req: Request, res: Response) => {
    let input: OrchestratorInput & { stream: boolean };
    try {
      input = parseRunBody(req.body);
    } catch (err) {
      return sendError(res, err);
    }
    // Clés transmises en en-tête (anciens clients) : prioritaires seulement si absentes du corps.
    const fromHeaders: Partial<Record<ProviderId, string>> = {};
    const hg = String(req.headers['x-gemini-api-key'] || '').trim();
    const ho = String(req.headers['x-openrouter-key'] || '').trim();
    if (hg) fromHeaders.gemini = hg;
    if (ho) fromHeaders.openrouter = ho;
    input.apiKeys = { ...fromHeaders, ...(input.apiKeys || {}) };
    await handleRun(req, res, deps, input);
  });

  // --- Alias @deprecated ---------------------------------------------------
  app.post('/api/stream/gemini', legacyStream('gemini'));
  app.post('/api/stream/openrouter', legacyStream('openrouter'));
  app.post('/api/stream/groq', legacyStream('groq'));
  app.post('/api/stream/mistral', legacyStream('mistral'));
  app.post('/api/stream/deepseek', legacyStream('deepseek'));
  app.post('/api/gemini/chat', legacyJson('gemini'));
  app.post('/api/openrouter/chat', legacyJson('openrouter'));
  app.post('/api/chat', legacyJson(null));
  app.post('/api/proxy/chat', legacyProxy());

  // Télémétrie de quota RÉELLE pour le cockpit (usage mesuré du jour, par fournisseur).
  // Aucun contenu utilisateur, aucune clé : compteurs agrégés du sujet appelant uniquement.
  app.get('/api/ai/quota-status', async (req: Request, res: Response) => {
    try {
      const subject = await quotaSubjectOf(req);
      await deps.quota.prime(subject, PROVIDERS.filter((p) => p !== 'fal'));
      const providers: Record<string, unknown> = {};
      for (const p of PROVIDERS) {
        if (p === 'fal') continue; // génération média : hors quotas de conversation
        const q = deps.quota.peek(subject, p);
        if ('reason' in q) {
          providers[p] = { allowed: false, reason: q.reason, message: q.message };
        } else {
          providers[p] = { allowed: true, remaining: q.remaining ?? null };
        }
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        generatedAt: new Date().toISOString(),
        quotaSource: deps.quota.quotaSourceFor(subject),
        providers,
      });
    } catch (err) {
      logServerError('[api/ai/quota]', err);
      res.status(500).json({ error: safeErrorMessage(err, 'Statut de quota indisponible.') });
    }
  });

  // Diagnostic ADMIN : une minuscule requête réelle par clé serveur configurée. Jamais de clé dans la réponse.
  app.get('/api/health/providers', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isServerAdminUser(req)) return res.status(403).json({ error: 'Réservé aux administrateurs.' });
    try {
      const { results, cached } = await probeAllProviders({ serverKeys: deps.serverKeys, fetchImpl: deps.fetchImpl, env: deps.env });
      const catalog = deps.freeCatalog;
      const orKey = deps.serverKeys.openrouter;
      const openrouterCreditUsd = catalog && orKey ? await catalog.creditRemainingUsd(orKey) : null;
      res.json({
        generatedAt: new Date().toISOString(),
        cached,
        openrouterCreditUsd,
        providers: results,
        summary: {
          ok: results.filter((r) => r.ok).length,
          failed: results.filter((r) => !r.ok).length,
          freeOk: results.filter((r) => r.ok && r.tier === 'free').map((r) => `${r.provider}/${r.model}`),
        },
      });
    } catch (err) {
      logServerError('[api/health/providers]', err);
      res.status(500).json({ error: safeErrorMessage(err, 'Sonde indisponible.') });
    }
  });

  // Diagnostic public : configuration uniquement. Aucun contenu utilisateur, aucune donnée personnelle,
  // aucune valeur de clé (seulement « configurée : oui/non »).
  app.get('/api/health/privacy', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    // Les clés serveur ne sont visibles (même en booléen) que de l'administrateur.
    const deps = aiDepsForRequest(req, req.app.locals.aiDeps as AiRouteDeps);
    res.json({
      policyVersion: 'ai-policy-1',
      zdrMode: readZdrMode(deps.env),
      paidProviders: paidProvidersFromEnv(deps.env),
      providerRetention: PROVIDER_RETENTION,
      quotaStore: deps.quota.storeKind,
      keysConfigured: Object.fromEntries(PROVIDERS.map((p) => [p, Boolean(deps.serverKeys[p])])),
      cloudflareAccountConfigured: isServerAdminUser(req) && Boolean(deps.cloudflareAccountId),
      generatedAt: new Date().toISOString(),
    });
  });
  return deps;
}

export { messagesToText };
