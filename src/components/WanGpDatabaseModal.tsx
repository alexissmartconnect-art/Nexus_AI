import React, { useState, useMemo } from 'react';
import {
  Film,
  Sparkles,
  Sliders,
  Cpu,
  BookOpen,
  Copy,
  Check,
  Send,
  X,
  Search,
  CheckCircle2,
  ExternalLink,
  Code,
  Layers,
  ArrowRight,
  Monitor,
  Zap,
  ShieldCheck,
  Wand2,
} from 'lucide-react';
import {
  WANGP_MODELS_DATABASE,
  WANGP_HARDWARE_PROFILES,
  WanGpModelConfig,
  WanGpHardwareProfile,
} from '../data/wanGpDatabase';

interface WanGpDatabaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInjectPrompt?: (promptText: string, modelId?: string) => void;
}

export const WanGpDatabaseModal: React.FC<WanGpDatabaseModalProps> = ({
  isOpen,
  onClose,
  onInjectPrompt,
}) => {
  const [activeTab, setActiveTab] = useState<'models' | 'hardware' | 'rules'>('models');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string>(WANGP_MODELS_DATABASE[0].id);
  const [selectedVramCategory, setSelectedVramCategory] = useState<WanGpHardwareProfile['vramCategory']>('12-16gb');

  // Interactive variable inputs for prompt templates
  const [templateInputs, setTemplateInputs] = useState<Record<string, string>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedModel = useMemo(() => {
    return WANGP_MODELS_DATABASE.find((m) => m.id === selectedModelId) || WANGP_MODELS_DATABASE[0];
  }, [selectedModelId]);

  const selectedHardware = useMemo(() => {
    return (
      WANGP_HARDWARE_PROFILES.find((p) => p.vramCategory === selectedVramCategory) ||
      WANGP_HARDWARE_PROFILES[2]
    );
  }, [selectedVramCategory]);

  // Extract variables from the current model's template
  const templateVariables = useMemo(() => {
    const matches = selectedModel.templatePrompt.match(/\[([A-ZÀÉÈÊÎÏÔÙÛÇ0-9_][^\]]{2,80})\]/g);
    if (!matches) return [];
    return Array.from(new Set(matches.map((m) => m.slice(1, -1))));
  }, [selectedModel]);

  // Computed personalized prompt
  const generatedPrompt = useMemo(() => {
    let text = selectedModel.templatePrompt;
    templateVariables.forEach((variable) => {
      const userVal = templateInputs[variable];
      if (userVal && userVal.trim().length > 0) {
        text = text.replace(new RegExp(`\\[${escapeRegExp(variable)}\\]`, 'g'), userVal.trim());
      }
    });
    return text;
  }, [selectedModel, templateVariables, templateInputs]);

  // Filtered models
  const filteredModels = useMemo(() => {
    return WANGP_MODELS_DATABASE.filter((m) => {
      const matchCat = selectedCategory === 'all' || m.category === selectedCategory;
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.baseModelType.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.badge.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [selectedCategory, searchQuery]);

  if (!isOpen) return null;

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleFillVariable = (varName: string, val: string) => {
    setTemplateInputs((prev) => ({ ...prev, [varName]: val }));
  };

  const handleResetVariables = () => {
    setTemplateInputs({});
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-6xl rounded-2xl border border-purple-500/30 bg-zinc-950 text-zinc-100 shadow-2xl shadow-purple-950/50 flex flex-col max-h-[92vh] overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/60 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-rose-600 text-white shadow-md shadow-purple-600/30">
              <Film className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  Base de Données &amp; Optimiseur Wan2GP
                </h2>
                <span className="rounded-md border border-purple-500/40 bg-purple-500/20 px-2 py-0.5 text-[11px] font-bold text-purple-300">
                  WanGP v12.72
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Référence officielle des outils Wan 2.1, Wan 2.2, VACE, Bernini, ShotPlan, LTX-2 &amp; Profils VRAM
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700/60 bg-zinc-800/60 text-zinc-400 hover:bg-zinc-700 hover:text-white transition-all"
            title="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center border-b border-zinc-800 bg-zinc-900/40 px-5 gap-2 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('models')}
            className={`flex items-center gap-2 py-3 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'models'
                ? 'border-purple-500 text-purple-300 bg-purple-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sliders className="h-4 w-4" />
            <span>Catalogue des Outils &amp; Modèles</span>
            <span className="rounded-full bg-zinc-800 px-2 py-0.2 text-[10px] text-zinc-300">
              {WANGP_MODELS_DATABASE.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('hardware')}
            className={`flex items-center gap-2 py-3 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'hardware'
                ? 'border-purple-500 text-purple-300 bg-purple-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Cpu className="h-4 w-4" />
            <span>Calculateur VRAM &amp; Profils MMGP</span>
          </button>

          <button
            onClick={() => setActiveTab('rules')}
            className={`flex items-center gap-2 py-3 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'rules'
                ? 'border-purple-500 text-purple-300 bg-purple-500/10'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            <span>Règles d'Or &amp; Formules Mathématiques</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-zinc-950/80">
          {/* TAB 1: CATALOGUE DES MODÈLES & OUTILS */}
          {activeTab === 'models' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Model Selector & Search */}
              <div className="lg:col-span-4 flex flex-col gap-3">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filtrer (ex: T2V, ShotPlan, Bernini, VACE)..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Categories */}
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {[
                    { id: 'all', label: 'Tous' },
                    { id: 't2v', label: 'Text-to-Video' },
                    { id: 'i2v', label: 'Image-to-Video' },
                    { id: 'multi_shot', label: 'Multi-Plans' },
                    { id: 'v2v_edit', label: 'Édition V2V' },
                    { id: 'controlnet', label: 'ControlNet/Inpaint' },
                    { id: 'audio_avatar', label: 'Avatar Audio' },
                    { id: 'motion', label: 'Animation' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                        selectedCategory === cat.id
                          ? 'bg-purple-600 text-white shadow-sm'
                          : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {/* List of Models */}
                <div className="flex flex-col gap-2 max-h-[58vh] overflow-y-auto pr-1">
                  {filteredModels.map((m) => {
                    const isSelected = m.id === selectedModelId;
                    return (
                      <button
                        key={m.id}
                        onClick={() => {
                          setSelectedModelId(m.id);
                          setTemplateInputs({});
                        }}
                        className={`text-left p-3 rounded-xl border transition-all ${
                          isSelected
                            ? 'border-purple-500/80 bg-purple-950/30 shadow-md shadow-purple-950/40'
                            : 'border-zinc-800/80 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${m.badgeColor}`}
                          >
                            {m.badge}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {m.baseModelType}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-white line-clamp-1">{m.name}</h4>
                        <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">
                          {m.description}
                        </p>
                      </button>
                    );
                  })}
                  {filteredModels.length === 0 && (
                    <div className="text-center py-8 text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl">
                      Aucun outil ne correspond à cette recherche.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Model Details, Preset Params & Prompt Generator */}
              <div className="lg:col-span-8 flex flex-col gap-5">
                {/* Title & Badge */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md border px-2.5 py-0.5 text-xs font-bold ${selectedModel.badgeColor}`}
                      >
                        {selectedModel.badge}
                      </span>
                      <span className="text-xs font-mono text-zinc-400 bg-zinc-800/60 px-2 py-0.5 rounded-md">
                        base_model_type: {selectedModel.baseModelType}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {onInjectPrompt && (
                        <button
                          onClick={() => {
                            onInjectPrompt(generatedPrompt);
                            onClose();
                          }}
                          className="flex items-center gap-1.5 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-500 shadow-md shadow-purple-600/30 transition-all"
                          title="Injecter ce prompt prêt à l'emploi dans la boîte de discussion"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Envoyer à l'Orchestrateur</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <h3 className="text-lg font-bold text-white mb-1.5">{selectedModel.name}</h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {selectedModel.description}
                  </p>

                  {/* Ideal Use Cases */}
                  <div className="mt-3 pt-3 border-t border-zinc-800/80">
                    <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                      Cas d'Usage Recommandés :
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {selectedModel.idealUseCases.map((useCase, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-1.5 text-xs text-zinc-300"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          <span>{useCase}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Technical Parameters Matrix (WanGP Calibration) */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-purple-400" />
                      Paramétrage Numérique Recommandé (WanGP v12.72)
                    </span>
                    <button
                      onClick={() =>
                        handleCopy(
                          JSON.stringify(selectedModel.configJsonSnippet, null, 2),
                          'config_json'
                        )
                      }
                      className="flex items-center gap-1 text-[11px] font-semibold text-purple-400 hover:text-purple-300"
                    >
                      {copiedKey === 'config_json' ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          <span className="text-emerald-400">JSON Copié !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copier le JSON</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Résolution
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.resolution}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Frames / Durée
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.videoLength} frames (
                        {selectedModel.recommendedParams.forceFps} fps)
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Steps &amp; Solver
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.numInferenceSteps} pas /{' '}
                        {selectedModel.recommendedParams.sampleSolver}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Flow Shift
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.flowShift.toFixed(1)}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Phases &amp; Seuil
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.guidancePhases} phase(s){' '}
                        {selectedModel.recommendedParams.switchThreshold > 0 &&
                          `(${selectedModel.recommendedParams.switchThreshold})`}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Guidance (CFG)
                      </span>
                      <span className="text-xs font-bold text-white font-mono">
                        {selectedModel.recommendedParams.guidanceScale}
                        {selectedModel.recommendedParams.guidance2Scale !== undefined &&
                          ` ; ${selectedModel.recommendedParams.guidance2Scale}`}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        VRAM Requise
                      </span>
                      <span className="text-xs font-bold text-emerald-400 font-mono">
                        {selectedModel.vramGuidance.minVram}
                      </span>
                    </div>

                    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950 p-2.5">
                      <span className="text-[10px] text-zinc-500 uppercase block font-medium">
                        Profil MMGP
                      </span>
                      <span className="text-xs font-bold text-purple-400 font-mono">
                        {selectedModel.vramGuidance.profileMmgp}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Prompt Engineering Golden Rules */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
                  <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5 mb-2">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Règles d'Or Spécifiques pour ce Modèle
                  </span>
                  <ul className="space-y-1.5">
                    {selectedModel.promptEngineeringRules.map((rule, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-zinc-300 flex items-start gap-2 leading-relaxed"
                      >
                        <span className="text-purple-400 font-bold">•</span>
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive Prompt Builder / Customizer */}
                <div className="rounded-2xl border border-purple-500/30 bg-purple-950/15 p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Wand2 className="h-4 w-4 text-purple-400" />
                        Générateur de Prompt Ultra-Optimisé
                      </h4>
                      <p className="text-[11px] text-zinc-400">
                        Remplissez les champs ci-dessous pour assembler un prompt 100% calibré pour ce modèle
                      </p>
                    </div>

                    {Object.keys(templateInputs).length > 0 && (
                      <button
                        onClick={handleResetVariables}
                        className="text-[11px] text-zinc-400 hover:text-white underline"
                      >
                        Réinitialiser les variables
                      </button>
                    )}
                  </div>

                  {/* Variables Inputs */}
                  {templateVariables.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-zinc-900/80 p-3 rounded-xl border border-zinc-800">
                      {templateVariables.map((v) => (
                        <div key={v} className="flex flex-col gap-1">
                          <label className="text-[10px] font-bold text-purple-300 uppercase truncate">
                            {v.length > 40 ? v.slice(0, 40) + '...' : v}
                          </label>
                          <input
                            type="text"
                            value={templateInputs[v] || ''}
                            onChange={(e) => handleFillVariable(v, e.target.value)}
                            placeholder={`Entrez votre ${v.toLowerCase()}...`}
                            className="rounded-lg border border-zinc-700/80 bg-zinc-950 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-purple-500 focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Resulting Prompt Box */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-zinc-300">
                        Prompt Final Assemblé (Anglais Recommandé) :
                      </span>
                      <button
                        onClick={() => handleCopy(generatedPrompt, 'generated_prompt')}
                        className="flex items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-600/20 px-2.5 py-1 text-xs font-semibold text-purple-200 hover:bg-purple-600/40 transition-all"
                      >
                        {copiedKey === 'generated_prompt' ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-emerald-400">Copié !</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copier le Prompt</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs text-zinc-200 font-mono leading-relaxed whitespace-pre-wrap selection:bg-purple-500 selection:text-white">
                      {generatedPrompt}
                    </div>
                  </div>

                  {/* Calibrated Negative Prompt */}
                  {selectedModel.negativePrompt && (
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-zinc-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-rose-400">
                          Prompt Négatif Calibré (à copier dans WanGP) :
                        </span>
                        <button
                          onClick={() => handleCopy(selectedModel.negativePrompt, 'neg_prompt')}
                          className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1"
                        >
                          {copiedKey === 'neg_prompt' ? (
                            <span className="text-emerald-400">Copié !</span>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copier</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="rounded-lg border border-rose-900/30 bg-rose-950/20 p-2.5 text-xs text-rose-200 font-mono">
                        {selectedModel.negativePrompt}
                      </div>
                    </div>
                  )}
                </div>

                {/* Ready-to-use Production Example */}
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                      Exemple de Production Concret (100% Rempli)
                    </span>
                    <button
                      onClick={() => handleCopy(selectedModel.examplePrompt, 'example_prompt')}
                      className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white"
                    >
                      {copiedKey === 'example_prompt' ? (
                        <span className="text-emerald-400">Copié !</span>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copier l'Exemple</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300 font-mono leading-relaxed whitespace-pre-wrap">
                    {selectedModel.examplePrompt}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: HARDWARE & VRAM PROFILES */}
          {activeTab === 'hardware' && (
            <div className="flex flex-col gap-6 max-w-4xl mx-auto">
              <div className="text-center">
                <h3 className="text-lg font-bold text-white mb-1">
                  Gestionnaire Mémoire MMGP &amp; Recommandations Matérielles
                </h3>
                <p className="text-xs text-zinc-400">
                  Sélectionnez votre tranche de mémoire GPU pour adapter Wan2GP à votre carte graphique
                </p>
              </div>

              {/* Hardware Selector Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {WANGP_HARDWARE_PROFILES.map((prof) => {
                  const isSelected = prof.vramCategory === selectedVramCategory;
                  return (
                    <button
                      key={prof.vramCategory}
                      onClick={() => setSelectedVramCategory(prof.vramCategory)}
                      className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                        isSelected
                          ? 'border-purple-500 bg-purple-950/40 shadow-md shadow-purple-950/50'
                          : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                      }`}
                    >
                      <Cpu
                        className={`h-5 w-5 ${
                          isSelected ? 'text-purple-400' : 'text-zinc-500'
                        }`}
                      />
                      <span className="text-xs font-bold text-white">{prof.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Hardware Profile Specs */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-white">{selectedHardware.vramRange}</h4>
                    <span className="text-xs text-zinc-400">
                      Profil MMGP Optimisé :{' '}
                      <strong className="text-purple-300">
                        Profil {selectedHardware.mmgpProfile} ({selectedHardware.mmgpProfileName})
                      </strong>
                    </span>
                  </div>
                  <span className="rounded-lg border border-purple-500/40 bg-purple-500/20 px-3 py-1 text-xs font-mono font-bold text-purple-300">
                    override_profile = {selectedHardware.mmgpProfile}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">
                      Formats de Checkpoint Conseillés :
                    </span>
                    <span className="text-white font-medium">
                      {selectedHardware.recommendedCheckpoint}
                    </span>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">
                      Backend d'Attention Optimale :
                    </span>
                    <span className="text-white font-medium">
                      {selectedHardware.attentionBackend}
                    </span>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">
                      Stratégie de Résolution :
                    </span>
                    <span className="text-white font-medium">
                      {selectedHardware.resolutionAdvice}
                    </span>
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase block mb-1">
                      Accélérateurs &amp; Cache de Saut :
                    </span>
                    <span className="text-white font-medium">
                      {selectedHardware.cacheAdvice}
                    </span>
                  </div>
                </div>

                <div className="pt-2">
                  <span className="text-xs font-bold text-zinc-300 block mb-2">
                    Astuces d'Optimisation Clés :
                  </span>
                  <div className="space-y-2">
                    {selectedHardware.tips.map((tip, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-zinc-300 bg-zinc-950/60 p-2.5 rounded-xl border border-zinc-800/80"
                      >
                        <Zap className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: GOLDEN RULES & MATHEMATICAL FORMULAS */}
          {activeTab === 'rules' && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="text-center">
                <h3 className="text-lg font-bold text-white mb-1">
                  Principes Fondamentaux &amp; Formules WanGP
                </h3>
                <p className="text-xs text-zinc-400">
                  Règles strictes de temporalité, de syntaxe LoRA et d'ingénierie de prompt
                </p>
              </div>

              {/* Formula of Valid Frames */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-purple-500" />
                  <h4 className="text-sm font-bold text-white">
                    1. Formule Mathématique des Frames Valides (Alignement VAE 3D)
                  </h4>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Le VAE temporel de Wan comprime le temps par un facteur 4 avec un offset initial de 1.
                  Toute longueur de vidéo <code className="text-purple-300 font-mono">video_length</code> doit
                  impérativement respecter :
                </p>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-center text-purple-300">
                  N = 5 + (k × 4) &nbsp;&nbsp;|&nbsp;&nbsp; k ∈ ℕ
                </div>
                <div className="text-xs text-zinc-400 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="bg-zinc-950 p-2 rounded-lg border border-zinc-800/80">
                    <strong className="text-white block">k = 19 (Standard)</strong>
                    81 frames (5.06s @ 16 fps)
                  </div>
                  <div className="bg-zinc-950 p-2 rounded-lg border border-zinc-800/80">
                    <strong className="text-white block">k = 23</strong>
                    97 frames (6.06s @ 16 fps)
                  </div>
                  <div className="bg-zinc-950 p-2 rounded-lg border border-zinc-800/80">
                    <strong className="text-white block">k = 29</strong>
                    121 frames (7.56s @ 16 fps)
                  </div>
                  <div className="bg-zinc-950 p-2 rounded-lg border border-zinc-800/80">
                    <strong className="text-white block">Classe VACE</strong>
                    Minimum 17 frames (k = 3)
                  </div>
                </div>
              </div>

              {/* Dual Expert MoE Rules */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-rose-500" />
                  <h4 className="text-sm font-bold text-white">
                    2. L'Architecture Dual-Expert Temporelle de Wan 2.2
                  </h4>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Wan 2.2 n'utilise pas un seul modèle mais deux experts neuronaux consécutifs durant les étapes de diffusion :
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-purple-900/40 bg-purple-950/20 p-3">
                    <strong className="text-purple-300 block mb-1">
                      Expert High Noise (1000 à 875) :
                    </strong>
                    Règle la composition globale, les grands mouvements, la cinématique caméra et les silhouettes.
                  </div>
                  <div className="rounded-xl border border-rose-900/40 bg-rose-950/20 p-3">
                    <strong className="text-rose-300 block mb-1">
                      Expert Low Noise (875 à 0) :
                    </strong>
                    Raffine la peau, les yeux, les micro-textures, les plis de tissu et la cohérence fine.
                  </div>
                </div>
              </div>

              {/* LoRA Phase Syntax */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-cyan-500" />
                  <h4 className="text-sm font-bold text-white">
                    3. Syntaxe LoRA par Phase dans WanGP (`loras_multipliers`)
                  </h4>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Dans Wan 2.2, le point-virgule <code className="text-cyan-300 font-mono">;</code> sépare
                  l'influence du LoRA entre le modèle High Noise et le modèle Low Noise :
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <strong className="text-cyan-400 block font-bold mb-1">1;0</strong>
                    Actif UNIQUEMENT pendant la phase High Noise (mouvement/composition).
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <strong className="text-cyan-400 block font-bold mb-1">0;1</strong>
                    Actif UNIQUEMENT pendant la phase Low Noise (style de rendu/textures).
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <strong className="text-cyan-400 block font-bold mb-1">1;0 0;1</strong>
                    Deux LoRAs : le 1er pour le mouvement, le 2nd pour le rendu !
                  </div>
                </div>
              </div>

              {/* Bracket Inline Commands */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 rounded-full bg-amber-500" />
                  <h4 className="text-sm font-bold text-white">
                    4. Commandes Brackets `[/...]` pour Vidéos Longues (Sliding Windows)
                  </h4>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Dans le mode multi-prompts par fenêtre (`multi_prompts_gen_type = "W"`), vous pouvez insérer des commandes au début de chaque ligne :
                </p>
                <div className="space-y-1.5 text-xs text-zinc-300">
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <code className="text-amber-400 font-mono">[/duration=5s]</code>
                    <span className="text-zinc-400">Définit la durée de cette fenêtre</span>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <code className="text-amber-400 font-mono">[/overlap=9]</code>
                    <span className="text-zinc-400">Règle le chevauchement avec la fenêtre précédente</span>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <code className="text-amber-400 font-mono">[/new_shot]</code>
                    <span className="text-zinc-400">Provoque un cut franc immédiat sans transition floue</span>
                  </div>
                  <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <code className="text-amber-400 font-mono">[/store_mem] / [/load_mem=man]</code>
                    <span className="text-zinc-400">Mémorise l'identité faciale entre fenêtres</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-zinc-800/80 bg-zinc-900/60 px-5 py-3 flex items-center justify-between">
          <span className="text-xs text-zinc-400">
            Wan2GP Suite par DeepBeepMeep • Référence compilée pour optimisation d'inférence locale
          </span>
          <button
            onClick={onClose}
            className="rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-700 transition-all"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

// Helper regex escape
function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
