import type http from 'node:http';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import type { FirebaseClaims } from '../middleware/auth';
import { redactSecrets } from '../security/redact';

/**
 * Passerelle WebSocket /api/live (voix temps réel Gemini).
 *
 * Sécurité :
 *  - aucune session Live n'est ouverte sans identité Firebase VÉRIFIÉE (signature RS256, audience, expiration).
 *    Un navigateur ne peut pas poser d'en-tête sur un WebSocket et le jeton ne doit jamais être dans l'URL
 *    (journaux, historique) : il voyage dans le premier message `init`, dans un délai de 5 s, sinon fermeture 4401.
 *    Les clients non navigateur peuvent aussi l'envoyer dans l'en-tête `x-id-token` de l'upgrade.
 *  - limites : taille de trame (`maxPayload`), débit de messages, connexions par compte / par IP / globales,
 *    nouvelles connexions par IP et par minute, durée maximale d'une connexion.
 *  - la clé serveur n'est utilisée que pour un administrateur vérifié ; les autres apportent leur propre clé.
 */

export const LIVE_CLOSE_UNAUTHORIZED = 4401;
export const LIVE_CLOSE_RATE_LIMIT = 4429;

export interface LiveLimits {
  maxPayloadBytes: number;
  handshakeTimeoutMs: number;
  maxMessagesPerSecond: number;
  maxConnectionsPerUid: number;
  maxConnectionsPerIp: number;
  maxConnectionsTotal: number;
  maxUpgradesPerIpPerMinute: number;
  maxConnectionMs: number;
  maxTextChars: number;
  maxSystemInstructionChars: number;
  maxAudioBase64Chars: number;
}

export const DEFAULT_LIVE_LIMITS: LiveLimits = {
  maxPayloadBytes: 256 * 1024,
  handshakeTimeoutMs: 5_000,
  maxMessagesPerSecond: 100,
  maxConnectionsPerUid: 2,
  maxConnectionsPerIp: 10,
  maxConnectionsTotal: 200,
  maxUpgradesPerIpPerMinute: 30,
  maxConnectionMs: 60 * 60 * 1000,
  maxTextChars: 8_000,
  maxSystemInstructionChars: 8_000,
  maxAudioBase64Chars: 200_000,
};

export interface LiveConnectParams {
  apiKey: string;
  /** Alias demandé (« live ») : le vrai modèle est choisi côté serveur depuis l'API (règle d'or). */
  model: string;
  /** Réflexion approfondie demandée par l'utilisateur. */
  thinking: boolean;
  /** Compte vérifié : remplacements de modèles mémorisés par uid + clé, jamais partagés. */
  uid: string;
  voiceName: string;
  systemInstruction: string;
  callbacks: {
    onmessage: (msg: any) => void;
    onerror: (err: any) => void;
    onclose: (evt: any) => void;
  };
}

export interface LiveSessionLike {
  /** Modèle réellement ouvert (peut différer de l'alias demandé). */
  model?: string;
  close?: () => void;
  sendRealtimeInput: (input: any) => void;
  sendClientContent: (input: any) => void;
}

export interface LiveGatewayDeps {
  isOriginAllowed: (origin: string | undefined, host: string | undefined) => boolean;
  verifyToken: (token: string) => Promise<FirebaseClaims | null>;
  isAdmin: (claims: FirebaseClaims) => boolean;
  isValidApiKey: (key: unknown) => boolean;
  /** Clé Gemini du serveur (vide si le repli serveur est désactivé) : réservée aux administrateurs. */
  serverKey: () => string;
  sanitizeVoice: (voice: unknown) => string;
  connectLive: (params: LiveConnectParams) => Promise<LiveSessionLike>;
  limits?: Partial<LiveLimits>;
  now?: () => number;
  log?: (...args: unknown[]) => void;
}

const DEFAULT_SYSTEM_INSTRUCTION = "Tu es l'assistant vocal Nexus IA, réactif, ultra-fluide, concis et empathique.";
/** Le client demande l'alias « live » ; les anciens noms (pages en cache) sont ramenés au même alias. */
const LIVE_ALIAS = 'live';
const LEGACY_THINKING_MODELS = new Set(['gemini-3.8-live-extended-thinking', 'live-thinking']);

