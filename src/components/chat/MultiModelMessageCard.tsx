import React, { useState } from 'react';
import { Message, MessageMultiResponse } from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';
import {
  Users,
  Scale,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Clock,
  ExternalLink,
  ChevronRight,
  Columns,
  Layers,
  Trophy,
  Zap,
  Bookmark,
  Share2,
} from 'lucide-react';

interface MultiModelMessageCardProps {
  message: Message;
  onSaveNote?: (title: string, content: string) => void;
}

export const MultiModelMessageCard: React.FC<MultiModelMessageCardProps> = ({
  message,
  onSaveNote,
}) => {
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'tabs' | 'grid'>('tabs');
  const [copiedTab, setCopiedTab] = useState<number | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [winnerIndex, setWinnerIndex] = useState<number | null>(null);

  const multi = message.multiResponses || [];
  const consensus = message.consensusData;

  const handleCopyTab = (content: string, idx: number) => {
    navigator.clipboard.writeText(content);
    setCopiedTab(idx);
    setTimeout(() => setCopiedTab(null), 2000);
  };

  const handleCopyAll = () => {
    if (multi.length === 0) return;
    const combined = multi
      .map(
        (m, idx) =>
          `=== Modèle ${idx + 1} : ${m.roleName || m.model} (${m.model}) ===\n${m.content}\n`
      )
      .join('\n\n');
    navigator.clipboard.writeText(combined);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  // Helper pour formater la latence
  const formatLatency = (ms?: number) => {
    if (!ms) return null;
    if (ms >= 1000) {
      return `${(ms / 1000).toFixed(1)}s`;
    }
    return `${Math.round(ms)}ms`;
  };

  return (
    <div className="space-y-3 w-full">
      {/* 1. SQUAD RELAY STEP BANNER (If message is part of an Avengers Team Pipeline) */}
      {message.teamStep && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-[#15172b] to-[#121422] p-2.5 text-xs text-violet-200 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-600 text-[10px] font-bold text-white shadow">
              {message.teamStep.current}
            </span>
            <span className="font-bold text-white truncate">
              Étape {message.teamStep.current}/{message.teamStep.total} : {message.teamRole || message.teamStep.title}
            </span>
          </div>
          <span className="rounded-full bg-violet-500/20 border border-violet-500/40 px-2 py-0.5 text-[10px] font-mono text-violet-300 shrink-0">
            {message.model}
          </span>
        </div>
      )}

      {/* 2. CONSENSUS & DISPUTE ANALYSIS BOX (If consensus mode was executed) */}
      {consensus && (
        <div className="rounded-xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/30 via-[#111322] to-[#141829] p-3.5 space-y-2.5 text-xs shadow-md">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-2 text-indigo-300 font-bold">
              <Scale className="h-4 w-4 text-indigo-400" />
              <span>Arbitrage & Consensus Multi-IA</span>
            </div>
            <span className="rounded-full bg-sky-500/15 border border-sky-500/25 px-2 py-0.5 text-[10px] font-bold text-sky-200 font-mono">
              {consensus.agreementRate !== undefined && consensus.agreementRate !== null
                ? `Accord lexical estimé : ${consensus.agreementRate}%`
                : 'Confiance factuelle : non évaluée'}
            </span>
          </div>

          {consensus.agreementMethod === 'lexical_overlap' && (
            <p className="text-[10px] leading-relaxed text-zinc-500">
              L’indice compare le vocabulaire des réponses ; il ne mesure ni leur exactitude ni la probabilité qu’elles soient vraies.
            </p>
          )}
          {consensus.arbiterUsed === false && (
            <p role="status" className="text-[10px] text-amber-300">
              L’arbitre n’a pas répondu : les avis individuels restent disponibles, sans synthèse automatique.
              {consensus.arbiterError ? ` ${consensus.arbiterError}` : ''}
            </p>
          )}

          {consensus.agreements && consensus.agreements.length > 0 && (
            <div>
              <div className="text-[11px] font-bold text-emerald-300 flex items-center gap-1 mb-1">
                <CheckCircle2 className="h-3 w-3" />
                <span>Points de recoupement proposés :</span>
              </div>
              <ul className="space-y-1 text-zinc-300 text-[11px] list-disc list-inside pl-1">
                {consensus.agreements.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          )}

          {consensus.divergences && consensus.divergences.length > 0 && (
            <div>
              <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1 mb-1">
                <AlertTriangle className="h-3 w-3" />
                <span>Nuances & Différences de perspective :</span>
              </div>
              <ul className="space-y-1 text-zinc-300 text-[11px] list-disc list-inside pl-1">
                {consensus.divergences.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 3. MULTI-MODEL ARENA & COMPARISON CONTAINER */}
      {multi.length > 0 && (
        <div className="rounded-2xl border border-white/15 bg-[#0f111e] overflow-hidden shadow-xl">
          {/* Main Card Header: Title + Mode Switcher + Global Copy */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 bg-[#14182b] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-tr from-violet-600 to-fuchsia-600 text-white shadow-sm text-xs">
                🥊
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white">Arène Multi-IA</span>
                <span className="rounded-full bg-violet-500/20 border border-violet-500/30 px-2 py-0.5 text-[10px] font-semibold text-violet-300">
                  {multi.length} Modèles comparés
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {/* Toggle Tabs vs Grid View */}
              <div className="flex items-center rounded-lg bg-black/50 border border-white/10 p-0.5 text-xs">
                <button
                  onClick={() => setViewMode('tabs')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    viewMode === 'tabs'
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Affichage par onglets individuels détaillés"
                >
                  <Layers className="h-3 w-3" />
                  <span>Onglets</span>
                </button>
                <button
                  onClick={() => setViewMode('grid')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
                    viewMode === 'grid'
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Affichage comparatif côte à côte en grille"
                >
                  <Columns className="h-3 w-3" />
                  <span>Côte à côte</span>
                </button>
              </div>

              {/* Copy All Button */}
              <button
                onClick={handleCopyAll}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white transition-colors"
                title="Copier toutes les réponses comparées"
              >
                {copiedAll ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    <span className="text-emerald-300 font-semibold">Toutes copiées !</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3 text-zinc-400" />
                    <span className="hidden sm:inline">Tout copier</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* MODE 1: TABS VIEW (Responsive Flex-Wrap, All tabs 100% visible) */}
          {viewMode === 'tabs' && (
            <div>
              {/* Tabs Bar with Flex-Wrap so NO model tab is ever hidden or truncated */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-black/40 p-2">
                {multi.map((resp, idx) => {
                  const isSelected = selectedTabIndex === idx;
                  const isWinner = winnerIndex === idx;
                  const latencyStr = formatLatency(resp.latency);

                  return (
                    <button
                      key={idx}
                      onClick={() => setSelectedTabIndex(idx)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                        isSelected
                          ? 'bg-gradient-to-r from-violet-600 to-indigo-600 border-violet-400/50 text-white shadow-md ring-1 ring-violet-400/30'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <span className="text-sm">{resp.modelEmoji || '🤖'}</span>
                      <span className="font-bold">{resp.roleName || `Modèle ${idx + 1}`}</span>

                      {isWinner && (
                        <span className="flex items-center text-amber-300 text-[10px]" title="Élu meilleure réponse">
                          🏆
                        </span>
                      )}

                      {latencyStr && (
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[9px] font-mono ${
                            isSelected
                              ? 'bg-black/30 text-violet-200'
                              : 'bg-black/40 text-zinc-400 border border-white/5'
                          }`}
                        >
                          {latencyStr}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Active Tab Content Area */}
              {multi[selectedTabIndex] && (
                <div className="p-4 space-y-3">
                  {/* Model Metadata & Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className="text-base">{multi[selectedTabIndex].modelEmoji || '🤖'}</span>
                      <span className="font-bold text-white">
                        {multi[selectedTabIndex].roleName || `Modèle ${selectedTabIndex + 1}`}
                      </span>
                      <span className="text-zinc-500">•</span>
                      <span className="font-mono text-[11px] text-violet-300 truncate max-w-[260px] sm:max-w-md">
                        {multi[selectedTabIndex].model}
                      </span>
                      {multi[selectedTabIndex].latency && (
                        <span className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                          ⏱ {formatLatency(multi[selectedTabIndex].latency)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {/* Winner Star Button */}
                      <button
                        onClick={() =>
                          setWinnerIndex(winnerIndex === selectedTabIndex ? null : selectedTabIndex)
                        }
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                          winnerIndex === selectedTabIndex
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 shadow-sm'
                            : 'bg-white/5 border-white/10 text-zinc-400 hover:text-amber-300 hover:bg-white/10'
                        }`}
                        title="Désigner cette réponse comme la meilleure"
                      >
                        <Trophy className="h-3.5 w-3.5 text-amber-400" />
                        <span>
                          {winnerIndex === selectedTabIndex ? 'Meilleure Réponse' : 'Élire Vainqueur'}
                        </span>
                      </button>

                      {/* Copy Tab Button */}
                      <button
                        onClick={() =>
                          handleCopyTab(multi[selectedTabIndex].content, selectedTabIndex)
                        }
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:text-white transition-colors"
                        title="Copier cette réponse"
                      >
                        {copiedTab === selectedTabIndex ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-300 font-semibold">Copié !</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3 text-zinc-400" />
                            <span>Copier</span>
                          </>
                        )}
                      </button>

                      {/* Save Note Button */}
                      {onSaveNote && (
                        <button
                          onClick={() =>
                            onSaveNote(
                              `Réponse ${multi[selectedTabIndex].roleName || multi[selectedTabIndex].model}`,
                              multi[selectedTabIndex].content
                            )
                          }
                          className="flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-950/30 hover:bg-violet-950/60 px-2.5 py-1 text-xs text-violet-300 hover:text-white transition-colors"
                          title="Sauvegarder dans le bloc-notes"
                        >
                          <Bookmark className="h-3 w-3" />
                          <span>Note</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Formatted Markdown Body */}
                  <div className="text-sm leading-relaxed text-zinc-200 bg-black/20 rounded-xl p-3.5 border border-white/5">
                    <MarkdownRenderer
                      content={multi[selectedTabIndex].content}
                      isUser={false}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE 2: GRID COMPARISON VIEW (Side-by-Side simultaneous view) */}
          {viewMode === 'grid' && (
            <div className="p-3.5">
              <div
                className={`grid grid-cols-1 ${
                  multi.length === 2
                    ? 'md:grid-cols-2'
                    : multi.length >= 3
                    ? 'md:grid-cols-2 lg:grid-cols-3'
                    : 'grid-cols-1'
                } gap-3`}
              >
                {multi.map((resp, idx) => {
                  const isWinner = winnerIndex === idx;
                  const latencyStr = formatLatency(resp.latency);

                  return (
                    <div
                      key={idx}
                      className={`flex flex-col rounded-2xl border transition-all overflow-hidden ${
                        isWinner
                          ? 'border-amber-500/50 bg-amber-950/10 shadow-lg ring-1 ring-amber-500/30'
                          : 'border-white/10 bg-black/30 hover:border-white/20'
                      }`}
                    >
                      {/* Model Card Header */}
                      <div className="flex items-center justify-between border-b border-white/10 bg-[#121422] p-2.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-base shrink-0">{resp.modelEmoji || '🤖'}</span>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-white truncate">
                              {resp.roleName || `Modèle ${idx + 1}`}
                            </h4>
                            <div className="text-[10px] font-mono text-zinc-400 truncate">
                              {resp.model}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {latencyStr && (
                            <span className="rounded-full bg-black/50 border border-white/10 px-1.5 py-0.5 text-[9px] font-mono text-zinc-300">
                              ⏱ {latencyStr}
                            </span>
                          )}

                          <button
                            onClick={() =>
                              setWinnerIndex(winnerIndex === idx ? null : idx)
                            }
                            className={`p-1 rounded-md transition-colors ${
                              isWinner
                                ? 'text-amber-300 bg-amber-500/20'
                                : 'text-zinc-500 hover:text-amber-300'
                            }`}
                            title="Élire vainqueur"
                          >
                            <Trophy className="h-3.5 w-3.5" />
                          </button>

                          <button
                            onClick={() => handleCopyTab(resp.content, idx)}
                            className="p-1 rounded-md text-zinc-400 hover:text-white transition-colors"
                            title="Copier la réponse"
                          >
                            {copiedTab === idx ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Content */}
                      <div className="p-3 text-xs leading-relaxed text-zinc-200 flex-1 overflow-y-auto max-h-[550px] custom-scrollbar">
                        <MarkdownRenderer content={resp.content} isUser={false} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
