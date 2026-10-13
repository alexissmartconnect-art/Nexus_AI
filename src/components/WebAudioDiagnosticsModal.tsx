import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  HelpCircle,
  Info,
  Lock,
  Mic,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  WebAudioLifecycleMonitor,
  WebAudioDiagnosticSnapshot,
  WebAudioLogEntry,
} from '../lib/webAudioDiagnostics';
import { VoiceAudioRecorder } from '../lib/voiceAudioRecorder';

export interface WebAudioDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  monitor: WebAudioLifecycleMonitor;
  onTriggerListening?: () => void;
}

export const WebAudioDiagnosticsModal: React.FC<WebAudioDiagnosticsModalProps> = ({
  isOpen,
  onClose,
  monitor,
  onTriggerListening,
}) => {
  const [snapshot, setSnapshot] = useState<WebAudioDiagnosticSnapshot>(() => monitor.getSnapshot());
  const [logs, setLogs] = useState<WebAudioLogEntry[]>(() => monitor.getLogs());
  const [copied, setCopied] = useState<boolean>(false);
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [probeResult, setProbeResult] = useState<{
    success: boolean;
    audioDetected: boolean;
    peakLevel: number;
    error?: string;
  } | null>(null);

  const isHttp = typeof window !== 'undefined' ? VoiceAudioRecorder.isPlainHttp() : false;

  useEffect(() => {
    if (!isOpen) return;

    const unsubscribe = monitor.subscribe((newSnapshot) => {
      setSnapshot(newSnapshot);
      setLogs(monitor.getLogs());
    });

    return () => {
      unsubscribe();
    };
  }, [isOpen, monitor]);

  const handleResumeContext = async () => {
    await monitor.resumeAudioContext();
  };

  const handleRunProbe = async () => {
    setIsProbing(true);
    setProbeResult(null);
    try {
      const result = await monitor.runDirectMicrophoneProbe();
      setProbeResult(result);
    } finally {
      setIsProbing(false);
    }
  };

  const handleCopyReport = () => {
    try {
      const report = monitor.generateExportReport();
      navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Failed to copy report:', err);
    }
  };

  const handleClearLogs = () => {
    monitor.clearLogs();
    setLogs(monitor.getLogs());
  };

  const handleSwitchToHttps = () => {
    VoiceAudioRecorder.redirectToHttps();
  };

  if (!isOpen) return null;

  const isContextSuspended = snapshot.audioContextState === 'suspended';
  const isContextRunning = snapshot.audioContextState === 'running';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border border-cyan-500/30 bg-[#090d16]/95 shadow-[0_0_60px_rgba(6,182,212,0.18)] backdrop-blur-2xl text-zinc-200 overflow-hidden"
        >
          {/* MODAL HEADER */}
          <header className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-cyan-950/40 via-transparent to-blue-950/30">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
                <Activity className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm sm:text-base text-white font-mono tracking-tight">
                    Diagnostic Web Audio API & Microphone
                  </h3>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    Live
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Surveillance du cycle de vie AudioContext, flux matériel et résolution des blocages microphone.
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {/* MODAL CONTENT */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* 0. INSECURE HTTP CRITICAL WARNING */}
            {isHttp && (
              <div className="p-3.5 rounded-2xl border border-red-500/40 bg-red-950/40 text-red-200 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-red-300 font-mono">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                    <span>Contexte HTTP non sécurisé détecté</span>
                  </div>
                  <button
                    onClick={handleSwitchToHttps}
                    className="px-3 py-1 rounded-xl bg-red-500 hover:bg-red-400 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-red-500/25 active:scale-95 transition-all cursor-pointer"
                  >
                    <Lock className="h-3 w-3" />
                    Basculer en HTTPS
                  </button>
                </div>
                <p className="text-xs text-red-200/90 leading-relaxed">
                  Les navigateurs web modernes (Chrome, Safari, Firefox, Edge) interdisent formellement l'accès au microphone sur les sites en <strong>HTTP</strong>. Cliquez sur le bouton ci-dessus pour basculer en <strong>HTTPS</strong>.
                </p>
              </div>
            )}

            {/* 1. CRITICAL ALERTS & ISSUES */}
            {snapshot.issues.length > 0 && (
              <div className="p-3.5 rounded-2xl border border-amber-500/40 bg-amber-950/40 text-amber-200 space-y-2">
                <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-amber-300 font-mono">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{snapshot.issues.length} anomalie(s) détectée(s)</span>
                </div>
                <ul className="text-xs space-y-1 list-disc list-inside text-amber-200/90 leading-relaxed">
                  {snapshot.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
                {snapshot.recommendations.length > 0 && (
                  <div className="pt-2 border-t border-amber-500/20 text-[11px] text-amber-300/80">
                    <span className="font-semibold text-amber-200">Recommandation : </span>
                    {snapshot.recommendations.join(' • ')}
                  </div>
                )}
              </div>
            )}

            {/* 2. AUDIO CONTEXT LIFECYCLE CARD */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* AudioContext State */}
              <div className="p-3.5 rounded-2xl border border-white/10 bg-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                  <span className="flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 text-cyan-400" />
                    AudioContext State
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase ${
                      isContextRunning
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : isContextSuspended
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                        : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                    }`}
                  >
                    {snapshot.audioContextState}
                  </span>
                </div>

                <div className="text-[11px] font-mono text-zinc-400 space-y-0.5">
                  <div className="flex justify-between">
                    <span>Échantillonnage :</span>
                    <span className="text-zinc-200 font-semibold">{snapshot.sampleRate ? `${snapshot.sampleRate} Hz` : 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Latence de base :</span>
                    <span className="text-zinc-200 font-semibold">{snapshot.baseLatencyMs !== null ? `${snapshot.baseLatencyMs} ms` : 'N/A'}</span>
                  </div>
                </div>

                {/* Autoplay Resume Action */}
                {isContextSuspended && (
                  <button
                    onClick={handleResumeContext}
                    className="w-full mt-2 py-1.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-black font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 active:scale-95 transition-all cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-black" />
                    Débloquer AudioContext (Resume)
                  </button>
                )}
              </div>

              {/* MediaStream & Tracks State */}
              <div className="p-3.5 rounded-2xl border border-white/10 bg-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                  <span className="flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-blue-400" />
                    MediaStream & Pistes
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase ${
                      snapshot.hasMediaStream
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                    }`}
                  >
                    {snapshot.hasMediaStream ? 'Actif' : 'Inactif'}
                  </span>
                </div>

                {snapshot.tracks.length > 0 ? (
                  <div className="space-y-1">
                    {snapshot.tracks.map((track) => (
                      <div
                        key={track.id}
                        className="p-1.5 rounded-lg bg-black/40 border border-white/5 text-[11px] font-mono flex items-center justify-between"
                      >
                        <span className="truncate max-w-[140px] text-zinc-200" title={track.label}>
                          {track.label}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {track.muted ? (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 text-[9px] flex items-center gap-0.5 font-bold">
                              <VolumeX className="h-2.5 w-2.5" /> MUTE
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] flex items-center gap-0.5">
                              <Volume2 className="h-2.5 w-2.5" /> LIVE
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 italic">
                    Aucun flux microphone rattaché pour l'instant.
                  </p>
                )}
              </div>
            </div>

            {/* 3. SIGNAL WATCHDOG & LIVE LEVEL METER */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                <span className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-cyan-400" />
                  Niveau Audio & Détecteur de Silence
                </span>
                <span className="font-mono text-cyan-300 font-bold text-xs">
                  {Math.round(snapshot.currentAudioLevel * 100)}% (Crête : {Math.round(snapshot.peakLevel * 100)}%)
                </span>
              </div>

              {/* Dynamic VU-Meter Bar */}
              <div className="w-full h-3 rounded-full bg-zinc-900 border border-white/10 overflow-hidden relative">
                <motion.div
                  className={`h-full transition-all duration-75 ${
                    snapshot.silenceDetected
                      ? 'bg-amber-500'
                      : snapshot.currentAudioLevel > 0.8
                      ? 'bg-red-500'
                      : snapshot.currentAudioLevel > 0.4
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                      : 'bg-cyan-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, snapshot.currentAudioLevel * 100))}%` }}
                />
                {/* Peak marker */}
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white shadow-sm"
                  style={{ left: `${Math.min(99, Math.max(0, snapshot.peakLevel * 100))}%` }}
                />
              </div>

              {/* Silence Status Message */}
              {snapshot.hasMediaStream && (
                <div className="flex items-center justify-between text-[11px]">
                  {snapshot.silenceDetected ? (
                    <span className="text-amber-400 flex items-center gap-1 font-semibold animate-pulse">
                      <AlertTriangle className="h-3 w-3" />
                      Silence suspect détecté ({snapshot.silentDurationSec}s sans signal sonore)
                    </span>
                  ) : snapshot.currentAudioLevel > 0.02 ? (
                    <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="h-3 w-3" />
                      Signal physique perçu par l'AnalyserNode
                    </span>
                  ) : (
                    <span className="text-zinc-500 italic">En attente de voix...</span>
                  )}
                </div>
              )}
            </div>

            {/* 4. ACTIONS & HARDWARE TEST TOOLBAR */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={handleRunProbe}
                disabled={isProbing}
                className="flex-1 min-w-[140px] py-2 px-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 active:scale-95 text-cyan-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                {isProbing ? 'Test en cours (2.5s)...' : 'Tester le micro direct'}
              </button>

              {onTriggerListening && (
                <button
                  onClick={() => {
                    onTriggerListening();
                  }}
                  className="py-2 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 active:scale-95 text-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Lancer l'écoute Orb
                </button>
              )}

              <button
                onClick={() => setShowGuide(!showGuide)}
                className="py-2 px-3 rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 active:scale-95 text-violet-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Guide d'autorisation
              </button>

              <button
                onClick={handleCopyReport}
                className="py-2 px-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 active:scale-95 text-zinc-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                title="Copier le rapport JSON complet pour le support"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copié !' : 'Copier rapport'}
              </button>

              <button
                onClick={handleClearLogs}
                className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 active:scale-95 text-zinc-400 hover:text-white transition-all cursor-pointer"
                title="Effacer le journal"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Troubleshooting Guide Accordion */}
            {showGuide && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="p-3.5 rounded-2xl border border-violet-500/30 bg-violet-950/30 text-xs space-y-2 text-violet-200"
              >
                <div className="font-bold text-violet-300 font-mono flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-violet-400" />
                  <span>Comment débloquer le microphone selon votre navigateur :</span>
                </div>
                <div className="space-y-1.5 text-[11px] leading-relaxed text-zinc-300">
                  <p>
                    <strong>• Google Chrome / Microsoft Edge (PC / Mac) :</strong> Cliquez sur l'icône de cadenas ou de curseurs à gauche de l'URL dans la barre d'adresse ➔ Activez l'option <em>Microphone</em> sur <strong>Autoriser</strong> ➔ Rechargez la page.
                  </p>
                  <p>
                    <strong>• Safari (iPhone / iPad / Mac) :</strong> Cliquez sur <em>Réglages de site</em> (icône aA) ➔ Activez <em>Microphone : Autoriser</em>. Dans Réglages iOS ➔ Safari ➔ Microphone ➔ Toujours autoriser.
                  </p>
                  <p>
                    <strong>• Mozilla Firefox :</strong> Cliquez sur l'icône de bouclier/micro à gauche de l'URL ➔ Supprimez l'interdiction et réessayez.
                  </p>
                  <p>
                    <strong>• Hébergement Hostinger / Statique :</strong> Renseignez votre clé API gratuite Gemini dans le <em>Coffre API (API Vault)</em> pour bénéficier de la transcription automatique même sans serveur Node.js actif.
                  </p>
                </div>
              </motion.div>
            )}

            {/* Probe Feedback Notification */}
            {probeResult && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-3 rounded-xl border text-xs leading-relaxed ${
                  probeResult.audioDetected
                    ? 'border-emerald-500/30 bg-emerald-950/40 text-emerald-200'
                    : probeResult.success
                    ? 'border-amber-500/30 bg-amber-950/40 text-amber-200'
                    : 'border-red-500/30 bg-red-950/40 text-red-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  {probeResult.audioDetected ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  )}
                  <span>Résultat du test micro direct</span>
                </div>
                <p>
                  {probeResult.audioDetected
                    ? `Succès ! Un signal audio a bien été capté (Crête maximale : ${Math.round(
                        probeResult.peakLevel * 100
                      )}%). Le matériel et les flux Web Audio sont 100% opérationnels.`
                    : probeResult.success
                    ? `Le flux micro a été obtenu mais aucun son n'a été perçu (Crête : ${Math.round(
                        probeResult.peakLevel * 100
                      )}%). Vérifiez le volume système, le bouton mute physique ou parlez plus fort.`
                    : `Échec du test : ${probeResult.error}`}
                </p>
              </motion.div>
            )}

            {/* 5. DIAGNOSTIC EVENT TIMELINE LOG */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                <span className="font-mono text-zinc-400 uppercase tracking-wider text-[11px]">
                  Journal des événements du cycle de vie ({logs.length})
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-2xl border border-white/10 bg-black/50 p-2.5 font-mono text-[11px] space-y-1.5 select-text">
                {logs.length === 0 ? (
                  <p className="text-zinc-600 text-center py-4 italic">Aucun événement enregistré.</p>
                ) : (
                  logs.map((log) => {
                    const timeStr = new Date(log.timestamp).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    });

                    return (
                      <div
                        key={log.id}
                        className={`p-1.5 rounded-lg flex items-start gap-2 leading-relaxed border ${
                          log.level === 'error'
                            ? 'border-red-500/20 bg-red-950/20 text-red-300'
                            : log.level === 'warn'
                            ? 'border-amber-500/20 bg-amber-950/20 text-amber-300'
                            : log.level === 'success'
                            ? 'border-emerald-500/20 bg-emerald-950/20 text-emerald-300'
                            : 'border-white/5 bg-white/[0.02] text-zinc-400'
                        }`}
                      >
                        <span className="text-[10px] text-zinc-500 shrink-0 select-none">[{timeStr}]</span>
                        <span className="px-1 py-0.2 rounded text-[9px] font-bold uppercase shrink-0 bg-white/5">
                          {log.category}
                        </span>
                        <span className="flex-1 break-words">{log.message}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* MODAL FOOTER */}
          <footer className="px-5 py-3 border-t border-white/10 flex items-center justify-between bg-black/40 text-xs">
            <span className="text-zinc-500 text-[11px] font-mono">
              Web Audio Lifecycle Diagnostics • Nexus AI
            </span>
            <button
              onClick={onClose}
              className="py-1.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs active:scale-95 transition-all cursor-pointer"
            >
              Fermer
            </button>
          </footer>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
