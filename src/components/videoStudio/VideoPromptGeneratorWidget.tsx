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
} from 'lucide-react';
import { PromptItem } from '../../types';

interface VideoPromptGeneratorWidgetProps {
  onSendToOrchestrator?: (promptText: string, modelId?: string) => void;
  onSavePrompt?: (prompt: PromptItem) => void;
  defaultEngine?: 'ltx2' | 'minimax_h3' | 'krea2' | 'kling15';
}

export const VideoPromptGeneratorWidget: React.FC<VideoPromptGeneratorWidgetProps> = ({
  onSendToOrchestrator,
  onSavePrompt,
  defaultEngine = 'ltx2',
}) => {
  const [engine, setEngine] = useState<'ltx2' | 'minimax_h3' | 'krea2' | 'kling15'>(defaultEngine);
  const [subjectAction, setSubjectAction] = useState('Cyberpunk runner sprinting across rain-slicked Tokyo rooftops at night, jumping over a neon billboard');
  const [cameraMovement, setCameraMovement] = useState('Dynamic Low-Angle Tracking Dolly Forward');
  const [lensOptics, setLensOptics] = useState('35mm Anamorphic Lens, f/1.4 shallow depth of field, oval bokeh');
  const [lightingVibe, setLightingVibe] = useState('Cyan and Magenta neon haze, wet reflections on asphalt, volumetric fog');
  const [motionDynamics, setMotionDynamics] = useState('High kinetic momentum, realistic wind fluttering jacket, water droplets flying');
  const [audioDialogue, setAudioDialogue] = useState('Heavy breathing, distant siren echoes, rain splashing on concrete');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [durationSec, setDurationSec] = useState('5s');
  const [isCopied, setIsCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Preset quick subjects
  const PRESET_SCENARIOS = [
    {
      label: 'Cyberpunk Rooftop Chase',
      subject: 'Cyberpunk runner sprinting across rain-slicked Tokyo rooftops at night, jumping over a neon billboard',
      camera: 'Dynamic Low-Angle Tracking Dolly Forward',
      lens: '35mm Anamorphic Lens, f/1.4 shallow depth of field, oval bokeh',
      lighting: 'Cyan and Magenta neon haze, wet reflections on asphalt, volumetric fog',
      motion: 'High kinetic momentum, realistic wind fluttering jacket, water droplets flying',
      audio: 'Heavy breathing, distant siren echoes, rain splashing on concrete',
    },
    {
      label: 'Portrait Émotionnel 4K',
      subject: 'Ultra close-up emotional portrait of a tired astronaut looking through helmet visor as a single tear rolls down cheek',
      camera: 'Slow Push-In to Eyes Macro Shot',
      lens: '85mm f/1.2 Lens with razor-sharp iris focus',
      lighting: 'Stark Earth glow rim light, harsh sunlight reflections on gold-tinted visor glass',
      motion: 'Subtle micro-expressions, pupil dilation, trembling lip',
      audio: 'Muffled radio crackle, oxygen respirator heartbeat sound',
    },
    {
      label: 'Vol FPV Canyon Glaciaire',
      subject: 'High-speed FPV drone diving through narrow icy glacial crevasses with exploding powder snow',
      camera: 'High-Speed FPV Drone Dive with 180° Barrel Roll',
      lens: '18mm Ultra-Wide Angle Cinema Glass with zero distortion',
      lighting: 'Blinding glacial sun rays refracting through translucent blue ice stalactites',
      motion: 'Supersonic velocity, turbulent aerodynamic snow vortices',
      audio: 'Howling alpine blizzard winds, deep glacial rumbling vibrations',
    },
    {
      label: 'Éclosion Fleur Bioluminescente',
      subject: 'Alien bioluminescent orchid blooming in an enchanted twilight rainforest, emitting glowing spores into air',
      camera: 'Smooth 360° Circular Macro Orbit',
      lens: '100mm Macro Probe Lens, extreme optical magnification',
      lighting: 'Deep violet bioluminescence, pulsating emerald veins, soft god rays through canopy',
      motion: 'Hypnotic organic unfolding, floating glowing spore particles with fluid physics',
      audio: 'Soft organic chime hum, gentle night crickets, ambient spore resonance',
    },
  ];

  // Apply scenario
  const handleApplyPreset = (sc: typeof PRESET_SCENARIOS[0]) => {
    setSubjectAction(sc.subject);
    setCameraMovement(sc.camera);
    setLensOptics(sc.lens);
    setLightingVibe(sc.lighting);
    setMotionDynamics(sc.motion);
    setAudioDialogue(sc.audio);
  };

  // Compile formatted prompt based on selected engine
  const generatedPrompt = React.useMemo(() => {
    if (engine === 'ltx2') {
      return `[LTX Video 2.0 - Cinema Master Prompt]
[Subject & Action]: ${subjectAction}
[Camera Motion]: ${cameraMovement}, perfectly stabilized gimbal motion, no jitter
[Optics & Framing]: ${lensOptics}, cinematic composition, 4K resolution, 24fps filmic shutter
[Lighting & Color]: ${lightingVibe}, professional color grade (Arri Alexa LUT)
[Physics & Dynamics]: ${motionDynamics}, authentic mass and momentum
[Audio Stems & Sound FX]: Ambient: ${audioDialogue}
[Format]: Aspect Ratio: ${aspectRatio} | Duration: ${durationSec} | Quality: Photorealistic 8K, Master Grade`;
    }

    if (engine === 'minimax_h3') {
      return `MiniMax Video-01 (Hailuo H3 High Motion):
Cinematic 4K scene. ${subjectAction}.
Camera movement: ${cameraMovement}.
Visual aesthetics: ${lensOptics}, ${lightingVibe}.
Physics: ${motionDynamics}, natural fluid motion, hyper-realistic skin textures and micro-expressions, zero distortion, smooth 60fps rendering.
Aspect ratio: ${aspectRatio}.`;
    }

    if (engine === 'krea2') {
      return `Krea 2.0 Realtime Video Generation:
Prompt: ${subjectAction}, ${cameraMovement}, shot on ${lensOptics}.
Atmosphere: ${lightingVibe}.
Motion vector: ${motionDynamics}, seamless frame blending, high temporal coherence.
Render settings: 4k resolution, high dynamic range HDR10+, masterpiece.`;
    }

    // Kling 1.5 HD
    return `Kling 1.5 HD Video:
${subjectAction} --camera ${cameraMovement.toLowerCase()} --optics ${lensOptics} --lighting ${lightingVibe} --motion ${motionDynamics} --ar ${aspectRatio} --quality high --motion-score 8.5`;
  }, [engine, subjectAction, cameraMovement, lensOptics, lightingVibe, motionDynamics, audioDialogue, aspectRatio, durationSec]);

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
      title: `Prompt ${engine.toUpperCase()} - ${subjectAction.slice(0, 30)}...`,
      model: engine === 'ltx2' ? 'LTX Video 2.0' : engine === 'minimax_h3' ? 'MiniMax Hailuo H3' : engine === 'krea2' ? 'Krea 2.0' : 'Kling 1.5 HD',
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
                LTX-2 • MiniMax H3 • Krea 2
              </span>
            </h3>
            <p className="text-xs text-zinc-400">
              Formulation cinématographique avancée (mouvements caméra, optiques réelles, physique dynamique et stems audio).
            </p>
          </div>
        </div>

        {/* Engine Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
          <button
            onClick={() => setEngine('ltx2')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'ltx2'
                ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            🎬 LTX-2 (2.0)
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
            onClick={() => setEngine('krea2')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'krea2'
                ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            ⚡ Krea 2
          </button>
          <button
            onClick={() => setEngine('kling15')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              engine === 'kling15'
                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            🎥 Kling 1.5 HD
          </button>
        </div>
      </div>

      {/* Quick Scenario Presets */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          <span>Modèles de scènes cinématographiques pré-calibrés :</span>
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
            <span>Sujet principal &amp; Action physique exacte</span>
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
            <span>Mouvement de Caméra &amp; Stabilisation</span>
          </label>
          <input
            type="text"
            value={cameraMovement}
            onChange={(e) => setCameraMovement(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Optics & Framing */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Sliders className="h-3.5 w-3.5 text-cyan-400" />
            <span>Optique, Focale &amp; Profondeur de Champ</span>
          </label>
          <input
            type="text"
            value={lensOptics}
            onChange={(e) => setLensOptics(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Lighting & Atmosphere */}
        <div className="space-y-1.5">
          <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <Sun className="h-3.5 w-3.5 text-amber-400" />
            <span>Éclairage, Ambiance &amp; Colorimétrie</span>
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
            <span>Physique, Vitesse &amp; Dynamique</span>
          </label>
          <input
            type="text"
            value={motionDynamics}
            onChange={(e) => setMotionDynamics(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Audio / Stems (LTX-2 Native) */}
        {engine === 'ltx2' && (
          <div className="md:col-span-2 space-y-1.5">
            <label className="font-semibold text-zinc-300 flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Audio Stems &amp; Sons d'ambiance intégrés (Moteur LTX-2)</span>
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

      {/* Generated Result Output */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
            <span>✨ Prompt Calibré Prêt pour {engine.toUpperCase()}</span>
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
                onClick={() => onSendToOrchestrator(generatedPrompt, 'gemini-2.5-flash')}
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
      </div>
    </div>
  );
};
