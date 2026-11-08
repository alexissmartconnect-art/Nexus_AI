/**
 * Connexion « par compte » aux serveurs MCP distants (spécification MCP Authorization) :
 * découverte RFC 9728 (ressource protégée) → RFC 8414 (serveur d'autorisation) → enregistrement dynamique
 * du client (RFC 7591, client public) → autorisation avec PKCE S256 → échange du code → rafraîchissement.
 * Chaque requête sortante passe par safeFetchWithTimeout (anti-SSRF, DNS vérifié, redirections contrôlées).
 * Les jetons obtenus vont au coffre chiffré du compte ; rien n'est journalisé.
 */
import { createHash, randomBytes } from 'node:crypto';
import { safeFetchWithTimeout, type HostLookup } from '../security/ssrf';
import { McpError } from './client';

export interface OAuthDeps { fetchImpl?: typeof fetch; lookup?: HostLookup }
export interface OAuthServerMeta { issuer?: string; authorization_endpoint: string; token_endpoint: string; registration_endpoint?: string; scopes_supported?: string[]; code_challenge_methods_supported?: string[] }
export interface OAuthTokens { accessToken: string; refreshToken?: string; expiresAt?: number }
export interface OAuthClientInfo { clientId: string; clientSecret?: string; tokenEndpoint: string; resource: string }

const T = 10_000;
const b64u = (b: Buffer) => b.toString('base64url');

async function getJson(url: string, deps: OAuthDeps): Promise<any | null> {
  try {
    const r = await safeFetchWithTimeout(url, { headers: { Accept: 'application/json' } }, T, 2, deps);
    if (r.status !== 200) return null;
    return JSON.parse((await r.text()).slice(0, 200_000));
  } catch { return null; }
}

/** URL des métadonnées de ressource protégée : en-tête WWW-Authenticate du 401, sinon emplacements bien connus. */
export async function discoverAuthServer(mcpUrl: string, deps: OAuthDeps): Promise<{ meta: OAuthServerMeta; resource: string; scopes?: string[] }> {
  const u = new URL(mcpUrl);
  let prmUrl: string | null = null;
  try {
    const probe = await safeFetchWithTimeout(mcpUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Nexus-III', version: '1.0.0' } } }) }, T, 0, deps);
    const m = (probe.headers.get('www-authenticate') || '').match(/resource_metadata="([^"]+)"/i);
    if (m) prmUrl = m[1];
  } catch { /* on tente les emplacements bien connus */ }
  const path = u.pathname.replace(/\/$/, '');
  const prmCandidates = [prmUrl, `${u.origin}/.well-known/oauth-protected-resource${path}`, `${u.origin}/.well-known/oauth-protected-resource`].filter(Boolean) as string[];
  let prm: any = null;
  for (const c of prmCandidates) { prm = await getJson(c, deps); if (prm?.authorization_servers?.length) break; }
  const asBase = String(prm?.authorization_servers?.[0] || u.origin).replace(/\/$/, '');
  const as = new URL(asBase);
  const asPath = as.pathname.replace(/\/$/, '');
  const metaCandidates = [
    `${as.origin}/.well-known/oauth-authorization-server${asPath}`,
    `${as.origin}/.well-known/openid-configuration${asPath}`,
    `${asBase}/.well-known/openid-configuration`,
    `${as.origin}/.well-known/oauth-authorization-server`,
  ];
  for (const c of metaCandidates) {
    const meta = await getJson(c, deps);
    if (meta?.authorization_endpoint && meta?.token_endpoint) {
      return { meta, resource: typeof prm?.resource === 'string' ? prm.resource : mcpUrl, scopes: prm?.scopes_supported };
    }
  }
  throw new McpError("Ce serveur ne propose pas de connexion par compte (OAuth). Essayez avec un jeton personnel.", 'MCP_OAUTH_UNSUPPORTED');
}

