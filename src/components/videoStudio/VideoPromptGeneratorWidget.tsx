import React, { useState } from 'react';
import {
  Film,
  Sparkles,
  Copy,
  Check,
  Send,
  Sliders,
  Camera,
  Sun,
  Eye,
  Volume2,
  BookmarkPlus,
  RefreshCw,
  Zap,
  ImagePlus,
  X,
} from 'lucide-react';
import { ApiKeyRecord, PromptItem } from '../../types';
import { H3CameraType, H3_CAMERA_TYPES } from '../../lib/promptStructures';
import { AspectRatio, VideoEngine, buildVideoPrompt } from '../../lib/videoPromptBuilder';
import { Fl2vaGenerateResult, generateFl2vaPrompt } from '../../lib/fl2vaGenerate';
import { makeClientLlm, modelChain } from '../../lib/deck/llmAdapter';
import { StoryWindowsPanel } from './StoryWindowsPanel';
import { CinematicResult, VideoPromptFormat, generateCinematicPrompt, splitCinematicStory } from '../../lib/cinematicVideoPrompt';
import { getVideoModelGuide, splitNativeStory } from '../../lib/videoModelGuides';
import { VIDEO_MODEL_LIMITS, getVideoModelLimits, loadVideoModelChoice, saveVideoModelChoice, videoModelLimitsLine } from '../../lib/videoModelLimits';

/** Lit l'image de référence et la réduit (1024 px max, JPEG) pour rester léger dans la requête gratuite. */
async function readReferenceImage(file: File, maxSide = 1024): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choisis un fichier image.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image illisible.'));
      el.src = url;
    });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image illisible.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface VideoPromptGeneratorWidgetProps {
  onSendToOrchestrator?: (promptText: string, modelId?: string) => void;
  onSavePrompt?: (prompt: PromptItem) => void;
  defaultEngine?: VideoEngine;
  /** Clés du Coffre de l'utilisateur (la chaîne gratuite passe d'abord). */
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
  /** Utilisateur / profil courant : la clé du dernier modèle vidéo choisi. */
  userKey?: string | null;
}

