import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, Copy, FileDown, FilePlus2, NotebookPen, RotateCcw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { NoteItem } from '../../types';
import { pickRecentNotes } from '../../lib/chatShortcuts';

export type CopyState = 'idle' | 'ok' | 'failed';

interface MessageActionsProps {
  copyState: CopyState;
  onCopy: () => void;
  /** Absent : le bouton « note » n'est pas affiché. */
  notes?: NoteItem[];
  onAddToNote?: (target: { noteId?: string }) => void;
  /** Présent seulement sous une réponse réussie : ouvre la mini-fiche « Ajouter comme skill ». */
  onAddSkill?: () => void;
  isSpeaking: boolean;
  speakLabel: string;
  onSpeak: () => void;
  onPdf: () => void;
  onTelemetry: () => void;
  onRegenerate: () => void;
}

const BTN =
  'inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100 active:scale-95 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/60';

/**
 * Raccourcis discrets sous une réponse de l'IA : icônes compactes, toujours visibles
 * (pas de survol requis, donc utilisables au toucher), info-bulles en français.
 */
export const MessageActions: React.FC<MessageActionsProps> = ({
  copyState,
  onCopy,
  notes,
  onAddToNote,
  onAddSkill,
  isSpeaking,
  speakLabel,
  onSpeak,
  onPdf,
  onTelemetry,
  onRegenerate,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const recent = pickRecentNotes(notes || [], 4);

  return (
    <div className="flex items-center gap-0.5 px-1 pt-0.5" data-testid="message-actions">
      <button
        type="button"
        onClick={onCopy}
        className={`${BTN} ${copyState === 'ok' ? 'text-emerald-400' : ''} ${copyState === 'failed' ? 'text-rose-400' : ''} w-auto px-1.5 gap-1`}
        title="Copier la réponse (Alt+Maj+C copie la dernière)"
        aria-label="Copier la réponse"
      >
        {copyState === 'ok' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copyState === 'ok' && <span className="text-xs font-semibold">Copié</span>}
        {copyState === 'failed' && <span className="text-xs font-semibold">Copie impossible</span>}
      </button>

      {onAddToNote && (
        <div className="relative" ref={wrapRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={`${BTN} ${menuOpen ? 'bg-white/10 text-violet-300' : ''}`}
            title="Envoyer vers une note (Alt+Maj+N l'envoie dans une nouvelle note)"
            aria-label="Envoyer vers une note"
          >
            <NotebookPen className="h-3.5 w-3.5" />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute left-0 bottom-full z-30 mb-1 w-64 max-w-[80vw] rounded-xl border border-white/15 bg-[#12131f] p-1 shadow-xl shadow-black/50"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onAddToNote({});
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-violet-200 hover:bg-white/10"
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                Nouvelle note
              </button>
              {recent.length > 0 && (
                <div className="mt-1 border-t border-white/10 pt-1">
                  <div className="px-2.5 pb-0.5 text-[10px] uppercase tracking-wide text-zinc-500">Ajouter à…</div>
                  {recent.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onAddToNote({ noteId: n.id });
                      }}
                      className="block w-full truncate rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-white/10"
                      title={n.title || 'Sans titre'}
                    >
                      {n.title || 'Sans titre'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {onAddSkill && (
        <button
          type="button"
          onClick={onAddSkill}
          className={`${BTN} w-auto gap-1 px-1.5`}
          title="Garder ce qui a marché : ajouter cette demande à ta boîte à skills"
          aria-label="Ajouter comme skill"
          data-testid="add-skill-button"
        >
          <BookmarkPlus className="h-3.5 w-3.5" />
          <span className="hidden text-xs font-semibold sm:inline">Skill</span>
        </button>
      )}

      <button
        type="button"
        onClick={onSpeak}
        className={`${BTN} ${isSpeaking ? 'bg-cyan-500/20 text-cyan-300 animate-pulse' : ''}`}
        title={isSpeaking ? 'Arrêter la lecture' : `Écouter la réponse (${speakLabel})`}
        aria-label={isSpeaking ? 'Arrêter la lecture' : 'Écouter la réponse'}
      >
        {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>
      <button type="button" onClick={onPdf} className={BTN} title="Exporter cette réponse en PDF" aria-label="Exporter en PDF">
        <FileDown className="h-3.5 w-3.5" />
      </button>
      <button type="button" onClick={onRegenerate} className={BTN} title="Régénérer cette réponse" aria-label="Régénérer la réponse">
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onTelemetry}
        className={BTN}
        title="Voir comment cette réponse a été protégée (anonymat)"
        aria-label="Voir la protection de cette réponse"
      >
        <ShieldCheck className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
