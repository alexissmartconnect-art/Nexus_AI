import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Wand2,
  ChevronDown,
  ChevronUp,
  Bug,
  Lock,
  Zap,
  Copy,
  Check,
  Code2,
} from 'lucide-react';
import { CodeAnalysisReport, generateCodeControllerFixPrompt } from '../lib/codeControllerEngine';

interface CodeControllerDrawerProps {
  report: CodeAnalysisReport;
  code: string;
  onSendFixToChat?: (prompt: string) => void;
  onRunCode?: () => void;
}

export const CodeControllerDrawer: React.FC<CodeControllerDrawerProps> = ({
  report,
  code,
  onSendFixToChat,
  onRunCode,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const getScoreBadge = (score: number) => {
    if (score >= 90) {
      return {
        bg: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
        icon: ShieldCheck,
        label: 'Certifié Conforme',
      };
    }
    if (score >= 70) {
      return {
        bg: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
        icon: AlertTriangle,
        label: 'Avertissements mineurs',
      };
    }
    return {
      bg: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
      icon: ShieldAlert,
      label: 'Anomalies critiques',
    };
  };

  const badge = getScoreBadge(report.score);
  const BadgeIcon = badge.icon;

  const handleCopyFixPrompt = () => {
    const fixPrompt = generateCodeControllerFixPrompt(code, report);
    if (onSendFixToChat) {
      onSendFixToChat(fixPrompt);
    } else {
      navigator.clipboard.writeText(fixPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    }
  };

  return (
    <div className="border-t border-white/10 bg-[#090b12] text-xs font-sans select-none">
      {/* Mini Bar Preview / Toggle */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 font-bold">
            <span className="text-violet-400 font-mono text-[11px] uppercase tracking-wider flex items-center gap-1">
              <Code2 className="h-3.5 w-3.5" />
              Contrôleur de Code
            </span>
          </div>

          {/* Status Badge */}
          <span
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.bg}`}
          >
            <BadgeIcon className="h-3 w-3" />
            <span>Score : {report.score}/100</span>
          </span>

          {/* Issues Count Pills */}
          {report.issues.length === 0 ? (
            <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-emerald-400">
              <CheckCircle2 className="h-3 w-3" />
              0 erreur de syntaxe & 0 vulnérabilité
            </span>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5 text-[10px]">
              {report.metrics.errorsCount > 0 && (
                <span className="rounded bg-rose-500/20 px-1.5 py-0.2 text-rose-300 border border-rose-500/30">
                  {report.metrics.errorsCount} erreur{report.metrics.errorsCount > 1 ? 's' : ''}
                </span>
              )}
              {report.metrics.vulnerabilitiesCount > 0 && (
                <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-amber-300 border border-amber-500/30">
                  {report.metrics.vulnerabilitiesCount} risque{report.metrics.vulnerabilitiesCount > 1 ? 's' : ''} sécu
                </span>
              )}
              {report.metrics.warningsCount > 0 && (
                <span className="rounded bg-zinc-700/50 px-1.5 py-0.2 text-zinc-300">
                  {report.metrics.warningsCount} avert.
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {report.issues.length > 0 && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleCopyFixPrompt();
              }}
              className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-600/30 hover:bg-violet-600/50 text-violet-200 border border-violet-500/40 text-[10px] font-bold transition-all"
              title="Demander la correction automatique au Chef d'Orchestre"
            >
              <Wand2 className="h-3 w-3 text-violet-300" />
              <span>{onSendFixToChat ? 'Corriger avec le Chef' : copiedPrompt ? 'Prompt copié !' : 'Corriger (Prompt)'}</span>
            </button>
          )}

          <div className="text-zinc-400">
            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </div>
        </div>
      </div>

      {/* Expanded Report Drawer */}
      {isOpen && (
        <div className="border-t border-white/10 bg-black/60 p-3.5 space-y-3 animate-in fade-in duration-150">
          {/* Summary Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                {report.isValid ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                )}
                <span>{report.summary}</span>
              </div>
              <div className="text-[11px] text-zinc-400">
                {report.metrics.linesCount} lignes analysées • {report.metrics.functionsCount} fonction(s) détectée(s) • Langage : {report.language}
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              {onRunCode && (
                <button
                  onClick={onRunCode}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-all"
                >
                  <Zap className="h-3.5 w-3.5 fill-current" />
                  <span>Tester Sandbox</span>
                </button>
              )}
              <button
                onClick={handleCopyFixPrompt}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 border border-violet-500/40 text-xs font-bold transition-all"
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>{onSendFixToChat ? 'Envoyer au Chef IA' : copiedPrompt ? 'Copié !' : 'Copier Prompt Fix'}</span>
              </button>
            </div>
          </div>

          {/* Issues List */}
          {report.issues.length === 0 ? (
            <div className="p-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>
                <strong>Audit 100% Validé :</strong> Aucune vulnérabilité XSS, aucune clé d'API exposée, structure syntaxique équilibrée et conforme aux standards.
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Détail des {report.issues.length} observation(s) du contrôleur :
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {report.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                      issue.severity === 'security'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : issue.severity === 'error'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                        : 'bg-zinc-800/40 border-white/10 text-zinc-300'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {issue.severity === 'security' ? (
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                      ) : issue.severity === 'error' ? (
                        <XCircle className="h-3.5 w-3.5 text-rose-400" />
                      ) : (
                        <Bug className="h-3.5 w-3.5 text-zinc-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 font-bold">
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 font-mono">
                          Ligne {issue.line}
                        </span>
                        <span className="text-white">{issue.title}</span>
                        <span className="text-[9px] text-zinc-400 font-mono">[{issue.rule}]</span>
                      </div>
                      <div className="text-[11px] opacity-90 leading-relaxed">{issue.description}</div>
                      {issue.suggestedFix && (
                        <div className="text-[10px] text-emerald-400 flex items-center gap-1 font-mono mt-0.5">
                          <span>💡 Suggestion : {issue.suggestedFix}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
