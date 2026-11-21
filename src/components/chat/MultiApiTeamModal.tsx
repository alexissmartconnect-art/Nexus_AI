import React, { useState } from 'react';
import { ChatTeamPreset, ChatTeamMember, ChatExecutionMode, ApiKeyRecord } from '../../types';
import { DEFAULT_CHAT_TEAM_PRESETS } from '../../data/chatTeamPresets';
import { WORKFLOW_PROVIDERS_CATALOG } from '../workflows/workflowConstants';
import {
  Users,
  Sparkles,
  Zap,
  Scale,
  Swords,
  UserCheck,
  Plus,
  Trash2,
  Globe,
  Sliders,
  Check,
  X,
  Bot,
  Info,
} from 'lucide-react';

interface MultiApiTeamModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeMode: ChatExecutionMode;
  onSelectMode: (mode: ChatExecutionMode) => void;
  currentTeam: ChatTeamMember[];
  onUpdateTeam: (members: ChatTeamMember[]) => void;
  apiKeys?: ApiKeyRecord[];
}

export const MultiApiTeamModal: React.FC<MultiApiTeamModalProps> = ({
  isOpen,
  onClose,
  activeMode,
  onSelectMode,
  currentTeam,
  onUpdateTeam,
  apiKeys = [],
}) => {
  const [selectedMode, setSelectedMode] = useState<ChatExecutionMode>(activeMode);
  const [teamMembers, setTeamMembers] = useState<ChatTeamMember[]>(
    currentTeam.length > 0 ? currentTeam : DEFAULT_CHAT_TEAM_PRESETS[0].members
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    DEFAULT_CHAT_TEAM_PRESETS[0].id
  );

  if (!isOpen) return null;

  const handleApplyPreset = (preset: ChatTeamPreset) => {
    setSelectedPresetId(preset.id);
    setSelectedMode(preset.mode);
    setTeamMembers(preset.members);
  };

  const handleAddMember = () => {
    const newMember: ChatTeamMember = {
      id: `member_${Date.now()}`,
      roleName: `Co-pilote IA ${teamMembers.length + 1}`,
      modelId: 'gemini-3.5-flash',
      provider: 'gemini',
      emoji: '🤖',
      systemInstruction: '',
      enableWebSearch: false,
    };
    setTeamMembers([...teamMembers, newMember]);
  };

  const handleRemoveMember = (idx: number) => {
    if (teamMembers.length <= 1) return;
    setTeamMembers(teamMembers.filter((_, i) => i !== idx));
  };

  const handleUpdateMember = (idx: number, patch: Partial<ChatTeamMember>) => {
    const updated = [...teamMembers];
    updated[idx] = { ...updated[idx], ...patch };
    setTeamMembers(updated);
  };

  const handleSave = () => {
    onSelectMode(selectedMode);
    onUpdateTeam(teamMembers);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md animate-in fade-in">
      <div className="w-full max-w-3xl rounded-2xl border border-white/15 bg-[#0f111e] p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-600 text-white shadow-md">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <span>Équipe & Collaboration Multi-IA</span>
                <span className="rounded-full bg-violet-500/20 border border-violet-500/40 px-2 py-0.5 text-[10px] font-mono text-violet-300">
                  Multi-API Live
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Faites collaborer simultanément différentes APIs (OpenRouter, Gemini, Claude, Mistral, Groq, DeepSeek) dans le même chat.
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

        {/* 1. Mode Selector Grid */}
        <div className="space-y-2">
          <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            <span>Mode d'Exécution dans le Chat</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {[
              {
                mode: 'solo' as ChatExecutionMode,
                name: 'Solo Standard',
                icon: '👤',
                badge: '1 Modèle',
                desc: 'Un seul modèle répond (avec Auto-Route si activé).',
              },
              {
                mode: 'squad_relay' as ChatExecutionMode,
                name: 'Escouade Avengers',
                icon: '⚡',
                badge: 'Relais Multi-IA',
                desc: 'Chaque IA intervient tour à tour pour enrichir la solution.',
              },
              {
                mode: 'consensus' as ChatExecutionMode,
                name: 'Conseil & Consensus',
                icon: '⚖️',
                badge: 'Arbitrage 3 IA',
                desc: 'Réponses parallèles + synthèse des accords & divergences.',
              },
              {
                mode: 'arena_compare' as ChatExecutionMode,
                name: 'Arène Multi-IA',
                icon: '🥊',
                badge: 'Comparateur',
                desc: 'Compare les réponses brutes côte à côte dans le chat.',
              },
              {
                mode: 'heavy_team' as ChatExecutionMode,
                name: 'Projet lourd',
                icon: '🛠️',
                badge: 'Parallèle',
                desc: 'Les API se partagent les tâches en même temps, puis un relecteur assemble le tout.',
              },
            ].map((m) => {
              const isSelected = selectedMode === m.mode;
              return (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => setSelectedMode(m.mode)}
                  className={`flex flex-col text-left p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-violet-500 bg-violet-600/20 text-white shadow-lg shadow-violet-600/20 ring-1 ring-violet-500/50'
                      : 'border-white/10 bg-black/30 text-zinc-300 hover:border-white/20 hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xl">{m.icon}</span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        isSelected
                          ? 'bg-violet-500 text-white'
                          : 'bg-white/10 text-zinc-400'
                      }`}
                    >
                      {m.badge}
                    </span>
                  </div>
                  <div className="font-bold text-xs text-white">{m.name}</div>
                  <div className="text-[10px] text-zinc-400 mt-1 leading-snug">
                    {m.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Team Presets Bar (Shown when a multi-AI mode is selected) */}
        {selectedMode !== 'solo' && (
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                <span>Presets d'Équipes Prédéfinis</span>
              </label>
              <span className="text-[11px] text-zinc-400">Cliquez pour charger</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEFAULT_CHAT_TEAM_PRESETS.map((preset) => {
                const isActivePreset = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset)}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                      isActivePreset
                        ? 'border-violet-500/80 bg-[#191b2e] ring-1 ring-violet-500/40'
                        : 'border-white/10 bg-black/25 hover:border-white/20 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="text-2xl shrink-0 mt-0.5">{preset.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-xs text-white truncate">
                          {preset.name}
                        </div>
                        <span className="text-[9px] font-mono text-violet-300 bg-violet-500/20 px-1.5 py-0.2 rounded">
                          {preset.members.length} IA
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2 mt-0.5">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Team Composition & Member Editor */}
        {selectedMode !== 'solo' && (
          <div className="space-y-3 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
                <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                <span>Composition des IA de l'Équipe ({teamMembers.length} co-pilotes)</span>
              </label>
              <button
                type="button"
                onClick={handleAddMember}
                className="flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-600/20 px-2.5 py-1 text-xs font-semibold text-violet-200 hover:bg-violet-600/30 transition-all"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter une IA</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {teamMembers.map((member, idx) => {
                const currentProvObj =
                  WORKFLOW_PROVIDERS_CATALOG.find((p) => p.id === member.provider) ||
                  WORKFLOW_PROVIDERS_CATALOG[0];

                return (
                  <div
                    key={member.id || idx}
                    className="rounded-xl border border-white/10 bg-black/40 p-3 space-y-2.5 transition-all hover:border-white/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-violet-600/30 text-xs font-bold text-violet-300">
                          {idx + 1}
                        </span>
                        <input
                          type="text"
                          value={member.roleName}
                          onChange={(e) =>
                            handleUpdateMember(idx, { roleName: e.target.value })
                          }
                          placeholder="Nom du Rôle (ex: Architecte, Coder, Auditeur)"
                          className="flex-1 rounded-lg border border-white/10 bg-black/50 px-2.5 py-1 text-xs text-white font-semibold focus:border-violet-500 focus:outline-none"
                        />
                      </div>

                      {teamMembers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(idx)}
                          className="text-zinc-500 hover:text-red-400 p-1 transition-colors"
                          title="Supprimer cette IA de l'équipe"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      {/* Provider Select */}
                      <div>
                        <label className="text-[10px] text-zinc-400 font-semibold block mb-1">
                          Fournisseur API
                        </label>
                        <select
                          value={member.provider}
                          onChange={(e) => {
                            const newProv = e.target.value;
                            const provObj = WORKFLOW_PROVIDERS_CATALOG.find(
                              (p) => p.id === newProv
                            );
                            const newModel =
                              provObj && provObj.models.length > 0
                                ? provObj.models[0].id
                                : member.modelId;
                            handleUpdateMember(idx, {
                              provider: newProv,
                              modelId: newModel,
                            });
                          }}
                          className="w-full rounded-lg border border-white/10 bg-[#161828] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500"
                        >
                          {WORKFLOW_PROVIDERS_CATALOG.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.icon} {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Model Select */}
                      <div className="sm:col-span-2">
                        <label className="text-[10px] text-zinc-400 font-semibold block mb-1">
                          Modèle Spécialisé
                        </label>
                        <select
                          value={member.modelId}
                          onChange={(e) =>
                            handleUpdateMember(idx, { modelId: e.target.value })
                          }
                          className="w-full rounded-lg border border-white/10 bg-[#161828] px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500 truncate"
                        >
                          {currentProvObj.models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} {m.description ? `(${m.description})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Option Web Search Grounding */}
                    <div className="flex items-center justify-between pt-1 border-t border-white/5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer text-zinc-300 hover:text-white">
                        <input
                          type="checkbox"
                          checked={Boolean(member.enableWebSearch)}
                          onChange={(e) =>
                            handleUpdateMember(idx, {
                              enableWebSearch: e.target.checked,
                            })
                          }
                          className="rounded border-white/20 bg-black/40 text-violet-600 focus:ring-0"
                        />
                        <span className="flex items-center gap-1 text-[11px]">
                          <Globe className="h-3 w-3 text-cyan-400" />
                          <span>Recherche Web Live (Google Grounding / Brave)</span>
                        </span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tip info banner */}
        <div className="flex items-start gap-2 rounded-xl border border-violet-500/20 bg-violet-950/20 p-2.5 text-xs text-zinc-300">
          <Info className="h-4 w-4 text-violet-400 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed">
            <strong className="text-violet-200">Astuce Mentions :</strong> Vous pouvez aussi mentionner directement des IA dans vos messages avec{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@equipe</code>,{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@lourd</code>,{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@gemini</code>,{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@claude</code>,{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@deepseek</code> ou{' '}
            <code className="bg-black/40 px-1 py-0.5 rounded text-cyan-300">@mistral</code> pour les déclencher à la volée !
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-400 hover:text-white transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:from-violet-500 hover:to-indigo-500 transition-all active:scale-95"
          >
            <Check className="h-4 w-4" />
            <span>Activer l'Équipe sur le Chat</span>
          </button>
        </div>
      </div>
    </div>
  );
};
