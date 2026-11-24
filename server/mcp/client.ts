/**
 * Client MCP (Model Context Protocol) — JSON-RPC 2.0 / Streamable HTTP.
 *
 * Supporte les réponses `application/json` ET `text/event-stream` (SSE).
 * Protocole : `initialize` -> `notifications/initialized` -> `tools/list` | `tools/call`.
 *
 * Sécurité (Zero Trust) : toute URL est validée par `validateMcpServerUrl` qui bloque
 * localhost, les IP privées RFC1918 (10.x, 172.16-31.x, 192.168.x), les IP de boucle
 * locale (127.x) et les IP de métadonnées cloud (169.254.169.254) — anti-SSRF strict.
 */

import { redactSecrets } from '../security/redact';
import { defaultPinnedFetch, isSafeUrl, resolvePublicAddresses, type HostLookup } from '../security/ssrf';
import { isLocalMcpAllowed } from '../runtime/mode';
import { isIP } from 'node:net';

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  /** Indications MCP (readOnlyHint, destructiveHint…) : servent à décider s'il faut une confirmation. */
  annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean };
}

export interface McpServerInfo {
  name?: string;
  version?: string;
  protocolVersion?: string;
}

export interface McpDiscoverResult {
  serverInfo: McpServerInfo;
  tools: McpToolDefinition[];
}

export interface McpToolCallResult {
  tool: string;
  content: unknown;
  isError: boolean;
  raw: unknown;
}

export class McpError extends Error {
  readonly code: string;
  readonly httpStatus?: number;
  constructor(message: string, code = 'MCP_ERROR', httpStatus?: number) {
    super(message);
    this.name = 'McpError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class McpSsrfError extends McpError {
  constructor(message: string) {
    super(message, 'MCP_SSRF_BLOCKED');
    this.name = 'McpSsrfError';
  }
}

const LOOPBACK_V4 = /^127\./;
const PRIVATE_10 = /^10\./;
const PRIVATE_192_168 = /^192\.168\./;
const PRIVATE_172 = /^172\.(1[6-9]|2\d|3[01])\./;
const LINK_LOCAL_METADATA = /^169\.254\./;
const ANY_V4 = /^0\.0\.0\.0$/;

function isBlockedIpv4(host: string): boolean {
  return (
    LOOPBACK_V4.test(host) ||
    PRIVATE_10.test(host) ||
    PRIVATE_192_168.test(host) ||
    PRIVATE_172.test(host) ||
    LINK_LOCAL_METADATA.test(host) ||
    ANY_V4.test(host) ||
    host === '255.255.255.255'
  );
}

function ipv4FromInt(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) return null;
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function isBlockedIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === '::1' || h === '::' || h === '0:0:0:0:0:0:0:0' || h === '0:0:0:0:0:0:0:1') return true;
  // IPv4-mapped (::ffff:127.0.0.1, ::ffff:10.0.0.1, ...)
  const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedIpv4(mapped[1]);
  // Unique-local fc00::/7, link-local fe80::/10
  if (/^f[cd]/.test(h) || /^fe[89ab]/.test(h)) return true;
  return false;
}

/**
 * Vérifie si un hôte est « local » (localhost, 127.x, .local, .internal, IP privée…).
 */
function isLocalHost(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost') || host === 'localhost.localdomain') return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (isBlockedIpv4(host) || isBlockedIpv6(host)) return true;
  if (/^\d+$/.test(host)) {
    const asV4 = ipv4FromInt(Number(host));
    if (asV4 && isBlockedIpv4(asV4)) return true;
  }
  const hex = host.match(/^0x([0-9a-f]+)$/i);
  if (hex) {
    const asV4 = ipv4FromInt(parseInt(hex[1], 16));
    if (asV4 && isBlockedIpv4(asV4)) return true;
  }
  return false;
}

/**
 * Valide une URL de serveur MCP et bloque toute destination SSRF.
 * Quand `NEXUS_ALLOW_LOCAL_MCP=1`, les hôtes locaux (localhost, 127.x, 192.168.x) sont autorisés.
 * Les IP de métadonnées cloud (169.254.x) restent TOUJOURS bloquées.
 * Retourne l'URL normalisée ou lève `McpSsrfError`.
 */
