import React, { useState, useEffect } from 'react';
import {
  Coins,
  Zap,
  TrendingDown,
  Sparkles,
  Layers,
  Database,
  ShieldCheck,
  CheckCircle2,
  Trash2,
  Cpu,
  ArrowRight,
  RefreshCw,
  PieChart,
  BrainCircuit,
  Award,
} from 'lucide-react';
import { getCacheStats, clearCache } from '../lib/semanticCache';
import { ExpenseRecord, Conversation } from '../types';
import { ByokCreditsCard } from './ByokCreditsCard';
import { SavingsCard } from './SavingsCard';
import { MASTER_MODELS_CATALOG } from '../lib/pricing';
import { usePricingCatalog } from '../lib/usePricingCatalog';
import { SubscriptionArbitrageCard } from './SubscriptionArbitrageCard';

export interface TokenEconomyViewProps {
  expenses: ExpenseRecord[];
  onNavigateTab: (tab: string) => void;
  onOpenVault: () => void;
  /** Compte connecté : les choix d'abonnements sont propres à chaque compte. */
  uid?: string | null;
  /** Historique de conversation : source des appels (y compris gratuits) pour le calcul des économies. */
  conversations?: Conversation[];
}

export const TokenEconomyView: React.FC<TokenEconomyViewProps> = ({
  expenses,
  onNavigateTab,
  onOpenVault,
  uid,
  conversations = [],
}) => {
  // Charge le catalogue dynamique (tarifs des modèles + taux) et rafraîchit le tableau ci-dessous.
  usePricingCatalog(Boolean(uid));
  const [cacheStats, setCacheStats] = useState(getCacheStats());
  const [clearedToast, setClearedToast] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => {
      setCacheStats(getCacheStats());
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const handleClearCache = () => {
    clearCache();
    setCacheStats(getCacheStats());
    setClearedToast(true);
    setTimeout(() => setClearedToast(false), 2500);
  };

  const totalSpentEur = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalTokensTracked = expenses.reduce((sum, e) => sum + (e.tokens || (e.tokensIn || 0) + (e.tokensOut || 0)), 0);

  // Estimation des économies globales
  // 1. Cache sémantique : requêtes servies à 0 token / 0 ms
  const cacheHitRate = cacheStats.totalQueries > 0
    ? Math.round((cacheStats.cacheHits / cacheStats.totalQueries) * 100)
    : 0;

  // 2. Dépense réellement suivie (aucune comparaison chiffrée inventée).

  return (
    <div className="min-h-[calc(100dvh-var(--app-header-h))] p-4 sm:p-6 lg:p-8 bg-[#07090e] text-zinc-100 max-w-6xl mx-auto space-y-6 overflow-x-hidden">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <Coins className="h-5 w-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-white">
              Économie de Tokens & Optimisation des Coûts
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-zinc-400">
            Nexus AI applique 4 technologies d'économie active : Cache Sémantique, Compression de Contexte, Délégation Lead/Worker et Routage Intelligent.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigateTab('orchestrator')}
            className="min-h-11 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs active:scale-95 transition-all cursor-pointer flex items-center gap-1.5"
          >
            <span>Tester dans le Chat</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* CRÉDIT RESTANT (clés BYOK) + ÉCONOMIES */}
      <ByokCreditsCard uid={uid} />
      <SavingsCard conversations={conversations} />

      {/* ARBITRAGE ABONNEMENTS (tarifs dynamiques) */}
      <SubscriptionArbitrageCard uid={uid} expenses={expenses} />

      {/* 4 KEY METRICS CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Cache Sémantique */}
        <div className="p-4 rounded-2xl border border-emerald-500/20 bg-emerald-950/20 backdrop-blur-md relative overflow-hidden">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-300 mb-2">
            <span className="flex items-center gap-1.5 font-mono">
              <Zap className="h-4 w-4 text-emerald-400" />
              Cache Sémantique
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
              {cacheHitRate}% Hits
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
            {cacheStats.totalTokensSaved.toLocaleString('fr-FR')}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            tokens sauvés à 100% ({cacheStats.totalSavingsEur.toFixed(3)} € économisés)
          </p>
        </div>

        {/* Metric 2: Dépense Réelle */}
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-md">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-300 mb-2">
            <span className="flex items-center gap-1.5 font-mono">
              <PieChart className="h-4 w-4 text-cyan-400" />
              Coût Réel Consommé
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-zinc-300">
              Pay-per-Token
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
            {totalSpentEur.toFixed(3)} €
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            facturés sur vos clés réelles ({totalTokensTracked.toLocaleString('fr-FR')} tokens)
          </p>
        </div>

        {/* Metric 3: Économie vs Abonnements fixes */}
        <div className="p-4 rounded-2xl border border-violet-500/20 bg-violet-950/20 backdrop-blur-md">
          <div className="flex items-center justify-between text-xs font-semibold text-violet-300 mb-2">
            <span className="flex items-center gap-1.5 font-mono">
              <Award className="h-4 w-4 text-violet-400" />
              Dépense suivie
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/20 text-violet-300">
              Réel
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
            {totalSpentEur.toFixed(2)} €
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            total des dépenses IA suivies sur ce navigateur
          </p>
        </div>

        {/* Metric 4: Entrées en Mémoire Cache */}
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-md">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-300 mb-2">
            <span className="flex items-center gap-1.5 font-mono">
              <Database className="h-4 w-4 text-blue-400" />
              Entrées en Mémoire
            </span>
            <button
              onClick={handleClearCache}
              className="text-[10px] text-zinc-400 hover:text-red-300 font-bold transition-colors cursor-pointer"
              title="Vider le cache sémantique"
            >
              Vider
            </button>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-white font-mono">
            {cacheStats.totalEntries}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            réponses prêtes pour distribution instantanée (0 ms de latence)
          </p>
        </div>
      </div>

      {clearedToast && (
        <div className="p-3 rounded-xl border border-red-500/30 bg-red-950/40 text-red-200 text-xs text-center font-medium animate-in fade-in">
          Cache sémantique réinitialisé avec succès.
        </div>
      )}

      {/* EXPLANATORY PILLARS OF TOKEN SAVINGS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pillar 1: Semantic Caching */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">1. Cache Sémantique Intelligent</h3>
              <p className="text-xs text-zinc-400">0 token consommé sur les questions récurrentes</p>
            </div>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Lorsque vous ou vos collaborateurs posez une question déjà traitée ou sémantiquement équivalente, Nexus AI sert la réponse instantanément depuis le cache local sécurisé. L'appel API vers le fournisseur (Gemini, Agnes, Claude) est court-circuité : <strong>coût 0€, latence 0ms, 100% de tokens économisés</strong>.
          </p>
        </div>

        {/* Pillar 2: Prompt & History Compression */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-violet-500/10 text-violet-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">2. Compression de Prompt & Historique</h3>
              <p className="text-xs text-zinc-400">Jusqu'à 70% de tokens en moins par requête</p>
            </div>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            En un clic sur le bouton <em>« Optimiser »</em> ou <em>« Compresser »</em> dans le Chat, Nexus analyse le texte, élimine le verbiage superflu et élague l'historique de conversation tout en conservant le contexte critique. Vous évitez ainsi de renvoyer inutilement des dizaines de milliers de tokens d'historique.
          </p>
        </div>

        {/* Pillar 3: Chef Lead Delegation */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">3. Mode Chef d'Orchestre & Délégation</h3>
              <p className="text-xs text-zinc-400">Répartition intelligente vers des modèles légers</p>
            </div>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Le modèle de tête (Chef Lead) confie les tâches simples (formatage JSON, résumé rapide, classification) à des modèles ultrarapides et gratuits ou très économiques (comme <strong>Agnes 3.0 Flash</strong> ou <strong>OpenRouter Free</strong>), réservant les modèles coûteux uniquement pour les raisonnements complexes.
          </p>
        </div>

        {/* Pillar 4: Smart Router Multi-Provider */}
        <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">4. Routage Intelligent & Chaîne de Repli</h3>
              <p className="text-xs text-zinc-400">Agnes ➔ OpenRouter ➔ Gemini ➔ Mistral</p>
            </div>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Le Smart Router choisit automatiquement le modèle optimal selon la tâche (code, vision, texte, agent), le tarif réel, la latence mesurée et la disponibilité. En cas de panne ou de rate limit, la chaîne de repli bascule immédiatement sur le modèle suivant sans perte de contexte.
          </p>
        </div>
      </div>

      {/* CATALOG PRICING SOURCE TRANSPARENCY */}
      <div className="p-5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between min-w-0">
          <h3 className="font-bold text-sm text-white font-mono min-w-0 break-words">
            Catalogue Unifié des Tarifs Réels (Par Million de Tokens)
          </h3>
          <span className="text-[11px] text-zinc-400 font-mono shrink-0">
            Tarifs en USD · actualisés automatiquement chaque mois
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-white/10 text-zinc-400">
                <th className="py-2 px-3">Modèle</th>
                <th className="py-2 px-3">Fournisseur</th>
                <th className="py-2 px-3">Entrée / 1M</th>
                <th className="py-2 px-3">Sortie / 1M</th>
                <th className="py-2 px-3">Contexte</th>
                <th className="py-2 px-3">Statut Tarif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-zinc-300">
              {MASTER_MODELS_CATALOG.slice(0, 10).map((m) => (
                <tr key={m.id} className="hover:bg-white/[0.02]">
                  <td className="py-2.5 px-3 font-semibold text-white">{m.label}</td>
                  <td className="py-2.5 px-3 uppercase text-zinc-400">{m.provider}</td>
                  <td className="py-2.5 px-3 text-emerald-400">
                    {m.pricing?.promptPerM ? `${m.pricing.promptPerM.toFixed(3)} $` : '0.00 $ (Gratuit)'}
                  </td>
                  <td className="py-2.5 px-3 text-cyan-400">
                    {m.pricing?.completionPerM ? `${m.pricing.completionPerM.toFixed(3)} $` : '0.00 $ (Gratuit)'}
                  </td>
                  <td className="py-2.5 px-3 text-zinc-400">{m.contextWindow || 'N/A'}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-zinc-300">
                      {m.costStatus || 'Tarif Validé'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
