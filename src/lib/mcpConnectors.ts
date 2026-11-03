/**
 * Connecteurs MCP (Model Context Protocol) — client cockpit & catalogue 1-clic.
 *
 * Gestion strictement isolée par compte (clé `cockpit_mcp_servers_usr_<uid>`) et
 * synchronisation vers le coffre serveur chiffré (`/api/account/state`) via
 * `settings.mcpServers`. Les appels découverte / exécution passent par les routes
 * serveur `/api/mcp/*` qui appliquent la protection anti-SSRF et résolvent les
 * jetons depuis le coffre du compte.
 *
 * Pont avec l'Orchestrateur IA : les outils MCP actifs sont exposés au modèle via
 * `buildActiveMcpToolsSystemPrompt`, et les balises
 * `<mcp_call server="..." tool="...">{...}</mcp_call>` sont détectées puis exécutées
 * automatiquement par `executePendingMcpCallsInResponse`.
 */
import { getMcpServersStorageKey } from './userStorageKeys';
import { syncAccountStateToServer } from './accountState';

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: { title?: string; readOnlyHint?: boolean; destructiveHint?: boolean };
  /** Calculé par le serveur : false = peut modifier des données (confirmation demandée). */
  readOnly?: boolean;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  presetId?: string;
  authToken?: string;
  tools?: McpToolDefinition[];
  /** Outils autorisés (absent = tous). */
  allowedTools?: string[];
  authKind?: 'oauth' | 'token' | 'none';
  hasAuthToken?: boolean;
  status?: 'ok' | 'reconnect' | 'error';
  statusDetail?: string;
  checkedAt?: number;
  discoveredAt?: number;
  createdAt?: number;
  updatedAt?: number;
}

/** Outils réellement utilisables : découverts ET cochés. */
export function usableMcpTools(server: McpServerConfig): McpToolDefinition[] {
  const tools = Array.isArray(server.tools) ? server.tools : [];
  return server.allowedTools ? tools.filter((t) => server.allowedTools!.includes(t.name)) : tools;
}

// ---- Confirmation avant une action d'écriture (fenêtre montée par McpConfirmHost) ----
export interface McpConfirmRequest { serverName: string; tool: string; description?: string; args: Record<string, unknown> }
type ConfirmHandler = (req: McpConfirmRequest) => Promise<boolean>;
let confirmHandler: ConfirmHandler | null = null;
export function setMcpConfirmHandler(h: ConfirmHandler | null): void { confirmHandler = h; }
export async function askMcpConfirm(req: McpConfirmRequest): Promise<boolean> {
  if (confirmHandler) return confirmHandler(req);
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(`${req.serverName} : autoriser « ${req.tool} » ?\n\nCette action peut modifier vos données.\n${JSON.stringify(req.args).slice(0, 300)}`);
  }
  return false;
}

export interface McpPreset {
  id: string;
  name: string;
  description: string;
  emoji: string;
  category: string;
  defaultUrl: string;
  authHint: string;
  custom?: boolean;
}

export interface McpPendingToolCall {
  server: string;
  tool: string;
  args: Record<string, unknown>;
  raw: string;
}

export interface McpToolCallOutcome {
  server: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  result?: unknown;
  error?: string;
}

