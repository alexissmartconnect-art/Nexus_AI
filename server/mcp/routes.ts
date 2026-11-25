/**
 * Routes MCP liées au coffre serveur chiffré du compte (`server/account/store.ts`).
 *
 * - `GET  /api/mcp/servers`  : liste les serveurs MCP du compte (jetons masqués).
 * - `POST /api/mcp/discover` : teste le serveur MCP (`initialize` + `tools/list`) et
 *   sauvegarde la configuration + le jeton + les outils découverts dans
 *   `settings.mcpServers` du coffre serveur du compte (`saveAccountState`).
 * - `POST /api/mcp/call`     : exécute un outil MCP (`tools/call`) en résolvant
 *   automatiquement l'URL et le `authToken` enregistrés dans le coffre utilisateur.
 *
 * Toutes les routes exigent un compte authentifié (401 sinon). Protection anti-SSRF
 * stricte via `validateMcpServerUrl` (aucun localhost / IP privée / métadonnées).
 */
import type { Express, Request, Response } from 'express';
import {
  resolveAuthenticatedUid,
  getAccountState,
  saveAccountState,
  sendVaultError,
} from '../account/store';
import {
  callMcpTool,
  discoverMcpServer,
  validateMcpServerUrl,
  McpError,
  McpSsrfError,
  type McpToolDefinition,
} from './client';
import { assertHostResolvesPublic, type HostLookup } from '../security/ssrf';
import { MCP_PRESETS, findPreset, isReadOnlyTool, type McpAuthKind } from './presets';
import { buildAuthorizeUrl, discoverAuthServer, exchangeCode, makeBrowserNonce, pkcePair, putPending, refreshTokens, registerClient, takePending, type OAuthClientInfo } from './oauth';
import { isProductionMode, isLocalMcpAllowed } from '../runtime/mode';

const MCP_OAUTH_COOKIE = 'mcp_oauth_nonce';

