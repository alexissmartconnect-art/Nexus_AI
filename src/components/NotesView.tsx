import React, { useState } from 'react';
import { NOTES_MODEL_OPTIONS, NOTES_EMPTY_RESULT_MESSAGE, describeNotesAiError } from '../lib/notesAi';
import {
  BookMarked,
  Plus,
  Trash2,
  Sparkles,
  Download,
  Copy,
  Check,
  RefreshCw,
  Clock,
  Eye,
  Edit3,
  Bot,
  FileText,
} from 'lucide-react';
import { NoteItem, ApiKeyRecord } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';
import { generateStyledDocumentPDF } from '../lib/pdfGenerator';

interface NotesViewProps {
  notes: NoteItem[];
  onSaveNotes: (notes: NoteItem[]) => void;
  apiKeys?: ApiKeyRecord[];
}

export const NotesView: React.FC<NotesViewProps> = ({ notes, onSaveNotes, apiKeys = [] }) => {
  const [activeNoteId, setActiveNoteId] = useState<string>(
    notes[0]?.id || 'n1'
  );
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [previewMode, setPreviewMode] = useState<'edit' | 'preview'>('edit');
  const [selectedModel, setSelectedModel] = useState<string>('auto');

  const activeNote = notes.find((n) => n.id === activeNoteId) || notes[0];

  const handleCreateNote = () => {
    const newNote: NoteItem = {
      id: `note_${Date.now()}`,
      title: 'Nouvelle Note',
      content: '# Titre de la Note\n\nÉcrivez vos idées, snippets ou brouillons ici...',
      updated: Date.now(),
    };
    const updated = [newNote, ...notes];
    onSaveNotes(updated);
    setActiveNoteId(newNote.id);
  };

  const handleUpdateTitle = (title: string) => {
    if (!activeNote) return;
    const updated = notes.map((n) =>
      n.id === activeNote.id ? { ...n, title, updated: Date.now() } : n
    );
    onSaveNotes(updated);
  };

  const handleUpdateContent = (content: string) => {
    if (!activeNote) return;
    const updated = notes.map((n) =>
      n.id === activeNote.id ? { ...n, content, updated: Date.now() } : n
    );
    onSaveNotes(updated);
  };

  const handleDeleteNote = (id: string) => {
    if (notes.length <= 1) return;
    const updated = notes.filter((n) => n.id !== id);
    onSaveNotes(updated);
    if (activeNoteId === id) {
      setActiveNoteId(updated[0]?.id || '');
    }
  };

  const handleAiAction = async (
    promptInstruction: string,
    actionName: string
  ) => {
    if (!activeNote?.content || isAiProcessing) return;
    setIsAiProcessing(true);
    setAiError(null);

    try {
      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'msg-note',
            role: 'user',
            content: `${promptInstruction} pour le texte suivant :\n\n"${activeNote.content}"\n\nRetourne uniquement le texte formaté en markdown sans balises de code superflues.`,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel,
        apiKeys,
        systemInstruction: 'Tu es un assistant de prise de notes et synthèse de niveau supérieur. Rédige de manière percutante et claire.',
      });

      if (result.text?.trim()) {
        handleUpdateContent(`${activeNote.content}\n\n---\n### 🤖 Résultat : ${actionName} (${selectedModel})\n\n${result.text}`);
      } else {
        setAiError(NOTES_EMPTY_RESULT_MESSAGE);
      }
    } catch (err) {
      console.error('Erreur Notes AI Assist:', err);
      setAiError(describeNotesAiError(err));
    } finally {
      setIsAiProcessing(false);
    }
  };

  const handleExportNote = () => {
    if (!activeNote) return;
    const blob = new Blob([activeNote.content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeNote.title.replace(/[^a-z0-9]/gi, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPDF = () => {
    if (!activeNote) return;
    generateStyledDocumentPDF(
      activeNote.title || 'Note de Synthèse',
      activeNote.content || 'Note vide',
      'light'
    );
  };

  const wordCount = activeNote?.content.trim()
    ? activeNote.content.trim().split(/\s+/).length
    : 0;

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="notesContainer">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5 text-xl font-bold text-white font-['Plus_Jakarta_Sans']">
            <BookMarked className="h-6 w-6 text-violet-400" />
            <span>Bloc-notes & Connaissances avec IA Assist</span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            Éditeur Markdown instantané avec sauvegarde locale automatique et commandes d'enrichissement par l'IA.
          </p>
        </div>

        <button
          onClick={handleCreateNote}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Nouvelle Note</span>
        </button>
      </div>

      {/* Editor & Sidebar Layout */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 min-h-[550px]">
        {/* Notes List Sidebar */}
        <div className="md:col-span-4 rounded-2xl border border-white/10 bg-[#0f111c]/90 p-3 shadow-xl flex flex-col space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-2 py-1">
            Vos Notes ({notes.length})
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {notes.map((note) => {
              const isSelected = note.id === activeNoteId;
              return (
                <div
                  key={note.id}
                  onClick={() => setActiveNoteId(note.id)}
                  className={`group flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-xs transition-all ${
                    isSelected
                      ? 'border border-violet-500/40 bg-violet-600/15 text-white'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                  }`}
                >
                  <div className="flex-1 min-w-0 pr-2">
                    <div className="truncate font-semibold text-zinc-200">
                      {note.title || 'Sans titre'}
                    </div>
                    <div className="text-[10px] text-zinc-500 flex items-center gap-1 mt-0.5">
                      <Clock className="h-3 w-3" />
                      <span>
                        {new Date(note.updated).toLocaleDateString('fr-FR')}
                      </span>
                    </div>
                  </div>

                  {notes.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteNote(note.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Note Editor Area */}
        <div className="md:col-span-8 rounded-2xl border border-white/10 bg-[#0c0d14]/90 p-5 shadow-2xl flex flex-col space-y-4">
          {activeNote ? (
            <>
              {/* Note Title & AI Tools */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                <input
                  type="text"
                  value={activeNote.title}
                  onChange={(e) => handleUpdateTitle(e.target.value)}
                  className="bg-transparent text-lg font-bold text-white focus:outline-none flex-1 font-['Plus_Jakarta_Sans']"
                  placeholder="Titre de la note..."
                />

                <div className="flex items-center gap-1.5">
                  <div className="flex rounded-lg border border-white/10 bg-black/40 p-0.5 text-xs">
                    <button
                      onClick={() => setPreviewMode('edit')}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
                        previewMode === 'edit'
                          ? 'bg-violet-600 text-white font-medium'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>Éditer</span>
                    </button>
                    <button
                      onClick={() => setPreviewMode('preview')}
                      className={`flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
                        previewMode === 'preview'
                          ? 'bg-violet-600 text-white font-medium'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      <span>Aperçu</span>
                    </button>
                  </div>

                  <button
                    onClick={handleExportNote}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
                    title="Exporter en fichier Markdown (.md)"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>MD</span>
                  </button>

                  <button
                    onClick={handleExportPDF}
                    className="flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1.5 text-xs font-semibold text-red-300 hover:text-white transition-colors cursor-pointer shadow-xs"
                    title="Exporter au format PDF professionnel"
                  >
                    <FileText className="h-3.5 w-3.5 text-red-400" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              {/* AI Quick Transform Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-violet-300 flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>IA Assist :</span>
                  </span>

                  <button
                    onClick={() =>
                      handleAiAction(
                        'Améliore la structure, le style et la clarté de ces notes',
                        'Amélioration de Structure'
                      )
                    }
                    disabled={isAiProcessing}
                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-zinc-300 hover:border-violet-500/40 hover:bg-violet-500/10 hover:text-violet-200 transition-colors"
                  >
                    ✨ Structurer & Clarifier
                  </button>

                  <button
                    onClick={() =>
                      handleAiAction(
                        'Extrais une liste d’actions clés prioritaires (Action Items avec cases à cocher)',
                        'Plan d’Action'
                      )
                    }
                    disabled={isAiProcessing}
                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-zinc-300 hover:border-cyan-500/40 hover:bg-cyan-500/10 hover:text-cyan-200 transition-colors"
                  >
                    📌 Extraire Plan d'Action
                  </button>

                  <button
                    onClick={() =>
                      handleAiAction(
                        'Résume ces notes en 3 points stratégiques percutants',
                        'Synthèse 3 Points'
                      )
                    }
                    disabled={isAiProcessing}
                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-zinc-300 hover:border-emerald-500/40 hover:bg-emerald-500/10 hover:text-emerald-200 transition-colors"
                  >
                    🔍 Résumer en 3 points
                  </button>

                  {isAiProcessing && (
                    <span className="flex items-center gap-1 text-xs text-violet-300 font-mono">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Traitement...</span>
                    </span>
                  )}
                </div>

                {/* Model Selector Pill */}
                <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-xs text-zinc-300">
                  <Bot className="h-3 w-3 text-violet-400" />
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="bg-transparent font-medium text-white focus:outline-none cursor-pointer text-[11px]"
                  >
                    {NOTES_MODEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value} className="bg-[#121422] text-white">{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {aiError && (
                <div role="alert" data-testid="notes-ai-error" className="flex items-start justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                  <span>{aiError}</span>
                  <button type="button" onClick={() => setAiError(null)} className="shrink-0 text-red-300 hover:text-white" aria-label="Fermer le message d'erreur">✕</button>
                </div>
              )}

              {/* Textarea or Markdown Preview */}
              <div className="flex-1 relative min-h-[360px]">
                {previewMode === 'edit' ? (
                  <textarea
                    value={activeNote.content}
                    onChange={(e) => handleUpdateContent(e.target.value)}
                    className="h-full min-h-[360px] w-full resize-none rounded-xl border border-white/10 bg-black/40 p-4 text-xs sm:text-sm font-mono leading-relaxed text-zinc-200 focus:border-violet-500 focus:outline-none"
                    placeholder="Écrivez en Markdown..."
                  />
                ) : (
                  <div className="h-full min-h-[360px] w-full overflow-y-auto rounded-xl border border-white/10 bg-black/20 p-5 text-zinc-200">
                    <MarkdownRenderer content={activeNote.content} />
                  </div>
                )}
              </div>

              {/* Footer Meta */}
              <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1">
                <span>{wordCount} mots</span>
                <span>
                  Modifié le{' '}
                  {new Date(activeNote.updated).toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Sélectionnez ou créez une note pour commencer.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
