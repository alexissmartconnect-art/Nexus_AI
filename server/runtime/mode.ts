/**
 * Mode d'exécution. Sécurité par défaut : tout ce qui n'est PAS explicitement
 * « development » ou « test » est traité comme la production.
 *
 * Pourquoi : `npm start` (node build/server.cjs) et la plupart des hébergements
 * mutualisés (Hostinger…) ne définissent pas NODE_ENV. L'ancien test
 * `NODE_ENV !== 'production'` y activait le mode développement : accès admin
 * ouvert à tous, clés serveur disponibles, middleware Vite qui sert le code source.
 */
export function isDevMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

export function isProductionMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isDevMode(env);
}

/**
 * Autorise la connexion à des serveurs MCP locaux (localhost, 127.x) quand
 * `NEXUS_ALLOW_LOCAL_MCP` est définie à `1`, `true` ou `yes`.
 * Par défaut : bloqué (sécurité Zero Trust).
 *
 * Usage : `NEXUS_ALLOW_LOCAL_MCP=1 npm run dev`
 * ou dans un fichier `.env` local.
 */
export function isLocalMcpAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  const v = (env.NEXUS_ALLOW_LOCAL_MCP || '').toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}
