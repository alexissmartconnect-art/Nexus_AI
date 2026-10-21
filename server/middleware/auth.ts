import type { NextFunction, Request, RequestHandler, Response } from 'express';
import crypto from 'crypto';

/**
 * ---------------------------------------------------------------------------
 *  ZERO TRUST — authentification administrateur côté serveur
 * ---------------------------------------------------------------------------
 *  HISTORIQUE / MENACE CORRIGÉE
 *  L'ancienne version se contentait de DÉCODER le payload d'un JWT en base64
 *  puis de comparer `iss`, `aud`, `exp` et l'`email`. Aucune signature n'était
 *  vérifiée : n'importe qui pouvait forger un token `{ alg: "none" }` contenant
 *  l'adresse e-mail d'un admin (les adresses et le project id étant lisibles
 *  dans le bundle) et obtenir les droits administrateur — donc l'usage des
 *  clés API serveur (Gemini, OpenAI, Groq, Anthropic…).
 *
 *  DÉSORMAIS
 *  1. La clé d'application (`APP_API_KEY`) : comparaison à temps constant.
 *  2. Un Firebase ID Token n'accorde l'accès qu'après VÉRIFICATION CRYPTOGRAPHIQUE
 *     de la signature RS256 avec les certificats publics de Google (JWKS/x509),
 *     `alg` strictement égale à `RS256`, `kid` obligatoire.
 *  3. Les en-têtes/body/query `x-user-email` ne sont plus jamais un facteur
 *     d'autorisation (supprimés : ils sont falsifiables côté client).
 *  4. En développement uniquement, accès ouvert volontairement (pas de clé
 *     ni de Firebase configurés localement).
 *
 *  Les règles de décision sont regroupées ICI et nulle part ailleurs :
 *  `server.ts` ré-exporte ces fonctions au lieu d'en garder une copie.
 * ---------------------------------------------------------------------------
 */

const APP_API_KEY = process.env.APP_API_KEY?.trim() || '';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

/** Project id Firebase (celui du cockpit). À surcharger par env si besoin. */
export const FIREBASE_PROJECT_ID =
  (process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim() || 'project-441137dc-d838-4c7b-88c');

const ALLOWED_FIREBASE_PROJECT_IDS = new Set(
  [
    FIREBASE_PROJECT_ID,
    'project-441137dc-d838-4c7b-88c',
    'gen-lang-client-0700027566',
  ].filter(Boolean),
);

/**
 * Endpoint des certificats publics signataires des ID Tokens Firebase
 * (même source que le Admin SDK). Surchargeable en test/Ci.
 */
const GOOGLE_CERTS_URL =
  process.env.FIREBASE_CERTS_URL?.trim() ||
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

/** Liste blanche des comptes administrateurs (comparaison insensible à la casse). */
export const ADMIN_EMAILS: string[] = Array.from(
  new Set(
    [
      'alexis.smartconnect@gmail.com',
      'laptek2607@gmail.com',
      ...(process.env.ADMIN_EMAILS || process.env.VITE_ADMIN_EMAILS || '')
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ].map((email) => email.toLowerCase()),
  ),
);

const ADMIN_EMAIL_SET = new Set(ADMIN_EMAILS);

/* -------------------------------------------------------------------------- */
/*  Utilitaires                                                               */
/* -------------------------------------------------------------------------- */

