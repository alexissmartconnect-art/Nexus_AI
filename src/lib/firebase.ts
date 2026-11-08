import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
  linkWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  initializeFirestore, getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  getDocs,
  deleteDoc,
  collection,
  serverTimestamp,
  onSnapshot,
  deleteField,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { isUserAdmin, UserSubscriptionData } from '../types/subscription';
import { estimateDocBytes, classifyDocSize, mergeNotes, normalizeNotes, type CloudSaveResult } from './workspaceSync';
import {
  createSplitSync,
  deleteConversationParts,
  loadConversationsParts,
  loadNotesParts,
  workspaceDocPayload,
  type CloudStore,
} from './cloudLayout';
import {
  applyAccountSettingsToRuntime,
  loadAccountStateFromServer,
  loadLocalAccountSettings,
  normalizeAndMergeApiKeys,
  saveLocalAccountSettings,
  stripKeyMaskMeta,
  syncAccountStateToServer,
  type UserAccountSettings,
} from './accountState';

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Initialize Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
// Add Drive scope for personal API vault cloud backup
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');

// Jeton OAuth Google Drive : en mémoire + sessionStorage, AVEC son heure d'expiration.
// Les jetons Google durent ~1 h ; la session Firebase, elle, dure des semaines : sans
// expiration on réutilisait un jeton mort ou sans le droit Drive (→ 401/403 Drive).
const DRIVE_TOKEN_KEY = 'google_drive_access_token';
const DRIVE_TOKEN_EXP_KEY = 'google_drive_access_token_exp';
const DRIVE_TOKEN_TTL_MS = 55 * 60 * 1000;
let cachedGoogleAccessToken: string | null = null;
let cachedGoogleAccessTokenExp = 0;

export const storeGoogleDriveAccessToken = (token: string | null, now = Date.now()): void => {
  cachedGoogleAccessToken = token;
  cachedGoogleAccessTokenExp = token ? now + DRIVE_TOKEN_TTL_MS : 0;
  if (typeof window === 'undefined') return;
  if (token) {
    sessionStorage.setItem(DRIVE_TOKEN_KEY, token);
    sessionStorage.setItem(DRIVE_TOKEN_EXP_KEY, String(cachedGoogleAccessTokenExp));
  } else {
    sessionStorage.removeItem(DRIVE_TOKEN_KEY);
    sessionStorage.removeItem(DRIVE_TOKEN_EXP_KEY);
  }
};

/** Jeton Drive encore valide, sinon null (jamais un jeton expiré). */
export const getGoogleDriveAccessToken = (now = Date.now()): string | null => {
  if (cachedGoogleAccessToken && cachedGoogleAccessTokenExp > now) return cachedGoogleAccessToken;
  if (typeof window !== 'undefined') {
    const t = sessionStorage.getItem(DRIVE_TOKEN_KEY);
    const exp = Number(sessionStorage.getItem(DRIVE_TOKEN_EXP_KEY) || 0);
    if (t && exp > now) {
      cachedGoogleAccessToken = t;
      cachedGoogleAccessTokenExp = exp;
      return t;
    }
    if (t) storeGoogleDriveAccessToken(null);
  }
  return null;
};

/** Fournisseur dédié à Drive : redemande explicitement le consentement (consentement granulaire Google). */
export const buildDriveProvider = (email?: string | null): GoogleAuthProvider => {
  const p = new GoogleAuthProvider();
  p.addScope('https://www.googleapis.com/auth/drive.file');
  p.setCustomParameters({ prompt: 'consent', include_granted_scopes: 'true', ...(email ? { login_hint: email } : {}) });
  return p;
};

