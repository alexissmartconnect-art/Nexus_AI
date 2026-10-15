import React, { useState } from 'react';
import {
  Sliders,
  X,
  Sparkles,
  Bot,
  Brain,
  Shield,
  Code2,
  FileJson,
  Globe,
  HelpCircle,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Zap,
} from 'lucide-react';
import { ApiKeyRecord, ModelSpec } from '../../types';
import { MASTER_MODELS_CATALOG } from '../../lib/pricing';
import { useLaptekTheme } from '../../context/LaptekThemeContext';

export interface StudioParametersState {
  modelId: string;
  systemInstruction: string;
  temperature: number;
  topP: number;
  topK: number;
  maxOutputTokens: number;
  thinkingBudget: number;
  enableSearchGrounding: boolean;
  enableCodeExecution: boolean;
  enableJsonMode: boolean;
  jsonSchemaText: string;
  safetyLevel: 'BLOCK_NONE' | 'BLOCK_ONLY_HIGH' | 'BLOCK_MEDIUM_AND_ABOVE';
}

export const DEFAULT_STUDIO_PARAMETERS: StudioParametersState = {
  modelId: 'gemini-3.8-flash',
  systemInstruction: 'Tu es un assistant IA expert et rigoureux, spécialisé dans l\'architecture logicielle, la rédaction de précision et l\'analyse technique.',
  temperature: 0.7,
  topP: 0.95,
  topK: 40,
  maxOutputTokens: 8192,
  thinkingBudget: 4096,
  enableSearchGrounding: false,
  enableCodeExecution: true,
  enableJsonMode: false,
  jsonSchemaText: '{\n  "type": "object",\n  "properties": {\n    "result": { "type": "string" }\n  }\n}',
  safetyLevel: 'BLOCK_ONLY_HIGH',
};

const SYSTEM_PRESETS = [
  {
    name: 'Architecte Web',
    text: 'Tu es un Architecte Logiciel Senior et Expert Frontend/Backend (HTML5, Tailwind CSS, TypeScript, Node.js). Produis du code impeccable, modulaire, sécurisé et prêt pour la production sans placeholders.',
  },
  {
    name: 'Rédacteur Élite',
    text: 'Tu es un Rédacteur Publicitaire et Copywriter d\'exception. Tes écrits sont percutants, structurés, élégants et adaptés à une audience exigeante.',
  },
  {
    name: 'Expert Python & Data',
    text: 'Tu es un Data Scientist et Ingénieur Python chevronné. Écris du code vectorisé, documenté, avec gestion stricte des exceptions et typage complet.',
  },
  {
    name: 'Auditeur Sécurité',
    text: 'Tu es un Auditeur en Cybersécurité et Pentesteur d\'applications web. Analyse rigoureusement le code pour détecter les failles (SSRF, XSS, injections, fuite d\'identifiants).',
  },
];

interface LaptekStudioParameterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  params: StudioParametersState;
  onChangeParams: (updater: (prev: StudioParametersState) => StudioParametersState) => void;
  apiKeys: ApiKeyRecord[];
  onOpenVault: () => void;
}

