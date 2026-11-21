import { accountCreation, useCreationDraft } from '../../hooks/useCreationDraft';
import React, { useEffect, useRef, useState } from 'react';
import type { ApiKeyRecord, PromptItem } from '../../types';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import {
  H3_DIALOGUE_LANGUAGES, H3_SECTIONS, H3_STORY_SYSTEM, emptyH3Sections, formatH3Sections, prefillH3FromStory, type H3Sections,
} from '../../lib/h3StoryPrefill';
import { generateStoryWindows, type StoryWindowsResult } from '../../lib/storyToWindows';
import { windowsToMaestroSpec } from '../../lib/windowsToMaestro';
import { takeVideoChainPrefill } from '../../lib/videoChainPrefill';
import { VideoChainIndicator } from './VideoChainIndicator';
import {
  MAESTRO_H3_DURATION_OPTIONS,
  MAESTRO_H3_MAX_CHARACTERS,
  MAESTRO_H3_SETTINGS_NOTE,
  canRedescribeAppearance,
  describeMaestroH3Appearance,
  composeMaestroH3Prompt,
  emptyMaestroH3Prompt,
  newMaestroH3RosterCharacter,
  prefillMaestroH3FromStory,
  shouldAutoDescribeAppearance,
  type MaestroH3RosterCharacter,
} from '../../lib/maestroH3Prompt';
import { readReferenceImage } from '../../lib/readReferenceImage';

const field = 'w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-violet-500/50';

type RosterDraft = Omit<MaestroH3RosterCharacter, 'hasPicture'>;

function defaultRoster(): RosterDraft[] {
  return [newMaestroH3RosterCharacter('c1')];
}

function normalizeRoster(raw: RosterDraft[] | undefined): RosterDraft[] {
  const list = Array.isArray(raw) ? raw : [];
  const rows = list.slice(0, MAESTRO_H3_MAX_CHARACTERS).map((c, i) => ({
    ...newMaestroH3RosterCharacter(c?.id || `c${i + 1}`),
    name: typeof c?.name === 'string' ? c.name : '',
    locked: !!c?.locked,
    speciesType: typeof c?.speciesType === 'string' ? c.speciesType : '',
    hairFace: typeof c?.hairFace === 'string' ? c.hairFace : '',
    outfit: typeof c?.outfit === 'string' ? c.outfit : '',
    expression: typeof c?.expression === 'string' ? c.expression : '',
  }));
  return rows.length ? rows : defaultRoster();
}

function withPictures(roster: RosterDraft[], images: Record<string, string>): MaestroH3RosterCharacter[] {
  return normalizeRoster(roster).map((c) => ({ ...c, hasPicture: !!images[c.id] }));
}