export async function registerClient(meta: OAuthServerMeta, redirectUri: string, deps: OAuthDeps): Promise<{ clientId: string; clientSecret?: string }> {
  if (!meta.registration_endpoint) throw new McpError("Ce service n'accepte pas l'enregistrement automatique d'applications : il faut un jeton personnel ou une app créée par l'administrateur.", 'MCP_OAUTH_NO_DCR');
  const r = await safeFetchWithTimeout(meta.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_name: 'Nexus III', redirect_uris: [redirectUri], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }),
  }, T, 0, deps);
  const j = await r.json().catch(() => ({}));
  if (r.status >= 300 || typeof j.client_id !== 'string') throw new McpError(`Enregistrement refusé par le service (HTTP ${r.status}).`, 'MCP_OAUTH_DCR_FAILED');
  return { clientId: j.client_id, clientSecret: typeof j.client_secret === 'string' ? j.client_secret : undefined };
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = b64u(randomBytes(32));
  return { verifier, challenge: b64u(createHash('sha256').update(verifier).digest()) };
}

export function buildAuthorizeUrl(meta: OAuthServerMeta, p: { clientId: string; redirectUri: string; state: string; challenge: string; resource: string; scopes?: string[] }): string {
  const u = new URL(meta.authorization_endpoint);
  if (u.protocol !== 'https:') throw new McpError('Page de connexion non sécurisée refusée.', 'MCP_OAUTH_INSECURE');
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', p.clientId);
  u.searchParams.set('redirect_uri', p.redirectUri);
  u.searchParams.set('state', p.state);
  u.searchParams.set('code_challenge', p.challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('resource', p.resource);
  if (p.scopes?.length) u.searchParams.set('scope', p.scopes.join(' '));
  return u.toString();
}

async function tokenRequest(client: OAuthClientInfo, body: Record<string, string>, deps: OAuthDeps, now: number): Promise<OAuthTokens> {
  const form = new URLSearchParams({ ...body, client_id: client.clientId, resource: client.resource });
  if (client.clientSecret) form.set('client_secret', client.clientSecret);
  const r = await safeFetchWithTimeout(client.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: form.toString() }, T, 0, deps);
  const j = await r.json().catch(() => ({}));
  if (r.status >= 300 || typeof j.access_token !== 'string') {
    throw new McpError(`Le service a refusé la connexion (${typeof j.error === 'string' ? j.error.slice(0, 60) : `HTTP ${r.status}`}).`, 'MCP_AUTH_REQUIRED', 401);
  }
  return {
    accessToken: j.access_token,
    refreshToken: typeof j.refresh_token === 'string' ? j.refresh_token : body.refresh_token,
    expiresAt: Number(j.expires_in) > 0 ? now + Number(j.expires_in) * 1000 : undefined,
  };
}

export const exchangeCode = (client: OAuthClientInfo, code: string, verifier: string, redirectUri: string, deps: OAuthDeps, now = Date.now()) =>
  tokenRequest(client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirectUri }, deps, now);

export const refreshTokens = (client: OAuthClientInfo, refreshToken: string, deps: OAuthDeps, now = Date.now()) =>
  tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refreshToken }, deps, now);

// ---- Connexions en attente (état ↔ compte + nonce cookie navigateur), 10 minutes, en mémoire ----
export interface PendingOAuth {
  uid: string;
  verifier: string;
  redirectUri: string;
  client: OAuthClientInfo;
  url: string;
  name: string;
  presetId?: string;
  serverId?: string;
  browserNonce?: string;
  createdAt: number;
}
const pending = new Map<string, PendingOAuth>();
const TTL = 10 * 60_000;

export function makeBrowserNonce(): string {
  return b64u(randomBytes(18));
}

export function putPending(p: PendingOAuth): string {
  for (const [k, v] of pending) if (p.createdAt - v.createdAt > TTL) pending.delete(k);
  const state = b64u(randomBytes(24));
  pending.set(state, p);
  return state;
}
export function takePending(state: string, now = Date.now()): PendingOAuth | null {
  const p = pending.get(state);
  if (!p) return null;
  pending.delete(state);
  return now - p.createdAt > TTL ? null : p;
}
