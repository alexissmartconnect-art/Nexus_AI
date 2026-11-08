/**
 * Page « Connecteurs » : un connecteur = une carte, un champ, un bouton.
 *
 *   GET    /api/connectors                 état de tous les connecteurs du compte (aucun secret)
 *   POST   /api/connectors/github          { token } : vérifie puis enregistre le jeton (coffre chiffré du compte)
 *   DELETE /api/connectors/github          déconnecte (efface le jeton)
 *   POST   /api/connectors/github/call     { tool, args, confirmed? } : les écritures exigent confirmed === true
 *
 * Hermétique : tout est résolu depuis le coffre du compte authentifié, jamais depuis le corps de requête.
 */
import type { Express, Request, Response } from 'express';
import { getAccountState, resolveAuthenticatedUid, saveAccountState, secretHint, sendVaultError, VaultSecretMissingError, VaultUnreadableError } from '../account/store';
import { GITHUB_TOOLS, GITHUB_TOOL_MAP, GithubError, describeGithubWrite, runGithubTool, validateGithubArgs, verifyGithubToken } from './github';

function fetchOf(req: Request): typeof fetch {
  const f = (req.app.locals.connectorFetchImpl || req.app.locals.mcpFetchImpl) as typeof fetch | undefined;
  return typeof f === 'function' ? f : fetch;
}

export function readGithubToken(uid: string): string {
  const v = getAccountState(uid).settings?.githubToken;
  return typeof v === 'string' ? v.trim() : '';
}

function sendErr(res: Response, err: unknown): void {
  if (err instanceof VaultSecretMissingError || err instanceof VaultUnreadableError) {
    sendVaultError(res, err);
    return;
  }
  if (err instanceof GithubError) {
    res.status(err.status).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  res.status(500).json({ ok: false, error: 'Erreur interne du connecteur.' });
}

export function registerConnectorRoutes(app: Express): void {
  const auth = async (req: Request, res: Response): Promise<string | null> => {
    const uid = await resolveAuthenticatedUid(req);
    if (!uid) res.status(401).json({ ok: false, error: 'Authentification du compte requise.' });
    return uid;
  };

  app.get('/api/connectors', async (req, res) => {
    const uid = await auth(req, res);
    if (!uid) return;
    try {
      const s = getAccountState(uid).settings || {};
      const token = readGithubToken(uid);
      const mcp = Array.isArray(s.mcpServers) ? (s.mcpServers as any[]) : [];
      res.json({
        ok: true,
        github: {
          connected: !!token,
          hint: token ? secretHint(token) : '',
          login: typeof s.githubLogin === 'string' ? s.githubLogin : '',
          tools: GITHUB_TOOLS.map((t) => ({ name: t.name, description: t.description, write: t.write })),
        },
        mcpServers: mcp.map((m) => ({
          id: m?.id, name: m?.name, url: m?.url, enabled: m?.enabled !== false,
          hasAuthToken: !!(m?.authToken && String(m.authToken).trim()),
          tools: Array.isArray(m?.tools) ? m.tools.map((t: any) => t?.name).filter(Boolean) : [],
          allowedTools: Array.isArray(m?.allowedTools) ? m.allowedTools : undefined,
        })),
      });
    } catch (err) {
      sendErr(res, err);
    }
  });

  app.post('/api/connectors/github', async (req, res) => {
    const uid = await auth(req, res);
    if (!uid) return;
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || token.length < 20 || token.length > 300 || /\s/.test(token)) {
      res.status(400).json({ ok: false, error: 'Collez un jeton GitHub valide (github_pat_… ou ghp_…).' });
      return;
    }
    try {
      const { login } = await verifyGithubToken({ token, fetchImpl: fetchOf(req) });
      saveAccountState(uid, { settings: { githubToken: token, githubLogin: login } });
      res.json({ ok: true, connected: true, login, hint: secretHint(token) });
    } catch (err) {
      sendErr(res, err);
    }
  });

  app.delete('/api/connectors/github', async (req, res) => {
    const uid = await auth(req, res);
    if (!uid) return;
    try {
      saveAccountState(uid, { settings: { githubLogin: '' }, clearSecretSettings: ['githubToken'] });
      res.json({ ok: true, connected: false });
    } catch (err) {
      sendErr(res, err);
    }
  });

  app.post('/api/connectors/github/call', async (req, res) => {
    const uid = await auth(req, res);
    if (!uid) return;
    const name = typeof req.body?.tool === 'string' ? req.body.tool : '';
    const tool = GITHUB_TOOL_MAP[name];
    if (!tool) {
      res.status(400).json({ ok: false, code: 'UNKNOWN_TOOL', error: 'Outil GitHub inconnu.' });
      return;
    }
    try {
      const args = validateGithubArgs(tool, req.body?.args);
      if (tool.write && req.body?.confirmed !== true) {
        res.status(409).json({ ok: false, code: 'NEEDS_CONFIRMATION', summary: describeGithubWrite(name, args), args });
        return;
      }
      const out = await runGithubTool(name, args, { token: readGithubToken(uid), fetchImpl: fetchOf(req) });
      res.json({ ok: true, tool: name, ...out });
    } catch (err) {
      sendErr(res, err);
    }
  });
}