/** Comparaison à temps constant, insensible à la longueur du secret. */
function constantTimeEquals(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function bearerTokenOf(req?: Request): string {
  const header = (req?.headers?.['authorization'] as string) || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

/**
 * Jeton d'identité Firebase présenté par le client. Deux sources acceptées :
 * `x-id-token` (utilisé par le navigateur, car `Authorization` sert déjà à
 * transporter la clé API du fournisseur) puis `Authorization: Bearer <jwt>`
 * uniquement quand la valeur a bien la forme d'un JWT en 3 segments.
 */
export function idTokenCandidateOf(req?: Request): string {
  const direct = ((req?.headers?.['x-id-token'] as string) || (req?.headers?.['x-firebase-id-token'] as string) || '').trim();
  if (direct) return direct;
  const bearer = bearerTokenOf(req);
  return bearer.split('.').length === 3 ? bearer : '';
}

/** Les clés serveur sont désactivées par défaut en production et opt-in explicite. */
export function isServerKeyFallbackEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ALLOW_SERVER_KEY_FALLBACK === 'true' ||
    (env.NODE_ENV !== 'production' && env.ALLOW_SERVER_KEY_FALLBACK !== 'false');
}

/** Reconnaît les clés personnelles envoyées par les clients historiques et actuels. */
export function hasUserProvidedApiKey(req?: Request): boolean {
  if (!req) return false;
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const keyFields = [
    'apiKey', 'customKey', 'customApiKey', 'falApiKey', 'cloudflareApiToken',
    'openRouterKey', 'openrouterKey', 'groqKey', 'mistralKey', 'deepseekKey',
    'qwenKey', 'geminiKey', 'openaiKey', 'anthropicKey', 'kreaApiKey', 'minimaxApiKey', 'agnesApiKey',
  ];
  if (keyFields.some((field) => typeof body[field] === 'string' && (body[field] as string).trim())) return true;

  const apiKeys = body.apiKeys;
  const entries = Array.isArray(apiKeys)
    ? apiKeys
    : apiKeys && typeof apiKeys === 'object'
      ? Object.values(apiKeys as Record<string, unknown>)
      : [];
  if (entries.some((entry) => {
    if (typeof entry === 'string') return Boolean(entry.trim());
    if (!entry || typeof entry !== 'object') return false;
    const key = (entry as { key?: unknown }).key;
    return typeof key === 'string' && Boolean(key.trim());
  })) return true;

  const keyHeaders = [
    'x-api-key', 'x-gemini-key', 'x-gemini-api-key', 'x-openrouter-key', 'x-openrouter-api-key',
    'x-anthropic-key', 'x-anthropic-api-key', 'x-groq-key', 'x-groq-api-key',
    'x-mistral-key', 'x-mistral-api-key', 'x-openai-key', 'x-openai-api-key',
    'x-minimax-api-key', 'x-krea-api-key', 'x-agnes-api-key', 'x-fal-api-key',
    'x-cloudflare-api-token',
  ];
  return keyHeaders.some((header) => {
    const value = req.headers?.[header];
    return typeof value === 'string' && Boolean(value.trim());
  });
}

/** La clé d'application est-elle présentée et correcte ? */
export function hasValidAppKey(req?: Request): boolean {
  if (!APP_API_KEY || !req) return false;
  const headerKey = (req.headers?.['x-app-key'] as string) || '';
  const candidate = headerKey.trim() || bearerTokenOf(req);
  if (!candidate) return false;
  return constantTimeEquals(candidate, APP_API_KEY);
}

/* -------------------------------------------------------------------------- */
/*  Vérification de signature — Firebase ID Token                             */
/* -------------------------------------------------------------------------- */

/** kid -> PEM (certificat x509 fourni par Google, ou clé publique en test). */
export type SigningCertMap = Record<string, string>;

export interface FirebaseClaims {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
  firebase?: { sign_in_provider?: string };
  [key: string]: unknown;
}

export interface VerifyOptions {
  /** Project id attendu (défaut : FIREBASE_PROJECT_ID). */
  projectId?: string;
  /** Certificats fournis (tests / cache chaud) : on ne fetch pas si présent. */
  certs?: SigningCertMap;
  /** Injecteur du lot de certificats (tests, miroir interne). */
  loadCerts?: (force: boolean) => Promise<SigningCertMap>;
  /** Horloge injectable (tests). */
  nowMs?: number;
  /** Tolérance d'horloge sur iat, en secondes. */
  clockSkewSec?: number;
}

interface CertCache {
  certs: SigningCertMap;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;
let certInflight: Promise<SigningCertMap> | null = null;

/** Cache public (uniquement pour les tests/diagnostics). */
export function getSigningCertCacheInfo(): { size: number; expiresAtMs: number } | null {
  return certCache ? { size: Object.keys(certCache.certs).length, expiresAtMs: certCache.expiresAtMs } : null;
}

export function clearSigningCertCache(): void {
  certCache = null;
}

/**
 * Récupère les certificats publics Google (x509, `kid` -> PEM), avec cache
 * basé sur `Cache-Control: max-age` (plafonné à 24 h) et échec négatif brefs
 * (30 s) pour ne pas marteler le réseau. Échec = refus (jamais de repli « on
 * fait confiance au payload »).
 */
export async function fetchGoogleSigningCerts(force = false): Promise<SigningCertMap> {
  const now = Date.now();
  if (!force && certCache && certCache.expiresAtMs > now) return certCache.certs;
  if (certInflight) return certInflight;

  certInflight = (async () => {
    try {
      const response = await fetch(GOOGLE_CERTS_URL, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const certs = (await response.json()) as SigningCertMap;
      if (!certs || typeof certs !== 'object' || Object.keys(certs).length === 0) {
        throw new Error('réponse de certificats vide');
      }
      const maxAgeSec = /max-age=(\d+)/i.exec(response.headers.get('cache-control') || '')?.[1];
      const ttlMs = Math.min(Math.max(Number(maxAgeSec || 21600), 300), 24 * 3600 * 1000);
      certCache = { certs, expiresAtMs: Date.now() + ttlMs };
      return certs;
    } catch (err) {
      // Négatif-cache court : un réseau instable ne doit pas transformer
      // l'instance en admin ouvert, ni en déni de service permanent.
      certCache = { certs: certCache?.certs || {}, expiresAtMs: Date.now() + 30_000 };
      console.warn('[auth] certificats Firebase indisponibles -> tokens refusés :', (err as Error).message);
      return certCache.certs;
    } finally {
      certInflight = null;
    }
  })();

  return certInflight;
}

function decodeSegment<T>(segment: string): T | null {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

/** Vérifie la signature RSA-SHA256 d'un JWS contre un PEM (certificat ou clé publique). */
function verifyRs256(headerB64: string, payloadB64: string, signatureB64: string, pem: string): boolean {
  try {
    const key = crypto.createPublicKey(pem);
    return crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      key,
      Buffer.from(signatureB64, 'base64url'),
    );
  } catch {
    return false;
  }
}

/**
 * Vérifie un Firebase ID Token et retourne ses claims, ou `null` si le token
 * est invalide (signature, alg, audience, expiration, compte anonyme…).
 * Aucune décision d'autorisation n'est prise ici : uniquement la validité.
 */
export async function verifyFirebaseIdToken(rawToken: string, options: VerifyOptions = {}): Promise<FirebaseClaims | null> {
  const token = rawToken?.trim();
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  const header = decodeSegment<{ alg?: unknown; typ?: unknown; kid?: unknown }>(headerB64);
  if (!header) return null;
  // Allowlist stricte : `none`, HS256 (confusion d'algo) et tout le reste sont refusés.
  if (header.alg !== 'RS256') return null;
  if (typeof header.kid !== 'string' || !header.kid) return null;

  const claims = decodeSegment<FirebaseClaims>(payloadB64);
  if (!claims || typeof claims !== 'object') return null;

  const explicitProjectId = (
    options.projectId ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    ''
  ).trim();
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const skew = options.clockSkewSec ?? 30;

  if (typeof claims.aud !== 'string' || !claims.aud) return null;
  if (explicitProjectId) {
    if (claims.aud !== explicitProjectId) return null;
    if (claims.iss !== `https://securetoken.google.com/${explicitProjectId}`) return null;
  } else {
    if (!ALLOWED_FIREBASE_PROJECT_IDS.has(claims.aud)) return null;
    if (claims.iss !== `https://securetoken.google.com/${claims.aud}`) return null;
  }
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return null;
  if (typeof claims.iat === 'number' && claims.iat > nowSec + skew) return null;
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) return null;
  // Un token anonyme ou non rafraîchissable ne doit jamais donner les droits admin.
  if (claims.firebase?.sign_in_provider === 'anonymous') return null;

  const get = options.loadCerts ?? fetchGoogleSigningCerts;
  let certs = options.certs ?? (await get(false));
  let pem = certs[header.kid];
  if (!pem && !options.certs) {
    // Rotation de clés : un seul rechargage forcé avant de refuser.
    certs = await get(true);
    pem = certs[header.kid];
  }
  if (!pem) return null;

  if (!verifyRs256(headerB64, payloadB64, signatureB64, pem)) return null;

  return claims;
}

/** Le payload (déjà vérifié) appartient-il à la liste blanche d'admins ? */
export function isAdminClaims(claims: FirebaseClaims | null): claims is FirebaseClaims {
  if (!claims) return false;
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email) return false;
  if (claims.email_verified === false) return false;
  return ADMIN_EMAIL_SET.has(email);
}

/* -------------------------------------------------------------------------- */
/*  Contexte de requête                                                       */
/* -------------------------------------------------------------------------- */

const VERIFIED = Symbol.for('nexus.adminVerifiedClaims');

/** Marque une requête dont le token a été cryptographiquement vérifié. */
export function markAdminVerified(req: Request, claims: FirebaseClaims): void {
  (req as unknown as Record<symbol, FirebaseClaims>)[VERIFIED] = claims;
}

function isAdminVerified(req?: Request): boolean {
  if (!req) return false;
  return Boolean((req as unknown as Record<symbol, FirebaseClaims>)[VERIFIED]);
}

/**
 * Middleware à monter AVANT les routes : c'est le seul endroit qui fait le
 * travail asynchrone (vérification de signature). Les helpers sync
 * `isServerAdminUser()` ne font ensuite que lire la décision.
 *
 * Un token invalide n'interrompt pas la requête : il ne donne simplement pas
 * les droits admin (les routes non-admin continuent de fonctionner).
 */
export interface AdminContextOptions {
  /** Vérificateur injectable (tests, miroir de certificats interne). */
  verify?: (token: string) => Promise<FirebaseClaims | null>;
  /** Force la vérification même hors production (tests d'intégration). */
  force?: boolean;
}

export function createAdminAuthContextMiddleware(options: AdminContextOptions = {}): RequestHandler {
  const verify = options.verify ?? ((token: string) => verifyFirebaseIdToken(token));
  const force = options.force === true || Boolean(process.env.FIREBASE_FORCE_VERIFY);

  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (isAdminVerified(req) || hasValidAppKey(req)) return next();
      // En dev, pas de Firebase configuré : rien à vérifier.
      if (!IS_PRODUCTION && !force) return next();
      if (!req.path.startsWith('/api/')) return next();

      const token = idTokenCandidateOf(req);
      if (!token || token.split('.').length !== 3) return next();

      const claims = await verify(token);
      if (isAdminClaims(claims)) markAdminVerified(req, claims);
    } catch (err) {
      // Échec = refus, jamais « on accorde quand même ».
      console.warn('[auth] vérification de token échouée (refus) :', (err as Error).message);
    }
    return next();
  };
}

