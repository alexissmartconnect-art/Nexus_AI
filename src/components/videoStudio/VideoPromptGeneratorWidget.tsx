import React, { useMemo, useRef, useState } from 'react';
import { Film, Sparkles, Copy, Check, Send, BookmarkPlus, RefreshCw, ImagePlus, X, AlertTriangle, Info } from 'lucide-react';
import { ApiKeyRecord, PromptItem } from '../../types';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import { CinematicResult, generateCinematicPrompt } from '../../lib/cinematicVideoPrompt';
import { VIDEO_MODEL_LIMITS } from '../../lib/videoModelLimits';
import { readReferenceImage } from '../../lib/readReferenceImage';
import {
  CAMERA_MOVES, CameraMove, DEFAULT_FORMAT_ID, MotionStrength, VIDEO_PROMPT_FORMATS,
  allowedDurationsFor, buildModelPrompt, formatForCopy, getVideoPromptFormat,
} from '../../lib/videoPromptFormats';
import { visibleVideoPromptFormats } from '../../lib/featureFlags';

interface VideoPromptGeneratorWidgetProps {
  /** « Envoyer au studio » : injecte le prompt dans l'orchestrateur. */
  onSendToOrchestrator?: (promptText: string, modelId?: string) => void;
  /** Ouvre le Studio vidéo prérempli (prompt, image, format, modèle) : utilisé pour « Générer avec Omni ». */
  onOpenVideoStudio?: (prompt: string, meta: { imageDataUrl?: string; aspectRatio?: string; mode?: 'text' | 'keyframe'; modelId?: string }) => void;
  onSavePrompt?: (prompt: PromptItem) => void;
  /** Clés du Coffre de l'utilisateur (la chaîne gratuite passe d'abord). */
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
  /** Utilisateur / profil courant : clé du dernier modèle vidéo choisi. */
  userKey?: string | null;
}

const choiceKey = (userKey?: string | null) => `nexus.calibreurFormat:${userKey || 'anon'}`;
const loadChoice = (userKey?: string | null) => {
  try { return getVideoPromptFormat(typeof localStorage === 'undefined' ? null : localStorage.getItem(choiceKey(userKey))).id; } catch { return DEFAULT_FORMAT_ID; }
};
const saveChoice = (userKey: string | null | undefined, id: string) => {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(choiceKey(userKey), id); } catch { /* stockage indisponible */ }
};

const field = 'w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-rose-500/50';

