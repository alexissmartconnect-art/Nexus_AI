import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, FileJson, FileText, ImageOff, Image as ImageIcon, Loader2, Plus, RefreshCw, Sparkles, Wand2, X } from 'lucide-react';
import type { ApiKeyRecord } from '../../types';
import { THEME_LIST, getTheme, suggestTheme } from '../../lib/deck/themes';
import { LAYOUT_IDS, type Deck, type DeckSlide, type LayoutId, type ThemeId } from '../../lib/deck/types';
import { LANGUAGES, TONES, LAYOUT_HELP, type Tone } from '../../lib/deck/prompts';
import { buildDeckFromOutline, generateOutline, regenerateImage, regenerateSlide, type GenerationEvent } from '../../lib/deck/generate';
import { DEFAULT_IMAGE_LEVEL, IMAGE_LEVELS, VISUAL_LAYOUTS, OPTIONAL_IMAGE_LAYOUTS, defaultSlideCount, detectLanguage, splitUserInput, type ImageLevel } from '../../lib/deck/imagePrompts';
import { layoutDeck } from '../../lib/deck/layouts';
import { makeClientImageFn, makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import { downloadJson, downloadPdf, downloadPptx } from '../../lib/deck/download';
import { SlideCanvas } from './SlideCanvas';

const LAYOUT_LABEL: Record<LayoutId, string> = {
  cover: 'Couverture', agenda: 'Sommaire', section: 'Chapitre', bullets: 'Puces', image_split: 'Texte + image', two_column: 'Deux colonnes', stats: 'Chiffres clés',
  big_number: 'Chiffre phare', timeline: 'Chronologie', comparison: 'Comparaison', quote: 'Citation', chart: 'Graphique', table: 'Tableau', closing: 'Conclusion', sources: 'Sources',
};
const PICKABLE: LayoutId[] = LAYOUT_IDS.filter((l) => l !== 'sources');
const CAN_HAVE_IMAGE: LayoutId[] = [...VISUAL_LAYOUTS, ...OPTIONAL_IMAGE_LAYOUTS];

const STEPS = [
  { id: 'outline', label: 'Plan' },
  { id: 'slides', label: 'Contenu' },
  { id: 'images', label: 'Images' },
  { id: 'export', label: 'Export' },
] as const;

const FREE_BADGE = 'inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300';
const CARD = 'rounded-2xl border border-white/10 bg-[#12131e] p-5 shadow-xl';
const INPUT = 'w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none';

interface Props {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
}

type Phase = 'form' | 'working' | 'result';

export const DeckStudio: React.FC<Props> = ({ apiKeys = [], defaultModel = 'agnes/agnes-2.5-flash' }) => {
  const [phase, setPhase] = useState<Phase>('form');
  // Un seul champ obligatoire : idée courte OU texte/document collé.
  const [text, setText] = useState('');
  // Options (repliées) : valeurs « auto » par défaut.
  const [slideCount, setSlideCount] = useState(0); // 0 = auto
  const [tone, setTone] = useState<Tone>('professionnel');
  const [language, setLanguage] = useState('auto');
  const [themeChoice, setThemeChoice] = useState<ThemeId | 'auto'>('auto');
  const [withImages, setWithImages] = useState(true);
  const [imageLevel, setImageLevel] = useState<ImageLevel>(DEFAULT_IMAGE_LEVEL);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [sourceText, setSourceText] = useState<string | undefined>();
  const [sel, setSel] = useState(0);
  const [progress, setProgress] = useState<GenerationEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [instruction, setInstruction] = useState('');
  const [busySlide, setBusySlide] = useState(false);
  const [busyImage, setBusyImage] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const models = useMemo(() => modelChain(defaultModel), [defaultModel]);
  const llm = useMemo(() => makeClientLlm(apiKeys), [apiKeys]);
  const imageFn = useMemo(() => makeClientImageFn(), []);
  const renders = useMemo(() => (deck ? layoutDeck(deck) : []), [deck]);

  const generateAll = async () => {
    const raw = text.trim();
    if (!raw) {
      setError('Écris une idée ou colle un texte, puis clique sur « Générer ma présentation ».');
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setNotice(null);
    setProgress({ stage: 'outline', done: 0, total: 1, message: 'Création du plan…' });
    setPhase('working');
    try {
      const { topic, sourceText: src } = splitUserInput(raw);
      const lang = language === 'auto' ? detectLanguage(raw) : language;
      const theme: ThemeId = themeChoice === 'auto' ? suggestTheme(`${topic} ${raw.slice(0, 600)}`) : themeChoice;
      const input = { topic, slideCount: slideCount || defaultSlideCount(src), tone, language: lang, withImages, imageLevel, sourceText: src };
      setSourceText(src);
      const opt = { llm, models, signal: ac.signal, onProgress: setProgress, imageFn };
      const o = await generateOutline(input, opt);
      const r = await buildDeckFromOutline(o.outline, { ...input, theme }, opt);
      setDeck(r.deck);
      setLog([...o.log, ...r.log]);
      setSel(0);
      setProgress({ stage: 'done', done: 1, total: 1, message: 'Présentation prête' });
      setPhase('result');
      const missing = r.deck.slides.filter((x) => x.image && x.image.status !== 'ok').length;
      if (r.degradedCount) setNotice(`${r.degradedCount} slide(s) simplifiée(s) après échec du modèle (aucun chiffre inventé). Utilise « Régénérer » sur la slide.`);
      else if (missing && withImages) setNotice(`${missing} image(s) non générée(s) (quota gratuit ou service indisponible) : la mise en page reste propre, sans fausse image. Utilise « Régénérer l'image » sur la slide.`);
    } catch (e) {
      if (ac.signal.aborted) setNotice('Génération annulée.');
      else setError((e as Error).message || 'Échec de la génération.');
      setPhase('form');
    }
  };

  const patchSlide = (i: number, patch: Partial<DeckSlide>) => setDeck((d) => (d ? { ...d, slides: d.slides.map((s, k) => (k === i ? { ...s, ...patch } : s)) } : d));

  const regen = async (index: number, layout?: LayoutId) => {
    if (!deck) return;
    setBusySlide(true);
    setError(null);
    try {
      const slide = await regenerateSlide(deck, index, instruction.trim() || 'Améliore et reformule cette slide.', { tone, sourceText, layout }, { llm, models, imageFn: withImages ? imageFn : undefined });
      patchSlide(index, slide);
      setInstruction('');
    } catch (e) {
      setError((e as Error).message || 'Régénération impossible.');
    } finally {
      setBusySlide(false);
    }
  };

  /** Régénère (ou ajoute) l'image d'une slide, éventuellement avec un prompt modifié par l'utilisateur. */
  const redoImage = async (index: number, prompt?: string) => {
    if (!deck) return;
    setBusyImage(true);
    setError(null);
    try {
      const next = await regenerateImage(deck, index, imageFn, { prompt });
      patchSlide(index, { image: next });
      if (next.status !== 'ok') setNotice(`Image non générée : ${next.reason || 'service indisponible'}. Réessaie dans une minute (quota gratuit).`);
      else if (next.reason) setNotice(next.reason);
      setEditingPrompt(false);
    } finally {
      setBusyImage(false);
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
    setProgress(null);
    setNotice(null);
    setError(null);
    setEditingPrompt(false);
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
    const stage = progress?.stage ?? 'outline';
    const visible = STEPS.filter((st) => st.id !== 'images' || withImages);
    const current = stage === 'done' ? 'export' : stage;
    const curIdx = Math.max(0, visible.findIndex((st) => st.id === current));
    const pct = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
    return (
      <div className="space-y-4">
        <div className={`${CARD} flex flex-col items-center gap-5 py-10 text-center`}>
          <ol className="flex w-full max-w-lg items-center justify-between" aria-label="Progression">
            {visible.map((st, i) => (
              <li key={st.id} aria-current={i === curIdx ? 'step' : undefined} className="flex flex-1 flex-col items-center gap-1.5">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${i < curIdx ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300' : i === curIdx ? 'border-violet-400 bg-violet-500/30 text-white' : 'border-white/15 text-zinc-500'}`}>
                  {i < curIdx ? <Check className="h-3.5 w-3.5" /> : i === curIdx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i + 1}
                </span>
                <span className={`text-[11px] font-semibold ${i <= curIdx ? 'text-white' : 'text-zinc-500'}`}>{st.label}</span>
              </li>
            ))}
          </ol>
          <div className="text-sm font-semibold text-white">{progress?.message || 'Préparation…'}</div>
          <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-white/10"><div className="h-full bg-violet-500 transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="max-w-md text-xs text-zinc-400">
            {stage === 'images' ? 'Images : services gratuits d\'abord (Agnes, FLUX…), à cadence limitée pour respecter les quotas. Sans fausse image en cas d\'échec.' : 'Modèles gratuits d\'abord, avec bascule automatique si l\'un d\'eux échoue.'}
          </p>
          <button onClick={() => abortRef.current?.abort()} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5">Annuler</button>
        </div>
      </div>
    );
  }

  if (phase === 'form') {
    const auto = themeChoice === 'auto';
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {banner}
        <div className={`${CARD} space-y-4`}>
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white"><Sparkles className="h-4 w-4 text-violet-400" /> Nouvelle présentation</h3>
            <span className={FREE_BADGE}><Check className="h-3 w-3" /> Gratuit d'abord</span>
          </div>
          <div>
            <label htmlFor="deck-text" className="mb-1 block text-xs font-semibold text-zinc-300">Ton idée, ou colle un texte / un document</label>
            <textarea id="deck-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex. Pitch investisseurs pour une application de livraison de repas locaux — ou colle ici un rapport, des notes, un article…" className={`${INPUT} resize-y`} onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') generateAll(); }} />
          </div>
          <button onClick={generateAll} disabled={!text.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40">
            <Wand2 className="h-4 w-4" /> Générer ma présentation
          </button>
          <p className="text-[11px] leading-relaxed text-zinc-500">Tout est automatique : plan, rédaction, thème, mise en page, images IA gratuites, notes d'orateur et sources. Tu pourras ensuite retoucher chaque slide et télécharger en PowerPoint ou PDF.</p>

          <details className="group rounded-xl border border-white/10 bg-black/20 p-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-semibold text-zinc-300">
              <span>Personnaliser <span className="font-normal text-zinc-500">(optionnel)</span></span>
              <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
            </summary>
            <div className="mt-4 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="deck-count" className="mb-1 block text-xs font-semibold text-zinc-300">Slides : {slideCount || 'auto (~10)'}</label>
                  <input id="deck-count" type="range" min={0} max={15} value={slideCount} onChange={(e) => { const v = Number(e.target.value); setSlideCount(v > 0 && v < 5 ? 5 : v); }} className="w-full accent-violet-500" />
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
                    <option value="auto" className="bg-[#121422]">Automatique (celle de ton texte)</option>
                    {LANGUAGES.map((l) => <option key={l.id} value={l.id} className="bg-[#121422]">{l.label}</option>)}
                  </select>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 px-3 py-3">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-xs text-zinc-200"><ImageIcon className="h-4 w-4 text-fuchsia-400" /> Illustrer avec des images IA <span className={FREE_BADGE}>Agnes gratuit d'abord</span></span>
                  <input type="checkbox" checked={withImages} onChange={(e) => setWithImages(e.target.checked)} className="h-4 w-4 accent-violet-500" aria-label="Illustrer avec des images IA" />
                </label>
                {withImages && (
                  <div role="radiogroup" aria-label="Niveau d'illustration" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {IMAGE_LEVELS.filter((l) => l.id !== 'none').map((l) => (
                      <button key={l.id} type="button" role="radio" aria-checked={imageLevel === l.id} onClick={() => setImageLevel(l.id)} className={`rounded-lg border px-2.5 py-2 text-left transition ${imageLevel === l.id ? 'border-violet-400 bg-violet-500/15' : 'border-white/10 hover:border-white/30'}`}>
                        <div className="text-[11px] font-semibold text-white">{l.label}</div>
                        <div className="text-[10px] text-zinc-500">{l.hint}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">Thème visuel</span>
                  <button type="button" role="radio" aria-checked={auto} onClick={() => setThemeChoice('auto')} className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${auto ? 'border-violet-400 bg-violet-500/20 text-white' : 'border-white/15 text-zinc-400 hover:text-white'}`}>Automatique</button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Thème visuel">
                  {THEME_LIST.map((t) => (
                    <button key={t.id} type="button" role="radio" aria-checked={themeChoice === t.id} onClick={() => setThemeChoice(t.id)} className={`overflow-hidden rounded-xl border text-left transition ${themeChoice === t.id ? 'border-violet-400 ring-2 ring-violet-500/40' : 'border-white/10 hover:border-white/30'}`}>
                      <div style={{ background: `#${t.bg}` }} className="relative aspect-video p-2">
                        <div style={{ background: `#${t.accent}` }} className="mb-1 h-0.5 w-5" />
                        <div style={{ color: `#${t.text}`, fontFamily: t.headingFont === 'Georgia' ? 'Georgia, serif' : undefined }} className="text-[10px] font-bold leading-tight">Titre fort</div>
                      </div>
                      <div className="bg-black/40 px-2 py-1"><div className="text-[10px] font-semibold text-white">{t.name}</div></div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </details>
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
          <select aria-label="Thème" value={deck.theme} onChange={(e) => { setDeck({ ...deck, theme: e.target.value as ThemeId }); }} className="rounded-lg border border-white/10 bg-[#0e101a] px-2 py-1.5 text-xs text-zinc-200">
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
            <button key={i} onClick={() => { setSel(i); setEditingPrompt(false); }} aria-label={`Slide ${i + 1} : ${s.title}`} aria-current={i === idx} className={`relative w-36 flex-none overflow-hidden rounded-lg border lg:w-full ${i === idx ? 'border-violet-400 ring-2 ring-violet-500/40' : 'border-white/10 hover:border-white/30'}`}>
              {renders[i] && <SlideCanvas render={renders[i]} />}
              <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] font-bold text-white">{i + 1}</span>
              {s.degraded && <span className="absolute right-1 top-1 rounded bg-amber-500/80 px-1 text-[9px] font-bold text-black">simplifiée</span>}
            </button>
          ))}
        </div>

        <div className="space-y-3 lg:col-span-6">
          <div className="overflow-hidden rounded-xl border border-white/10 shadow-2xl">{render && <SlideCanvas render={render} />}</div>
          {CAN_HAVE_IMAGE.includes(slide.layout) && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {slide.image?.status === 'ok' ? (
                  <span className="flex items-center gap-1.5 text-zinc-300"><ImageIcon className="h-3.5 w-3.5 text-fuchsia-400" /> Image : {slide.image.provider} {slide.image.free ? <span className={FREE_BADGE}>Gratuit</span> : <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">Payant</span>}</span>
                ) : slide.image ? (
                  <span className="flex items-center gap-1.5 text-zinc-400"><ImageOff className="h-3.5 w-3.5" /> Pas d'image : {slide.image.reason || 'non générée'}</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-zinc-400"><ImageOff className="h-3.5 w-3.5" /> Cette slide n'a pas d'image.</span>
                )}
                <span className="flex-1" />
                {slide.image ? (
                  <>
                    <button onClick={() => redoImage(idx)} disabled={busyImage} className="flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-50">{busyImage ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />} Régénérer l'image</button>
                    <button onClick={() => { setPromptDraft(slide.image?.prompt ?? ''); setEditingPrompt((v) => !v); }} className="rounded-lg border border-white/15 px-2 py-1 font-semibold text-zinc-200 hover:bg-white/5">Modifier le prompt d'image</button>
                    <button onClick={() => patchSlide(idx, { image: undefined })} className="rounded-lg px-2 py-1 text-zinc-400 hover:text-red-300">Retirer</button>
                  </>
                ) : (
                  <button onClick={() => redoImage(idx, `Conceptual illustration of: ${slide.title}`)} disabled={busyImage} className="flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 font-semibold text-zinc-200 hover:bg-white/5 disabled:opacity-50">{busyImage ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Ajouter une image IA</button>
                )}
              </div>
              {editingPrompt && slide.image && (
                <div className="space-y-2">
                  <label htmlFor="image-prompt" className="block text-[11px] font-semibold text-zinc-400">Prompt d'image (en anglais de préférence ; le style du deck est ajouté automatiquement, sans texte ni logo)</label>
                  <textarea id="image-prompt" rows={3} value={promptDraft} onChange={(e) => setPromptDraft(e.target.value)} className={`${INPUT} resize-y text-xs`} />
                  <div className="flex gap-2">
                    <button onClick={() => redoImage(idx, promptDraft)} disabled={busyImage || !promptDraft.trim()} className="rounded-lg bg-violet-600 px-3 py-1.5 font-bold text-white hover:bg-violet-500 disabled:opacity-50">Appliquer et régénérer</button>
                    <button onClick={() => setEditingPrompt(false)} className="rounded-lg border border-white/15 px-3 py-1.5 text-zinc-300 hover:bg-white/5">Annuler</button>
                  </div>
                </div>
              )}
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