/**
 * Décision d'autorisation administrateur (synchronisée, sûre à appeler
 * partout : gestion de clés, routes, WebSocket).
 */
export function isServerAdminUser(req?: Request): boolean {
  if (!req) return false;
  if (hasValidAppKey(req)) return true;
  if (isAdminVerified(req)) return true;
  // Développement local : aucune source de vérité auth n'est configurée.
  if (!IS_PRODUCTION) return true;
  return false;
}

/* -------------------------------------------------------------------------- */
/*  Garde-fous de déploiement                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Fichiers qui ne doivent JAMAIS être servis au navigateur : bundle serveur,
 * source maps (elles contiennent le code source complet via `sourcesContent`),
 * points d'entrée Node, fichiers dot.
 */
export function isSensitiveStaticPath(rawUrl: string): boolean {
  const urlPath = (() => {
    try {
      return decodeURIComponent(String(rawUrl || '').split('?')[0].split('#')[0]);
    } catch {
      return String(rawUrl || '');
    }
  })();
  if (!urlPath) return false;
  const name = urlPath.split('/').filter(Boolean).pop() || '';
  if (/(^|\/)\./.test(urlPath)) return true; // dotfiles (.env, .git, .aws…)
  if (/\.map$/i.test(name)) return true; // source maps, y compris client
  if (/\.(cjs|mjs|node)$/i.test(name)) return true; // bundles serveur
  if (/^server\.(js|ts)$/i.test(name)) return true;
  if (/^(package|package-lock|tsconfig)(\.json)?$/i.test(name)) return true;
  if (/\.(tsbuildinfo|log|env|ini|toml|ya?ml|sql)$/i.test(name)) return true;
  return false;
}