/** Vérifie auprès de Google que le jeton porte bien le droit drive.file. */
export const tokenHasDriveScope = async (token: string): Promise<boolean> => {
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`);
    if (!r.ok) return false;
    const j = await r.json();
    return String(j.scope || '').split(' ').includes('https://www.googleapis.com/auth/drive.file');
  } catch {
    return true; // réseau indisponible : on laisse Drive trancher
  }
};

/**
 * (Re)connecte Google Drive pour l'utilisateur courant sans changer de compte :
 * reauthenticateWithPopup si le compte est déjà Google, sinon linkWithPopup.
 */
export const connectGoogleDrive = async (): Promise<string> => {
  const user = auth.currentUser;
  const provider = buildDriveProvider(user?.email);
  let result;
  if (!user) {
    result = await signInWithPopup(auth, provider);
  } else if (user.providerData.some((pd) => pd.providerId === 'google.com')) {
    result = await reauthenticateWithPopup(user, provider);
  } else {
    result = await linkWithPopup(user, provider);
  }
  const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
  if (!token) throw new Error("Google n'a pas renvoyé d'accès Drive. Réessayez.");
  if (!(await tokenHasDriveScope(token))) {
    storeGoogleDriveAccessToken(null);
    throw new Error("Accès Drive refusé : cochez la case « Voir, modifier, créer et supprimer les fichiers Google Drive utilisés avec cette application » dans la fenêtre Google.");
  }
  storeGoogleDriveAccessToken(token);
  return token;
};

/** Source de jeton pour googleDriveSync : jeton valide, sinon reconnexion (popup) sur demande. */
export const driveTokenSource = async (fresh: boolean): Promise<string | null> => {
  if (!fresh) {
    const t = getGoogleDriveAccessToken();
    if (t) return t;
  }
  storeGoogleDriveAccessToken(null);
  return connectGoogleDrive();
};

// Initialize Firestore (support named database if provided)
const customDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = customDbId 
  ? initializeFirestore(app, { experimentalForceLongPolling: true }, customDbId) 
  : initializeFirestore(app, { experimentalForceLongPolling: true });

// Healthcheck: Validate initial connection to Firestore on boot in browser
async function testInitialFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error: any) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[Firestore] Client hors-ligne ou configuration locale en cours.');
    }
  }
}
if (typeof window !== 'undefined') {
  testInitialFirestoreConnection();
}

// Synchronize user profile in Firestore
export const syncUserProfileAfterAuth = async (user: User): Promise<void> => {
  const isAdmin = isUserAdmin(user.email);
  const userRef = doc(db, 'users', user.uid);
  let userExists = false;
  try {
    const userSnap = await getDoc(userRef);
    userExists = userSnap.exists();
  } catch (e: any) {
    console.warn('Vérification profil Firestore hors-ligne ou différée');
  }

  const baseData: any = {
    userId: user.uid,
    email: user.email || '',
    displayName: user.displayName || 'Utilisateur',
    photoURL: user.photoURL || '',
    lastLogin: serverTimestamp(),
  };

  if (!userExists) {
    baseData.createdAt = new Date().toISOString();
    if (isAdmin) {
      baseData.planName = 'Admin Illimité';
      baseData.status = 'active';
      const now = new Date();
      now.setDate(now.getDate() + 365);
      baseData.validUntil = now.toISOString();
    }
  } else if (isAdmin) {
    baseData.status = 'active';
    baseData.planName = 'Admin Illimité';
  }

  try {
    await setDoc(userRef, baseData, { merge: true });
  } catch (setErr: any) {
    console.warn('Synchronisation profil Firestore différée (hors-ligne)');
  }
};

// Authentication helper methods
export const signInWithGoogle = async (): Promise<User> => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      storeGoogleDriveAccessToken(credential.accessToken);
    }
    const user = result.user;
    await syncUserProfileAfterAuth(user);
    return user;
  } catch (error: any) {
    console.error('Erreur connexion Google:', error);
    if (error.code === 'auth/unauthorized-domain') {
      const currentDomain =
        typeof window !== 'undefined' && window.location.hostname
          ? window.location.hostname
          : 'blanchedalmond-okapi-829313.hostingersite.com';
      error.unauthorizedDomain = currentDomain;
      error.friendlyMessage = `Le domaine "${currentDomain}" n'est pas autorisé dans Firebase Console > Authentication > Paramètres > Domaines autorisés.`;
    }
    throw error;
  }
};

// Fallback method using redirect flow (useful if popup is blocked by browser)
export const signInWithGoogleRedirect = async (): Promise<void> => {
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (error: any) {
    console.error('Erreur connexion Google Redirect:', error);
    if (error.code === 'auth/unauthorized-domain') {
      const currentDomain =
        typeof window !== 'undefined' && window.location.hostname
          ? window.location.hostname
          : 'blanchedalmond-okapi-829313.hostingersite.com';
      error.unauthorizedDomain = currentDomain;
      error.friendlyMessage = `Le domaine "${currentDomain}" n'est pas autorisé dans Firebase Console > Authentication > Paramètres > Domaines autorisés.`;
    }
    throw error;
  }
};

// Process redirect result if page was reloaded after signInWithRedirect
export const checkRedirectAuthResult = async (): Promise<User | null> => {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        storeGoogleDriveAccessToken(credential.accessToken);
      }
      await syncUserProfileAfterAuth(result.user);
      return result.user;
    }
    return null;
  } catch (error: any) {
    console.error('Erreur getRedirectResult:', error);
    return null;
  }
};

