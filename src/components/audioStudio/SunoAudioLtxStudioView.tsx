import React, { useState, useRef, useEffect } from 'react';
import {
  Music,
  Scissors,
  ShieldCheck,
  Sparkles,
  Download,
  Play,
  Pause,
  RotateCcw,
  Sliders,
  FileAudio,
  Check,
  Copy,
  Package,
  Layers,
  Wand2,
  Volume2,
  AlertTriangle,
  ArrowRight,
  Info,
  Clock,
  Settings2,
  Video,
  MicOff,
  Film,
  Lightbulb,
  FileText,
  Send,
  MessageSquare,
  Bot,
  Camera,
  Edit3,
} from 'lucide-react';
import JSZip from 'jszip';
import { ApiKeyRecord } from '../../types';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import {
  decodeAudioFile,
  generateTestSynthesizerAudio,
  anonymizeAudio,
  chunkAudioBuffer,
  audioBufferToWavBlob,
  formatTime,
  PRESET_CONFIGS,
  LTX_THEMES,
  SunoAnonymizePreset,
  LtxVisualTheme,
  AudioSliceInfo,
  DecodedAudio,
  analyzeAudioAcoustics,
  AcousticAnalysis,
} from '../../lib/audioProcessing';

interface SunoAudioLtxStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  userEmail?: string;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (text: string) => void;
}

interface PresetScenario {
  id: string;
  title: string;
  badge: string;
  icon: string;
  theme: LtxVisualTheme;
  chunkDuration: number;
  mainStory: string;
  lyricsOrVocals: string;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'cyberpunk',
    title: '⚡ Cyberpunk 2099 - Poursuite Hovercar',
    badge: 'LTX 2.0 • Synthwave',
    icon: '🌆',
    theme: 'cyberpunk_tokyo',
    chunkDuration: 20,
    mainStory: 'Un pilote renégat en veste de cuir chromée fuit des drones corporatifs dans les venelles verticales de Néo-Tokyo sous une pluie diluvienne. Poursuite en hovercar supersonique, étincelles contre les parois d\'acier, manœuvres d\'esquive extrêmes et atterrissage d\'urgence sur un héliport néon embrumé.',
    lyricsOrVocals: '[00:00] Vrombissement de réacteur et alarme sonore étouffée\n[00:20] Lancement du beat électro et voix métallique annonçant le verrouillage de cible\n[00:40] Refrain percutant avec synthés lead tranchants et voix saturée\n[01:00] Solo de guitare distordue et explosion de percussions\n[01:20] Décélération, sirènes lointaines et résonance de la pluie',
  },
  {
    id: 'dark_fantasy',
    title: '⚔️ Dark Fantasy - Éclipse de Lune Rouge',
    badge: 'Orchestral • Épique',
    icon: '🌑',
    theme: 'dark_fantasy',
    chunkDuration: 20,
    mainStory: 'Une paladine vêtue d\'une armure gravée de runes luminescentes avance seule dans la nef dévastée d\'une cathédrale gothique. Dehors, la lune de sang déclenche le réveil d\'une gigantesque gargouille de pierre vivante aux ailes spectrales.',
    lyricsOrVocals: '[00:00] Chœurs liturgiques mystiques et écho de pas d\'acier sur la dalle\n[00:20] Entrée des violoncelles menaçants et grondement sourd\n[00:40] Climax symphonique grandiose avec cors de guerre et cloche funèbre\n[01:00] Tambours de guerre martelés à un tempo rapide\n[01:20] Souffle de vent glacial et notes isolées de harpe',
  },
  {
    id: 'rap_urban',
    title: '🎤 Rap Urbain 4K - Studio & Chiaroscuro',
    badge: 'Street • 808 Trap',
    icon: '🎙️',
    theme: 'cinematic_movie',
    chunkDuration: 20,
    mainStory: 'Performance intense d\'un artiste rappeur devant un micro à lampe dans un studio underground baigné de néons ambrés et de fumée volumétrique. Transition ultra-stylisée vers un hangar désaffecté où trône un lowrider vintage crachant des étincelles.',
    lyricsOrVocals: '[00:00] Sample vinyle nostalgique et claquement de doigts\n[00:20] Couplet rapide et percutant sur un kick 808 lourd\n[00:40] Refrain mélodique avec autotune spatialisé et chœurs doublés\n[01:00] Pont énergique avec ad-libs puissants et roulements de caisse claire\n[01:20] Fade-out progressif sur le sample avec réverbération cathédrale',
  },
  {
    id: 'fpv_speed',
    title: '🏎️ Action & Vitesse FPV - Supercar',
    badge: 'Adrénaline • Techno',
    icon: '⚡',
    theme: 'action_fpv',
    chunkDuration: 20,
    mainStory: 'Une supercar aérodynamique noire mate fend la nuit sur une autoroute côtière détrempée. Caméra FPV rasant le bitume à 200 km/h, gerbes d\'eau écarlates réfléchissant les feux LED et dérapages millimétrés.',
    lyricsOrVocals: '[00:00] Montée en régime du moteur V12 et battement de cœur rapide\n[00:20] Drop techno punchy à 140 BPM et basses compressées\n[00:40] Montée en fréquence avec filtres passe-haut et tension maximale\n[01:00] Deuxième drop surpuissant avec sub-bass dévastateur\n[01:20] Ralentissement du tempo et vagues de l\'océan en arrière-plan',
  },
  {
    id: 'anime_shinkai',
    title: '🌸 Anime Nostalgie - Train au Crépuscule',
    badge: 'Lo-Fi • Émotion',
    icon: '🚅',
    theme: 'anime_lofi',
    chunkDuration: 30,
    mainStory: 'Un voyage en train de banlieue sous un ciel d\'été aux teintes d\'aquarelle pastel. Des pétales de fleurs flottent dans la lumière dorée oblique, tandis que le reflet d\'un souvenir d\'enfance s\'anime sur la vitre.',
    lyricsOrVocals: '[00:00] Notes délicates de piano droit et crépitement de bande vinyle\n[00:30] Entrée d\'une voix douce féminine et guitare acoustique feutrée\n[01:00] Montée émotionnelle avec nappe de cordes soyeuses\n[01:30] Sonnerie de passage à niveau et accord final suspendu',
  },
];

