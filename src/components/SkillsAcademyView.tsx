import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  GraduationCap,
  Sparkles,
  Search,
  Bot,
  Download,
  Upload,
  Check,
  Trash2,
  Copy,
  ShieldCheck,
  AlertTriangle,
  Play,
  Share2,
  RefreshCw,
  Layers,
  ArrowRight,
  Sliders,
  CheckCircle2,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SkillItem, SKILL_CATEGORIES } from '../types/skills';
import {
  getStoredSkills,
  toggleSkillActive,
  deleteSkill,
  upsertSkill,
  teachSkillNaturally,
  extractSkillFromConversation,
  exportSkillsToJson,
  importSkillsFromJson,
  getMainInternModel,
  setMainInternModel,
  getInternModelOptions,
  internModelLabel,
  explainAcademyError,
  testSkill,
  buildSingleSkillText,
  readSkillsInChat,
  writeSkillsInChat,
  getChatSkillsStatus,
  SKILL_PROMPT_LIMITS,
} from '../lib/skillsEngine';
import { ApiKeyRecord } from '../types';
import { UserMemoryPanel } from './UserMemoryPanel';

interface SkillsAcademyViewProps {
  apiKeys: ApiKeyRecord[];
  userEmail?: string;
  /** Identifiant du compte : les méthodes sont rangées PAR COMPTE. Sans compte, rien n'est enregistré. */
  userId?: string;
  onNavigateToChatWithPrompt?: (prompt: string, modelId?: string) => void;
}

type Notice = { kind: 'ok' | 'error'; text: string };

