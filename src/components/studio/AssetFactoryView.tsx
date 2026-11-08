import React, { useState, useMemo, useRef, useEffect } from 'react';
import { imageRequestExtras } from '../../lib/studioFree';
import {
  FileText,
  Film,
  Camera,
  Palette,
  Sparkles,
  Zap,
  Play,
  Download,
  Copy,
  Check,
  RefreshCw,
  Code2,
  Sliders,
  Maximize2,
  Eye,
  Send,
  Layers,
  Award,
  ShieldCheck,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { ApiKeyRecord } from '../../types';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { generateStyledDocumentPDF } from '../../lib/pdfGenerator';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { providerApiBase } from '../../lib/providerUrls';

export type AssetOutputType = 'document' | 'clip' | 'photo' | 'illustration';

interface AssetFactoryViewProps {
  apiKeys?: ApiKeyRecord[];
  onNavigateToTab?: (tab: string) => void;
  onSendToNotes?: (title: string, content: string) => void;
  initialType?: AssetOutputType;
}

export const AssetFactoryView: React.FC<AssetFactoryViewProps> = ({
  apiKeys = [],
  onNavigateToTab,
  onSendToNotes,
  initialType = 'photo',
}) => {
  const { isDark } = useLaptekTheme();
  const pollAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  // Active Output Type
  const [outputType, setOutputType] = useState<AssetOutputType>(initialType);

  // Common Prompt
  const [prompt, setPrompt] = useState<string>(
    'Une skyline de métropole futuriste au crépuscule avec éclairage volumétrique et reflets sur les façades de verre'
  );

  // Document-specific parameters (mapped to agnes-2.5-flash)
  const [docFormat, setDocFormat] = useState<'whitepaper' | 'report' | 'casestudy' | 'guide'>('report');
  const [docAudience, setDocAudience] = useState<string>('Comité de Direction, Investisseurs & Partenaires');
  const [docTemperature, setDocTemperature] = useState<number>(0.7);
  const [docIncludeIllustrations, setDocIncludeIllustrations] = useState<boolean>(true);

  // Clip-specific parameters (mapped to agnes-video-2.5-flash free-first)
  const [clipMode, setClipMode] = useState<'text' | 'keyframe' | 'reference'>('text');
  const [clipDuration, setClipDuration] = useState<string>('5');
  const [clipSize, setClipSize] = useState<'720P' | '1080P' | '1K' | '2K'>('720P');
  const [clipAspectRatio, setClipAspectRatio] = useState<string>('16:9');
  const [clipCameraMotion, setClipCameraMotion] = useState<string>('Dolly in fluide avec travelling avant');
  const [clipFirstFrame, setClipFirstFrame] = useState<string>('');
  const [clipLastFrame, setClipLastFrame] = useState<string>('');

  // Photo-specific parameters (mapped to agnes-image-2.0-flash photorealistic)
  const [photoResolution, setPhotoResolution] = useState<'1K' | '2K' | '3K' | '4K'>('2K');
  const [photoAspectRatio, setPhotoAspectRatio] = useState<string>('16:9');
  const [photoOptics, setPhotoOptics] = useState<string>('Hasselblad Moyen Format 85mm f/1.4');
  const [photoLighting, setPhotoLighting] = useState<string>('Studio Lighting 3 points avec rim light volumétrique');

  // Illustration-specific parameters (mapped to agnes-image-2.0-flash stylized)
  const [illustStyle, setIllustStyle] = useState<string>('3D Isométrique Octane Render');
  const [illustPalette, setIllustPalette] = useState<string>('Cyberpunk Néon & Dark Violet');
  const [illustAspectRatio, setIllustAspectRatio] = useState<string>('1:1');
  const [illustResolution, setIllustResolution] = useState<'1K' | '2K' | '3K' | '4K'>('2K');

  // Inspector visibility
  const [showInspector, setShowInspector] = useState<boolean>(true);
  const [copiedInspector, setCopiedInspector] = useState<boolean>(false);

  // Execution & Output State
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgress, setGenerationProgress] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Results
  const [generatedDoc, setGeneratedDoc] = useState<{ title: string; content: string; imageUrl?: string } | null>(null);
  const [generatedMediaUrl, setGeneratedMediaUrl] = useState<string | null>(null);
  const [generatedTaskId, setGeneratedTaskId] = useState<string | null>(null);
  const [copiedResult, setCopiedResult] = useState<boolean>(false);

  // Dynamic Agnes API Parameter Mapping
  const mappedApiPayload = useMemo(() => {
    if (outputType === 'document') {
      return {
        targetService: 'Agnes AI Omni-Reasoning Gateway',
        endpoint: `${providerApiBase('agnes')}/chat/completions`,
        method: 'POST',
        headers: {
          Authorization: 'Bearer AGNES_API_KEY',
          'Content-Type': 'application/json',
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        body: {
          model: 'agnes-2.5-flash',
          messages: [
            {
              role: 'system',
              content: `Tu es un analyste exécutif de premier plan propulsé par Agnes AI (contexte 512,000 tokens). Rédige un document de type ${docFormat.toUpperCase()} à destination de : ${docAudience}.`,
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          temperature: docTemperature,
          max_tokens: 8192,
          extra_body: {
            context_window: 512000,
            zero_retention: true,
            include_chapter_images: docIncludeIllustrations,
          },
        },
      };
    }

    if (outputType === 'clip') {
      const isLandscape = clipAspectRatio === '16:9' || clipAspectRatio === '21:9';
      return {
        targetService: 'Agnes AI Video Motion Gateway',
        endpoint: `${providerApiBase('agnes')}/videos`,
        method: 'POST',
        headers: {
          Authorization: 'Bearer AGNES_API_KEY',
          'Content-Type': 'application/json',
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        body: {
          model: 'agnes-video-2.5-flash',
          prompt: `${prompt}, ${clipCameraMotion}, cinematic 8k quality`,
          duration: Number(clipDuration),
          size: clipSize,
          aspect_ratio: clipAspectRatio,
          mode: clipMode,
          ...(clipMode === 'keyframe' && clipFirstFrame ? { first_frame: clipFirstFrame } : {}),
          ...(clipMode === 'keyframe' && clipLastFrame ? { last_frame: clipLastFrame } : {}),
          extra_body: {
            fps: 30,
            motion_stability: 'high',
          },
        },
      };
    }

    if (outputType === 'photo') {
      const dimensions =
        photoAspectRatio === '16:9'
          ? photoResolution === '4K'
            ? '3840x2160'
            : photoResolution === '2K'
            ? '2560x1440'
            : '1280x720'
          : photoAspectRatio === '9:16'
          ? photoResolution === '4K'
            ? '2160x3840'
            : photoResolution === '2K'
            ? '1440x2560'
            : '720x1280'
          : photoResolution === '4K'
          ? '2048x2048'
          : '1024x1024';

      return {
        targetService: 'Agnes AI Image Generation Hub (ELO 1,184)',
        endpoint: `${providerApiBase('agnes')}/images/generations`,
        method: 'POST',
        headers: {
          Authorization: 'Bearer AGNES_API_KEY',
          'Content-Type': 'application/json',
          'X-Anonymize': 'true',
          'X-Data-Collection': 'deny',
        },
        body: {
          model: 'agnes-image-2.0-flash',
          prompt: `${prompt}, photographic capture, shot on ${photoOptics}, ${photoLighting}, hyperrealistic raw photo, sharp focus`,
          size: dimensions,
          extra_body: {
            response_format: 'url',
            resolution_tier: photoResolution,
            aesthetic_score_target: 9.8,
          },
        },
      };
    }

    // illustration
    const illustDims =
      illustAspectRatio === '16:9'
        ? '1280x720'
        : illustAspectRatio === '9:16'
        ? '720x1280'
        : '1024x1024';

    return {
      targetService: 'Agnes AI Image Generation Hub (Stylized)',
      endpoint: `${providerApiBase('agnes')}/images/generations`,
      method: 'POST',
      headers: {
        Authorization: 'Bearer AGNES_API_KEY',
        'Content-Type': 'application/json',
        'X-Anonymize': 'true',
        'X-Data-Collection': 'deny',
      },
      body: {
        model: 'agnes-image-2.0-flash',
        prompt: `${prompt}, style: ${illustStyle}, color palette: ${illustPalette}, masterpiece digital artwork, vector precision, clean composition`,
        size: illustDims,
        extra_body: {
          response_format: 'url',
          resolution_tier: illustResolution,
        },
      },
    };
  }, [
    outputType,
    prompt,
    docFormat,
    docAudience,
    docTemperature,
    docIncludeIllustrations,
    clipMode,
    clipDuration,
    clipSize,
    clipAspectRatio,
    clipCameraMotion,
    clipFirstFrame,
    clipLastFrame,
    photoResolution,
    photoAspectRatio,
    photoOptics,
    photoLighting,
    illustStyle,
    illustPalette,
    illustAspectRatio,
    illustResolution,
  ]);

  // Execute Generation
  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedDoc(null);
    setGeneratedMediaUrl(null);
    setGeneratedTaskId(null);

    try {
      if (outputType === 'document') {
        setGenerationProgress('Rédaction du document structuré par Agnes 2.5 Flash (512k)...');
        const docPrompt = `Rédige un document de référence complet sur le sujet suivant :
"${prompt.trim()}"

Type de livrable : ${docFormat.toUpperCase()}
Audience cible : ${docAudience}

Structure requise :
1. Titre percutant & Résumé exécutif dense (chiffré, 2 paragraphes)
2. Contexte & Problématique
3. Architecture de la Solution & Piliers
4. Résultats attendus & ROI chiffré
5. Plan de déploiement par jalons

Rédige en français soigné, professionnel et percutant.`;

        const aiRes = await executeOrchestratedChat({
          messages: [{ id: 'doc-asset-1', role: 'user', content: docPrompt, timestamp: new Date().toISOString() }],
          selectedModel: 'agnes/agnes-2.5-flash',
          apiKeys,
          systemInstruction: 'Tu es un analyste exécutif d’élite propulsé par Agnes AI. Rédige avec rigueur et profondeur.',
        });

        if (!aiRes.text) throw new Error('Aucune réponse générée par Agnes 2.5 Flash');

        let illustUrl: string | undefined;
        if (docIncludeIllustrations) {
          setGenerationProgress('Création de l’illustration de couverture (gratuit d’abord)...');
          try {
            const agnesApiKey = apiKeys.find(
              (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
            )?.key?.trim();
            const imgRes = await fetch('/api/media/generate-image', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                prompt: `executive report header visual for ${prompt.slice(0, 100)}, clean 3D corporate graphic, volumetric light`,
                engine: 'agnes',
                model: 'agnes-image-2.0-flash',
                aspectRatio: '16:9',
                customApiKey: agnesApiKey,
                ...imageRequestExtras(),
              }),
            });
            if (imgRes.ok) {
              const imgData = await imgRes.json();
              if (imgData.ok && (imgData.imageUrl || imgData.proxyUrl)) {
                illustUrl = imgData.proxyUrl || imgData.imageUrl;
              }
            }
          } catch {
            // Optional illustration failure shouldn't abort document
          }
        }

        setGeneratedDoc({
          title: prompt.slice(0, 70),
          content: aiRes.text,
          imageUrl: illustUrl,
        });
      } else if (outputType === 'clip') {
        setGenerationProgress('Création de la tâche vidéo sur Agnes Video 2.5 Flash (gratuit d’abord)...');
        const agnesApiKey = apiKeys.find(
          (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
        )?.key?.trim();
        const res = await fetch('/api/videos/create-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: mappedApiPayload.body.prompt,
            model: 'agnes-video-2.5-flash',
            customApiKey: agnesApiKey,
            duration: Number(clipDuration),
            resolution: clipSize,
            aspect_ratio: clipAspectRatio,
            first_frame: clipFirstFrame || undefined,
            last_frame: clipLastFrame || undefined,
          }),
        });

        const data = await res.json().catch(() => ({ ok: false, error: `Erreur HTTP (${res.status})` }));
        if (res.ok && data.ok) {
          if (data.videoUrl) {
            setGeneratedMediaUrl(data.videoUrl);
          } else {
            const tId = data.task_id || data.taskId || data.videoId;
            if (tId) {
              setGeneratedTaskId(tId);
              pollAbortRef.current?.abort();
              const pollAc = new AbortController();
              pollAbortRef.current = pollAc;
              for (let poll = 0; poll < 25; poll++) {
                if (pollAc.signal.aborted) break;
                setGenerationProgress(`Rendu vidéo en cours (#${String(tId).slice(-6)}) · vérification ${poll + 1}/25…`);
                await new Promise<void>((resolve) => {
                  const t = setTimeout(resolve, 3000);
                  pollAc.signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
                });
                if (pollAc.signal.aborted) break;
                const stRes = await fetch(
                  `/api/media/agnes-video/status?video_id=${encodeURIComponent(tId)}&model=agnes-video-2.5-flash`,
                  { headers: agnesApiKey ? { 'x-api-key': agnesApiKey } : {}, signal: pollAc.signal }
                ).catch(() => null);
                if (pollAc.signal.aborted) break;
                if (!stRes || !stRes.ok) continue;
                const stData = await stRes.json().catch(() => ({} as any));
                if (stData.status === 'completed' && stData.videoUrl) {
                  setGeneratedMediaUrl(stData.videoUrl);
                  break;
                }
                if (stData.status === 'failed') {
                  throw new Error(stData.error || 'Échec du rendu vidéo Agnes.');
                }
              }
            }
          }
        } else {
          throw new Error(data.error || 'Échec de création de la tâche vidéo Agnes');
        }
      } else {
        // photo or illustration
        setGenerationProgress('Création de l’image (gratuit d’abord)...');
        const agnesApiKey = apiKeys.find(
          (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
        )?.key?.trim();
        const res = await fetch('/api/media/generate-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: mappedApiPayload.body.prompt,
            engine: 'agnes',
            model: 'agnes-image-2.0-flash',
            aspectRatio: outputType === 'photo' ? photoAspectRatio : illustAspectRatio,
            customApiKey: agnesApiKey,
                ...imageRequestExtras(),
          }),
        });

        const data = await res.json().catch(() => ({ ok: false, error: `Erreur HTTP (${res.status})` }));
        if (res.ok && data.ok && (data.imageUrl || data.proxyUrl)) {
          setGeneratedMediaUrl(data.proxyUrl || data.imageUrl);
        } else {
          throw new Error(data.error || 'Échec de génération de l’image Agnes AI');
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur pendant la génération de l’asset');
    } finally {
      setIsGenerating(false);
      setGenerationProgress('');
    }
  };

  const handleDownloadPDF = () => {
    if (!generatedDoc) return;
    generateStyledDocumentPDF(generatedDoc.title, generatedDoc.content, isDark ? 'dark' : 'executive');
  };

  const handleSendToNotesAction = () => {
    if (!generatedDoc || !onSendToNotes) return;
    onSendToNotes(generatedDoc.title, generatedDoc.content);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-6">
      {/* Header */}
      <div
        className={`p-6 rounded-3xl border ${
          isDark
            ? 'border-violet-500/25 bg-gradient-to-r from-violet-950/40 via-[#0d0f1c] to-black/60'
            : 'border-violet-200 bg-gradient-to-r from-violet-50/60 via-white to-violet-50/30'
        } shadow-xl relative overflow-hidden`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-500/20 text-violet-300 border border-violet-500/30 flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-violet-400" /> Usine d'Assets Agnes AI
              </span>
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Mapping API Automatique &bull; Zéro Rétention
              </span>
            </div>
            <h2 className={`text-xl sm:text-2xl font-black font-['Plus_Jakarta_Sans'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Asset Factory : Mappeur Universel Agnes AI
            </h2>
            <p className={`text-xs sm:text-sm ${isDark ? 'text-zinc-300' : 'text-slate-600'} max-w-3xl mt-1`}>
              Sélectionnez un type d'asset (document, clip, photo, illustration). Les contrôles et le payload JSON s'adaptent instantanément aux spécifications de l'API Agnes AI correspondante.
            </p>
          </div>

          <a
            href="https://www.agnes-ai.com/en/docs/overview"
            target="_blank"
            rel="noopener noreferrer"
            className="self-start lg:self-center flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white transition-all"
          >
            <span>Specs Agnes AI Docs</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Main Grid: Controls (Col 7) + Inspector & Result (Col 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Output Type Selector & Specific Parameters */}
        <div className="lg:col-span-7 space-y-5">
          {/* 4-Way Output Type Selector */}
          <div
            className={`p-4 sm:p-5 rounded-2xl border ${
              isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
            } space-y-3`}
          >
            <label className={`text-xs font-bold uppercase tracking-wider block ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
              1. Type d'Asset à Produire
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {/* Document */}
              <button
                type="button"
                onClick={() => {
                  setOutputType('document');
                  setPrompt('Rapport d’évaluation de la souveraineté IA et réduction des coûts d’inférence en entreprise');
                }}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  outputType === 'document'
                    ? 'border-violet-500 bg-violet-500/20 text-violet-300 ring-2 ring-violet-500/30 font-bold'
                    : isDark
                    ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <FileText className="h-5 w-5 mb-1.5 text-violet-400" />
                <span className="text-xs font-bold">Document</span>
                <span className="text-[10px] text-zinc-400 font-mono">Agnes 2.5 (512k)</span>
              </button>

              {/* Clip */}
              <button
                type="button"
                onClick={() => {
                  setOutputType('clip');
                  setPrompt('Survol cinématique d’un centre de données sous-marin à énergie renouvelable, reflets aquatiques 8k');
                }}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  outputType === 'clip'
                    ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300 ring-2 ring-cyan-500/30 font-bold'
                    : isDark
                    ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Film className="h-5 w-5 mb-1.5 text-cyan-400" />
                <span className="text-xs font-bold">Clip Vidéo</span>
                <span className="text-[10px] text-zinc-400 font-mono">Agnes Video 2.5</span>
              </button>

              {/* Photo */}
              <button
                type="button"
                onClick={() => {
                  setOutputType('photo');
                  setPrompt('Portrait de studio professionnel d’une architecte de données en haute résolution, éclairage dramatique');
                }}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  outputType === 'photo'
                    ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-500/30 font-bold'
                    : isDark
                    ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Camera className="h-5 w-5 mb-1.5 text-emerald-400" />
                <span className="text-xs font-bold">Photo</span>
                <span className="text-[10px] text-zinc-400 font-mono">Image 2.0 (4K)</span>
              </button>

              {/* Illustration */}
              <button
                type="button"
                onClick={() => {
                  setOutputType('illustration');
                  setPrompt('Diagramme conceptuel isométrique d’un réseau neuronal décentralisé avec flux lumineux néon');
                }}
                className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                  outputType === 'illustration'
                    ? 'border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-300 ring-2 ring-fuchsia-500/30 font-bold'
                    : isDark
                    ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Palette className="h-5 w-5 mb-1.5 text-fuchsia-400" />
                <span className="text-xs font-bold">Illustration</span>
                <span className="text-[10px] text-zinc-400 font-mono">Image 2.0 (Art)</span>
              </button>
            </div>
          </div>

          {/* Prompt Input */}
          <div
            className={`p-4 sm:p-5 rounded-2xl border ${
              isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
            } space-y-2`}
          >
            <label className={`text-xs font-bold uppercase tracking-wider block ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
              2. Description du Sujet ou Prompt Principal
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              className={`w-full rounded-xl border p-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500/40 ${
                isDark
                  ? 'border-white/10 bg-black/40 text-white placeholder-zinc-500'
                  : 'border-slate-200 bg-white text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>

          {/* DYNAMIC PARAMETERS: DOCUMENT */}
          {outputType === 'document' && (
            <div
              className={`p-4 sm:p-5 rounded-2xl border ${
                isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
              } space-y-4 animate-in fade-in`}
            >
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-bold text-violet-400 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" /> Paramètres Spécifiques Agnes 2.5 Flash
                </span>
                <span className="text-[10px] font-mono text-zinc-400">Context: 512,000 tokens</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                    Gabarit de Structure :
                  </label>
                  <select
                    value={docFormat}
                    onChange={(e) => setDocFormat(e.target.value as any)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="report">Rapport Stratégique &amp; KPIs</option>
                    <option value="whitepaper">Livre Blanc Industriel</option>
                    <option value="casestudy">Étude de Cas (Success Story)</option>
                    <option value="guide">Guide Méthodologique Pas à Pas</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                    Audience Cible :
                  </label>
                  <input
                    type="text"
                    value={docAudience}
                    onChange={(e) => setDocAudience(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={docIncludeIllustrations}
                    onChange={(e) => setDocIncludeIllustrations(e.target.checked)}
                    className="rounded text-violet-600 focus:ring-violet-500"
                  />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-800'}>
                    Générer et intégrer l'illustration Agnes 2.0 Flash (Top 20)
                  </span>
                </label>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-400">Température :</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1.0"
                    step="0.1"
                    value={docTemperature}
                    onChange={(e) => setDocTemperature(parseFloat(e.target.value))}
                    className="w-20 cursor-pointer"
                  />
                  <span className="font-mono text-violet-300 font-bold">{docTemperature}</span>
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC PARAMETERS: CLIP */}
          {outputType === 'clip' && (
            <div
              className={`p-4 sm:p-5 rounded-2xl border ${
                isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
              } space-y-4 animate-in fade-in`}
            >
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
                  <Film className="w-4 h-4" /> Paramètres Spécifiques Agnes Video 2.5
                </span>
                <span className="text-[10px] font-mono text-zinc-400">FPS: 30 &bull; Async Task API</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Durée :</label>
                  <select
                    value={clipDuration}
                    onChange={(e) => setClipDuration(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="4">4 secondes</option>
                    <option value="5">5 secondes (Optimal)</option>
                    <option value="8">8 secondes</option>
                    <option value="10">10 secondes</option>
                    <option value="12">12 secondes (Max)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Résolution :</label>
                  <select
                    value={clipSize}
                    onChange={(e) => setClipSize(e.target.value as any)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="720P">720P Standard</option>
                    <option value="1080P">1080P Haute Définition</option>
                    <option value="1K">1K Carré</option>
                    <option value="2K">2K Ultra HD</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Cadrage :</label>
                  <select
                    value={clipAspectRatio}
                    onChange={(e) => setClipAspectRatio(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="16:9">16:9 Paysage</option>
                    <option value="9:16">9:16 Mobile</option>
                    <option value="1:1">1:1 Carré</option>
                    <option value="21:9">21:9 Cinéma</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Mode API :</label>
                  <select
                    value={clipMode}
                    onChange={(e) => setClipMode(e.target.value as any)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="text">Text-to-Video</option>
                    <option value="keyframe">Keyframes (1ère/dernière)</option>
                    <option value="reference">Référence Multimodale</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-400 block mb-1">
                  Mouvement de Caméra Mappé :
                </label>
                <select
                  value={clipCameraMotion}
                  onChange={(e) => setClipCameraMotion(e.target.value)}
                  className={`w-full rounded-xl border p-2 text-xs font-medium ${
                    isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <option value="Dolly in fluide avec travelling avant">Dolly In (Travelling avant immersif)</option>
                  <option value="Panoramique horizontal 180 degrés majestueux">Panoramique Horizontal Majestueux</option>
                  <option value="Mouvement orbital circulaire à 360 degrés">Mouvement Orbital 360°</option>
                  <option value="Plongée aérienne drone avec descente progressive">Plongée Aérienne Drone</option>
                  <option value="Zoom arrière lent et révélation d ensemble">Zoom Arrière &amp; Révélation d'Ensemble</option>
                </select>
              </div>

              {clipMode === 'keyframe' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">First Frame URL :</label>
                    <input
                      type="url"
                      value={clipFirstFrame}
                      onChange={(e) => setClipFirstFrame(e.target.value)}
                      placeholder="https://.../depart.jpg"
                      className="w-full rounded-lg border border-white/10 bg-black/40 p-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Last Frame URL :</label>
                    <input
                      type="url"
                      value={clipLastFrame}
                      onChange={(e) => setClipLastFrame(e.target.value)}
                      placeholder="https://.../arrivee.jpg"
                      className="w-full rounded-lg border border-white/10 bg-black/40 p-2 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* DYNAMIC PARAMETERS: PHOTO */}
          {outputType === 'photo' && (
            <div
              className={`p-4 sm:p-5 rounded-2xl border ${
                isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
              } space-y-4 animate-in fade-in`}
            >
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <Camera className="w-4 h-4" /> Paramètres Photoréalistes Agnes Image 2.0 Flash
                </span>
                <span className="text-[10px] font-mono text-zinc-400">ELO 1,184 &bull; Top 20 Mondial</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Résolution Tier :</label>
                  <select
                    value={photoResolution}
                    onChange={(e) => setPhotoResolution(e.target.value as any)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="1K">1K Standard (1024×1024 / 1280×720)</option>
                    <option value="2K">2K Haute Définition (2560×1440)</option>
                    <option value="3K">3K Rendu Studio</option>
                    <option value="4K">4K Ultra Haute Définition (3840×2160)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Ratio :</label>
                  <select
                    value={photoAspectRatio}
                    onChange={(e) => setPhotoAspectRatio(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="16:9">16:9 Bannière &amp; Paysage</option>
                    <option value="9:16">9:16 Story &amp; Mobile</option>
                    <option value="1:1">1:1 Carré Produit</option>
                    <option value="4:5">4:5 Portrait Social</option>
                    <option value="21:9">21:9 Panorama Cinéma</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Optique &amp; Boîtier :</label>
                  <select
                    value={photoOptics}
                    onChange={(e) => setPhotoOptics(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="Hasselblad Moyen Format 85mm f/1.4">Hasselblad Moyen Format (Piqué Ultime)</option>
                    <option value="Leica M11 Noctilux 50mm f/0.95">Leica Noctilux (Bokeh Doux)</option>
                    <option value="Sony A7R V GM 24-70mm f/2.8">Sony Alpha Studio Commercial</option>
                    <option value="Objectif Anamorphique Cinématographique 70mm">Objectif Anamorphique Cinéma 70mm</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Éclairage :</label>
                  <select
                    value={photoLighting}
                    onChange={(e) => setPhotoLighting(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="Studio Lighting 3 points avec rim light volumétrique">Studio 3 Points avec Rim Light</option>
                    <option value="Lumière naturelle Golden Hour chaude et rasante">Golden Hour Naturelle Rasante</option>
                    <option value="Éclairage dramatique clair-obscur Rembrandt">Clair-Obscur Rembrandt Dramatique</option>
                    <option value="Lumière diffuse nordique douce et feutrée">Lumière Diffuse Nordique Feutrée</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* DYNAMIC PARAMETERS: ILLUSTRATION */}
          {outputType === 'illustration' && (
            <div
              className={`p-4 sm:p-5 rounded-2xl border ${
                isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'
              } space-y-4 animate-in fade-in`}
            >
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-bold text-fuchsia-400 flex items-center gap-1.5">
                  <Palette className="w-4 h-4" /> Paramètres Artistiques Agnes Image 2.0 Flash
                </span>
                <span className="text-[10px] font-mono text-zinc-400">Rendu Vectoriel / 3D &bull; 0$ Inclus</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Style Artistique :</label>
                  <select
                    value={illustStyle}
                    onChange={(e) => setIllustStyle(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="3D Isométrique Octane Render">3D Isométrique Octane Render</option>
                    <option value="Flat Vectoriel Moderne Minimaliste">Flat Vectoriel Moderne (Style Stripe)</option>
                    <option value="Digital Concept Art Cybersécurité">Digital Concept Art Cybersécurité</option>
                    <option value="Aquarelle Éditoriale Suisse">Aquarelle Éditoriale Suisse</option>
                    <option value="Schéma Technique Blueprint Futuriste">Schéma Technique Blueprint</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Palette de Couleurs :</label>
                  <select
                    value={illustPalette}
                    onChange={(e) => setIllustPalette(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="Cyberpunk Néon & Dark Violet">Cyberpunk Néon &amp; Dark Violet</option>
                    <option value="Corporate Navy, Cyan & Slate">Corporate Navy, Cyan &amp; Slate</option>
                    <option value="Minimaliste Monochrome Noir & Blanc">Minimaliste Monochrome Noir &amp; Blanc</option>
                    <option value="Pastel Vibrant & Dégradé Moderne">Pastel Vibrant &amp; Dégradé Moderne</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Cadrage :</label>
                  <select
                    value={illustAspectRatio}
                    onChange={(e) => setIllustAspectRatio(e.target.value)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="1:1">1:1 Carré Logo / Icône</option>
                    <option value="16:9">16:9 Bannière Site &amp; Slide</option>
                    <option value="9:16">9:16 Vertical Mobile</option>
                    <option value="4:3">4:3 Illustration Éditoriale</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-400 block mb-1">Résolution Rendu :</label>
                  <select
                    value={illustResolution}
                    onChange={(e) => setIllustResolution(e.target.value as any)}
                    className={`w-full rounded-xl border p-2 text-xs font-medium ${
                      isDark ? 'border-white/10 bg-[#141624] text-white' : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <option value="1K">1K Standard</option>
                    <option value="2K">2K Haute Définition (Recommandé)</option>
                    <option value="4K">4K Rendu Affiche</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Generate Button */}
          <button
            onClick={handleGenerate}
            disabled={isGenerating || !prompt.trim()}
            className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl font-bold text-sm text-white bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 hover:opacity-95 shadow-xl shadow-violet-500/25 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>{generationProgress || 'Traitement par l’API Agnes AI...'}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-white" />
                <span>Générer l'Asset ({outputType.toUpperCase()})</span>
              </>
            )}
          </button>

          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-950/20 text-rose-300 text-xs">
              ❌ {errorMsg}
            </div>
          )}
        </div>

        {/* Right Column: Dynamic Inspector & Output Result */}
        <div className="lg:col-span-5 space-y-5">
          {/* Dynamic Agnes AI API Parameter Inspector */}
          <div
            className={`rounded-2xl border ${
              isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
            } overflow-hidden shadow-sm`}
          >
            <div
              onClick={() => setShowInspector(!showInspector)}
              className="p-3.5 border-b border-white/5 flex items-center justify-between cursor-pointer hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-violet-400" />
                <span className="text-xs font-bold text-zinc-200">
                  Inspecteur de Paramètres Agnes AI
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                  Live JSON Mapping
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard?.writeText(JSON.stringify(mappedApiPayload, null, 2));
                    setCopiedInspector(true);
                    setTimeout(() => setCopiedInspector(false), 2000);
                  }}
                  className="p-1 rounded text-zinc-400 hover:text-white"
                  title="Copier le JSON exact envoyé à l'API"
                >
                  {copiedInspector ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                {showInspector ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
              </div>
            </div>

            {showInspector && (
              <div className="p-3 bg-black/60 overflow-x-auto">
                <div className="text-[10px] font-mono text-zinc-400 mb-1.5">
                  <span className="text-violet-400 font-bold">{mappedApiPayload.method}</span>{' '}
                  <span>{mappedApiPayload.endpoint}</span>
                </div>
                <pre className="text-[11px] font-mono text-zinc-300 leading-relaxed max-h-56 overflow-y-auto">
                  {JSON.stringify(mappedApiPayload.body, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Generated Result Container */}
          <div
            className={`p-5 rounded-2xl border min-h-[300px] flex flex-col justify-between ${
              isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between border-b pb-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Livrable Produit
                </span>
                {generatedDoc && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={handleDownloadPDF}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-violet-600 text-white hover:bg-violet-500 flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                    {onSendToNotes && (
                      <button
                        onClick={handleSendToNotesAction}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-white/10 bg-white/5 text-zinc-200 hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Notes</span>
                      </button>
                    )}
                  </div>
                )}
                {generatedMediaUrl && (
                  <a
                    href={generatedMediaUrl}
                    download={`agnes-${outputType}.png`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-500 flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Télécharger HD</span>
                  </a>
                )}
              </div>

              {/* Document Result */}
              {generatedDoc && (
                <div className="space-y-3">
                  {generatedDoc.imageUrl && (
                    <div className="rounded-xl overflow-hidden border border-white/10 max-h-48">
                      <img src={generatedDoc.imageUrl} alt="Couverture" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <h3 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {generatedDoc.title}
                  </h3>
                  <div className="max-h-72 overflow-y-auto text-xs leading-relaxed text-zinc-300 pr-1">
                    <MarkdownRenderer content={generatedDoc.content} />
                  </div>
                </div>
              )}

              {/* Clip Result / Task */}
              {generatedTaskId && (
                <div className="p-4 rounded-xl border border-cyan-500/30 bg-cyan-950/20 text-center space-y-3">
                  <div className="inline-flex p-3 rounded-2xl bg-cyan-500/20 text-cyan-400">
                    <Film className="w-6 h-6 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Tâche Vidéo Agnes 2.5 Créée</h4>
                    <p className="text-xs text-zinc-400 mt-1 font-mono">
                      Task ID : {generatedTaskId}
                    </p>
                  </div>
                  {onNavigateToTab && (
                    <button
                      onClick={() => onNavigateToTab('video')}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 text-black hover:bg-cyan-400 cursor-pointer"
                    >
                      Suivre dans le Studio Vidéo
                    </button>
                  )}
                </div>
              )}

              {/* Photo or Illustration Result */}
              {generatedMediaUrl && (
                <div className="space-y-2">
                  <div className="rounded-xl overflow-hidden border border-white/10 max-h-80 bg-black flex items-center justify-center">
                    <img
                      src={generatedMediaUrl}
                      alt="Asset généré"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                    <span>Moteur : Agnes Image 2.0 Flash</span>
                    <span className="text-emerald-400 font-bold">100% Inclus $0</span>
                  </div>
                </div>
              )}

              {!generatedDoc && !generatedTaskId && !generatedMediaUrl && !isGenerating && (
                <div className="py-16 text-center text-zinc-500 text-xs">
                  Aucun asset généré pour l'instant. Choisissez vos paramètres et cliquez sur "Générer l'Asset".
                </div>
              )}

              {isGenerating && (
                <div className="py-16 text-center space-y-3">
                  <RefreshCw className="w-8 h-8 animate-spin mx-auto text-violet-400" />
                  <p className="text-xs text-zinc-300 font-medium">
                    {generationProgress || 'Traitement en cours...'}
                  </p>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-white/5 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Agnes AI API Gateway</span>
              <span>Zero-Data Retention Policy</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
