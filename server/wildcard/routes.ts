import type { Express, Request, Response } from 'express';
import { PrivacyRefusalError } from '../ai/policy';
import { aiDepsForRequest, opaqueSessionId, withAccountKeys, type AiRouteDeps } from '../ai/routes';
import { AiProviderError, type ProviderId } from '../ai/types';
import { logServerError, safeErrorMessage } from '../security/publicError';
import { isProductionMode } from '../runtime/mode';
import type { CharacterMode } from '../../src/lib/wildcard/types';
import { AiOrchestratorError, runWildcardEngine } from './engine';

const MODES: CharacterMode[] = ['real', 'historical', 'fictional'];
const PROVIDERS: ProviderId[] = [
  'openrouter', 'gemini', 'groq', 'mistral', 'openai', 'anthropic', 'deepseek',
  'qwen', 'agnes', 'cloudflare', 'fal', 'huggingface', 'ifm', 'zai', 'meta',
];

function parseApiKeys(raw: unknown): Partial<Record<ProviderId, string>> {
  const apiKeys: Partial<Record<ProviderId, string>> = {};
  if (!raw || typeof raw !== 'object') return apiKeys;
  const obj = raw as Record<string, unknown>;
  for (const p of PROVIDERS) {
    const v = obj[p];
    if (typeof v === 'string' && v.trim()) apiKeys[p] = v.trim();
  }
  return apiKeys;
}

function sseWrite(res: Response, payload: unknown): void {
  if (!res.headersSent) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    const flushHeaders = (res as Response & { flushHeaders?: () => void }).flushHeaders;
    if (typeof flushHeaders === 'function') flushHeaders.call(res);
  }
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sendJsonError(res: Response, err: unknown): void {
  if (res.headersSent) {
    if (err instanceof AiOrchestratorError && err.paid) {
      sseWrite(res, { type: 'paid', message: err.message, paid: err.paid });
    } else {
      sseWrite(res, { type: 'error', message: safeErrorMessage(err, 'La création du dossier a échoué.') });
    }
    res.end();
    return;
  }
  if (err instanceof AiOrchestratorError) {
    res.status(err.status).json({
      error: err.message,
      message: err.message,
      code: err.code,
      fallbacks: err.fallbacks,
      ...(err.paid ? { paid: err.paid } : {}),
    });
    return;
  }
  if (err instanceof PrivacyRefusalError) {
    res.status(422).json({ error: err.message, message: err.message, code: err.code, blocked: true });
    return;
  }
  if (err instanceof AiProviderError) {
    res.status(err.kind === 'rate_limit' ? 429 : 502).json({ error: err.message, message: err.message, code: err.kind.toUpperCase() });
    return;
  }
  const msg = err instanceof Error ? err.message : 'La création du dossier a échoué.';
  const safe = isProductionMode() && !(err instanceof Error && /Indique|trop longue|JSON|personnes possibles/i.test(err.message))
    ? safeErrorMessage(err, 'La création du dossier a échoué.')
    : msg;
  if (!(err instanceof Error && /Indique|trop longue|JSON|personnes possibles/i.test(err.message))) {
    logServerError('[api/wildcard/run]', err);
  }
  const status = err instanceof Error && /Indique|trop longue/.test(err.message) ? 400 : 500;
  res.status(status).json({ error: safe, message: safe, code: status === 400 ? 'BAD_REQUEST' : 'INTERNAL' });
}

export function registerWildcardRoutes(app: Express, deps: AiRouteDeps): void {
  app.post('/api/wildcard/run', async (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Corps JSON requis.', message: 'Corps JSON requis.', code: 'BAD_REQUEST' });
    }
    const mode = MODES.includes(body.mode) ? (body.mode as CharacterMode) : null;
    if (!mode) {
      return res.status(400).json({ error: 'Mode invalide (real, historical ou fictional).', message: 'Mode invalide (real, historical ou fictional).', code: 'BAD_REQUEST' });
    }
    const query = typeof body.query === 'string' ? body.query : '';
    const ac = new AbortController();
    const onClose = () => ac.abort();
    req.on('close', onClose);
    try {
      const prepared = await withAccountKeys(req, {
        messages: [{ role: 'user', content: query }],
        apiKeys: parseApiKeys(body.apiKeys),
        paidConfirmToken: typeof body.paidConfirmToken === 'string' && body.paidConfirmToken.trim() ? body.paidConfirmToken.trim().slice(0, 120) : undefined,
        timeZone: typeof body.timeZone === 'string' ? body.timeZone.slice(0, 64) : undefined,
        subject: '',
        sessionId: opaqueSessionId(body.sessionId),
        requirePaidConfirmation: true,
        zeroRetentionPreference: true,
      });
      const reqDeps = aiDepsForRequest(req, deps, ac.signal);
      const result = await runWildcardEngine(
        {
          mode,
          query,
          candidateId: typeof body.candidateId === 'string' ? body.candidateId.slice(0, 64) : undefined,
          confirmedName: typeof body.confirmedName === 'string' ? body.confirmedName.slice(0, 200) : undefined,
          apiKeys: prepared.apiKeys,
          paidConfirmToken: prepared.paidConfirmToken,
          timeZone: prepared.timeZone,
          subject: prepared.subject,
          sessionId: prepared.sessionId,
          signal: ac.signal,
        },
        reqDeps,
        (event) => sseWrite(res, event),
      );
      if (result.kind === 'candidates') sseWrite(res, { type: 'candidates', candidates: result.candidates });
      else sseWrite(res, { type: 'profile', profile: result.profile });
      res.end();
    } catch (err) {
      sendJsonError(res, err);
    } finally {
      req.off('close', onClose);
    }
  });
}