/**
 * Extrait d'un message serveur Gemini Live ce que le navigateur doit recevoir. Les transcriptions arrivent
 * dans `inputTranscription` / `outputTranscription` (SDK @google/genai) : l'ancien code lisait
 * `inputAudioTranscription` / `outputAudioTranscription` (noms des champs de CONFIGURATION) et ne relayait
 * donc jamais aucun texte — la conversation vocale n'apparaissait pas dans le chat.
 */
export function liveServerFrames(liveMsg: any): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const sc = liveMsg?.serverContent;
  if (!sc) {
    if (liveMsg?.goAway) out.push({ type: 'go_away' });
    return out;
  }
  if (sc.interrupted) out.push({ type: 'interrupted', interrupted: true });
  const inputText = sc.inputTranscription?.text ?? sc.inputAudioTranscription?.text;
  if (typeof inputText === 'string' && inputText) out.push({ type: 'user_transcript', text: inputText });
  // TOUTES les parties audio du message sont relayées (sinon trous et claquements à chaque raccord).
  for (const part of sc.modelTurn?.parts ?? []) {
    const mime = String(part?.inlineData?.mimeType ?? 'audio/pcm');
    if (part?.inlineData?.data && mime.startsWith('audio/')) out.push({ type: 'audio', audio: part.inlineData.data });
  }
  const outputText = sc.outputTranscription?.text ?? sc.outputAudioTranscription?.text;
  if (typeof outputText === 'string' && outputText) out.push({ type: 'model_transcript', text: outputText });
  if (sc.turnComplete) out.push({ type: 'turn_complete', turnComplete: true });
  return out;
}

export function clientIpOf(req: http.IncomingMessage): string {
  // `trust proxy` = 1 côté Express : seule l'entrée ajoutée par NOTRE proxy (la dernière) est fiable.
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff.join(',') : xff;
  const last = raw?.split(',').map((s) => s.trim()).filter(Boolean).pop();
  return last || req.socket.remoteAddress || 'unknown-ip';
}

function headerToken(req: http.IncomingMessage): string {
  const h = req.headers['x-id-token'];
  const v = Array.isArray(h) ? h[0] : h;
  return typeof v === 'string' ? v.trim() : '';
}