export const SunoAudioLtxStudioView: React.FC<SunoAudioLtxStudioViewProps> = ({
  apiKeys = [],
  userEmail,
  onSendToNotes,
  onSendToOrchestrator,
}) => {
  // Main Audio State
  const [sourceAudio, setSourceAudio] = useState<DecodedAudio | null>(null);
  const [acousticAnalysis, setAcousticAnalysis] = useState<AcousticAnalysis | null>(null);
  const [isDecoding, setIsDecoding] = useState<boolean>(false);
  const [decodeError, setDecodeError] = useState<string | null>(null);

  // Anonymization State
  const [anonymizePreset, setAnonymizePreset] = useState<SunoAnonymizePreset>('moderate');
  const [customSpeed, setCustomSpeed] = useState<number>(1.4);
  const [vocalCutDb, setVocalCutDb] = useState<number>(0);
  const [stereoSpread, setStereoSpread] = useState<boolean>(true);
  const [addDither, setAddDither] = useState<boolean>(true);
  const [showAdvancedDbgColor, setShowAdvanced] = useState<boolean>(false);

  const [isAnonymizing, setIsAnonymizing] = useState<boolean>(false);
  const [anonymizedBuffer, setAnonymizedBuffer] = useState<AudioBuffer | null>(null);
  const [anonymizedBlob, setAnonymizedBlob] = useState<Blob | null>(null);

  // Chunking State (LTX Video Slicer)
  const [chunkDuration, setChunkDuration] = useState<number>(20); // 20 seconds is LTX sweet spot
  const [selectedTheme, setSelectedTheme] = useState<LtxVisualTheme>('cinematic_movie');
  const [customClipSubject, setCustomClipSubject] = useState<string>('');
  const [isChunking, setIsChunking] = useState<boolean>(false);
  const [slices, setSlices] = useState<AudioSliceInfo[]>([]);

  // AI Storyboard & Video Prompt Analysis State
  const [mainStoryConcept, setMainStoryConcept] = useState<string>(
    'Un pilote renégat en veste de cuir chromée fuit des drones de surveillance corporatifs dans les venelles verticales de Néo-Tokyo sous une pluie diluvienne. Poursuite en hovercar supersonique, étincelles contre les parois d\'acier, manœuvres d\'esquive extrêmes et atterrissage d\'urgence sur un héliport néon embrumé.'
  );
  const [lyricsOrVocals, setLyricsOrVocals] = useState<string>(
    '[00:00] Vrombissement de réacteur et alarme sonore étouffée\n[00:20] Lancement du beat électro et voix métallique annonçant le verrouillage de cible\n[00:40] Refrain percutant avec synthés lead tranchants et voix saturée\n[01:00] Solo de guitare distordue et explosion de percussions\n[01:20] Décélération, sirènes lointaines et résonance de la pluie'
  );
  const [selectedAiModel, setSelectedAiModel] = useState<string>('google/gemini-2.5-flash');
  const [isAnalyzingWithAi, setIsAnalyzingWithAi] = useState<boolean>(false);
  const [aiStoryAnalysis, setAiStoryAnalysis] = useState<string | null>(null);
  const [analysisSuccessMsg, setAnalysisSuccessMsg] = useState<string | null>(null);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('cyberpunk');

  // Playback State
  const [currentlyPlayingId, setCurrentlyPlayingId] = useState<string | null>(null);
  const activeSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const [copiedPromptIdx, setCopiedPromptIdx] = useState<number | null>(null);
  const [copiedAllPrompts, setCopiedAllPrompts] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);

  // Initialize playback AudioContext
  const getPlaybackContext = (): AudioContext => {
    if (!playbackContextRef.current || playbackContextRef.current.state === 'closed') {
      playbackContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (playbackContextRef.current.state === 'suspended') {
      playbackContextRef.current.resume();
    }
    return playbackContextRef.current;
  };

  // Stop any active playback
  const stopPlayback = () => {
    if (activeSourceNodeRef.current) {
      try {
        activeSourceNodeRef.current.stop();
        activeSourceNodeRef.current.disconnect();
      } catch {}
      activeSourceNodeRef.current = null;
    }
    setCurrentlyPlayingId(null);
  };

  // Play an AudioBuffer with a unique ID
  const playBuffer = (buffer: AudioBuffer, id: string) => {
    if (currentlyPlayingId === id) {
      stopPlayback();
      return;
    }
    stopPlayback();

    const ctx = getPlaybackContext();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      if (currentlyPlayingId === id) {
        setCurrentlyPlayingId(null);
      }
    };
    source.start(0);
    activeSourceNodeRef.current = source;
    setCurrentlyPlayingId(id);
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (playbackContextRef.current && playbackContextRef.current.state !== 'closed') {
        playbackContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Update preset settings when preset changes
  useEffect(() => {
    const p = PRESET_CONFIGS[anonymizePreset];
    if (p) {
      setCustomSpeed(p.speedPercent);
      setVocalCutDb(p.vocalAttenuationDb);
      setStereoSpread(p.stereoSpread);
      setAddDither(p.addDither);
    }
  }, [anonymizePreset]);

  // Handle File Upload
  const handleFileUpload = async (file: File) => {
    stopPlayback();
    setIsDecoding(true);
    setDecodeError(null);
    setAnonymizedBuffer(null);
    setAnonymizedBlob(null);
    setSlices([]);

    try {
      const decoded = await decodeAudioFile(file);
      setSourceAudio(decoded);
      try {
        const acoustic = analyzeAudioAcoustics(decoded.buffer);
        setAcousticAnalysis(acoustic);
      } catch (e) {
        console.warn('Acoustic analysis warning:', e);
      }
    } catch (err: any) {
      console.error('Audio decode error:', err);
      setDecodeError(
        err?.message ||
          "Impossible de décoder ce fichier audio. Vérifiez qu'il s'agit d'un format valide (MP3, WAV, FLAC, OGG, M4A)."
      );
    } finally {
      setIsDecoding(false);
    }
  };

  // Load Built-in Demo Melody
  const handleLoadDemoAudio = () => {
    stopPlayback();
    setIsDecoding(true);
    setDecodeError(null);
    setAnonymizedBuffer(null);
    setAnonymizedBlob(null);
    setSlices([]);

    try {
      const buffer = generateTestSynthesizerAudio();
      setSourceAudio({
        buffer,
        fileName: 'demo_synthwave_melody.wav',
        format: 'WAV',
        duration: buffer.duration,
        sampleRate: buffer.sampleRate,
        numberOfChannels: buffer.numberOfChannels,
      });
      try {
        const acoustic = analyzeAudioAcoustics(buffer);
        setAcousticAnalysis(acoustic);
      } catch (e) {
        console.warn('Demo acoustic analysis warning:', e);
      }
    } catch (err: any) {
      setDecodeError("Erreur lors de la génération de l'audio démo.");
    } finally {
      setIsDecoding(false);
    }
  };

  // Run Anonymization DSP
  const handleRunAnonymization = async () => {
    if (!sourceAudio) return;
    stopPlayback();
    setIsAnonymizing(true);

    try {
      const resultBuffer = await anonymizeAudio(sourceAudio.buffer, {
        preset: anonymizePreset,
        speedPercent: customSpeed,
        vocalAttenuationDb: vocalCutDb,
        stereoSpread,
        spectralNotch: true,
        addDither,
      });

      const blob = audioBufferToWavBlob(resultBuffer, 16);
      setAnonymizedBuffer(resultBuffer);
      setAnonymizedBlob(blob);
    } catch (err: any) {
      alert("Erreur lors de l'anonymisation de l'audio : " + (err?.message || 'Erreur DSP'));
    } finally {
      setIsAnonymizing(false);
    }
  };

  // Apply Preset Scenario (Inspired by the original model prompts)
  const handleApplyScenario = (scenario: PresetScenario) => {
    setActiveScenarioId(scenario.id);
    setMainStoryConcept(scenario.mainStory);
    setLyricsOrVocals(scenario.lyricsOrVocals);
    setSelectedTheme(scenario.theme);
    setChunkDuration(scenario.chunkDuration);
    setCustomClipSubject(scenario.mainStory.slice(0, 80));
  };

  // Run AI Video Storyboard Analysis & Smart Audio Chunking
  const handleRunAiAnalysisAndChunking = async () => {
    const targetBuffer = anonymizedBuffer || sourceAudio?.buffer;
    if (!targetBuffer) {
      alert("Veuillez d'abord charger un fichier audio ou générer un audio de test.");
      return;
    }

    stopPlayback();
    setIsAnalyzingWithAi(true);
    setAnalysisSuccessMsg(null);

    const totalDuration = targetBuffer.duration;
    const chunkCount = Math.max(1, Math.ceil(totalDuration / chunkDuration));

    // Build human-readable timecode list for the AI prompt
    const timecodesList: string[] = [];
    for (let i = 0; i < chunkCount; i++) {
      const s = i * chunkDuration;
      const e = Math.min(totalDuration, (i + 1) * chunkDuration);
      timecodesList.push(`Morceau ${i + 1} [${formatTime(s)} - ${formatTime(e)}] (${(e - s).toFixed(1)}s)`);
    }

    const themeDef = LTX_THEMES[selectedTheme] || LTX_THEMES.cinematic_movie;

    const systemInstruction = `Tu es un réalisateur de cinéma de classe mondiale, superviseur des effets visuels et expert en prompt engineering pour LTX Video 2.0 (Lightricks), MiniMax Hailuo H3, Kling et Wan 2.1.
Ton rôle : Analyser la demande principale de clip vidéo et les repères audio/voix de l'utilisateur, puis concevoir un storyboard cinématographique d'une continuité narrative absolue, avec un prompt LTX Video en anglais STRICTEMENT ADAPTÉ À CHAQUE MORCEAU DÉCOUPÉ (${chunkDuration}s par morceau).

Règles fondamentales pour LTX Video 2.0 :
1. CONTINUITÉ NARRATIVE & VISUELLE : Le sujet principal, sa tenue, ses traits, l'ambiance et la palette de couleur doivent impérativement rester cohérents d'un plan à l'autre pour permettre un montage vidéo fluide.
2. DYNAMISME TEMPOREL SANS MORPHING : Décris une action physique continue, fluide et naturelle (évite les téléportations, changements brusques ou mouvements irréalistes).
3. STRUCTURE OBLIGATOIRE DU PROMPT LTX VIDEO (EN ANGLAIS) :
   Chaque prompt doit obligatoirement suivre cette structure dense (50 à 75 mots) :
   [Camera Movement: (ex: smooth slow forward dolly, orbiting pan, low-angle tracking shot, cinematic static)] [Subject & Physical Action: (description précise et fluide du sujet et de son action temporelle)] [Environment & Atmosphere: (décors, météo, particules, fumée, pluie, reflets)] [Lighting & Lens Optics: (ex: 35mm anamorphic lens, warm golden hour / neon chiaroscuro, photorealistic 4k 24fps, continuous natural motion physics, zero morphing)]
4. COHÉRENCE AVEC L'AUDIO / LA VOIX : Adapte l'énergie de chaque morceau (intro, couplet, montée, refrain, drop, outro) au segment temporel spécifié.
5. FORMAT DE RÉPONSE STRICT :
   Tu DOIS répondre EXCLUSIVEMENT sous la forme d'un JSON valide :
   {
     "storyAnalysis": "Résumé de la direction artistique, de la continuité visuelle et du découpage de l'énergie en français (3 à 4 phrases).",
     "clips": [
       {
         "index": 1,
         "timecode": "00:00 - 00:20",
         "energy": "intro",
         "sceneDescriptionFr": "Description claire de ce qui se passe dans ce morceau en français (1 à 2 phrases)",
         "cameraMovement": "Smooth low-angle tracking shot",
         "subjectAction": "The protagonist walks with steady determination...",
         "lightingAtmosphere": "Volumetric neon rim light and pouring rain",
         "voiceSync": "Intro musicale & souffle",
         "ltxPrompt": "[Camera Movement: ...] [Subject & Physical Action: ...] [Environment & Atmosphere: ...] [Lighting & Lens Optics: 35mm anamorphic lens, 4k 24fps, photorealistic continuous motion]"
       }
     ]
   }`;

    const userPrompt = `Voici la demande de clip musical à analyser et découper pour LTX Video 2.0 :

--- DEMANDE PRINCIPALE / SCÉNARIO DE CLIP ---
${mainStoryConcept.trim() || 'Un clip vidéo cinématographique captivant.'}

--- PAROLES / TRANSCRIPTION VOCALE / REPÈRES SONORES ---
${lyricsOrVocals.trim() || 'Non spécifié (musique instrumentale / variations sonores)'}

--- DÉCOUPAGE TEMPOREL (${chunkCount} morceaux de ${chunkDuration} secondes) ---
Durée totale du morceau : ${formatTime(totalDuration)} (${totalDuration.toFixed(1)}s)
Liste des ${chunkCount} morceaux à pourvoir en prompts synchronisés :
${timecodesList.join('\n')}

Thème visuel sélectionné : ${themeDef.label}
Ambiance de base : ${themeDef.baseAtmosphere}

Génère le JSON complet avec l'analyse narratrice et les ${chunkCount} prompts LTX Video adaptés spécifiquement à chaque tranche de ${chunkDuration}s.`;

    try {
      const aiResult = await executeOrchestratedChat({
        messages: [{ id: `ltx_req_${Date.now()}`, role: 'user', content: userPrompt, timestamp: new Date().toISOString() }],
        selectedModel: selectedAiModel,
        apiKeys: apiKeys || [],
        systemInstruction,
        userEmail,
      });

      let rawText = (aiResult.text || '').trim();
      if (rawText.startsWith('```json')) {
        rawText = rawText.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (rawText.startsWith('```')) {
        rawText = rawText.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }

      let parsedData: any = null;
      try {
        parsedData = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        if (match) {
          parsedData = JSON.parse(match[0]);
        }
      }

      if (parsedData && Array.isArray(parsedData.clips) && parsedData.clips.length > 0) {
        setAiStoryAnalysis(
          parsedData.storyAnalysis ||
            'Analyse narrative et continuité cinématographique effectuée avec succès pour LTX Video.'
        );

        const customPrompts = parsedData.clips.map((c: any) => ({
          prompt: c.ltxPrompt || `[LTX Video Clip ${c.index}] Cinematic motion, high visual fidelity, 4k.`,
          energy: (c.energy as AudioSliceInfo['energyLevel']) || 'verse',
          sceneDescriptionFr: c.sceneDescriptionFr,
          cameraMovement: c.cameraMovement,
          subjectAction: c.subjectAction,
          lightingAtmosphere: c.lightingAtmosphere,
          voiceSync: c.voiceSync,
        }));

        const chunkedSlices = chunkAudioBuffer(
          targetBuffer,
          chunkDuration,
          selectedTheme,
          mainStoryConcept,
          customPrompts
        );
        setSlices(chunkedSlices);
        setAnalysisSuccessMsg(
          `✨ Storyboard généré : ${chunkedSlices.length} morceaux et prompts synchronisés par ${aiResult.model || selectedAiModel} !`
        );
      } else {
        throw new Error('Format de réponse non conforme');
      }
    } catch (err: any) {
      console.warn('AI LTX prompt error, falling back to rich procedural storyboard:', err);
      setAiStoryAnalysis(
        `Direction Artistique Contextuelle : Analyse de la trame narrative "${mainStoryConcept.slice(
          0,
          70
        )}..." avec progression dynamique sur ${chunkCount} clips de ${chunkDuration}s.`
      );

      const chunkedSlices = chunkAudioBuffer(
        targetBuffer,
        chunkDuration,
        selectedTheme,
        mainStoryConcept
      );
      setSlices(chunkedSlices);
      setAnalysisSuccessMsg(
        `⚡ Découpage en ${chunkedSlices.length} morceaux de ${chunkDuration}s avec prompts LTX 2.0 adaptés au scénario !`
      );
    } finally {
      setIsAnalyzingWithAi(false);
    }
  };

  // Run Standard Audio Slicing (Fast procedural without LLM)
  const handleRunChunking = () => {
    const targetBuffer = anonymizedBuffer || sourceAudio?.buffer;
    if (!targetBuffer) return;

    stopPlayback();
    setIsChunking(true);

    try {
      const chunkedSlices = chunkAudioBuffer(
        targetBuffer,
        chunkDuration,
        selectedTheme,
        mainStoryConcept
      );
      setSlices(chunkedSlices);
      setAiStoryAnalysis(
        `Découpage procédural : ${chunkedSlices.length} morceaux calibrés avec progression d'énergie classique (Intro ➔ Couplet ➔ Montée ➔ Refrain ➔ Drop ➔ Outro).`
      );
      setAnalysisSuccessMsg(`Morceaux découpés avec succès (${chunkedSlices.length} tranches de ${chunkDuration}s) !`);
    } catch (err: any) {
      alert('Erreur lors du découpage audio : ' + (err?.message || 'Erreur'));
    } finally {
      setIsChunking(false);
    }
  };

  // Regenerate prompts when theme or scenario changes
  const handleRegeneratePrompts = () => {
    if (slices.length === 0) return;
    const targetBuffer = anonymizedBuffer || sourceAudio?.buffer;
    if (!targetBuffer) return;
    const chunkedSlices = chunkAudioBuffer(
      targetBuffer,
      chunkDuration,
      selectedTheme,
      mainStoryConcept
    );
    setSlices(chunkedSlices);
  };

  // Export storyboard to Notes & Prompts Library
  const handleExportToNotes = () => {
    if (!onSendToNotes || slices.length === 0) return;
    const title = `Storyboard LTX Video - ${mainStoryConcept.slice(0, 35) || 'Clips Découpés'}`;
    let content = `# STORYBOARD & CUE SHEET LTX VIDEO\n\n`;
    if (aiStoryAnalysis) {
      content += `> **Directeur Artistique & Continuité** :\n> ${aiStoryAnalysis}\n\n`;
    }
    content += `### Scénario Principal :\n${mainStoryConcept}\n\n`;
    if (lyricsOrVocals) {
      content += `### Paroles & Repères Vocaux :\n${lyricsOrVocals}\n\n`;
    }
    content += `### Morceaux Découpés (${chunkDuration}s par clip) :\n\n`;
    slices.forEach((s) => {
      content += `#### Clip ${s.index} [${s.timecode}] • ${s.energyLevel.toUpperCase()}\n`;
      if (s.sceneDescriptionFr) content += `*Mise en scène :* ${s.sceneDescriptionFr}\n\n`;
      if (s.voiceSync) content += `*Voix / Audio :* ${s.voiceSync}\n\n`;
      if (s.cameraMovement) content += `*Caméra :* ${s.cameraMovement}\n\n`;
      content += `\`\`\`text\n${s.ltxPrompt}\n\`\`\`\n\n`;
    });

    onSendToNotes(title, content);
    alert('✅ Storyboard envoyé dans la Bibliothèque de Notes & Prompts !');
  };

  // Open storyboard in Orchestrator Chat for discussion
  const handleOpenInOrchestrator = () => {
    if (!onSendToOrchestrator || slices.length === 0) return;
    const chatPrompt =
      `Voici mon storyboard découpé pour LTX Video 2.0 (${slices.length} clips de ${chunkDuration}s) :\n` +
      `Scénario : ${mainStoryConcept}\n\n` +
      `Liste des prompts par clip :\n` +
      slices.map((s) => `[Clip ${s.index} - ${s.timecode}] : ${s.ltxPrompt}`).join('\n\n') +
      `\n\nDonne-moi ton avis de réalisateur et propose-moi des ajustements d'angles de caméra pour maximiser l'impact visuel dans LTX Video.`;
    onSendToOrchestrator(chatPrompt);
  };

  // Download Single Blob
  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Download All Chunks as ZIP
  const handleDownloadAllZip = async () => {
    if (slices.length === 0) return;
    setIsZipping(true);

    try {
      const zip = new JSZip();
      const folderName = `ltx_audio_chunks_${chunkDuration}s`;
      const zipFolder = zip.folder(folderName) || zip;

      // 1. Add all chunk WAV files
      slices.forEach((slice) => {
        if (slice.blob) {
          const filename = `chunk_${String(slice.index).padStart(2, '0')}_${slice.timecode.replace(/\s+/g, '').replace(':', 'm').replace(':', 's')}.wav`;
          zipFolder.file(filename, slice.blob);
        }
      });

      // 2. Add Anonymized Full Track if available
      if (anonymizedBlob) {
        zipFolder.file('suno_anonymized_full_track.wav', anonymizedBlob);
      }

      // 3. Add LTX Video Prompts Cue Sheet (.txt)
      let cueSheetText = `# LTX VIDEO CLIP PROMPTS & AUDIO CUE SHEET\n`;
      cueSheetText += `# Source: ${sourceAudio?.fileName || 'Audio Track'}\n`;
      cueSheetText += `# Durée par clip: ${chunkDuration} secondes\n`;
      cueSheetText += `# Nombre de morceaux: ${slices.length}\n`;
      cueSheetText += `# Thème visuel: ${LTX_THEMES[selectedTheme]?.label}\n`;
      if (customClipSubject) {
        cueSheetText += `# Sujet: ${customClipSubject}\n`;
      }
      cueSheetText += `\n${'='.repeat(70)}\n\n`;

      slices.forEach((slice) => {
        cueSheetText += `[CLIP ${String(slice.index).padStart(2, '0')}] Timecode: ${slice.timecode} (${slice.duration.toFixed(1)}s) | Énergie: ${slice.energyLevel.toUpperCase()}\n`;
        cueSheetText += `PROMPT LTX VIDEO:\n${slice.ltxPrompt}\n\n`;
        cueSheetText += `${'-'.repeat(70)}\n\n`;
      });

      zipFolder.file('LTX_VIDEO_PROMPTS_CUE_SHEET.txt', cueSheetText);

      // 4. Add LTX Pinokio Batch Prompts (paragraphes séparés par une ligne vide)
      const pinokioBatchText = slices.map((s) => s.ltxPrompt.trim()).join('\n\n');
      zipFolder.file('LTX_PINOKIO_PROMPTS.txt', pinokioBatchText);

      // 5. Add LTX Director Mode Prompts (Global + Local | + Lengths Frames)
      const globalDirectorStyle = `Cinematic 4k visual fidelity, ${LTX_THEMES[selectedTheme]?.label || 'master grade cinematic LUT'}, 24fps motion coherence, high dynamic range`;
      const fps = 24;
      let directorModeText = `# LTX VIDEO DIRECTOR MODE EXPORT (Global + Local | + Lengths Frames @24fps)\n\n`;
      directorModeText += `GLOBAL_PROMPT: ${globalDirectorStyle}\n\n`;
      directorModeText += `${'='.repeat(70)}\n\n`;
      slices.forEach((slice) => {
        const frameCount = Math.round(slice.duration * fps);
        directorModeText += `Global: ${globalDirectorStyle} | Local: ${slice.ltxPrompt.trim()} | Frames: ${frameCount} (${slice.duration.toFixed(1)}s @ ${fps}fps) | Cue: ${slice.energyLevel.toUpperCase()} [${slice.timecode}]\n\n`;
      });
      zipFolder.file('LTX_DIRECTOR_PROMPTS.txt', directorModeText);

      // 6. Add JSON Structured Metadata
      const storyboardJson = JSON.stringify(
        {
          source: sourceAudio?.fileName || 'Audio Track',
          theme: selectedTheme,
          chunkDuration,
          totalDuration: sourceAudio?.duration || 0,
          clipCount: slices.length,
          globalStyle: globalDirectorStyle,
          clips: slices.map((s) => ({
            index: s.index,
            timecode: s.timecode,
            duration: s.duration,
            frames_24fps: Math.round(s.duration * 24),
            frames_25fps: Math.round(s.duration * 25),
            role: s.energyLevel,
            prompt: s.ltxPrompt,
            sceneDescriptionFr: s.sceneDescriptionFr,
            cameraMovement: s.cameraMovement,
            subjectAction: s.subjectAction,
            voiceSync: s.voiceSync,
          })),
        },
        null,
        2
      );
      zipFolder.file('LTX_STORYBOARD_DATA.json', storyboardJson);

      // Generate and download zip
      const content = await zip.generateAsync({ type: 'blob' });
      downloadBlob(content, `LTX_Audio_Chunks_${chunkDuration}s_${Date.now()}.zip`);
    } catch (err: any) {
      alert('Erreur lors de la création du ZIP : ' + (err?.message || 'Erreur'));
    } finally {
      setIsZipping(false);
    }
  };

  // Copy all prompts to clipboard
  const handleCopyAllPrompts = () => {
    if (slices.length === 0) return;
    const text = slices
      .map((s) => `--- Clip ${s.index} (${s.timecode}) ---\n${s.ltxPrompt}`)
      .join('\n\n');
    navigator.clipboard.writeText(text);
    setCopiedAllPrompts(true);
    setTimeout(() => setCopiedAllPrompts(false), 2500);
  };

  // Copy single prompt
  const handleCopySinglePrompt = (prompt: string, index: number) => {
    navigator.clipboard.writeText(prompt);
    setCopiedPromptIdx(index);
    setTimeout(() => setCopiedPromptIdx(null), 2000);
  };

  return (
    <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 py-4 sm:py-6 space-y-6 animate-in fade-in duration-300">
      {/* Studio Header Card */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/25 bg-gradient-to-r from-[#14101e] via-[#101222] to-[#0c161d] p-5 sm:p-7 shadow-2xl shadow-amber-950/20">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 h-48 w-48 rounded-full bg-gradient-to-br from-amber-500/10 to-cyan-500/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-sm">
                <ShieldCheck className="h-3.5 w-3.5" />
                Anti-Fingerprint Suno (chunks.md)
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-sm">
                <Scissors className="h-3.5 w-3.5" />
                Découpeur LTX Video &amp; Clips
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm">
                <Sparkles className="h-3.5 w-3.5" />
                100% Local &amp; Zéro Perte
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight font-['Plus_Jakarta_Sans']">
              Studio Audio Suno &amp; Découpage Clips LTX
            </h2>
            <p className="text-xs sm:text-sm text-zinc-300 max-w-3xl leading-relaxed">
              <strong>1. Anonymisez vos pistes audio</strong> pour contourner le filtre de copyright de <strong>Suno</strong> sans altération perceptible à l’oreille.
              <br />
              <strong>2. Découpez vos morceaux en parties synchronisées</strong> (20s, 30s) avec prompts cinématographiques pour générer vos clips IA dans <strong>LTX Video</strong>, Kling ou Wan2.1.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleLoadDemoAudio}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-white border border-white/15 transition-all flex items-center gap-2 cursor-pointer shadow-sm hover:scale-105"
              title="Tester immédiatement avec une mélodie synthwave 60s intégrée"
            >
              <Music className="h-4 w-4 text-amber-400" />
              <span>Charger un Audio Démo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Audio Uploader Zone */}
      <div className="rounded-2xl border border-white/10 bg-[#0d0f19] p-5 shadow-xl">
        {!sourceAudio ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className="border-2 border-dashed border-white/20 hover:border-amber-400/60 rounded-2xl p-8 sm:p-12 text-center transition-all bg-white/[0.02] hover:bg-amber-500/[0.03] cursor-pointer"
            onClick={() => document.getElementById('audioFileInput')?.click()}
          >
            <input
              id="audioFileInput"
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
              }}
            />

            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500/20 to-cyan-500/20 border border-white/15 mb-4 shadow-lg">
              <FileAudio className="h-8 w-8 text-amber-300" />
            </div>

            <h3 className="text-base sm:text-lg font-bold text-white mb-1">
              Glissez-déposez votre audio ici, ou cliquez pour parcourir
            </h3>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto mb-4">
              Compatible MP3, WAV, FLAC, OGG, M4A, AAC, WebM. Traitement 100% sécurisé et instantané dans votre navigateur.
            </p>

            <div className="flex flex-wrap justify-center gap-2 text-[11px] text-zinc-500">
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/5">Qualité studio conservée</span>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/5">Zéro upload serveur</span>
              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/5">Découpage sans clic audio</span>
            </div>

            {isDecoding && (
              <div className="mt-4 flex items-center justify-center gap-2 text-amber-400 text-sm font-semibold">
                <RotateCcw className="h-4 w-4 animate-spin" />
                <span>Décodage du fichier audio en mémoire...</span>
              </div>
            )}

            {decodeError && (
              <div className="mt-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2 justify-center">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{decodeError}</span>
              </div>
            )}
          </div>
        ) : (
          /* Active Audio Track Banner */
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-white/[0.04] border border-white/10">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400 shrink-0">
                <FileAudio className="h-6 w-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm sm:text-base font-bold text-white truncate max-w-xs sm:max-w-md">
                    {sourceAudio.fileName}
                  </h4>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-bold text-amber-300 uppercase">
                    {sourceAudio.format}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-medium text-zinc-300">
                    {sourceAudio.sampleRate} Hz • {sourceAudio.numberOfChannels === 2 ? 'Stéréo' : 'Mono'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Durée totale : <span className="text-white font-semibold">{formatTime(sourceAudio.duration)}</span> ({sourceAudio.duration.toFixed(1)} secondes)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={() => playBuffer(sourceAudio.buffer, 'source_audio')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-md ${
                  currentlyPlayingId === 'source_audio'
                    ? 'bg-amber-400 text-black animate-pulse'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {currentlyPlayingId === 'source_audio' ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-white" />
                    <span>Écouter l'Original</span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  stopPlayback();
                  setSourceAudio(null);
                  setAcousticAnalysis(null);
                  setAnonymizedBuffer(null);
                  setAnonymizedBlob(null);
                  setSlices([]);
                }}
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Changer de fichier audio"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {sourceAudio && acousticAnalysis && (
        <div className="rounded-2xl border border-cyan-500/30 bg-[#080d1a] p-5 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold">
                <Music className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white font-['Plus_Jakarta_Sans'] flex items-center gap-2">
                  <span>Rapport Acoustique Physique &amp; Suggestions Suno</span>
                  <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
                    Mesures Réelles
                  </span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Caractéristiques physiques calculées sans simulation (RMS, crête, dynamique, tempo par autocorrélation)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(acousticAnalysis.sunoRecommendedPrompt);
                  alert('Prompt Suno copié dans le presse-papier !');
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 text-xs font-semibold hover:bg-cyan-500/30 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copier Prompt Suno</span>
              </button>
            </div>
          </div>

          {/* Real Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-[10px] uppercase font-mono text-zinc-400 block">Tempo Détecté</span>
              <span className="text-lg font-black text-amber-300 font-mono">
                {acousticAnalysis.estimatedBpm} <span className="text-xs font-normal text-zinc-400">BPM</span>
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-[10px] uppercase font-mono text-zinc-400 block">Plage Dynamique</span>
              <span className="text-lg font-black text-cyan-300 font-mono">
                {acousticAnalysis.dynamicRangeDb.toFixed(1)} <span className="text-xs font-normal text-zinc-400">dB</span>
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-[10px] uppercase font-mono text-zinc-400 block">Niveau RMS Moyen</span>
              <span className="text-lg font-black text-emerald-300 font-mono">
                {(acousticAnalysis.rmsLevel * 100).toFixed(1)}%
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <span className="text-[10px] uppercase font-mono text-zinc-400 block">Profil d'Énergie</span>
              <span className="text-sm font-black text-fuchsia-300 uppercase tracking-wider font-mono">
                {acousticAnalysis.energyProfile}
              </span>
            </div>
          </div>

          {/* Recommended Suno Prompt & Musical Structure */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span>Prompt / Tags Suno Recommandés</span>
              </span>
              <p className="text-xs font-mono text-zinc-200 select-all bg-white/[0.02] p-2 rounded-lg border border-white/5 leading-relaxed">
                {acousticAnalysis.sunoRecommendedPrompt}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-400" />
                <span>Structure Musicale Recommandée</span>
              </span>
              <div className="text-[11px] font-mono text-zinc-300 space-y-0.5">
                {acousticAnalysis.musicalStructureSuggestion.map((step, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="text-indigo-400 font-bold">•</span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {sourceAudio && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ================= SECTION 1: ANONYMISATION SUNO ================= */}
          <div className="rounded-2xl border border-amber-500/20 bg-[#0d0f1a] p-5 sm:p-6 shadow-xl flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                      1. Anonymisation Audio Suno
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Technologie chunks.md/#suno • Contourne le filtre copyright
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setShowAdvanced(!showAdvancedDbgColor)}
                  className="text-xs text-zinc-400 hover:text-amber-300 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>{showAdvancedDbgColor ? 'Masquer réglages' : 'Affiner'}</span>
                </button>
              </div>

              {/* Presets Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(Object.keys(PRESET_CONFIGS) as SunoAnonymizePreset[]).map((key) => {
                  const cfg = PRESET_CONFIGS[key];
                  const isSelected = anonymizePreset === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setAnonymizePreset(key)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative ${
                        isSelected
                          ? 'border-amber-400 bg-amber-500/15 shadow-md shadow-amber-500/10'
                          : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.06] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-white flex items-center gap-1.5">
                          {key === 'instrumental' && <MicOff className="h-3.5 w-3.5 text-rose-400" />}
                          {cfg.label}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                            isSelected ? 'bg-amber-400 text-black' : 'bg-white/10 text-zinc-400'
                          }`}
                        >
                          {cfg.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                        {cfg.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Advanced Fine Tuning */}
              {showAdvancedDbgColor && (
                <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-300">Micro-décalage Vitesse &amp; Hauteur :</span>
                    <span className="text-amber-300 font-bold">+{customSpeed.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="4.0"
                    step="0.1"
                    value={customSpeed}
                    onChange={(e) => setCustomSpeed(parseFloat(e.target.value))}
                    className="w-full accent-amber-400 h-1.5 bg-zinc-700 rounded-lg cursor-pointer"
                  />

                  {anonymizePreset === 'instrumental' && (
                    <div className="space-y-1.5 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">Atténuation bande vocale :</span>
                        <span className="text-rose-300 font-bold">-{vocalCutDb} dB</span>
                      </div>
                      <input
                        type="range"
                        min="4"
                        max="24"
                        step="1"
                        value={vocalCutDb}
                        onChange={(e) => setVocalCutDb(parseInt(e.target.value, 10))}
                        className="w-full accent-rose-400 h-1.5 bg-zinc-700 rounded-lg cursor-pointer"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-white/10">
                    <label className="flex items-center gap-2 cursor-pointer text-zinc-300">
                      <input
                        type="checkbox"
                        checked={stereoSpread}
                        onChange={(e) => setStereoSpread(e.target.checked)}
                        className="accent-amber-400 rounded"
                      />
                      <span>Dispersion de phase stéréo (Anti-mono hash)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-zinc-300">
                      <input
                        type="checkbox"
                        checked={addDither}
                        onChange={(e) => setAddDither(e.target.checked)}
                        className="accent-amber-400 rounded"
                      />
                      <span>Dither TPDF inaudible (-80dB)</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Status / Output Result */}
              {anonymizedBuffer && (
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 shrink-0">
                      <Check className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-200">
                        Piste anonymisée avec succès !
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Durée : {formatTime(anonymizedBuffer.duration)} • Prête pour upload Suno
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => playBuffer(anonymizedBuffer, 'anonymized_audio')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                        currentlyPlayingId === 'anonymized_audio'
                          ? 'bg-emerald-400 text-black'
                          : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                      }`}
                    >
                      {currentlyPlayingId === 'anonymized_audio' ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>Écouter</span>
                        </>
                      )}
                    </button>

                    {anonymizedBlob && (
                      <button
                        onClick={() =>
                          downloadBlob(
                            anonymizedBlob,
                            `suno_anonymized_${sourceAudio.fileName.replace(/\.[^/.]+$/, '')}.wav`
                          )
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-white flex items-center gap-1.5 transition-all cursor-pointer"
                        title="Télécharger la piste complète anonymisée (WAV Sans perte)"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Télécharger</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Run Anonymization Button */}
            <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 flex items-center gap-1">
                <Info className="h-3.5 w-3.5" />
                Rendu offline Web Audio ultra-rapide
              </span>

              <button
                onClick={handleRunAnonymization}
                disabled={isAnonymizing}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-extrabold text-xs sm:text-sm shadow-lg shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all disabled:opacity-40 flex items-center gap-2 cursor-pointer"
              >
                {isAnonymizing ? (
                  <>
                    <RotateCcw className="h-4 w-4 animate-spin" />
                    <span>Traitement DSP en cours...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Anonymiser pour Suno</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* ================= SECTION 2: DÉCOUPEUR & PROMPTS LTX VIDEO IA ================= */}
          <div className="rounded-2xl border border-cyan-500/20 bg-[#0d0f1a] p-5 sm:p-6 shadow-xl flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    <Scissors className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans'] flex items-center gap-2">
                      2. Découpeur &amp; Prompts LTX Video
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-cyan-300" />
                        Analyse IA Active
                      </span>
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Morceaux de 20s / 30s • Synchronisation clips &amp; vidéo IA (LTX 2.0, Wan 2.1, Kling)
                    </p>
                  </div>
                </div>

                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  {anonymizedBuffer ? 'Source : Anonymisée' : 'Source : Originale'}
                </span>
              </div>

              {/* EXEMPLES PRÉDÉFINIS (Ancien Modèle Avant Refonte) */}
              <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
                    <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                    Exemples de Scénarios (Ancien Modèle Avant Refonte) :
                  </span>
                  <span className="text-[10px] text-zinc-400">Tester en 1 clic</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {PRESET_SCENARIOS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleApplyScenario(sc)}
                      className={`px-2.5 py-2 rounded-lg text-left text-xs font-semibold border transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                        activeScenarioId === sc.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-white shadow-sm shadow-cyan-500/20'
                          : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="font-bold truncate text-[11px]">{sc.title}</span>
                      <span className="text-[9px] text-cyan-300/80 font-mono">{sc.badge}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* DEMANDE PRINCIPALE DU CLIENT (ANALYSEE PAR LES IA) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Bot className="h-3.5 w-3.5 text-cyan-400" />
                    Demande Principale / Scénario de clip (Analysée par les IA) :
                  </label>
                  <span className="text-[10px] text-zinc-400">
                    {mainStoryConcept.length} car.
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={mainStoryConcept}
                  onChange={(e) => setMainStoryConcept(e.target.value)}
                  placeholder="Décrivez l'histoire, le protagoniste, l'ambiance ou le concept du clip. L'IA va analyser cette trame et créer une continuité temporelle plan par plan pour chaque tranche de 20s/30s..."
                  className="w-full bg-[#121422] border border-cyan-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-400 leading-relaxed font-sans"
                />
              </div>

              {/* PAROLES / TRANSCRIPTION VOCALE / REPÈRES MUSICAUX */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <MicOff className="h-3.5 w-3.5 text-rose-400" />
                    Paroles / Transcription de la voix ou repères musicaux (Optionnel) :
                  </label>
                  <span className="text-[10px] text-zinc-500">Pour synchronisation exacte</span>
                </div>
                <textarea
                  rows={2}
                  value={lyricsOrVocals}
                  onChange={(e) => setLyricsOrVocals(e.target.value)}
                  placeholder="Collez les paroles de la chanson ou les variations vocales (voix féminine, montée, refrain saturé) pour synchroniser chaque plan..."
                  className="w-full bg-[#121422] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-400 font-mono text-[11px] leading-relaxed"
                />
              </div>

              {/* GRID CONTROLS: DURATION + THEME + AI MODEL */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Durée */}
                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                    Durée par clip :
                  </label>
                  <div className="grid grid-cols-2 gap-1">
                    {[20, 30].map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        onClick={() => setChunkDuration(dur)}
                        className={`py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          chunkDuration === dur
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {dur}s {dur === 20 && '⭐ (LTX)'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Style Visuel */}
                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                    Style Visuel LTX :
                  </label>
                  <select
                    value={selectedTheme}
                    onChange={(e) => setSelectedTheme(e.target.value as LtxVisualTheme)}
                    className="w-full bg-[#121422] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    {(Object.keys(LTX_THEMES) as LtxVisualTheme[]).map((thmKey) => (
                      <option key={thmKey} value={thmKey}>
                        {LTX_THEMES[thmKey].icon} {LTX_THEMES[thmKey].label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Modèle IA */}
                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                    Moteur d'Analyse IA :
                  </label>
                  <select
                    value={selectedAiModel}
                    onChange={(e) => setSelectedAiModel(e.target.value)}
                    className="w-full bg-[#121422] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="google/gemini-2.5-flash">⚡ Gemini 2.5 Flash (Recommandé)</option>
                    <option value="anthropic/claude-3.7-sonnet">🎬 Claude 3.7 Sonnet (Cinéma)</option>
                    <option value="deepseek/deepseek-chat">🔥 DeepSeek Chat (Dense)</option>
                    <option value="meta-llama/llama-3.3-70b-instruct:free">🆓 Llama 3.3 70B (Free)</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Slices Estimate */}
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-zinc-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  <span>
                    Estimation :{' '}
                    <strong className="text-white">
                      {Math.ceil(
                        (anonymizedBuffer?.duration || sourceAudio.duration) / chunkDuration
                      )}{' '}
                      morceaux
                    </strong>{' '}
                    de {chunkDuration}s
                  </span>
                </span>
                <span className="text-zinc-500">Fondu anti-clic 25ms • WAV 16-bit</span>
              </div>

              {analysisSuccessMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 animate-in fade-in">
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>{analysisSuccessMsg}</span>
                </div>
              )}
            </div>

            {/* Run Chunking Buttons */}
            <div className="pt-4 mt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleRunChunking}
                disabled={isChunking || isAnalyzingWithAi}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-zinc-300 hover:text-white border border-white/10 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                title="Découper rapidement avec le template procédural"
              >
                <Scissors className="h-3.5 w-3.5 text-cyan-400" />
                <span>Découpage Standard</span>
              </button>

              <button
                type="button"
                onClick={handleRunAiAnalysisAndChunking}
                disabled={isAnalyzingWithAi || isChunking}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-500 to-indigo-600 text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-cyan-500/20 hover:scale-105 active:scale-95 transition-all disabled:opacity-40 flex items-center gap-2 cursor-pointer"
              >
                {isAnalyzingWithAi ? (
                  <>
                    <RotateCcw className="h-4 w-4 animate-spin text-white" />
                    <span>L'IA analyse le scénario &amp; génère les clips...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    <span>Analyser avec l'IA &amp; Découper en Morceaux LTX</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= SECTION 3: RÉSULTAT DES MORCEAUX DÉCOUPÉS & PROMPTS LTX ================= */}
      {slices.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-[#0d0f19] p-5 sm:p-7 shadow-2xl space-y-6">
          {/* Header & Global Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-bold border border-cyan-500/30">
                  {slices.length} Morceaux Prêts ({chunkDuration}s/clip)
                </span>
                <h3 className="text-lg font-bold text-white font-['Plus_Jakarta_Sans']">
                  Cue Sheet &amp; Morceaux Audio Découpés pour LTX Video
                </h3>
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Chaque morceau est exporté en WAV studio sans perte. Les prompts LTX sont synchronisés avec la narration, la voix et les mouvements cinématographiques.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleRunAiAnalysisAndChunking}
                disabled={isAnalyzingWithAi}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                title="Régénérer les prompts avec l'IA"
              >
                <Wand2 className="h-3.5 w-3.5 text-cyan-300" />
                <span>Régénérer IA</span>
              </button>

              <button
                onClick={handleCopyAllPrompts}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-white border border-white/15 flex items-center gap-1.5 transition-all cursor-pointer"
                title="Copier la liste complète des prompts horodatés"
              >
                {copiedAllPrompts ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copier Tous</span>
                  </>
                )}
              </button>

              {onSendToNotes && (
                <button
                  onClick={handleExportToNotes}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Enregistrer ce storyboard dans vos Notes & Prompts"
                >
                  <FileText className="h-3.5 w-3.5 text-amber-400" />
                  <span>Envoyer aux Notes</span>
                </button>
              )}

              {onSendToOrchestrator && (
                <button
                  onClick={handleOpenInOrchestrator}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border border-purple-500/30 flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Discuter et affiner ce storyboard dans l'Orchestrateur Chat"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-purple-400" />
                  <span>Ouvrir dans le Chat</span>
                </button>
              )}

              <button
                onClick={handleDownloadAllZip}
                disabled={isZipping}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-amber-500 via-orange-500 to-cyan-500 text-black shadow-lg shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {isZipping ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5 animate-spin" />
                    <span>Création du ZIP...</span>
                  </>
                ) : (
                  <>
                    <Package className="h-3.5 w-3.5" />
                    <span>Pack ZIP ({slices.length} WAV + Prompts)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* AI Storyboard Narrative Card (if analyzed) */}
          {aiStoryAnalysis && (
            <div className="p-4 rounded-xl bg-gradient-to-r from-cyan-950/40 via-[#101326] to-indigo-950/40 border border-cyan-500/30 space-y-2">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-cyan-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 font-mono">
                  Direction Artistique &amp; Continuité Narratrice IA (LTX Video 2.0)
                </h4>
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed font-sans">
                {aiStoryAnalysis}
              </p>
            </div>
          )}

          {/* Slices Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {slices.map((slice) => {
              const isPlayingThis = currentlyPlayingId === `slice_${slice.index}`;
              const energyColors: Record<AudioSliceInfo['energyLevel'], string> = {
                intro: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                verse: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                build: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                chorus: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
                drop: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                outro: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/30',
              };

              return (
                <div
                  key={slice.index}
                  className="rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] p-4 space-y-3 transition-all flex flex-col justify-between"
                >
                  {/* Slice Header */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 text-xs font-bold">
                        {slice.index}
                      </span>
                      <span className="text-sm font-bold text-white font-mono">
                        {slice.timecode}
                      </span>
                      <span className="text-[11px] text-zinc-500">
                        ({slice.duration.toFixed(1)}s)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                          energyColors[slice.energyLevel]
                        }`}
                      >
                        {slice.energyLevel}
                      </span>

                      <button
                        onClick={() => playBuffer(slice.buffer, `slice_${slice.index}`)}
                        className={`p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          isPlayingThis
                            ? 'bg-cyan-400 text-black animate-pulse'
                            : 'bg-white/10 hover:bg-white/20 text-white'
                        }`}
                        title={isPlayingThis ? 'Mettre en pause' : 'Écouter ce morceau découpé'}
                      >
                        {isPlayingThis ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                      </button>

                      {slice.blob && (
                        <button
                          onClick={() =>
                            downloadBlob(
                              slice.blob!,
                              `chunk_${String(slice.index).padStart(2, '0')}_${slice.timecode.replace(/\s+/g, '').replace(':', 'm').replace(':', 's')}.wav`
                            )
                          }
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs transition-all cursor-pointer"
                          title="Télécharger ce morceau en WAV"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Scene Description Fr (if provided) */}
                  {slice.sceneDescriptionFr && (
                    <div className="text-[11px] text-zinc-300 bg-white/[0.03] p-2.5 rounded-lg border border-white/5 space-y-1">
                      <p className="font-medium text-zinc-200">
                        🎬 <span className="font-semibold text-white">Mise en scène :</span> {slice.sceneDescriptionFr}
                      </p>
                      {slice.voiceSync && (
                        <p className="text-[10px] text-cyan-300 flex items-center gap-1">
                          <span>🎙️ Voix / Audio :</span> {slice.voiceSync}
                        </p>
                      )}
                      {slice.cameraMovement && (
                        <p className="text-[10px] text-amber-300/90 flex items-center gap-1">
                          <Camera className="h-3 w-3 shrink-0" />
                          <span>Caméra :</span> {slice.cameraMovement}
                        </p>
                      )}
                    </div>
                  )}

                  {/* LTX Video Prompt Box */}
                  <div className="relative rounded-lg bg-[#080911] border border-cyan-500/20 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-zinc-400 font-semibold">
                      <span className="flex items-center gap-1 text-amber-300">
                        <Video className="h-3 w-3" />
                        Prompt LTX Video 2.0 (Anglais) :
                      </span>

                      <div className="flex items-center gap-2">
                        <span className="text-[9px] text-zinc-500 flex items-center gap-0.5">
                          <Edit3 className="h-2.5 w-2.5" />
                          Éditable
                        </span>

                        <button
                          onClick={() => handleCopySinglePrompt(slice.ltxPrompt, slice.index)}
                          className="text-zinc-400 hover:text-white flex items-center gap-1 transition-colors cursor-pointer text-[10px] bg-white/5 hover:bg-white/10 px-2 py-0.5 rounded border border-white/10"
                          title="Copier ce prompt pour LTX Video"
                        >
                          {copiedPromptIdx === slice.index ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span className="text-emerald-300 font-bold">Copié</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copier</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={slice.ltxPrompt}
                      onChange={(e) => {
                        const newText = e.target.value;
                        setSlices((prev) =>
                          prev.map((s) => (s.index === slice.index ? { ...s, ltxPrompt: newText } : s))
                        );
                      }}
                      className="w-full bg-transparent border-none text-xs text-zinc-200 resize-none focus:outline-none leading-relaxed selection:bg-cyan-500/30 font-sans"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