export function validateMcpServerUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new McpSsrfError('URL du serveur MCP requise.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new McpSsrfError(`URL du serveur MCP invalide : ${trimmed.slice(0, 120)}`);
  }
  if (parsed.username || parsed.password) throw new McpSsrfError('Les identifiants dans l’URL MCP sont interdits.');
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new McpSsrfError(`Protocole interdit (${parsed.protocol}) : seuls http(s) sont autorisés.`);
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isLocalHost(host)) {
    // Bloque TOUJOURS les IP de métadonnées cloud (169.254.x) même en mode local.
    if (LINK_LOCAL_METADATA.test(host) || host === '169.254.169.254') {
      throw new McpSsrfError(`Adresse de métadonnées cloud interdite : ${host}`);
    }
    // Bypass sécurisé : autorisé uniquement si NEXUS_ALLOW_LOCAL_MCP=1.
    if (!isLocalMcpAllowed()) {
      throw new McpSsrfError(
        `Hôte local/privé interdit : ${host}. Pour autoriser les serveurs MCP locaux, définissez NEXUS_ALLOW_LOCAL_MCP=1.`,
      );
    }
  } else {
    // Hôte non-local : validation stricte anti-SSRF classique.
    if (!isSafeUrl(parsed.toString())) {
      throw new McpSsrfError('Adresse MCP non sécurisée ou privée interdite.');
    }
  }
  return parsed.toString();
}

export const MCP_PROTOCOL_VERSION = '2025-03-26';
const DEFAULT_TIMEOUT_MS = 20_000;
/** Garde-fou pagination tools/list : assez pour des centaines d'outils, borne les serveurs fautifs. */
const MAX_TOOL_PAGES = 50;

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

function parseSsePayload(rawBody: string): JsonRpcResponse[] {
  const out: JsonRpcResponse[] = [];
  for (const line of rawBody.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      out.push(JSON.parse(payload) as JsonRpcResponse);
    } catch {
      // Événement SSE non JSON : ignoré (ex: ping, event: message)
    }
  }
  return out;
}

function parseJsonRpcPayload(rawBody: string, contentType: string): JsonRpcResponse[] {
  if (contentType.includes('text/event-stream')) {
    return parseSsePayload(rawBody);
  }
  const trimmed = rawBody.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed as JsonRpcResponse[];
    return [parsed as JsonRpcResponse];
  } catch {
    // Certains serveurs renvoient du SSE sans content-type explicite.
    return parseSsePayload(rawBody);
  }
}

// Les flux SSE peuvent rester ouverts après la réponse JSON-RPC. Lire les
// événements progressivement et libérer la connexion dès que notre id arrive.
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
async function readMcpResponse(res: Response, id: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const sse = res.ok && (res.headers.get('content-type') || '').includes('text/event-stream');
  let raw = '';
  let pending = '';
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new McpError('Réponse MCP trop volumineuse.', 'MCP_INVALID_RESPONSE');
      const chunk = decoder.decode(value, { stream: true });
      raw += chunk;
      if (sse) {
        pending += chunk;
        let boundary: RegExpExecArray | null;
        while ((boundary = /\r?\n\r?\n|\r\r/.exec(pending))) {
          const event = pending.slice(0, boundary.index);
          pending = pending.slice(boundary.index + boundary[0].length);
          const data = event.split(/\r\n|\r|\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, '')).join('\n');
          try {
            const message = JSON.parse(data) as JsonRpcResponse;
            if (message?.jsonrpc === '2.0' && message.id === id && (message.result !== undefined || message.error !== undefined)) {
              return `data: ${JSON.stringify(message)}\n\n`;
            }
          } catch { /* ping ou autre événement */ }
        }
      }
    }
    return raw + decoder.decode();
  } finally {
    // Ne pas attendre un serveur qui ne termine jamais son flux.
    void reader.cancel().catch(() => {});
  }
}

interface McpTransportOptions {
  url: string;
  authToken?: string;
  fetchImpl?: typeof fetch;
  lookup?: HostLookup;
  timeoutMs?: number;
  sessionId?: string;
  /** Version négociée à l'initialize ; portée par l'en-tête MCP-Protocol-Version des requêtes suivantes. */
  protocolVersion?: string;
}