/** Histoire → prompt Maestro (plans minutés) et cases de l'éditeur MiniMax Hailuo H3. */
function H3StoryPrefillPanelInner({
  apiKeys = [],
  onSavePrompt,
  onSendToVideoStudio,
}: {
  apiKeys?: ApiKeyRecord[];
  onSavePrompt?: (p: PromptItem) => void;
  onSendToVideoStudio?: (prompt: string) => void;
}) {
  const [idea, setIdea] = useCreationDraft('h3-idea', '');
  const [story, setStory, storageError] = useCreationDraft('h3-story', '');
  const [sections, setSections] = useCreationDraft<H3Sections>('h3-sections', emptyH3Sections());
  const [filled, setFilled] = useCreationDraft('h3-filled', false);
  const [language, setLanguage] = useCreationDraft<string>('h3-language', 'French');
  const [totalSec, setTotalSec] = useCreationDraft<number>('h3-maestro-duration', 60);
  const [roster, setRoster] = useCreationDraft<RosterDraft[]>('h3-maestro-roster', defaultRoster());
  const [maestroPrompt, setMaestroPrompt] = useCreationDraft('h3-maestro-prompt', '');
  const [maestroWarnings, setMaestroWarnings] = useCreationDraft<string[]>('h3-maestro-warnings', []);
  const [images, setImages] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'' | 'story' | 'fill' | 'maestro' | 'vision' | 'windows'>('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [saved, setSaved] = useState('');
  const [sent, setSent] = useState('');
  const [windowsResult, setWindowsResult] = useState<StoryWindowsResult | null>(null);
  const [windowQuestion, setWindowQuestion] = useState('');
  const [showTech, setShowTech] = useState(true);
  const [readingId, setReadingId] = useState('');
  const abort = useRef<AbortController | null>(null);
  const describeAbort = useRef<Record<string, AbortController>>({});
  const describeGen = useRef<Record<string, number>>({});
  const chars = normalizeRoster(roster);
  const duration = MAESTRO_H3_DURATION_OPTIONS.includes(totalSec as typeof MAESTRO_H3_DURATION_OPTIONS[number]) ? totalSec : 60;
  useEffect(() => () => {
    abort.current?.abort();
    Object.values(describeAbort.current).forEach((c) => c.abort());
  }, []);
  useEffect(() => {
    const prefill = takeVideoChainPrefill();
    if (!prefill) return;
    if (prefill.idea) setIdea(prefill.idea);
    if (prefill.story) setStory(prefill.story);
    if (prefill.maestroPrompt) setMaestroPrompt(prefill.maestroPrompt);
    if (prefill.hailuoSections) { setSections(prefill.hailuoSections); setFilled(true); }
    if (prefill.characters?.length) {
      setRoster(prefill.characters.slice(0, MAESTRO_H3_MAX_CHARACTERS).map((c, i) => ({
        ...newMaestroH3RosterCharacter(c.name ? `c${i + 1}` : `c${i + 1}`),
        name: c.name || '',
        hairFace: c.appearance || '',
      })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- préremplissage unique à l'ouverture
  }, []);

  const llm = () => makeClientLlm(apiKeys);
  const models = () => modelChain('');

  const fill = async (text: string) => {
    setBusy('fill'); setError(''); setWarnings([]);
    const c = new AbortController(); abort.current = c;
    try {
      const r = await prefillH3FromStory({ llm: llm(), models: models(), story: text, language, signal: c.signal });
      setSections(r.sections); setWarnings(r.warnings); setFilled(true);
    } catch (e) { setError(e instanceof Error ? e.message : 'Remplissage impossible.'); }
    finally { setBusy(''); }
  };

  const fillMaestro = async (text: string) => {
    if (windowsResult?.kind === 'windows' && windowsResult.plan) {
      applyWindowsPlan(windowsResult);
      return;
    }
    setBusy('maestro'); setError('');
    const c = new AbortController(); abort.current = c;
    try {
      const r = await prefillMaestroH3FromStory({
        llm: llm(), models: models(), story: text, totalSec: duration, roster: withPictures(chars, images), signal: c.signal,
      });
      setMaestroPrompt(r.prompt); setMaestroWarnings(r.warnings);
    } catch (e) { setError(e instanceof Error ? e.message : 'Remplissage du prompt Maestro impossible.'); }
    finally { setBusy(''); }
  };

  const applyWindowsPlan = (res: StoryWindowsResult) => {
    if (res.kind !== 'windows' || !res.plan) return;
    const spec = windowsToMaestroSpec(res.plan);
    const r = composeMaestroH3Prompt(spec, duration, withPictures(chars, images));
    setMaestroPrompt(r.prompt);
    setMaestroWarnings(r.warnings);
  };

  const cutWindows = async (text: string, answer?: string) => {
    const input = answer ? `${text.trim()}\n\n(Précision : ${answer.trim()})` : text;
    setBusy('windows'); setError('');
    const c = new AbortController(); abort.current = c;
    try {
      const res = await generateStoryWindows(input, {
        llm: llm(), models: models(), durationSec: duration <= 15 ? duration : 12, language, hasReference: Object.keys(images).length > 0, signal: c.signal,
      });
      setWindowsResult(res);
      if (res.kind === 'question') setWindowQuestion('');
      else { setWindowQuestion(''); applyWindowsPlan(res); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Découpage en fenêtres impossible.'); }
    finally { setBusy(''); }
  };

  const savePrompt = (key: string, title: string, text: string) => {
    if (!onSavePrompt || !text.trim()) return;
    onSavePrompt({ id: `p_${key}_${Date.now()}`, cat: 'video', title, model: key === 'maestro' ? 'Maestro' : 'MiniMax H3 / Hailuo', text, isCustom: true, color: 'violet' });
    setSaved(key);
    setTimeout(() => setSaved(''), 2000);
  };
  const sendStudio = (key: string, text: string) => {
    if (!onSendToVideoStudio || !text.trim()) return;
    onSendToVideoStudio(text);
    setSent(key);
    setTimeout(() => setSent(''), 2000);
  };

  const writeStory = async () => {
    setBusy('story'); setError('');
    const c = new AbortController(); abort.current = c;
    try {
      const client = llm();
      let text = '';
      for (const model of models()) {
        try { text = (await client({ model, system: H3_STORY_SYSTEM, user: idea, signal: c.signal })).trim(); if (text) break; } catch { /* modèle suivant */ }
      }
      if (!text) throw new Error('Aucun modèle gratuit n’a pu écrire l’histoire. Réessaie ou colle ton histoire.');
      setStory(text);
      await fillMaestro(text);
    } catch (e) { setError(e instanceof Error ? e.message : 'Écriture impossible.'); setBusy(''); }
  };

  const describe = async (id: string, overwrite: boolean, imageOverride?: string) => {
    const row = chars.find((c) => c.id === id);
    const image = imageOverride || images[id];
    if (!row || !image) return;
    const card = { ...row, hasPicture: true };
    if (overwrite ? !canRedescribeAppearance(card) : !shouldAutoDescribeAppearance(card)) {
      if (row.locked) setError('Déverrouille le personnage pour re-décrire son apparence.');
      return;
    }
    describeAbort.current[id]?.abort();
    const c = new AbortController();
    describeAbort.current[id] = c;
    const gen = (describeGen.current[id] || 0) + 1;
    describeGen.current[id] = gen;
    setError('');
    setBusy('vision');
    setReadingId(id);
    try {
      const looks = await describeMaestroH3Appearance({ llm: llm(), models: models(), imageDataUrl: image, characterName: row.name, signal: c.signal });
      if (describeGen.current[id] !== gen) return;
      setRoster((cur) => normalizeRoster(cur).map((item) => item.id === id && !item.locked
        ? { ...item, speciesType: looks.speciesType, hairFace: looks.hairFace, outfit: looks.outfit, expression: looks.expression }
        : item));
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Description de l’image impossible.');
    } finally {
      if (describeGen.current[id] === gen) { setReadingId(''); setBusy((b) => b === 'vision' ? '' : b); }
    }
  };

  const setImage = async (id: string, file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const dataUrl = await readReferenceImage(file);
      setImages((cur) => ({ ...cur, [id]: dataUrl }));
      const row = chars.find((c) => c.id === id);
      if (row && shouldAutoDescribeAppearance({ ...row, hasPicture: true })) void describe(id, false, dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Image illisible.');
    }
  };

  const addCharacter = () => {
    setRoster((cur) => {
      const now = normalizeRoster(cur);
      if (now.length >= MAESTRO_H3_MAX_CHARACTERS) return now;
      const used = new Set(now.map((c) => c.id));
      const id = ['c1', 'c2', 'c3'].find((x) => !used.has(x)) || `c${Date.now()}`;
      return [...now, newMaestroH3RosterCharacter(id)];
    });
  };

  const removeCharacter = (id: string) => {
    setRoster((cur) => {
      const now = normalizeRoster(cur).filter((c) => c.id !== id);
      return now.length ? now : defaultRoster();
    });
    setImages((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
    describeAbort.current[id]?.abort();
  };

  const updateCharacter = (id: string, partial: Partial<RosterDraft>) => {
    setRoster((cur) => normalizeRoster(cur).map((c) => c.id === id ? { ...c, ...partial } : c));
  };

  const copy = async (key: string, value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(key); setTimeout(() => setCopied(''), 2000); }
    catch { setError('Copie refusée par le navigateur : sélectionne le texte et copie-le.'); }
  };

  return (
    <section data-testid="h3-prefill-panel" className="space-y-3 text-xs">
      <VideoChainIndicator
        current={sent ? 'studio' : (maestroPrompt || filled) ? 'maestro' : (windowsResult || story.trim()) ? 'fenetres' : 'histoire'}
        done={[...(story.trim() ? ['histoire' as const] : []), ...(windowsResult?.kind === 'windows' ? ['fenetres' as const] : []), ...((maestroPrompt || filled) ? ['maestro' as const] : []), ...(sent ? ['studio' as const] : [])]}
      />
      <p className="text-zinc-400">1. Nomme tes personnages (et dépose une image si tu en as). 2. Écris l’histoire. 3. Découpe-la en fenêtres (plans minutés). 4. Récupère le prompt « Pour Maestro » ou « Pour Hailuo », puis copie-le, enregistre-le ou envoie-le au studio vidéo.</p>
      <label className="block space-y-1"><span className="font-semibold text-zinc-300">Durée de l’épisode</span>
        <select data-testid="h3-maestro-duration" value={duration} onChange={(e) => setTotalSec(Number(e.target.value))} className={`${field} w-auto`} disabled={!!busy}>
          {MAESTRO_H3_DURATION_OPTIONS.map((n) => <option key={n} value={n}>{n} s</option>)}
        </select>
      </label>
      <fieldset className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5" disabled={busy === 'story' || busy === 'maestro' || busy === 'fill'}>
        <legend className="px-1 font-semibold text-zinc-300">Personnages (2 ou 3 maximum)</legend>
        <p className="text-zinc-500">L’ordre compte : le 1er = Picture 1, le 2e = Picture 2. Le nom est saisi par toi, lié à son image, et repris tel quel. Dès qu’une photo est déposée, l’apparence fixe se remplit si le champ est vide et le perso n’est pas verrouillé. Sinon, utilise « Re-décrire ». L’image reste en mémoire le temps de la session : elle n’est pas enregistrée sur le serveur, et elle ne part que vers tes modèles (Coffre API, vision gratuites d’abord).</p>
        {chars.map((c, i) => {
          const picture = chars.slice(0, i + 1).filter((row) => images[row.id]).length;
          const hasPic = !!images[c.id];
          return (
            <div key={c.id} className="space-y-1.5 rounded-lg border border-white/10 p-2" data-testid={`h3-maestro-char-${c.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-200">{hasPic ? `Picture ${picture}` : `Personnage ${i + 1}`}</span>
                {chars.length > 1 && <button type="button" className="text-[11px] text-zinc-400 underline cursor-pointer" onClick={() => removeCharacter(c.id)}>Retirer</button>}
              </div>
              <label className="block space-y-1"><span className="text-zinc-300">Nom (saisi par toi, jamais inventé)</span>
                <input data-testid={`h3-maestro-name-${c.id}`} value={c.name} onChange={(e) => updateCharacter(c.id, { name: e.target.value })} className={field} placeholder="Ex. Kwark" maxLength={80} />
              </label>
              <div className="space-y-1">
                <span className="block text-zinc-300" id={`h3-maestro-image-label-${c.id}`}>Image de référence</span>
                {/* Bouton de fichier en français : le vrai champ reste dans le label (clavier, lecteur d'écran), visuellement masqué. */}
                <label className="flex flex-wrap items-center gap-2">
                  <input
                    data-testid={`h3-maestro-image-${c.id}`}
                    type="file"
                    accept="image/*"
                    aria-labelledby={`h3-maestro-image-label-${c.id}`}
                    aria-describedby={`h3-maestro-image-state-${c.id}`}
                    className="peer sr-only"
                    onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void setImage(c.id, file); }}
                  />
                  <span aria-hidden="true" className="cursor-pointer rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-white/10 peer-focus-visible:ring-2 peer-focus-visible:ring-rose-400">
                    Choisir une photo
                  </span>
                  <span id={`h3-maestro-image-state-${c.id}`} className="text-[11px] text-zinc-400">{images[c.id] ? 'Photo ajoutée' : 'Aucun fichier'}</span>
                </label>
              </div>
              {images[c.id] && (
                <div className="flex items-center gap-2">
                  <img src={images[c.id]} alt={`Référence de ${c.name || `personnage ${i + 1}`}`} className="h-16 w-16 rounded-md object-contain" />
                  <button type="button" className="text-zinc-400 underline cursor-pointer" onClick={() => setImages((cur) => { const next = { ...cur }; delete next[c.id]; return next; })}>Retirer l’image</button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 text-zinc-300">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" data-testid={`h3-maestro-lock-${c.id}`} checked={c.locked} onChange={(e) => updateCharacter(c.id, { locked: e.target.checked })} />
                  Verrouiller l’apparence
                </label>
                <button type="button" data-testid={`h3-maestro-redescribe-${c.id}`} className="rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1 text-zinc-200 disabled:opacity-40 cursor-pointer" disabled={!canRedescribeAppearance({ locked: c.locked, hasPicture: hasPic }) || readingId === c.id || !!busy} onClick={() => void describe(c.id, true)}>
                  {readingId === c.id ? 'Description…' : 'Re-décrire'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                <label className="space-y-1 text-zinc-500">Type / espèce<input value={c.speciesType} onChange={(e) => updateCharacter(c.id, { speciesType: e.target.value })} className={field} disabled={c.locked} /></label>
                <label className="space-y-1 text-zinc-500">Cheveux / visage<input value={c.hairFace} onChange={(e) => updateCharacter(c.id, { hairFace: e.target.value })} className={field} disabled={c.locked} /></label>
                <label className="space-y-1 text-zinc-500">Tenue<input value={c.outfit} onChange={(e) => updateCharacter(c.id, { outfit: e.target.value })} className={field} disabled={c.locked} /></label>
                <label className="space-y-1 text-zinc-500">Expression habituelle<input value={c.expression} onChange={(e) => updateCharacter(c.id, { expression: e.target.value })} className={field} disabled={c.locked} /></label>
              </div>
            </div>
          );
        })}
        {chars.length < MAESTRO_H3_MAX_CHARACTERS && <button type="button" data-testid="h3-maestro-add-char" className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer" onClick={addCharacter}>Ajouter un personnage</button>}
      </fieldset>
      <label className="block space-y-1"><span className="font-semibold text-zinc-300">Ton idée</span>
        <textarea data-testid="h3-idea" rows={2} value={idea} onChange={(e) => setIdea(e.target.value)} className={`${field} resize-y`}
          placeholder="Ex : Kwark essaie de cuisiner une omelette et met le feu à la cuisine" />
      </label>
      <button type="button" data-testid="h3-write-maestro" disabled={!!busy || !idea.trim()} onClick={writeStory}
        className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
        {busy === 'story' ? 'Écriture de l’histoire…' : busy === 'maestro' ? 'Remplissage du prompt Maestro…' : 'Écrire l’histoire et remplir le prompt Maestro'}
      </button>
      <label className="block space-y-1"><span className="font-semibold text-zinc-300">L’histoire</span>
        <textarea data-testid="h3-story" rows={6} value={story} onChange={(e) => setStory(e.target.value)} className={`${field} resize-y`}
          placeholder="L’histoire générée s’affiche ici. Tu peux aussi coller la tienne." />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="h3-fill-maestro" disabled={!!busy || !story.trim()} onClick={() => void fillMaestro(story)}
          className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
          {busy === 'maestro' ? 'Remplissage du prompt Maestro…' : 'Remplir le prompt Maestro'}
        </button>
        <button type="button" data-testid="h3-refill" disabled={!!busy || !story.trim()} onClick={() => fill(story)}
          className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
          {busy === 'fill' ? 'Remplissage des cases…' : filled ? 'Re-remplir les cases Hailuo depuis l’histoire' : 'Remplir les cases Hailuo depuis l’histoire'}
        </button>
        <button type="button" data-testid="h3-cut-windows" disabled={!!busy || !story.trim()} onClick={() => void cutWindows(story)}
          className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
          {busy === 'windows' ? 'Découpage en fenêtres…' : 'Découper l’histoire en fenêtres'}
        </button>
        {filled && <button type="button" onClick={() => copy('all', formatH3Sections(sections))} className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">{copied === 'all' ? 'Copié' : 'Copier le prompt Hailuo complet'}</button>}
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
      {busy === 'maestro' && <p role="status" className="text-violet-300">Lecture de l’histoire et remplissage du prompt Maestro…</p>}
      {busy === 'windows' && <p role="status" className="text-violet-300">Découpage de l’histoire en fenêtres (plans minutés)…</p>}
      {windowsResult?.kind === 'question' && windowsResult.question && (
        <div data-testid="h3-windows-question" className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
          <p className="text-amber-200">{windowsResult.question}</p>
          <textarea value={windowQuestion} onChange={(e) => setWindowQuestion(e.target.value)} rows={2} className={`${field} resize-y`} placeholder="Ta précision" />
          <button type="button" disabled={!!busy || !windowQuestion.trim()} onClick={() => void cutWindows(story, windowQuestion)} className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">Relancer le découpage</button>
        </div>
      )}
      {windowsResult?.kind === 'windows' && windowsResult.windows.length > 0 && (
        <div data-testid="h3-windows-list" className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
          <p className="font-bold text-zinc-200">Fenêtres ({windowsResult.windows.length}) — elles alimentent les plans Début / Action / Fin du prompt Maestro</p>
          <ol className="space-y-1.5">
            {windowsResult.windows.map((w) => (
              <li key={w.index} className="rounded-lg bg-black/30 p-2">
                <div className="font-semibold text-zinc-200">{w.heading}{w.durationSec ? ` · ${w.durationSec} s` : ''}</div>
                <p className="mt-1 whitespace-pre-wrap text-zinc-400">{w.window?.scene || w.text}</p>
              </li>
            ))}
          </ol>
          {windowsResult.warnings?.length ? <ul className="text-amber-300">{windowsResult.warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul> : null}
        </div>
      )}
      <div className="space-y-1 rounded-xl border border-violet-500/30 bg-black/20 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-violet-200">Pour Maestro <span className="font-normal text-zinc-400">(STYLE &amp; GLOBAL RULES / CHARACTER &amp; ASSETS / SCENE-BY-SCENE)</span></span>
          <div className="flex flex-wrap gap-2">
            <button type="button" data-testid="h3-maestro-empty" className="text-[11px] text-zinc-400 underline cursor-pointer" onClick={() => { const empty = emptyMaestroH3Prompt(duration); setMaestroPrompt(empty.prompt); setMaestroWarnings(empty.warnings); }}>Afficher le modèle vide</button>
            <button type="button" data-testid="h3-maestro-copy" disabled={!maestroPrompt.trim()} onClick={() => copy('maestro', maestroPrompt)} className="rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-bold text-zinc-200 disabled:opacity-40 cursor-pointer">{copied === 'maestro' ? 'Copié' : 'Copier'}</button>
            {onSavePrompt && <button type="button" data-testid="h3-maestro-save" disabled={!maestroPrompt.trim()} onClick={() => savePrompt('maestro', 'Prompt Maestro', maestroPrompt)} className="rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-bold text-zinc-200 disabled:opacity-40 cursor-pointer">{saved === 'maestro' ? 'Enregistré' : 'Enregistrer dans les notes'}</button>}
            {onSendToVideoStudio && <button type="button" data-testid="h3-maestro-send" disabled={!maestroPrompt.trim()} onClick={() => sendStudio('maestro', maestroPrompt)} className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 font-bold text-white disabled:opacity-40 cursor-pointer">{sent === 'maestro' ? 'Envoyé' : 'Envoyer au studio vidéo'}</button>}
          </div>
        </div>
        <textarea data-testid="h3-maestro-prompt" readOnly rows={14} value={maestroPrompt} className={`${field} font-mono resize-y`} placeholder="Le prompt rempli apparaîtra ici." />
        {maestroWarnings.length > 0 && <ul className="space-y-0.5 text-amber-300">{maestroWarnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>}
        <p className="text-zinc-500">{MAESTRO_H3_SETTINGS_NOTE}</p>
      </div>
      <details className="rounded-xl border border-white/10 bg-black/20 p-2.5" open={filled}>
        <summary className="cursor-pointer font-semibold text-emerald-200">Pour Hailuo <span className="font-normal text-zinc-400">(6 cases officielles, libellés en français)</span></summary>
        <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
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
        {filled && <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-zinc-300">Prompt complet Hailuo (à coller tel quel dans l’éditeur)</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-testid="h3-hailuo-copy" onClick={() => copy('all', formatH3Sections(sections))} className="rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-bold text-zinc-200 cursor-pointer">{copied === 'all' ? 'Copié' : 'Copier'}</button>
              {onSavePrompt && <button type="button" data-testid="h3-hailuo-save" onClick={() => savePrompt('hailuo', 'Prompt Hailuo H3', formatH3Sections(sections))} className="rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-bold text-zinc-200 cursor-pointer">{saved === 'hailuo' ? 'Enregistré' : 'Enregistrer dans les notes'}</button>}
              {onSendToVideoStudio && <button type="button" data-testid="h3-hailuo-send" onClick={() => sendStudio('hailuo', formatH3Sections(sections))} className="rounded-lg bg-rose-600 hover:bg-rose-500 px-2.5 py-1 font-bold text-white cursor-pointer">{sent === 'hailuo' ? 'Envoyé' : 'Envoyer au studio vidéo'}</button>}
            </div>
          </div>
          <textarea data-testid="h3-full-prompt" readOnly rows={12} value={formatH3Sections(sections)} className={`${field} font-mono resize-y`} />
        </div>}
        {warnings.length > 0 && <ul className="mt-2 space-y-0.5 text-amber-300">{warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>}
      </details>
    </section>
  );
}

export const H3StoryPrefillPanel = accountCreation(H3StoryPrefillPanelInner);
