import React, { useState } from 'react';
import { AlertCircle, Bot, Check, Download, Loader2, ShieldCheck, Square, X } from 'lucide-react';
import type { ApiKeyRecord } from '../../types';
import { useAgentHandlers } from '../../hooks/useAgentHandlers';
import { useAgentRun, type AgentRunController, type SpeakKind } from '../../hooks/useAgentRun';
import type { AgentArtifact, AgentDeliverable } from '../../lib/agent/types';
import { isWeatherArtifact } from '../../lib/weather';
import { WeatherCard } from '../weather/WeatherCard';
import { ProgressBar } from '../ProgressBar';

const EXAMPLES = [
  'Cherche des infos sur la Tour Eiffel et crée une note de synthèse',
  'Quelle heure est-il à Tokyo ?',
  'Génère une image d’un phare au coucher du soleil',
];

const SAFE_SRC = /^(\/api\/media\/|data:image\/|https:\/\/)/;

interface Props {
  apiKeys: ApiKeyRecord[];
  /** Ajoute une note sans changer d'onglet. */
  onCreateNote?: (title: string, content: string) => void;
  /** Pilotage externe (Orbe vocal) : sinon la boîte pilote sa propre exécution. */
  controller?: AgentRunController;
  /** Affichage réduit (Orbe) : pas de champ de saisie ni d'exemples. */
  compact?: boolean;
  speak?: (text: string, kind: SpeakKind) => void;
  onClose?: () => void;
}

const Artifact: React.FC<{ a: AgentArtifact }> = ({ a }) =>
  a.kind === 'weather' ? (isWeatherArtifact(a) ? <WeatherCard w={a} /> : null) : SAFE_SRC.test(a.src) ? (
    <figure className="mt-2">
      <img src={a.src} alt={a.alt} className="max-h-64 rounded-lg border border-white/10" loading="lazy" />
      <figcaption className="mt-1 text-[10px] text-zinc-400">
        {a.provider} · {a.tier === 'free' ? 'gratuit' : 'payant'}
        {a.watermark ? ' · filigrane' : ''}
      </figcaption>
    </figure>
  ) : null;

