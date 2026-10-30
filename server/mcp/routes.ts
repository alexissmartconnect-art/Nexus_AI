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
}

export type McpPublicServerRecord = Omit<McpServerRecord, 'authToken'> & {
  hasAuthToken: boolean;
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
  };
}

function toPublicRecord(record: McpServerRecord): McpPublicServerRecord {
  const { authToken, ...rest } = record;
  return { ...rest, hasAuthToken: Boolean(authToken && authToken.trim()) };
}

function readMcpServers(uid: string): McpServerRecord[] {
  const settings = getAccountState(uid).settings || {};
  const raw = Array.isArray(settings.mcpServers) ? settings.mcpServers : [];
  return raw.map(sanitizeServerRecord).filter((x): x is McpServerRecord => x !== null);
}

function writeMcpServers(uid: string, servers: McpServerRecord[]): McpServerRecord[] {
  saveAccountState(uid, { settings: { mcpServers: servers } });
  return servers;
}

function resolveMcpFetch(req: Request): typeof fetch {
  const injected = (req.app.locals.mcpFetchImpl || req.app.locals.aiDeps?.fetchImpl) as
    | typeof fetch
    | undefined;
  return typeof injected === 'function' ? injected : fetch;
}

/** Anti-SSRF côté DNS : le nom d'hôte ne doit résoudre que vers des IP publiques. */
async function assertPublicDns(req: Request, url: string): Promise<void> {
  const lookup = req.app.locals.mcpLookup as HostLookup | undefined;
  try {
    await assertHostResolvesPublic(new URL(url).hostname, lookup);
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

function sendMcpError(res: Response, err: unknown): void {
  if (err instanceof McpSsrfError) {
    res.status(400).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  if (err instanceof McpError) {
    const status = err.code === 'MCP_UNREACHABLE' || err.code === 'MCP_HTTP_ERROR' ? 502 : 502;
    res.status(status).json({ ok: false, code: err.code, error: err.message });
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
    const servers = readMcpServers(uid).map(toPublicRecord);
    res.json({ ok: true, uid, servers });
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
    const authToken = typeof body.authToken === 'string' ? body.authToken.trim() : '';
    const fetchImpl = resolveMcpFetch(req);
    try {
      await assertPublicDns(req, url);
    } catch (err) {
      sendMcpError(res, err);
      return;
    }

    let discovered: Awaited<ReturnType<typeof discoverMcpServer>>;
    try {
      discovered = await discoverMcpServer({ url, authToken, fetchImpl });
    } catch (err) {
      sendMcpError(res, err);
      return;
    }

    const now = Date.now();
    const existing = readMcpServers(uid);
    const requestedId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined;
    const previous =
      existing.find((s) => s.id === requestedId) ||
      existing.find((s) => s.url === url);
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
    };
    const next = existing.some((s) => s.id === record.id)
      ? existing.map((s) => (s.id === record.id ? record : s))
      : [...existing, record];
    writeMcpServers(uid, next);

    res.json({
      ok: true,
      uid,
      server: toPublicRecord(record),
      tools: record.tools,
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
    const servers = readMcpServers(uid);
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
      if (!isToolAllowed(resolved, tool)) {
        res.status(403).json({ ok: false, code: 'MCP_TOOL_NOT_ALLOWED', error: `Outil « ${tool} » non autorisé pour ce serveur (liste blanche).` });
        return;
      }
      url = resolved.url;
      authToken = resolved.authToken || '';
    } else {
      // Appel direct (sans configuration enregistrée) : URL + jeton fournis par le corps.
      try {
        url = validateMcpServerUrl(String(body.url || ''));
      } catch (err) {
        sendMcpError(res, err);
        return;
      }
      authToken = typeof body.authToken === 'string' ? body.authToken.trim() : '';
    }

    const fetchImpl = resolveMcpFetch(req);
    try {
      await assertPublicDns(req, url);
      const result = await callMcpTool({ url, authToken, tool, args, fetchImpl });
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
      sendMcpError(res, err);
    }
  });
}