/** Middleware Express de blocage, à monter avant `express.static`. */
export function createStaticShieldMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (isSensitiveStaticPath(req.originalUrl || req.url || '')) {
      res.status(404).end();
      return;
    }
    next();
  };
}

/**
 * Contrôle de cohérence au démarrage. En production, l'absence de clé
 * d'application désactive la barrière partagée x-app-key, mais ne désactive pas
 * la vérification des ID Tokens Firebase. Les droits admin continuent d'exiger
 * un token signé et une adresse e-mail dans la liste blanche.
 */
export function enforceProductionSafety(): void {
  const hasAppKey = Boolean(APP_API_KEY);

  if (IS_PRODUCTION && !hasAppKey) {
    console.warn(
      '\n[SECURITY] APP_API_KEY absente : la barrière partagée x-app-key est désactivée.' +
        ' Les droits administrateur Firebase restent vérifiés cryptographiquement ;' +
        ' vérifiez aussi que chaque route sensible a son propre contrôle d’accès.' +
        " Générer une clé : node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"\n",
    );
  }
  if (IS_PRODUCTION && process.env.ALLOW_SERVER_KEY_FALLBACK === 'true') {
    console.warn('[SECURITY] ALLOW_SERVER_KEY_FALLBACK=true : les clés serveur restent réservées aux comptes administrateurs vérifiés.');
  }
  if (IS_PRODUCTION && process.env.ENABLE_DEV_BYPASS === 'true') {
    console.warn('[SECURITY] ENABLE_DEV_BYPASS=true est ignoré en production.');
  }
  if (!IS_PRODUCTION) {
    console.log('[auth] environnement de développement : accès admin local ouvert (NODE_ENV != production).');
  }
}
