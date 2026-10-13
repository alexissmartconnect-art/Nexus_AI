import React, { useState } from 'react';
import { User as UserIcon, Plus, Trash2, Shield, Check, Lock, LogIn, Cloud, LogOut } from 'lucide-react';
import { User } from 'firebase/auth';
import { Profile } from '../types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profiles: Profile[];
  currentProfile: Profile;
  onSelectProfile: (profile: Profile) => void;
  onCreateProfile: (name: string, emoji: string) => void;
  onDeleteProfile: (id: string) => void;
  currentUser?: User | null;
  onOpenAuthModal?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  onClose,
  profiles,
  currentProfile,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  currentUser,
  onOpenAuthModal,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('🧑');

  if (!isOpen) return null;

  const handleCreate = () => {
    if (!newName.trim()) return;
    onCreateProfile(newName.trim(), newEmoji.trim() || '👤');
    setIsCreating(false);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12131f] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-violet-400" />
            <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
              Compte & Espaces de Travail
            </h3>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>

        {/* Cloud Account Status Section */}
        {onOpenAuthModal && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-3">
            {currentUser ? (
              <div className="flex items-center gap-2.5 overflow-hidden">
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={currentUser.displayName || ''}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full border border-violet-500/50 object-cover"
                  />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-600 font-bold text-white text-xs">
                    {currentUser.displayName?.[0]?.toUpperCase() ||
                      currentUser.email?.[0]?.toUpperCase() ||
                      'U'}
                  </div>
                )}
                <div className="overflow-hidden">
                  <div className="text-xs font-bold text-white truncate">
                    {currentUser.displayName || currentUser.email}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-emerald-400">
                    <Cloud className="h-3 w-3" />
                    <span>Cloud Firestore Synchro</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <Cloud className="h-4 w-4 text-zinc-500" />
                <span>Mode Invité (Local)</span>
              </div>
            )}

            <button
              onClick={() => {
                onClose();
                onOpenAuthModal();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-600/20 px-2.5 py-1 text-xs font-bold text-violet-300 hover:bg-violet-600/30 transition-all shrink-0"
              id="modalAuthActionBtn"
            >
              {currentUser ? (
                <>
                  <span>Gérer</span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Connexion / Compte</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Current profile info */}
        <div className="rounded-xl border border-violet-500/30 bg-violet-950/20 p-3.5 flex items-center gap-3">
          <div className="text-2xl">{currentProfile.emoji}</div>
          <div>
            <div className="font-bold text-white text-sm">
              {currentProfile.name}
            </div>
            <div className="text-xs text-violet-300">
              Espace actif • Données isolées
            </div>
          </div>
        </div>

        {/* Profiles list */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
            Changer d'espace ({profiles.length})
          </div>

          <div className="max-h-56 overflow-y-auto space-y-1">
            {profiles.map((p) => {
              const isCurrent = p.id === currentProfile.id;
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    onSelectProfile(p);
                    onClose();
                  }}
                  className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-all ${
                    isCurrent
                      ? 'border border-violet-500/50 bg-violet-600/20 text-white'
                      : 'border border-white/5 bg-white/[0.02] text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-base">{p.emoji}</span>
                    <span className="font-semibold">{p.name}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isCurrent && (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-400">
                        <Check className="h-3 w-3" />
                        <span>Actif</span>
                      </span>
                    )}
                    {profiles.length > 1 && !isCurrent && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteProfile(p.id);
                        }}
                        className="text-zinc-500 hover:text-red-400 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* New profile creator */}
        {isCreating ? (
          <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2 text-xs">
            <div className="font-bold text-white">Nouveau Profil</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newEmoji}
                onChange={(e) => setNewEmoji(e.target.value)}
                placeholder="Emoji"
                className="w-12 rounded-lg border border-white/15 bg-black/40 p-2 text-center text-sm"
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nom du profil (ex: Travail, Sandbox)..."
                className="flex-1 rounded-lg border border-white/15 bg-black/40 p-2 text-white"
              />
            </div>
            <div className="flex justify-end gap-1.5 pt-1">
              <button
                onClick={() => setIsCreating(false)}
                className="rounded-lg px-3 py-1 text-zinc-400 hover:text-white"
              >
                Annuler
              </button>
              <button
                onClick={handleCreate}
                disabled={!newName.trim()}
                className="rounded-lg bg-violet-600 px-3 py-1 font-bold text-white hover:bg-violet-500 disabled:opacity-40"
              >
                Créer
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setIsCreating(true)}
            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 py-2.5 text-xs text-zinc-400 hover:border-violet-500/50 hover:text-violet-200"
          >
            <Plus className="h-4 w-4" />
            <span>Créer un nouvel espace</span>
          </button>
        )}
      </div>
    </div>
  );
};
