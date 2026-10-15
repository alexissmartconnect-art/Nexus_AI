/**
 * Utilitaires d'isolation stricte des clés de stockage locales et Cloud.
 * Empêche tout partage ou fuite de sessions / clés API entre utilisateurs ou sessions invités.
 */

export const ACTIVE_USER_UID_STORAGE_KEY = 'cockpit_active_user_uid';

export const getUserStorageKey = (userId: string | null | undefined, key: string): string => {
  if (!userId) return `cockpit_session_unauth_${key}`;
  return `cockpit_usr_${userId}_${key}`;
};

export const getUserApiKeyStorageKey = (userId?: string | null): string => {
  if (!userId) return 'cockpit_api_keys_unauth';
  return `cockpit_api_keys_usr_${userId}`;
};