function readCookieValue(req: Request, name: string): string | null {
  const raw = req.headers?.cookie;
  if (typeof raw !== 'string' || !raw) return null;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export interface McpServerRecord {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  presetId?: string;
  /** Jeton d'accès personnel — stocké chiffré côté serveur, jamais renvoyé en clair. */
  authToken?: string;
  tools?: McpToolDefinition[];
  /** Liste blanche d'outils autorisés (absent = tous les outils découverts). */
  allowedTools?: string[];
  discoveredAt?: number;
  createdAt?: number;
  updatedAt?: number;
  authKind?: McpAuthKind;
  /** OAuth : jeton de rafraîchissement + client enregistré (jamais renvoyés au navigateur). */
  refreshToken?: string;
  expiresAt?: number;
  oauthClient?: OAuthClientInfo;
  /** État lisible : ok = connecté, reconnect = à reconnecter, error = erreur. */
  status?: McpStatus;
  statusDetail?: string;
  checkedAt?: number;
}

export type McpStatus = 'ok' | 'reconnect' | 'error';

export type McpPublicServerRecord = Omit<McpServerRecord, 'authToken' | 'refreshToken' | 'oauthClient' | 'tools'> & {
  hasAuthToken: boolean;
  tools: Array<McpToolDefinition & { readOnly: boolean }>;
};

function sanitizeServerRecord(raw: unknown): McpServerRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const url = typeof r.url === 'string' ? r.url.trim() : '';
  if (!url) return null;
  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.trim()
      : `mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const name =
    typeof r.name === 'string' && r.name.trim()
      ? r.name.trim().slice(0, 120)
      : id;
  return {
    id,
    name,
    url,
    enabled: r.enabled !== false,
    presetId: typeof r.presetId === 'string' ? r.presetId : undefined,
    authToken: typeof r.authToken === 'string' && r.authToken.trim() ? r.authToken.trim() : undefined,
    tools: Array.isArray(r.tools) ? (r.tools as McpToolDefinition[]) : [],
    allowedTools: Array.isArray(r.allowedTools) ? (r.allowedTools as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 200) : undefined,
    discoveredAt: typeof r.discoveredAt === 'number' ? r.discoveredAt : undefined,
    createdAt: typeof r.createdAt === 'number' ? r.createdAt : undefined,
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : undefined,
    authKind: r.authKind === 'oauth' || r.authKind === 'token' || r.authKind === 'none' ? r.authKind : undefined,
    refreshToken: typeof r.refreshToken === 'string' && r.refreshToken ? r.refreshToken : undefined,
    expiresAt: typeof r.expiresAt === 'number' ? r.expiresAt : undefined,
    oauthClient: r.oauthClient && typeof r.oauthClient === 'object' && typeof (r.oauthClient as any).clientId === 'string' ? (r.oauthClient as OAuthClientInfo) : undefined,
    status: r.status === 'ok' || r.status === 'reconnect' || r.status === 'error' ? r.status : undefined,
    statusDetail: typeof r.statusDetail === 'string' ? r.statusDetail.slice(0, 300) : undefined,
    checkedAt: typeof r.checkedAt === 'number' ? r.checkedAt : undefined,
  };
}

export function toPublicRecord(record: McpServerRecord): McpPublicServerRecord {
  const { authToken, refreshToken: _r, oauthClient: _c, tools, ...rest } = record;
  return {
    ...rest,
    hasAuthToken: Boolean(authToken && authToken.trim()),
    tools: (tools || []).map((t) => ({ ...t, readOnly: isReadOnlyTool(t) })),
  };
}

/** Message d’action concret pour un hôte local. Deux cas réels :
 * 1) LM Studio / Bionic : c’est un HÔTE MCP (client), il n’expose AUCUN serveur MCP —
 *    une adresse http://localhost:<port>/mcp ne répondra jamais. L’IA locale du chat Nexus
 *    passe par le serveur LM Studio (Settings → Local server, port 1234), pas par un connecteur.
 * 2) Un vrai serveur MCP local lancé par l’utilisateur : c’est l’adresse qui est fausse (port ou chemin). */
function localMcpHint(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let host = '';
  let port = '';
  try { const u = new URL(url); host = u.hostname.toLowerCase(); port = u.port; } catch { return undefined; }
  const isLocal =
    host === 'localhost' || host.endsWith('.localhost') || host === 'localhost.localdomain' ||
    /^127\./.test(host) || host === '[::1]' || host === '::1';
  if (!isLocal) return undefined;
  return `L’application locale répond mais ne sert pas MCP sur cette adresse. Si c’est LM Studio / Bionic : il n’expose aucun serveur MCP (il est un hôte MCP) — une adresse http://localhost:${port || '<port>'}/mcp ne fonctionnera jamais ; l’IA locale du chat Nexus passe par le serveur LM Studio (Settings → Local server, port 1234), pas par un connecteur. Si c’est votre propre serveur MCP : vérifiez le port et le chemin (ex. /mcp).`;
}

/** Traduit une erreur technique en état + phrase simple.
 * `url` (optionnel) : s’il pointe vers un hôte local (LM Studio), la phrase devient actionnable. */
export function describeMcpError(err: unknown, url?: string): { status: McpStatus; detail: string } {
  if (err instanceof McpSsrfError) return { status: 'error', detail: 'Adresse refusée : les serveurs locaux ou privés ne sont pas autorisés.' };
  if (err instanceof McpError) {
    const lm = localMcpHint(url);
    if (err.code === 'MCP_AUTH_REQUIRED') return { status: 'reconnect', detail: 'La connexion a expiré ou le jeton a été refusé. Cliquez sur « Reconnecter ».' };
    if (err.code === 'MCP_UNREACHABLE') return { status: 'error', detail: lm || 'Le service ne répond pas pour le moment. Réessayez dans quelques minutes.' };
    if (err.code === 'MCP_HTTP_ERROR') return { status: 'error', detail: `Le service a renvoyé une erreur (HTTP ${err.httpStatus ?? '?'}). Vérifiez l’adresse ou réessayez plus tard.` };
    if (err.code === 'MCP_RPC_ERROR' || err.code === 'MCP_INVALID_RESPONSE') {
      return { status: 'error', detail: lm || 'Le service a répondu, mais pas comme un serveur MCP. Vérifiez l’adresse.' };
    }
    return { status: 'error', detail: err.message.slice(0, 200) };
  }
  return { status: 'error', detail: 'Erreur inattendue. Réessayez.' };
}

function readMcpServers(uid: string): McpServerRecord[] {
  const settings = getAccountState(uid).settings || {};
  const raw = Array.isArray(settings.mcpServers) ? settings.mcpServers : [];
  return raw.map(sanitizeServerRecord).filter((x): x is McpServerRecord => x !== null);
}

