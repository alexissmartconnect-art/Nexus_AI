import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  ArrowRight,
  User,
  Mail,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Cpu,
  Globe,
  Shield,
  Layers,
  Bot,
  MessageSquare,
  Mic,
  Zap,
  Code2,
  KeyRound,
  ShieldCheck,
  ChevronRight,
  Database,
  Cloud,
  Check,
  HelpCircle,
  Send,
  X,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resetPasswordOrRecoverPasscode,
} from '../lib/firebase';
import { LegalTabId } from './LegalTermsModal';
import { LaptekLogoIcon } from './LaptekLogoIcon';
import { NexusHolographicOrb3D, NexusOrbState } from './NexusHolographicOrb3D';
import { isUserAdmin } from '../types/subscription';

interface LandingPageViewProps {
  onAuthSuccess: (user: FirebaseUser) => void;
  onOpenLegal?: (tab: LegalTabId) => void;
  currentUser?: FirebaseUser | null;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onAuthSuccess,
  onOpenLegal,
  currentUser,
}) => {
  // Auth Form State
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Recovery & Forgot Passcode State
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [isSendingRecovery, setIsSendingRecovery] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSendRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMessage(null);
    if (!recoveryEmail.trim()) {
      setRecoveryMessage({ type: 'error', text: 'Veuillez saisir votre adresse email.' });
      return;
    }
    setIsSendingRecovery(true);
    try {
      await resetPasswordOrRecoverPasscode(recoveryEmail.trim());
      setRecoveryMessage({
        type: 'success',
        text: `Email de vérification envoyé à ${recoveryEmail.trim()} via Firebase Auth. Suivez le lien sécurisé reçu pour restaurer votre mot de passe et vos privilèges d'accès. Note : Le code de sécurité système est « LaptekAI ».`,
      });
    } catch (err: any) {
      setRecoveryMessage({
        type: 'error',
        text: err.message || 'Erreur lors de l\'envoi de la vérification de sécurité.',
      });
    } finally {
      setIsSendingRecovery(false);
    }
  };

  // Active Orb Demo State for Interactive Presentation
  const [orbState, setOrbState] = useState<NexusOrbState>('idle');
  const [orbDemoMode, setOrbDemoMode] = useState<'idle' | 'listening' | 'thinking' | 'speaking'>('idle');
  const [audioLevel, setAudioLevel] = useState<number>(0);

  // Simulated audio activity when interacting with demo pills
  useEffect(() => {
    let interval: any;
    if (orbDemoMode === 'speaking' || orbDemoMode === 'listening') {
      interval = setInterval(() => {
        setAudioLevel(0.2 + Math.random() * 0.6);
      }, 100);
    } else {
      setAudioLevel(0);
    }
    return () => clearInterval(interval);
  }, [orbDemoMode]);

  const handleOrbDemoSwitch = (mode: 'idle' | 'listening' | 'thinking' | 'speaking') => {
    setOrbDemoMode(mode);
    setOrbState(mode === 'speaking' ? 'speaking' : mode === 'thinking' ? 'thinking' : mode === 'listening' ? 'listening' : 'idle');
  };

  // Google SSO with Passcode Check
  const handleGoogleAuth = async () => {
    setError(null);
    setIsGoogleSigningIn(true);
    try {
      const user = await signInWithGoogle();
      const isAdmin = isUserAdmin(user.email);
      
      // Verification of the mandatory "LaptekAI" passcode
      const cleanPass = passcode.trim();
      if (!isAdmin && cleanPass !== 'LaptekAI') {
        setError("Mot de passe de sécurité 'LaptekAI' requis pour déverrouiller l'accès complet à la plateforme.");
        setIsGoogleSigningIn(false);
        return;
      }

      try {
        sessionStorage.setItem('laptek_passcode_verified', 'true');
      } catch {}

      setSuccessMsg(`Connexion réussie ! Bienvenue ${user.displayName || user.email}.`);
      setOrbState('speaking');
      setTimeout(() => {
        onAuthSuccess(user);
      }, 700);
    } catch (err: any) {
      console.error('Google Auth Error:', err);
      if (err.code !== 'auth/popup-closed-by-user') {
        setError(err.message || 'Erreur lors de la connexion Google.');
      }
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  // Email / Password Authentication with Passcode Check
  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanPass = passcode.trim();
    const isAdmin = isUserAdmin(email.trim());

    if (!isAdmin && cleanPass !== 'LaptekAI') {
      setError("Code de sécurité requis : Veuillez renseigner le mot de passe admin 'LaptekAI'.");
      return;
    }

    if (!email.trim() || !password) {
      setError('Veuillez renseigner votre email et mot de passe.');
      return;
    }

    setIsLoading(true);
    try {
      let user: FirebaseUser;
      if (authMode === 'login') {
        user = await signInWithEmail(email.trim(), password);
      } else {
        if (!displayName.trim()) {
          setError('Veuillez saisir votre nom ou pseudo.');
          setIsLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Le mot de passe doit contenir au moins 6 caractères.');
          setIsLoading(false);
          return;
        }
        user = await signUpWithEmail(email.trim(), password, displayName.trim());
      }

      try {
        sessionStorage.setItem('laptek_passcode_verified', 'true');
      } catch {}

      setSuccessMsg('Authentification validée. Accès débloqué avec succès !');
      setOrbState('speaking');
      setTimeout(() => {
        onAuthSuccess(user);
      }, 700);
    } catch (err: any) {
      console.error('Email Auth Error:', err);
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('Identifiants invalides ou mot de passe incorrect.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('Cet email est déjà associé à un compte. Veuillez vous connecter.');
      } else if (err.code === 'auth/weak-password') {
        setError('Mot de passe trop faible (6 caractères minimum).');
      } else if (err.code === 'auth/invalid-email') {
        setError('Format d\'adresse email invalide.');
      } else {
        setError(err.message || 'Erreur lors de l\'authentification.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black text-zinc-100 font-sans antialiased overflow-x-hidden selection:bg-cyan-500/30 selection:text-cyan-200">
      {/* 1. TOP BAR */}
      <header className="fixed top-0 left-0 right-0 z-50 h-16 sm:h-20 flex items-center justify-between px-4 sm:px-8 border-b border-white/[0.08] bg-black/80 backdrop-blur-2xl">
        {/* Brand Zone */}
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 p-0.5 shadow-lg shadow-cyan-500/20 flex items-center justify-center">
            <div className="h-full w-full bg-black rounded-[10px] flex items-center justify-center">
              <LaptekLogoIcon className="h-4 w-4 text-cyan-400" />
            </div>
          </div>
          <span className="font-extrabold tracking-wider text-base sm:text-lg text-white font-mono leading-none">
            NEXUS<span className="text-cyan-400">.AI</span>
          </span>
        </div>

        {/* Clean Center Navigation */}
        <nav className="hidden md:flex items-center gap-8 text-xs font-medium text-zinc-400">
          <a href="#orb-showcase" className="hover:text-white transition-colors">Orbe Holographique</a>
          <a href="#capabilities" className="hover:text-white transition-colors">Capacités IA</a>
          <a href="#security" className="hover:text-white transition-colors">Sécurité &amp; Passcode</a>
        </nav>

        {/* Action Zone */}
        <div className="flex items-center gap-3">
          <a
            href="#auth-gate"
            className="px-4 py-2 rounded-xl bg-white text-black hover:bg-zinc-200 font-bold text-xs tracking-wide shadow-lg shadow-white/10 transition-all hover:scale-[1.02] active:scale-[0.98] cursor-pointer"
          >
            Déverrouiller l'accès
          </a>
        </div>
      </header>

      {/* 2. HERO SECTION — FUTURISTIC ORB PRESENTATION */}
      <section id="orb-showcase" className="relative min-h-[100dvh] flex flex-col items-center justify-center px-4 sm:px-6 pt-24 pb-16 text-center overflow-hidden">
        {/* Ambient Holographic Atmosphere */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(6,182,212,0.12),transparent_70%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(99,102,241,0.08),transparent_50%)]" />

        {/* Headline & Badges */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 max-w-3xl mx-auto space-y-4 mb-4"
        >
          <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
            <span className="text-cyan-300 font-semibold">KAI / NEXUS OS 2026</span>
            <span aria-hidden="true">·</span>
            <span>Noyau d'Intelligence 3D &amp; Vocal</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300 font-medium">Code d'accès "LaptekAI"</span>
          </div>

          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white font-mono leading-[1.05] text-balance">
            L'Orbe Holographique <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-sky-300 to-indigo-400">
              Multi-IA Autonome
            </span>
          </h1>

          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto font-light leading-relaxed">
            Interactions vocales ultra-fluides, orchestrateur multi-modèles mondial, usine web temps réel et coffre sécurisé. Présentation interactive du noyau 3D.
          </p>
        </motion.div>

        {/* 3D HOLOGRAPHIC ORB CONTAINER (FUSED IN PURE BLACK) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.9, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center justify-center my-4 w-72 h-72 sm:w-88 sm:h-88 md:w-96 md:h-96"
        >
          {/* 3D Holographic Canvas */}
          <NexusHolographicOrb3D
            orbState={orbState}
            audioLevel={audioLevel}
            onOrbClick={() => {
              const modes: ('idle' | 'listening' | 'thinking' | 'speaking')[] = ['idle', 'listening', 'thinking', 'speaking'];
              const nextIndex = (modes.indexOf(orbDemoMode) + 1) % modes.length;
              handleOrbDemoSwitch(modes[nextIndex]);
            }}
            className="w-full h-full cursor-pointer"
          />

          {/* Live Interactive State Switcher */}
          <div className="absolute -bottom-6 flex items-center gap-1.5 p-1 rounded-full border border-white/10 bg-black/80 backdrop-blur-xl shadow-2xl">
            {(['idle', 'listening', 'thinking', 'speaking'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleOrbDemoSwitch(mode)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                  orbDemoMode === mode
                    ? 'bg-cyan-500 text-black shadow-md shadow-cyan-500/30'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {mode === 'idle' && 'Veille'}
                {mode === 'listening' && '🎙️ Écoute'}
                {mode === 'thinking' && '🧠 Réflexion'}
                {mode === 'speaking' && '🔊 Synthèse'}
              </button>
            ))}
          </div>
        </motion.div>

        {/* Quick CTA to Auth Gate */}
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4 }}
          className="relative z-10 mt-12 flex flex-col sm:flex-row items-center gap-3"
        >
          <a
            href="#auth-gate"
            className="px-8 py-3.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs tracking-wider uppercase shadow-xl shadow-cyan-500/25 hover:scale-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
          >
            <span>Créer mon compte &amp; Débloquer</span>
            <ArrowRight className="h-4 w-4" />
          </a>
        </motion.div>
      </section>

      {/* 3. CAPABILITIES SHOWCASE */}
      <section id="capabilities" className="relative py-24 px-4 sm:px-8 max-w-6xl mx-auto border-t border-white/[0.08]">
        <div className="text-center space-y-3 mb-16">
          <div className="text-xs font-semibold uppercase tracking-widest text-cyan-400 font-mono">
            Architecture Système
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-mono">
            Un écosystème d'ingénierie d'exception
          </h2>
          <p className="text-zinc-400 text-xs sm:text-sm max-w-xl mx-auto font-light">
            Découvrez les piliers technologiques propulsés par l'Orbe NEXUS.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Card 1 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-cyan-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-cyan-500/10 border border-cyan-400/20 text-cyan-400 flex items-center justify-center">
              <Mic className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-cyan-300 transition-colors">
              01. Orbe Vocal Live &amp; WebAudio
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Interaction vocale bidirectionnelle sans latence. Synthèse audio haute fidélité Gemini Live et analyse fréquentielle 3D en temps réel.
            </p>
          </div>

          {/* Card 2 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-indigo-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-indigo-500/10 border border-indigo-400/20 text-indigo-400 flex items-center justify-center">
              <Bot className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-indigo-300 transition-colors">
              02. Orchestrateur Multi-Modèles
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Consensus et routage dynamique parmi les meilleurs modèles au monde : Claude 3.7 Sonnet, DeepSeek R1, GPT-4o, Mistral Large 2 et Qwen.
            </p>
          </div>

          {/* Card 3 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-emerald-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-emerald-500/10 border border-emerald-400/20 text-emerald-400 flex items-center justify-center">
              <Code2 className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-emerald-300 transition-colors">
              03. Web Studio &amp; Sandbox Live
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Génération d'applications web et full-stack en direct avec sandbox isolée, export Next.js / Hostinger et aperçu immédiat.
            </p>
          </div>

          {/* Card 4 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-violet-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-violet-500/10 border border-violet-400/20 text-violet-400 flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-violet-300 transition-colors">
              04. Creative Studio &amp; Agnes Factory
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Génération unifiée d'assets multimédias (Images 4K, Synthèse Vidéo Sora/Kling/Veo2, Code et Documents structurés).
            </p>
          </div>

          {/* Card 5 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-sky-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-sky-500/10 border border-sky-400/20 text-sky-400 flex items-center justify-center">
              <Cloud className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-sky-300 transition-colors">
              05. Google Drive Sync &amp; AES-256
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Sauvegarde chiffrée AES-GCM 256 bits et synchronisation de vos clés et paramètres directement sur votre propre Google Drive personnel.
            </p>
          </div>

          {/* Card 6 */}
          <div className="p-6 rounded-3xl border border-white/10 bg-white/[0.02] hover:border-amber-500/40 hover:bg-white/[0.04] transition-all group space-y-4">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/10 border border-amber-400/20 text-amber-400 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors">
              06. Sessions Hermétiques &amp; Privées
            </h3>
            <p className="text-xs text-zinc-400 font-light leading-relaxed">
              Architecture Zero-Exposure. Aucune clé API ni conversation n'est partagée. Chaque utilisateur dispose de son propre coffre Firestore.
            </p>
          </div>
        </div>
      </section>

      {/* 4. SECURITY & PASSCODE ACCESS GATE */}
      <section id="auth-gate" className="relative py-20 px-4 sm:px-6 max-w-xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="p-6 sm:p-8 rounded-3xl border border-white/15 bg-[#0a0c16] shadow-2xl space-y-6 relative overflow-hidden"
        >
          {/* Subtle Top Glow Accent */}
          <div className="absolute top-0 left-1/4 right-1/4 h-[1px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />

          {/* Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
              <Lock className="h-3.5 w-3.5" />
              <span>Enregistrement &amp; Code "LaptekAI" Obligatoires</span>
            </div>
            <h3 className="text-2xl font-bold text-white font-mono">
              Déverrouiller le Cockpit NEXUS
            </h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
              Pour accéder à l'Orbe et aux studios, connectez votre compte (Google / Email) et saisissez le mot de passe de validation.
            </p>
          </div>

          {/* Error & Success Feedback */}
          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-300 animate-in fade-in">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-3 text-xs text-emerald-300 animate-in fade-in">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* 1-Click Google Sign In */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-semibold text-amber-300">
                  1. Mot de passe de sécurité (Passcode requis) :
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryEmail(email || '');
                    setRecoveryMessage(null);
                    setIsRecoveryOpen(true);
                  }}
                  className="text-[10px] text-amber-400/90 hover:text-amber-300 underline font-medium cursor-pointer"
                  id="forgotPasscodeTriggerBtn"
                >
                  Code ou mot de passe oublié ?
                </button>
              </div>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-2.5 h-4 w-4 text-amber-400" />
                <input
                  type="text"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Tapez LaptekAI pour déverrouiller..."
                  className="w-full rounded-xl border border-amber-500/40 bg-black/60 py-2.5 pl-10 pr-3 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none font-mono"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={isGoogleSigningIn}
              className="w-full h-11 px-4 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 font-bold text-xs flex items-center justify-center gap-2.5 shadow-lg shadow-white/10 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer disabled:opacity-50"
              id="landingGoogleAuthBtn"
            >
              {isGoogleSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin text-zinc-800" />
              ) : (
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
              )}
              <span>Continuer avec Google + Valider LaptekAI</span>
            </button>

            <div className="relative flex items-center justify-center my-4">
              <div className="w-full border-t border-white/10" />
              <span className="absolute bg-[#0a0c16] px-2 text-[10px] uppercase font-mono tracking-wider text-zinc-500">
                ou avec votre email
              </span>
            </div>

            {/* Email Form */}
            <form onSubmit={handleEmailAuth} className="space-y-3">
              {authMode === 'register' && (
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Nom ou Pseudo
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex: Alexis"
                      className="w-full rounded-xl border border-white/15 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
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
                    className="w-full rounded-xl border border-white/15 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Mot de passe de votre compte
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/15 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 font-bold text-xs text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
                id="landingEmailSubmitBtn"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>{authMode === 'login' ? 'Se connecter & Débloquer' : 'Créer mon compte & Débloquer'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>

            {/* Toggle Login / Register */}
            <div className="pt-2 text-center text-xs text-zinc-400">
              {authMode === 'login' ? (
                <div>
                  Pas encore de compte ?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setError(null);
                    }}
                    className="font-bold text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                  >
                    Créer un compte
                  </button>
                </div>
              ) : (
                <div>
                  Déjà un compte ?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setError(null);
                    }}
                    className="font-bold text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                  >
                    Se connecter
                  </button>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </section>

      {/* 5. FOOTER */}
      <footer className="py-8 px-4 sm:px-8 border-t border-white/[0.08] text-center text-xs text-zinc-500 flex flex-col sm:flex-row items-center justify-between gap-4 max-w-6xl mx-auto">
        <div className="flex items-center gap-2">
          <span>© 2026 NEXUS AI • Tous droits réservés.</span>
          <span aria-hidden="true">·</span>
          <span>Master Admin : alexis.smartconnect@gmail.com</span>
        </div>
        {onOpenLegal && (
          <div className="flex items-center gap-4 text-zinc-400">
            <button onClick={() => onOpenLegal('cgu')} className="hover:text-white cursor-pointer">CGU</button>
            <button onClick={() => onOpenLegal('privacy')} className="hover:text-white cursor-pointer">Confidentialité</button>
            <button onClick={() => onOpenLegal('mentions')} className="hover:text-white cursor-pointer">Mentions Légales</button>
          </div>
        )}
      </footer>

      {/* 6. FORGOT PASSCODE & RECOVERY MODAL (FIREBASE AUTH EMAIL VERIFICATION) */}
      <AnimatePresence>
        {isRecoveryOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in"
            onClick={() => setIsRecoveryOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0e101c] p-6 shadow-2xl space-y-5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-300">
                    <KeyRound className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Récupération &amp; Vérification Sécurisée
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Restauration de l'accès et validation du statut Admin
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRecoveryOpen(false)}
                  className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Status Alerts */}
              {recoveryMessage && (
                <div
                  className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs animate-in fade-in ${
                    recoveryMessage.type === 'success'
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                      : 'border-red-500/40 bg-red-950/40 text-red-200'
                  }`}
                >
                  {recoveryMessage.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400 mt-0.5" />
                  )}
                  <span className="leading-relaxed">{recoveryMessage.text}</span>
                </div>
              )}

              {/* Recovery Form */}
              <form onSubmit={handleSendRecovery} className="space-y-4">
                <p className="text-xs text-zinc-300 font-light leading-relaxed">
                  Renseignez l'adresse e-mail de votre compte. Firebase Auth génèrera un jeton sécurisé de vérification pour rétablir vos droits d'accès.
                </p>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Adresse Email de Récupération
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <input
                      type="email"
                      required
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                      placeholder="nom@exemple.com"
                      className="w-full rounded-xl border border-white/15 bg-black/60 py-2.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-amber-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Rappel de Sécurité Système
                  </div>
                  <p className="text-zinc-300 leading-relaxed">
                    Le mot de passe d'accès pour déverrouiller la plateforme est <strong className="text-white font-mono">LaptekAI</strong>. Le compte maître Super Admin est automatiquement <strong className="text-amber-300">alexis.smartconnect@gmail.com</strong>.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsRecoveryOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Fermer
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingRecovery}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {isSendingRecovery ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Envoyer la vérification Email</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
