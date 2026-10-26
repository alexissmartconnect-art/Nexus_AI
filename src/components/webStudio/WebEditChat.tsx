import React, { useEffect, useRef, useState } from 'react';
import { Send, Loader2, X, Settings2, Lightbulb } from 'lucide-react';
import type { WebChatMessage } from './webStudioTypes';
import type { VisualSelection } from '../../lib/visualInspectorTypes';
import { modelBadge } from '../../lib/webStudioFree';
import { WebAdvancedOptions, type RoleMode } from './WebAdvancedOptions';
import { BTN_ICON, FREE_BADGE, PAID_BADGE } from './webStudioUi';

export const EDIT_IDEAS: { label: string; prompt: string }[] = [
  { label: 'Mode sombre / clair', prompt: 'Ajoute un sélecteur de thème sombre / clair fonctionnel, avec une transition douce et la préférence enregistrée dans le navigateur.' },
  { label: 'Optimiser pour mobile', prompt: 'Optimise le site pour smartphone : menu burger, marges adaptées, typographie fluide.' },
  { label: 'Section tarifs', prompt: 'Ajoute une section Tarifs avec 3 offres (Starter, Pro, Entreprise) et un interrupteur Mensuel / Annuel.' },
  { label: 'Formulaire de contact', prompt: 'Ajoute un formulaire de contact avec validation des champs en direct et un message de confirmation.' },
  { label: 'Avis clients', prompt: 'Ajoute une grille de témoignages clients avec notes en étoiles.' },
  { label: 'Questions fréquentes', prompt: 'Ajoute une FAQ avec des accordéons animés en JavaScript pur.' },
  { label: 'Référencement (SEO)', prompt: 'Optimise le référencement : meta description, OpenGraph, Twitter Cards et données structurées JSON-LD.' },
  { label: 'Paiement Stripe', prompt: 'Ajoute des boutons de paiement Stripe Checkout sur les offres. Laisse un emplacement clairement indiqué pour mon lien de paiement Stripe.' },
  { label: 'Prise de rendez-vous', prompt: 'Ajoute une section de prise de rendez-vous qui intègre mon lien Calendly (emplacement clairement indiqué pour l’adresse).' },
];

interface Props {
  messages: WebChatMessage[];
  onSend: (text: string) => void;
  onCancel: () => void;
  busy: boolean;
  status: string;
  selection: VisualSelection | null;
  onClearSelection: () => void;
  model: string;
  onModelChange: (v: string) => void;
  role: RoleMode;
  onRoleChange: (v: RoleMode) => void;
  /** Texte à injecter dans le champ (ex. depuis l'aperçu). */
  draft: string;
  onDraftConsumed: () => void;
}

export const WebEditChat: React.FC<Props> = (p) => {
  const [text, setText] = useState('');
  const [showIdeas, setShowIdeas] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [p.messages, p.busy]);

  useEffect(() => {
    if (p.draft) {
      setText(p.draft);
      p.onDraftConsumed();
      areaRef.current?.focus();
    }
  }, [p.draft]);

  const send = () => {
    const t = text.trim();
    if (!t || p.busy) return;
    setText('');
    setShowIdeas(false);
    p.onSend(t);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col rounded-2xl border border-white/10 bg-[#0d101c]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <span className="text-xs font-semibold text-zinc-300">Modifier mon site</span>
        <button onClick={() => setShowOptions((v) => !v)} className={BTN_ICON} aria-label="Options" aria-expanded={showOptions} title="Options (modèle, façon de travailler)">
          <Settings2 className="h-4 w-4" />
        </button>
      </div>
      {showOptions && (
        <div className="border-b border-white/10 bg-black/20 p-3">
          <WebAdvancedOptions model={p.model} onModelChange={p.onModelChange} role={p.role} onRoleChange={p.onRoleChange} idPrefix="chat" />
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {p.messages.length === 0 && (
          <p className="rounded-xl border border-dashed border-white/10 p-3 text-xs text-zinc-400">
            Dis-moi ce que tu veux changer, par exemple « mets le titre en bleu » ou « ajoute une section tarifs ».
          </p>
        )}
        {p.messages.map((m) => {
          const badge = m.role === 'assistant' && m.modelUsed ? modelBadge(m.providerUsed, m.modelUsed) : null;
          return (
            <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-violet-600 text-white'
                    : m.role === 'system'
                    ? 'border border-red-500/30 bg-red-500/10 text-red-200'
                    : 'border border-white/10 bg-[#141726] text-zinc-100'
                }`}
              >
                {m.content}
                {m.modifiedFiles && m.modifiedFiles.length > 0 && (
                  <div className="mt-2 border-t border-white/10 pt-1.5 text-[10px] text-zinc-400">
                    {m.modifiedFiles.length} fichier{m.modifiedFiles.length > 1 ? 's' : ''} modifié{m.modifiedFiles.length > 1 ? 's' : ''} : {m.modifiedFiles.join(', ')}
                  </div>
                )}
                {badge && (
                  <div className="mt-1.5"><span className={badge.free ? FREE_BADGE : PAID_BADGE}>{badge.free ? 'Gratuit' : 'Payant'} · {badge.label}</span></div>
                )}
              </div>
            </div>
          );
        })}
        {p.busy && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white">
            <span className="flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />{p.status || 'Je modifie ton site…'}</span>
            <button onClick={p.onCancel} className="text-[11px] text-zinc-300 underline hover:text-white cursor-pointer">Annuler</button>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="space-y-2 border-t border-white/10 p-3">
        {p.selection && (
          <div className="flex items-center justify-between rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-[11px] text-violet-100">
            <span>Élément ciblé : <span className="font-mono">&lt;{p.selection.tagName.toLowerCase()}&gt;</span></span>
            <button onClick={p.onClearSelection} className="rounded p-0.5 hover:bg-white/10 cursor-pointer" aria-label="Retirer la cible"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
        {showIdeas && (
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {EDIT_IDEAS.map((i) => (
              <button key={i.label} onClick={() => { setText(i.prompt); setShowIdeas(false); areaRef.current?.focus(); }} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10 hover:text-white cursor-pointer">
                {i.label}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={areaRef}
            rows={2}
            value={text}
            disabled={p.busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Demande une modification…"
            aria-label="Demande une modification"
            className="w-full resize-none rounded-xl border border-white/15 bg-black/40 p-2.5 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
          />
          <div className="flex flex-col gap-1.5">
            <button onClick={() => setShowIdeas((v) => !v)} className={BTN_ICON} aria-label="Idées" aria-expanded={showIdeas} title="Idées de modifications"><Lightbulb className="h-4 w-4" /></button>
            <button onClick={send} disabled={!text.trim() || p.busy} className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white transition hover:bg-violet-500 disabled:opacity-40 cursor-pointer" aria-label="Envoyer">
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