/** Catalogue de connecteurs MCP en 1 clic. */
export const MCP_PRESETS_CATALOG: McpPreset[] = [
  {
    id: 'github',
    name: 'GitHub MCP',
    description: 'Dépôts, issues, pull requests, actions et code GitHub en langage naturel.',
    emoji: '🐙',
    category: 'Développement',
    defaultUrl: 'https://api.githubcopilot.com/mcp/',
    authHint: 'Jeton d’accès personnel GitHub (PAT, scope repo).',
  },
  {
    id: 'notion',
    name: 'Notion MCP',
    description: 'Lire, rechercher et rédiger dans vos bases de données et pages Notion.',
    emoji: '📓',
    category: 'Productivité',
    defaultUrl: 'https://mcp.notion.com/mcp',
    authHint: 'Jeton d’intégration Notion (Internal Integration Token).',
  },
  {
    id: 'slack',
    name: 'Slack MCP',
    description: 'Canaux, messages, recherche et envoi de notifications Slack.',
    emoji: '💬',
    category: 'Communication',
    defaultUrl: 'https://mcp.slack.com/mcp',
    authHint: 'Jeton Slack (xoxp / xoxb) avec les scopes conversations.',
  },
  {
    id: 'supabase',
    name: 'Supabase / PostgreSQL MCP',
    description: 'Requêtes SQL sécurisées, schémas et gestion de projets Supabase.',
    emoji: '🗄️',
    category: 'Base de données',
    defaultUrl: 'https://mcp.supabase.com/mcp',
    authHint: 'Jeton de projet Supabase (personal access token).',
  },
  {
    id: 'gdrive',
    name: 'Google Drive & Docs MCP',
    description: 'Recherche Drive, lecture et rédaction de Google Docs depuis le cockpit.',
    emoji: '📁',
    category: 'Productivité',
    defaultUrl: 'https://drive.mcp.google.com/mcp',
    authHint: 'Jeton OAuth Google (Drive + Docs scopes).',
  },
  {
    id: 'linear',
    name: 'Linear MCP',
    description: 'Issues, projets, cycles et suivi d’équipe Linear en temps réel.',
    emoji: '📐',
    category: 'Gestion de projet',
    defaultUrl: 'https://mcp.linear.app/mcp',
    authHint: 'Clé API personnelle Linear.',
  },
  {
    id: 'brave',
    name: 'Brave / Exa Web Search MCP',
    description: 'Recherche web privée, actualités et extraction de contenus externes.',
    emoji: '🔍',
    category: 'Recherche',
    defaultUrl: 'https://mcp.brave.com/mcp',
    authHint: 'Clé API Brave Search (ou Exa).',
  },
  {
    id: 'custom',
    name: 'Serveur MCP Personnalisé',
    description: 'N’importe quel serveur MCP compatible (Streamable HTTP / SSE) avec votre jeton.',
    emoji: '🧩',
    category: 'Personnalisé',
    defaultUrl: '',
    authHint: 'URL publique du serveur MCP + jeton personnel.',
    custom: true,
  },
];

function safeParseArray(raw: string | null): McpServerConfig[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as McpServerConfig[]) : [];
  } catch {
    return [];
  }
}

/** Résout l'UID du compte actif du navigateur (`cockpit_active_user_uid` / `cockpit_last_active_uid`). */
export function resolveActiveAccountUid(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return (
      localStorage.getItem('cockpit_active_user_uid') ||
      localStorage.getItem('cockpit_last_active_uid') ||
      null
    );
  } catch {
    return null;
  }
}

/** Liste les serveurs MCP enregistrés pour UN compte précis (isolation stricte). */
export function getStoredMcpServers(uid?: string | null): McpServerConfig[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    return safeParseArray(localStorage.getItem(getMcpServersStorageKey(uid)));
  } catch {
    return [];
  }
}

/** Persiste les serveurs MCP du compte (LocalStorage + coffre serveur chiffré). */
export function saveStoredMcpServers(
  uid: string | null | undefined,
  servers: McpServerConfig[]
): McpServerConfig[] {
  const clean = (Array.isArray(servers) ? servers : []).map((s) => ({
    ...s,
    updatedAt: Date.now(),
  }));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(getMcpServersStorageKey(uid), JSON.stringify(clean));
    }
  } catch {}
  if (uid) {
    void syncAccountStateToServer(uid, { settings: { mcpServers: clean } });
  }
  return clean;
}

/** Copie locale (sans jetons) de la liste du serveur, SANS renvoyer vers le coffre : le serveur fait foi. */
export function cacheMcpServersLocally(uid: string | null | undefined, servers: McpServerConfig[]): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(getMcpServersStorageKey(uid), JSON.stringify(servers));
  } catch {}
}

export function upsertMcpServer(
  uid: string | null | undefined,
  server: McpServerConfig
): McpServerConfig[] {
  const current = getStoredMcpServers(uid);
  const now = Date.now();
  const exists = current.some((s) => s.id === server.id);
  const next = exists
    ? current.map((s) => (s.id === server.id ? { ...s, ...server, updatedAt: now } : s))
    : [...current, { ...server, createdAt: server.createdAt || now, updatedAt: now }];
  return saveStoredMcpServers(uid, next);
}