interface McpTransportOutcome {
  response: JsonRpcResponse | null;
  sessionId?: string;
}

let rpcIdCounter = 1;

async function postMcpWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  payload: string,
  fetchImpl: typeof fetch | undefined,
  signal: AbortSignal,
  lookup?: HostLookup
): Promise<Response> {
  let currentUrl = validateMcpServerUrl(initialUrl);
  const initialOrigin = new URL(currentUrl).origin;
  const currentHeaders = { ...headers };
  for (let hop = 0; hop <= 3; hop++) {
    // Les tests peuvent injecter un transport ; en production, épingler l'adresse
    // DNS validée à chaque saut pour empêcher le DNS rebinding et les SSRF.
    let addresses: string[] = [];
    if (!fetchImpl || lookup) {
      try { addresses = await resolvePublicAddresses(new URL(currentUrl).hostname, lookup); }
      catch { throw new McpSsrfError('Résolution DNS MCP impossible ou adresse privée refusée.'); }
    }
    const init: RequestInit = { method: 'POST', headers: currentHeaders, body: payload, redirect: 'manual', signal };
    const res = fetchImpl
      ? await fetchImpl(currentUrl, init)
      : await defaultPinnedFetch(currentUrl, init, { address: addresses[0], family: isIP(addresses[0]) === 6 ? 6 : 4 });
    if (res.status !== 301 && res.status !== 302 && res.status !== 303 && res.status !== 307 && res.status !== 308) {
      return res;
    }
    if (hop === 3) {
      throw new McpError('Trop de redirections HTTP depuis le serveur MCP.', 'MCP_HTTP_ERROR', res.status);
    }
    const loc = res.headers?.get?.('location') || '';
    if (!loc) return res;
    const nextUrl = validateMcpServerUrl(new URL(loc, currentUrl).toString());
    if (new URL(nextUrl).origin !== initialOrigin) {
      // Le corps peut contenir des arguments privés : ne pas le transmettre ailleurs.
      void res.body?.cancel().catch(() => {});
      throw new McpError('Redirection MCP vers une autre origine refusée.', 'MCP_HTTP_ERROR', res.status);
    }
    void res.body?.cancel().catch(() => {});
    currentUrl = nextUrl;
  }
  throw new McpError('Redirection MCP invalide.', 'MCP_HTTP_ERROR');
}

async function rpcCall(
  method: string,
  params: Record<string, unknown> | undefined,
  opts: McpTransportOptions
): Promise<McpTransportOutcome> {
  const url = validateMcpServerUrl(opts.url);
  const fetchImpl = opts.fetchImpl;
  const id = rpcIdCounter++;
  const body: Record<string, unknown> = { jsonrpc: '2.0', id, method };
  if (params !== undefined) body.params = params;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  // Spec MCP « Protocol Version Header » : la version se négocie dans le corps d'initialize ;
  // l'en-tête MCP-Protocol-Version ne porte que sur les requêtes SUIVANTES, avec la version négociée.
  if (method !== 'initialize') {
    headers['MCP-Protocol-Version'] = opts.protocolVersion || MCP_PROTOCOL_VERSION;
  }
  const token = (opts.authToken || '').trim();
  if (token) {
    headers.Authorization = token.toLowerCase().startsWith('bearer ') ? token : `Bearer ${token}`;
  }
  if (opts.sessionId) headers['Mcp-Session-Id'] = opts.sessionId;

  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  let rawBody: string;
  try {
    res = await postMcpWithSafeRedirects(url, headers, JSON.stringify(body), fetchImpl, controller.signal, opts.lookup);
    // Le délai couvre aussi la lecture du corps : un serveur qui renvoie les en-têtes
    // puis bloque le corps ne doit pas geler l'appel indéfiniment.
    rawBody = await readMcpResponse(res, id);
  } catch (err: any) {
    if (err instanceof McpSsrfError || err instanceof McpError) throw err;
    throw new McpError(
      `Impossible de joindre le serveur MCP (${err?.name === 'AbortError' ? 'délai dépassé' : err?.message || 'erreur réseau'}).`,
      'MCP_UNREACHABLE'
    );
  } finally {
    clearTimeout(timer);
  }

  const sessionId = res.headers?.get?.('mcp-session-id') || opts.sessionId;
  if (!res.ok) {
    const safeExcerpt = redactSecrets(rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180), token ? [token] : []);
    throw new McpError(
      `Le serveur MCP a répondu HTTP ${res.status}${safeExcerpt ? ` : ${safeExcerpt}` : ''}`,
      res.status === 401 || res.status === 403 ? 'MCP_AUTH_REQUIRED' : 'MCP_HTTP_ERROR',
      res.status
    );
  }

  const messages = parseJsonRpcPayload(rawBody, res.headers?.get?.('content-type') || '');
  const matched = messages.find((m) => m && m.jsonrpc === '2.0' && m.id === id && (m.result !== undefined || m.error !== undefined)) || null;
  if (!matched) throw new McpError(`Réponse MCP invalide ou sans réponse à ${method}. Vérifiez l’adresse du serveur.`, 'MCP_INVALID_RESPONSE');

  if (matched?.error) {
    throw new McpError(
      `Erreur JSON-RPC du serveur MCP (${matched.error.code ?? 'n/a'}) : ${redactSecrets(matched.error.message || 'erreur inconnue', token ? [token] : [])}`,
      'MCP_RPC_ERROR'
    );
  }
  return { response: matched, sessionId };
}