function writeMcpServers(uid: string, servers: McpServerRecord[]): McpServerRecord[] {
  saveAccountState(uid, { settings: { mcpServers: servers }, trustedMcpWrite: true });
  return servers;
}

function resolveMcpFetch(req: Request): typeof fetch | undefined {
  // Le fetch IA par défaut est globalThis.fetch : l'utiliser ici contournerait
  // l'épinglage DNS MCP. Seul le transport explicitement injecté pour les tests le remplace.
  const injected = req.app.locals.mcpFetchImpl as typeof fetch | undefined;
  return typeof injected === 'function' ? injected : undefined;
}

/** Anti-SSRF côté DNS : le nom d'hôte ne doit résoudre que vers des IP publiques.
 * Exemption : les hôtes locaux (localhost, 127.x) sont autorisés si NEXUS_ALLOW_LOCAL_MCP=1.
 * Les IP de métadonnées cloud (169.254.x) restent TOUJOURS bloquées. */
async function assertPublicDns(req: Request, url: string): Promise<void> {
  const host = new URL(url).hostname.toLowerCase();
  const isLocal =
    host === 'localhost' || host.endsWith('.localhost') || host === 'localhost.localdomain' ||
    host.endsWith('.local') || host.endsWith('.internal') ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '[::1]' || host === '::1';
  if (isLocal) {
    // Bloque toujours les IP de métadonnées cloud.
    if (/^169\.254\./.test(host)) {
      throw new McpSsrfError(`Adresse de métadonnées cloud interdite : ${host}`);
    }
    if (!isLocalMcpAllowed()) {
      throw new McpSsrfError(
        `Hôte local/privé interdit : ${host}. Pour autoriser les serveurs MCP locaux, définissez NEXUS_ALLOW_LOCAL_MCP=1.`,
      );
    }
    // Autorisé : on skip le check DNS public.
    return;
  }
  const lookup = req.app.locals.mcpLookup as HostLookup | undefined;
  try {
    await assertHostResolvesPublic(host, lookup);
  } catch (err) {
    throw new McpSsrfError(`Le serveur MCP résout vers une adresse privée ou introuvable (${(err as Error)?.message || 'DNS'}).`);
  }
}

/** Un outil n'est appelable que s'il a été découvert ET figure dans la liste blanche. */
export function isToolAllowed(record: McpServerRecord, tool: string): boolean {
  const known = (record.tools || []).some((t) => t.name === tool);
  if (!known) return false;
  return !record.allowedTools || record.allowedTools.includes(tool);
}

function sendMcpError(res: Response, err: unknown, url?: string): void {
  if (err instanceof McpSsrfError) {
    res.status(400).json({ ok: false, code: err.code, error: err.message, ...describeMcpError(err, url) });
    return;
  }
  if (err instanceof McpError) {
    res.status(502).json({ ok: false, code: err.code, error: err.message, ...describeMcpError(err, url) });
    return;
  }
  const message = err instanceof Error ? err.message : 'Erreur interne du connecteur MCP.';
  res.status(500).json({ ok: false, error: message });
}

