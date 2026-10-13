import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Eye,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Zap,
  ArrowRight,
  RotateCcw,
  Loader2,
  X,
  Maximize2,
  Monitor,
  Camera,
  Wand2,
  Layers,
  FileCode,
  ShieldCheck,
  Cpu,
} from 'lucide-react';
import { VisualRenderSnapshot, buildVisualSelfCorrectionPrompt } from '../../lib/visualCodeInspector';
import { WebProjectFile } from './webStudioTypes';

interface VisualCorrectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: VisualRenderSnapshot | null;
  files: WebProjectFile[];
  onTriggerSelfCorrection: (prompt: string, attachment: { name: string; type: string; size: number; dataUrl: string }) => void;
  onRetakeSnapshot?: () => void;
  isCapturing?: boolean;
}

export const VisualCorrectionModal: React.FC<VisualCorrectionModalProps> = ({
  isOpen,
  onClose,
  snapshot,
  files,
  onTriggerSelfCorrection,
  onRetakeSnapshot,
  isCapturing = false,
}) => {
  const [customDirective, setCustomDirective] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [selectedTab, setSelectedTab] = useState<'visual' | 'diagnostics' | 'code'>('visual');

  if (!isOpen || !snapshot) return null;

  const { metrics, consoleErrors, screenshotUrl, viewport, pagePath } = snapshot;

  const handleLaunchCorrection = () => {
    setIsApplying(true);
    const { prompt, attachment } = buildVisualSelfCorrectionPrompt(snapshot, files, customDirective.trim() || undefined);
    onTriggerSelfCorrection(prompt, attachment);
    setIsApplying(false);
    onClose();
  };

  const scoreColor =
    metrics.healthScore >= 90
      ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
      : metrics.healthScore >= 70
      ? 'text-amber-400 border-amber-500/30 bg-amber-500/10'
      : 'text-rose-400 border-rose-500/30 bg-rose-500/10';

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl border border-white/15 bg-[#0b0e18] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-gradient-to-r from-violet-950/40 via-[#0e1222] to-[#0b0e18]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 to-cyan-500 text-white shadow-lg shadow-violet-500/25">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-white tracking-tight">
                    Vision IA &amp; Auto-Correction du Rendu
                  </h2>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold border ${scoreColor}`}>
                    Santé : {metrics.healthScore}/100
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  L'IA inspecte visuellement ce qu'elle code pour corriger les bugs graphiques, responsive et erreurs JS.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {onRetakeSnapshot && (
                <button
                  type="button"
                  onClick={onRetakeSnapshot}
                  disabled={isCapturing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors disabled:opacity-50 cursor-pointer"
                  title="Recapturer le rendu actuel"
                >
                  {isCapturing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">Recapturer</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                title="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex items-center gap-2 px-5 pt-3 pb-2 border-b border-white/5 bg-[#090b12]">
            <button
              onClick={() => setSelectedTab('visual')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedTab === 'visual'
                  ? 'bg-violet-600/30 text-violet-200 border border-violet-500/40 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Capture Visuelle Réelle</span>
            </button>
            <button
              onClick={() => setSelectedTab('diagnostics')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedTab === 'diagnostics'
                  ? 'bg-violet-600/30 text-violet-200 border border-violet-500/40 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Diagnostic DOM &amp; Console ({metrics.detectedIssues.length + consoleErrors.length})</span>
            </button>
            <button
              onClick={() => setSelectedTab('code')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedTab === 'code'
                  ? 'bg-violet-600/30 text-violet-200 border border-violet-500/40 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <FileCode className="h-3.5 w-3.5" />
              <span>Fichiers Source ({files.length})</span>
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[58vh]">
            {selectedTab === 'visual' && (
              <div className="space-y-4">
                {/* Visual Screenshot Frame */}
                <div className="relative rounded-2xl border border-white/10 bg-black/60 overflow-hidden shadow-inner group">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-white/5 text-[11px] text-zinc-400 font-mono">
                    <div className="flex items-center gap-2">
                      <Monitor className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Rendu : {pagePath} ({viewport.width}x{viewport.height}px - Mode {viewport.deviceMode})</span>
                    </div>
                    <span className="text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Capture Multimodale Validée
                    </span>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto p-2 bg-[#06080e] flex items-center justify-center">
                    {screenshotUrl ? (
                      <img
                        src={screenshotUrl}
                        alt="Rendu live de l'application"
                        className="max-w-full h-auto rounded-xl border border-white/10 shadow-lg object-contain"
                      />
                    ) : (
                      <div className="py-12 text-center text-zinc-500 text-xs">
                        Aucun aperçu visuel capturé. Cliquez sur "Recapturer".
                      </div>
                    )}
                  </div>
                </div>

                {/* Quick Quality Chips */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-xl border border-white/10 bg-white/5 flex flex-col">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wider">Éléments DOM</span>
                    <span className="text-sm font-bold text-white font-mono">{metrics.totalElements}</span>
                  </div>
                  <div className="p-2.5 rounded-xl border border-white/10 bg-white/5 flex flex-col">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wider">Boutons &amp; Liens</span>
                    <span className="text-sm font-bold text-white font-mono">{metrics.buttonCount}</span>
                  </div>
                  <div className="p-2.5 rounded-xl border border-white/10 bg-white/5 flex flex-col">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wider">Images Actives</span>
                    <span className={`text-sm font-bold font-mono ${metrics.brokenImagesCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {metrics.imageCount - metrics.brokenImagesCount}/{metrics.imageCount}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl border border-white/10 bg-white/5 flex flex-col">
                    <span className="text-[10px] text-zinc-400 uppercase tracking-wider">Erreurs Console</span>
                    <span className={`text-sm font-bold font-mono ${consoleErrors.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {consoleErrors.length}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {selectedTab === 'diagnostics' && (
              <div className="space-y-3">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    <span>Anomalies et Points d'Amélioration Détectés</span>
                  </h3>

                  {metrics.detectedIssues.length === 0 && consoleErrors.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-400 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Aucune anomalie critique détectée. Le rendu HTML/CSS/JS est conforme.</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {metrics.detectedIssues.map((issue, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs text-amber-300 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                          <span>{issue}</span>
                        </div>
                      ))}

                      {consoleErrors.map((err, idx) => (
                        <div key={`err-${idx}`} className="flex items-start gap-2 text-xs text-rose-300 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 font-mono">
                          <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                          <span>{err}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedTab === 'code' && (
              <div className="space-y-2">
                <div className="text-xs text-zinc-400 mb-1">
                  Fichiers qui seront analysés conjointement avec la capture visuelle :
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {files.map((file) => (
                    <div key={file.path} className="p-3 rounded-xl border border-white/10 bg-white/5 flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode className="h-4 w-4 text-cyan-400 shrink-0" />
                        <span className="text-xs font-mono text-zinc-200 truncate">{file.path}</span>
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono">{file.content.length} car.</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Instruction Input */}
            <div className="pt-2">
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5 flex items-center gap-1.5">
                <Wand2 className="h-3.5 w-3.5 text-violet-400" />
                <span>Directive d'amélioration complémentaire (optionnel) :</span>
              </label>
              <input
                type="text"
                value={customDirective}
                onChange={(e) => setCustomDirective(e.target.value)}
                placeholder="Ex: Rends le header plus sombre, ajuste la taille des boutons et centre le formulaire..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-white/15 bg-black/50 text-white text-xs placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 transition-all"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isApplying) {
                    handleLaunchCorrection();
                  }
                }}
              />
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between px-5 py-4 border-t border-white/10 bg-[#090b12]">
            <div className="text-xs text-zinc-400 hidden sm:flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-cyan-400" />
              <span>L'image et le code source seront transmis au Chef d'Orchestre IA.</span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-300 transition-colors cursor-pointer"
              >
                Annuler
              </button>

              <button
                type="button"
                onClick={handleLaunchCorrection}
                disabled={isApplying}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white text-xs font-bold shadow-lg shadow-violet-600/30 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Lancement de l'Auto-Correction...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-cyan-300 animate-pulse" />
                    <span>✨ Lancer l'Auto-Correction par Vision IA</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
