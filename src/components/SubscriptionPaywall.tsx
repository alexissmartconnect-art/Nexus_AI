import React, { useState } from 'react';
import { ShieldAlert, CheckCircle2, Mail, Lock, RefreshCw, LogOut, Copy } from 'lucide-react';
import { User } from 'firebase/auth';
import { UserSubscriptionData, isUserAdmin } from '../types/subscription';
import { logOut } from '../lib/firebase';

interface SubscriptionPaywallProps {
  user: User;
  subscription: UserSubscriptionData | null;
  onRefresh: () => void;
  onOpenLegal: (tab?: any) => void;
}

export const SubscriptionPaywall: React.FC<SubscriptionPaywallProps> = ({
  user,
  subscription,
  onRefresh,
  onOpenLegal,
}) => {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const isPending = !subscription || subscription.status === 'pending';
  const isBlocked = subscription?.status === 'blocked';
  const isExpired = subscription?.status === 'expired' || (
    subscription?.validUntil && new Date(subscription.validUntil).getTime() < Date.now()
  );

  const contactEmail = (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_CONTACT_EMAIL)
    ? (import.meta as any).env.VITE_CONTACT_EMAIL
    : 'laptek2607@gmail.com';

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(contactEmail);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2500);
  };

  return (
    <div className="min-h-screen bg-[#07080e] text-zinc-100 flex flex-col items-center justify-center p-4 relative overflow-hidden selection:bg-violet-500/30">
      {/* Background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl relative z-10">
        {/* Main Card */}
        <div className="rounded-3xl border border-white/10 bg-[#0d0f18]/90 backdrop-blur-xl p-6 sm:p-8 shadow-2xl space-y-6">
          
          {/* Header Icon & Status */}
          <div className="flex flex-col items-center text-center space-y-3">
            <div className={`h-16 w-16 rounded-2xl flex items-center justify-center shadow-xl ${
              isBlocked
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30 shadow-rose-500/10'
                : isExpired
                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 shadow-amber-500/10'
                : 'bg-violet-500/20 text-violet-400 border border-violet-500/30 shadow-violet-500/10'
            }`}>
              <Lock className="h-8 w-8" />
            </div>

            <div className="space-y-1">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider ${
                isBlocked
                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  : isExpired
                  ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  : 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/20'
              }`}>
                {isBlocked ? 'Compte Suspendu' : isExpired ? 'Abonnement Expiré' : 'Compte En Attente d\'Activation'}
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Accès Cockpit Multi-IA Pro
              </h1>
            </div>

            <p className="text-zinc-400 text-sm max-w-md">
              {isBlocked
                ? "Votre accès a été temporairement suspendu par l'administrateur. Veuillez contacter le support pour régulariser votre situation."
                : isExpired
                ? "La période de validité de votre forfait mensuel est arrivée à son terme. Veuillez contacter l'administrateur pour renouveler votre accès."
                : "Votre compte a bien été créé ! Pour activer votre accès complet au cockpit multi-modèles, veuillez finaliser votre souscription auprès de l'administrateur."}
            </p>
          </div>

          {/* User badge */}
          <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-violet-600/30 border border-violet-500/30 flex items-center justify-center font-bold text-violet-300">
                {user.email?.[0]?.toUpperCase() || 'U'}
              </div>
              <div className="text-left">
                <div className="text-sm font-semibold text-white truncate max-w-[200px] sm:max-w-xs">
                  {user.displayName || user.email}
                </div>
                <div className="text-xs text-zinc-400 font-mono">
                  {user.email}
                </div>
              </div>
            </div>
            <button
              onClick={() => logOut()}
              className="px-3 py-1.5 rounded-xl border border-white/10 hover:bg-white/5 text-zinc-400 hover:text-white text-xs flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Déconnexion
            </button>
          </div>

          {/* Subscription Offer Details */}
          <div className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-950/30 via-indigo-950/20 to-transparent p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white text-base">Forfait Pro Mensuel</h3>
                <p className="text-xs text-zinc-400">Accès complet illimité aux 35+ IA & Outils</p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-black text-amber-400">29€ <span className="text-xs font-normal text-zinc-400">/ mois</span></div>
                <div className="text-[10px] text-zinc-500">Sans engagement</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-300 pt-2 border-t border-white/5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Orchestrateur Multi-Modèles</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Deep Research & 100+ Prompts</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Studio Audio & Voix HD</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Assistance & Mises à jour</span>
              </div>
            </div>
          </div>

          {/* Contact Admin / Payment Section */}
          <div className="rounded-2xl border border-amber-500/20 bg-amber-950/10 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                <Mail className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h4 className="font-bold text-amber-300 text-sm">
                  Comment débloquer votre accès ?
                </h4>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Effectuez votre règlement par virement ou contactez directement l'administrateur <strong>ANASTASE ALEXIS</strong> avec votre adresse email pour une activation sous quelques minutes.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2 pt-2">
              <a
                href={`mailto:${contactEmail}?subject=Demande%20d'activation%20compte%20Cockpit%20Multi-IA%20Pro%20(${encodeURIComponent(user.email || '')})&body=Bonjour%20Alexis,%0A%0AJe%20souhaite%20activer/renouveler%20mon%20abonnement%20mensuel%20au%20Cockpit%20Multi-IA%20Pro.%0A%0AMon%20email%20de%20connexion%20:%20${encodeURIComponent(user.email || '')}%0A%0AMerci !`}
                className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-violet-600/20 transition-all text-center"
              >
                <Mail className="h-4 w-4" />
                Contacter l'administrateur par email
              </a>
              <button
                onClick={handleCopyEmail}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap flex items-center justify-center gap-1.5"
              >
                {copiedEmail ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300 font-semibold">Email copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Copier l'email</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <button
              onClick={onRefresh}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Vérifier si mon compte a été activé
            </button>

            <button
              onClick={() => onOpenLegal('terms')}
              className="text-xs text-zinc-400 hover:text-zinc-200 underline transition-colors"
            >
              Conditions Générales & Mentions Légales
            </button>
          </div>

        </div>

        {/* Legal Subfooter */}
        <p className="text-center text-[11px] text-zinc-400 mt-4">
          Éditeur : LAPTEK MULTIMÉDIA - ANASTASE ALEXIS (SIREN : 523 983 658) • Contact : {contactEmail}
        </p>
      </div>
    </div>
  );
};