export function deleteMcpServer(uid: string | null | undefined, serverId: string): McpServerConfig[] {
  const next = getStoredMcpServers(uid).filter((s) => s.id !== serverId);
  return saveStoredMcpServers(uid, next);
}

export function getActiveMcpServers(uid?: string | null): McpServerConfig[] {
  return getStoredMcpServers(uid).filter((s) => s.enabled !== false);
}

export function accountHeaders(uid?: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (uid) headers['x-account-uid'] = uid;
  return headers;
}

/** Teste un serveur MCP (`initialize` + `tools/list`) et enregistre sa configuration. */
export async function discoverMcpServerTools(
  uid: string | null | undefined,
  input: { id?: string; name?: string; url: string; authToken?: string; presetId?: string }
): Promise<{ server: McpServerConfig; tools: McpToolDefinition[] }> {
  const res = await fetch('/api/mcp/discover', {
    method: 'POST',
    headers: accountHeaders(uid),
    body: JSON.stringify({
      id: input.id,
      name: input.name,
      url: input.url,
      authToken: input.authToken,
      presetId: input.presetId,
    }),
  });
  const data = await res.json().catch(() => ({} as any));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Échec de la découverte MCP (HTTP ${res.status}).`);
  }
  const server = data.server as McpServerConfig;
  const tools = (data.tools || []) as McpToolDefinition[];
  if (uid) {
    upsertMcpServer(uid, server);
  }
  return { server, tools };
}

/** Exécute un outil MCP (`tools/call`) — URL et jeton résolus côté serveur depuis le coffre. */
export async function executeMcpToolCall(
  uid: string | null | undefined,
  input: { serverId?: string; url?: string; tool: string; args?: Record<string, unknown> }
): Promise<McpToolCallOutcome> {
  try {
    const send = (confirmed: boolean) => fetch('/api/mcp/call', {
      method: 'POST',
      headers: accountHeaders(uid),
      body: JSON.stringify({
        serverId: input.serverId,
        url: input.url,
        tool: input.tool,
        arguments: input.args || {},
        confirmed,
      }),
    });
    let res = await send(false);
    let data = await res.json().catch(() => ({} as any));
    if (res.status === 409 && data?.code === 'MCP_CONFIRM_REQUIRED') {
      const srv = getStoredMcpServers(uid).find((s) => s.id === input.serverId);
      const ok = await askMcpConfirm({
        serverName: srv?.name || input.serverId || 'Connecteur',
        tool: input.tool,
        description: srv?.tools?.find((t) => t.name === input.tool)?.description,
        args: input.args || {},
      });
      if (!ok) {
        return { server: input.serverId || input.url || 'mcp', tool: input.tool, args: input.args || {}, ok: false, error: 'Action refusée par l’utilisateur.' };
      }
      res = await send(true);
      data = await res.json().catch(() => ({} as any));
    }
    if (!res.ok || data?.isError) {
      return {
        server: input.serverId || input.url || 'mcp',
        tool: input.tool,
        args: input.args || {},
        ok: false,
        error: data?.error || `Échec de l'appel MCP (HTTP ${res.status}).`,
      };
    }
    return {
      server: input.serverId || input.url || 'mcp',
      tool: input.tool,
      args: input.args || {},
      ok: data?.ok !== false,
      result: data?.content ?? data?.result ?? null,
    };
  } catch (err: any) {
    return {
      server: input.serverId || input.url || 'mcp',
      tool: input.tool,
      args: input.args || {},
      ok: false,
      error: err?.message || 'Erreur réseau lors de l’appel MCP.',
    };
  }
}

/**
 * Construit la section de prompt système exposant les outils MCP actifs au modèle IA
 * et la syntaxe d'invocation `<mcp_call ...>`.
 */
