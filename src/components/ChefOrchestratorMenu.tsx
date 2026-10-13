import React, { useState, useEffect } from 'react';
import {
  Crown,
  Zap,
  Shield,
  Check,
  ChevronDown,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  Layers,
  ArrowRightLeft,
  X,
} from 'lucide-react';
import {
  CHEF_ORCHESTRATEUR_PRESETS,
  getOrchestratorLeadModel,
  setOrchestratorLeadModel,
  isChefDelegationModeEnabled,
  setChefDelegationMode,
  getChefFallbackModel,
  setChefFallbackModel,
  ChefPreset,
  MASTER_MODELS_CATALOG,
} from '../lib/pricing';

interface ChefOrchestratorMenuProps {
  isOpen: boolean;
  onClose: () => void;
  currentLead?: string;
  onSelectLead?: (modelId: string) => void;
  onOpenSettings?: () => void;
}

export const ChefOrchestratorMenu: React.FC<ChefOrchestratorMenuProps> = ({
  isOpen,
  onClose,
  currentLead,
  onSelectLead,
  onOpenSettings,
}) => {
  const [activeLead, setActiveLead] = useState<string>(() => currentLead || getOrchestratorLeadModel());
  const [isDelegationActive, setIsDelegationActive] = useState<boolean>(() =>
    isChefDelegationModeEnabled()
  );
  const [fallbackModel, setFallbackModelState] = useState<string>(() =>
    getChefFallbackModel()
  );
  const [customModelInput, setCustomModelInput] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    const handleLeadChange = (e: any) => {
      if (e.detail?.leadModel) {
        setActiveLead(e.detail.leadModel);
      }
    };
    const handleDelegationChange = (e: any) => {
      if (typeof e.detail?.enabled === 'boolean') {
        setIsDelegationActive(e.detail.enabled);
      }
    };

    window.addEventListener('cockpit_orchestrator_lead_changed', handleLeadChange);
    window.addEventListener('cockpit_chef_delegation_changed', handleDelegationChange);

    return () => {
      window.removeEventListener('cockpit_orchestrator_lead_changed', handleLeadChange);
      window.removeEventListener('cockpit_chef_delegation_changed', handleDelegationChange);
    };
  }, []);

  if (!isOpen) return null;

  const currentPreset =
    CHEF_ORCHESTRATEUR_PRESETS.find((p) => p.id === activeLead) || {
      id: activeLead,
      name: activeLead,
      provider: 'Personnalisé',
      badge: 'Sur-mesure',
      desc: 'Modèle configuré manuellement par l’utilisateur.',
      freeOrPaid: 'byok',
      avatar: '👑',
      recommendedRole: 'Chef d’orchestre sur-mesure',
    };

  const handleSelectLead = (modelId: string) => {
    setOrchestratorLeadModel(modelId);
    setActiveLead(modelId);
    onSelectLead?.(modelId);
    setNotification(`Chef d'Orchestre mis à jour : ${modelId}`);
    setTimeout(() => setNotification(null), 3000);
  };

  const handleToggleDelegation = () => {
    const nextVal = !isDelegationActive;
    setChefDelegationMode(nextVal);
    setIsDelegationActive(nextVal);
    setNotification(
      nextVal
        ? 'Délégation ouvrière activée : vos tokens Chef sont préservés !'
        : 'Mode direct activé : le Chef répondra directement.'
    );
    setTimeout(() => setNotification(null), 3500);
  };

  const handleSelectFallback = (modelId: string) => {
    setChefFallbackModel(modelId);
    setFallbackModelState(modelId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl border border-amber-500/30 bg-[#0d0f1a] p-5 sm:p-6 shadow-2xl shadow-amber-950/40 text-white space-y-5"
        onClick={(e) => e.stopPropagation()}
        id="chefOrchestratorModal"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/30 to-amber-700/20 text-amber-300 border border-amber-500/40 shadow-md">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black tracking-tight text-white">
                  Chef d'Orchestre & Dispatch Intelligent
                </h3>
                <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  {currentPreset.avatar} {currentPreset.name}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Le Chef commande les autres API individuellement. Il délègue l'exécution lourde pour préserver vos crédits.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Notification pill */}
        {notification && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-200 animate-slide-down">
            <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{notification}</span>
          </div>
        )}

        {/* Toggle Mode Délégation Ouvrière (The core feature requested by user) */}
        <div
          className={`rounded-2xl border p-4 transition-all ${
            isDelegationActive
              ? 'border-emerald-500/50 bg-gradient-to-br from-emerald-950/30 via-[#101924] to-[#0d0f1a] shadow-md shadow-emerald-950/20'
              : 'border-zinc-700/40 bg-white/[0.02]'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-white">
                  🛡️ Délégation Ouvrière & Économie de Tokens
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    isDelegationActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-zinc-700/40 text-zinc-400'
                  }`}
                >
                  {isDelegationActive ? 'FORFAIT CHEF PROTÉGÉ' : 'MODE DIRECT'}
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Le Chef analyse le prompt et ordonne à l'API ouvrière adaptée (Groq, OpenRouter Free, Qwen Coder, Mistral) de rédiger la réponse lourde.
                <strong className="text-emerald-300 ml-1">
                  Vous consommez plein de tokens sans toucher au quota du Chef d'Orchestre !
                </strong>
              </p>
            </div>

            <button
              onClick={handleToggleDelegation}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                isDelegationActive ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
              id="toggleChefDelegationBtn"
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  isDelegationActive ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Preset Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Choisir votre Chef d'Orchestre
            </label>
            <span className="text-[11px] text-zinc-400">
              Bascule instantanée en 1 clic
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
            {CHEF_ORCHESTRATEUR_PRESETS.map((preset) => {
              const isSelected = activeLead === preset.id;
              return (
                <button
                  key={preset.id}
                  onClick={() => handleSelectLead(preset.id)}
                  className={`flex flex-col items-start text-left p-3 rounded-2xl border transition-all ${
                    isSelected
                      ? 'border-amber-500/70 bg-gradient-to-br from-amber-500/20 to-amber-950/30 text-white shadow-md shadow-amber-950/30'
                      : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/20 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base shrink-0">{preset.avatar}</span>
                      <span className="text-xs font-bold truncate text-white">
                        {preset.name}
                      </span>
                    </div>
                    {isSelected ? (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-black font-bold">
                        <Check className="h-3 w-3" />
                      </span>
                    ) : (
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          preset.freeOrPaid === 'free'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                        }`}
                      >
                        {preset.freeOrPaid === 'free' ? '0€ Token' : preset.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-snug">
                    {preset.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Info Solde OpenRouter vs Groq / Gemini */}
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200/90 leading-relaxed space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-amber-300">
            <span>💡 Vigilance Crédit OpenRouter :</span>
          </div>
          <p>
            OpenRouter exige un solde de compte créditeur (&gt; 0,00$) même pour interroger ses modèles étiquetés <code>:free</code>.
            Si votre compte OpenRouter est à 0$, le Chef basculera automatiquement vers <strong>Groq Llama 3.3 70B</strong> ou <strong>Gemini Flash</strong>, qui fonctionnent à 100% gratuitement sans aucun dépôt ni carte bancaire.
          </p>
        </div>

        {/* Fallback Chef in case of 429 Quota exhaustion */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-cyan-400" />
              <span className="text-xs font-bold text-white">
                Chef de Secours (Bascule si plus de crédits)
              </span>
            </div>
            <span className="text-[10px] text-cyan-300 font-mono">
              Auto-Failover
            </span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Si votre Chef d'Orchestre principal épuise son forfait (erreur 429 ou quota), l'application bascule automatiquement sur ce modèle gratuit ou rapide.
          </p>
          <select
            value={fallbackModel}
            onChange={(e) => handleSelectFallback(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-[#121422] px-3 py-2 text-xs font-semibold text-zinc-200 focus:border-cyan-400 focus:outline-none"
            id="chefFallbackSelect"
          >
            <option value="groq/llama-3.3-70b-versatile">
              ⚡ Groq Llama 3.3 70B (Ultra-Rapide & Quota généreux gratuit)
            </option>
            <option value="openrouter/free">
              🆓 OpenRouter Free Cascade (100% Zéro token payant)
            </option>
            <option value="openrouter/qwen/qwen3.8-27b:free">
              💻 Qwen 3.8 27B Free (Spécialiste Code Gratuit)
            </option>
            <option value="gemini-3.8-flash">
              🌐 Gemini 3.8 Flash (Vision & 1M Contexte Gratuit)
            </option>
            <option value="mistral/codestral-2501">
              🌪️ Mistral Codestral
            </option>
          </select>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
          {onOpenSettings && (
            <button
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="text-violet-400 hover:text-violet-300 font-semibold underline underline-offset-4"
            >
              ⚙️ Paramètres avancés du Routeur IA
            </button>
          )}
          <button
            onClick={onClose}
            className="ml-auto rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 px-4 py-2 font-bold text-white shadow-md hover:from-amber-500 hover:to-amber-600 transition-all"
          >
            Terminé
          </button>
        </div>
      </div>
    </div>
  );
};
