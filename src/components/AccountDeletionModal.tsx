import React, { useState } from 'react';
import {
  Trash2,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  Mail,
  X,
  FileText,
  Lock,
  ExternalLink,
  Copy,
  Check,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { deleteUserAccountAndData } from '../lib/firebase';

interface AccountDeletionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onAccountDeleted?: () => void;
}

export const AccountDeletionModal: React.FC<AccountDeletionModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAccountDeleted,
}) => {
  const [confirmInput, setConfirmInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [activeTab, setActiveTab] = useState<'instant' | 'dpo_request'>('instant');

  if (!isOpen) return null;

  const CONFIRMATION_KEYWORD = 'SUPPRIMER';
  const isConfirmValid = confirmInput.trim().toUpperCase() === CONFIRMATION_KEYWORD;

  const emailTemplate = `Objet : [RGPD - Article 17] Demande d'effacement intégral de mon compte et de mes données

Madame, Monsieur,
Délégué à la Protection des Données (DPO) - Cockpit Multi-IA Pro,

Conformément à l'article 17 du Règlement Général sur la Protection des Données (RGPD - UE 2016/679), je vous demande par la présente la suppression définitive et l'effacement intégral de mon compte utilisateur ainsi que de toutes les données personnelles et professionnelles qui y sont associées.

Informations de mon compte :
- Adresse email associée : ${currentUser?.email || '[Votre adresse email]'}
- Identifiant UID (le cas échéant) : ${currentUser?.uid || '[Optionnel]'}

Données à purger définitivement :
1. Mon profil utilisateur et identifiants d'accès Firebase Authentication.
2. L'ensemble de mes données cloud Firestore (historiques de conversations, notes, prompts personnalisés, métriques de budget).
3. Toutes les clés API ou caches de session associés à mon compte.

Je vous remercie de me confirmer l'exécution de cet effacement sous le délai légal de 30 jours (délai indicatif garanti sous 48h).

Cordialement,
${currentUser?.displayName || currentUser?.email || 'Utilisateur'}`;

  const handleExecuteDeletion = async () => {
    if (!currentUser || !isConfirmValid) return;
    setIsDeleting(true);
    setError(null);

    try {
      const result = await deleteUserAccountAndData(currentUser);
      if (result.success) {
        setIsSuccess(true);
        if (onAccountDeleted) {
          onAccountDeleted();
        }
        setTimeout(() => {
          window.location.reload();
        }, 3000);
      } else {
        setError(result.error || 'Une erreur est survenue lors de la suppression.');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Échec de la suppression du compte.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyTemplate = () => {
    navigator.clipboard.writeText(emailTemplate);
    setCopiedTemplate(true);
    setTimeout(() => setCopiedTemplate(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-red-500/30 bg-[#0e101b] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-red-500/20 bg-red-950/30 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600/20 border border-red-500/40 text-red-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Suppression de Compte & Données
                <span className="rounded-full bg-red-500/20 border border-red-500/30 px-2 py-0.5 text-[10px] font-bold text-red-300">
                  RGPD Art. 17
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Droit à l'effacement et purge définitive de l'espace cloud
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-white/10 bg-black/30 px-5 pt-2 gap-2">
          <button
            onClick={() => setActiveTab('instant')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'instant'
                ? 'border-red-500 text-red-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Suppression Immédiate (Automatisée)</span>
          </button>
          <button
            onClick={() => setActiveTab('dpo_request')}
            className={`flex items-center gap-2 pb-3 px-2 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'dpo_request'
                ? 'border-red-500 text-red-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            <span>Demande Officielle DPO</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs text-zinc-300 leading-relaxed scrollbar-thin">
          {isSuccess ? (
            <div className="text-center py-6 space-y-3">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="text-base font-bold text-white">Compte et Données Supprimés</h3>
              <p className="text-zinc-400 text-xs max-w-md mx-auto">
                Votre compte utilisateur ainsi que l'ensemble de vos enregistrements Firestore
                et caches locaux ont été définitivement purgés conformément à l'article 17 du RGPD.
              </p>
              <div className="pt-2 text-[11px] text-zinc-500 flex items-center justify-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                <span>Rechargement de la page d'accueil...</span>
              </div>
            </div>
          ) : activeTab === 'instant' ? (
            <>
              <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 space-y-2">
                <div className="flex items-center gap-2 text-red-300 font-bold text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Action Irréversible — Ce qui sera définitivement détruit :</span>
                </div>
                <ul className="list-disc pl-5 space-y-1 text-zinc-300 text-[11px]">
                  <li>
                    <strong>Profil d'authentification :</strong> Identifiants Google SSO / Email supprimés de Firebase Auth.
                  </li>
                  <li>
                    <strong>Espace Cloud Firestore :</strong> Document utilisateur (`users/{currentUser?.uid || '...'}`) et workspace complet (`data/workspace`).
                  </li>
                  <li>
                    <strong>Historique :</strong> Toutes vos conversations IA, transcriptions audio, résumés et scripts générés.
                  </li>
                  <li>
                    <strong>Documents & Prompts :</strong> Vos notes de travail, bibliothèque de prompts et profils personnalisés.
                  </li>
                  <li>
                    <strong>Clés & Caches :</strong> Vos clés API enregistrées en cache local et sessions navigateur.
                  </li>
                </ul>
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
                  {error}
                </div>
              )}

              {currentUser ? (
                <div className="space-y-3 pt-2">
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] flex items-center justify-between">
                    <span className="text-zinc-400">Compte actuellement connecté :</span>
                    <strong className="text-white font-mono">{currentUser.email}</strong>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-300 mb-1.5">
                      Pour confirmer, veuillez saisir le mot <strong className="text-red-400 font-mono">SUPPRIMER</strong> en majuscules ci-dessous :
                    </label>
                    <input
                      type="text"
                      value={confirmInput}
                      onChange={(e) => setConfirmInput(e.target.value)}
                      placeholder="Tapez SUPPRIMER"
                      className="w-full rounded-xl border border-white/15 bg-black/50 py-2 px-3 text-xs text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none font-mono"
                    />
                  </div>

                  <button
                    onClick={handleExecuteDeletion}
                    disabled={!isConfirmValid || isDeleting}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 disabled:hover:bg-red-600 py-2.5 text-xs font-bold text-white shadow-lg shadow-red-600/30 transition-all cursor-pointer disabled:cursor-not-allowed"
                    id="confirmDeleteAccountBtn"
                  >
                    {isDeleting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Purge des données et suppression en cours...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4" />
                        <span>Confirmer la suppression définitive</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="text-center py-4 text-zinc-400 text-xs">
                  Vous n'êtes actuellement connecté à aucun compte. Pour supprimer un compte, connectez-vous préalablement ou utilisez l'onglet « Demande Officielle DPO ».
                </div>
              )}
            </>
          ) : (
            /* DPO Request Tab */
            <div className="space-y-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2">
                <h4 className="font-bold text-white text-xs">
                  Exercice officiel des droits RGPD auprès du Délégué aux Données (DPO)
                </h4>
                <p className="text-zinc-400 text-[11px]">
                  Si vous préférez une confirmation écrite ou si vous ne parvenez pas à vous connecter, vous pouvez adresser votre demande d'effacement directement à notre DPO par email. Traitement garanti sous 48h ouvrées.
                </p>
                <div className="pt-2 text-[11px]">
                  <span className="text-zinc-400">Responsable / DPO :</span>{' '}
                  <strong className="text-white">ANASTASE ALEXIS - LAPTEK MULTIMÉDIA (laptek2607@gmail.com)</strong>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Modèle de demande pré-rédigé :
                  </span>
                  <button
                    onClick={handleCopyTemplate}
                    className="flex items-center gap-1 text-[11px] font-semibold text-violet-400 hover:text-violet-300 transition-colors"
                  >
                    {copiedTemplate ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span className="text-emerald-400">Copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copier le modèle</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-[10px] text-zinc-300 max-h-40 overflow-y-auto whitespace-pre-wrap select-all">
                  {emailTemplate}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <a
                  href={`mailto:laptek2607@gmail.com?subject=${encodeURIComponent(
                    '[RGPD - Article 17] Demande de suppression de compte et effacement intégral'
                  )}&body=${encodeURIComponent(emailTemplate)}`}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 py-2.5 text-xs font-bold text-white shadow-md transition-all text-center"
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>Ouvrir dans mon logiciel d'email</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-5 py-3 bg-black/40 text-xs">
          <span className="text-[11px] text-zinc-500">
            Conformité CNIL & Règlement Européen UE 2016/679
          </span>
          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-1.5 text-xs font-semibold text-white transition-all"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
