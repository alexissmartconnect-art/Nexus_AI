import React, { useState, useEffect, useRef } from 'react';
import {
  Headphones,
  Play,
  Pause,
  X,
  Sparkles,
  Download,
  Volume2,
  VolumeX,
  RotateCcw,
  MessageSquareText,
  Copy,
  Check,
  Plus,
  Trash2,
  RefreshCw,
  AlertCircle,
  Sliders,
  Radio,
  FileText,
} from 'lucide-react';
import { getActiveUserEmail, executeOrchestratedChat } from '../lib/orchestratorEngine';

interface PodcastStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle: string;
  documentContent: string;
}

export interface PodcastDialogueLine {
  id?: string;
  speaker: 'Alex' | 'Clara';
  text: string;
}

export type PodcastTone = 'notebooklm' | 'express_pitch' | 'executive_brief' | 'storytelling';

export const PodcastStudioModal: React.FC<PodcastStudioModalProps> = ({
  isOpen,
  onClose,
  documentTitle,
  documentContent,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [script, setScript] = useState<PodcastDialogueLine[]>([]);
  const [summaryText, setSummaryText] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [podcastTone, setPodcastTone] = useState<PodcastTone>('notebooklm');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [audioIntroEnabled, setAudioIntroEnabled] = useState(true);

  // Available voices from browser SpeechSynthesis
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [alexVoiceURI, setAlexVoiceURI] = useState<string>('');
  const [claraVoiceURI, setClaraVoiceURI] = useState<string>('');

  const activeLineRef = useRef<HTMLDivElement>(null);

  // Load voices safely on mount and on voiceschanged event
  useEffect(() => {
    const updateVoices = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const voices = window.speechSynthesis.getVoices();
        if (voices && voices.length > 0) {
          setAvailableVoices(voices);

          // Find preferred French voices
          const frVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
          if (frVoices.length > 0) {
            // Assign first French voice to Alex and second (or same with different pitch) to Clara
            if (!alexVoiceURI) setAlexVoiceURI(frVoices[0].voiceURI);
            if (!claraVoiceURI) {
              setClaraVoiceURI(frVoices.length > 1 ? frVoices[1].voiceURI : frVoices[0].voiceURI);
            }
          }
        }
      }
    };

    updateVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, [alexVoiceURI, claraVoiceURI]);

  // Clean up speech when closing modal
  useEffect(() => {
    if (!isOpen) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsPlaying(false);
      setCurrentLineIndex(-1);
      setErrorMessage(null);
    }
  }, [isOpen]);

  // Auto scroll to active line during playback
  useEffect(() => {
    if (isPlaying && currentLineIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isPlaying, currentLineIndex]);

  if (!isOpen) return null;

  // Web Audio chime generator for podcast intro
  const playPodcastChime = () => {
    if (!audioIntroEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
        gain.gain.setValueAtTime(0.12, ctx.currentTime + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + start);
        osc.stop(ctx.currentTime + start + duration);
      };

      // Play pleasant 3-note broadcast intro: C5 -> E5 -> G5
      playTone(523.25, 0, 0.35);
      playTone(659.25, 0.18, 0.35);
      playTone(783.99, 0.36, 0.6);
    } catch {
      // AudioContext unavailable or blocked by browser policy
    }
  };

  // Helper to extract API key from user storage
  const getStoredGeminiKey = (): string => {
    try {
      // Check all possible storage keys
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('cockpit_api_keys_') || key === 'cockpit_guest_api_keys' || key.startsWith('smartconnect_api_keys'))) {
          const saved = localStorage.getItem(key);
          if (saved) {
            try {
              const keys = JSON.parse(saved);
              if (Array.isArray(keys)) {
                const match = keys.find((k: { provider?: string; key?: string }) =>
                  (k.provider === 'gemini' || k.provider === 'google') && k.key && k.key.trim().length > 0 && !k.key.includes('serveur') && !k.key.includes('Intégré')
                );
                if (match?.key) return match.key.trim();
              }
            } catch {}
          }
        }
      }
    } catch {}
    return '';
  };

  const handleGeneratePodcastScript = async () => {
    setIsGenerating(true);
    setErrorMessage(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setCurrentLineIndex(-1);

    try {
      let toneInstruction = '';
      if (podcastTone === 'notebooklm') {
        toneInstruction = 'Style NotebookLM Deep Dive : Débat passionnant, dynamique, naturel, avec questions percutantes d’Alex et explications précises de Clara.';
      } else if (podcastTone === 'express_pitch') {
        toneInstruction = 'Style Pitch Express (6-8 répliques) : Rythme ultra-rapide, direct, orienté bénéfices et conclusion choc.';
      } else if (podcastTone === 'executive_brief') {
        toneInstruction = 'Style Débriefing Stratégique Exécutif : Chiffres clés, enjeux ROI, arbitrage technique et vision décisionnelle.';
      } else {
        toneInstruction = 'Style Grand Public & Storytelling : Vulgarisation captivante, métaphores concrètes, anecdotes et clarté maximale.';
      }

      const systemInstruction = `Tu es un producteur audio et scénariste de podcasts d'élite (style Google NotebookLM, TechCrunch, HBR, France Inter).
Tu dois synthétiser le contenu fourni sous la forme d'une émission audio interactive entre 2 co-animateurs francophones :
- Alex : Animateur principal enthousiaste, curieux, relance la discussion avec des questions intelligentes.
- Clara : Experte brillante et analyste, apporte les explications de fond, chiffres clés et perspectives.

Consigne de style : ${toneInstruction}

Règles de rédaction :
1. Rédige entre 8 et 12 répliques complètes et rythmées en français.
2. Chaque réplique doit être fluide, naturelle et prête à être lue à l'oral.
3. Alterne les interventions entre Alex et Clara.

Format JSON STRICT attendu :
{
  "summary": "Résumé en 2 phrases de l'émission audio",
  "dialogue": [
    { "speaker": "Alex", "text": "Bonjour à toutes et à tous ! Aujourd'hui dans notre cockpit, on plonge dans..." },
    { "speaker": "Clara", "text": "Exactement Alex ! Ce dossier met en lumière des avancées stratégiques majeures..." }
  ]
}

Renvoie UNIQUEMENT le JSON valide.`;

      let rawText = '';
      try {
        const result = await executeOrchestratedChat({
          messages: [
            {
              id: 'podcast-req',
              role: 'user',
              content: `Titre du document : ${documentTitle || 'Dossier Stratégique'}\n\nContenu à synthétiser en podcast :\n${(documentContent || documentTitle).slice(0, 5000)}`,
              timestamp: new Date().toISOString(),
            },
          ],
          selectedModel: 'auto',
          systemInstruction,
        });
        rawText = result.text || '';
      } catch (callErr: any) {
        // Fallback to fetch if orchestrator threw
        const userEmail = getActiveUserEmail();
        const apiKey = getStoredGeminiKey();
        const response = await fetch('/api/ai/run', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-user-email': userEmail,
            ...(apiKey ? { 'x-gemini-api-key': apiKey } : {}),
          },
          body: JSON.stringify({
            messages: [
              {
                role: 'user',
                content: `Titre du document : ${documentTitle || 'Dossier Stratégique'}\n\nContenu à synthétiser en podcast :\n${(documentContent || documentTitle).slice(0, 5000)}`,
              },
            ],
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            systemInstruction,
            temperature: 0.7,
            apiKey: apiKey || undefined,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `Erreur serveur (${response.status})`);
        }
        const data = await response.json();
        rawText = data.text || '';
      }

      // Clean markdown codeblocks
      const cleanedText = rawText.replace(/```json\s*/gi, '').replace(/```\s*$/gi, '').trim();

      let parsedDialogue: PodcastDialogueLine[] = [];
      let parsedSummary = '';

      // Try strict JSON parse first
      const jsonMatch = cleanedText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.dialogue && Array.isArray(parsed.dialogue) && parsed.dialogue.length > 0) {
            parsedDialogue = parsed.dialogue.map((item: { speaker?: string; text?: string }, idx: number) => ({
              id: `line-${idx + 1}-${Date.now()}`,
              speaker: (item.speaker || '').toLowerCase().includes('clara') ? 'Clara' : 'Alex',
              text: String(item.text || '').trim(),
            }));
            parsedSummary = parsed.summary || '';
          }
        } catch {
          // Fallback to text parsing below
        }
      }

      // Robust fallback line-by-line parser if JSON formatting was irregular
      if (parsedDialogue.length === 0) {
        const lines = rawText.split('\n');
        let currentSpeaker: 'Alex' | 'Clara' = 'Alex';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('}') || trimmed.startsWith('"summary"')) continue;

          const speakerMatch = trimmed.match(/^(Alex|Clara|Animateur|Experte|Host|Speaker\s*[12])\s*[:\-]\s*(.+)$/i);
          const bracketMatch = trimmed.match(/^\[(Alex|Clara|Animateur|Experte)\]\s*(.+)$/i);

          if (speakerMatch) {
            const spk = speakerMatch[1].toLowerCase();
            currentSpeaker = spk.includes('clara') || spk.includes('expert') ? 'Clara' : 'Alex';
            const textContent = speakerMatch[2].replace(/^["']|["']$/g, '').trim();
            if (textContent) {
              parsedDialogue.push({
                id: `line-${parsedDialogue.length + 1}`,
                speaker: currentSpeaker,
                text: textContent,
              });
            }
          } else if (bracketMatch) {
            const spk = bracketMatch[1].toLowerCase();
            currentSpeaker = spk.includes('clara') || spk.includes('expert') ? 'Clara' : 'Alex';
            const textContent = bracketMatch[2].replace(/^["']|["']$/g, '').trim();
            if (textContent) {
              parsedDialogue.push({
                id: `line-${parsedDialogue.length + 1}`,
                speaker: currentSpeaker,
                text: textContent,
              });
            }
          }
        }
      }

      if (parsedDialogue.length > 0) {
        setScript(parsedDialogue);
        setSummaryText(parsedSummary || `Émission audio de ${parsedDialogue.length} répliques autour de "${documentTitle}".`);
      } else {
        throw new Error("Impossible d'extraire les répliques du dialogue. Veuillez relancer la génération.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Erreur podcast script:', err);
      setErrorMessage(msg || 'Erreur lors de la génération du podcast audio.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Text-To-Speech Execution
  const playTTS = (index: number) => {
    if (!script[index] || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();
    setCurrentLineIndex(index);
    setIsPlaying(true);

    // If starting from first line, play intro chime
    if (index === 0) {
      playPodcastChime();
    }

    const line = script[index];
    const utterance = new SpeechSynthesisUtterance(line.text);
    utterance.lang = 'fr-FR';
    utterance.rate = playbackSpeed;

    // Separate pitch for male vs female persona if only 1 voice exists
    if (line.speaker === 'Alex') {
      utterance.pitch = 0.95; // Slightly deeper male tone
    } else {
      utterance.pitch = 1.18; // Slightly higher energetic female tone
    }

    // Voice assignment
    const allVoices = window.speechSynthesis.getVoices();
    const targetURI = line.speaker === 'Alex' ? alexVoiceURI : claraVoiceURI;
    if (targetURI) {
      const selected = allVoices.find((v) => v.voiceURI === targetURI);
      if (selected) utterance.voice = selected;
    } else {
      const frVoices = allVoices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
      if (frVoices.length > 0) {
        utterance.voice = line.speaker === 'Alex' ? frVoices[0] : (frVoices[1] || frVoices[0]);
      }
    }

    utterance.onend = () => {
      if (index + 1 < script.length) {
        // Small natural speech gap (200ms) between co-hosts
        setTimeout(() => {
          playTTS(index + 1);
        }, 220);
      } else {
        setIsPlaying(false);
        setCurrentLineIndex(-1);
      }
    };

    utterance.onerror = (e) => {
      console.warn('SpeechSynthesis error:', e);
      setIsPlaying(false);
    };

    window.speechSynthesis.speak(utterance);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsPlaying(false);
    } else {
      const startIndex = currentLineIndex >= 0 ? currentLineIndex : 0;
      playTTS(startIndex);
    }
  };

  const handleStop = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setCurrentLineIndex(-1);
  };

  const handleDownloadScript = (format: 'md' | 'txt') => {
    const header = `# PODCAST AUDIO NOTEBOOKLM — ${documentTitle.toUpperCase()}\n*Généré par le Studio GenSpark Cockpit | Date : ${new Date().toLocaleDateString('fr-FR')}*\n\n${summaryText ? `> **Résumé Exécutif** : ${summaryText}\n\n---\n\n` : ''}`;
    const fullScript = script
      .map((line) => `**[${line.speaker.toUpperCase()}]**\n${line.text}`)
      .join('\n\n');

    const fileContent = format === 'md' ? `${header}${fullScript}` : `${documentTitle}\n\n${script.map((l) => `${l.speaker}: ${l.text}`).join('\n\n')}`;
    const blob = new Blob([fileContent], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Podcast_${documentTitle.replace(/[^a-z0-9]/gi, '_').slice(0, 25)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyScript = () => {
    const textToCopy = script.map((l) => `[${l.speaker}] ${l.text}`).join('\n\n');
    navigator.clipboard.writeText(textToCopy);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  const handleAddLine = () => {
    const lastSpeaker = script[script.length - 1]?.speaker || 'Alex';
    const nextSpeaker: 'Alex' | 'Clara' = lastSpeaker === 'Alex' ? 'Clara' : 'Alex';
    const newLine: PodcastDialogueLine = {
      id: `line-${Date.now()}`,
      speaker: nextSpeaker,
      text: 'Nouvelle réplique à éditer...',
    };
    setScript([...script, newLine]);
  };

  const handleDeleteLine = (index: number) => {
    const updated = script.filter((_, i) => i !== index);
    setScript(updated);
    if (currentLineIndex === index) {
      handleStop();
    }
  };

  const handleUpdateLineText = (index: number, newText: string) => {
    const updated = [...script];
    updated[index] = { ...updated[index], text: newText };
    setScript(updated);
  };

  const handleToggleSpeaker = (index: number) => {
    const updated = [...script];
    updated[index] = {
      ...updated[index],
      speaker: updated[index].speaker === 'Alex' ? 'Clara' : 'Alex',
    };
    setScript(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-3xl rounded-3xl border border-white/10 bg-[#0f101b] p-5 sm:p-6 shadow-2xl text-white space-y-5 max-h-[92vh] flex flex-col">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500/20 via-blue-500/20 to-violet-500/20 text-cyan-400 border border-cyan-500/30 shadow-lg shadow-cyan-950/50">
              <Headphones className="h-6 w-6" />
              {isPlaying && (
                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 animate-ping" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold flex items-center gap-2">
                  <span>Studio Podcast AI NotebookLM</span>
                </h3>
                <span className="rounded-full bg-cyan-500/20 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-300">
                  Alex & Clara (2 Voix)
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Transformez instantanément vos slides ou dossiers en émission audio dynamique et interactive
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
            title="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tone & Style Selector Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/5 bg-black/30 p-3 shrink-0">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-cyan-400 shrink-0" />
            <span className="text-xs font-semibold text-zinc-300">Format d'émission :</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setPodcastTone('notebooklm')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                podcastTone === 'notebooklm'
                  ? 'bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-bold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              🎙️ Deep Dive (NotebookLM)
            </button>
            <button
              onClick={() => setPodcastTone('express_pitch')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                podcastTone === 'express_pitch'
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              ⚡ Pitch Express
            </button>
            <button
              onClick={() => setPodcastTone('executive_brief')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                podcastTone === 'executive_brief'
                  ? 'bg-purple-500/20 border border-purple-500/40 text-purple-300 font-bold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              💼 Exécutif & Chiffres
            </button>
            <button
              onClick={() => setPodcastTone('storytelling')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                podcastTone === 'storytelling'
                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              💡 Vulgarisation
            </button>
          </div>
        </div>

        {/* Error Alert Box */}
        {errorMessage && (
          <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200 flex items-start gap-2.5 shrink-0 animate-fade-in">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <span className="font-semibold block">{errorMessage}</span>
              <p className="text-[11px] text-zinc-300">
                Vérifiez que votre clé API Gemini est configurée dans le Coffre-Fort ou relancez la génération.
              </p>
            </div>
            <button
              onClick={handleGeneratePodcastScript}
              disabled={isGenerating}
              className="rounded-lg bg-red-500/20 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-500/30 transition"
            >
              Réessayer
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {script.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 sm:py-14 text-center space-y-5 rounded-2xl border border-dashed border-white/10 bg-black/20 p-6 sm:p-8">
              <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-tr from-cyan-500/20 to-blue-600/20 border border-cyan-500/30 text-cyan-400 shadow-2xl">
                <Headphones className="h-10 w-10 animate-pulse" />
                <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-cyan-500 text-black font-extrabold text-[10px]">
                  2
                </div>
              </div>

              <div className="space-y-2 max-w-lg">
                <h4 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                  Générer le Podcast Audio NotebookLM
                </h4>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  L'intelligence artificielle va analyser l'ensemble de <span className="text-cyan-300 font-semibold">"{documentTitle}"</span> et composer un script de podcast immersif avec 2 co-animateurs (Alex l'animateur & Clara l'analyste).
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={handleGeneratePodcastScript}
                  disabled={isGenerating}
                  className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 px-7 py-3 text-xs sm:text-sm font-bold text-white shadow-xl shadow-cyan-500/25 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 transition-all"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Rédaction & Synthèse du Podcast en cours...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Générer l'Émission Audio (Alex & Clara)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Studio Player & Control Dashboard */}
              <div className="rounded-2xl border border-cyan-500/30 bg-gradient-to-r from-[#121626] via-[#101422] to-[#121626] p-4 shadow-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {/* Left Play/Pause Controls */}
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleTogglePlay}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 text-black shadow-lg shadow-cyan-500/30 hover:scale-105 active:scale-95 transition-all"
                      title={isPlaying ? 'Mettre en pause' : 'Écouter le podcast'}
                    >
                      {isPlaying ? (
                        <Pause className="h-6 w-6 fill-black" />
                      ) : (
                        <Play className="h-6 w-6 fill-black ml-0.5" />
                      )}
                    </button>

                    <button
                      onClick={handleStop}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 transition-all"
                      title="Arrêter et revenir au début"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>

                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white">
                          {isPlaying ? '▶ Diffusion Studio en Direct' : 'Prêt pour la Lecture Audio'}
                        </span>
                        {isPlaying && (
                          <span className="flex items-center gap-0.5">
                            <span className="h-2.5 w-0.5 bg-cyan-400 animate-pulse" />
                            <span className="h-4 w-0.5 bg-cyan-400 animate-pulse delay-75" />
                            <span className="h-3 w-0.5 bg-cyan-400 animate-pulse delay-150" />
                            <span className="h-5 w-0.5 bg-cyan-400 animate-pulse" />
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-cyan-300 font-mono">
                        {currentLineIndex >= 0
                          ? `Réplique active : ${currentLineIndex + 1} / ${script.length} (${script[currentLineIndex]?.speaker})`
                          : `${script.length} Répliques générées`}
                      </span>
                    </div>
                  </div>

                  {/* Right Actions & Speeds */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Intro Jingle toggle */}
                    <button
                      onClick={() => setAudioIntroEnabled(!audioIntroEnabled)}
                      className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
                        audioIntroEnabled
                          ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                          : 'border-white/10 bg-white/5 text-zinc-500'
                      }`}
                      title="Activer/Désactiver le carillon sonore d'ouverture"
                    >
                      {audioIntroEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                      <span>Jingle Studio</span>
                    </button>

                    {/* Speed Selector */}
                    <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/40 p-0.5 text-xs font-mono">
                      {[0.8, 1, 1.25, 1.5].map((spd) => (
                        <button
                          key={spd}
                          onClick={() => setPlaybackSpeed(spd)}
                          className={`rounded px-1.5 py-0.5 text-[11px] transition-all ${
                            playbackSpeed === spd
                              ? 'bg-cyan-500 text-black font-bold'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>

                    {/* Re-generate */}
                    <button
                      onClick={handleGeneratePodcastScript}
                      disabled={isGenerating}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10 hover:text-white transition-all"
                      title="Régénérer une nouvelle version du script"
                    >
                      <RefreshCw className={`h-3 w-3 ${isGenerating ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Régénérer</span>
                    </button>
                  </div>
                </div>

                {/* Summary bar */}
                {summaryText && (
                  <div className="border-t border-white/5 pt-2 text-[11px] text-zinc-300 italic flex items-center gap-2">
                    <span className="font-bold text-cyan-400 not-italic uppercase tracking-wider text-[9px]">
                      Aperçu :
                    </span>
                    <span className="line-clamp-1">{summaryText}</span>
                  </div>
                )}
              </div>

              {/* Action bar for Script Export */}
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <MessageSquareText className="h-3.5 w-3.5 text-cyan-400" />
                  Dialogue Studio ({script.length} répliques)
                </span>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleAddLine}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10 hover:text-white transition-all"
                    title="Ajouter une réplique au dialogue"
                  >
                    <Plus className="h-3 w-3 text-emerald-400" />
                    <span>Ajouter</span>
                  </button>

                  <button
                    onClick={handleCopyScript}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10 hover:text-white transition-all"
                    title="Copier le script complet"
                  >
                    {copiedScript ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3 text-violet-400" />}
                    <span>{copiedScript ? 'Copié !' : 'Copier'}</span>
                  </button>

                  <button
                    onClick={() => handleDownloadScript('md')}
                    className="flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-all"
                    title="Télécharger le script Markdown"
                  >
                    <Download className="h-3 w-3" />
                    <span>Script (.MD)</span>
                  </button>
                </div>
              </div>

              {/* Dialogue Script Timeline Stream */}
              <div className="space-y-3 font-sans max-h-[48vh] overflow-y-auto pr-1">
                {script.map((line, idx) => {
                  const isAlex = line.speaker === 'Alex';
                  const isActive = idx === currentLineIndex;

                  return (
                    <div
                      key={line.id || idx}
                      ref={isActive ? activeLineRef : null}
                      className={`group relative flex gap-3 rounded-2xl p-3.5 text-xs transition-all border ${
                        isActive
                          ? 'border-cyan-400 bg-cyan-500/15 shadow-lg shadow-cyan-500/10 ring-1 ring-cyan-400/40'
                          : 'border-white/5 bg-black/30 hover:border-white/20'
                      }`}
                    >
                      {/* Avatar / Host Badge with Toggle */}
                      <button
                        onClick={() => handleToggleSpeaker(idx)}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold text-sm shadow-md transition-transform hover:scale-105 ${
                          isAlex
                            ? 'bg-gradient-to-tr from-blue-600/30 to-cyan-500/30 text-blue-300 border border-blue-500/40'
                            : 'bg-gradient-to-tr from-purple-600/30 to-pink-500/30 text-purple-300 border border-purple-500/40'
                        }`}
                        title="Cliquer pour changer d'intervenant (Alex / Clara)"
                      >
                        {isAlex ? '🎙️' : '👩‍💼'}
                      </button>

                      {/* Line Text Content & Controls */}
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-bold uppercase tracking-wider text-[11px] ${
                                isAlex ? 'text-blue-300' : 'text-purple-300'
                              }`}
                            >
                              {line.speaker} {isAlex ? '(Animateur)' : '(Experte)'}
                            </span>
                            {isActive && (
                              <span className="rounded bg-cyan-500/20 px-1.5 py-0.2 text-[9px] font-bold text-cyan-300 animate-pulse">
                                EN COURS
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              onClick={() => playTTS(idx)}
                              className="rounded p-1 text-cyan-300 hover:bg-white/10"
                              title="Lire cette réplique seule"
                            >
                              <Play className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => handleDeleteLine(idx)}
                              className="rounded p-1 text-zinc-500 hover:text-red-400 hover:bg-white/10"
                              title="Supprimer cette réplique"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={line.text}
                          onChange={(e) => handleUpdateLineText(idx, e.target.value)}
                          className="w-full bg-transparent text-zinc-200 border-none outline-none resize-none leading-relaxed focus:bg-black/30 rounded p-1"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