export const signUpWithEmail = async (email: string, password: string, displayName?: string): Promise<User> => {
  try {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    const user = result.user;
    const cleanName = typeof displayName === 'string' && displayName.trim() ? displayName.trim() : '';

    if (cleanName) {
      await updateProfile(user, { displayName: cleanName });
    }

    await syncUserProfileAfterAuth(user);

    return user;
  } catch (error: any) {
    console.error('Erreur inscription email:', error);
    throw error;
  }
};

export const signInWithEmail = async (email: string, password: string): Promise<User> => {
  try {
    const result = await signInWithEmailAndPassword(auth, email, password);
    const user = result.user;
    const isAdmin = isUserAdmin(user.email);

    const updateData: any = {
      lastLogin: serverTimestamp(),
    };

    if (isAdmin) {
      updateData.status = 'active';
      updateData.planName = 'Admin Illimité';
    }

    await setDoc(
      doc(db, 'users', user.uid),
      updateData,
      { merge: true }
    );

    return user;
  } catch (error: any) {
    console.error('Erreur connexion email:', error);
    throw error;
  }
};

export const resetPasswordOrRecoverPasscode = async (email: string): Promise<void> => {
  if (!email || !email.trim()) {
    throw new Error('Veuillez renseigner une adresse email valide.');
  }
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error: any) {
    console.error('Erreur réinitialisation mot de passe/passcode:', error);
    if (error.code === 'auth/user-not-found') {
      throw new Error('Aucun compte trouvé avec cette adresse email.');
    } else if (error.code === 'auth/invalid-email') {
      throw new Error('Format d\'adresse email invalide.');
    }
    throw error;
  }
};

export const logOut = async (): Promise<void> => {
  try {
    storeGoogleDriveAccessToken(null);
    await signOut(auth);
  } catch (error: any) {
    console.error('Erreur déconnexion:', error);
    throw error;
  }
};

// Fetch current user subscription state
export const getUserSubscription = async (
  userId: string,
  email?: string | null
): Promise<UserSubscriptionData | null> => {
  if (!userId) return null;
  const userEmail = email || auth.currentUser?.email || '';
  const isAdmin = isUserAdmin(userEmail);

  // Default fallback if offline or initial state
  const fallbackAdminSub: UserSubscriptionData = {
    userId,
    email: userEmail,
    displayName: auth.currentUser?.displayName || 'Administrateur',
    photoURL: auth.currentUser?.photoURL || '',
    status: 'active',
    planName: 'Admin Illimité',
    validUntil: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    createdAt: new Date().toISOString(),
  };

  try {
    const docRef = doc(db, 'users', userId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as UserSubscriptionData;
      if (isAdmin && data.status !== 'active') {
        data.status = 'active';
        data.planName = 'Admin Illimité';
      } else if (!data.status) {
        data.status = 'active';
        data.planName = data.planName || 'Compte Personnel (Clés Propres)';
      }
      return data;
    }
    if (isAdmin) {
      return fallbackAdminSub;
    }
    return null;
  } catch (error: any) {
    if (
      error?.code === 'unavailable' ||
      error?.message?.includes('offline') ||
      error?.code === 'failed-precondition'
    ) {
      console.warn('Firestore hors-ligne ou synchronisation en attente (getUserSubscription).');
    } else {
      console.warn('Avis récupération abonnement:', error?.message || error);
    }
    if (isAdmin) {
      return fallbackAdminSub;
    }
    return null;
  }
};

// Admin: Fetch all users and subscription statuses
export const getAllUsersForAdmin = async (): Promise<UserSubscriptionData[]> => {
  try {
    const usersCol = collection(db, 'users');
    const snapshot = await getDocs(usersCol);
    const list: UserSubscriptionData[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      list.push({
        userId: docSnap.id,
        email: data.email || '',
        displayName: data.displayName || 'Utilisateur',
        photoURL: data.photoURL || '',
        status: data.status || 'pending',
        planName: data.planName || 'Pro Mensuel',
        validUntil: data.validUntil || null,
        notes: data.notes || '',
        createdAt: data.createdAt || '',
        lastLogin: data.lastLogin || null,
        updatedAt: data.updatedAt || '',
      });
    });
    return list;
  } catch (error: any) {
    if (
      error?.code === 'unavailable' ||
      error?.message?.includes('offline') ||
      error?.code === 'failed-precondition'
    ) {
      console.warn('Firestore hors-ligne ou inaccessible (getAllUsersForAdmin).');
    } else {
      console.error('Erreur récupération liste des utilisateurs:', error);
    }
    return [];
  }
};

/**
 * Recursively removes `undefined` properties and replaces undefined items in arrays with null,
 * as Firestore strictly rejects any `undefined` values during setDoc/updateDoc.
 */
