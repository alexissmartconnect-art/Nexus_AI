import React, { useState, useEffect } from 'react';
import {
  PieChart,
  Coins,
  TrendingDown,
  Sparkles,
  Plus,
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  ArrowUpRight,
  ShieldCheck,
  Calendar,
  Zap,
  Power,
  Lock,
  Receipt,
  FileText,
} from 'lucide-react';
import { ExpenseRecord } from '../types';
import { isPrivacyModeActive, maskCurrency } from '../lib/privacyMode';
import { QuoteInvoiceGenerator } from './QuoteInvoiceGenerator';

interface BudgetAnalyticsViewProps {
  expenses: ExpenseRecord[];
  monthlyBudgetTarget: number;
  onUpdateBudget: (newTarget: number) => void;
  onAddManualExpense: (amount: number, desc: string) => void;
}

export const BudgetAnalyticsView: React.FC<BudgetAnalyticsViewProps> = ({
  expenses,
  monthlyBudgetTarget,
  onUpdateBudget,
  onAddManualExpense,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'arbitrage' | 'cash_machine'>('arbitrage');
  const [newTargetInput, setNewTargetInput] = useState(
    monthlyBudgetTarget.toString()
  );
  const [manualAmount, setManualAmount] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [privacyActive, setPrivacyActive] = useState(isPrivacyModeActive());

  // Hard Kill-Switch Configuration
  const [killSwitchEnabled, setKillSwitchEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cockpit_budget_killswitch_active') === 'true';
    } catch {
      return false;
    }
  });

  const [hardLimit, setHardLimit] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('cockpit_budget_hard_limit');
      return saved ? parseFloat(saved) : monthlyBudgetTarget;
    } catch {
      return monthlyBudgetTarget;
    }
  });

  useEffect(() => {
    const handlePrivacyChange = () => setPrivacyActive(isPrivacyModeActive());
    window.addEventListener('cockpit_privacy_mode_changed', handlePrivacyChange);
    return () => window.removeEventListener('cockpit_privacy_mode_changed', handlePrivacyChange);
  }, []);

  const totalSpentThisMonth = expenses.reduce((sum, e) => sum + e.amount, 0);
  const isLimitExceeded = killSwitchEnabled && totalSpentThisMonth >= hardLimit;
  const budgetPercentage = Math.min(
    100,
    (totalSpentThisMonth / monthlyBudgetTarget) * 100
  );

  const emitAccountSettingsChanged = () => {
    try {
      window.dispatchEvent(new CustomEvent('cockpit_account_settings_changed'));
    } catch {}
  };

  const toggleKillSwitch = () => {
    const next = !killSwitchEnabled;
    setKillSwitchEnabled(next);
    try {
      localStorage.setItem('cockpit_budget_killswitch_active', next ? 'true' : 'false');
    } catch (e) {
      console.error(e);
    }
    emitAccountSettingsChanged();
  };

  const handleUpdateHardLimit = (val: number) => {
    setHardLimit(val);
    try {
      localStorage.setItem('cockpit_budget_hard_limit', val.toString());
    } catch (e) {
      console.error(e);
    }
    emitAccountSettingsChanged();
  };

  // Subscription Arbitrage:
  // If you paid individual subscriptions for ChatGPT ($20) + Claude Pro ($20) + Gemini ($20) = $60 (~55 €)
  const subscriptionsEquivalentEur = 55.0;
  const estimatedSavingsEur = Math.max(
    0,
    subscriptionsEquivalentEur - totalSpentThisMonth
  );

  const handleSaveTarget = () => {
    const val = parseFloat(newTargetInput);
    if (!isNaN(val) && val > 0) {
      onUpdateBudget(val);
      emitAccountSettingsChanged();
    }
  };

  const handleCreateManual = () => {
    const val = parseFloat(manualAmount);
    if (!isNaN(val) && val > 0) {
      onAddManualExpense(val, manualDesc || 'Recharge / Dépense API manuelle');
      setManualAmount('');
      setManualDesc('');
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="budgetContainer">
      {/* Header with Sub-Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5 text-xl font-bold text-white font-['Plus_Jakarta_Sans']">
            <PieChart className="h-6 w-6 text-amber-400" />
            <span>Monétisation, Facturation & Arbitrage API</span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Gérez votre rentabilité, générez des devis certifiés pour vos clients et suivez votre consommation de jetons au centime près.
          </p>
        </div>

        {/* SubTab Toggle: Arbitrage vs Facturation */}
        <div className="flex items-center gap-2 bg-black/50 p-1 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setActiveSubTab('arbitrage')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'arbitrage'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Arbitrage & Jetons</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('cash_machine')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeSubTab === 'cash_machine'
                ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-black font-bold shadow-md shadow-amber-500/20'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Factures & Devis Clients</span>
          </button>
        </div>
      </div>

      {activeSubTab === 'cash_machine' ? (
        <QuoteInvoiceGenerator />
      ) : (
        <>
          {/* Critical Kill-Switch Banner if triggered */}
      {isLimitExceeded && (
        <div className="flex items-center justify-between rounded-2xl border border-red-500/50 bg-red-950/40 p-4 sm:p-5 shadow-2xl backdrop-blur-xl animate-pulse">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/20 text-red-400 border border-red-500/40">
              <Power className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-red-200 font-['Plus_Jakarta_Sans']">
                Coupe-Circuit Budgétaire Actif — Dépassement Bloqué
              </h4>
              <p className="text-xs text-red-300/80">
                Plafond strict de {privacyActive ? maskCurrency(hardLimit) : `${hardLimit.toFixed(2)} €`} atteint. Les requêtes payantes sont verrouillées. Seuls les modèles gratuits (Gemini 2.5 Flash gratuit &amp; Ollama local) sont autorisés.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleUpdateHardLimit(hardLimit + 10)}
            className="rounded-xl border border-red-400/40 bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-100 hover:bg-red-500/30 transition-all whitespace-nowrap"
          >
            +10 € de marge
          </button>
        </div>
      )}

      {/* Hero Analytics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Consumed this month */}
        <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-5 shadow-xl">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-semibold uppercase">
            <span>Dépense Réelle (Mois)</span>
            <Coins className="h-4 w-4 text-violet-400" />
          </div>
          <div className="text-2xl font-bold text-white mt-2 font-mono">
            {privacyActive ? maskCurrency(totalSpentThisMonth) : `${totalSpentThisMonth.toFixed(3)} €`}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Sur un plafond de {privacyActive ? maskCurrency(monthlyBudgetTarget) : `${monthlyBudgetTarget.toFixed(2)} €`}
          </div>
        </div>

        {/* Estimated Savings vs 3 Subscriptions */}
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5 shadow-xl">
          <div className="flex items-center justify-between text-emerald-300 text-xs font-semibold uppercase">
            <span>Économies Générées</span>
            <TrendingDown className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-300 mt-2 font-mono">
            +{privacyActive ? maskCurrency(estimatedSavingsEur) : `${estimatedSavingsEur.toFixed(2)} €`}
          </div>
          <div className="text-[11px] text-emerald-400/80 mt-1">
            vs 3 abonnements fixes (55 €/mois)
          </div>
        </div>

        {/* Quota Health */}
        <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-5 shadow-xl">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-semibold uppercase">
            <span>Consommation du Seuil</span>
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-cyan-300 mt-2 font-mono">
            {budgetPercentage.toFixed(1)}%
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            {budgetPercentage > 80 ? '⚠️ Seuil critique proche' : '✓ Consommation nominale'}
          </div>
        </div>

        {/* Invocations count */}
        <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 p-5 shadow-xl">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-semibold uppercase">
            <span>Total Appels IA</span>
            <Sparkles className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-300 mt-2 font-mono">
            {expenses.length}
          </div>
          <div className="text-[11px] text-zinc-400 mt-1">
            Journalisés automatiquement
          </div>
        </div>
      </div>

      {/* Budget Gauge & Configuration & Kill-Switch Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0c0d14]/90 p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Jauge Budgétaire Mensuelle
            </h4>
            <span className="text-xs font-mono text-violet-300 font-bold">
              {privacyActive ? maskCurrency(totalSpentThisMonth) : `${totalSpentThisMonth.toFixed(2)} €`} / {privacyActive ? maskCurrency(monthlyBudgetTarget) : `${monthlyBudgetTarget.toFixed(2)} €`}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="h-3.5 w-full overflow-hidden rounded-full bg-white/10 p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                budgetPercentage > 85
                  ? 'bg-gradient-to-r from-amber-500 to-red-500'
                  : 'bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-400'
              }`}
              style={{ width: `${Math.max(3, budgetPercentage)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>0.00 €</span>
            <span>{privacyActive ? maskCurrency(monthlyBudgetTarget) : `${monthlyBudgetTarget.toFixed(2)} €`} max</span>
          </div>

          {/* Budget Setting Controls */}
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-400 font-medium">Modifier le plafond :</span>
              <input
                type="number"
                value={newTargetInput}
                onChange={(e) => setNewTargetInput(e.target.value)}
                className="w-24 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-white focus:outline-none"
              />
              <button
                onClick={handleSaveTarget}
                className="rounded-lg bg-violet-600 px-3 py-1 font-semibold text-white hover:bg-violet-500 transition-colors"
              >
                Mettre à jour
              </button>
            </div>

            {/* Hard Kill-Switch Safety Widget */}
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-2 px-3">
              <div className="flex items-center gap-2">
                <Power className={`h-4 w-4 ${killSwitchEnabled ? 'text-amber-400' : 'text-zinc-500'}`} />
                <span className="text-xs font-semibold text-white">Coupe-Circuit Hard</span>
              </div>
              <button
                onClick={toggleKillSwitch}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                  killSwitchEnabled ? 'bg-amber-500' : 'bg-zinc-700'
                }`}
                title="Active le blocage automatique anti-dépassement"
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    killSwitchEnabled ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </button>
              {killSwitchEnabled && (
                <span className="text-[10px] text-amber-300 font-bold bg-amber-500/20 px-1.5 py-0.5 rounded">
                  Max: {privacyActive ? maskCurrency(hardLimit) : `${hardLimit} €`}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Manual Top-up & Expense Entry */}
        <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0f111c]/90 p-5 shadow-xl space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Ajouter une dépense manuelle
          </h4>
          <input
            type="number"
            step="0.01"
            placeholder="Montant en € (ex: 5.00)"
            value={manualAmount}
            onChange={(e) => setManualAmount(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:outline-none"
          />
          <input
            type="text"
            placeholder="Description (ex: Recharge OpenRouter)"
            value={manualDesc}
            onChange={(e) => setManualDesc(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:outline-none"
          />
          <button
            onClick={handleCreateManual}
            disabled={!manualAmount.trim()}
            className="w-full rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40"
          >
            Enregistrer la dépense
          </button>
        </div>
      </div>

      {/* Expense History Table */}
      <div className="rounded-2xl border border-white/10 bg-[#0f111c]/90 overflow-hidden shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Journal Détaillé des Invocations & Dépenses ({expenses.length})
          </h3>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-white/5">
          {expenses.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Aucune dépense enregistrée. Les requêtes IA du cockpit seront automatiquement journalisées ici.
            </div>
          ) : (
            expenses.map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between p-3.5 text-xs text-zinc-300 hover:bg-white/[0.02]"
              >
                <div>
                  <div className="font-semibold text-white">{e.desc}</div>
                  <div className="text-[11px] text-zinc-500">
                    {e.date} {e.model ? `• ${e.model}` : ''}{' '}
                    {e.tokensIn ? `• ${e.tokensIn + (e.tokensOut || 0)} tokens` : ''}
                  </div>
                </div>
                <div className="font-mono font-bold text-violet-300">
                  {e.amount === 0 ? 'Gratuit' : `${e.amount.toFixed(4)} €`}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )}
</div>
);
};
