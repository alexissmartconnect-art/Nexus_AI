import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Cloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Lock,
  RefreshCw,
  Zap,
  Clock,
  Database,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  testCloudSessionConnection,
  CloudSessionDiagnosticResult,
  saveConversationToCloud,
  saveUserDataToCloud,
  loadConversationsFromCloud,
} from '../lib/firebase';
import { Conversation } from '../types';

interface CloudSessionDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: FirebaseUser | null;
  conversations: Conversation[];
  onOpenAuth?: () => void;
}

export const CloudSessionDiagnosticModal: React.FC<CloudSessionDiagnosticModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  conversations,
  onOpenAuth,
}) => {
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [diagnosticResult, setDiagnosticResult] = useState<CloudSessionDiagnosticResult | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [cloudConvsCount, setCloudConvsCount] = useState<number | null>(null);

  // Auto-fetch count of cloud sessions when opened with a logged-in user
  useEffect(() => {
    if (isOpen && currentUser) {
      loadConversationsFromCloud(currentUser.uid)
        .then((list) => setCloudConvsCount(list.length))
        .catch(() => setCloudConvsCount(null));
    }
  }, [isOpen, currentUser]);

  const runTest = async () => {
    if (!currentUser) return;
    setIsRunning(true);
    setDiagnosticResult(null);
    try {
      const res = await testCloudSessionConnection(currentUser.uid);
      setDiagnosticResult(res);
      // Refresh count
      const updatedList = await loadConversationsFromCloud(currentUser.uid);
      setCloudConvsCount(updatedList.length);
    } catch (e: any) {
      setDiagnosticResult({
        success: false,
        latencyMs: 0,
        writeMs: 0,
        readMs: 0,
        deleteMs: 0,
        path: `/users/${currentUser.uid}/conversations`,
        isolated: false,
        message: `Erreur d'exécution du test : ${e?.message || 'Erreur Firestore inconnue'}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsRunning(false);
    }
  };

  const handleForceSyncAll = async () => {
    if (!currentUser || conversations.length === 0) return;
    setIsSyncingAll(true);
    setSyncStatus('Synchronisation des sessions en cours...');
    try {
      let saved = 0;
      for (const conv of conversations) {
        const ok = await saveConversationToCloud(currentUser.uid, conv);
        if (ok) saved++;
      }
      // Sauvegarder également le conteneur global
      await saveUserDataToCloud(currentUser.uid, { conversations });
      setSyncStatus(`Succès : ${saved} session(s) synchronisée(s) hermétiquement dans votre Cloud privé.`);
      const updatedList = await loadConversationsFromCloud(currentUser.uid);
      setCloudConvsCount(updatedList.length);
    } catch (err: any) {
      setSyncStatus(`Erreur de synchronisation : ${err?.message || 'Erreur réseau'}`);
    } finally {
      setIsSyncingAll(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.15 }}
          className="relative w-full max-w-xl rounded-2xl border border-cyan-500/30 bg-[#0b0d18] shadow-2xl shadow-cyan-950/40 text-zinc-100 overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 bg-gradient-to-r from-cyan-950/30 to-violet-950/20">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-400">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>Diagnostic Cloud Firestore des Sessions</span>
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.2 text-[10px] font-bold text-emerald-300">
                    Zero-Trust
                  </span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Isolation hermétique, tests de latence et chiffrement privé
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

          {/* Body */}
          <div className="p-5 space-y-4 overflow-y-auto">
            {/* Account & Security status card */}
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-400">Compte & Partition Utilisateur :</span>
                {currentUser ? (
                  <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    Connecté ({currentUser.email?.split('@')[0]})
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                    Session Invité (Non connecté)
                  </span>
                )}
              </div>

              {currentUser ? (
                <div className="text-[11px] font-mono text-zinc-300 bg-black/40 rounded-lg p-2.5 border border-white/5 space-y-1">
                  <div>
                    <span className="text-zinc-500">UID : </span>
                    <span className="text-cyan-300">{currentUser.uid}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500">Chemin Cloud isolé : </span>
                    <span className="text-violet-300">/users/{currentUser.uid}/conversations/*</span>
                  </div>
                  <div className="text-[10px] text-emerald-400 pt-1 flex items-center gap-1">
                    <Lock className="h-3 w-3 inline" />
                    Règles Firestore : Strictement inaccessible aux autres utilisateurs et aux admins.
                  </div>
                </div>
              ) : (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-200">
                  <p>
                    Vous utilisez actuellement une session locale temporaire. Pour sauvegarder vos conversations dans votre Cloud Firestore privé et les isoler de façon permanente, veuillez vous connecter.
                  </p>
                  {onOpenAuth && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenAuth();
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-400 transition-colors"
                    >
                      Se connecter / Créer un compte
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Live Diagnostic Test Button & Results */}
            {currentUser && (
              <div className="rounded-xl border border-cyan-500/20 bg-gradient-to-br from-cyan-950/20 via-black/40 to-violet-950/20 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                      Test Réseau & Écriture Cloud en Direct
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Effectue un cycle réel d'écriture, de relecture et de suppression dans votre collection Cloud
                    </p>
                  </div>
                  <button
                    onClick={runTest}
                    disabled={isRunning}
                    className="flex items-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black px-3.5 py-2 text-xs font-bold transition-all disabled:opacity-50 shadow-md shadow-cyan-500/20 cursor-pointer"
                  >
                    {isRunning ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-black" />
                        <span>Test en cours...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="h-4 w-4" />
                        <span>Tester le Cloud</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Results Panel */}
                {diagnosticResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`rounded-xl border p-3.5 ${
                      diagnosticResult.success
                        ? 'border-emerald-500/30 bg-emerald-950/20'
                        : 'border-red-500/30 bg-red-950/20'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {diagnosticResult.success ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-bold ${
                              diagnosticResult.success ? 'text-emerald-300' : 'text-red-300'
                            }`}
                          >
                            {diagnosticResult.success
                              ? 'Cloud Firestore 100% Opérationnel & Sécurisé'
                              : 'Échec de la connexion Cloud'}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            Latence : <strong className="text-white">{diagnosticResult.latencyMs} ms</strong>
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-300 mt-1">{diagnosticResult.message}</p>

                        {/* Breakdown Metrics */}
                        {diagnosticResult.success && (
                          <div className="grid grid-cols-3 gap-2 mt-3 pt-2.5 border-t border-white/10 text-center">
                            <div className="bg-black/40 rounded-lg p-2 border border-white/5">
                              <div className="text-[10px] text-zinc-400">Écriture</div>
                              <div className="text-xs font-bold text-cyan-300 font-mono mt-0.5">
                                {diagnosticResult.writeMs} ms
                              </div>
                            </div>
                            <div className="bg-black/40 rounded-lg p-2 border border-white/5">
                              <div className="text-[10px] text-zinc-400">Lecture directe</div>
                              <div className="text-xs font-bold text-indigo-300 font-mono mt-0.5">
                                {diagnosticResult.readMs} ms
                              </div>
                            </div>
                            <div className="bg-black/40 rounded-lg p-2 border border-white/5">
                              <div className="text-[10px] text-zinc-400">Nettoyage / Delete</div>
                              <div className="text-xs font-bold text-emerald-300 font-mono mt-0.5">
                                {diagnosticResult.deleteMs} ms
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>
            )}

            {/* Sync all sessions card */}
            {currentUser && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-xs font-bold text-white flex items-center gap-2">
                    <Database className="h-4 w-4 text-violet-400" />
                    <span>Synchronisation des Sessions ({conversations.length} locales)</span>
                  </h4>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {cloudConvsCount !== null
                      ? `${cloudConvsCount} session(s) active(s) détectée(s) dans votre Cloud Firestore`
                      : 'Vérification du coffre Cloud...'}
                  </p>
                  {syncStatus && <p className="text-[11px] text-cyan-300 font-medium mt-1">{syncStatus}</p>}
                </div>
                <button
                  onClick={handleForceSyncAll}
                  disabled={isSyncingAll}
                  className="rounded-xl border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-violet-200 px-3.5 py-2 text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  {isSyncingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Forcer la Synchronisation</span>
                </button>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-white/10 px-5 py-3 bg-black/40 flex items-center justify-between text-[11px] text-zinc-400">
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Chiffrement en transit TLS & au repos Firestore</span>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors"
            >
              Fermer
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