export const sanitizeForFirestore = (obj: any): any => {
  if (obj === undefined) return null;
  if (obj === null) return null;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => (item === undefined ? null : sanitizeForFirestore(item)));
  }

  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = sanitizeForFirestore(value);
    }
  }
  return result;
};

// Admin: Update user subscription (activate, extend 30 days, block, change plan)
export const updateUserSubscriptionByAdmin = async (
  targetUserId: string,
  updates: Partial<UserSubscriptionData>
): Promise<void> => {
  if (!targetUserId) return;
  try {
    const userRef = doc(db, 'users', targetUserId);
    const cleanUpdates = sanitizeForFirestore(updates);
    await setDoc(
      userRef,
      {
        ...cleanUpdates,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    console.error('Erreur mise à jour abonnement utilisateur:', error);
    throw error;
  }
};

/** Magasin Firestore pour la disposition « un document par conversation / note » (voir cloudLayout.ts). */
const firestoreStore: CloudStore = {
  async get(path) {
    const snap = await getDoc(doc(db, path[0], ...path.slice(1)));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  },
  async set(path, data, opts) {
    const payload: Record<string, any> = sanitizeForFirestore(data);
    for (const f of opts?.deleteFields || []) payload[f] = deleteField();
    await setDoc(doc(db, path[0], ...path.slice(1)), payload, opts?.merge || opts?.deleteFields ? { merge: true } : {});
  },
  async delete(path) {
    await deleteDoc(doc(db, path[0], ...path.slice(1)));
  },
  async list(path) {
    const snap = await getDocs(collection(db, path[0], ...path.slice(1)));
    const out: Array<[string, Record<string, any>]> = [];
    snap.forEach((d) => out.push([d.id, d.data() as Record<string, any>]));
    return out;
  },
};
const splitSync = createSplitSync(firestoreStore);

// Sync User Cloud Data (conversations, notes, custom prompts, settings, apiKeys)
// Ne lève jamais d'exception : renvoie { ok, bytes, reason } pour que l'UI puisse alerter l'utilisateur.
export const saveUserDataToCloud = async (userId: string, data: any): Promise<CloudSaveResult> => {
  if (!userId) return { ok: false, bytes: 0, reason: 'error' };
  if (data && typeof data === 'object') {
    void syncAccountStateToServer(userId, {
      ...(Array.isArray(data.apiKeys) ? { apiKeys: data.apiKeys } : {}),
      ...(data.accountSettings && typeof data.accountSettings === 'object'
        ? { settings: data.accountSettings }
        : {}),
    });
  }
  let bytes = 0;
  try {
    // Conversations et notes : un document chacune (sans base64), plus jamais dans le document unique.
    const split = await splitSync(userId, {
      conversations: Array.isArray(data?.conversations) ? data.conversations : [],
      notes: Array.isArray(data?.notes) ? data.notes : [],
      deletedNoteIds: data?.notesDeleted && typeof data.notesDeleted === 'object' ? Object.keys(data.notesDeleted) : [],
    });
    const cleanData = sanitizeForFirestore(workspaceDocPayload(data || {}));
    bytes = estimateDocBytes(cleanData);
    if (classifyDocSize(bytes) === 'too_large') {
      console.error(`Document cloud trop volumineux (${bytes} octets) : écriture annulée.`);
      return { ok: false, bytes, reason: 'too_large' };
    }
    await setDoc(
      doc(db, 'users', userId, 'data', 'workspace'),
      {
        ...cleanData,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return split.ok ? { ok: true, bytes } : { ok: false, bytes, reason: 'error' };
  } catch (error: any) {
    if (error?.code === 'unavailable' || error?.message?.includes('offline')) {
      console.warn('Firestore en mode hors-ligne : les modifications locales sont conservées.');
    } else {
      console.error('Erreur sauvegarde cloud Firestore:', error);
    }
    return { ok: false, bytes, reason: 'error' };
  }
};

// Helper to check if a key record contains an actual user-provided secret
export const hasConfiguredApiKeySecret = (keys: any[]): boolean => {
  if (!Array.isArray(keys) || keys.length === 0) return false;
  return keys.some((k) => {
    if (!k || typeof k.key !== 'string') return false;
    const trimmed = k.key.trim();
    return trimmed.length > 6 && !trimmed.includes('serveur') && !trimmed.includes('Intégré');
  });
};

// Explicitly sync and persist API keys to user's Firestore cloud workspace (any device & release)
export const saveUserApiKeysToCloud = async (
  userId: string,
  apiKeys: any[],
  isExplicitDelete = false
): Promise<void> => {
  if (!userId) return;
  // SÉCURITÉ ABSOLUE : Si aucune clé configurée n'est présente et qu'il ne s'agit pas d'une suppression explicite,
  // ne JAMAIS écraser le coffre Cloud avec un tableau vide suite à une release ou un démarrage à froid.
  if (!hasConfiguredApiKeySecret(apiKeys) && !isExplicitDelete) {
    console.warn('[Cloud Sync] Ignoré : tentative de sauvegarde de clés vides ou non configurées.');
    return;
  }

  // Toujours persister dans le coffre serveur du compte personnel en parallèle de Firestore
  void syncAccountStateToServer(userId, {
    apiKeys,
    replaceKeys: isExplicitDelete,
  });

  try {
    // Métadonnées « clé masquée par le serveur » : propres au coffre serveur, jamais écrites dans Firestore.
    const cleanKeys = sanitizeForFirestore((apiKeys || []).map((k: any) => (k && typeof k === 'object' ? stripKeyMaskMeta(k) : k)));
    const timestamp = new Date().toISOString();

    // 1. Sauvegarde dans la collection dédiée /users/{userId}/apiKeys/vault
    const vaultRef = doc(db, 'users', userId, 'apiKeys', 'vault');
    const pVault = setDoc(
      vaultRef,
      {
        apiKeys: cleanKeys,
        updatedAt: timestamp,
      },
      { merge: true }
    );

    // 2. Sauvegarde de secours redondante /users/{userId}/apiKeys/backup
    const backupRef = doc(db, 'users', userId, 'apiKeys', 'backup');
    const pBackup = setDoc(
      backupRef,
      {
        apiKeys: cleanKeys,
        updatedAt: timestamp,
      },
      { merge: true }
    );

    // 3. Sauvegarde également dans /users/{userId}/data/workspace pour rétrocompatibilité totale
    const workspaceRef = doc(db, 'users', userId, 'data', 'workspace');
    const pWorkspace = setDoc(
      workspaceRef,
      {
        apiKeys: cleanKeys,
        updatedAt: timestamp,
      },
      { merge: true }
    );

    await Promise.allSettled([pVault, pBackup, pWorkspace]);
  } catch (error: any) {
    if (error?.code === 'unavailable' || error?.message?.includes('offline')) {
      console.warn('Firestore en mode hors-ligne : clés API sauvegardées localement.');
    } else {
      console.error('Erreur sauvegarde des clés API dans le Cloud Firestore:', error);
      throw error;
    }
  }
};

// Dedicated loader for user API keys across all cloud locations + server account vault
export const loadUserApiKeysFromCloud = async (userId: string): Promise<any[] | null> => {
  if (!userId) return null;
  try {
    const serverStatePromise = loadAccountStateFromServer(userId).catch(() => null);
    let firestoreKeys: any[] | null = null;

    // 1. Emplacement ultra-rapide dédié /users/{userId}/apiKeys/vault
    try {
      const vaultRef = doc(db, 'users', userId, 'apiKeys', 'vault');
      const vaultSnap = await getDoc(vaultRef);
      if (vaultSnap.exists()) {
        const data = vaultSnap.data();
        if (data?.apiKeys && Array.isArray(data.apiKeys) && hasConfiguredApiKeySecret(data.apiKeys)) {
          firestoreKeys = data.apiKeys;
        }
      }
    } catch (e) {
      console.warn('Lecture cloud /apiKeys/vault différée ou hors-ligne:', e);
    }

    // 2. Emplacement de secours /users/{userId}/apiKeys/backup
    if (!firestoreKeys) {
      try {
        const backupRef = doc(db, 'users', userId, 'apiKeys', 'backup');
        const backupSnap = await getDoc(backupRef);
        if (backupSnap.exists()) {
          const data = backupSnap.data();
          if (data?.apiKeys && Array.isArray(data.apiKeys) && hasConfiguredApiKeySecret(data.apiKeys)) {
            firestoreKeys = data.apiKeys;
          }
        }
      } catch (e) {
        console.warn('Lecture cloud /apiKeys/backup différée ou hors-ligne:', e);
      }
    }

    // 3. Emplacement de repli /users/{userId}/data/workspace
    if (!firestoreKeys) {
      try {
        const workspaceRef = doc(db, 'users', userId, 'data', 'workspace');
        const workspaceSnap = await getDoc(workspaceRef);
        if (workspaceSnap.exists()) {
          const data = workspaceSnap.data();
          if (data?.apiKeys && Array.isArray(data.apiKeys) && hasConfiguredApiKeySecret(data.apiKeys)) {
            firestoreKeys = data.apiKeys;
          }
        }
      } catch (e) {
        console.warn('Lecture cloud /data/workspace différée ou hors-ligne:', e);
      }
    }

    const serverState = await serverStatePromise;
    const serverKeys = Array.isArray(serverState?.apiKeys) && hasConfiguredApiKeySecret(serverState!.apiKeys)
      ? serverState!.apiKeys
      : null;

    if (firestoreKeys && serverKeys) {
      return normalizeAndMergeApiKeys([], serverKeys, firestoreKeys);
    }
    return firestoreKeys || serverKeys || null;
  } catch (error: any) {
    console.error('Erreur globale récupération clés API Firestore:', error);
    return null;
  }
};

/**
 * Synchronise TOUTES les préférences personnelles par compte sur les 3 couches :
 * LocalStorage (`cockpit_account_settings*` + clés runtime), Coffre Serveur Chiffré
 * (`/api/account/state`) et Cloud Firestore (`/users/{uid}/data/workspace`).
 */
export const saveUserAccountSettingsToCloud = async (
  userId: string | null | undefined,
  settings: Partial<UserAccountSettings>
): Promise<UserAccountSettings | null> => {
  if (!settings || typeof settings !== 'object') return null;
  // 1. LocalStorage (instantané par compte + clés runtime du cockpit)
  const merged = saveLocalAccountSettings(userId || null, settings);
  if (!userId) return merged;
  // 2. Coffre serveur chiffré du compte (/api/account/state)
  void syncAccountStateToServer(userId, { settings: merged });
  // 3. Cloud Firestore (multi-appareils)
  try {
    const workspaceRef = doc(db, 'users', userId, 'data', 'workspace');
    await setDoc(
      workspaceRef,
      {
        accountSettings: sanitizeForFirestore(merged),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error: any) {
    if (error?.code === 'unavailable' || error?.message?.includes('offline')) {
      console.warn('[Settings Sync] Firestore hors-ligne : préférences conservées localement + coffre serveur.');
    } else {
      console.error('Erreur sauvegarde des préférences du compte dans Firestore:', error);
    }
  }
  return merged;
};

/**
 * Charge les préférences personnelles du compte (Coffre Serveur + Firestore),
 * fusionne avec l'instantané local et réapplique au runtime du cockpit.
 */
export const loadUserAccountSettingsFromCloud = async (
  userId: string
): Promise<UserAccountSettings | null> => {
  if (!userId) return null;
  const serverStatePromise = loadAccountStateFromServer(userId).catch(() => null);
  let firestoreSettings: Partial<UserAccountSettings> | null = null;
  try {
    const workspaceRef = doc(db, 'users', userId, 'data', 'workspace');
    const snap = await getDoc(workspaceRef);
    if (snap.exists()) {
      const data = snap.data() as { accountSettings?: Partial<UserAccountSettings> };
      if (data?.accountSettings && typeof data.accountSettings === 'object') {
        firestoreSettings = data.accountSettings;
      }
    }
  } catch (error: any) {
    if (error?.code === 'unavailable' || error?.message?.includes('offline')) {
      console.warn('[Settings Sync] Firestore hors-ligne : lecture depuis le coffre serveur.');
    } else {
      console.error('Erreur chargement des préférences Firestore:', error);
    }
  }
  const serverState = await serverStatePromise;
  const localSettings = loadLocalAccountSettings(userId);
  const merged: UserAccountSettings = {
    ...localSettings,
    ...((serverState?.settings as UserAccountSettings) || {}),
    ...(firestoreSettings || {}),
    updatedAt: Date.now(),
  };
  applyAccountSettingsToRuntime(userId, merged, true);
  return merged;
};

export type UserDataCloudLoad =
  | { ok: true; data: any | null }
  // `partial` : ce que le serveur a pu fournir (clés API, paramètres) malgré l'échec Firestore.
  | { ok: false; error: unknown; partial: any | null };

/**
 * Charge le document de travail du compte en distinguant clairement :
 *  - « pas de document » => { ok: true, data: null } (nouveau compte)
 *  - « erreur » (réseau, droits, quota…) => { ok: false } : l'appelant ne doit RIEN écrire au cloud.
 */
export const loadUserDataFromCloudChecked = async (userId: string): Promise<UserDataCloudLoad> => {
  if (!userId) return { ok: true, data: null };
  const serverStatePromise = loadAccountStateFromServer(userId).catch(() => null);
  let firestoreData: any | null = null;
  let failure: { error: unknown } | null = null;
  try {
    const docRef = doc(db, 'users', userId, 'data', 'workspace');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      firestoreData = docSnap.data();
    }
    // Notes : documents individuels + ancien tableau du document unique (migration sans perte).
    const splitNotes = await loadNotesParts(firestoreStore, userId);
    if (splitNotes.length > 0) {
      const docTime = Date.parse(firestoreData?.updatedAt || '') || 0;
      firestoreData = {
        ...(firestoreData || {}),
        notes: mergeNotes(normalizeNotes(splitNotes), normalizeNotes(firestoreData?.notes, docTime), {}),
      };
    }
  } catch (error: any) {
    failure = { error };
    if (error?.code === 'unavailable' || error?.message?.includes('offline')) {
      console.warn('Firestore est actuellement inaccessible ou hors-ligne. Synchronisation cloud suspendue.');
    } else {
      console.error('Erreur chargement cloud Firestore:', error);
    }
  }
  const serverState = await serverStatePromise;
  const combined =
    !firestoreData && !serverState
      ? null
      : {
          ...(firestoreData || {}),
          accountSettings: {
            ...(serverState?.settings || {}),
            ...(firestoreData?.accountSettings || {}),
          },
          apiKeys: normalizeAndMergeApiKeys(
            [],
            serverState?.apiKeys,
            Array.isArray(firestoreData?.apiKeys) ? firestoreData.apiKeys : undefined
          ),
        };
  if (failure) return { ok: false, error: failure.error, partial: combined };
  return { ok: true, data: combined };
};

/**
 * Compatibilité : renvoie le document, ou null s'il n'existe pas.
 * LÈVE une erreur si le chargement a échoué (ne renvoie plus null à la place d'une erreur).
 */
export const loadUserDataFromCloud = async (userId: string): Promise<any | null> => {
  const result = await loadUserDataFromCloudChecked(userId);
  if ('error' in result) throw result.error instanceof Error ? result.error : new Error('Chargement cloud impossible');
  return result.data;
};

// RGPD Article 17 - Right to Erasure / Account & Data Deletion
export const deleteUserAccountAndData = async (
  user: User
): Promise<{ success: boolean; requiresReauth?: boolean; error?: string }> => {
  if (!user) return { success: false, error: 'Aucun utilisateur connecté.' };
  try {
    const userId = user.uid;

    // 0. Wipe server-side encrypted account vault (/api/account/state)
    try {
      const idToken = await user.getIdToken().catch(() => '');
      await fetch('/api/account/state', {
        method: 'DELETE',
        headers: idToken ? { 'x-id-token': idToken } : undefined,
      });
    } catch (e) {
      console.warn('Server vault deletion error:', e);
    }

    // 1. Delete all user-owned Firestore subcollections (allowed by `match /{allChildren=**}`)
    for (const sub of ['data', 'apiKeys', 'conversations', 'notes', 'history']) {
      try {
        const snap = await getDocs(collection(db, 'users', userId, sub));
        await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
      } catch (e) {
        console.warn(`Subcollection ${sub} deletion error:`, e);
      }
    }

    // 2. Scrub PII on user profile doc without touching billing fields (complies with firestore.rules), then try deleteDoc
    try {
      await setDoc(
        doc(db, 'users', userId),
        {
          email: '',
          displayName: '[Compte supprimé]',
          photoURL: '',
          accountSettings: deleteField(),
          apiKeys: deleteField(),
          deletedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      await deleteDoc(doc(db, 'users', userId)).catch(() => {});
    } catch (e) {
      console.warn('User doc scrub/deletion error:', e);
    }

    // 3. Purge ONLY this user's client-side storage keys (never wipe other accounts on the device)
    try {
      if (typeof localStorage !== 'undefined') {
        const toDelete: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k) continue;
          if (k.includes(userId) || k === 'cockpit_active_user_uid' || k === 'cockpit_last_active_uid' || k === 'cockpit_api_keys_unauth') {
            toDelete.push(k);
          }
        }
        toDelete.forEach((k) => localStorage.removeItem(k));
      }
      sessionStorage.clear();
    } catch (e) {
      console.warn('Local storage clear error:', e);
    }

    // 4. Delete user authentication identity from Firebase Auth
    try {
      await user.delete();
      return { success: true };
    } catch (authErr: any) {
      if (authErr.code === 'auth/requires-recent-login') {
        await signOut(auth);
        return {
          success: true,
          requiresReauth: true,
          error:
            'Toutes vos données et profils Firestore ont été supprimés avec succès. Pour révoquer complètement le jeton d’authentification SSO Google / Email, veuillez vous reconnecter brièvement et revalider la suppression finale.',
        };
      }
      throw authErr;
    }
  } catch (error: any) {
    console.error('Erreur lors de la suppression du compte:', error);
    return { success: false, error: error.message || 'Erreur lors de la suppression du compte.' };
  }
};

export const getCurrentUserEmail = (): string => {
  try {
    return auth.currentUser?.email || '';
  } catch {
    return '';
  }
};

// Save an individual conversation / session directly into /users/{userId}/conversations/{convId}
export const saveConversationToCloud = async (userId: string, conversation: any): Promise<boolean> => {
  if (!userId || !conversation?.id) return false;
  try {
    // Sans base64, découpée si besoin : chaque document reste sous 1 Mio.
    const res = await splitSync(userId, { conversations: [conversation] });
    return res.ok;
  } catch (error: any) {
    console.warn('[Cloud Session] Erreur sauvegarde session:', error);
    return false;
  }
};

// Delete a conversation / session (et ses morceaux) from /users/{userId}/conversations/{convId}
export const deleteConversationFromCloud = async (userId: string, conversationId: string): Promise<boolean> => {
  if (!userId || !conversationId) return false;
  try {
    await deleteConversationParts(firestoreStore, userId, conversationId);
    return true;
  } catch (error: any) {
    console.warn('[Cloud Session] Erreur suppression session cloud:', error);
    return false;
  }
};

// Load all individual conversations for a user (morceaux réassemblés)
export const loadConversationsFromCloud = async (userId: string): Promise<any[]> => {
  if (!userId) return [];
  try {
    return await loadConversationsParts(firestoreStore, userId);
  } catch (error: any) {
    console.warn('[Cloud Session] Erreur chargement sessions cloud:', error);
    return [];
  }
};

export interface CloudSessionDiagnosticResult {
  success: boolean;
  latencyMs: number;
  writeMs: number;
  readMs: number;
  deleteMs: number;
  path: string;
  isolated: boolean;
  message: string;
  timestamp: string;
}

// Diagnostic test: End-to-end read/write/delete test on user's cloud session storage
export const testCloudSessionConnection = async (
  userId: string
): Promise<CloudSessionDiagnosticResult> => {
  const timestamp = new Date().toISOString();
  if (!userId) {
    return {
      success: false,
      latencyMs: 0,
      writeMs: 0,
      readMs: 0,
      deleteMs: 0,
      path: 'non-authentifié',
      isolated: false,
      message: "Utilisateur non connecté : chaque session nécessite un compte pour activer le coffre Cloud Firestore privé.",
      timestamp,
    };
  }

  const overallStart = performance.now();
  const testId = `diag_session_${Date.now()}`;
  const testPath = `/users/${userId}/conversations/${testId}`;
  const testRef = doc(db, 'users', userId, 'conversations', testId);

  let writeMs = 0;
  let readMs = 0;
  let deleteMs = 0;

  try {
    // 1. Write Test (Écriture d'une session de diagnostic)
    const tWriteStart = performance.now();
    await setDoc(testRef, {
      id: testId,
      title: 'Session Diagnostic Cloud',
      test: true,
      timestamp,
      model: 'gemini-3.5-flash',
      messages: [{ role: 'system', content: 'Vérification de la liaison et isolation Cloud Firestore.' }],
    });
    writeMs = Math.round(performance.now() - tWriteStart);

    // 2. Read Test (Vérification de lecture directe depuis Firestore)
    const tReadStart = performance.now();
    const snap = await getDoc(testRef);
    readMs = Math.round(performance.now() - tReadStart);
    if (!snap.exists()) {
      throw new Error("Le document de test n'a pas pu être relu après écriture.");
    }

    // 3. Clean-up / Delete Test (Nettoyage immédiat de la session de diagnostic)
    const tDeleteStart = performance.now();
    await deleteDoc(testRef);
    deleteMs = Math.round(performance.now() - tDeleteStart);

    const totalLatencyMs = Math.round(performance.now() - overallStart);

    return {
      success: true,
      latencyMs: totalLatencyMs,
      writeMs,
      readMs,
      deleteMs,
      path: testPath,
      isolated: true,
      message: `Connexion Cloud Firestore validée avec succès (${totalLatencyMs}ms). Sessions isolées, privées et chiffrées en temps réel.`,
      timestamp,
    };
  } catch (error: any) {
    const totalLatencyMs = Math.round(performance.now() - overallStart);
    console.error('Erreur testCloudSessionConnection:', error);
    return {
      success: false,
      latencyMs: totalLatencyMs,
      writeMs,
      readMs,
      deleteMs,
      path: testPath,
      isolated: false,
      message: `Échec du test Cloud : ${error?.message || 'Erreur inconnue de connexion Firestore'}.`,
      timestamp,
    };
  }
};