export function attachLiveGateway(server: http.Server, deps: LiveGatewayDeps) {
  const limits: LiveLimits = { ...DEFAULT_LIVE_LIMITS, ...(deps.limits || {}) };
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((...a: unknown[]) => console.warn(...a));
  const wss = new WebSocketServer({ noServer: true, maxPayload: limits.maxPayloadBytes });

  let total = 0;
  const perIp = new Map<string, number>();
  const perUid = new Map<string, number>();
  const upgradeHits = new Map<string, number[]>();

  const bump = (m: Map<string, number>, k: string, d: number) => {
    const v = (m.get(k) || 0) + d;
    if (v <= 0) m.delete(k);
    else m.set(k, v);
  };

  const upgradeAllowed = (ip: string): boolean => {
    const t = now();
    const recent = (upgradeHits.get(ip) || []).filter((x) => t - x < 60_000);
    if (recent.length >= limits.maxUpgradesPerIpPerMinute) {
      upgradeHits.set(ip, recent);
      return false;
    }
    recent.push(t);
    upgradeHits.set(ip, recent);
    if (upgradeHits.size > 5_000) {
      for (const [k, v] of upgradeHits) if (!v.some((x) => t - x < 60_000)) upgradeHits.delete(k);
    }
    return true;
  };

  const reject = (socket: import('node:stream').Duplex, status: number, text: string) => {
    try {
      socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    } catch { /* socket déjà fermé */ }
    socket.destroy();
  };

  server.on('upgrade', (request, socket, head) => {
    try {
      const pathname = request.url ? new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname : '';
      if (pathname !== '/api/live' && pathname !== '/live') return;
      if (!deps.isOriginAllowed(request.headers.origin, request.headers.host)) {
        socket.destroy();
        return;
      }
      const ip = clientIpOf(request);
      if (!upgradeAllowed(ip)) return reject(socket, 429, 'Too Many Requests');
      if (total >= limits.maxConnectionsTotal || (perIp.get(ip) || 0) >= limits.maxConnectionsPerIp) {
        return reject(socket, 503, 'Service Unavailable');
      }
      wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket, request: http.IncomingMessage) => {
    const ip = clientIpOf(request);
    total += 1;
    bump(perIp, ip, 1);

    let uid = '';
    let claims: FirebaseClaims | null = null;
    let authenticating = false;
    let session: LiveSessionLike | null = null;
    let isSessionActive = false;
    let released = false;
    let windowStart = now();
    let windowCount = 0;

    const release = () => {
      if (released) return;
      released = true;
      total -= 1;
      bump(perIp, ip, -1);
      if (uid) bump(perUid, uid, -1);
    };
    const cleanupSession = () => {
      isSessionActive = false;
      if (session) {
        try { session.close?.(); } catch { /* déjà fermée */ }
        session = null;
      }
    };
    const send = (payload: unknown) => {
      if (clientWs.readyState === WebSocket.OPEN) clientWs.send(JSON.stringify(payload));
    };
    const denyAndClose = (code: number, error: string, errCode: string) => {
      send({ type: 'error', error, code: errCode });
      try { clientWs.close(code, errCode); } catch { /* déjà fermé */ }
    };

    const handshakeTimer = setTimeout(() => {
      if (!uid) denyAndClose(LIVE_CLOSE_UNAUTHORIZED, 'Connexion à votre compte requise pour la voix en direct.', 'AUTH_REQUIRED');
    }, limits.handshakeTimeoutMs);
    handshakeTimer.unref?.();
    const lifetimeTimer = setTimeout(() => {
      denyAndClose(1000, 'Session vocale terminée (durée maximale atteinte).', 'SESSION_TIMEOUT');
    }, limits.maxConnectionMs);
    lifetimeTimer.unref?.();

    /** Identité vérifiée (jamais lue depuis un champ libre) ; réserve la place du compte. */
    const authenticate = async (token: string): Promise<boolean> => {
      let verified: FirebaseClaims | null = null;
      try {
        verified = token ? await deps.verifyToken(token) : null;
      } catch {
        verified = null;
      }
      if (!verified?.sub) {
        denyAndClose(LIVE_CLOSE_UNAUTHORIZED, 'Connexion à votre compte requise pour la voix en direct.', 'AUTH_REQUIRED');
        return false;
      }
      if ((perUid.get(verified.sub) || 0) >= limits.maxConnectionsPerUid) {
        denyAndClose(LIVE_CLOSE_RATE_LIMIT, 'Trop de sessions vocales ouvertes sur ce compte.', 'TOO_MANY_SESSIONS');
        return false;
      }
      if (released) return false; // la socket s'est fermée pendant la vérification
      uid = verified.sub;
      claims = verified;
      bump(perUid, uid, 1);
      clearTimeout(handshakeTimer);
      return true;
    };

    const onInit = async (msg: Record<string, any>) => {
      const thinking = msg.thinking === true || LEGACY_THINKING_MODELS.has(msg.model);
      const voiceName = deps.sanitizeVoice(msg.voiceName);
      const systemInstruction =
        typeof msg.systemInstruction === 'string' && msg.systemInstruction.trim()
          ? msg.systemInstruction.slice(0, limits.maxSystemInstructionChars)
          : DEFAULT_SYSTEM_INSTRUCTION;

      let effectiveKey = deps.isValidApiKey(msg.apiKey) ? String(msg.apiKey).trim() : '';
      if (!effectiveKey && claims && deps.isAdmin(claims) && deps.isValidApiKey(deps.serverKey())) {
        effectiveKey = deps.serverKey().trim();
      }
      if (!effectiveKey) {
        send({ type: 'error', error: 'Ajoutez votre clé Gemini (Coffre API) pour parler en direct avec Nexus.', code: 'MISSING_API_KEY' });
        return;
      }

      try {
        cleanupSession();
        const opened = await deps.connectLive({
          apiKey: effectiveKey,
          model: LIVE_ALIAS,
          thinking,
          uid,
          voiceName,
          systemInstruction,
          callbacks: {
            onmessage: (liveMsg: any) => {
              if (clientWs.readyState !== WebSocket.OPEN) return;
              for (const frame of liveServerFrames(liveMsg)) send(frame);
            },
            onerror: (err: any) => {
              log('[Gemini Live Session error]:', redactSecrets(String(err?.message || err)));
              send({ type: 'error', error: 'La connexion avec le service vocal Google a été coupée.' });
            },
            onclose: (closeEvt: any) => {
              isSessionActive = false;
              // Code et motif de fermeture côté Google : utiles à l'utilisateur (quota, clé, modèle, durée).
              send({ type: 'session_closed', code: closeEvt?.code ?? null, reason: redactSecrets(String(closeEvt?.reason ?? '')).slice(0, 300) });
            },
          },
        });
        if (released || clientWs.readyState !== WebSocket.OPEN) {
          // Le navigateur est parti pendant l'ouverture : ne laisser aucune session Google ouverte.
          try { opened.close?.(); } catch { /* déjà fermée */ }
          return;
        }
        session = opened;
        isSessionActive = true;
        send({ type: 'ready', model: opened.model || LIVE_ALIAS, voiceName });
      } catch (err: any) {
        log('[Live API connect failed]:', redactSecrets(String(err?.stack || err?.message || err)));
        if (err && typeof err === 'object' && 'reason' in err && ('code' in err)) {
          // Refus de Google pendant l'ouverture (clé, quota, modèle) : même message clair que pour une fermeture.
          send({ type: 'session_closed', code: (err as any).code ?? null, reason: redactSecrets(String((err as any).reason ?? '')).slice(0, 300) });
          return;
        }
        send({ type: 'error', error: "Impossible d'ouvrir la session vocale. Vérifiez votre clé Gemini puis réessayez." });
      }
    };

    clientWs.on('message', async (rawData: RawData, isBinary: boolean) => {
      try {
        // Débit : fenêtre d'une seconde.
        const t = now();
        if (t - windowStart >= 1000) {
          windowStart = t;
          windowCount = 0;
        }
        windowCount += 1;
        if (windowCount > limits.maxMessagesPerSecond) {
          denyAndClose(LIVE_CLOSE_RATE_LIMIT, 'Trop de messages envoyés trop vite.', 'RATE_LIMITED');
          return;
        }
        if (isBinary) return;

        let msg: Record<string, any>;
        try {
          const parsed = JSON.parse(rawData.toString());
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
          msg = parsed;
        } catch {
          return;
        }

        // Poignée de main : le premier message DOIT être `init` avec un jeton Firebase valide.
        if (!uid) {
          if (authenticating) return;
          if (!(msg.type === 'init' || msg.action === 'init')) {
            denyAndClose(LIVE_CLOSE_UNAUTHORIZED, 'Connexion à votre compte requise pour la voix en direct.', 'AUTH_REQUIRED');
            return;
          }
          authenticating = true;
          const token = headerToken(request) || (typeof msg.idToken === 'string' ? msg.idToken : '');
          const ok = await authenticate(token);
          authenticating = false;
          if (!ok) return;
          await onInit(msg);
          return;
        }

        if (msg.type === 'init' || msg.action === 'init') {
          await onInit(msg);
          return;
        }

        if (typeof msg.audio === 'string' && isSessionActive && session) {
          if (msg.audio.length > limits.maxAudioBase64Chars) return;
          const mimeType = typeof msg.mimeType === 'string' && /^audio\/pcm(;rate=\d{4,6})?$/.test(msg.mimeType) ? msg.mimeType : 'audio/pcm;rate=16000';
          session.sendRealtimeInput({ audio: { data: msg.audio, mimeType } });
          return;
        }

        if (typeof msg.text === 'string' && msg.text && isSessionActive && session) {
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.slice(0, limits.maxTextChars) }] }],
            turnComplete: true,
          });
        }
      } catch (e: any) {
        log('[Live API WS payload error]:', redactSecrets(String(e?.message || e)));
      }
    });

    clientWs.on('close', () => {
      clearTimeout(handshakeTimer);
      clearTimeout(lifetimeTimer);
      cleanupSession();
      release();
    });
    clientWs.on('error', () => {
      clearTimeout(handshakeTimer);
      clearTimeout(lifetimeTimer);
      cleanupSession();
      release();
    });
  });

  return {
    wss,
    stats: () => ({ total, perIp: new Map(perIp), perUid: new Map(perUid) }),
    close: () => {
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
