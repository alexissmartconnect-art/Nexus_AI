import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { clearServerIdTokenCache, getServerIdToken } from './serverIdentity';
import {
  countServerOnlyKeys,
  mergeRevealedKeys,
  revealAccountKeysFromServer,
} from './accountState';
import type { ApiKeyRecord } from '../types';

/**
 * Récupération sûre des clés « connues du seul serveur » (page Clés vide sur un nouvel appareil, export, sauvegarde).
 *
 * Le serveur ne renvoie les clés en clair qu'à une connexion de moins de 5 min. Si la session est plus ancienne,
 * on demande une ré-authentification (popup Google ou mot de passe), on renouvelle le jeton, puis on relit.
 * Jamais d'écriture ici : l'appelant décide quoi faire des clés récupérées.
 */
export type RecoverKeysResult =
  | { ok: true; apiKeys: ApiKeyRecord[]; recovered: number }
  | { ok: false; reason: 'not_signed_in' | 'password_required' | 'reauth_failed' | 'unavailable'; message: string };

/** Mode de ré-authentification possible pour l'utilisateur connecté. */
export function currentReauthMethod(): 'google' | 'password' | 'none' {
  const providers = auth?.currentUser?.providerData?.map((p) => p.providerId) ?? [];
  if (providers.includes('google.com')) return 'google';
  if (providers.includes('password')) return 'password';
  return 'none';
}

export async function recoverServerKeys(
  uid: string,
  current: ApiKeyRecord[],
  options: { password?: string } = {}
): Promise<RecoverKeysResult> {
  const user = auth?.currentUser;
  if (!user || user.uid !== uid) {
    return { ok: false, reason: 'not_signed_in', message: 'Connectez-vous à votre compte pour récupérer vos clés.' };
  }

  const before = countServerOnlyKeys(current);
  let first = await revealAccountKeysFromServer(uid);

  if (first.status === 'reauth_required') {
    try {
      const method = currentReauthMethod();
      if (method === 'google') {
        await reauthenticateWithPopup(user, googleProvider);
      } else if (method === 'password' && user.email) {
        if (!options.password) {
          return { ok: false, reason: 'password_required', message: 'Saisissez votre mot de passe pour confirmer que c’est bien vous.' };
        }
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, options.password));
      } else {
        return { ok: false, reason: 'reauth_failed', message: 'Reconnectez-vous (déconnexion puis connexion) pour récupérer vos clés.' };
      }
      clearServerIdTokenCache();
      await getServerIdToken(true);
      first = await revealAccountKeysFromServer(uid);
    } catch (e: any) {
      const cancelled = e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request';
      const wrongPassword = e?.code === 'auth/wrong-password' || e?.code === 'auth/invalid-credential';
      return {
        ok: false,
        reason: 'reauth_failed',
        message: cancelled
          ? 'Reconnexion annulée : vos clés restent enregistrées sur le serveur, rien n’a été modifié.'
          : wrongPassword
          ? 'Mot de passe incorrect.'
          : 'Reconnexion impossible pour le moment. Vos clés restent enregistrées sur le serveur, rien n’a été modifié.',
      };
    }
  }

  if (first.status !== 'revealed') {
    return {
      ok: false,
      reason: 'unavailable',
      message:
        first.status === 'reauth_required'
          ? 'Le serveur exige une connexion plus récente : reconnectez-vous puis réessayez.'
          : 'Le serveur ne répond pas pour le moment : réessayez dans un instant.',
    };
  }

  const merged = mergeRevealedKeys(current, first.apiKeys);
  const recovered = Math.max(0, before - countServerOnlyKeys(merged));
  return { ok: true, apiKeys: merged, recovered };
}