const DeckCard: React.FC<{ d: AgentDeliverable }> = ({ d }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async (kind: 'pptx' | 'pdf') => {
    setBusy(kind);
    setErr(null);
    try {
      const dl = await import('../../lib/deck/download');
      const deck = d.deck as Parameters<typeof dl.downloadPptx>[0];
      if (kind === 'pptx') await dl.downloadPptx(deck);
      else dl.downloadPdf(deck);
    } catch (e) {
      setErr(`Téléchargement impossible : ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-2 rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs text-violet-100">
      <div className="font-semibold">Présentation prête : {d.title} ({d.slideCount} diapositives)</div>
      <div className="mt-2 flex gap-2">
        {(['pptx', 'pdf'] as const).map((k) => (
          <button key={k} type="button" disabled={!!busy} onClick={() => go(k)} className="inline-flex items-center gap-1 rounded-lg border border-violet-400/40 bg-violet-500/20 px-2.5 py-1 font-semibold hover:bg-violet-500/30 disabled:opacity-50">
            {busy === k ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
            {k.toUpperCase()}
          </button>
        ))}
      </div>
      {err && <div className="mt-1 text-rose-300">{err}</div>}
    </div>
  );
};

export const AgentBox: React.FC<Props> = ({ apiKeys, onCreateNote, controller, compact, speak, onClose }) => {
  const handlers = useAgentHandlers(apiKeys, onCreateNote);
  const own = useAgentRun({ handlers, speak, apiKeys });
  const agent = controller ?? own;
  const [goal, setGoal] = useState('');
  const { state } = agent;

  const submit = () => {
    const g = goal.trim();
    if (!g || agent.running) return;
    setGoal('');
    void agent.start(g);
  };

  return (
    <section aria-label="Agent" className="rounded-2xl border border-cyan-500/25 bg-[#0b1020]/90 p-3 text-sm text-zinc-100 shadow-xl">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold">
          <Bot className="h-4 w-4 text-cyan-300" />
          <span>Agent</span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300" title="L’agent n’utilise que des services gratuits ; toute action payante demanderait votre accord.">
            <ShieldCheck className="h-3 w-3" /> gratuit
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {state.phase !== 'idle' && !agent.running && (
            <button type="button" onClick={agent.reset} className="rounded-lg border border-white/10 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-white/10">Nouvelle tâche</button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Fermer l’agent" className="text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button>
          )}
        </div>
      </header>

      {!compact && (
        <div className="mt-2">
          <div className="flex items-end gap-2">
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={2}
              maxLength={2000}
              disabled={agent.running}
              placeholder="Que dois-je faire ? (recherche, image, note, présentation…)"
              className="min-h-[44px] flex-1 resize-none rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-cyan-400 focus:outline-none disabled:opacity-60"
            />
            {agent.running ? (
              <button type="button" onClick={agent.cancel} className="flex h-11 items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 text-xs font-bold text-rose-200 hover:bg-rose-500/25"><Square className="h-3.5 w-3.5" /> Stop</button>
            ) : (
              <button type="button" onClick={submit} disabled={goal.trim().length < 3} className="h-11 rounded-xl bg-cyan-500 px-4 text-xs font-bold text-black hover:bg-cyan-400 disabled:opacity-40">Lancer</button>
            )}
          </div>
          {state.phase === 'idle' && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button key={ex} type="button" onClick={() => setGoal(ex)} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10">{ex}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {compact && agent.running && (
        <button type="button" onClick={agent.cancel} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-200"><Square className="h-3 w-3" /> Stop</button>
      )}

      {state.goal && <p className="mt-3 text-xs text-zinc-400">Tâche : <span className="text-zinc-200">{state.goal}</span></p>}
      {state.strategy && (
        <p className="mt-1 text-[11px] text-zinc-500" data-testid="agent-strategy">
          {state.strategy.label}{state.strategy.paid ? ' · payant plafonné' : ''}{state.strategy.degradedFrom ? ` (repli depuis ${state.strategy.degradedFrom === 'trio' ? 'le trio' : 'le duo'})` : ''}
        </p>
      )}

      {state.steps.length > 0 && (
        <ol className="mt-2 space-y-1.5" aria-label="Étapes">
          {state.steps.map((s) => (
            <li key={s.step} className="rounded-lg border border-white/10 bg-white/[.03] px-2.5 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                {s.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" /> : s.status === 'ok' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <AlertCircle className="h-3.5 w-3.5 text-amber-400" />}
                <span className="font-semibold">{s.label}</span>
                {s.clientSide && <span className="rounded bg-white/10 px-1 text-[9px] text-zinc-300">sur votre appareil</span>}
                {typeof s.ms === 'number' && <span className="ml-auto text-[10px] text-zinc-500">{(s.ms / 1000).toFixed(1)} s</span>}
              </div>
              {s.summary && <div className="mt-0.5 pl-5 text-zinc-300">{s.summary}</div>}
              {s.artifact && <Artifact a={s.artifact} />}
            </li>
          ))}
        </ol>
      )}

      {agent.running && !state.pending && (
        <div className="mt-2" role="status">
          <ProgressBar
            id="agentRunProgress"
            active
            compact
            label={state.steps.find((x) => x.status === 'running')?.label || state.note || state.thinking || 'L’agent travaille…'}
            detail={state.steps.some((x) => x.status !== 'running') ? `${state.steps.filter((x) => x.status !== 'running').length} étape(s) terminée(s)` : undefined}
            onCancel={agent.cancel}
            cancelLabel="Stop"
          />
        </div>
      )}

      {state.pending && (
        <div role="alertdialog" aria-label="Confirmation requise" className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-100">
          <div className="font-bold">Confirmation requise</div>
          <p className="mt-1">{state.pending.summary}</p>
          {state.pending.details.length > 0 && <ul className="mt-1 list-disc pl-4 text-amber-200/90">{state.pending.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
          {typeof state.pending.costEur === 'number' && state.pending.costEur > 0 && <p className="mt-1 font-semibold">Coût estimé : {state.pending.costEur.toFixed(2)} €</p>}
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => void agent.confirm(true)} className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-black hover:bg-emerald-400">Confirmer</button>
            <button type="button" onClick={() => void agent.confirm(false)} className="rounded-lg border border-white/20 px-3 py-1 font-semibold hover:bg-white/10">Refuser</button>
          </div>
        </div>
      )}

      {state.deliverables.map((d, i) => <DeckCard key={i} d={d} />)}

      {state.final && (
        <div className="mt-3 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3 text-xs">
          <div className="whitespace-pre-wrap text-zinc-100">{state.final.text}</div>
          {state.final.status !== 'done' && <div className="mt-1 text-[10px] text-amber-300">Arrêt : {state.final.status}</div>}
        </div>
      )}
      {state.error && (
        <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{state.error.message}</span>
        </div>
      )}
    </section>
  );
};