export function registerMcpRoutes(app: Express): void {
  app.get('/api/mcp/servers', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    let servers;
    try {
      servers = readMcpServers(uid).map(toPublicRecord);
    } catch (err) {
      sendVaultError(res, err);
      return;
    }
    res.json({ ok: true, uid, servers, presets: MCP_PRESETS });
  });

  app.post('/api/mcp/discover', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    let url: string;
    try {
      url = validateMcpServerUrl(String(body.url || ''));
    } catch (err) {
      sendMcpError(res, err);
      return;
    }
    const suppliedToken = typeof body.authToken === 'string' ? body.authToken.trim() : '';
    let existing: McpServerRecord[];
    try { existing = readMcpServers(uid); } catch (err) { sendVaultError(res, err); return; }
    const requestedId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
    const byId = existing.find((s) => s.id === requestedId);
    if (byId && byId.url !== url) {
      res.status(400).json({ ok: false, error: 'L’adresse ne correspond pas au connecteur enregistré. Ajoutez un nouveau connecteur.' });
      return;
    }
    const previous = byId || existing.find((s) => s.url === url);
    let authToken = suppliedToken;
    try {
      if (!authToken && previous) authToken = (await freshToken(req, uid, previous)) || '';
    } catch (err) { sendMcpError(res, err, url); return; }
    const fetchImpl = resolveMcpFetch(req);
    try {
      await assertPublicDns(req, url);
    } catch (err) {
      sendMcpError(res, err, url);
      return;
    }

    let discovered: Awaited<ReturnType<typeof discoverMcpServer>>;
    try {
      discovered = await discoverMcpServer({ url, authToken, fetchImpl, lookup: req.app.locals.mcpLookup });
    } catch (err) {
      sendMcpError(res, err, url);
      return;
    }

    const now = Date.now();
    if (!suppliedToken && previous?.authKind === 'oauth') {
      try { existing = readMcpServers(uid); } catch (err) { sendVaultError(res, err); return; }
    }
    const current = existing.find((s) => s.id === previous?.id) || previous;
    const record: McpServerRecord = {
      id: previous?.id || requestedId || `mcp_${now}_${Math.random().toString(36).slice(2, 8)}`,
      name:
        (typeof body.name === 'string' && body.name.trim()) ||
        previous?.name ||
        discovered.serverInfo.name ||
        'Serveur MCP',
      url,
      enabled: previous?.enabled !== false && body.enabled !== false,
      presetId: typeof body.presetId === 'string' ? body.presetId : previous?.presetId,
      // Le jeton n'est remplacé que s'il est fourni (sinon on conserve l'existant du coffre).
      authToken: authToken || previous?.authToken,
      tools: discovered.tools,
      allowedTools: Array.isArray(body.allowedTools)
        ? (body.allowedTools as unknown[]).filter((x): x is string => typeof x === 'string' && discovered.tools.some((t) => t.name === x))
        : previous?.allowedTools?.filter((x) => discovered.tools.some((t) => t.name === x)),
      discoveredAt: now,
      createdAt: previous?.createdAt || now,
      updatedAt: now,
      authKind: suppliedToken ? 'token' : previous?.authKind || (previous?.authToken ? 'token' : 'none'),
      // Un nouveau jeton collé remplace une ancienne connexion OAuth.
      refreshToken: suppliedToken ? undefined : current?.refreshToken,
      expiresAt: suppliedToken ? undefined : current?.expiresAt,
      oauthClient: suppliedToken ? undefined : current?.oauthClient,
      status: 'ok',
      statusDetail: `Connecté · ${discovered.tools.length} outil(s) disponible(s).`,
      checkedAt: now,
    };
    const next = existing.some((s) => s.id === record.id)
      ? existing.map((s) => (s.id === record.id ? record : s))
      : [...existing, record];
    try {
      writeMcpServers(uid, next);
    } catch (err) {
      sendVaultError(res, err);
      return;
    }

    res.json({
      ok: true,
      uid,
      server: toPublicRecord(record),
      tools: toPublicRecord(record).tools,
      serverInfo: discovered.serverInfo,
    });
  });

  app.post('/api/mcp/call', async (req: Request, res: Response) => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const serverId = typeof body.serverId === 'string' ? body.serverId.trim() : '';
    const tool = typeof body.tool === 'string' ? body.tool.trim() : '';
    if (!tool) {
      res.status(400).json({ ok: false, error: 'Champ "tool" requis.' });
      return;
    }
    const args =
      body.arguments && typeof body.arguments === 'object' && !Array.isArray(body.arguments)
        ? (body.arguments as Record<string, unknown>)
        : body.args && typeof body.args === 'object' && !Array.isArray(body.args)
        ? (body.args as Record<string, unknown>)
        : {};

    // Résolution automatique de l'URL et du jeton depuis le coffre du compte.
    let servers: McpServerRecord[];
    try {
      servers = readMcpServers(uid);
    } catch (err) {
      sendVaultError(res, err);
      return;
    }
    const resolved =
      (serverId ? servers.find((s) => s.id === serverId) : undefined) ||
      (typeof body.url === 'string' && body.url.trim()
        ? servers.find((s) => s.url === String(body.url).trim())
        : undefined);
    if (!resolved && serverId) {
      res.status(404).json({ ok: false, error: `Serveur MCP introuvable dans le coffre du compte (${serverId}).` });
      return;
    }

    let url: string;
    let authToken: string;
    if (resolved) {
      if (resolved.enabled === false) {
        res.status(403).json({ ok: false, code: 'MCP_SERVER_DISABLED', error: `Le connecteur « ${resolved.name} » est en pause.` });
        return;
      }
      if (!isToolAllowed(resolved, tool)) {
        res.status(403).json({ ok: false, code: 'MCP_TOOL_NOT_ALLOWED', error: `Outil « ${tool} » non autorisé pour ce serveur (liste blanche).` });
        return;
      }
      const def = (resolved.tools || []).find((t) => t.name === tool)!;
      if (!isReadOnlyTool(def) && body.confirmed !== true) {
        res.status(409).json({ ok: false, code: 'MCP_CONFIRM_REQUIRED', error: `L’outil « ${tool} » peut modifier vos données : confirmation requise.` });
        return;
      }
      url = resolved.url;
      try {
        authToken = (await freshToken(req, uid, resolved)) || '';
      } catch (err) {
        markStatus(uid, resolved.id, describeMcpError(err, url));
        sendMcpError(res, err, url);
        return;
      }
    } else {
      if (body.confirmed !== true) {
        res.status(409).json({ ok: false, code: 'MCP_CONFIRM_REQUIRED', error: 'Appel à un serveur non enregistré : confirmation requise.' });
        return;
      }
      // Appel direct (sans configuration enregistrée) : URL + jeton fournis par le corps.
      try {
        url = validateMcpServerUrl(String(body.url || ''));
      } catch (err) {
        sendMcpError(res, err, url);
        return;
      }
      authToken = typeof body.authToken === 'string' ? body.authToken.trim() : '';
    }

    const fetchImpl = resolveMcpFetch(req);
    try {
      await assertPublicDns(req, url);
      const result = await callMcpTool({ url, authToken, tool, args, fetchImpl, lookup: req.app.locals.mcpLookup });
      res.json({
        ok: !result.isError,
        uid,
        serverId: resolved?.id,
        tool: result.tool,
        content: result.content,
        isError: result.isError,
        result: result.raw,
      });
    } catch (err) {
      if (resolved && err instanceof McpError && err.code === 'MCP_AUTH_REQUIRED') markStatus(uid, resolved.id, describeMcpError(err, url));
      sendMcpError(res, err, url);
    }
  });

  // ---- Catalogue 1 clic (source unique pour l'interface) ----
  app.get('/api/mcp/presets', (_req: Request, res: Response) => {
    res.json({ ok: true, presets: MCP_PRESETS });
  });

  const requireUid = async (req: Request, res: Response): Promise<string | null> => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) res.status(401).json({ ok: false, error: 'Connectez-vous pour gérer vos connecteurs.' });
    return uid;
  };
  const findOwned = (uid: string, id: string, res: Response): McpServerRecord | null => {
    let list: McpServerRecord[];
    try {
      list = readMcpServers(uid);
    } catch (err) {
      sendVaultError(res, err);
      return null;
    }
    const rec = list.find((s) => s.id === id);
    if (!rec) res.status(404).json({ ok: false, error: 'Connecteur introuvable.' });
    return rec || null;
  };

  // ---- Tester la connexion ----
  app.post('/api/mcp/servers/:id/test', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const rec = findOwned(uid, String(req.params.id), res);
    if (!rec) return;
    const started = Date.now();
    try {
      await assertPublicDns(req, rec.url);
      const token = await freshToken(req, uid, rec);
      const d = await discoverMcpServer({ url: rec.url, authToken: token, fetchImpl: resolveMcpFetch(req), lookup: req.app.locals.mcpLookup });
      const latest = readMcpServers(uid).find((s) => s.id === rec.id) || rec;
      const known = new Set((latest.tools || []).map((t) => t.name));
      // Nouveaux outils : désactivés par défaut s'il existe déjà une liste blanche.
      const allowed = latest.allowedTools?.filter((n) => d.tools.some((t) => t.name === n));
      const detail = `Connecté · ${d.tools.length} outil(s) · répond en ${((Date.now() - started) / 1000).toFixed(1)} s.`;
      const updated = updateRecord(uid, rec.id, { tools: d.tools, allowedTools: allowed, discoveredAt: Date.now(), status: 'ok', statusDetail: detail, checkedAt: Date.now() });
      res.json({ ok: true, status: 'ok', detail, newTools: d.tools.filter((t) => !known.has(t.name)).map((t) => t.name), server: updated && toPublicRecord(updated) });
    } catch (err) {
      const st = describeMcpError(err, rec.url);
      let updated: McpServerRecord | null = null;
      try {
        updated = markStatus(uid, rec.id, st);
      } catch (vaultErr) {
        sendVaultError(res, vaultErr);
        return;
      }
      res.json({ ok: false, ...st, server: updated && toPublicRecord(updated) });
    }
  });

  // ---- Modifier : pause, outils autorisés, nom ----
  app.patch('/api/mcp/servers/:id', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const rec = findOwned(uid, String(req.params.id), res);
    if (!rec) return;
    const b = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const patch: Partial<McpServerRecord> = {};
    if (typeof b.enabled === 'boolean') patch.enabled = b.enabled;
    if (typeof b.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 120);
    if (Array.isArray(b.allowedTools)) {
      const names = new Set((rec.tools || []).map((t) => t.name));
      patch.allowedTools = (b.allowedTools as unknown[]).filter((x): x is string => typeof x === 'string' && names.has(x));
    }
    try {
      const updated = updateRecord(uid, rec.id, { ...patch, updatedAt: Date.now() });
      res.json({ ok: true, server: updated && toPublicRecord(updated) });
    } catch (err) {
      sendVaultError(res, err);
    }
  });

  // ---- Déconnecter (supprime aussi les jetons du coffre) ----
  app.delete('/api/mcp/servers/:id', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const rec = findOwned(uid, String(req.params.id), res);
    if (!rec) return;
    try {
      writeMcpServers(uid, readMcpServers(uid).filter((s) => s.id !== rec.id));
      res.json({ ok: true });
    } catch (err) {
      sendVaultError(res, err);
    }
  });

  // ---- Connexion par compte (OAuth) ----
  app.post('/api/mcp/oauth/start', async (req: Request, res: Response) => {
    const uid = await requireUid(req, res);
    if (!uid) return;
    const b = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const preset = findPreset(b.presetId);
    let existing: McpServerRecord | undefined;
    if (typeof b.serverId === 'string') {
      try {
        existing = readMcpServers(uid).find((s) => s.id === b.serverId);
      } catch (err) {
        sendVaultError(res, err);
        return;
      }
    }
    let url: string;
    try {
      url = validateMcpServerUrl(String(preset?.url || existing?.url || b.url || ''));
      await assertPublicDns(req, url);
      const deps = oauthDeps(req);
      const { meta, resource, scopes } = await discoverAuthServer(url, deps);
      const redirectUri = callbackUrl(req);
      const reg = existing?.oauthClient && existing.url === url ? existing.oauthClient : { ...(await registerClient(meta, redirectUri, deps)), tokenEndpoint: meta.token_endpoint, resource };
      const { verifier, challenge } = pkcePair();
      const browserNonce = makeBrowserNonce();
      const state = putPending({ uid, verifier, redirectUri, client: reg, url, name: preset?.name || existing?.name || new URL(url).hostname, presetId: preset?.id || existing?.presetId, serverId: existing?.id, browserNonce, createdAt: Date.now() });
      res.setHeader(
        'Set-Cookie',
        `${MCP_OAUTH_COOKIE}=${encodeURIComponent(browserNonce)}; Path=/api/mcp/oauth/callback; Max-Age=600; HttpOnly; SameSite=Lax${isProductionMode() ? '; Secure' : ''}`
      );
      res.json({ ok: true, authorizeUrl: buildAuthorizeUrl(meta, { clientId: reg.clientId, redirectUri, state, challenge, resource, scopes }) });
    } catch (err) {
      sendMcpError(res, err);
    }
  });

  app.get('/api/mcp/oauth/callback', async (req: Request, res: Response) => {
    res.setHeader(
      'Set-Cookie',
      `${MCP_OAUTH_COOKIE}=; Path=/api/mcp/oauth/callback; Max-Age=0; HttpOnly; SameSite=Lax${isProductionMode() ? '; Secure' : ''}`
    );
    const back = (ok: boolean, msg: string) => res.redirect(302, `/?tab=connecteurs&mcp_oauth=${ok ? 'ok' : 'error'}&mcp_msg=${encodeURIComponent(msg.slice(0, 200))}`);
    const p = takePending(String(req.query.state || ''));
    if (!p) return void back(false, 'Lien de connexion expiré. Recommencez depuis la page Connecteurs.');
    const cookieNonce = readCookieValue(req, MCP_OAUTH_COOKIE);
    if (p.browserNonce) {
      if (cookieNonce && cookieNonce !== p.browserNonce) {
        return void back(false, 'Session navigateur différente (protection CSRF). Recommencez depuis la page Connecteurs.');
      }
      if (!cookieNonce && isProductionMode()) {
        return void back(false, 'Cookie de vérification absent (protection CSRF). Recommencez depuis la page Connecteurs.');
      }
    }
    // Le navigateur qui revient doit être celui du compte qui a lancé la connexion.
    const sessionUid = await resolveAuthenticatedUid(req).catch(() => null);
    if (sessionUid && sessionUid !== p.uid) return void back(false, 'Compte différent : reconnectez-vous puis recommencez.');
    if (req.query.error) return void back(false, req.query.error === 'access_denied' ? 'Connexion annulée.' : 'Le service a refusé la connexion.');
    const code = String(req.query.code || '');
    if (!code) return void back(false, 'Réponse du service incomplète.');
    try {
      const deps = oauthDeps(req);
      const tok = await exchangeCode(p.client, code, p.verifier, p.redirectUri, deps);
      const d = await discoverMcpServer({ url: p.url, authToken: tok.accessToken, fetchImpl: resolveMcpFetch(req), lookup: req.app.locals.mcpLookup });
      const now = Date.now();
      const servers = readMcpServers(p.uid);
      const prev = servers.find((s) => s.id === p.serverId) || servers.find((s) => s.url === p.url);
      const rec: McpServerRecord = {
        id: prev?.id || `mcp_${now}_${Math.random().toString(36).slice(2, 8)}`,
        name: prev?.name || p.name, url: p.url, enabled: prev?.enabled !== false, presetId: p.presetId,
        authKind: 'oauth', authToken: tok.accessToken, refreshToken: tok.refreshToken, expiresAt: tok.expiresAt, oauthClient: p.client,
        tools: d.tools, allowedTools: prev?.allowedTools?.filter((n) => d.tools.some((t) => t.name === n)),
        discoveredAt: now, createdAt: prev?.createdAt || now, updatedAt: now,
        status: 'ok', statusDetail: `Connecté · ${d.tools.length} outil(s) disponible(s).`, checkedAt: now,
      };
      writeMcpServers(p.uid, prev ? servers.map((s) => (s.id === prev.id ? rec : s)) : [...servers, rec]);
      back(true, `${rec.name} est connecté (${d.tools.length} outil(s)).`);
    } catch (err) {
      back(false, describeMcpError(err).detail);
    }
  });
}