export function buildActiveMcpToolsSystemPrompt(servers?: McpServerConfig[] | null): string {
  let active: McpServerConfig[];
  try {
    active = Array.isArray(servers)
      ? servers
      : getStoredMcpServers(resolveActiveAccountUid()).filter((s) => s.enabled !== false);
  } catch {
    active = [];
  }
  const withTools = active.filter(
    (s) => s.enabled !== false && s.status !== 'reconnect' && usableMcpTools(s).length > 0
  );
  if (withTools.length === 0) return '';

  const lines: string[] = [
    '## Connecteurs MCP actifs',
    'Tu peux appeler des outils externes (Model Context Protocol) en écrivant UNIQUEMENT un bloc :',
    '<mcp_call server="<id_du_serveur>" tool="<nom_de_l_outil>">{json des arguments}</mcp_call>',
    'Le JSON doit correspondre au schéma d’arguments de l’outil. N’invente jamais d’outil inexistant.',
    '',
  ];
  for (const server of withTools) {
    lines.push(`### Serveur MCP "${server.id}" (${server.name})`);
    for (const tool of usableMcpTools(server)) {
      const schema = tool.inputSchema
        ? ` — arguments : ${JSON.stringify(tool.inputSchema).slice(0, 400)}`
        : '';
      lines.push(
        `- ${tool.name}${tool.readOnly === false ? ' [écriture : l’utilisateur confirmera]' : ''}${schema}${tool.description ? ` : ${tool.description.slice(0, 200)}` : ''}`
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Extrait toutes les balises `<mcp_call server="..." tool="...">{json}</mcp_call>`
 * d'une réponse modèle.
 */
export function extractMcpToolCallsFromText(text: string): McpPendingToolCall[] {
  const out: McpPendingToolCall[] = [];
  if (!text || typeof text !== 'string') return out;
  const re = /<mcp_call([^>]*)>([\s\S]*?)<\/mcp_call>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const attrsRaw = m[1] || '';
    const bodyRaw = (m[2] || '').trim();
    const attrs: Record<string, string> = {};
    const attrRe = /([a-zA-Z_][\w-]*)\s*=\s*"([^"]*)"/g;
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(attrsRaw))) {
      attrs[a[1].toLowerCase()] = a[2];
    }
    const server = (attrs.server || '').trim();
    const tool = (attrs.tool || '').trim();
    if (!server || !tool) continue;
    let args: Record<string, unknown> = {};
    if (bodyRaw) {
      try {
        const parsed = JSON.parse(bodyRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          args = parsed as Record<string, unknown>;
        }
      } catch {
        // Corps JSON invalide : exécuté avec arguments vides (l'outil signalera l'erreur).
      }
    }
    out.push({ server, tool, args, raw: m[0] });
  }
  return out;
}

export function formatMcpToolCallOutcomes(outcomes: McpToolCallOutcome[]): string {
  if (!outcomes.length) return '';
  const lines = ['<mcp_results>'];
  for (const o of outcomes) {
    if (o.ok) {
      lines.push(`✅ ${o.server} / ${o.tool} : ${JSON.stringify(o.result).slice(0, 4000)}`);
    } else {
      lines.push(`❌ ${o.server} / ${o.tool} : ${o.error || 'échec inconnu'}`);
    }
  }
  lines.push('</mcp_results>');
  return lines.join('\n');
}

/**
 * Détecte et exécute automatiquement toutes les balises `<mcp_call>` d'une réponse.
 * L'URL et le jeton sont résolus depuis le coffre du compte côté serveur.
 */
export async function executePendingMcpCallsInResponse(
  text: string,
  uid?: string | null
): Promise<McpToolCallOutcome[]> {
  const calls = extractMcpToolCallsFromText(text);
  if (calls.length === 0) return [];
  let activeUid: string | null | undefined = uid;
  if (activeUid === undefined) {
    try {
      activeUid =
        (typeof localStorage !== 'undefined' &&
          (localStorage.getItem('cockpit_active_user_uid') ||
            localStorage.getItem('cockpit_last_active_uid'))) ||
        null;
    } catch {
      activeUid = null;
    }
  }
  const servers = getStoredMcpServers(activeUid);
  const outcomes: McpToolCallOutcome[] = [];
  for (const call of calls) {
    const server =
      servers.find((s) => s.id === call.server) ||
      servers.find((s) => s.name === call.server) ||
      servers.find((s) => s.url === call.server);
    if (!server) {
      outcomes.push({
        server: call.server,
        tool: call.tool,
        args: call.args,
        ok: false,
        error: `Serveur MCP "${call.server}" non enregistré pour ce compte.`,
      });
      continue;
    }
    const outcome = await executeMcpToolCall(activeUid, {
      serverId: server.id,
      tool: call.tool,
      args: call.args,
    });
    outcomes.push(outcome);
  }
  return outcomes;
}