async function rpcNotify(
  method: string,
  params: Record<string, unknown> | undefined,
  opts: McpTransportOptions
): Promise<void> {
  const url = validateMcpServerUrl(opts.url);
  const fetchImpl = opts.fetchImpl;
  const body: Record<string, unknown> = { jsonrpc: '2.0', method };
  if (params !== undefined) body.params = params;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': opts.protocolVersion || MCP_PROTOCOL_VERSION,
  };
  const token = (opts.authToken || '').trim();
  if (token) {
    headers.Authorization = token.toLowerCase().startsWith('bearer ') ? token : `Bearer ${token}`;
  }
  if (opts.sessionId) headers['Mcp-Session-Id'] = opts.sessionId;
  // Notification bornée dans le temps : sans délai, un serveur muet gelait la découverte.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS);
  try {
    const res = await postMcpWithSafeRedirects(url, headers, JSON.stringify(body), fetchImpl, controller.signal, opts.lookup);
    void res.body?.cancel().catch(() => {});
  } catch {
    // Notification best-effort : l'initialisation reste valide côté client.
  } finally {
    clearTimeout(timer);
  }
}

/** Handshake MCP (`initialize`) et ouverture de session. */
async function initializeSession(opts: McpTransportOptions): Promise<{
  serverInfo: McpServerInfo;
  sessionId?: string;
  protocolVersion: string;
}> {
  const init = await rpcCall(
    'initialize',
    {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'Nexus-III', version: '1.0.0' },
    },
    opts
  );
  const result = (init.response?.result || {}) as {
    serverInfo?: McpServerInfo;
    protocolVersion?: string;
  };
  if (!result || typeof result !== 'object' || !result.protocolVersion || !result.serverInfo) {
    throw new McpError('Réponse initialize MCP invalide.', 'MCP_INVALID_RESPONSE');
  }
  // Le serveur peut négocié une autre version que celle demandée : on la retient pour la session.
  const negotiated =
    typeof result.protocolVersion === 'string' && result.protocolVersion.trim()
      ? result.protocolVersion.trim()
      : MCP_PROTOCOL_VERSION;
  await rpcNotify('notifications/initialized', undefined, { ...opts, sessionId: init.sessionId, protocolVersion: negotiated });
  return {
    serverInfo: {
      name: result.serverInfo?.name,
      version: result.serverInfo?.version,
      protocolVersion: negotiated,
    },
    sessionId: init.sessionId,
    protocolVersion: negotiated,
  };
}