function oauthDeps(req: Request) {
  return { fetchImpl: req.app.locals.mcpFetchImpl as typeof fetch | undefined, lookup: req.app.locals.mcpLookup as HostLookup | undefined };
}

function callbackUrl(req: Request): string {
  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
  return `${base}/api/mcp/oauth/callback`;
}

function updateRecord(uid: string, id: string, patch: Partial<McpServerRecord>): McpServerRecord | null {
  let out: McpServerRecord | null = null;
  const next = readMcpServers(uid).map((s) => (s.id === id ? (out = { ...s, ...patch }) : s));
  if (out) writeMcpServers(uid, next);
  return out;
}

function markStatus(uid: string, id: string, st: { status: McpStatus; detail: string }): McpServerRecord | null {
  return updateRecord(uid, id, { status: st.status, statusDetail: st.detail, checkedAt: Date.now() });
}

/** Jeton à jour : rafraîchit un jeton OAuth expiré (ou presque) avant l'appel. */
async function freshToken(req: Request, uid: string, rec: McpServerRecord): Promise<string | undefined> {
  if (rec.authKind !== 'oauth' || !rec.expiresAt || rec.expiresAt - 60_000 > Date.now()) return rec.authToken;
  if (!rec.refreshToken || !rec.oauthClient) throw new McpError('Connexion expirée.', 'MCP_AUTH_REQUIRED', 401);
  const tok = await refreshTokens(rec.oauthClient, rec.refreshToken, oauthDeps(req));
  updateRecord(uid, rec.id, { authToken: tok.accessToken, refreshToken: tok.refreshToken, expiresAt: tok.expiresAt });
  return tok.accessToken;
}