export const VideoPromptGeneratorWidget: React.FC<VideoPromptGeneratorWidgetProps> = ({
  onSendToOrchestrator,
  onOpenVideoStudio,
  onSavePrompt,
  apiKeys = [],
  defaultModel = 'agnes/agnes-2.5-flash',
  userKey,
}) => {
  const [idea, setIdea] = useState('');
  const [modelId, setModelId] = useState<string>(() => loadChoice(userKey));
  const fmt = getVideoPromptFormat(modelId);
  const [aspect, setAspect] = useState('16:9');
  const [duration, setDuration] = useState<number>(5);
  const [camera, setCamera] = useState<CameraMove>('none');
  const [motion, setMotion] = useState<MotionStrength>('medium');
  const [style, setStyle] = useState('');
  const [negative, setNegative] = useState('');
  const [dialogue, setDialogue] = useState('');
  const [dialogueLang, setDialogueLang] = useState('French');
  const [seed, setSeed] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const durations = allowedDurationsFor(fmt, !!image);
  const [ai, setAi] = useState<CinematicResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickModel = (id: string) => { setModelId(id); saveChoice(userKey, id); setAi(null); };

  const result = useMemo(() => buildModelPrompt(fmt.id, {
    idea, aspect, durationSec: duration, camera, motion, style, negative, dialogue, dialogueLang,
    seed: seed.trim() === '' ? null : Number(seed), hasImage: !!image,
  }), [fmt.id, idea, aspect, duration, camera, motion, style, negative, dialogue, dialogueLang, seed, image]);

  const output = ai ? { ...result, prompt: ai.text } : result;
  const text = idea.trim() ? formatForCopy(output) : '';

  const handleImage = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try { setImage(await readReferenceImage(file)); } catch (e) { setError((e as Error).message || 'Image illisible.'); }
  };

  /** Rédaction IA (chaîne gratuite d'abord) au format natif du modèle quand ses limites sont connues. */
  const handleAi = async () => {
    setAiBusy(true);
    setError(null);
    try {
      const target = VIDEO_MODEL_LIMITS.find((m) => m.id === fmt.id);
      setAi(await generateCinematicPrompt([idea, style && `Style : ${style}`].filter(Boolean).join('\n'), {
        llm: makeClientLlm(apiKeys),
        models: modelChain(defaultModel),
        dialogue,
        language: dialogueLang,
        image,
        mode: 'shot',
        target,
        format: 'native',
      }));
    } catch (e) {
      setError((e as Error).message || 'Rédaction impossible.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleCopy = () => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = () => {
    if (!onSavePrompt || !text) return;
    onSavePrompt({ id: `p_gen_video_${Date.now()}`, cat: 'video', title: `${fmt.label} – ${idea.slice(0, 40)}`, model: fmt.label, text, isCustom: true, color: 'rose' });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-b from-[#140d18] via-[#0f111d] to-[#0a0c16] p-4 sm:p-6 shadow-2xl space-y-4 text-xs">
      <div className="flex items-center gap-3 border-b border-white/10 pb-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600/20 border border-rose-500/30"><Film className="h-5 w-5 text-rose-400" /></div>
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white">Générateur &amp; Calibreur Vidéo IA</h3>
          <p className="text-zinc-400">Ton idée + le modèle visé → le prompt au format officiel de ce modèle.</p>
        </div>
      </div>

      {/* 1. Idée + modèle */}
      <div className="space-y-2">
        <label className="block font-semibold text-zinc-300" htmlFor="video-idea">Ton idée</label>
        <textarea id="video-idea" data-testid="video-idea" value={idea} onChange={(e) => { setIdea(e.target.value); setAi(null); }} rows={3}
          placeholder="Ex : A lone surfer paddles out at dawn as a huge wave rises behind him" className={`${field} resize-y`} />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-zinc-300">
            <span className="font-semibold">Modèle</span>
            <select data-testid="cine-target" value={fmt.id} onChange={(e) => pickModel(e.target.value)} className={`${field} w-auto`}>
              {visibleVideoPromptFormats(VIDEO_PROMPT_FORMATS).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </label>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" data-testid="cine-image-input"
            onChange={(e) => { void handleImage(e.target.files?.[0]); e.target.value = ''; }} />
          {image ? (
            <span className="relative inline-flex">
              <img src={image} alt="Image de référence" className="h-8 w-8 rounded-lg object-cover border border-white/20" />
              <button type="button" aria-label="Retirer l'image" onClick={() => setImage(null)} className="absolute -top-1.5 -right-1.5 rounded-full bg-black/80 p-0.5 text-white cursor-pointer"><X className="h-3 w-3" /></button>
            </span>
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">
              <ImagePlus className="h-3.5 w-3.5" /><span>Image (facultatif)</span>
            </button>
          )}
          <button type="button" onClick={handleAi} disabled={aiBusy || !idea.trim()} title="Enrichit l'idée avec un modèle gratuit, au format du modèle choisi"
            className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
            {aiBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>{aiBusy ? 'Rédaction…' : 'Enrichir avec l’IA (gratuit)'}</span>
          </button>
        </div>
      </div>

      {/* 2. Réglages avancés */}
      <details data-testid="video-advanced" className="rounded-xl border border-white/10 bg-black/20 p-3 text-zinc-300">
        <summary className="cursor-pointer font-semibold">Réglages avancés (format, durée, caméra, style, négatif)</summary>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="space-y-1"><span>Format</span>
            <select data-testid="adv-aspect" value={aspect} onChange={(e) => setAspect(e.target.value)} className={field}>
              {['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].map((a) => <option key={a} value={a}>{a}{fmt.aspects.includes(a) ? '' : ' (non pris en charge)'}</option>)}
            </select>
          </label>
          <label className="space-y-1"><span>Durée</span>
            <select data-testid="adv-duration" value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={field}>
              {Array.from(new Set([...durations, duration])).sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d} s{durations.includes(d) ? '' : ' (hors limites)'}</option>)}
            </select>
          </label>
          <label className="space-y-1"><span>Caméra</span>
            <select data-testid="adv-camera" value={camera} onChange={(e) => setCamera(e.target.value as CameraMove)} className={field}>
              {CAMERA_MOVES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="space-y-1"><span>Intensité du mouvement</span>
            <select data-testid="adv-motion" value={motion} onChange={(e) => setMotion(e.target.value as MotionStrength)} className={field}>
              <option value="low">Douce</option><option value="medium">Moyenne</option><option value="high">Forte</option>
            </select>
          </label>
          <label className="space-y-1"><span>Style / lumière</span>
            <input data-testid="adv-style" value={style} onChange={(e) => setStyle(e.target.value)} placeholder="golden hour, 35mm film, shallow depth of field" className={field} />
          </label>
          <label className="space-y-1"><span>Seed {fmt.seed ? '' : '(non pris en charge)'}</span>
            <input data-testid="adv-seed" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value.replace(/[^0-9]/g, ''))} placeholder="aléatoire" className={field} />
          </label>
          <label className="space-y-1 sm:col-span-2 lg:col-span-3"><span>Prompt négatif {fmt.maxNegativeChars ? `(≤ ${fmt.maxNegativeChars} caractères)` : '(non pris en charge par ce modèle)'}</span>
            <input data-testid="adv-negative" value={negative} onChange={(e) => setNegative(e.target.value)} placeholder="blur, watermark, distorted hands" className={field} />
          </label>
          <label className="space-y-1 sm:col-span-2"><span>Réplique exacte {fmt.audio ? '' : '(modèle muet)'}</span>
            <input data-testid="adv-dialogue" value={dialogue} onChange={(e) => setDialogue(e.target.value)} placeholder="« La mer reviendra »" className={field} />
          </label>
          <label className="space-y-1"><span>Langue de la réplique {fmt.id === 'minimax-h3' ? '(balise <d>[Langue])' : ''}</span>
            <select data-testid="adv-dialogue-lang" value={dialogueLang} onChange={(e) => setDialogueLang(e.target.value)} className={field}>
              {['French', 'English', 'Spanish', 'Italian', 'German', 'Portuguese', 'Chinese', 'Japanese', 'Korean', 'Russian', 'Arabic'].map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
        </div>
      </details>

      {/* 3. Résultat */}
      <div data-testid="cinematic-prompt" className="rounded-xl border border-rose-500/30 bg-black/30 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-rose-300">Prompt pour {fmt.label}{ai ? ' · enrichi par l’IA' : ''}</span>
          <div className="flex gap-2">
            <button type="button" onClick={handleCopy} disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}<span>{copied ? 'Copié' : 'Copier'}</span>
            </button>
            {onSavePrompt && (
              <button type="button" onClick={handleSave} disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
                <BookmarkPlus className="h-3.5 w-3.5" /><span>{saved ? 'Enregistré' : 'Sauvegarder'}</span>
              </button>
            )}
            {onOpenVideoStudio && fmt.id === 'gemini-omni-flash' && (
              <button type="button" data-testid="omni-generate" title="Ouvre le Studio vidéo avec ce prompt et Gemini Omni présélectionné : le coût exact s’affiche avant tout envoi."
                onClick={() => onOpenVideoStudio(output.prompt, { ...(image ? { imageDataUrl: image, mode: 'keyframe' as const } : {}), aspectRatio: aspect === '9:16' ? '9:16' : '16:9', modelId: 'gemini:gemini-omni-1.2-flash' })}
                disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-50 cursor-pointer">
                <Send className="h-3.5 w-3.5" /><span>Générer avec Omni</span>
              </button>
            )}
            {onSendToOrchestrator && (
              <button type="button" data-testid="send-to-studio" onClick={() => onSendToOrchestrator(text)} disabled={!text} className="flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer">
                <Send className="h-3.5 w-3.5" /><span>Envoyer au studio</span>
              </button>
            )}
          </div>
        </div>
        <pre data-testid="calibrated-output" className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-zinc-200 min-h-[3rem]">{text || 'Écris ton idée : le prompt calibré s’affiche ici.'}</pre>
        {ai && <button type="button" onClick={() => setAi(null)} className="text-[11px] text-zinc-400 underline cursor-pointer">Revenir au gabarit</button>}
        {ai && !ai.check.ok && <p className="text-amber-300">Format IA à vérifier : {ai.check.errors.join(' · ')}</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}
        {result.warnings.length > 0 && idea.trim() && (
          <ul data-testid="calibrated-warnings" className="space-y-1 text-amber-300">
            {result.warnings.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />{w}</li>)}
          </ul>
        )}
        <div data-testid="why-format" className="flex gap-1.5 rounded-lg bg-white/5 p-2 text-zinc-400">
          <Info className="h-3.5 w-3.5 shrink-0 mt-px" />
          <div>
            <p><span className="font-semibold text-zinc-300">Pourquoi ce format : </span>{fmt.why}</p>
            <p className="mt-1">Ordre : {fmt.order}</p>
            <p className="mt-1">Sources (vérifiées le {fmt.checkedAt}) : {fmt.sources.map((s, n) => (
              <React.Fragment key={s.url}>{n > 0 && ' · '}<a href={s.url} target="_blank" rel="noreferrer" className="underline hover:text-zinc-200">{s.title}</a></React.Fragment>
            ))}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