export const SkillsAcademyView: React.FC<SkillsAcademyViewProps> = ({
  apiKeys,
  userEmail,
  userId,
  onNavigateToChatWithPrompt,
}) => {
  const [skills, setSkills] = useState<SkillItem[]>(() => getStoredSkills(userId));
  const [mainIntern, setMainIntern] = useState<string>(() => getMainInternModel(userId));
  const [inChat, setInChat] = useState<boolean>(() => readSkillsInChat(userId));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeOnlyFilter, setActiveOnlyFilter] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Fenêtres
  const [detailSkill, setDetailSkill] = useState<SkillItem | null>(null);
  const [isTeachModalOpen, setIsTeachModalOpen] = useState(false);
  const [isExtractModalOpen, setIsExtractModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isTestingSkill, setIsTestingSkill] = useState(false);
  const [testPrompt, setTestPrompt] = useState('');
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [teachInput, setTeachInput] = useState('');
  const [isTeachingLoading, setIsTeachingLoading] = useState(false);
  const [teachError, setTeachError] = useState<string | null>(null);

  const [extractSnippet, setExtractSnippet] = useState('');
  const [isExtractingLoading, setIsExtractingLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [importJsonText, setImportJsonText] = useState('');
  const [importNotice, setImportNotice] = useState<Notice | null>(null);

  const showNotice = useCallback((n: Notice) => {
    setNotice(n);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  }, []);
  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const reload = useCallback(() => {
    setSkills(getStoredSkills(userId));
    setMainIntern(getMainInternModel(userId));
    setInChat(readSkillsInChat(userId));
  }, [userId]);

  // Changement de compte ou mise à jour (synchro cloud, autre onglet de l'app) : on relit TOUJOURS le stockage du compte courant.
  useEffect(() => {
    reload();
    setDetailSkill(null);
    setConfirmDeleteId(null);
    window.addEventListener('cockpit_skills_updated', reload);
    window.addEventListener('cockpit_intern_model_changed', reload);
    return () => {
      window.removeEventListener('cockpit_skills_updated', reload);
      window.removeEventListener('cockpit_intern_model_changed', reload);
    };
  }, [reload]);

  const canSave = !!userId;
  const requireAccount = (): boolean => {
    if (canSave) return true;
    showNotice({ kind: 'error', text: 'Connecte-toi pour enregistrer tes méthodes.' });
    return false;
  };

  const handleToggle = (id: string) => {
    if (!requireAccount()) return;
    const updated = toggleSkillActive(userId, id);
    setSkills(updated);
    setDetailSkill((d) => (d && d.id === id ? updated.find((s) => s.id === id) ?? null : d));
  };

  const handleDelete = (id: string) => {
    if (!requireAccount()) return;
    setSkills(deleteSkill(userId, id));
    setConfirmDeleteId(null);
    if (detailSkill?.id === id) setDetailSkill(null);
    showNotice({ kind: 'ok', text: 'Méthode supprimée.' });
  };

  const handleMainInternChange = (newModel: string) => {
    if (!requireAccount()) return;
    setMainIntern(newModel);
    setMainInternModel(userId, newModel);
  };

  const handleInChatToggle = () => {
    if (!requireAccount()) return;
    const next = !inChat;
    if (!writeSkillsInChat(userId, next)) {
      showNotice({ kind: 'error', text: 'Réglage non enregistré (stockage indisponible).' });
      return;
    }
    setInChat(next);
  };

  const modelOptions = useMemo(() => {
    const options = getInternModelOptions();
    // Un modèle enregistré qui n'est plus dans la liste reste affiché sous son vrai identifiant (jamais sous un faux nom).
    if (!options.some((o) => o.id === mainIntern)) {
      return [...options, { id: mainIntern, label: internModelLabel(mainIntern), hint: '' }];
    }
    return options;
  }, [mainIntern]);

  const handleTeachSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teachInput.trim() || !requireAccount()) return;
    setIsTeachingLoading(true);
    setTeachError(null);
    try {
      const newSkill = await teachSkillNaturally(teachInput, apiKeys, userEmail, mainIntern);
      setSkills(upsertSkill(userId, newSkill));
      setIsTeachModalOpen(false);
      setTeachInput('');
      setDetailSkill(newSkill);
      showNotice({ kind: 'ok', text: 'Méthode créée. Active-la pour qu’elle serve dans le chat.' });
    } catch (err) {
      setTeachError(explainAcademyError(err).message);
    } finally {
      setIsTeachingLoading(false);
    }
  };

  const handleExtractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractSnippet.trim() || !requireAccount()) return;
    setIsExtractingLoading(true);
    setExtractError(null);
    try {
      const extracted = await extractSkillFromConversation(extractSnippet, apiKeys, userEmail, mainIntern);
      setSkills(upsertSkill(userId, extracted));
      setIsExtractModalOpen(false);
      setExtractSnippet('');
      setDetailSkill(extracted);
      showNotice({ kind: 'ok', text: 'Méthode créée. Active-la pour qu’elle serve dans le chat.' });
    } catch (err) {
      setExtractError(explainAcademyError(err).message);
    } finally {
      setIsExtractingLoading(false);
    }
  };

  const handleImportSubmit = () => {
    if (!importJsonText.trim()) return;
    const { importedCount, errors } = importSkillsFromJson(userId, importJsonText);
    if (errors.length > 0) {
      setImportNotice({ kind: 'error', text: errors.join(' ') });
      return;
    }
    setImportNotice({
      kind: 'ok',
      text: `${importedCount} méthode${importedCount > 1 ? 's' : ''} importée${importedCount > 1 ? 's' : ''}, décochée${importedCount > 1 ? 's' : ''} : coche celles que tu veux utiliser.`,
    });
    setSkills(getStoredSkills(userId));
    setImportJsonText('');
  };

  const handleExportClick = async () => {
    try {
      await navigator.clipboard.writeText(exportSkillsToJson(userId));
      setImportNotice({ kind: 'ok', text: 'Tes méthodes sont copiées (JSON). Colle-les où tu veux pour les partager.' });
    } catch {
      setImportNotice({ kind: 'error', text: 'Copie impossible : le navigateur a refusé l’accès au presse-papiers.' });
    }
  };

  const handleRunLiveTest = async () => {
    if (!detailSkill || !testPrompt.trim()) return;
    setIsTestingSkill(true);
    setTestResult(null);
    setTestError(null);
    try {
      setTestResult(await testSkill(detailSkill, testPrompt, apiKeys, userEmail, mainIntern));
    } catch (err) {
      setTestError(explainAcademyError(err).message);
    } finally {
      setIsTestingSkill(false);
    }
  };

  const closeDetail = () => {
    setDetailSkill(null);
    setTestResult(null);
    setTestError(null);
    setTestPrompt('');
  };

  const filteredSkills = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skills.filter((s) => {
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (activeOnlyFilter && !s.isActive) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q)) ||
        s.rules.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [skills, selectedCategory, activeOnlyFilter, searchQuery]);

  const activeCount = skills.filter((s) => s.isActive).length;
  // Le compteur reflète ce qui part VRAIMENT dans le chat (interrupteur + plafond de taille compris).
  const status = useMemo(() => getChatSkillsStatus(userId), [userId, skills, inChat]);

  const statusText = !inChat
    ? activeCount > 0
      ? `Désactivé : ${activeCount > 1 ? `tes ${activeCount} méthodes cochées ne sont` : 'ta méthode cochée n’est'} PAS envoyée${activeCount > 1 ? 's' : ''} au chat.`
      : 'Désactivé : aucune méthode n’est envoyée au chat.'
    : status.appliedCount === 0
    ? 'Activé, mais aucune méthode n’est cochée : rien n’est ajouté au chat.'
    : `${status.appliedCount} méthode${status.appliedCount > 1 ? 's' : ''} ajoutée${status.appliedCount > 1 ? 's' : ''} au chat${
        status.skippedCount > 0 ? `, ${status.skippedCount} laissée${status.skippedCount > 1 ? 's' : ''} de côté (trop de texte, limite ${SKILL_PROMPT_LIMITS.total} caractères)` : ''
      }${status.truncated ? ' · certaines sont raccourcies' : ''}.`;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-6 space-y-6" id="skillsAcademyContainer">
      {notice && (
        <div
          role="status"
          id="skillsNotice"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            notice.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* En-tête */}
      <div className="relative overflow-hidden rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#121422] via-[#0d0e17] to-[#08090f] p-6 sm:p-8 shadow-2xl shadow-amber-950/20">
        <div className="absolute -right-12 -top-12 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
              <GraduationCap className="h-4 w-4 text-amber-400" />
              <span>Mes méthodes IA</span>
              <span className="rounded-full bg-amber-500/20 px-1.5 text-[10px] text-amber-200">{skills.length}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-['Plus_Jakarta_Sans']">
              Écris une méthode une fois, l’IA la suit ensuite
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Une méthode est une courte consigne (règles + étapes). Décris ce que tu veux, l’IA la met en forme. Tu choisis ensuite
              si tes méthodes cochées sont ajoutées à tes conversations dans le chat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto lg:max-w-md lg:justify-end">
            <button
              onClick={() => setIsTeachModalOpen(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-lg shadow-amber-600/30 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
              id="teachNaturallyBtn"
            >
              <Sparkles className="h-4 w-4" />
              <span>Créer une méthode</span>
            </button>
            <button
              onClick={() => setIsExtractModalOpen(true)}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white transition-all cursor-pointer"
              id="extractFromChatBtn"
            >
              <Bot className="h-4 w-4 text-violet-400" />
              <span>À partir d’un échange</span>
            </button>
            <button
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 p-2.5 text-zinc-300 hover:text-white transition-all cursor-pointer"
              title="Partager ou importer des méthodes"
              aria-label="Partager ou importer des méthodes"
              id="importExportSkillsBtn"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Interrupteur chat + réglages avancés */}
        <div className="mt-6 pt-5 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#090a12]/70 border border-white/10 p-3.5" id="chatSkillsCard">
            <div className="min-w-0">
              <div className="text-sm font-bold text-white">Utiliser mes méthodes dans le chat</div>
              <div className="text-[11px] text-zinc-400 mt-0.5" id="chatSkillsStatus">
                {statusText}
              </div>
            </div>
            <button
              onClick={handleInChatToggle}
              role="switch"
              aria-checked={inChat}
              aria-label="Utiliser mes méthodes dans le chat"
              className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                inChat ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
              id="skillsInChatToggle"
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                  inChat ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <details className="group rounded-2xl bg-[#090a12]/50 border border-white/10 px-3.5 py-2.5" id="skillsAdvanced">
            <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-300 hover:text-white list-none">
              <Sliders className="h-3.5 w-3.5 text-zinc-400" />
              <span>Personnaliser</span>
            </summary>
            <div className="mt-3 space-y-1.5">
              <label htmlFor="mainInternSelect" className="block text-[11px] font-semibold text-zinc-400">
                Modèle utilisé pour créer et tester une méthode
              </label>
              <select
                value={mainIntern}
                onChange={(e) => handleMainInternChange(e.target.value)}
                className="w-full max-w-md rounded-lg border border-white/15 bg-[#0e101a] px-2.5 py-2 text-xs font-semibold text-emerald-300 focus:outline-none focus:border-emerald-400 cursor-pointer"
                id="mainInternSelect"
              >
                {modelOptions.map((o) => (
                  <option key={o.id} value={o.id} className="bg-[#121422] text-white">
                    {o.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-500">
                {modelOptions.find((o) => o.id === mainIntern)?.hint || ''} Si aucun modèle gratuit ne répond, une alerte te demande ton accord avant tout coût.
              </p>
            </div>
          </details>
        </div>
      </div>

      {/* Mémoire automatique inter-conversations */}
      <UserMemoryPanel userId={userId} />

      {!canSave && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200" id="skillsNoAccount">
          Tu n’es pas connecté : tu peux consulter les modèles, mais rien ne sera enregistré.
        </div>
      )}

      {/* Recherche et filtres */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Rechercher une méthode, un mot-clé ou une règle…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-[#0e101a] pl-10 pr-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-amber-500/60 focus:outline-none"
            id="skillSearchInput"
          />
        </div>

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

        <button
          onClick={() => setActiveOnlyFilter(!activeOnlyFilter)}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
            activeOnlyFilter
              ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
              : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
          }`}
          id="activeOnlyFilterBtn"
        >
          <CheckCircle2 className={`h-3.5 w-3.5 ${activeOnlyFilter ? 'text-emerald-400' : 'text-zinc-500'}`} />
          <span>Cochées ({activeCount})</span>
        </button>
      </div>

      {/* Cartes */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" id="skillsGrid">
        {filteredSkills.map((skill) => {
          const catMeta = SKILL_CATEGORIES[skill.category] || SKILL_CATEGORIES.general;
          return (
            <motion.div
              key={skill.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className={`group relative flex flex-col justify-between rounded-2xl border p-5 transition-all shadow-lg ${
                skill.isActive
                  ? 'border-amber-500/40 bg-[#121422]/90 shadow-amber-950/20'
                  : 'border-white/10 bg-[#0d0e17]/80 hover:border-white/20'
              }`}
              id={`skillCard_${skill.id}`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${catMeta.badgeClass}`}>
                    <span>{catMeta.icon}</span>
                    <span>{catMeta.label}</span>
                  </span>
                  <button
                    onClick={() => handleToggle(skill.id)}
                    role="switch"
                    aria-checked={skill.isActive}
                    aria-label={`${skill.isActive ? 'Décocher' : 'Cocher'} la méthode ${skill.title}`}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                      skill.isActive ? 'bg-amber-500' : 'bg-zinc-700'
                    }`}
                    title={skill.isActive ? 'Cochée : utilisée si le chat applique tes méthodes' : 'Cocher pour l’utiliser dans le chat'}
                    id={`toggleSkill_${skill.id}`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                        skill.isActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="text-2xl mt-0.5">{skill.icon}</span>
                  <div>
                    <h3 className="font-bold text-white text-sm sm:text-base leading-snug group-hover:text-amber-200 transition-colors">
                      {skill.title}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">{skill.description}</p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#090a12]/60 border border-white/5 p-3 space-y-1.5">
                  <div className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3 text-amber-400" />
                    <span>Règles ({skill.rules.length})</span>
                  </div>
                  {skill.rules.length === 0 ? (
                    <p className="text-[11px] text-zinc-500">Aucune règle pour l’instant.</p>
                  ) : (
                    <ul className="text-[11px] text-zinc-300 space-y-1">
                      {skill.rules.slice(0, 2).map((r, i) => (
                        <li key={i} className="flex items-start gap-1.5 truncate">
                          <span className="text-amber-400 font-bold">•</span>
                          <span className="truncate">{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <button
                  onClick={() => setDetailSkill(skill)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                  id={`detailSkillBtn_${skill.id}`}
                >
                  <span>Détails &amp; tester</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                {confirmDeleteId === skill.id ? (
                  <div className="flex items-center gap-1.5 text-[11px]" id={`confirmDelete_${skill.id}`}>
                    <span className="text-rose-300 font-semibold">Supprimer ?</span>
                    <button
                      onClick={() => handleDelete(skill.id)}
                      className="rounded-lg bg-rose-500/80 hover:bg-rose-500 px-2 py-1 font-bold text-white cursor-pointer"
                      id={`confirmDeleteYes_${skill.id}`}
                    >
                      Oui
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 font-semibold text-zinc-200 cursor-pointer"
                    >
                      Non
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => {
                        if (!requireAccount()) return;
                        const now = new Date().toISOString();
                        setSkills(
                          upsertSkill(userId, {
                            ...skill,
                            id: `skill-dup-${Date.now()}`,
                            title: `${skill.title} (copie)`,
                            isActive: false,
                            createdAt: now,
                            updatedAt: now,
                          })
                        );
                      }}
                      className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-all cursor-pointer"
                      title="Dupliquer cette méthode"
                      aria-label="Dupliquer cette méthode"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(skill.id)}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-all cursor-pointer"
                      title="Supprimer la méthode"
                      aria-label="Supprimer la méthode"
                      id={`deleteSkill_${skill.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {filteredSkills.length === 0 && (
        <div className="text-center py-12 rounded-3xl border border-dashed border-white/15 bg-[#0d0e17]/50 p-8" id="skillsEmpty">
          <GraduationCap className="h-12 w-12 text-zinc-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white">
            {skills.length === 0 ? 'Tu n’as pas encore de méthode' : 'Aucune méthode ne correspond à ta recherche'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
            Clique sur « Créer une méthode » et décris ce que tu veux en une phrase.
          </p>
        </div>
      )}

      {/* DÉTAIL & TEST */}
      <AnimatePresence>
        {detailSkill && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl rounded-3xl border border-white/20 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
              id="skillDetailModal"
              role="dialog"
              aria-modal="true"
              aria-label={detailSkill.title}
            >
              <button
                onClick={closeDetail}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                aria-label="Fermer"
                id="closeSkillDetailBtn"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex items-start gap-4 pr-10">
                <span className="text-4xl">{detailSkill.icon}</span>
                <div className="space-y-1 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                      {(SKILL_CATEGORIES[detailSkill.category] || SKILL_CATEGORIES.general).label}
                    </span>
                    {detailSkill.isActive && (
                      <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 text-xs font-bold flex items-center gap-1">
                        <Check className="h-3 w-3" /> Cochée
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">{detailSkill.title}</h2>
                  <p className="text-sm text-zinc-300">{detailSkill.description}</p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#090a12] border border-white/10 p-4 space-y-2">
                <div className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Règles ({detailSkill.rules.length})</span>
                </div>
                {detailSkill.rules.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aucune règle.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-zinc-200">
                    {detailSkill.rules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold">•</span>
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl bg-[#090a12] border border-white/10 p-4 space-y-2">
                <div className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="h-4 w-4" />
                  <span>Étapes ({detailSkill.workflow.length})</span>
                </div>
                {detailSkill.workflow.length === 0 ? (
                  <p className="text-xs text-zinc-500">Aucune étape.</p>
                ) : (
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
                )}
              </div>

              {detailSkill.pitfallsToAvoid.length > 0 && (
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 space-y-2">
                  <div className="text-xs font-bold text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    <span>À éviter</span>
                  </div>
                  <ul className="space-y-1 text-xs text-rose-200">
                    {detailSkill.pitfallsToAvoid.map((pit, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span>•</span>
                        <span>{pit}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rounded-2xl bg-[#141624] border border-amber-500/30 p-5 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-2">
                    <Play className="h-4 w-4 text-amber-400" />
                    <span>Tester cette méthode sur une tâche</span>
                  </div>
                  <span className="text-[11px] text-zinc-400">Modèle : {internModelLabel(mainIntern)}</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Ex : « Relis ce texte : … »"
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
                        <span>En cours…</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Tester</span>
                      </>
                    )}
                  </button>
                </div>
                {testError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300" id="testSkillError">
                    {testError}
                  </div>
                )}
                {testResult && (
                  <div className="mt-3 rounded-xl bg-[#090a12] border border-white/10 p-3.5 text-xs text-zinc-200 max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                    {testResult}
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 -mx-1 flex items-center justify-between gap-3 flex-wrap bg-[#10121d]/95 px-1 pt-2 pb-1">
                <button
                  onClick={() => handleToggle(detailSkill.id)}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                    detailSkill.isActive
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                  id="detailToggleSkillBtn"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{detailSkill.isActive ? 'Décocher cette méthode' : 'Cocher cette méthode'}</span>
                </button>

                {onNavigateToChatWithPrompt && (
                  <button
                    onClick={() => {
                      onNavigateToChatWithPrompt(`${buildSingleSkillText(detailSkill)}\n\nTâche : `);
                      closeDetail();
                    }}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:brightness-110 cursor-pointer"
                    id="openSkillInChatBtn"
                  >
                    <span>Ouvrir dans le chat</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CRÉER UNE MÉTHODE */}
      <AnimatePresence>
        {isTeachModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-amber-500/40 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="teachNaturallyModal"
              role="dialog"
              aria-modal="true"
              aria-label="Créer une méthode"
            >
              <button
                onClick={() => setIsTeachModalOpen(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white">Créer une méthode</h2>
                  <p className="text-xs text-zinc-400">Décris en quelques phrases ce que l’IA doit faire et comment. Elle la met en forme.</p>
                </div>
              </div>
              <form onSubmit={handleTeachSubmit} className="space-y-4">
                <textarea
                  rows={5}
                  value={teachInput}
                  onChange={(e) => setTeachInput(e.target.value)}
                  placeholder="Ex : Quand je te donne une page de vente, vérifie le message principal, repère les 3 freins à l’achat et propose une accroche plus simple."
                  className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                  id="teachInput"
                  required
                />
                {teachError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300" id="teachError">
                    {teachError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setIsTeachModalOpen(false)} className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white">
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
                        <span>Création en cours…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>Créer la méthode</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* À PARTIR D'UN ÉCHANGE */}
      <AnimatePresence>
        {isExtractModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-violet-500/40 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="extractSkillModal"
              role="dialog"
              aria-modal="true"
              aria-label="Créer une méthode à partir d’un échange"
            >
              <button
                onClick={() => setIsExtractModalOpen(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/20 text-violet-400 border border-violet-500/40">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-xl font-extrabold text-white">Créer une méthode à partir d’un échange</h2>
                  <p className="text-xs text-zinc-400">Colle un échange où l’IA a très bien répondu : elle en tire une méthode réutilisable.</p>
                </div>
              </div>
              <form onSubmit={handleExtractSubmit} className="space-y-4">
                <textarea
                  rows={6}
                  value={extractSnippet}
                  onChange={(e) => setExtractSnippet(e.target.value)}
                  placeholder="Colle ici l’échange réussi…"
                  className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-violet-400 focus:outline-none"
                  id="extractInput"
                  required
                />
                {extractError && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300" id="extractError">
                    {extractError}
                  </div>
                )}
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button type="button" onClick={() => setIsExtractModalOpen(false)} className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white">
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
                        <span>Extraction en cours…</span>
                      </>
                    ) : (
                      <>
                        <Bot className="h-4 w-4" />
                        <span>Créer la méthode</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PARTAGER / IMPORTER */}
      <AnimatePresence>
        {isImportModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl rounded-3xl border border-white/20 bg-[#10121d] p-6 sm:p-8 text-white shadow-2xl space-y-5"
              id="importExportModal"
              role="dialog"
              aria-modal="true"
              aria-label="Partager ou importer des méthodes"
            >
              <button
                onClick={() => {
                  setIsImportModalOpen(false);
                  setImportNotice(null);
                }}
                className="absolute right-4 top-4 rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5" />
              </button>
              <div className="flex items-center justify-between gap-3 pr-10 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                    <Share2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">Partager ou importer</h2>
                    <p className="text-xs text-zinc-400">Copie tes méthodes pour les partager, ou colle celles d’une autre personne.</p>
                  </div>
                </div>
                <button
                  onClick={handleExportClick}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2 text-xs font-bold text-amber-300 transition-all cursor-pointer"
                  id="exportSkillsClipboardBtn"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Copier mes méthodes</span>
                </button>
              </div>

              <div className="space-y-2">
                <label htmlFor="importJsonInput" className="block text-xs font-semibold text-zinc-300">
                  Coller des méthodes à importer (elles arrivent décochées) :
                </label>
                <textarea
                  rows={7}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"skills": [ … ]}'
                  className="w-full rounded-2xl border border-white/15 bg-[#090a12] p-4 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none font-mono"
                  id="importJsonInput"
                />
              </div>

              {importNotice && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    importNotice.kind === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  }`}
                  id="importNotice"
                >
                  {importNotice.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => {
                    setIsImportModalOpen(false);
                    setImportNotice(null);
                  }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-white"
                >
                  Fermer
                </button>
                <button
                  onClick={handleImportSubmit}
                  disabled={!importJsonText.trim() || !canSave}
                  className="flex items-center gap-2 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 px-5 py-2.5 text-xs font-bold transition-all cursor-pointer"
                  id="submitImportSkillsBtn"
                >
                  <Upload className="h-4 w-4" />
                  <span>Importer</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
