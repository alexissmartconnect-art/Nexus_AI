import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  Sparkles,
  Search,
  Plus,
  Bot,
  Download,
  Upload,
  Check,
  Zap,
  Trash2,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Play,
  Share2,
  RefreshCw,
  HelpCircle,
  Cpu,
  Layers,
  Award,
  ArrowRight,
  Sliders,
  CheckCircle2,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SkillItem, SkillCategory, SkillLevel, SKILL_CATEGORIES } from '../types/skills';
import {
  getStoredSkills,
  saveStoredSkills,
  toggleSkillActive,
  deleteSkill,
  upsertSkill,
  teachSkillNaturally,
  extractSkillFromConversation,
  exportSkillsToJson,
  importSkillsFromJson,
  getMainInternModel,
  setMainInternModel,
} from '../lib/skillsEngine';
import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';

interface SkillsAcademyViewProps {
  apiKeys: ApiKeyRecord[];
  userEmail?: string;
  onNavigateToChatWithPrompt?: (prompt: string, modelId?: string) => void;
}

export const SkillsAcademyView: React.FC<SkillsAcademyViewProps> = ({
  apiKeys,
  userEmail,
  onNavigateToChatWithPrompt,
}) => {
  const [skills, setSkills] = useState<SkillItem[]>(() => getStoredSkills());
  const [mainIntern, setMainIntern] = useState<string>(() => getMainInternModel());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeOnlyFilter, setActiveOnlyFilter] = useState(false);

  // Modals state
  const [detailSkill, setDetailSkill] = useState<SkillItem | null>(null);
  const [isTeachModalOpen, setIsTeachModalOpen] = useState(false);
  const [isExtractModalOpen, setIsExtractModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isTestingSkill, setIsTestingSkill] = useState(false);
  const [testPrompt, setTestPrompt] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);

  // Teach modal form
  const [teachInput, setTeachInput] = useState('');
  const [isTeachingLoading, setIsTeachingLoading] = useState(false);
  const [teachError, setTeachError] = useState<string | null>(null);

  // Extract modal form
  const [extractSnippet, setExtractSnippet] = useState('');
  const [isExtractingLoading, setIsExtractingLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  // Import modal form
  const [importJsonText, setImportJsonText] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Listen to skills updates across the app
  useEffect(() => {
    const handleUpdate = () => {
      setSkills(getStoredSkills());
      setMainIntern(getMainInternModel());
    };
    window.addEventListener('cockpit_skills_updated', handleUpdate);
    window.addEventListener('cockpit_intern_model_changed', handleUpdate);
    return () => {
      window.removeEventListener('cockpit_skills_updated', handleUpdate);
      window.removeEventListener('cockpit_intern_model_changed', handleUpdate);
    };
  }, []);

  const handleToggle = (id: string) => {
    const updated = toggleSkillActive(id);
    setSkills(updated);
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Voulez-vous vraiment supprimer cette compétence ?')) {
      const updated = deleteSkill(id);
      setSkills(updated);
      if (detailSkill?.id === id) setDetailSkill(null);
    }
  };

  const handleMainInternChange = (newModel: string) => {
    setMainIntern(newModel);
    setMainInternModel(newModel);
  };

  const handleTeachSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teachInput.trim()) return;
    setIsTeachingLoading(true);
    setTeachError(null);
    try {
      const newSkill = await teachSkillNaturally(teachInput, apiKeys, userEmail);
      const updated = upsertSkill(newSkill);
      setSkills(updated);
      setIsTeachModalOpen(false);
      setTeachInput('');
      setDetailSkill(newSkill);
    } catch (err: any) {
      setTeachError(err.message || 'Erreur lors de la formulation de la compétence');
    } finally {
      setIsTeachingLoading(false);
    }
  };

  const handleExtractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractSnippet.trim()) return;
    setIsExtractingLoading(true);
    setExtractError(null);
    try {
      const extracted = await extractSkillFromConversation(extractSnippet, apiKeys, userEmail);
      const updated = upsertSkill(extracted);
      setSkills(updated);
      setIsExtractModalOpen(false);
      setExtractSnippet('');
      setDetailSkill(extracted);
    } catch (err: any) {
      setExtractError(err.message || 'Erreur lors de l’extraction de la compétence');
    } finally {
      setIsExtractingLoading(false);
    }
  };

  const handleImportSubmit = () => {
    if (!importJsonText.trim()) return;
    const { importedCount, errors } = importSkillsFromJson(importJsonText);
    if (errors.length > 0) {
      setImportNotice(`Erreur : ${errors.join(', ')}`);
    } else {
      setImportNotice(`✅ ${importedCount} compétence(s) importée(s) avec succès !`);
      setSkills(getStoredSkills());
      setTimeout(() => {
        setIsImportModalOpen(false);
        setImportNotice(null);
        setImportJsonText('');
      }, 1200);
    }
  };

  const handleExportClick = () => {
    const json = exportSkillsToJson();
    navigator.clipboard.writeText(json);
    alert('✅ Compétences copiées dans le presse-papier au format JSON ! Prêt à être partagé avec vos collaborateurs ou d’autres organisations.');
  };

  const handleRunLiveTest = async () => {
    if (!detailSkill || !testPrompt.trim()) return;
    setIsTestingSkill(true);
    setTestResult(null);

    const fullPrompt = `Tu es un assistant stagiaire qui applique la compétence suivante :
Titre : ${detailSkill.title}
Règles :
${detailSkill.rules.map((r) => `- ${r}`).join('\n')}
Procédure :
${detailSkill.workflow.map((w) => `- ${w}`).join('\n')}

Voici la tâche demandée :
${testPrompt}`;

    try {
      const res = await executeOrchestratedChat({
        messages: [{ id: 'test-prompt', role: 'user', content: fullPrompt, timestamp: new Date().toISOString() }],
        selectedModel: detailSkill.suggestedInternModel || mainIntern || 'openrouter/free',
        apiKeys,
        userEmail,
      });
      setTestResult(res.text);
    } catch (err: any) {
      setTestResult(`❌ Erreur lors du test : ${err.message || 'Impossible de joindre le modèle'}`);
    } finally {
      setIsTestingSkill(false);
    }
  };

  // Filtered skills
  const filteredSkills = useMemo(() => {
    return skills.filter((s) => {
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (activeOnlyFilter && !s.isActive) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = s.title.toLowerCase().includes(q);
        const matchDesc = s.description.toLowerCase().includes(q);
        const matchTags = s.tags.some((t) => t.toLowerCase().includes(q));
        const matchRules = s.rules.some((r) => r.toLowerCase().includes(q));
        return matchTitle || matchDesc || matchTags || matchRules;
      }
      return true;
    });
  }, [skills, selectedCategory, activeOnlyFilter, searchQuery]);

  const activeCount = skills.filter((s) => s.isActive).length;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-6" id="skillsAcademyContainer">
      {/* Hero Banner with Modern Cockpit Styling */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#121422] via-[#0d0e17] to-[#08090f] p-6 sm:p-8 shadow-2xl shadow-amber-950/20">
        <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <GraduationCap className="h-4 w-4 text-amber-400" />
              <span>Académie &amp; Hub des Compétences IA</span>
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] text-amber-200">
                {skills.length} compétences
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-['Plus_Jakarta_Sans']">
              Développez naturellement le savoir-faire de vos IA et déléguez au meilleur coût
            </h1>

            <p className="text-sm text-zinc-300 leading-relaxed">
              Vos modèles IA apprennent des méthodes sans jargon d’ingénierie complexe. Ces compétences s’étendent à
              tous les modèles&nbsp;: vous pouvez déléguer le travail lourd à vos{' '}
              <span className="text-emerald-400 font-semibold">stagiaires gratuits (OpenRouter Free, Groq...)</span>{' '}
              tout en maintenant l’excellence. Les compétences se partagent en 1 clic pour faire progresser toute votre
              organisation.
            </p>

            {/* Quick OpenRouter Free callout */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 text-emerald-300 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>Compatible OpenRouter Free (Zéro Crédit)</span>
              </span>
              <a
                href="https://openrouter.ai/openrouter/free"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 underline underline-offset-2 transition-colors"
              >
                <span>openrouter.ai/openrouter/free</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
            <button
              onClick={() => setIsTeachModalOpen(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-amber-600/30 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
              id="teachNaturallyBtn"
            >
              <Sparkles className="h-4 w-4" />
              <span>Enseigner Naturellement</span>
            </button>

            <button
              onClick={() => setIsExtractModalOpen(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
              id="extractFromChatBtn"
            >
              <Bot className="h-4 w-4 text-violet-400" />
              <span>Extraire d'un Échange</span>
            </button>

            <button
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 p-2.5 text-zinc-300 hover:text-white transition-all cursor-pointer"
              title="Partager ou Importer des compétences (JSON)"
              id="importExportSkillsBtn"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Global Stats & Delegation Config Bar */}
        <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex items-center gap-3 rounded-2xl bg-[#090a12]/70 border border-white/10 p-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xl font-bold text-white">{skills.length}</div>
              <div className="text-[11px] text-zinc-400">Compétences au catalogue</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-[#090a12]/70 border border-white/10 p-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Check className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xl font-bold text-white">{activeCount} actives</div>
              <div className="text-[11px] text-zinc-400">Injectées dans les prompts</div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-[#090a12]/70 border border-white/10 p-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Économie de tokens</div>
              <div className="text-[11px] text-emerald-300 font-semibold">Jusqu'à 98% vs GPT-5</div>
            </div>
          </div>

          {/* Intern selector */}
          <div className="flex items-center gap-3 rounded-2xl bg-[#090a12]/70 border border-emerald-500/30 p-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
              <Bot className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] uppercase font-bold tracking-wider text-zinc-400">Stagiaire de Référence</div>
              <select
                value={mainIntern}
                onChange={(e) => handleMainInternChange(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold text-emerald-300 focus:outline-none cursor-pointer truncate"
                id="mainInternSelect"
              >
                <option value="openrouter/free" className="bg-[#121422] text-white">
                  🟢 OpenRouter Free (100% Gratuit)
                </option>
                <option value="groq/llama-3.3-70b-versatile" className="bg-[#121422] text-white">
                  ⚡ Groq Llama 3.3 (Ultra-rapide)
                </option>
                <option value="gemini-3.8-flash" className="bg-[#121422] text-white">
                  ✨ Gemini 3.8 Flash
                </option>
                <option value="openrouter/qwen/qwen3.8-27b:free" className="bg-[#121422] text-white">
                  💻 Qwen 3.8 27B (Free)
                </option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Rechercher une compétence, un mot-clé ou une règle d'or..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-[#0e101a] pl-10 pr-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-amber-500/60 focus:outline-none"
            id="skillSearchInput"
          />
        </div>

        {/* Filter Categories pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                : 'bg-white/5 text-zinc-400 hover:text-white border border-transparent'
            }`}
          >
            Toutes ({skills.length})
          </button>
          {Object.entries(SKILL_CATEGORIES).map(([key, meta]) => (
            <button
              key={key}
              onClick={() => setSelectedCategory(key)}
              className={`rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedCategory === key
                  ? `${meta.badgeClass} border font-semibold`
                  : 'bg-white/5 text-zinc-400 hover:text-white border border-transparent'
              }`}
            >
              <span>{meta.icon}</span>
              <span>{meta.label}</span>
            </button>
          ))}
        </div>

        {/* Active only toggle */}
        <button
          onClick={() => setActiveOnlyFilter(!activeOnlyFilter)}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
            activeOnlyFilter
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
              : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
          }`}
        >
          <CheckCircle2 className={`h-3.5 w-3.5 ${activeOnlyFilter ? 'text-emerald-400' : 'text-zinc-500'}`} />
          <span>Actives ({activeCount})</span>
        </button>
      </div>

      {/* Skills Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" id="skillsGrid">
        {filteredSkills.map((skill) => {
          const catMeta = SKILL_CATEGORIES[skill.category] || SKILL_CATEGORIES.general;

          return (
            <motion.div
              key={skill.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`group relative flex flex-col justify-between rounded-2xl border p-5 transition-all shadow-lg ${
                skill.isActive
                  ? 'border-amber-500/40 bg-[#121422]/90 shadow-amber-950/20'
                  : 'border-white/10 bg-[#0d0e17]/80 hover:border-white/20'
              }`}
              id={`skillCard_${skill.id}`}
            >
              <div className="space-y-3">
                {/* Header row: Category + Level + Toggle switch */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${catMeta.badgeClass}`}>
                      <span>{catMeta.icon}</span>
                      <span>{catMeta.label}</span>
                    </span>

                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-300 capitalize">
                      {skill.level}
                    </span>
                  </div>

                  {/* Active Switch Toggle */}
                  <button
                    onClick={() => handleToggle(skill.id)}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      skill.isActive ? 'bg-amber-500' : 'bg-zinc-700'
                    }`}
                    title={skill.isActive ? 'Compétence active (injectée aux IA)' : 'Cliquer pour activer cette compétence'}
                    id={`toggleSkill_${skill.id}`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        skill.isActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Title and Icon */}
                <div className="flex items-start gap-2.5">
                  <span className="text-2xl mt-0.5">{skill.icon}</span>
                  <div>
                    <h3 className="font-bold text-white text-sm sm:text-base leading-snug group-hover:text-amber-200 transition-colors">
                      {skill.title}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                      {skill.description}
                    </p>
                  </div>
                </div>

                {/* Key Rules Preview */}
                <div className="rounded-xl bg-[#090a12]/60 border border-white/5 p-3 space-y-1.5">
                  <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-amber-400" />
                    <span>Règles d'or ({skill.rules.length})</span>
                  </div>
                  <ul className="text-[11px] text-zinc-300 space-y-1">
                    {skill.rules.slice(0, 2).map((r, i) => (
                      <li key={i} className="flex items-start gap-1.5 truncate">
                        <span className="text-amber-400 font-bold">•</span>
                        <span className="truncate">{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Suggested intern model + efficiency */}
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5">
                  <div className="flex items-center gap-1 text-emerald-400 font-medium">
                    <Bot className="h-3.5 w-3.5" />
                    <span>Stagiaire : {skill.suggestedInternModel.replace('openrouter/', '')}</span>
                  </div>
                  <span className="text-[10px] text-zinc-400 font-mono">
                    {skill.costEfficiency}
                  </span>
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <button
                  onClick={() => setDetailSkill(skill)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                  id={`detailSkillBtn_${skill.id}`}
                >
                  <span>Détails &amp; Tester</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      const duplicated: SkillItem = {
                        ...skill,
                        id: `skill-dup-${Date.now()}`,
                        title: `${skill.title} (Copie)`,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      };
                      const updated = upsertSkill(duplicated);
                      setSkills(updated);
                    }}
                    className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-all cursor-pointer"
                    title="Dupliquer cette compétence"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(skill.id)}
                    className="p-1.5 text-zinc-500 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-all cursor-pointer"
                    title="Supprimer la compétence"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {filteredSkills.length === 0 && (
        <div className="text-center py-12 rounded-3xl border border-dashed border-white/15 bg-[#0d0e17]/50 p-8">
          <GraduationCap className="h-12 w-12 text-zinc-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white">Aucune compétence ne correspond à vos critères</h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
            Essayez d'ajuster votre recherche ou cliquez sur "Enseigner Naturellement" pour créer un nouveau savoir-faire.
          </p>
        </div>
      )}

      {/* DETAIL & TESTING MODAL */}
      <AnimatePresence>
        {detailSkill && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl rounded-3xl border border-white/20 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto"
              id="skillDetailModal"
            >
              {/* Close Button */}
              <button
                onClick={() => {
                  setDetailSkill(null);
                  setTestResult(null);
                }}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              {/* Modal Header */}
              <div className="flex items-start gap-4">
                <span className="text-4xl">{detailSkill.icon}</span>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-0.5 text-xs font-bold">
                      Niveau {detailSkill.level.toUpperCase()}
                    </span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                      {detailSkill.category}
                    </span>
                    {detailSkill.isActive && (
                      <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 text-xs font-bold flex items-center gap-1">
                        <Check className="h-3 w-3" /> Active pour l'IA
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">{detailSkill.title}</h2>
                  <p className="text-sm text-zinc-300">{detailSkill.description}</p>
                </div>
              </div>

              {/* Rules Section */}
              <div className="rounded-2xl bg-[#090a12] border border-white/10 p-4 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Règles d'or incontournables ({detailSkill.rules.length})</span>
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200">
                  {detailSkill.rules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-400 font-bold">•</span>
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Workflow Section */}
              <div className="rounded-2xl bg-[#090a12] border border-white/10 p-4 space-y-2">
                <div className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="h-4 w-4" />
                  <span>Procédure pas-à-pas ({detailSkill.workflow.length} étapes)</span>
                </div>
                <div className="space-y-2 text-xs text-zinc-300">
                  {detailSkill.workflow.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-2.5">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-[10px] flex-shrink-0">
                        {idx + 1}
                      </span>
                      <span>{step.replace(/^\d+\.\s*/, '')}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pitfalls to Avoid */}
              {detailSkill.pitfallsToAvoid && detailSkill.pitfallsToAvoid.length > 0 && (
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 space-y-2">
                  <div className="text-xs font-bold text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Pièges &amp; Erreurs à bannir</span>
                  </div>
                  <ul className="space-y-1 text-xs text-rose-200">
                    {detailSkill.pitfallsToAvoid.map((pit, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span>❌</span>
                        <span>{pit}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Live Test Section with Intern Model */}
              <div className="rounded-2xl bg-[#141624] border border-amber-500/30 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-2">
                    <Play className="h-4 w-4 text-amber-400" />
                    <span>Tester en direct cette compétence avec le stagiaire</span>
                  </div>
                  <span className="text-[11px] text-zinc-400 font-mono">
                    Modèle : {detailSkill.suggestedInternModel || mainIntern}
                  </span>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder={`Ex: Applique cette compétence à : "Mon projet React avec 5 composants..."`}
                    value={testPrompt}
                    onChange={(e) => setTestPrompt(e.target.value)}
                    className="flex-1 rounded-xl border border-white/15 bg-[#0a0b12] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                    id="testPromptInput"
                  />
                  <button
                    onClick={handleRunLiveTest}
                    disabled={isTestingSkill || !testPrompt.trim()}
                    className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-4 py-2 text-xs font-bold text-black transition-all cursor-pointer"
                    id="runTestSkillBtn"
                  >
                    {isTestingSkill ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>Exécution...</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Tester</span>
                      </>
                    )}
                  </button>
                </div>

                {testResult && (
                  <div className="mt-3 rounded-xl bg-[#090a12] border border-white/10 p-3.5 text-xs text-zinc-200 max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed font-mono">
                    {testResult}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  onClick={() => handleToggle(detailSkill.id)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                    detailSkill.isActive
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{detailSkill.isActive ? 'Désactiver la compétence' : 'Activer pour toutes les IA'}</span>
                </button>

                {onNavigateToChatWithPrompt && (
                  <button
                    onClick={() => {
                      onNavigateToChatWithPrompt(
                        `Applique la compétence "${detailSkill.title}" sur la consigne suivante : `,
                        detailSkill.suggestedInternModel || mainIntern
                      );
                      setDetailSkill(null);
                    }}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:brightness-110 cursor-pointer"
                  >
                    <span>Ouvrir dans le Chat avec ce Stagiaire</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ENSEIGNER NATURELLEMENT MODAL */}
      <AnimatePresence>
        {isTeachModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-amber-500/40 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="teachNaturallyModal"
            >
              <button
                onClick={() => setIsTeachModalOpen(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white">Enseigner Naturellement une Compétence</h2>
                  <p className="text-xs text-zinc-400">
                    Décrivez ce que vous souhaitez que vos stagiaires IA accomplissent, en langage simple.
                  </p>
                </div>
              </div>

              <form onSubmit={handleTeachSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Votre consigne ou méthode en langage courant :
                  </label>
                  <textarea
                    rows={6}
                    value={teachInput}
                    onChange={(e) => setTeachInput(e.target.value)}
                    placeholder="Ex: Je veux que mes stagiaires sachent analyser n'importe quelle landing page e-commerce. Ils doivent vérifier le message principal en 5 secondes, relever les 3 freins à l'achat, et proposer une refonte d'accroche sans jargon inutile..."
                    className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                    required
                  />
                </div>

                {teachError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                    {teachError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsTeachModalOpen(false)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={isTeachingLoading || !teachInput.trim()}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-amber-600/30 disabled:opacity-50 hover:brightness-110 cursor-pointer"
                    id="submitTeachSkillBtn"
                  >
                    {isTeachingLoading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Formulation pédagogique en cours...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Créer la Compétence Structurée</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* EXTRAIRE D'UN ÉCHANGE MODAL */}
      <AnimatePresence>
        {isExtractModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-violet-500/40 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="extractSkillModal"
            >
              <button
                onClick={() => setIsExtractModalOpen(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/20 text-violet-400 border border-violet-500/40">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white">Extraire le Savoir-Faire d'un Échange Réussi</h2>
                  <p className="text-xs text-zinc-400">
                    Collez un extrait de conversation où l'IA a produit une excellente méthode pour la transformer en compétence.
                  </p>
                </div>
              </div>

              <form onSubmit={handleExtractSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Extrait du chat ou de la réponse modèle :
                  </label>
                  <textarea
                    rows={6}
                    value={extractSnippet}
                    onChange={(e) => setExtractSnippet(e.target.value)}
                    placeholder="Collez ici l'échange ou la procédure réussie..."
                    className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-violet-400 focus:outline-none font-mono"
                    required
                  />
                </div>

                {extractError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                    {extractError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsExtractModalOpen(false)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={isExtractingLoading || !extractSnippet.trim()}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 disabled:opacity-50 hover:brightness-110 cursor-pointer"
                    id="submitExtractSkillBtn"
                  >
                    {isExtractingLoading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Extraction en cours...</span>
                      </>
                    ) : (
                      <>
                        <Bot className="h-4 w-4" />
                        <span>Extraire &amp; Sauvegarder</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* IMPORT / EXPORT JSON MODAL */}
      <AnimatePresence>
        {isImportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-white/20 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="importExportModal"
            >
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                    <Share2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">Partager ou Importer des Compétences</h2>
                    <p className="text-xs text-zinc-400">
                      Exportez vos compétences pour vos équipes ou importez un pack d'une autre organisation.
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleExportClick}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2 text-xs font-bold text-amber-300 transition-all cursor-pointer"
                  id="exportSkillsClipboardBtn"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Copier l'Export JSON</span>
                </button>
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-zinc-300">
                  Coller un JSON de compétences à importer :
                </label>
                <textarea
                  rows={7}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"version": "1.0", "skills": [...] }'
                  className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none font-mono"
                />
              </div>

              {importNotice && (
                <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 p-3 text-xs text-emerald-300">
                  {importNotice}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => setIsImportModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
                >
                  Fermer
                </button>
                <button
                  onClick={handleImportSubmit}
                  disabled={!importJsonText.trim()}
                  className="flex items-center gap-2 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 px-5 py-2.5 text-xs font-bold transition-all cursor-pointer"
                  id="submitImportSkillsBtn"
                >
                  <Upload className="h-4 w-4" />
                  <span>Importer les Compétences</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
