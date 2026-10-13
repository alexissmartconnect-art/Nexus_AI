import React, { useState } from 'react';
import {
  AgentExecutionTask,
  AgentExecutionStep,
  isPathInCockpitSandbox,
  FORBIDDEN_COMMANDS_REGEX,
} from '../lib/cockpitAgentPrompt';
import {
  ShieldAlert,
  Globe,
  Terminal,
  Brain,
  CheckCircle2,
  XCircle,
  Play,
  RotateCcw,
  Sparkles,
  FolderLock,
  Layers,
  Clock,
  ExternalLink,
} from 'lucide-react';

interface AgentExecutionCardProps {
  task: AgentExecutionTask;
  onConfirm?: (taskId: string) => void;
  onReject?: (taskId: string) => void;
  onExecuteStep?: (step: AgentExecutionStep) => void;
}

export const AgentExecutionCard: React.FC<AgentExecutionCardProps> = ({
  task,
  onConfirm,
  onReject,
  onExecuteStep,
}) => {
  const [confirmed, setConfirmed] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState<number | null>(null);

  const getCapabilityIcon = (cap: string) => {
    switch (cap) {
      case 'browse':
        return <Globe className="h-4 w-4 text-cyan-400" />;
      case 'execute':
        return <Terminal className="h-4 w-4 text-amber-400" />;
      case 'ai_chat':
        return <Brain className="h-4 w-4 text-violet-400" />;
      default:
        return <Layers className="h-4 w-4 text-emerald-400" />;
    }
  };

  const getCapabilityBadge = (cap: string) => {
    switch (cap) {
      case 'browse':
        return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 'execute':
        return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 'ai_chat':
        return 'bg-violet-500/10 text-violet-400 border-violet-500/20';
      default:
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    }
  };

  const handleConfirm = () => {
    setConfirmed(true);
    setRejected(false);
    if (onConfirm) onConfirm(task.taskId);
  };

  const handleReject = () => {
    setRejected(true);
    setConfirmed(false);
    if (onReject) onReject(task.taskId);
  };

  return (
    <div className="my-4 rounded-xl border border-violet-500/30 bg-gradient-to-b from-zinc-900/90 to-zinc-950/90 p-4 shadow-2xl backdrop-blur-md">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600/20 text-violet-400 ring-1 ring-violet-500/30">
            <Sparkles className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-zinc-100">
                Plan d'Action Agent Autonome Cockpit
              </h4>
              <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-mono font-medium text-violet-300 border border-violet-500/20">
                {task.taskId || 'UUID-AGENT'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Décomposition multi-capacités (Browse, Execute, AI Chat) • Sandbox \`~/.cockpit/\`
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {task.rollbackOnError && (
            <span className="flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-[11px] text-zinc-300">
              <RotateCcw className="h-3 w-3 text-cyan-400" />
              Rollback Auto
            </span>
          )}
          <span className="flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-400 border border-emerald-500/20">
            <FolderLock className="h-3 w-3" />
            Sandbox Isolée
          </span>
        </div>
      </div>

      {/* Steps list */}
      <div className="mt-3 space-y-2.5">
        {task.steps.map((step, idx) => {
          const isScript = step.capability === 'execute' && step.params?.script;
          const isDangerous =
            isScript && FORBIDDEN_COMMANDS_REGEX.test(String(step.params.script));

          return (
            <div
              key={step.stepId || idx}
              className={`rounded-lg border p-3 transition-all ${
                isDangerous
                  ? 'border-rose-500/40 bg-rose-500/5'
                  : activeStepIdx === idx
                  ? 'border-violet-500/50 bg-violet-500/10'
                  : 'border-white/5 bg-zinc-900/60 hover:border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-300">
                    {step.stepId || idx + 1}
                  </span>
                  <span
                    className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${getCapabilityBadge(
                      step.capability
                    )}`}
                  >
                    {getCapabilityIcon(step.capability)}
                    <span className="capitalize">{step.capability}</span>
                  </span>
                  <span className="font-mono text-xs font-medium text-zinc-200">
                    {step.action}
                  </span>
                </div>

                {step.timeout && (
                  <span className="flex items-center gap-1 text-[11px] text-zinc-400">
                    <Clock className="h-3 w-3" />
                    {step.timeout}s max
                  </span>
                )}
              </div>

              {/* Params detail */}
              {step.params && (
                <div className="mt-2 rounded bg-black/40 p-2 font-mono text-[11px] text-zinc-300 overflow-x-auto border border-white/5">
                  {step.params.url && (
                    <div className="flex items-center gap-1.5 text-cyan-300">
                      <ExternalLink className="h-3 w-3" />
                      <span>URL : {step.params.url}</span>
                    </div>
                  )}
                  {step.params.script && (
                    <div className="text-amber-300">
                      <span>Script : </span>
                      <code>{step.params.script}</code>
                    </div>
                  )}
                  {step.params.prompt && (
                    <div className="text-violet-300">
                      <span>Prompt AI : </span>
                      <span>{step.params.prompt}</span>
                    </div>
                  )}
                  {!step.params.url && !step.params.script && !step.params.prompt && (
                    <pre className="text-zinc-400">
                      {JSON.stringify(step.params, null, 2)}
                    </pre>
                  )}
                </div>
              )}

              {/* Security Warning */}
              {isDangerous && (
                <div className="mt-2 flex items-center gap-1.5 rounded bg-rose-500/20 p-2 text-xs font-medium text-rose-300">
                  <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Avertissement : Commande restreinte détectée hors sandbox !</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Confirmation buttons */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
        <div className="text-xs text-zinc-400">
          {confirmed ? (
            <span className="flex items-center gap-1.5 font-medium text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Plan d'action validé par l'utilisateur. Exécution autorisée.
            </span>
          ) : rejected ? (
            <span className="flex items-center gap-1.5 font-medium text-rose-400">
              <XCircle className="h-4 w-4" />
              Plan d'action annulé par l'utilisateur.
            </span>
          ) : (
            <span>Validation requise avant de lancer la séquence d'actions.</span>
          )}
        </div>

        {!confirmed && !rejected && (
          <div className="flex items-center gap-2">
            <button
              onClick={handleReject}
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition-colors"
            >
              <XCircle className="h-4 w-4" />
              Annuler
            </button>
            <button
              onClick={handleConfirm}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/30 hover:from-violet-500 hover:to-indigo-500 transition-all"
            >
              <Play className="h-4 w-4 fill-white" />
              Valider & Exécuter le Plan
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
