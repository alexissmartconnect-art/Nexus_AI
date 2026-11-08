import { accountCreation, useCreationDraft } from '../../hooks/useCreationDraft';
import React, { useEffect, useRef, useState } from 'react';
import type { ApiKeyRecord } from '../../types';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import {
  H3_DIALOGUE_LANGUAGES, H3_SECTIONS, H3_STORY_SYSTEM, emptyH3Sections, formatH3Sections, prefillH3FromStory, type H3Sections,
} from '../../lib/h3StoryPrefill';

const field = 'w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-violet-500/50';

/** Histoire → cases de l'éditeur MiniMax Hailuo H3, remplies automatiquement et modifiables. */
function H3StoryPrefillPanelInner({ apiKeys = [] }: { apiKeys?: ApiKeyRecord[] }) {
  const [idea, setIdea] = useCreationDraft('h3-idea', '');
  const [story, setStory, storageError] = useCreationDraft('h3-story', '');
  const [sections, setSections] = useCreationDraft<H3Sections>('h3-sections', emptyH3Sections());
  const [filled, setFilled] = useCreationDraft('h3-filled', false);
  const [busy, setBusy] = useState<'' | 'story' | 'fill'>('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [showTech, setShowTech] = useState(true);
  const [language, setLanguage] = useCreationDraft<string>('h3-language', 'French');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const fill = async (text: string) => {
    setBusy('fill'); setError(''); setWarnings([]);
    const c = new AbortController(); abort.current = c;
    try {
      const r = await prefillH3FromStory({ llm: makeClientLlm(apiKeys), models: modelChain(''), story: text, language, signal: c.signal });
      setSections(r.sections); setWarnings(r.warnings); setFilled(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Remplissage impossible.'); }
    finally { setBusy(''); }
  };

  const writeStory = async () => {
    setBusy('story'); setError('');
    const c = new AbortController(); abort.current = c;
    try {
      const llm = makeClientLlm(apiKeys);
      let text = '';
      for (const model of modelChain('')) {
        try { text = (await llm({ model, system: H3_STORY_SYSTEM, user: idea, signal: c.signal })).trim(); if (text) break; } catch { /* modèle suivant */ }
      }
      if (!text) throw new Error('Aucun modèle gratuit n’a pu écrire l’histoire. Réessaie ou colle ton histoire.');
      setStory(text);
      await fill(text); // l'histoire est prête : on remplit toutes les cases tout de suite
    } catch (e) { setError(e instanceof Error ? e.message : 'Écriture impossible.'); setBusy(''); }
  };

  const copy = async (key: string, value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(key); setTimeout(() => setCopied(''), 2000); }
    catch { setError('Copie refusée par le navigateur : sélectionne le texte et copie-le.'); }
  };

  return (
    <section data-testid="h3-prefill-panel" className="space-y-3 text-xs">
      <p className="text-zinc-400">1. Écris une idée (ou colle ton histoire). 2. Les cases Hailuo H3 se remplissent toutes seules. 3. Corrige si besoin, puis copie chaque case dans Hailuo.</p>
      <label className="block space-y-1"><span className="font-semibold text-zinc-300">Ton idée</span>
        <textarea data-testid="h3-idea" rows={2} value={idea} onChange={(e) => setIdea(e.target.value)} className={`${field} resize-y`}
          placeholder="Ex : Kwark essaie de cuisiner une omelette et met le feu à la cuisine" />
      </label>
      <button type="button" disabled={!!busy || !idea.trim()} onClick={writeStory}
        className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
        {busy === 'story' ? 'Écriture de l’histoire…' : 'Écrire l’histoire et remplir les cases (gratuit)'}
      </button>
      <label className="block space-y-1"><span className="font-semibold text-zinc-300">L’histoire</span>
        <textarea data-testid="h3-story" rows={6} value={story} onChange={(e) => setStory(e.target.value)} className={`${field} resize-y`}
          placeholder="L’histoire générée s’affiche ici. Tu peux aussi coller la tienne." />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="h3-refill" disabled={!!busy || !story.trim()} onClick={() => fill(story)}
          className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
          {busy === 'fill' ? 'Remplissage des cases…' : filled ? 'Re-remplir depuis l’histoire' : 'Remplir les cases depuis l’histoire'}
        </button>
        {filled && <button type="button" onClick={() => copy('all', formatH3Sections(sections))} className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">{copied === 'all' ? 'Copié' : 'Copier le prompt complet'}</button>}
        <label className="flex items-center gap-1.5 text-zinc-300">Langue des dialogues
          <select data-testid="h3-language" value={language} onChange={(e) => setLanguage(e.target.value)} className={`${field} w-auto`}>
            {H3_DIALOGUE_LANGUAGES.map((l) => <option key={l} value={l}>{({ French: 'Français', English: 'Anglais', Spanish: 'Espagnol', Italian: 'Italien', German: 'Allemand', Portuguese: 'Portugais', Chinese: 'Chinois', Japanese: 'Japonais' } as Record<string, string>)[l]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-zinc-400"><input type="checkbox" checked={showTech} onChange={(e) => setShowTech(e.target.checked)} />Afficher les noms Hailuo</label>
        {busy && <button type="button" onClick={() => abort.current?.abort()} className="text-zinc-400 underline cursor-pointer">Annuler</button>}
      </div>
      {(error || storageError) && <p role="alert" className="text-red-400">{error || storageError}</p>}
      {busy === 'fill' && <p role="status" className="text-violet-300">Lecture de l’histoire et remplissage des 6 cases…</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {H3_SECTIONS.map((s, i) => (
          <div key={s.key} className="space-y-1 rounded-xl border border-white/10 bg-black/20 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-zinc-200">{i + 1}. {s.label}{showTech && <span className="ml-1 font-mono font-normal text-zinc-500">({s.key})</span>}</span>
              <button type="button" disabled={!sections[s.key].trim()} onClick={() => copy(s.key, sections[s.key])} className="text-[11px] text-zinc-400 underline disabled:opacity-40 cursor-pointer">{copied === s.key ? 'Copié' : 'Copier'}</button>
            </div>
            <p className="text-[11px] text-zinc-500">{s.help}</p>
            <textarea data-testid={`h3-${s.key}`} rows={4} value={sections[s.key]} onChange={(e) => setSections((p) => ({ ...p, [s.key]: e.target.value }))} className={`${field} resize-y`} />
          </div>
        ))}
      </div>
      {filled && <label className="block space-y-1"><span className="font-semibold text-zinc-300">Prompt complet (à coller tel quel dans H3)</span>
        <textarea data-testid="h3-full-prompt" readOnly rows={12} value={formatH3Sections(sections)} className={`${field} font-mono resize-y`} />
      </label>}
      {warnings.length > 0 && <ul className="space-y-0.5 text-amber-300">{warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>}
    </section>
  );
}

export const H3StoryPrefillPanel = accountCreation(H3StoryPrefillPanelInner);