export const LaptekStudioParameterDrawer: React.FC<LaptekStudioParameterDrawerProps> = ({
  isOpen,
  onClose,
  params,
  onChangeParams,
  apiKeys,
  onOpenVault,
}) => {
  const { isDark } = useLaptekTheme();
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<'all' | 'gemini' | 'openrouter' | 'mistral' | 'groq' | 'agnes'>('all');

  // Close on Escape key
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Filter curated models from MASTER_MODELS_CATALOG strictly aligned with the 5 official providers
  const curatedModelIds = [
    'gemini-3.8-flash',
    'gemini-3.1-pro-preview',
    'gemini-2.0-flash',
    'openrouter/free',
    'openrouter/auto',
    'openrouter/anthropic/claude-3.7-sonnet',
    'openrouter/anthropic/claude-3.5-sonnet',
    'openrouter/openai/gpt-4o',
    'openrouter/openai/o3-mini',
    'openrouter/deepseek/deepseek-r1',
    'openrouter/deepseek/deepseek-chat',
    'openrouter/meta-llama/llama-3.3-70b-instruct:free',
    'openrouter/qwen/qwen-2.5-coder-32b-instruct',
    'mistral/mistral-large-latest',
    'mistral/codestral-latest',
    'mistral/ministral-8b-latest',
    'groq/llama-3.3-70b-versatile',
    'groq/mixtral-8x7b-32768',
    'agnes/agnes-2.5-flash',
    'agnes/Agnes-3.0-Flash',
  ];

  const availableModels: ModelSpec[] = curatedModelIds
    .map((id) => MASTER_MODELS_CATALOG.find((m) => m.id === id))
    .filter((m): m is ModelSpec => Boolean(m));

  const filteredModels = availableModels.filter((m) => {
    if (selectedProviderFilter === 'all') return true;
    if (selectedProviderFilter === 'gemini' && (m.provider === 'google' || m.provider === 'gemini')) return true;
    return m.provider === selectedProviderFilter;
  });

  const activeModelSpec = MASTER_MODELS_CATALOG.find((m) => m.id === params.modelId) || availableModels[0];

  // Check key availability for active model provider
  const requiredProviderKey = activeModelSpec?.provider === 'gemini' ? 'gemini' : activeModelSpec?.provider || 'google';
  const hasKeyForModel = Boolean(
    apiKeys.find(
      (k) => (k.provider === requiredProviderKey || (requiredProviderKey === 'google' && k.provider === 'gemini')) && k.key && k.key.trim().length > 0
    ) || (activeModelSpec?.provider === 'openrouter' && apiKeys.some((k) => k.provider === 'openrouter' && k.key))
  );

  return (
    <>
      {/* Backdrop for clicking outside */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs transition-opacity animate-in fade-in"
      />

      <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col shadow-2xl transition-all animate-in slide-in-from-right duration-200">
        {/* Drawer Container */}
        <div
          className={`flex h-full flex-col border-l ${
            isDark
              ? 'bg-[#121620] border-white/10 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900 shadow-xl'
          }`}
        >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b px-4 py-3.5 ${
            isDark ? 'border-white/10 bg-[#161b27]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Sliders className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Paramètres Studio</h2>
              <p className="text-[11px] text-slate-400">Modèles Multi-API & Inférence</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`rounded-lg p-1.5 transition-colors ${
              isDark ? 'text-slate-400 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-200 hover:text-slate-900'
            }`}
            title="Fermer le panneau"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Section 1: Multi-Provider Model Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Modèle d'IA Principal
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                {hasKeyForModel ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                    <CheckCircle2 className="h-3 w-3" /> Clé API prête
                  </span>
                ) : (
                  <button
                    onClick={onOpenVault}
                    className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-semibold cursor-pointer underline underline-offset-2"
                  >
                    <KeyRound className="h-3 w-3" /> Clé manquante (Ajouter)
                  </button>
                )}
              </div>
            </div>

            {/* Provider Filter Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs scrollbar-none">
              {(['all', 'gemini', 'openrouter', 'mistral', 'groq', 'agnes'] as const).map((prov) => {
                const labelMap: Record<string, string> = {
                  all: 'Tous',
                  gemini: 'Gemini',
                  openrouter: 'OpenRouter',
                  mistral: 'Mistral',
                  groq: 'Groq',
                  agnes: 'Agnes AI',
                };
                return (
                  <button
                    key={prov}
                    onClick={() => setSelectedProviderFilter(prov)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                      selectedProviderFilter === prov
                        ? isDark
                          ? 'bg-amber-500 text-slate-950 shadow-sm font-bold'
                          : 'bg-amber-500 text-white font-bold'
                        : isDark
                        ? 'bg-white/5 text-slate-400 hover:text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {labelMap[prov] || prov}
                  </button>
                );
              })}
            </div>

            {/* Model Select Dropdown */}
            <select
              value={params.modelId}
              onChange={(e) =>
                onChangeParams((p) => ({ ...p, modelId: e.target.value }))
              }
              className={`w-full rounded-xl border p-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50 transition-all ${
                isDark
                  ? 'border-white/10 bg-[#0d1017] text-white'
                  : 'border-slate-300 bg-white text-slate-900 shadow-sm'
              }`}
            >
              {filteredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.provider.toUpperCase()}) — {m.contextWindow}
                </option>
              ))}
            </select>

            {/* Selected Model Capability Chips */}
            {activeModelSpec && (
              <div
                className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                  isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span className="text-amber-400">{activeModelSpec.label}</span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Contexte: {activeModelSpec.contextWindow}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2">
                  {activeModelSpec.description}
                </p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {activeModelSpec.caps.map((cap) => (
                    <span
                      key={cap}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ${
                        isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section 2: System Instructions */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Instructions Système (System Prompt)
              </label>
              <button
                onClick={() =>
                  onChangeParams((p) => ({
                    ...p,
                    systemInstruction: DEFAULT_STUDIO_PARAMETERS.systemInstruction,
                  }))
                }
                className="text-[11px] text-slate-400 hover:text-amber-400 flex items-center gap-1"
                title="Réinitialiser"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1 text-xs">
              {SYSTEM_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() =>
                    onChangeParams((p) => ({
                      ...p,
                      systemInstruction: preset.text,
                    }))
                  }
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-medium border transition-all ${
                    isDark
                      ? 'border-white/10 bg-white/5 text-slate-300 hover:border-amber-400/50 hover:text-amber-300'
                      : 'border-slate-200 bg-slate-100 text-slate-700 hover:border-amber-500 hover:text-amber-700'
                  }`}
                >
                  {preset.name}
                </button>
              ))}
            </div>

            <textarea
              value={params.systemInstruction}
              onChange={(e) =>
                onChangeParams((p) => ({
                  ...p,
                  systemInstruction: e.target.value,
                }))
              }
              rows={4}
              placeholder="Définissez les règles absolues, le persona ou le formatage imposé au modèle..."
              className={`w-full rounded-xl border p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-sans resize-y ${
                isDark
                  ? 'border-white/10 bg-[#0d1017] text-white'
                  : 'border-slate-300 bg-white text-slate-900'
              }`}
            />
          </div>

          {/* Section 3: Fine-Tuning Sliders */}
          <div className="space-y-4 pt-2 border-t border-white/10">
            {/* Temperature */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Température</span>
                <span className="font-mono text-amber-400 font-bold">{params.temperature.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.0}
                max={2.0}
                step={0.05}
                value={params.temperature}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, temperature: parseFloat(e.target.value) }))
                }
                className="w-full accent-amber-500 h-1.5 rounded-lg cursor-pointer bg-slate-700"
              />
              <div className="flex justify-between text-[10px] text-slate-500">
                <span>Précis / Déterministe (0.0)</span>
                <span>Créatif / Libre (2.0)</span>
              </div>
            </div>

            {/* Top P */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Top P (Nucleus Sampling)</span>
                <span className="font-mono text-amber-400 font-bold">{params.topP.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.0}
                max={1.0}
                step={0.01}
                value={params.topP}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, topP: parseFloat(e.target.value) }))
                }
                className="w-full accent-amber-500 h-1.5 rounded-lg cursor-pointer bg-slate-700"
              />
            </div>

            {/* Top K */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Top K</span>
                <span className="font-mono text-amber-400 font-bold">{params.topK}</span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                step={1}
                value={params.topK}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, topK: parseInt(e.target.value, 10) }))
                }
                className="w-full accent-amber-500 h-1.5 rounded-lg cursor-pointer bg-slate-700"
              />
            </div>

            {/* Max Output Tokens */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Tokens de Sortie Max</span>
                <span className="font-mono text-amber-400 font-bold">{params.maxOutputTokens}</span>
              </div>
              <input
                type="range"
                min={512}
                max={32768}
                step={512}
                value={params.maxOutputTokens}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, maxOutputTokens: parseInt(e.target.value, 10) }))
                }
                className="w-full accent-amber-500 h-1.5 rounded-lg cursor-pointer bg-slate-700"
              />
            </div>

            {/* Thinking Budget for Reasoning Models */}
            {(params.modelId.includes('thinking') || params.modelId.includes('r1') || params.modelId.includes('o3')) && (
              <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <Brain className="h-3.5 w-3.5" /> Budget de Réflexion (CoT)
                  </span>
                  <span className="font-mono text-amber-400 font-bold">{params.thinkingBudget} tk</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24576}
                  step={512}
                  value={params.thinkingBudget}
                  onChange={(e) =>
                    onChangeParams((p) => ({ ...p, thinkingBudget: parseInt(e.target.value, 10) }))
                  }
                  className="w-full accent-amber-400 h-1.5 rounded-lg cursor-pointer bg-slate-700"
                />
                <p className="text-[10px] text-amber-300/80">
                  Définit la profondeur d'exploration logique interne avant la réponse finale.
                </p>
              </div>
            )}
          </div>

          {/* Section 4: Advanced Tools & Grounding */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Outils Studio & Capacités
            </label>

            {/* Code Execution */}
            <label
              className={`flex items-center justify-between rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                params.enableCodeExecution
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : isDark
                  ? 'border-white/10 bg-white/[0.02]'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-cyan-400" />
                <div>
                  <span className="font-semibold">Exécution de Code Live</span>
                  <p className="text-[10px] text-slate-400">Interprète Python/JS sécurisé en bac à sable</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={params.enableCodeExecution}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, enableCodeExecution: e.target.checked }))
                }
                className="rounded accent-amber-500 h-4 w-4"
              />
            </label>

            {/* Search Grounding */}
            <label
              className={`flex items-center justify-between rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                params.enableSearchGrounding
                  ? 'border-teal-500/40 bg-teal-500/10'
                  : isDark
                  ? 'border-white/10 bg-white/[0.02]'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-teal-400" />
                <div>
                  <span className="font-semibold">Google Search Grounding</span>
                  <p className="text-[10px] text-slate-400">Recherche web vérifiée en temps réel</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={params.enableSearchGrounding}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, enableSearchGrounding: e.target.checked }))
                }
                className="rounded accent-teal-500 h-4 w-4"
              />
            </label>

            {/* Structured JSON Schema Mode */}
            <label
              className={`flex items-center justify-between rounded-xl border p-2.5 text-xs cursor-pointer transition-colors ${
                params.enableJsonMode
                  ? 'border-indigo-500/40 bg-indigo-500/10'
                  : isDark
                  ? 'border-white/10 bg-white/[0.02]'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-indigo-400" />
                <div>
                  <span className="font-semibold">Sortie Structurée (JSON Schema)</span>
                  <p className="text-[10px] text-slate-400">Garantit une réponse au format JSON strict</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={params.enableJsonMode}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, enableJsonMode: e.target.checked }))
                }
                className="rounded accent-indigo-500 h-4 w-4"
              />
            </label>

            {params.enableJsonMode && (
              <textarea
                value={params.jsonSchemaText}
                onChange={(e) =>
                  onChangeParams((p) => ({ ...p, jsonSchemaText: e.target.value }))
                }
                rows={4}
                className={`w-full font-mono text-[11px] rounded-xl border p-2 focus:outline-none ${
                  isDark ? 'border-white/10 bg-[#0d1017] text-indigo-300' : 'border-slate-300 bg-white text-indigo-800'
                }`}
              />
            )}
          </div>

          {/* Section 5: Safety Settings */}
          <div className="space-y-2 pt-2 border-t border-white/10">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-emerald-400" /> Filtres de Sécurité
            </label>
            <select
              value={params.safetyLevel}
              onChange={(e) =>
                onChangeParams((p) => ({
                  ...p,
                  safetyLevel: e.target.value as StudioParametersState['safetyLevel'],
                }))
              }
              className={`w-full rounded-xl border p-2 text-xs font-semibold focus:outline-none ${
                isDark ? 'border-white/10 bg-[#0d1017] text-white' : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <option value="BLOCK_NONE">Aucun blocage (Mode Développeur Libre)</option>
              <option value="BLOCK_ONLY_HIGH">Bloquer uniquement contenu à haut risque</option>
              <option value="BLOCK_MEDIUM_AND_ABOVE">Protection stricte standard</option>
            </select>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`border-t p-3 flex items-center justify-between text-xs ${
            isDark ? 'border-white/10 bg-[#161b27]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            onClick={() => onChangeParams(() => DEFAULT_STUDIO_PARAMETERS)}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Valeurs par défaut
          </button>
          <button
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-1.5 font-bold text-slate-950 hover:bg-amber-400 transition-all shadow-md cursor-pointer"
          >
            Appliquer
          </button>
        </div>
      </div>
      </div>
    </>
  );
};
