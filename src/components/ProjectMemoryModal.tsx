import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Download,
  FileText,
  FolderOpen,
  History,
  Lightbulb,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  getProjectMemory,
  normalizeProjectId,
  type ProjectMemoryEntryKind,
  type ProjectMemorySnapshot,
} from '../lib/projectMemory';

interface ProjectMemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  ownerId?: string | null;
}

const KIND_LABELS: Record<ProjectMemoryEntryKind, string> = {
  decision: 'Décision',
  error: 'Erreur / correction',
  progress: 'Progression',
  audit: 'Audit',
};

function dateLabel(value: string): string {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toLocaleString('fr-FR') : value;
}

export const ProjectMemoryModal: React.FC<ProjectMemoryModalProps> = ({ isOpen, onClose, ownerId }) => {
  const [activeProjectId, setActiveProjectId] = useState('default');
  const [projectIdDraft, setProjectIdDraft] = useState('default');
  const [activeTab, setActiveTab] = useState<'journal' | 'architecture'>('journal');
  const [snapshot, setSnapshot] = useState<ProjectMemorySnapshot | null>(null);
  const [projectNameDraft, setProjectNameDraft] = useState('Mon projet');
  const [architectureDraft, setArchitectureDraft] = useState('');
  const [kind, setKind] = useState<ProjectMemoryEntryKind>('progress');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryDetail, setEntryDetail] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [persistenceStatus, setPersistenceStatus] = useState<'local' | 'memory_only'>('local');

  const memory = useMemo(
    () => getProjectMemory(ownerId, activeProjectId),
    [ownerId, activeProjectId]
  );

  useEffect(() => {
    const refresh = () => {
      const next = memory.getSnapshot();
      setSnapshot(next);
      setPersistenceStatus(memory.persistenceStatus);
    };
    refresh();
    if (typeof window === 'undefined') return;
    const onProjectMemoryUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: string }>).detail;
      if (!detail?.projectId || normalizeProjectId(detail.projectId) === activeProjectId) refresh();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === memory.key) {
        memory.reload();
        refresh();
      }
    };
    window.addEventListener('nexus_project_memory_updated', onProjectMemoryUpdate);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('nexus_project_memory_updated', onProjectMemoryUpdate);
      window.removeEventListener('storage', onStorage);
    };
  }, [memory, activeProjectId]);

  useEffect(() => {
    if (!snapshot) return;
    setProjectNameDraft(snapshot.projectName);
    setArchitectureDraft(snapshot.architecture);
    setProjectIdDraft(snapshot.projectId);
  }, [snapshot?.projectId, snapshot?.projectName, snapshot?.architecture]);

  if (!isOpen) return null;

  const saveSnapshot = (next: ProjectMemorySnapshot, successMessage: string) => {
    setSnapshot(next);
    setPersistenceStatus(memory.persistenceStatus);
    setNotice(memory.persistenceStatus === 'local'
      ? successMessage
      : 'Modification conservée pour cette session, mais le stockage local est indisponible.');
  };

  const handleLoadProject = () => {
    const nextId = normalizeProjectId(projectIdDraft);
    setActiveProjectId(nextId);
    setProjectIdDraft(nextId);
    setNotice(`Espace « ${nextId} » ouvert. Les espaces sont isolés par compte et identifiant.`);
  };

  const handleSaveArchitecture = () => {
    memory.renameProject(projectNameDraft);
    const next = memory.setArchitecture(architectureDraft);
    saveSnapshot(next, 'Architecture enregistrée localement.');
  };

  const handleAddEntry = (event: React.FormEvent) => {
    event.preventDefault();
    if (!entryTitle.trim() || !entryDetail.trim()) {
      setNotice('Renseignez un titre et un détail avant d’ajouter une entrée.');
      return;
    }
    const next = memory.record({
      kind,
      title: entryTitle,
      detail: entryDetail,
      tags: [],
    });
    saveSnapshot(next, 'Entrée ajoutée à la mémoire locale du projet.');
    setEntryTitle('');
    setEntryDetail('');
  };

  const handleExport = () => {
    const contents = memory.exportMarkdown();
    const blob = new Blob([contents], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `memoire-${snapshot?.projectId || 'projet'}.md`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice('Export Markdown téléchargé. Vérifiez son contenu avant de le partager.');
  };

  const handleClear = () => {
    if (typeof window !== 'undefined' && !window.confirm('Effacer toutes les entrées du journal de ce projet ? L’architecture sera conservée.')) return;
    saveSnapshot(memory.clear(), 'Journal effacé. L’architecture du projet est conservée.');
  };

  const filteredEntries = (snapshot?.entries ?? []).filter((entry) => {
    const needle = search.trim().toLocaleLowerCase('fr-FR');
    return !needle || `${entry.title}\n${entry.detail}\n${entry.tags.join(' ')}`.toLocaleLowerCase('fr-FR').includes(needle);
  });

  const counts = {
    decision: snapshot?.entries.filter((entry) => entry.kind === 'decision').length ?? 0,
    error: snapshot?.entries.filter((entry) => entry.kind === 'error').length ?? 0,
    progress: snapshot?.entries.filter((entry) => entry.kind === 'progress').length ?? 0,
    audit: snapshot?.entries.filter((entry) => entry.kind === 'audit').length ?? 0,
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-3 backdrop-blur-md"
      onClick={onClose}
      role="presentation"
    >
      <section
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-emerald-400/20 bg-[#0b1015] text-white shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-memory-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#101820] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="project-memory-title" className="truncate text-base font-bold">Mémoire du projet</h2>
              <p className="text-xs text-zinc-400">{snapshot?.projectName || 'Mon projet'} · journal local et architecture documentée</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
              title="Télécharger l’architecture et le journal en Markdown"
            >
              <Download className="h-3.5 w-3.5" /> Exporter
            </button>
            <button onClick={onClose} aria-label="Fermer" className="rounded-lg border border-white/10 p-2 text-zinc-400 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-5 py-3">
          <label htmlFor="project-memory-id" className="text-xs font-medium text-zinc-400">Espace projet</label>
          <input
            id="project-memory-id"
            value={projectIdDraft}
            onChange={(event) => setProjectIdDraft(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') handleLoadProject(); }}
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white outline-none focus:border-emerald-400/50"
            aria-label="Identifiant de l’espace projet"
          />
          <button onClick={handleLoadProject} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
            Ouvrir
          </button>
          <div className="ml-auto flex items-center gap-1.5 text-[11px]">
            {persistenceStatus === 'local' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />}
            <span className={persistenceStatus === 'local' ? 'text-emerald-300' : 'text-amber-300'}>
              {persistenceStatus === 'local' ? 'Stockage local disponible' : 'Session uniquement — stockage local indisponible'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-white/5 bg-black/10 px-5 py-2.5">
          <button
            onClick={() => setActiveTab('journal')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${activeTab === 'journal' ? 'bg-emerald-500/15 text-emerald-200' : 'text-zinc-400 hover:bg-white/5'}`}
          >
            <History className="h-3.5 w-3.5" /> Journal & progression
          </button>
          <button
            onClick={() => setActiveTab('architecture')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${activeTab === 'architecture' ? 'bg-emerald-500/15 text-emerald-200' : 'text-zinc-400 hover:bg-white/5'}`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Architecture
          </button>
          <div className="ml-auto flex flex-wrap gap-2 text-[10px] text-zinc-400">
            <span className="rounded-full border border-white/10 px-2 py-1">{counts.decision} décisions</span>
            <span className="rounded-full border border-white/10 px-2 py-1">{counts.progress} progrès</span>
            <span className="rounded-full border border-white/10 px-2 py-1">{counts.error} erreurs</span>
            <span className="rounded-full border border-white/10 px-2 py-1">{counts.audit} audits</span>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {activeTab === 'architecture' ? (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100/90">
                Cette fiche est manuelle : Nexus ne lit pas encore automatiquement l’arborescence du dépôt. Ne collez pas de clés, mots de passe ou données personnelles sensibles.
              </div>
              <label className="block space-y-1.5 text-xs text-zinc-300">
                <span>Nom du projet</span>
                <input
                  value={projectNameDraft}
                  onChange={(event) => setProjectNameDraft(event.target.value)}
                  maxLength={200}
                  className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-400/50"
                />
              </label>
              <label className="block space-y-1.5 text-xs text-zinc-300">
                <span>Architecture, conventions et dépendances connues (Markdown)</span>
                <textarea
                  value={architectureDraft}
                  onChange={(event) => setArchitectureDraft(event.target.value)}
                  maxLength={20_000}
                  rows={14}
                  className="w-full resize-y rounded-lg border border-white/10 bg-black/30 p-3 font-mono text-xs leading-relaxed text-zinc-200 outline-none focus:border-emerald-400/50"
                />
              </label>
              <div className="flex justify-end">
                <button onClick={handleSaveArchitecture} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold hover:bg-emerald-500">
                  <Check className="h-4 w-4" /> Enregistrer l’architecture
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
              <form onSubmit={handleAddEntry} className="h-fit space-y-3 rounded-xl border border-white/10 bg-white/[0.025] p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Lightbulb className="h-4 w-4 text-amber-300" /> Ajouter un repère
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-400">Saisie manuelle uniquement. Aucun prompt ou fichier n’est enregistré automatiquement.</p>
                <label className="block space-y-1.5 text-xs text-zinc-300">
                  <span>Type</span>
                  <select value={kind} onChange={(event) => setKind(event.target.value as ProjectMemoryEntryKind)} className="w-full rounded-lg border border-white/10 bg-[#111821] px-3 py-2.5 text-xs text-white outline-none">
                    {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="block space-y-1.5 text-xs text-zinc-300">
                  <span>Titre</span>
                  <input value={entryTitle} onChange={(event) => setEntryTitle(event.target.value)} maxLength={200} className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-400/50" placeholder="Ex. Choix du stockage des sessions" />
                </label>
                <label className="block space-y-1.5 text-xs text-zinc-300">
                  <span>Détail</span>
                  <textarea value={entryDetail} onChange={(event) => setEntryDetail(event.target.value)} maxLength={4_000} rows={5} className="w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-xs leading-relaxed text-white outline-none focus:border-emerald-400/50" placeholder="Décision, cause d’erreur, avancement ou constat d’audit…" />
                </label>
                <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500">
                  <Plus className="h-4 w-4" /> Ajouter au journal
                </button>
              </form>

              <div className="min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-black/25 px-3 py-2">
                    <Search className="h-3.5 w-3.5 text-zinc-500" />
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher dans le journal…" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-600" />
                  </div>
                  <button onClick={handleClear} disabled={!snapshot?.entries.length} className="flex items-center gap-1.5 rounded-lg border border-rose-500/20 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/10 disabled:opacity-40">
                    <Trash2 className="h-3.5 w-3.5" /> Effacer le journal
                  </button>
                </div>
                <div className="space-y-2">
                  {filteredEntries.map((entry) => (
                    <article key={entry.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2 py-0.5 text-[10px] text-emerald-200">{KIND_LABELS[entry.kind]}</span>
                            <time className="text-[10px] text-zinc-500" dateTime={entry.timestamp}>{dateLabel(entry.timestamp)}</time>
                          </div>
                          <h3 className="break-words text-sm font-semibold text-white">{entry.title}</h3>
                          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300">{entry.detail}</p>
                          {entry.meta?.files && entry.meta.files.length > 0 && <p className="break-words text-[10px] text-zinc-500">Fichiers : {entry.meta.files.join(', ')}</p>}
                        </div>
                        <button onClick={() => saveSnapshot(memory.deleteEntry(entry.id), 'Entrée supprimée.')} aria-label={`Supprimer ${entry.title}`} className="shrink-0 rounded-md p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-300">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                  {filteredEntries.length === 0 && (
                    <div className="rounded-xl border border-dashed border-white/10 py-12 text-center text-xs text-zinc-500">
                      <FileText className="mx-auto mb-2 h-5 w-5 opacity-50" />
                      {snapshot?.entries.length ? 'Aucune entrée ne correspond à la recherche.' : 'Aucun repère enregistré pour ce projet.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-start justify-between gap-2 border-t border-white/10 bg-black/20 px-5 py-3 text-[11px] text-zinc-400">
          <div className="flex max-w-3xl items-start gap-2 leading-relaxed">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>Stockage local non chiffré, non synchronisé au cloud. N’y enregistrez pas de secrets ; l’export Markdown est à vérifier avant partage.</span>
          </div>
          <div className="flex items-center gap-3">
            {notice && <span role="status" className="max-w-sm text-emerald-300">{notice}</span>}
            <button onClick={onClose} className="rounded-lg bg-white/10 px-3 py-1.5 font-medium text-zinc-200 hover:bg-white/15">Fermer</button>
          </div>
        </footer>
      </section>
    </div>
  );
};