export const VideoPromptGeneratorWidget: React.FC<VideoPromptGeneratorWidgetProps> = ({
  onSendToOrchestrator,
  onSavePrompt,
  defaultEngine = 'ltx2',
  apiKeys = [],
  defaultModel = 'agnes/agnes-2.5-flash',
  userKey,
}) => {
  const [engine, setEngine] = useState<VideoEngine>(defaultEngine);
  const [subjectAction, setSubjectAction] = useState('A cyberpunk runner sprints across rain-slicked rooftops and leaps over a glowing neon billboard');
  const [cameraMovement, setCameraMovement] = useState('The camera tracks forward from a low angle, keeping pace with the runner');
  const [framing, setFraming] = useState('Low-angle wide shot on a 35mm lens with shallow depth of field, set on Tokyo rooftops at night');
  const [lightingVibe, setLightingVibe] = useState('Cyan and magenta neon light haloes the rain, with wet reflections on the asphalt');
  const [motionDynamics, setMotionDynamics] = useState('His jacket flutters in the wind and water droplets fly off his sleeves with every stride');
  const [audioDialogue, setAudioDialogue] = useState('Heavy breathing, rain splashing on concrete and a distant siren');
  const [h3Type, setH3Type] = useState<H3CameraType>('Tracking Shot');
  const [h3Amp, setH3Amp] = useState<'small' | 'medium' | 'large'>('medium');
  const [h3Speed, setH3Speed] = useState<'slow' | 'normal' | 'fast'>('normal');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [durationSec, setDurationSec] = useState(5);
  const [isCopied, setIsCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // MiniMax Hailuo H3 (FL2VA) : champs du formalisme + conversion automatique d'une demande simple
  const [h3Request, setH3Request] = useState('');
  const [h3Language, setH3Language] = useState('French');
  const [h3HasRef, setH3HasRef] = useState(false);
  const [charName, setCharName] = useState('');
  const [charAppearance, setCharAppearance] = useState('');
  const [dialogueText, setDialogueText] = useState('');
  const [voiceDesc, setVoiceDesc] = useState('');
  const [aiResult, setAiResult] = useState<Fl2vaGenerateResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [h3Mode, setH3Mode] = useState<'scene' | 'story'>('scene');
  const storyMode = engine === 'minimax_h3' && h3Mode === 'story';
  const [cineIdea, setCineIdea] = useState('');
  const [cineLang, setCineLang] = useState('Français');
  const [cineDialogue, setCineDialogue] = useState('');
  const [cineResult, setCineResult] = useState<CinematicResult | null>(null);
  const [cineBusy, setCineBusy] = useState(false);
  const [cineError, setCineError] = useState<string | null>(null);
  const [cineCopied, setCineCopied] = useState(false);
  const [cineMode, setCineMode] = useState<'shot' | 'story'>('shot');
  const [cineImage, setCineImage] = useState<string | null>(null);
  const [cineFormat, setCineFormat] = useState<VideoPromptFormat>('native');
  const [cineTarget, setCineTarget] = useState<string>(() => loadVideoModelChoice(userKey));
  const target = getVideoModelLimits(cineTarget);
  const guide = getVideoModelGuide(target.id);
  const pickTarget = (id: string) => { setCineTarget(id); saveVideoModelChoice(userKey, id); };
  const cineFileRef = React.useRef<HTMLInputElement>(null);

  const handleCineImage = async (file: File | undefined) => {
    if (!file) return;
    setCineError(null);
    try {
      setCineImage(await readReferenceImage(file));
    } catch (e) {
      setCineError((e as Error).message || 'Image illisible.');
    }
  };

  const handleCinematic = async () => {
    setCineBusy(true);
    setCineError(null);
    try {
      setCineResult(await generateCinematicPrompt(cineIdea, {
        llm: makeClientLlm(apiKeys),
        models: modelChain(defaultModel),
        language: cineLang,
        dialogue: cineDialogue,
        image: cineImage,
        mode: cineMode,
        target,
        format: cineFormat,
      }));
    } catch (e) {
      setCineError((e as Error).message || 'Génération impossible.');
    } finally {
      setCineBusy(false);
    }
  };

  const handleFormalise = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await generateFl2vaPrompt(h3Request, {
        llm: makeClientLlm(apiKeys),
        models: modelChain(defaultModel),
        hasReference: h3HasRef,
        language: h3Language,
        dialogue: dialogueText.trim() ? true : undefined,
      });
      setAiResult(res);
    } catch (e) {
      setAiError((e as Error).message || 'Conversion impossible.');
    } finally {
      setAiBusy(false);
    }
  };

  // Preset quick subjects (phrases anglaises complètes : le modèle lit des phrases, pas des mots-clés)
  const PRESET_SCENARIOS = [
    {
      label: 'Poursuite sur les toits',
      subject: 'A cyberpunk runner sprints across rain-slicked rooftops and leaps over a glowing neon billboard',
      camera: 'The camera tracks forward from a low angle, keeping pace with the runner',
      framing: 'Low-angle wide shot on a 35mm lens with shallow depth of field, set on Tokyo rooftops at night',
      lighting: 'Cyan and magenta neon light haloes the rain, with wet reflections on the asphalt',
      motion: 'His jacket flutters in the wind and water droplets fly off his sleeves with every stride',
      audio: 'Heavy breathing, rain splashing on concrete and a distant siren',
      h3: 'Tracking Shot' as H3CameraType,
    },
    {
      label: 'Portrait émotionnel',
      subject: 'A tired astronaut looks through the helmet visor as a single tear rolls down her cheek',
      camera: 'The camera pushes in slowly toward her eyes',
      framing: 'Extreme close-up on an 85mm lens with a razor-thin focal plane on her iris',
      lighting: 'Cold Earth glow rims her face while harsh sunlight reflects off the gold-tinted visor',
      motion: 'Her lower lip trembles and her pupils widen as she exhales',
      audio: 'Muffled radio crackle and the steady rhythm of a respirator',
      h3: 'Push In' as H3CameraType,
    },
    {
      label: 'Vol FPV glaciaire',
      subject: 'An FPV drone dives through a narrow icy crevasse, kicking up powder snow along the walls',
      camera: 'The camera dives forward and performs one fast barrel roll',
      framing: 'Ultra-wide first-person view from the drone, deep inside a blue glacial canyon',
      lighting: 'Low sun rays refract through translucent blue ice, throwing bright streaks across the walls',
      motion: 'Powder snow spirals in the drone wake and the walls blur past at high speed',
      audio: 'Howling alpine wind and the high whine of the drone motors',
      h3: 'POV' as H3CameraType,
    },
    {
      label: 'Orchidée bioluminescente',
      subject: 'A bioluminescent orchid slowly unfolds its petals and releases glowing spores into the air',
      camera: 'The camera orbits the flower in a smooth half circle',
      framing: 'Macro close-up on a 100mm lens in an enchanted twilight rainforest',
      lighting: 'Deep violet light pulses along emerald veins in the petals while soft rays filter through the canopy',
      motion: 'The petals open in gentle waves and the spores drift upward in slow spirals',
      audio: 'Soft crickets and a faint chime that swells as the petals open',
      h3: 'Arc Shot' as H3CameraType,
    },
  ];

  // Apply scenario
  const handleApplyPreset = (sc: typeof PRESET_SCENARIOS[0]) => {
    setSubjectAction(sc.subject);
    setCameraMovement(sc.camera);
    setFraming(sc.framing);
    setLightingVibe(sc.lighting);
    setMotionDynamics(sc.motion);
    setAudioDialogue(sc.audio);
    setH3Type(sc.h3);
  };

  // Prompt composé selon la structure officielle du moteur (voir src/lib/promptStructures.ts)
  const built = React.useMemo(
    () =>
      buildVideoPrompt(engine, {
        framing,
        subjectAction,
        lighting: lightingVibe,
        motion: motionDynamics,
        camera: cameraMovement,
        h3Camera: { type: h3Type, amplitude: h3Amp, speed: h3Speed },
        audio: audioDialogue,
        character: { name: charName || undefined, appearance: charAppearance || undefined },
        dialogue: dialogueText.trim() ? { text: dialogueText, language: h3Language, voice: voiceDesc || undefined } : undefined,
        hasReference: h3HasRef,
        durationSec,
        aspectRatio,
      }),
    [charName, charAppearance, dialogueText, h3Language, voiceDesc, h3HasRef, engine, framing, subjectAction, lightingVibe, motionDynamics, cameraMovement, h3Type, h3Amp, h3Speed, audioDialogue, durationSec, aspectRatio],
  );
  const useAi = engine === 'minimax_h3' && !!aiResult;
  const generatedPrompt = useAi ? aiResult!.text : built.text;
  const shownCheck = useAi ? aiResult!.check : built.check;

  const handleCopy = () => {
    navigator.clipboard.writeText(generatedPrompt);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleSave = () => {
    if (!onSavePrompt) return;
    const newItem: PromptItem = {
      id: `p_gen_video_${Date.now()}`,
      cat: 'video',
      title: `Prompt ${engine === 'minimax_h3' ? 'MINIMAX H3' : engine.toUpperCase()} - ${subjectAction.slice(0, 30)}...`,
      model: engine === 'ltx2' ? 'LTX-2.3 (Lightricks)' : engine === 'minimax_h3' ? 'MiniMax Hailuo H3 (FL2VA Pruned 20B)' : engine === 'krea' ? 'Krea 2 / Realtime 14B' : 'Kling 4.0',
      text: generatedPrompt,
      isCustom: true,
      color: 'rose',
    };
    onSavePrompt(newItem);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="rounded-2xl border border-rose-500/30 bg-gradient-to-b from-[#140d18] via-[#0f111d] to-[#0a0c16] p-4 sm:p-6 shadow-2xl space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-rose-600 to-pink-600 p-0.5 shadow-lg shadow-rose-600/30">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#120e1a]">
              <Film className="h-5 w-5 text-rose-400" />
            </div>
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <span>Générateur &amp; Calibreur Vidéo IA</span>
              <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] font-bold border border-rose-500/30">
                11 modèles · image de référence
              </span>
            </h3>
            <p className="text-xs text-zinc-400">
              Un seul générateur pour tous les modèles : ton idée, une image facultative, le modèle cible → le prompt au format officiel de l'éditeur.
            </p>
          </div>
        </div>

      </div>

      <div data-testid="cinematic-prompt" className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="cine-idea" className="font-semibold text-rose-200 flex items-center gap-1.5">
            <Film className="h-3.5 w-3.5" />
            <span>Prompt vidéo cinématographique</span>
          </label>
          <div role="radiogroup" aria-label="Mode" className="flex rounded-lg border border-white/10 overflow-hidden">
            {([['shot', 'Plan unique'], ['story', 'Idée → histoire complète']] as const).map(([m, l]) => (
              <button key={m} type="button" role="radio" aria-checked={cineMode === m} onClick={() => setCineMode(m)}
                className={`px-2 py-1 font-semibold cursor-pointer ${cineMode === m ? 'bg-rose-600 text-white' : 'text-zinc-300 hover:bg-white/10'}`}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <select aria-label="Modèle vidéo cible" data-testid="cine-target" value={target.id} onChange={(e) => pickTarget(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white focus:outline-none focus:border-rose-500">
            {VIDEO_MODEL_LIMITS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <p data-testid="cine-target-limits" className="mt-1 text-[11px] text-zinc-400" title={`Source : ${target.source} · vérifié le ${target.checkedAt}`}>{videoModelLimitsLine(target)}</p>
          <p data-testid="cine-guide" className="mt-0.5 text-[11px] text-zinc-500">Guide officiel : {guide.structure.split(' : ')[0].slice(0, 140)}{guide.structure.length > 140 ? '…' : ''} · <a href={guide.source.split(' ; ')[0]} target="_blank" rel="noreferrer" className="underline">source</a> (vérifié le {guide.checkedAt})</p>
        </div>
        <textarea
          id="cine-idea"
          value={cineIdea}
          onChange={(e) => setCineIdea(e.target.value)}
          rows={2}
          placeholder={cineMode === 'story'
            ? 'Ton idée en une phrase, ex : un robot jardinier découvre la dernière fleur de la ville'
            : 'Ex : une vieille pêcheuse répare son filet au lever du soleil et dit « La mer reviendra »'}
          className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500 font-sans"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input ref={cineFileRef} type="file" accept="image/*" className="hidden" data-testid="cine-image-input"
            onChange={(e) => { void handleCineImage(e.target.files?.[0]); e.target.value = ''; }} />
          {cineImage ? (
            <span className="relative inline-flex">
              <img src={cineImage} alt="Image de référence" className="h-9 w-9 rounded-lg object-cover border border-white/20" />
              <button type="button" aria-label="Retirer l'image" onClick={() => setCineImage(null)}
                className="absolute -top-1.5 -right-1.5 rounded-full bg-black/80 p-0.5 text-white cursor-pointer"><X className="h-3 w-3" /></button>
            </span>
          ) : (
            <button type="button" onClick={() => cineFileRef.current?.click()} title="Image de référence (sujet, look, décor, style)"
              className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">
              <ImagePlus className="h-3.5 w-3.5" /><span>Image</span>
            </button>
          )}
          <button
            onClick={handleCinematic}
            disabled={cineBusy || !cineIdea.trim()}
            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-pink-600 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
          >
            {cineBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>{cineBusy ? 'Génération…' : cineMode === 'story' ? 'Créer l\'histoire' : 'Générer le prompt'}</span>
          </button>
        </div>
        <details className="text-zinc-300">
          <summary className="cursor-pointer font-semibold">Personnaliser</summary>
          <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
            <label className="flex items-center gap-1.5 md:col-span-2">
              <span>Format</span>
              <select data-testid="cine-format" value={cineFormat} onChange={(e) => setCineFormat(e.target.value as VideoPromptFormat)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
                <option value="native">Guide officiel du modèle (recommandé)</option>
                <option value="cinematic">Cinématique 3 sections (description, son, musique)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <span>Langue du dialogue</span>
              <select value={cineLang} onChange={(e) => setCineLang(e.target.value)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
                {['Français', 'English', 'Español', 'Deutsch', 'Italiano', 'Português', '日本語'].map((l) => (<option key={l} value={l}>{l}</option>))}
              </select>
            </label>
            <input value={cineDialogue} onChange={(e) => setCineDialogue(e.target.value)} placeholder="Réplique exacte (facultatif)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
          </div>
        </details>
        {cineError && <p className="text-red-300">⛔ {cineError}</p>}
        {cineResult && (
          <div className="space-y-2">
            <p className={cineResult.check.ok ? 'text-emerald-300' : 'text-amber-300'}>
              {cineResult.check.ok ? `✅ Format respecté${cineMode === 'story' ? ` · ${(cineFormat === 'native' ? splitNativeStory(cineResult.text) : splitCinematicStory(cineResult.text)).length} plans` : ''}${cineResult.model ? ` (${cineResult.model})` : ''}.` : `⚠️ Format incomplet après une relance : ${cineResult.check.errors.join(' ')}`}
            </p>
            <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-black/50 p-3 text-zinc-100 font-mono text-[11px]">{cineResult.text}</pre>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { navigator.clipboard.writeText(cineResult.text); setCineCopied(true); setTimeout(() => setCineCopied(false), 2000); }} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">
                {cineCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}<span>{cineCopied ? 'Copié' : 'Copier'}</span>
              </button>
              {onSendToOrchestrator && (
                <button onClick={() => onSendToOrchestrator(cineResult.text)} className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">
                  <Send className="h-3.5 w-3.5" /><span>Envoyer au chat</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <details data-testid="video-expert" className="rounded-xl border border-white/10 p-3 text-xs text-zinc-300">
        <summary className="cursor-pointer font-semibold">Mode expert : calibreurs manuels (LTX, MiniMax H3, Krea, Kling)</summary>
        <div className="mt-3 space-y-5">
        {/* Choix du calibreur manuel */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
          <button
            onClick={() => setEngine('ltx2')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'ltx2'
                ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            🎬 LTX-2.3
          </button>
          <button
            onClick={() => setEngine('minimax_h3')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'minimax_h3'
                ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            🌪️ MiniMax H3
          </button>
          <button
            onClick={() => setEngine('krea')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'krea'
                ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            ⚡ Krea
          </button>
          <button
            onClick={() => setEngine('kling')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'kling'
                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            🎥 Kling 4.0
          </button>
        </div>
      {engine === 'minimax_h3' && (
        <div role="tablist" className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10 text-xs">
          <button role="tab" aria-selected={h3Mode === 'scene'} onClick={() => setH3Mode('scene')} className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${h3Mode === 'scene' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'}`}>
            Scène unique
          </button>
          <button role="tab" aria-selected={h3Mode === 'story'} onClick={() => setH3Mode('story')} className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${h3Mode === 'story' ? 'bg-amber-600 text-white' : 'text-zinc-400 hover:text-white hover:bg-white/5'}`}>
            Histoire → fenêtres
          </button>
        </div>
      )}

      {storyMode && <StoryWindowsPanel apiKeys={apiKeys} defaultModel={defaultModel} />}

      {engine === 'minimax_h3' && !storyMode && (
        <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
          <label className="font-semibold text-amber-200 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Décris ta scène en quelques mots (français ou autre) : l'IA gratuite la convertit au format FL2VA (#!PROMPT!)</span>
          </label>
          <textarea
            value={h3Request}
            onChange={(e) => setH3Request(e.target.value)}
            rows={2}
            placeholder={'Ex : Kwark le canard est furieux sur son yacht et crie "Mon dîner est brûlé !"'}
            className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-sans"
          />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-zinc-300">
              <span>Langue des répliques</span>
              <select value={h3Language} onChange={(e) => setH3Language(e.target.value)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
                {['French', 'English', 'Spanish', 'German', 'Italian', 'Portuguese', 'Japanese'].map((l) => (<option key={l} value={l}>{l}</option>))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
              <input type="checkbox" checked={h3HasRef} onChange={(e) => setH3HasRef(e.target.checked)} />
              <span>Image de référence jointe (Picture 1)</span>
            </label>
            <button
              onClick={handleFormalise}
              disabled={aiBusy || !h3Request.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 px-3 py-1.5 font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              {aiBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              <span>{aiBusy ? 'Conversion…' : 'Convertir avec l\'IA (gratuit d\'abord)'}</span>
            </button>
            {aiResult && (
              <button onClick={() => setAiResult(null)} className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 font-bold text-zinc-200 cursor-pointer">
                Revenir au constructeur
              </button>
            )}
          </div>
          {aiError && <p className="text-red-300">⛔ {aiError}</p>}
          {aiResult && (
            <p className={aiResult.degraded ? 'text-amber-300' : 'text-emerald-300'}>
              {aiResult.degraded ? '⚠️ Repli procédural (aucun modèle exploitable) : relis et enrichis la scène.' : `✅ Converti${aiResult.model ? ` par ${aiResult.model}` : ''} et vérifié.`}
              {aiResult.log.length > 0 && <span className="text-zinc-400"> · {aiResult.log.join(' · ')}</span>}
            </p>
          )}
          <details className="text-zinc-300">
            <summary className="cursor-pointer font-semibold">Constructeur manuel (personnage, voix, réplique exacte)</summary>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
              <input value={charName} onChange={(e) => { setCharName(e.target.value); setAiResult(null); }} placeholder="Nom du personnage (ex. Kwark)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
              <input value={voiceDesc} onChange={(e) => { setVoiceDesc(e.target.value); setAiResult(null); }} placeholder="Voix (ex. deep, raspy, sarcastic male voice)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
              <input value={charAppearance} onChange={(e) => { setCharAppearance(e.target.value); setAiResult(null); }} placeholder="Apparence détaillée (anglais)" className="md:col-span-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
              <input value={dialogueText} onChange={(e) => { setDialogueText(e.target.value); setAiResult(null); }} placeholder="Réplique exacte (jamais modifiée)" className="md:col-span-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white" />
            </div>
          </details>
        </div>
      )}

      {!storyMode && (
      <>
      {/* Quick Scenario Presets */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          <span>Scènes d'exemple :</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESET_SCENARIOS.map((sc, idx) => (
            <button
              key={idx}
              onClick={() => handleApplyPreset(sc)}
              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 hover:border-rose-500/40 text-xs text-zinc-300 hover:text-white transition-all cursor-pointer active:scale-95"
            >
              {sc.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Parameters Form Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Subject & Physical Action */}
        <div className="md:col-span-2 space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5 text-rose-400" />
            <span>Sujet et action (une phrase en anglais)</span>
          </label>
          <textarea
            value={subjectAction}
            onChange={(e) => setSubjectAction(e.target.value)}
            rows={2}
            className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500 leading-relaxed font-sans"
            placeholder="Décrivez précisément ce qui se passe..."
          />
        </div>

        {/* Camera Movement */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Camera className="h-3.5 w-3.5 text-pink-400" />
            <span>{engine === 'minimax_h3' ? 'Caméra H3 (type, amplitude, vitesse)' : 'Mouvement de caméra (une phrase en anglais)'}</span>
          </label>
          {engine === 'minimax_h3' ? (
            <div className="grid grid-cols-3 gap-2">
              <select value={h3Type} onChange={(e) => setH3Type(e.target.value as H3CameraType)} className="rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-white focus:outline-none focus:border-amber-500">
                {H3_CAMERA_TYPES.map((t) => (<option key={t} value={t}>{t}</option>))}
              </select>
              <select value={h3Amp} onChange={(e) => setH3Amp(e.target.value as 'small' | 'medium' | 'large')} className="rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-white focus:outline-none focus:border-amber-500">
                <option value="small">small</option><option value="medium">medium</option><option value="large">large</option>
              </select>
              <select value={h3Speed} onChange={(e) => setH3Speed(e.target.value as 'slow' | 'normal' | 'fast')} className="rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-white focus:outline-none focus:border-amber-500">
                <option value="slow">slow</option><option value="normal">normal</option><option value="fast">fast</option>
              </select>
            </div>
          ) : (
            <input
              type="text"
              value={cameraMovement}
              onChange={(e) => setCameraMovement(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
          )}
        </div>

        {/* Optics & Framing */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-cyan-400" />
            <span>Cadrage, focale et décor (une phrase en anglais)</span>
          </label>
          <input
            type="text"
            value={framing}
            onChange={(e) => setFraming(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Lighting & Atmosphere */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Sun className="h-3.5 w-3.5 text-amber-400" />
            <span>Éclairage et ambiance (une phrase en anglais)</span>
          </label>
          <input
            type="text"
            value={lightingVibe}
            onChange={(e) => setLightingVibe(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Physics & Motion Dynamics */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-violet-400" />
            <span>Dynamique : physique, vitesse, expressions</span>
          </label>
          <input
            type="text"
            value={motionDynamics}
            onChange={(e) => setMotionDynamics(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Audio / Stems (LTX-2 Native) */}
        {engine !== 'krea' && (
          <div className="md:col-span-2 space-y-1.5">
            <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Audio : ambiance et bruitages (LTX-2, H3 et Kling génèrent le son)</span>
            </label>
            <input
              type="text"
              value={audioDialogue}
              onChange={(e) => setAudioDialogue(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
              placeholder="Ex: Respiration saccadée, pluie sur le béton..."
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1.5 text-zinc-300">
          <span>Durée</span>
          <select value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
            {[5, 6, 8, 10, 12, 15].map((d) => (<option key={d} value={d}>{d} s</option>))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-zinc-300">
          <span>Ratio</span>
          <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)} className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-white">
            <option value="16:9">16:9</option><option value="9:16">9:16</option><option value="1:1">1:1</option>
          </select>
        </label>
        <span className="text-zinc-400">Réglages à saisir dans l'outil : {built.settings}</span>
      </div>

      {/* Generated Result Output */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
            <span>✨ Prompt prêt pour {engine === 'minimax_h3' ? 'MINIMAX H3' : engine === 'krea' ? 'KREA' : engine.toUpperCase()}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-bold text-white transition-all cursor-pointer"
            >
              {isCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-zinc-300" />}
              <span>{isCopied ? 'Copié !' : 'Copier'}</span>
            </button>

            {onSavePrompt && (
              <button
                onClick={handleSave}
                className="flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1.5 text-xs font-bold text-zinc-200 transition-all cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-rose-400" />
                <span>{savedSuccess ? 'Enregistré !' : 'Sauvegarder'}</span>
              </button>
            )}

            {onSendToOrchestrator && (
              <button
                onClick={() => onSendToOrchestrator(generatedPrompt, 'gemini-3.5-flash')}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-rose-600/30 transition-all cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Envoyer au Chat</span>
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-white/15 bg-black/60 p-3.5 font-mono text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap selection:bg-rose-500/30 selection:text-white">
          {generatedPrompt}
        </div>
        {(shownCheck.errors.length > 0 || shownCheck.warnings.length > 0) && (
          <ul className="text-[11px] space-y-0.5">
            {shownCheck.errors.map((m) => (<li key={m} className="text-red-300">⛔ {m}</li>))}
            {shownCheck.warnings.map((m) => (<li key={m} className="text-amber-300">⚠️ {m}</li>))}
          </ul>
        )}
        {shownCheck.ok && shownCheck.warnings.length === 0 && (
          <p className="text-[11px] text-emerald-300">✅ Structure vérifiée (format officiel du moteur).</p>
        )}
      </div>
      </>
      )}
        </div>
      </details>
    </div>
  );
};
