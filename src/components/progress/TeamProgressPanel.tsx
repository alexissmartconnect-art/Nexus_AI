import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Clock, Loader2, X, Ban } from 'lucide-react';
import { PROVIDER_METADATA } from '../../lib/pricing';
import { TEAM_PHASES, formatDuration, summarizeTeamProgress, type ProgressTask, type TeamProgressSnapshot } from '../../lib/teamProgress';
import { ProgressShell } from './ProgressShell';

const SHORT_PROVIDER: Record<string, string> = {
  gemini: 'Gemini', google: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', zai: 'Z.ai', ifm: 'IFM', meta: 'Meta Muse', cloudflare: 'Cloudflare',
  qwen: 'Qwen', agnes: 'Agnes', mistral: 'Mistral', openai: 'OpenAI', anthropic: 'Claude', deepseek: 'DeepSeek', ollama: 'Ollama',
};
/** Nom court du fournisseur réellement servi (lisible sur mobile). */
const providerLabel = (p?: string): string => {
  if (!p) return '';
  const meta = (PROVIDER_METADATA as Record<string, { label?: string }>)[p]?.label;
  return SHORT_PROVIDER[p] || (meta ? meta.split('(')[0].trim() : p);
};

function shortModel(model?: string): string {
  if (!model) return '';
  const last = model.split('/').pop() || model;
  return last.replace(/:free$/, '');
}

const STATUS_TEXT: Record<ProgressTask['status'], string> = {
  waiting: 'En attente',
  running: 'En cours',
  done: 'Fini',
  relay: 'Relais',
  error: 'Échec',
  cancelled: 'Arrêté',
};

function StatusIcon({ status }: { status: ProgressTask['status'] }) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (status) {
    case 'done': return <Check className={`${cls} text-emerald-400`} aria-hidden="true" />;
    case 'running': return <Loader2 className={`${cls} text-violet-300 motion-safe:animate-spin`} aria-hidden="true" />;
    case 'relay': return <ArrowRight className={`${cls} text-amber-300`} aria-hidden="true" />;
    case 'error': return <X className={`${cls} text-rose-400`} aria-hidden="true" />;
    case 'cancelled': return <Ban className={`${cls} text-zinc-400`} aria-hidden="true" />;
    default: return <Clock className={`${cls} text-zinc-500`} aria-hidden="true" />;
  }
}

/** Chrono réel : avance chaque seconde tant que l'équipe travaille (rien n'est simulé). */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export interface TeamProgressPanelProps {
  snapshot: TeamProgressSnapshot;
  title?: string;
  onStop?: () => void;
  /** Pour les tests / aperçus : horloge figée. */
  now?: number;
}

export const TeamProgressPanel: React.FC<TeamProgressPanelProps> = ({ snapshot, title = 'Équipe au travail', onStop, now: fixedNow }) => {
  const running = snapshot.state === 'running';
  const liveNow = useNow(running && fixedNow === undefined);
  const now = fixedNow ?? liveNow;
  const { done, total } = summarizeTeamProgress(snapshot);
  const elapsed = (snapshot.endedAt ?? now) - snapshot.startedAt;
  const phaseIdx = TEAM_PHASES.findIndex((p) => p.id === snapshot.phase);
  return (
    <ProgressShell
      title={title}
      phases={TEAM_PHASES}
      currentPhase={phaseIdx < 0 ? 0 : phaseIdx}
      state={snapshot.state}
      done={done}
      total={total}
      elapsedLabel={formatDuration(elapsed)}
      onStop={onStop}
    >
      {snapshot.tasks.length > 0 && (
        <ul className="mt-2 divide-y divide-white/5" aria-label="Tâches">
          {snapshot.tasks.map((t) => {
            const taskMs = t.elapsedMs ?? (t.status === 'running' && t.startedAt ? (snapshot.endedAt ?? now) - t.startedAt : undefined);
            const status = t.status === 'running' && t.relayFrom
              ? `Relais vers ${providerLabel(t.provider)}`
              : t.status === 'done' && t.relayFrom
              ? `Fini · relais depuis ${providerLabel(t.relayFrom)}`
              : t.status === 'relay'
              ? `Quota atteint chez ${providerLabel(t.relayFrom)}, relais…`
              : STATUS_TEXT[t.status];
            return (
              <li key={t.id} className="min-w-0 py-1.5" data-task-status={t.status}>
                <div className="flex min-w-0 items-center gap-2">
                  <StatusIcon status={t.status} />
                  <span className="min-w-0 flex-1 truncate text-zinc-100" title={t.title}>{t.title}</span>
                  <span className="shrink-0 tabular-nums text-[11px] text-zinc-500">{taskMs !== undefined ? formatDuration(taskMs) : ''}</span>
                </div>
                <div className="mt-0.5 flex min-w-0 items-center gap-2 pl-[22px]">
                  {t.provider && (
                    <span
                      className="min-w-0 max-w-[65%] truncate rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-300"
                      title={`Répond : ${providerLabel(t.provider)}${t.model ? ` · ${t.model}` : ''}${t.relayFrom ? ` (relais depuis ${providerLabel(t.relayFrom)})` : ''}`}
                      data-testid="task-provider"
                    >
                      {providerLabel(t.provider)}{t.model ? ` · ${shortModel(t.model)}` : ''}
                    </span>
                  )}
                  <span className={`min-w-0 truncate text-[11px] ${t.status === 'error' ? 'text-rose-300' : t.status === 'relay' || t.relayFrom ? 'text-amber-200' : 'text-zinc-400'}`}>
                    <span className="sr-only">{t.title} : </span>{status}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </ProgressShell>
  );
};
