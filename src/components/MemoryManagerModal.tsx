import React, { useEffect, useState } from 'react';
import { Brain, X, FolderOpen } from 'lucide-react';
import { ProjectMemoryModal } from './ProjectMemoryModal';
import { UserMemoryPanel } from './UserMemoryPanel';

interface MemoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Compte connecté : la mémoire est rangée par uid (aucun stockage global). */
  userId?: string | null;
}

/** Fenêtre « Ma mémoire » : même UI que dans l’Académie, plus l’accès à la mémoire projet. */
export const MemoryManagerModal: React.FC<MemoryManagerModalProps> = ({ isOpen, onClose, userId }) => {
  const [isProjectMemoryOpen, setIsProjectMemoryOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) setIsProjectMemoryOpen(false);
  }, [isOpen]);

  if (!isOpen) return null;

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
          <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 bg-[#111420]">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600/20 border border-purple-500/30 text-purple-300">
                <Brain className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Ma mémoire</h2>
                <p className="text-xs text-zinc-400">Faits retenus pour ce compte et ajoutés aux nouvelles conversations.</p>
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
                aria-label="Fermer la mémoire"
                className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div className="overflow-y-auto p-5">
            <UserMemoryPanel userId={userId ?? undefined} allowManualAdd />
          </div>
        </div>
      </div>
      <ProjectMemoryModal
        isOpen={isProjectMemoryOpen}
        onClose={() => setIsProjectMemoryOpen(false)}
        ownerId={userId ?? null}
      />
    </React.Fragment>
  );
};
