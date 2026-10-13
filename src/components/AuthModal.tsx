import React, { useState } from 'react';
import {
  User as UserIcon,
  Mail,
  Lock,
  LogOut,
  Cloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Shield,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  signInWithGoogle,
  signInWithGoogleRedirect,
  signInWithEmail,
  signUpWithEmail,
  logOut,
} from '../lib/firebase';
import { isUserAdmin } from '../types/subscription';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onAuthSuccess?: (user: User) => void;
  onOpenAccountDeletion?: () => void;
  onOpenAdminModal?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthSuccess,
  onOpenAccountDeletion,
  onOpenAdminModal,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleGoogleAuth = async () => {
    setError(null);
    setIsLoading(true);
    try {
      const user = await signInWithGoogle();
      setSuccessMsg('Connexion Google réussie !');
      if (onAuthSuccess) onAuthSuccess(user);
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 900);
    } catch (err: any) {
      console.error('Google Auth Error:', err);
      if (err.code === 'auth/popup-blocked') {
        try {
          await signInWithGoogleRedirect();
          return;
        } catch {
          setError('La fenêtre de connexion Google a été bloquée par le navigateur.');
        }
      } else if (err.code === 'auth/unauthorized-domain') {
        setError(err.friendlyMessage || 'Domaine web non autorisé dans la console Firebase Authentication.');
      } else if (err.code === 'auth/popup-closed-by-user') {
        setError('Connexion Google annulée.');
      } else {
        setError(err.message || 'Erreur lors de la connexion Google.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (mode === 'login') {
        const user = await signInWithEmail(email.trim(), password);
        setSuccessMsg('Connexion réussie !');
        if (onAuthSuccess) onAuthSuccess(user);
      } else {
        if (!displayName.trim()) {
          setError('Veuillez renseigner votre nom ou pseudonyme.');
          setIsLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Le mot de passe doit contenir au moins 6 caractères.');
          setIsLoading(false);
          return;
        }
        const user = await signUpWithEmail(email.trim(), password, displayName.trim());
        setSuccessMsg('Compte créé avec succès !');
        if (onAuthSuccess) onAuthSuccess(user);
      }

      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 900);
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('Identifiants invalides ou mot de passe incorrect.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('Cet email est déjà associé à un compte.');
      } else if (err.code === 'auth/weak-password') {
        setError('Mot de passe trop faible (6 caractères minimum).');
      } else if (err.code === 'auth/invalid-email') {
        setError('Adresse email invalide.');
      } else if (err.code === 'auth/unauthorized-domain') {
        const currentDomain = typeof window !== 'undefined' ? window.location.hostname : 'votre domaine';
        setError(
          `Domaine non autorisé ("${currentDomain}"). Ajoutez ce domaine dans la Console Firebase > Authentication > Paramètres > Domaines autorisés.`
        );
      } else {
        setError(err.message || 'Erreur lors de l\'authentification.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    try {
      await logOut();
      setSuccessMsg('Déconnexion effectuée.');
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 800);
    } catch (err: any) {
      setError('Erreur lors de la déconnexion.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#10121e] p-6 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-400">
              <UserIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {currentUser ? 'Mon Compte & Cloud' : 'Connexion / Inscription'}
              </h3>
              <p className="text-xs text-zinc-400">
                {currentUser
                  ? 'Synchronisation Cloud Firestore active'
                  : 'Accédez à vos données sur tous vos appareils'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Notifications / Alerts */}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-300 animate-in fade-in">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-3 text-xs text-emerald-300 animate-in fade-in">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Logged in state */}
        {currentUser ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
              <div className="flex items-center gap-3">
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={currentUser.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full border border-violet-500/40 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-600 text-white font-bold text-lg">
                    {currentUser.displayName?.[0]?.toUpperCase() ||
                      currentUser.email?.[0]?.toUpperCase() ||
                      'U'}
                  </div>
                )}
                <div className="flex-1 overflow-hidden">
                  <div className="font-bold text-white text-sm truncate">
                    {currentUser.displayName || 'Utilisateur'}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {currentUser.email}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <Cloud className="h-3.5 w-3.5" />
                  Cloud Firestore Synchro
                </span>
                <span className="text-zinc-500 text-[11px]">
                  ID: {currentUser.uid.slice(0, 8)}...
                </span>
              </div>

              {/* Super Admin Access Banner for alexis.smartconnect@gmail.com */}
              {isUserAdmin(currentUser.email) && (
                <div className="mt-2 flex items-center justify-between p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                  <div className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-amber-400" />
                    <div>
                      <div className="font-bold text-amber-200">Super Administrateur</div>
                      <div className="text-[10px] text-amber-400/80">Gestion globale des comptes & abonnements</div>
                    </div>
                  </div>
                  {onOpenAdminModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenAdminModal();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-bold text-[11px] border border-amber-500/40 cursor-pointer transition-all"
                    >
                      Gérer les utilisateurs
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-violet-500/20 bg-violet-950/15 p-3 text-xs text-violet-300 flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-violet-400 mt-0.5" />
              <span>
                <strong>Cloud &amp; Sessions Privées :</strong> Vos conversations, notes et clés API sont strictement chiffrées et isolées pour votre compte. Aucun partage inter-session.
              </span>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                onClick={handleSignOut}
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                id="logoutBtn"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span>Se déconnecter</span>
              </button>

              {onOpenAccountDeletion && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenAccountDeletion();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-950/20 py-2 text-xs font-semibold text-red-400 hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Supprimer mon compte & mes données (RGPD Art. 17)</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Not logged in: Google & Email Authentication */
          <div className="space-y-4">
            {/* Primary Google Auth Button */}
            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-3 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 py-2.5 px-4 text-xs font-bold text-white shadow-md transition-all cursor-pointer hover:border-white/30"
              id="googleAuthBtn"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Continuer avec Google</span>
            </button>

            {/* Subtle Divider */}
            <div className="relative flex items-center justify-center my-3">
              <div className="w-full border-t border-white/10" />
              <span className="absolute bg-[#10121e] px-2 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                ou avec votre email
              </span>
            </div>

            {/* Email Form */}
            <form onSubmit={handleEmailAuth} className="space-y-3">
              {mode === 'register' && (
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Nom ou Pseudo
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex: Alexis"
                      className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Adresse Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nom@exemple.com"
                    className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Mot de passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 transition-all disabled:opacity-50"
                id="emailAuthSubmitBtn"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>{mode === 'login' ? 'Se connecter' : 'Créer mon compte'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </form>

            {/* Toggle Login / Register */}
            <div className="pt-2 text-center text-xs text-zinc-400">
              {mode === 'login' ? (
                <div>
                  Pas encore de compte ?{' '}
                  <button
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className="font-bold text-violet-400 hover:text-violet-300 underline"
                  >
                    Créer un compte
                  </button>
                </div>
              ) : (
                <div>
                  Déjà un compte ?{' '}
                  <button
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className="font-bold text-violet-400 hover:text-violet-300 underline"
                  >
                    Se connecter
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
