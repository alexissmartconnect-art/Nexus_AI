import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Clock,
  Phone,
  Mail,
  Coins,
  ShieldCheck,
  Sparkles,
  Plus,
  Trash2,
  Check,
  RotateCcw,
  BookOpen,
  Info,
  Sliders,
  Send,
} from 'lucide-react';
import {
  EnterpriseKnowledge,
  DEFAULT_ENTERPRISE_KNOWLEDGE,
  getEnterpriseKnowledge,
  saveEnterpriseKnowledge,
  generateEnterpriseSystemPrompt,
  ServiceTarifItem,
} from '../lib/enterpriseKnowledge';
import { isUserAdmin } from '../types/subscription';

interface EnterpriseKnowledgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyToAll?: () => void;
  currentUserEmail?: string | null;
}

export const EnterpriseKnowledgeModal: React.FC<EnterpriseKnowledgeModalProps> = ({
  isOpen,
  onClose,
  onApplyToAll,
  currentUserEmail,
}) => {
  const isAdmin = isUserAdmin(currentUserEmail);
  const [knowledge, setKnowledge] = useState<EnterpriseKnowledge>(getEnterpriseKnowledge());
  const [activeTab, setActiveTab] = useState<'profile' | 'hours' | 'services' | 'ai_rules' | 'preview'>('profile');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [newServiceName, setNewServiceName] = useState('');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [newServiceDelay, setNewServiceDelay] = useState('');
  const [newServiceCat, setNewServiceCat] = useState<ServiceTarifItem['category']>('depannage');

  useEffect(() => {
    if (isOpen && isAdmin) {
      setKnowledge(getEnterpriseKnowledge());
      setSavedSuccess(false);
    }
  }, [isOpen, isAdmin]);

  if (!isOpen) return null;

  if (!isAdmin) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <div className="relative w-full max-w-md rounded-3xl bg-[#0e101d] border border-amber-500/40 p-6 text-center shadow-2xl shadow-amber-950/50 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <Building2 className="h-7 w-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">Accès Restreint : Base LAPTEK</h3>
            <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
              La gestion des grilles tarifaires officielles, mentions légales, horaires et consignes d’intervention de l’entreprise <strong className="text-amber-300">LAPTEK</strong> est strictement réservée aux comptes administrateurs.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-amber-500/20 text-amber-300 font-semibold text-xs border border-amber-500/40 hover:bg-amber-500/30 transition-all"
          >
            Fermer
          </button>
        </div>
      </div>
    );
  }

  const handleSave = () => {
    if (!isAdmin) return;
    saveEnterpriseKnowledge(knowledge);
    setSavedSuccess(true);
    if (onApplyToAll) onApplyToAll();
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleResetDefaults = () => {
    if (!isAdmin) return;
    if (window.confirm('Voulez-vous restaurer les paramètres recommandés de l\'entreprise LAPTEK ?')) {
      setKnowledge(DEFAULT_ENTERPRISE_KNOWLEDGE);
      saveEnterpriseKnowledge(DEFAULT_ENTERPRISE_KNOWLEDGE);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    }
  };

  const handleAddService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServiceName.trim()) return;
    const item: ServiceTarifItem = {
      id: `srv_${Date.now()}`,
      name: newServiceName.trim(),
      priceEstimate: newServicePrice.trim() || 'Sur devis',
      turnaroundTime: newServiceDelay.trim() || '24h à 48h',
      category: newServiceCat,
      description: 'Prestation d\'expertise et dépannage LAPTEK.',
    };
    setKnowledge((prev) => ({
      ...prev,
      services: [...prev.services, item],
    }));
    setNewServiceName('');
    setNewServicePrice('');
    setNewServiceDelay('');
  };

  const handleRemoveService = (id: string) => {
    setKnowledge((prev) => ({
      ...prev,
      services: prev.services.filter((s) => s.id !== id),
    }));
  };

  const previewPrompt = generateEnterpriseSystemPrompt('chat');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md animate-fade-in">
      <div className="flex h-[90vh] w-full max-w-4xl flex-col rounded-2xl border border-amber-500/30 bg-[#0c0e17] shadow-2xl shadow-amber-950/40 overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-amber-500/10 via-[#121422] to-violet-500/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 p-0.5 shadow-lg shadow-amber-500/20">
              <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#090a0f]">
                <Building2 className="h-5 w-5 text-amber-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white font-['Plus_Jakarta_Sans']">
                  Mémoire d'Entreprise &amp; Profil LAPTEK
                </h2>
                <span className="rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                  Base de Connaissances Unique
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Source de vérité unique alimentant automatiquement le Cockpit IA, les emails et l'Orchestrateur
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Sub-Tabs */}
        <div className="flex border-b border-white/10 bg-[#090a0f] px-5 py-2 overflow-x-auto gap-2">
          <button
            onClick={() => setActiveTab('profile')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" /> Identité &amp; Contact
          </button>
          <button
            onClick={() => setActiveTab('hours')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'hours'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" /> Horaires &amp; Disponibilité
          </button>
          <button
            onClick={() => setActiveTab('services')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'services'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Coins className="h-3.5 w-3.5" /> Prestations &amp; Tarifs ({knowledge.services.length})
          </button>
          <button
            onClick={() => setActiveTab('ai_rules')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'ai_rules'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Consignes &amp; Ton IA
          </button>
          <button
            onClick={() => setActiveTab('preview')}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === 'preview'
                ? 'bg-violet-500/20 text-violet-300 border border-violet-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Prompt Système Généré
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {savedSuccess && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-300 animate-fade-in">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Base de connaissances enregistrée avec succès et synchronisée sur tous les canaux !</span>
            </div>
          )}

          {/* TAB 1: IDENTITÉ & CONTACT */}
          {activeTab === 'profile' && (
            <div className="space-y-4 max-w-2xl">
              <div className="rounded-xl border border-white/5 bg-[#121422] p-4 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Building2 className="h-4 w-4" /> Raison Sociale &amp; Description
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Nom officiel de l'entreprise
                    </label>
                    <input
                      type="text"
                      value={knowledge.companyName}
                      onChange={(e) => setKnowledge({ ...knowledge, companyName: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Slogan &amp; Spécialité principale
                    </label>
                    <input
                      type="text"
                      value={knowledge.brandTagline}
                      onChange={(e) => setKnowledge({ ...knowledge, brandTagline: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Zone d'intervention &amp; Atelier
                    </label>
                    <input
                      type="text"
                      value={knowledge.address}
                      onChange={(e) => setKnowledge({ ...knowledge, address: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-[#121422] p-4 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Phone className="h-4 w-4" /> Coordonnées &amp; Urgences
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Téléphone Atelier / Clientèle
                    </label>
                    <input
                      type="text"
                      value={knowledge.phone}
                      onChange={(e) => setKnowledge({ ...knowledge, phone: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Email de contact / Support
                    </label>
                    <input
                      type="email"
                      value={knowledge.email}
                      onChange={(e) => setKnowledge({ ...knowledge, email: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Numéro ou consigne pour Urgences Pannes / Données
                    </label>
                    <input
                      type="text"
                      value={knowledge.emergencyPhone || ''}
                      onChange={(e) => setKnowledge({ ...knowledge, emergencyPhone: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: HORAIRES & DISPONIBILITÉS */}
          {activeTab === 'hours' && (
            <div className="space-y-4 max-w-2xl">
              <div className="rounded-xl border border-white/5 bg-[#121422] p-4 space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Clock className="h-4 w-4" /> Plages Horaires Ouvertes
                </h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Semaine (Lundi au Vendredi)
                    </label>
                    <input
                      type="text"
                      value={knowledge.businessHours.weekdays}
                      onChange={(e) =>
                        setKnowledge({
                          ...knowledge,
                          businessHours: { ...knowledge.businessHours, weekdays: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Samedi
                    </label>
                    <input
                      type="text"
                      value={knowledge.businessHours.saturday}
                      onChange={(e) =>
                        setKnowledge({
                          ...knowledge,
                          businessHours: { ...knowledge.businessHours, saturday: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Dimanche &amp; Jours Fériés
                    </label>
                    <input
                      type="text"
                      value={knowledge.businessHours.sunday}
                      onChange={(e) =>
                        setKnowledge({
                          ...knowledge,
                          businessHours: { ...knowledge.businessHours, sunday: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      Astreinte Urgence 24/7 (Pertes de données, serveurs pro)
                    </label>
                    <input
                      type="text"
                      value={knowledge.businessHours.emergencies}
                      onChange={(e) =>
                        setKnowledge({
                          ...knowledge,
                          businessHours: { ...knowledge.businessHours, emergencies: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#090a0f] px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SERVICES & TARIFS */}
          {activeTab === 'services' && (
            <div className="space-y-4">
              {/* Form to add a service */}
              <form
                onSubmit={handleAddService}
                className="rounded-xl border border-amber-500/20 bg-[#121422] p-4 space-y-3"
              >
                <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> Ajouter une nouvelle prestation
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    placeholder="Nom du service (ex: Changement pâte thermique)"
                    value={newServiceName}
                    onChange={(e) => setNewServiceName(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-white/10 bg-[#090a0f] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Tarif (ex: 49 € TTC)"
                    value={newServicePrice}
                    onChange={(e) => setNewServicePrice(e.target.value)}
                    className="rounded-lg border border-white/10 bg-[#090a0f] px-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-400 transition-all"
                  >
                    <Plus className="h-3.5 w-3.5" /> Ajouter
                  </button>
                </div>
              </form>

              {/* Existing Services List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {knowledge.services.map((srv) => (
                  <div
                    key={srv.id}
                    className="relative flex flex-col justify-between rounded-xl border border-white/10 bg-[#121422] p-3.5 hover:border-amber-500/30 transition-all"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-xs text-white">{srv.name}</span>
                        <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300 whitespace-nowrap">
                          {srv.priceEstimate}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-400">{srv.description}</p>
                      <div className="mt-2 flex items-center gap-2 text-[10px] text-zinc-500">
                        <span>⏳ Délai : {srv.turnaroundTime}</span>
                        <span>•</span>
                        <span className="capitalize">{srv.category}</span>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveService(srv.id)}
                        className="rounded p-1 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="Supprimer ce service"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: RÈGLES & CONSIGNES IA */}
          {activeTab === 'ai_rules' && (
            <div className="space-y-4 max-w-2xl">
              <div className="rounded-xl border border-white/5 bg-[#121422] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Sliders className="h-4 w-4" /> Ton de Réponse &amp; Style
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setKnowledge({ ...knowledge, defaultTone: 'professionnel_courtois' })}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-all ${
                      knowledge.defaultTone === 'professionnel_courtois'
                        ? 'border-amber-400 bg-amber-500/15 text-white font-bold'
                        : 'border-white/10 bg-[#090a0f] text-zinc-400 hover:text-white'
                    }`}
                  >
                    🤝 Professionnel &amp; Courtois
                  </button>
                  <button
                    type="button"
                    onClick={() => setKnowledge({ ...knowledge, defaultTone: 'direct_efficace' })}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-all ${
                      knowledge.defaultTone === 'direct_efficace'
                        ? 'border-amber-400 bg-amber-500/15 text-white font-bold'
                        : 'border-white/10 bg-[#090a0f] text-zinc-400 hover:text-white'
                    }`}
                  >
                    ⚡ Direct &amp; Efficace
                  </button>
                  <button
                    type="button"
                    onClick={() => setKnowledge({ ...knowledge, defaultTone: 'chaleureux_technique' })}
                    className={`rounded-lg border p-2.5 text-left text-xs transition-all ${
                      knowledge.defaultTone === 'chaleureux_technique'
                        ? 'border-amber-400 bg-amber-500/15 text-white font-bold'
                        : 'border-white/10 bg-[#090a0f] text-zinc-400 hover:text-white'
                    }`}
                  >
                    🛠️ Pédagogue &amp; Technique
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-[#121422] p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                  <Sparkles className="h-4 w-4" /> Consignes Métier Spécifiques
                </h3>
                <textarea
                  rows={5}
                  value={knowledge.customAiGuidelines}
                  onChange={(e) => setKnowledge({ ...knowledge, customAiGuidelines: e.target.value })}
                  placeholder="Consignes à donner aux IA pour répondre aux clients..."
                  className="w-full rounded-lg border border-white/10 bg-[#090a0f] p-3 text-xs text-white focus:border-amber-400 focus:outline-none leading-relaxed"
                />
                <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                  <Info className="h-3 w-3" /> Ces consignes sont intégrées au prompt système des agents, des emails et du chat.
                </p>
              </div>
            </div>
          )}

          {/* TAB 5: APERÇU DU PROMPT SYSTÈME */}
          {activeTab === 'preview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Prompt Système Injecté dans les Modèles
                </span>
                <span className="text-[10px] text-zinc-500">Mise à jour en temps réel</span>
              </div>
              <pre className="max-h-96 overflow-y-auto rounded-xl border border-white/10 bg-[#090a0f] p-4 text-xs text-zinc-300 font-mono whitespace-pre-wrap leading-relaxed">
                {previewPrompt}
              </pre>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#090a0f] px-5 py-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-300 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser aux standards LAPTEK
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5 transition-colors"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-bold text-black shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-orange-400 transition-all active:scale-95"
            >
              <Check className="h-4 w-4" /> Enregistrer &amp; Synchroniser
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
