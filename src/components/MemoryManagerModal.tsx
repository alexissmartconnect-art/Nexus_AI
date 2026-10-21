import React, { useState, useEffect } from 'react';
import { auth, saveUserDataToCloud, loadUserDataFromCloud } from '../lib/firebase';
import {
  Brain,
  X,
  Plus,
  Trash2,
  Search,
  CheckCircle2,
  Sparkles,
  Download,
  Upload,
  Layers,
  Tag,
  Calendar,
  Lock,
  FolderOpen,
} from 'lucide-react';
import { ProjectMemoryModal } from './ProjectMemoryModal';

export interface MemoryItem {
  id: string;
  category: 'preference' | 'project' | 'convention' | 'identity';
  content: string;
  created: string;
  isActive: boolean;
}

const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    id: 'mem_1',
    category: 'identity',
    content: 'Prénom : Alexis. Fondateur et architecte technique de projets digitaux et automatisation IA.',
    created: '2026-08-30',
    isActive: true,
  },
  {
    category: 'convention',
    id: 'mem_2',
    content: 'Style de code : Préférer TypeScript strict, React moderne (hooks), Tailwind CSS pour le style et gestion d’erreurs explicite.',
    created: '2026-08-30',
    isActive: true,
  },
  {
    category: 'preference',
    id: 'mem_3',
    content: 'Langue de réponse : Français professionnel, direct, sans verbiage superflu ni jargon marketing.',
    created: '2026-08-30',
    isActive: true,
  },
  {
    category: 'project',
    id: 'mem_4',
    content: 'Plateforme active : Cockpit Multi-IA Pro avec architecture unifiée compatible LibreChat et serveurs MCP.',
    created: '2026-08-30',
    isActive: true,
  },
];

interface MemoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdateMemories?: (memories: MemoryItem[]) => void;
}

export const MemoryManagerModal: React.FC<MemoryManagerModalProps> = ({
  isOpen,
  onClose,
  onUpdateMemories,
}) => {
  const [hasLoadedCloud, setHasLoadedCloud] = useState(false);
  const [isProjectMemoryOpen, setIsProjectMemoryOpen] = useState(false);
  const [memories, setMemories] = useState<MemoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('cockpit_persistent_memories');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return DEFAULT_MEMORIES;
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<
    'preference' | 'project' | 'convention' | 'identity'
  >('preference');

  useEffect(() => {
    const loadCloud = async () => {
      if (auth.currentUser) {
        try {
          const cloudData = await loadUserDataFromCloud(auth.currentUser.uid);
          if (cloudData && cloudData.memories) {
            setMemories(cloudData.memories);
          }
        } catch (error) {}
      }
      setHasLoadedCloud(true);
    };
    loadCloud();
  }, []);

  useEffect(() => {
    if (!isOpen) setIsProjectMemoryOpen(false);
  }, [isOpen]);

  useEffect(() => {
    localStorage.setItem('cockpit_persistent_memories', JSON.stringify(memories));
    if (hasLoadedCloud && auth.currentUser) {
      saveUserDataToCloud(auth.currentUser.uid, { memories }).catch(() => {});
    }
    if (onUpdateMemories) onUpdateMemories(memories);
  }, [memories, onUpdateMemories, hasLoadedCloud]);

  if (!isOpen) return null;

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;

    const item: MemoryItem = {
      id: `mem_${Date.now()}`,
      category: newCategory,
      content: newContent.trim(),
      created: new Date().toISOString().split('T')[0],
      isActive: true,
    };

    setMemories((prev) => [item, ...prev]);
    setNewContent('');
  };

  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const toggleMemoryActive = (id: string) => {
    setMemories((prev) =>
      prev.map((m) => (m.id === id ? { ...m, isActive: !m.isActive } : m))
    );
  };

  const filtered = memories.filter(
    (m) =>
      m.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <React.Fragment>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0d0f17] shadow-2xl shadow-black/90"
        onClick={(e) => e.stopPropagation()}
        id="memoryManagerModal"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#111420]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-300">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">
                  Mémoire de profil
                </h2>
                <span className="rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                  {memories.filter((m) => m.isActive).length} souvenirs actifs
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Repères de profil modifiables ; ils ne sont pas automatiquement injectés dans toutes les conversations.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => setIsProjectMemoryOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
            >
              <FolderOpen className="h-4 w-4" /> Mémoire projet
            </button>
            <button
              onClick={onClose}
              aria-label="Fermer la mémoire de profil"
              className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Add Memory Form */}
        <form
          onSubmit={handleAddMemory}
          className="border-b border-white/10 bg-white/[0.02] p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
        >
          <select
            value={newCategory}
            onChange={(e: any) => setNewCategory(e.target.value)}
            className="rounded-xl border border-white/10 bg-[#121420] px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-purple-500"
          >
            <option value="identity">👤 Identité & Rôle</option>
            <option value="preference">⚙️ Préférence de ton</option>
            <option value="convention">💻 Convention de code</option>
            <option value="project">📁 Contexte de projet</option>
          </select>

          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Ex : Je préfère les réponses avec des exemples complets..."
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
          />

          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-purple-500/20 transition-all shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Mémoriser</span>
          </button>
        </form>

        {/* Search Bar */}
        <div className="border-b border-white/5 px-6 py-2.5 flex items-center gap-2 bg-[#090b11]">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher dans les souvenirs enregistrés..."
            className="w-full bg-transparent text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none"
          />
        </div>

        {/* Memories List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-all ${
                item.isActive
                  ? 'border-purple-500/30 bg-purple-950/15'
                  : 'border-white/5 bg-white/[0.01] opacity-60'
              }`}
            >
              <div className="flex items-start gap-3">
                <button
                  onClick={() => toggleMemoryActive(item.id)}
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    item.isActive
                      ? 'border-purple-500 bg-purple-600 text-white'
                      : 'border-zinc-700 bg-transparent'
                  }`}
                  title={item.isActive ? 'Actif dans le contexte' : 'Désactivé'}
                >
                  {item.isActive && <CheckCircle2 className="h-3 w-3" />}
                </button>

                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white/5 border border-white/10 px-1.5 py-0.5 text-[10px] font-mono text-purple-300 capitalize">
                      {item.category}
                    </span>
                    <span className="text-[10px] text-zinc-500">{item.created}</span>
                  </div>
                  <p className="text-xs text-zinc-200 leading-relaxed font-sans">
                    {item.content}
                  </p>
                </div>
              </div>

              <button
                onClick={() => handleDeleteMemory(item.id)}
                className="text-zinc-600 hover:text-rose-400 p-1 transition-colors"
                title="Supprimer ce souvenir"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}

          {filtered.length === 0 && (
            <div className="text-center py-12 text-zinc-500 text-xs">
              Aucun souvenir trouvé pour cette recherche.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3 bg-[#0a0b12] text-xs text-zinc-500">
          <span>{memories.length} repères • Stockage local non chiffré{auth.currentUser ? ' • synchronisation cloud tentée' : ''}</span>
          <button
            onClick={onClose}
            className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 text-zinc-200 transition-colors font-medium"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
    <ProjectMemoryModal
      isOpen={isProjectMemoryOpen}
      onClose={() => setIsProjectMemoryOpen(false)}
      ownerId={auth.currentUser?.uid ?? null}
    />
    </React.Fragment>
  );
};
