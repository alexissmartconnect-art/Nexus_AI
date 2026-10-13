import React, { useState, useEffect } from 'react';
import {
  Search,
  Bot,
  Columns2,
  Image,
  FileText,
  Workflow,
  KeyRound,
  PieChart,
  BookMarked,
  Sparkles,
  Command,
  ArrowRight,
  Zap,
  Terminal,
  Boxes,
  Plug,
  Brain,
  History,
  Subtitles,
  Flame,
  Palette,
  ExternalLink,
  Building2,
  GraduationCap,
  Music,
  Activity,
  Globe,
} from 'lucide-react';
import { DEFAULT_PROMPTS } from '../data/defaultData';
import { MASTER_MODELS_CATALOG } from '../lib/pricing';
import { SYSTEM_TOOLS_CATALOG } from '../lib/toolsCatalog';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onSelectPrompt: (promptText: string) => void;
  onSelectModel: (modelId: string) => void;
  onOpenTranscriber?: () => void;
  onOpenJarvis?: () => void;
  onOpenToolsHub?: () => void;
  isAdmin?: boolean;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectPrompt,
  onSelectModel,
  onOpenTranscriber,
  onOpenJarvis,
  onOpenToolsHub,
  isAdmin = false,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const filteredModels = MASTER_MODELS_CATALOG.filter(
    (m) =>
      m.label.toLowerCase().includes(query.toLowerCase()) ||
      m.description.toLowerCase().includes(query.toLowerCase())
  ).slice(0, 4);

  const filteredPrompts = DEFAULT_PROMPTS.filter(
    (p) =>
      p.title.toLowerCase().includes(query.toLowerCase()) ||
      p.text.toLowerCase().includes(query.toLowerCase())
  ).slice(0, 4);

  const quickNav = [
    { id: 'tools_hub', label: `⚡ Hub des Outils Originaux (Raccourci Alt+O — ${SYSTEM_TOOLS_CATALOG.length} outils & studios)`, icon: Sparkles, action: onOpenToolsHub },
    { id: 'live_orb', label: 'Conversation Live API 3.8 en temps réel (gemini-3.8-live)', icon: Sparkles, action: onOpenJarvis },
    { id: 'transcribe_audio', label: 'Transcripteur Audio & Dictée Vocale (gemini-3.5-transcribe)', icon: Music, action: onOpenTranscriber },
    { id: 'orchestrator', label: 'Chat Multi-Modèles & Orchestrateur IA', icon: Bot },
    { id: 'structured_prompt', label: 'Prompt Structuré (Few-Shot Input/Output & Inférence)', icon: Boxes },
    { id: 'project_auditor', label: 'Apps / Usine Web 360 (Visualiseur Live, Cloneur, Bac à sable, Export ZIP)', icon: Zap },
    { id: 'browser_operator', label: 'Navigateur Autonome (Manus Operator, Scraping, Formulaires & Recherche Web)', icon: Globe },
    { id: 'suno_audio', label: 'Studio Audio Suno & Découpe LTX (chunks.md, anonymisation copyright, découpe clips 20s/30s)', icon: Music },
    { id: 'agent_autonomous', label: 'Mode Agent Smith (Thinking & Résolution d\'objectifs)', icon: Brain },
    { id: 'creative_studio', label: 'Studio Visuel (Génération Image, Design & GenSpark Docs)', icon: Palette },
    { id: 'video_viral', label: 'Analyseur Vidéo & Diagnostic de Viralité IA', icon: Flame },
    { id: 'arena', label: 'Mode Arène (Comparatif 2 à 3 IA)', icon: Columns2 },
    { id: 'api_vault', label: 'Coffre des Clés API (Personnel & Privé)', icon: KeyRound },
    ...(isAdmin ? [{ id: 'knowledge', label: 'Base LAPTEK (Tarifs, Horaires, Consignes IA)', icon: Building2 }] : []),
    { id: 'budget', label: 'Factures, Devis Clients & Calculateur Budget', icon: PieChart },
    { id: 'prompts_notes', label: 'Bibliothèque de Prompts & Bloc-notes', icon: BookMarked },
    { id: 'skills_academy', label: 'Académie des Compétences IA & Méthodes', icon: GraduationCap },
    { id: 'technical_audit', label: 'Audit Technique & Santé Système (Temps Réel, Connexions API & Pannes)', icon: Activity },
  ].filter((item) => item.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 pt-20 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#0f111a] shadow-2xl shadow-black/80"
        onClick={(e) => e.stopPropagation()}
        id="commandPaletteModal"
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <Search className="h-5 w-5 text-violet-400" />
          <input
            type="text"
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
            placeholder="Rechercher un modèle, un prompt, un outil ou naviguer..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            id="commandPaletteInput"
          />
          <kbd className="rounded border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-zinc-400">
            ESC
          </kbd>
        </div>

        {/* Results Container */}
        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {/* Quick Navigation */}
          {quickNav.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Navigation Rapide
              </div>
              <div className="space-y-1 mt-1">
                {quickNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.action) {
                          item.action();
                        } else {
                          onNavigate(item.id);
                        }
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-200 hover:bg-violet-600/15 hover:text-violet-200 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-violet-400" />
                        <span>{item.label}</span>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-zinc-600" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Models */}
          {filteredModels.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Modèles IA
              </div>
              <div className="space-y-1 mt-1">
                {filteredModels.map((model) => (
                  <button
                    key={model.id}
                    onClick={() => {
                      onSelectModel(model.id);
                      onNavigate('orchestrator');
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-200 hover:bg-white/[0.05] transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <Zap className="h-4 w-4 text-cyan-400" />
                      <div>
                        <div className="font-medium text-white">{model.label}</div>
                        <div className="text-xs text-zinc-400">{model.description}</div>
                      </div>
                    </div>
                    <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400 font-mono">
                      {model.cost === 'free' ? 'Gratuit' : model.cost}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prompts */}
          {filteredPrompts.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Prompts Recommandés
              </div>
              <div className="space-y-1 mt-1">
                {filteredPrompts.map((prompt) => (
                  <button
                    key={prompt.id}
                    onClick={() => {
                      onSelectPrompt(prompt.text);
                      onNavigate('orchestrator');
                      onClose();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-zinc-200 hover:bg-white/[0.05] transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      <div>
                        <div className="font-medium text-white">{prompt.title}</div>
                        <div className="text-xs text-zinc-400 truncate max-w-md">
                          {prompt.text}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-zinc-500">{prompt.cat}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