function normalizeTools(rawTools: unknown): McpToolDefinition[] {
  if (!Array.isArray(rawTools)) return [];
  const tools: McpToolDefinition[] = [];
  for (const raw of rawTools) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as { name?: unknown; description?: unknown; inputSchema?: unknown; annotations?: unknown };
    const an = t.annotations && typeof t.annotations === 'object' ? (t.annotations as Record<string, unknown>) : null;
    if (typeof t.name !== 'string' || !t.name.trim()) continue;
    tools.push({
      name: t.name.trim(),
      description: typeof t.description === 'string' ? t.description : undefined,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === 'object'
          ? (t.inputSchema as Record<string, unknown>)
          : undefined,
      annotations: an
        ? {
            title: typeof an.title === 'string' ? an.title.slice(0, 120) : undefined,
            readOnlyHint: typeof an.readOnlyHint === 'boolean' ? an.readOnlyHint : undefined,
            destructiveHint: typeof an.destructiveHint === 'boolean' ? an.destructiveHint : undefined,
          }
        : undefined,
    });
  }
  return tools;
}

/**
 * Découvre un serveur MCP : `initialize` puis `tools/list` (`discoverMcpServer`).
 */
export async function discoverMcpServer(opts: {
  url: string;
  authToken?: string;
  fetchImpl?: typeof fetch;
  lookup?: HostLookup;
  timeoutMs?: number;
}): Promise<McpDiscoverResult> {
  const base: McpTransportOptions = {
    url: opts.url,
    authToken: opts.authToken,
    fetchImpl: opts.fetchImpl,
    lookup: opts.lookup,
    timeoutMs: opts.timeoutMs,
  };
  const { serverInfo, sessionId, protocolVersion } = await initializeSession(base);
  // Pagination MCP (tools/list) : le serveur peut découper la liste en pages (nextCursor).
  // On suit le curseur jusqu'à épuisement — sinon seuls les outils de la 1re page étaient
  // découverts (GitHub, Jira… paginent). Garde anti-boucle sur curseurs répétés.
  const tools: McpToolDefinition[] = [];
  const seenNames = new Set<string>();
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page++) {
    const params: Record<string, unknown> = {};
    if (cursor !== undefined) params.cursor = cursor;
    const list = await rpcCall('tools/list', params, { ...base, sessionId, protocolVersion });
    const result = (list.response?.result || {}) as { tools?: unknown; nextCursor?: unknown };
    if (!Array.isArray(result.tools)) throw new McpError('Liste des outils MCP invalide.', 'MCP_INVALID_RESPONSE');
    for (const t of normalizeTools(result.tools)) {
      if (!seenNames.has(t.name)) {
        seenNames.add(t.name);
        tools.push(t);
      }
    }
    const next = typeof result.nextCursor === 'string' ? result.nextCursor : undefined;
    if (next === undefined || seenCursors.has(next)) break;
    seenCursors.add(next);
    cursor = next;
  }
  return { serverInfo, tools };
}

/**
 * Exécute un outil MCP (`tools/call`) après handshake `initialize`.
 */
export async function callMcpTool(opts: {
  url: string;
  authToken?: string;
  tool: string;
  args?: Record<string, unknown>;
  fetchImpl?: typeof fetch;
  lookup?: HostLookup;
  timeoutMs?: number;
}): Promise<McpToolCallResult> {
  const toolName = String(opts.tool || '').trim();
  if (!toolName) {
    throw new McpError('Nom d’outil MCP requis.', 'MCP_INVALID_TOOL');
  }
  const base: McpTransportOptions = {
    url: opts.url,
    authToken: opts.authToken,
    fetchImpl: opts.fetchImpl,
    lookup: opts.lookup,
    timeoutMs: opts.timeoutMs,
  };
  const { sessionId, protocolVersion } = await initializeSession(base);
  const call = await rpcCall(
    'tools/call',
    { name: toolName, arguments: opts.args && typeof opts.args === 'object' ? opts.args : {} },
    { ...base, sessionId, protocolVersion }
  );
  if (!call.response?.result || typeof call.response.result !== 'object' || Array.isArray(call.response.result)) {
    throw new McpError('Résultat d’outil MCP invalide.', 'MCP_INVALID_RESPONSE');
  }
  const result = call.response.result as { content?: unknown; isError?: unknown };
  return {
    tool: toolName,
    content: result.content ?? call.response?.result ?? null,
    isError: result.isError === true,
    raw: call.response?.result ?? null,
  };
}
