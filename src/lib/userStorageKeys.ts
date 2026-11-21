/**
 * Utilitaires d'isolation stricte des clés de stockage locales et Cloud.
 * Empêche tout partage ou fuite de sessions / clés API entre utilisateurs ou sessions invités.
 */

export const ACTIVE_USER_UID_STORAGE_KEY = 'cockpit_active_user_uid';
export const LAST_ACTIVE_UID_STORAGE_KEY = 'cockpit_last_active_uid';

export const getUserStorageKey = (userId: string | null | undefined, key: string): string => {
  if (!userId) return `cockpit_session_unauth_${key}`;
  return `cockpit_usr_${userId}_${key}`;
};

export const getUserApiKeyStorageKey = (userId?: string | null): string => {
  if (!userId) return 'cockpit_api_keys_unauth';
  return `cockpit_api_keys_usr_${userId}`;
};

/**
 * Le premier événement Firebase « pas d'utilisateur » (chargement invité) ne doit
 * pas vider le coffre ni l'historique invité. Un vrai logout (il y avait un compte
 * authentifié pendant cette session) doit au contraire éviter de recopier les clés
 * du compte dans le coffre invité.
 */
export function shouldClearGuestSessionOnUnauth(hadAuthenticatedUser: boolean): boolean {
  return hadAuthenticatedUser === true;
}


/** Clé de stockage des serveurs MCP par compte (`cockpit_mcp_servers_usr_<uid>`). */
export const getMcpServersStorageKey = (userId?: string | null): string => {
  if (!userId) return 'cockpit_mcp_servers_unauth';
  return `cockpit_mcp_servers_usr_${userId}`;
};

/**
 * Indique si une clé de stockage local contient des données de compte qui ne doivent
 * JAMAIS être supprimées par un reset d'interface (ErrorBoundary) :
 * clés API, sessions d'authentification, préférences de compte et identité active.
 */
export function isProtectedAccountStorageKey(key: string): boolean {
  if (!key) return false;
  return (
    key.startsWith('cockpit_api_keys') ||
    key.startsWith('cockpit_account_settings') ||
    key.includes('account_settings') ||
    key.startsWith('cockpit_mcp_servers') ||
    // Historique des conversations : jamais effacé par un reset d'interface.
    /^cockpit_(usr_.+|session_unauth)_conversations$/.test(key) ||
    /wildcard_library$/.test(key) ||
    /wildcard_photo_/.test(key) ||
    key.startsWith('firebase:auth') ||
    key.includes('firebase:authUser') ||
    ['nexus_theme_local_choice', 'laptek_studio_theme', 'nexus_theme_mode'].includes(key) ||
    key === ACTIVE_USER_UID_STORAGE_KEY ||
    key === LAST_ACTIVE_UID_STORAGE_KEY
  );
}

/**
 * Reset d'interface (ErrorBoundary) : purge uniquement le cache transitoire.
 * Ne supprime jamais les clés API (`cockpit_api_keys*`), les sessions auth
 * (`firebase:auth*`) ni les préférences de compte (`cockpit_account_settings*`).
 */
export function clearTransientStoragePreservingAccount(storage?: Storage): void {
  const store =
    storage ?? (typeof localStorage !== 'undefined' ? localStorage : undefined);
  if (!store) return;
  const toRemove: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key && !isProtectedAccountStorageKey(key)) toRemove.push(key);
  }
  for (const key of toRemove) {
    try {
      store.removeItem(key);
    } catch {}
  }
}
