import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Download, FileJson, FileText, ImageOff, Image as ImageIcon, Loader2, Plus, RefreshCw, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import type { ApiKeyRecord } from '../../types';
import { THEME_LIST, getTheme, suggestTheme } from '../../lib/deck/themes';
import { LAYOUT_IDS, type Deck, type DeckSlide, type LayoutId, type ThemeId } from '../../lib/deck/types';
import { LANGUAGES, TONES, LAYOUT_HELP, type Tone } from '../../lib/deck/prompts';
import { buildDeckFromOutline, generateOutline, regenerateSlide, attachImages, type GenerationEvent } from '../../lib/deck/generate';
import type { Outline } from '../../lib/deck/schema';
import { layoutDeck } from '../../lib/deck/layouts';
import { makeClientImageFn, makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import { downloadJson, downloadPdf, downloadPptx } from '../../lib/deck/download';
import { SlideCanvas } from './SlideCanvas';

const LAYOUT_LABEL: Record<LayoutId, string> = {
  cover: 'Couverture', agenda: 'Sommaire', section: 'Chapitre', bullets: 'Puces', image_split: 'Texte + image', two_column: 'Deux colonnes', stats: 'Chiffres clés',
  big_number: 'Chiffre phare', timeline: 'Chronologie', comparison: 'Comparaison', quote: 'Citation', chart: 'Graphique', table: 'Tableau', closing: 'Conclusion', sources: 'Sources',
};
const PICKABLE: LayoutId[] = LAYOUT_IDS.filter((l) => l !== 'sources');

const FREE_BADGE = 'inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300';
const CARD = 'rounded-2xl border border-white/10 bg-[#12131e] p-5 shadow-xl';
const INPUT = 'w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none';

interface Props {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
}

type Phase = 'form' | 'outline' | 'working' | 'result';

export const DeckStudio: React.FC<Props> = ({ apiKeys = [], defaultModel = 'agnes/agnes-2.5-flash' }) => {
  const [phase, setPhase] = useState<Phase>('form');
  const [topic, setTopic] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [showSource, setShowSource] = useState(false);
  const [slideCount, setSlideCount] = useState(9);
  const [tone, setTone] = useState<Tone>('professionnel');
  const [language, setLanguage] = useState('fr');
  const [theme, setTheme] = useState<ThemeId>('obsidian');
  const [themeTouched, setThemeTouched] = useState(false);
  const [withImages, setWithImages] = useState(true);
  const [outline, setOutline] = useState<Outline | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [sel, setSel] = useState(0);
  const [progress, setProgress] = useState<GenerationEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [instruction, setInstruction] = useState('');
  const [busySlide, setBusySlide] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const models = useMemo(() => modelChain(defaultModel), [defaultModel]);
  const llm = useMemo(() => makeClientLlm(apiKeys), [apiKeys]);
  const imageFn = useMemo(() => makeClientImageFn(), []);
  const renders = useMemo(() => (deck ? layoutDeck(deck) : []), [deck]);

  const input = { topic: topic.trim(), slideCount, tone, language, withImages, sourceText: sourceText.trim() || undefined };

  const onTopic = (v: string) => {
    setTopic(v);
    if (!themeTouched && v.length > 8) setTheme(suggestTheme(v));
  };

  const run = async (fn: (signal: AbortSignal) => Promise<void>, back: Phase) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setNotice(null);
    try {
      await fn(ac.signal);
    } catch (e) {
      if (ac.signal.aborted) setNotice('Génération annulée.');
      else setError((e as Error).message || 'Échec de la génération.');
      setPhase(back);
    }
  };

  const makeOutline = () =>
    run(async (signal) => {
      if (!input.topic) throw new Error('Décris d\'abord le sujet de ta présentation.');
      setPhase('working');
      const r = await generateOutline(input, { llm, models, signal, onProgress: setProgress });
      setOutline(r.outline);
      setLog(r.log);
      setPhase('outline');
    }, 'form');

  const makeDeck = () =>
    run(async (signal) => {
      if (!outline) return;
      setPhase('working');
      const r = await buildDeckFromOutline(outline, { ...input, theme }, { llm, models, signal, onProgress: setProgress, imageFn });
      setDeck(r.deck);
      setLog((l) => [...l, ...r.log]);
      setSel(0);
      setPhase('result');
      const failed = r.deck.slides.filter((s) => s.image && (s.image.status === 'failed' || s.image.status === 'skipped')).length;
      if (r.degradedCount) setNotice(`${r.degradedCount} slide(s) simplifiée(s) après échec du modèle (aucun chiffre inventé). Utilise « Régénérer ».`);
      else if (failed && withImages) setNotice('Certaines images n\'ont pas pu être générées (quota ou clé manquante) : la mise en page reste propre, sans fausse image.');
    }, 'outline');

  const patchSlide = (i: number, patch: Partial<DeckSlide>) => setDeck((d) => (d ? { ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...patch } : s)) } : d));
  const patchOutline = (i: number, patch: Partial<Outline['slides'][number]>) => setOutline((o) => (o ? { ...o, slides: o.slides.map((s, k) => (k === i ? { ...s, ...patch } : s)) } : o));
  const moveOutline = (i: number, d: -1 | 1) =>
    setOutline((o) => {
      if (!o) return o;
      const j = i + d;
      if (j < 0 || j >= o.slides.length) return o;
      const slides = [...o.slides];
      [slides[i], slides[j]] = [slides[j], slides[i]];
      return { ...o, slides };
    });

  const regen = async (index: number, layout?: LayoutId) => {
    if (!deck) return;
    setBusySlide(true);
    setError(null);
    try {
      const slide = await regenerateSlide(deck, index, instruction.trim() || 'Améliore et reformule cette slide.', { tone, sourceText: input.sourceText, layout }, { llm, models, imageFn: withImages ? imageFn : undefined });
      patchSlide(index, slide);
      setInstruction('');
    } catch (e) {
      setError((e as Error).message || 'Régénération impossible.');
    } finally {
      setBusySlide(false);
    }
  };

  const retryImage = async (index: number) => {
    if (!deck) return;
    const s = deck.slides[index];
    if (!s.image) return;
    setBusySlide(true);
    try {
      const [next] = await attachImages([{ ...s, image: { ...s.image, status: 'pending', reason: undefined } }], imageFn, { max: 1 });
      patchSlide(index, { image: next.image });
    } finally {
      setBusySlide(false);
    }
  };

  const doExport = async (kind: 'pptx' | 'pdf' | 'json') => {
    if (!deck) return;
    setExporting(kind);
    setError(null);
    try {
      if (kind === 'pptx') await downloadPptx(deck);
      else if (kind === 'pdf') downloadPdf(deck);
      else downloadJson(deck);
    } catch (e) {
      setError(`Export ${kind.toUpperCase()} impossible : ${(e as Error).message}`);
    } finally {
      setExporting(null);
    }
  };

  const reset = () => {
    abortRef.current?.abort();
    setPhase('form');
    setDeck(null);
    setOutline(null);
    setProgress(null);
    setNotice(null);
    setError(null);
  };

  // ---------------------------------------------------------------- vues
  const banner = (
    <>
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Fermer" className="text-red-300 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      )}
      {notice && !error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Fermer" className="text-amber-300 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      )}
    </>
  );

  if (phase === 'working') {
    const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <div className="space-y-4">
        <div className={`${CARD} flex flex-col items-center gap-4 py-12 text-center`}>
          <Loader2 className="h-8 w-8 animate-spin text-violet-400" />
          <div className="text-sm font-semibold text-white">{progress?.message || 'Préparation…'}</div>
          <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/10"><div className="h-full bg-violet-500 transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="max-w-md text-xs text-zinc-400">
            {progress?.stage === 'images' ? 'Images : services gratuits d\'abord (Agnes, FLUX…), sans fausse image en cas d\'échec.' : 'Modèles gratuits d\'abord, avec bascule automatique si l\'un d\'eux échoue.'}
          </p>
          <button onClick={() => abortRef.current?.abort()} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5">Annuler</button>
        </div>
      </div>
    );
  }

  if (phase === 'form') {
    return (
      <div className="space-y-4">
        {banner}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className={`${CARD} space-y-4 lg:col-span-7`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Sparkles className="h-4 w-4 text-violet-400" /> Nouvelle présentation</h3>
              <span className={FREE_BADGE}><Check className="h-3 w-3" /> Gratuit</span>
            </div>
            <div>
              <label htmlFor="deck-topic" className="mb-1 block text-xs font-semibold text-zinc-300">De quoi parle ta présentation ?</label>
              <textarea id="deck-topic" rows={3} value={topic} onChange={(e) => onTopic(e.target.value)} placeholder="Ex. Pitch investisseurs pour une application de livraison de repas locaux, 10 minutes" className={`${INPUT} resize-none`} />
            </div>
            <div>
              <button type="button" onClick={() => setShowSource((v) => !v)} className="text-xs font-semibold text-violet-300 hover:text-violet-200">
                {showSource ? '− Masquer' : '+ Ajouter'} un texte source (chiffres, notes, rapport)
              </button>
              {showSource && (
                <div className="mt-2">
                  <textarea rows={6} value={sourceText} onChange={(e) => setSourceText(e.target.value)} placeholder="Colle ici tes données. Les chiffres et citations des slides viendront uniquement de ce texte ; sans lui, rien n'est inventé." className={`${INPUT} resize-y font-mono text-xs`} />
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="deck-count" className="mb-1 block text-xs font-semibold text-zinc-300">Slides : {slideCount}</label>
                <input id="deck-count" type="range" min={5} max={15} value={slideCount} onChange={(e) => setSlideCount(Number(e.target.value))} className="w-full accent-violet-500" />
              </div>
              <div>
                <label htmlFor="deck-tone" className="mb-1 block text-xs font-semibold text-zinc-300">Ton</label>
                <select id="deck-tone" value={tone} onChange={(e) => setTone(e.target.value as Tone)} className={INPUT}>
                  {TONES.map((t) => <option key={t.id} value={t.id} className="bg-[#121422]">{t.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="deck-lang" className="mb-1 block text-xs font-semibold text-zinc-300">Langue</label>
                <select id="deck-lang" value={language} onChange={(e) => setLanguage(e.target.value)} className={INPUT}>
                  {LANGUAGES.map((l) => <option key={l.id} value={l.id} className="bg-[#121422]">{l.label}</option>)}
                </select>
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2.5">
              <span className="flex items-center gap-2 text-xs text-zinc-200"><ImageIcon className="h-4 w-4 text-fuchsia-400" /> Illustrer avec des images IA <span className={FREE_BADGE}>Agnes gratuit d'abord</span></span>
              <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} className="h-4 w-4 accent-violet-500" />
            </label>
            <button onClick={makeOutline} disabled={!topic.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40">
              <Wand2 className="h-4 w-4" /> Créer le plan
            </button>
            <p className="text-[11px] leading-relaxed text-zinc-500">Étape 1 : un plan que tu peux modifier. Étape 2 : chaque slide est rédigée avec la mise en page adaptée, des graphiques réels, des notes d'orateur et des sources.</p>
          </div>

          <div className={`${CARD} space-y-3 lg:col-span-5`}>
            <h3 className="text-sm font-bold text-white">Thème visuel</h3>
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Thème visuel">
              {THEME_LIST.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={theme === t.id} onClick={() => { setTheme(t.id); setThemeTouched(true); }} className={`overflow-hidden rounded-xl border text-left transition ${theme === t.id ? 'border-violet-400 ring-2 ring-violet-500/40' : 'border-white/10 hover:border-white/30'}`}>
                  <div style={{ background: `#${t.bg}` }} className="relative aspect-video p-2">
                    <div style={{ background: `#${t.accent}` }} className="mb-1 h-0.5 w-5" />
                    <div style={{ color: `#${t.text}`, fontFamily: t.headingFont === 'Georgia' ? 'Georgia, serif' : undefined }} className="text-[11px] font-bold leading-tight">Titre fort</div>
                    <div style={{ color: `#${t.muted}` }} className="text-[8px]">Message clé en une phrase</div>
                    <div className="absolute bottom-1.5 left-2 right-2 flex items-end gap-1">
                      {t.chart.slice(0, 5).map((c, i) => <span key={i} style={{ background: `#${c}`, height: 6 + ((i * 7) % 14) }} className="w-2 rounded-sm" />)}
                    </div>
                  </div>
                  <div className="bg-black/40 px-2 py-1.5">
                    <div className="text-[11px] font-semibold text-white">{t.name}</div>
                    <div className="text-[9px] text-zinc-500">{t.hint}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'outline' && outline) {
    return (
      <div className="space-y-4">
        {banner}
        <div className={`${CARD} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Plan : {outline.title}</h3>
              <p className="text-xs text-zinc-400">Modifie les titres, change la mise en page, réordonne ou supprime avant de générer.</p>
            </div>
            <span className={FREE_BADGE}><Check className="h-3 w-3" /> Gratuit</span>
          </div>
          <ol className="space-y-2">
            {outline.slides.map((s, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-2">
                <span className="w-6 text-center text-xs font-bold text-zinc-500">{i + 1}</span>
                <input aria-label={`Titre de la slide ${i + 1}`} value={s.title} onChange={(e) => patchOutline(i, { title: e.target.value })} className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-transparent px-2 py-1.5 text-sm text-white focus:border-violet-500 focus:outline-none" />
                <select aria-label={`Mise en page de la slide ${i + 1}`} value={s.layout} onChange={(e) => patchOutline(i, { layout: e.target.value as LayoutId })} className="rounded-lg border border-white/10 bg-[#0e101a] px-2 py-1.5 text-xs text-zinc-200">
                  {PICKABLE.map((l) => <option key={l} value={l}>{LAYOUT_LABEL[l]}</option>)}
                </select>
                <button aria-label="Monter" onClick={() => moveOutline(i, -1)} disabled={i === 0} className="rounded p-1 text-zinc-400 hover:text-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button aria-label="Descendre" onClick={() => moveOutline(i, 1)} disabled={i === outline.slides.length - 1} className="rounded p-1 text-zinc-400 hover:text-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button aria-label="Supprimer" onClick={() => setOutline({ ...outline, slides: outline.slides.filter((_, k) => k !== i) })} disabled={outline.slides.length <= 3} className="rounded p-1 text-zinc-400 hover:text-red-300 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ol>
          <button onClick={() => setOutline({ ...outline, slides: [...outline.slides.slice(0, -1), { title: 'Nouvelle slide', layout: 'bullets', keyMessage: 'À préciser' }, outline.slides[outline.slides.length - 1]] })} className="flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-violet-200"><Plus className="h-3.5 w-3.5" /> Ajouter une slide</button>
          <div className="flex flex-wrap gap-2">
            <button onClick={makeDeck} className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-500"><Sparkles className="h-4 w-4" /> Générer les {outline.slides.length} slides</button>
            <button onClick={() => setPhase('form')} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/5">Retour</button>
            <button onClick={makeOutline} className="flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/5"><RefreshCw className="h-3.5 w-3.5" /> Autre plan</button>
          </div>
        </div>
      </div>
    );
  }

  // ---- résultat
  if (!deck) return null;
  const slide = deck.slides[Math.min(sel, deck.slides.length - 1)];
  const idx = deck.slides.indexOf(slide);
  const render = renders[idx];
  const editableBullets = ['bullets', 'image_split', 'closing', 'agenda', 'sources', 'big_number'].includes(slide.layout);
  return (
    <div className="space-y-4">
      {banner}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-white">{deck.title}</h3>
          <p className="text-xs text-zinc-400">{deck.slides.length} slides · {getTheme(deck.theme).name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Thème" value={deck.theme} onChange={(e) => { setTheme(e.target.value as ThemeId); setDeck({ ...deck, theme: e.target.value as ThemeId }); }} className="rounded-lg border border-white/10 bg-[#0e101a] px-2 py-1.5 text-xs text-zinc-200">
            {THEME_LIST.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button onClick={() => doExport('pptx')} disabled={!!exporting} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50">{exporting === 'pptx' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} PowerPoint</button>
          <button onClick={() => doExport('pdf')} disabled={!!exporting} className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-50"><FileText className="h-3.5 w-3.5" /> PDF</button>
          <button onClick={() => doExport('json')} disabled={!!exporting} className="flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-50"><FileJson className="h-3.5 w-3.5" /> JSON</button>
          <button onClick={reset} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5">Nouvelle</button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex gap-2 overflow-x-auto lg:col-span-2 lg:max-h-[640px] lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden" aria-label="Slides">
          {deck.slides.map((s, i) => (
            <button key={i} onClick={() => setSel(i)} aria-label={`Slide ${i + 1} : ${s.title}`} aria-current={i === idx} className={`relative w-36 flex-none overflow-hidden rounded-lg border lg:w-full ${i === idx ? 'border-violet-400 ring-2 ring-violet-500/40' : 'border-white/10 hover:border-white/30'}`}>
              {renders[i] && <SlideCanvas render={renders[i]} />}
              <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] font-bold text-white">{i + 1}</span>
              {s.degraded && <span className="absolute right-1 top-1 rounded bg-amber-500/80 px-1 text-[9px] font-bold text-black">simplifiée</span>}
            </button>
          ))}
        </div>

        <div className="space-y-3 lg:col-span-6">
          <div className="overflow-hidden rounded-xl border border-white/10 shadow-2xl">{render && <SlideCanvas render={render} />}</div>
          {slide.image && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {slide.image.status === 'ok' ? (
                <span className="flex items-center gap-1.5 text-zinc-300"><ImageIcon className="h-3.5 w-3.5 text-fuchsia-400" /> Image : {slide.image.provider} {slide.image.free ? <span className={FREE_BADGE}>Gratuit</span> : <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">Payant</span>}</span>
              ) : (
                <span className="flex items-center gap-1.5 text-zinc-400"><ImageOff className="h-3.5 w-3.5" /> Pas d'image : {slide.image.reason || 'non générée'}</span>
              )}
              {slide.image.status !== 'ok' && <button onClick={() => retryImage(idx)} disabled={busySlide} className="rounded border border-white/15 px-2 py-0.5 text-zinc-200 hover:bg-white/5 disabled:opacity-50">Réessayer l'image</button>}
            </div>
          )}
          {log.length > 0 && (
            <details className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-zinc-400">
              <summary className="cursor-pointer font-semibold text-zinc-300">Journal de génération ({log.length})</summary>
              <ul className="mt-2 space-y-1">{log.slice(-30).map((l, i) => <li key={i}>• {l}</li>)}</ul>
            </details>
          )}
        </div>

        <div className={`${CARD} space-y-3 lg:col-span-4`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-zinc-400">Slide {idx + 1} · {LAYOUT_LABEL[slide.layout]}</span>
            <select aria-label="Mise en page" value={slide.layout} onChange={(e) => regen(idx, e.target.value as LayoutId)} disabled={busySlide} className="rounded-lg border border-white/10 bg-[#0e101a] px-2 py-1 text-xs text-zinc-200" title={LAYOUT_HELP[slide.layout]}>
              {PICKABLE.map((l) => <option key={l} value={l}>{LAYOUT_LABEL[l]}</option>)}
              {slide.layout === 'sources' && <option value="sources">{LAYOUT_LABEL.sources}</option>}
            </select>
          </div>
          <div>
            <label htmlFor="slide-title" className="mb-1 block text-[11px] font-semibold text-zinc-400">Titre</label>
            <input id="slide-title" value={slide.title} onChange={(e) => patchSlide(idx, { title: e.target.value })} className={INPUT} />
          </div>
          {editableBullets && (
            <div>
              <label htmlFor="slide-bullets" className="mb-1 block text-[11px] font-semibold text-zinc-400">Points (un par ligne)</label>
              <textarea id="slide-bullets" rows={5} value={(slide.bullets ?? []).join('\n')} onChange={(e) => patchSlide(idx, { bullets: e.target.value.split('\n').filter((l) => l.trim()) })} className={`${INPUT} resize-y text-xs`} />
            </div>
          )}
          {slide.source && (
            <div>
              <label htmlFor="slide-source" className="mb-1 block text-[11px] font-semibold text-zinc-400">Source</label>
              <input id="slide-source" value={slide.source} onChange={(e) => patchSlide(idx, { source: e.target.value })} className={INPUT} />
            </div>
          )}
          <div>
            <label htmlFor="slide-notes" className="mb-1 block text-[11px] font-semibold text-zinc-400">Notes de l'orateur</label>
            <textarea id="slide-notes" rows={5} value={slide.notes} onChange={(e) => patchSlide(idx, { notes: e.target.value })} className={`${INPUT} resize-y text-xs`} />
          </div>
          <div className="space-y-2 border-t border-white/10 pt-3">
            <label htmlFor="slide-instruction" className="block text-[11px] font-semibold text-zinc-400">Demander une modification à l'IA</label>
            <div className="flex gap-2">
              <input id="slide-instruction" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Ex. plus court, ajoute un exemple" className={INPUT} onKeyDown={(e) => { if (e.key === 'Enter' && !busySlide) regen(idx); }} />
              <button onClick={() => regen(idx)} disabled={busySlide} aria-label="Régénérer la slide" className="flex flex-none items-center gap-1.5 rounded-xl bg-violet-600 px-3 text-xs font-bold text-white hover:bg-violet-500 disabled:opacity-50">{busySlide ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
