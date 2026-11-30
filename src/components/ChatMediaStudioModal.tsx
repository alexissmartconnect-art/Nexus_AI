import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Image as ImageIcon,
  Video,
  Coins,
  X,
  Play,
  Download,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  Zap,
  Layers,
  Sliders,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Film,
  Camera,
  Wand2,
} from 'lucide-react';
import { ApiKeyRecord, MessageMediaItem } from '../types';
import {
  generateMediaImage,
  generateMediaVideo,
  createMinimaxVideoTask,
  queryMinimaxVideoTask,
  fetchCreditsStatus,
  CreditsServiceItem,
} from '../lib/orchestratorEngine';
import { AiActivityProgress } from './AiActivityProgress';
import { askCostConfirmation, CostRefusedError } from '../lib/costGuardClient';
import { geminiKeyOf, OMNI_DEFAULT_MODEL, runOmniVideo } from '../lib/omniVideoClient';
import { geminiVideoCostUsd } from '../lib/geminiOfficialPricing';
import { formatEur, usdToEur } from '../lib/mediaTariffs';

interface ChatMediaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertMediaToChat: (
    prompt: string,
    mediaItem: MessageMediaItem,
    assistantText?: string
  ) => void;
  apiKeys: ApiKeyRecord[];
  initialTab?: 'image' | 'video' | 'credits';
  initialPrompt?: string;
  onNavigateTab?: (tab: string) => void;
}

export const ChatMediaStudioModal: React.FC<ChatMediaStudioModalProps> = ({
  isOpen,
  onClose,
  onInsertMediaToChat,
  apiKeys,
  initialTab = 'image',
  initialPrompt = '',
  onNavigateTab,
}) => {
  const [activeTab, setActiveTab] = useState<'image' | 'video' | 'credits'>(initialTab);

  // Image generation state
  const [imagePrompt, setImagePrompt] = useState(initialPrompt);
  const [imageEngine, setImageEngine] = useState<string>('banana');
  const [imageAspectRatio, setImageAspectRatio] = useState<string>('1:1');
  const [imageStyle, setImageStyle] = useState<string>('cinematic');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedImageResult, setGeneratedImageResult] = useState<MessageMediaItem | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  // Video generation state
  const [videoPrompt, setVideoPrompt] = useState(initialPrompt);
  const [videoEngine, setVideoEngine] = useState<string>('minimax-video');
  const [videoDuration, setVideoDuration] = useState<string>('5s');
  const [videoAspectRatio, setVideoAspectRatio] = useState<string>('16:9');
  const [firstFrameImage, setFirstFrameImage] = useState<string>('');
  const [promptOptimizer, setPromptOptimizer] = useState<boolean>(true);
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p'>('720p');
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoStatusText, setVideoStatusText] = useState<string>('');
  const [generatedVideoResult, setGeneratedVideoResult] = useState<MessageMediaItem | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  // Credits Inspector state
  const [creditsServices, setCreditsServices] = useState<CreditsServiceItem[]>([]);
  const [isLoadingCredits, setIsLoadingCredits] = useState(false);
  const [creditsTimestamp, setCreditsTimestamp] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (initialPrompt) {
        setImagePrompt(initialPrompt);
        setVideoPrompt(initialPrompt);
      }
      loadCredits();
    }
  }, [isOpen, initialTab, initialPrompt]);

  const loadCredits = async () => {
    setIsLoadingCredits(true);
    try {
      const data = await fetchCreditsStatus();
      if (data && Array.isArray(data.services)) {
        setCreditsServices(data.services);
        setCreditsTimestamp(data.timestamp);
      }
    } catch (err) {
      console.warn('Credits load error:', err);
    } finally {
      setIsLoadingCredits(false);
    }
  };

  const handleGenerateImage = async () => {
    if (!imagePrompt.trim()) return;
    setIsGeneratingImage(true);
    setImageError(null);
    setGeneratedImageResult(null);

    try {
      // Find matching custom key if available
      const customKey =
        imageEngine === 'agnes'
          ? apiKeys.find((k) => (k.service.toLowerCase().includes('agnes') || k.provider === 'agnes') && k.key?.trim())?.key
          : imageEngine === 'krea'
          ? apiKeys.find((k) => (k.service.toLowerCase().includes('krea') || k.provider === 'krea') && k.key?.trim())?.key
          : imageEngine === 'minimax'
          ? apiKeys.find((k) => (k.service.toLowerCase().includes('minimax') || k.provider === 'minimax') && k.key?.trim())?.key
          : apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;

      const fullPrompt =
        imageStyle !== 'none'
          ? `${imagePrompt.trim()}, ${
              imageStyle === 'cinematic'
                ? 'cinematic lighting, 35mm photograph, 8k resolution, masterwork'
                : imageStyle === 'photoreal'
                ? 'hyperrealistic photograph, macro lens, detailed skin textures, natural light'
                : imageStyle === '3d'
                ? 'octane 3D render, smooth raytracing, modern digital artwork, volumetric'
                : imageStyle === 'anime'
                ? 'high quality anime illustration, studio ghibli & makoto shinkai aesthetic'
                : 'modern minimalist design, clean composition'
            }`
          : imagePrompt.trim();

      const res = await generateMediaImage({
        prompt: fullPrompt,
        engine: imageEngine,
        aspectRatio: imageAspectRatio,
        customApiKey: customKey,
      });

      const mediaItem: MessageMediaItem = {
        id: `img_${Date.now()}`,
        type: 'image',
        url: res.imageUrl,
        proxyUrl: res.proxyUrl,
        prompt: imagePrompt.trim(),
        engine: res.engine || imageEngine,
        model: res.model || 'Gemini Banana / Flux',
        aspectRatio: imageAspectRatio,
        seed: res.seed,
        freeTier: res.freeTier,
        creditInfo: res.creditInfo,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setGeneratedImageResult(mediaItem);
    } catch (err: any) {
      setImageError(err?.message || 'Échec de la génération d’image');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!videoPrompt.trim()) return;
    setIsGeneratingVideo(true);
    setVideoError(null);
    setGeneratedVideoResult(null);
    setVideoStatusText('Initialisation de la séquence vidéo...');

    try {
      const customKey =
        videoEngine === 'agnes-video' || videoEngine === 'agnes'
          ? apiKeys.find((k) => (k.service.toLowerCase().includes('agnes') || k.provider === 'agnes') && k.key?.trim())?.key
          : videoEngine === 'minimax-video' || videoEngine === 'hailuo'
          ? apiKeys.find((k) => (k.service.toLowerCase().includes('minimax') || k.provider === 'minimax') && k.key?.trim())?.key
          : apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;

      // If MiniMax Video engine with real API key
      if ((videoEngine === 'minimax-video' || videoEngine === 'hailuo') && customKey) {
        setVideoStatusText('Envoi de la tâche à MiniMax Video-01 v2...');
        const durNum = videoDuration === '6s' ? 6 : videoDuration === '10s' ? 6 : 5;
        
        let costConfirmToken: string | undefined;
        try {
          costConfirmToken = (await askCostConfirmation({ modelId: 'minimax:video-01', seconds: 6 })).token;
        } catch (cErr: any) {
          // Annulation ou plafond : on s'arrête (pas de repli sur un autre appel payant).
          setVideoError(cErr instanceof CostRefusedError ? 'Génération annulée : rien n’a été envoyé ni facturé.' : (cErr?.message || 'Confirmation de coût impossible : rien n’a été lancé.'));
          return;
        }

        try {
          const task = await createMinimaxVideoTask({
            prompt: videoPrompt.trim(),
            model: 'video-01',
            first_frame_image: firstFrameImage.trim() || undefined,
            prompt_optimizer: promptOptimizer,
            duration: durNum,
            resolution: videoResolution,
            customApiKey: customKey,
            costConfirmToken,
          });

          if (task.taskId) {
            setVideoStatusText(`Tâche Video-01 en cours (#${task.taskId.slice(-6)})... Rendu IA 25fps`);
            // Poll for up to 25 seconds
            let attempts = 0;
            let finalUrl = '';
            while (attempts < 6 && !finalUrl) {
              await new Promise((r) => setTimeout(r, 4000));
              attempts++;
              const qRes = await queryMinimaxVideoTask(task.taskId, customKey);
              if (qRes.status === 'Success' && qRes.downloadUrl) {
                finalUrl = qRes.downloadUrl;
                break;
              }
              if (qRes.status === 'Fail') {
                throw new Error(qRes.error || 'Échec du rendu vidéo MiniMax');
              }
              setVideoStatusText(`Rendu MiniMax en cours (${qRes.status || 'Traitement'})...`);
            }

            if (finalUrl) {
              const mediaItem: MessageMediaItem = {
                id: `vid_${Date.now()}`,
                type: 'video',
                url: finalUrl,
                prompt: videoPrompt.trim(),
                engine: 'minimax-video',
                model: 'MiniMax Video-01 v2 (Hailuo AI)',
                aspectRatio: videoAspectRatio,
                duration: `${durNum}s`,
                freeTier: false,
                creditInfo: '🎁 Crédits MiniMax Video-01 V2',
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              };
              setGeneratedVideoResult(mediaItem);
              return;
            }
            setVideoError(
              `La tâche MiniMax Video-01 (#${task.taskId}) est toujours en cours d’encodage côté serveur. Aucune seconde génération n’a été lancée pour éviter une double facturation.`
            );
            return;
          }
        } catch (mErr: any) {
          setVideoError(mErr?.message || 'Échec de la génération MiniMax Video-01. Aucune relance payante automatique n’a été effectuée.');
          return;
        }
      }

      if (videoEngine === 'gemini-omni') {
        const secs = Math.min(15, Math.max(3, parseInt(videoDuration, 10) || 8));
        const frame = firstFrameImage.trim();
        try {
          const out = await runOmniVideo(
            { prompt: videoPrompt.trim(), seconds: secs, resolution: '720p', aspectRatio: videoAspectRatio === '9:16' ? '9:16' : '16:9', ...(frame ? { images: [frame], mode: 'image' as const } : {}) },
            { apiKey: geminiKeyOf(apiKeys), onStatus: setVideoStatusText },
          );
          setGeneratedVideoResult({
            id: `vid_${Date.now()}`, type: 'video', url: out.blobUrl, prompt: videoPrompt.trim(), engine: 'gemini-omni', model: out.model,
            aspectRatio: videoAspectRatio, duration: `${secs}s`, freeTier: false, creditInfo: out.cost?.text,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          });
        } catch (oErr: any) {
          setVideoError(oErr instanceof CostRefusedError ? 'Génération annulée : rien n’a été envoyé ni facturé.' : `${oErr?.message || 'Échec Gemini Omni.'}${oErr?.helpUrl ? ` (${oErr.helpUrl})` : ''}`);
        }
        return;
      }

      setVideoStatusText('Génération & encodage de la vidéo cinématique...');
      const res = await generateMediaVideo({
        prompt: videoPrompt.trim(),
        engine: videoEngine,
        duration: videoDuration,
        aspectRatio: videoAspectRatio,
        customApiKey: customKey,
      });

      const mediaItem: MessageMediaItem = {
        id: `vid_${Date.now()}`,
        type: 'video',
        url: res.videoUrl,
        posterUrl: res.posterUrl,
        prompt: videoPrompt.trim(),
        engine: res.engine || videoEngine,
        model: res.model || 'Google Veo 2 / Motion AI',
        aspectRatio: videoAspectRatio,
        duration: res.duration || videoDuration,
        seed: res.seed,
        freeTier: res.freeTier,
        creditInfo: res.creditInfo,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setGeneratedVideoResult(mediaItem);
    } catch (err: any) {
      setVideoError(err?.message || 'Échec de la génération de vidéo');
    } finally {
      setIsGeneratingVideo(false);
      setVideoStatusText('');
    }
  };

  const handleInsertCurrentMedia = (media: MessageMediaItem) => {
    const isVid = media.type === 'video';
    const textMsg = isVid
      ? `🎬 **Vidéo IA générée avec succès** via **${media.model}** :\n\n> *« ${media.prompt} »*\n\nDurée : \`${media.duration || '5s'}\` | Format : \`${media.aspectRatio || '16:9'}\` | Crédits : \`${media.creditInfo || 'Inclus'}\``
      : `🎨 **Image IA générée avec succès** via **${media.model}** :\n\n> *« ${media.prompt} »*\n\nFormat : \`${media.aspectRatio || '1:1'}\` | Crédits : \`${media.creditInfo || 'Inclus'}\``;

    onInsertMediaToChat(media.prompt, media, textMsg);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 animate-in fade-in duration-200">
      <div className="relative flex flex-col w-full max-w-2xl max-h-[90vh] rounded-2xl border border-white/15 bg-[#0f111c] text-white shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header with Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 bg-[#141728]">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-violet-600 to-pink-500 shadow-md">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white leading-tight">
                Studio Média & Crédits Orchestrateur
              </h2>
              <p className="text-[11px] text-zinc-400">
                Génération instantanée dans le fil de conversation
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-zinc-300 hover:bg-white/20 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Selection Switcher */}
        <div className="flex border-b border-white/10 bg-[#0c0e18] px-3 pt-2 gap-1 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('image')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-xl transition-all border-b-2 ${
              activeTab === 'image'
                ? 'bg-[#15182a] border-violet-500 text-violet-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>🎨 Générer Image (Banana, Flux, Krea)</span>
          </button>

          <button
            onClick={() => setActiveTab('video')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-xl transition-all border-b-2 ${
              activeTab === 'video'
                ? 'bg-[#15182a] border-pink-500 text-pink-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
            }`}
          >
            <Video className="h-3.5 w-3.5" />
            <span>🎬 Générer Vidéo (Veo 2, Hailuo, H3)</span>
          </button>

          <button
            onClick={() => setActiveTab('credits')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-xl transition-all border-b-2 ${
              activeTab === 'credits'
                ? 'bg-[#15182a] border-emerald-500 text-emerald-300'
                : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
            }`}
          >
            <Coins className="h-3.5 w-3.5 text-emerald-400" />
            <span>💳 Solde & Quotas Gratuits</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* TAB 1: IMAGE GENERATION */}
          {activeTab === 'image' && (
            <div className="space-y-4">
              {/* Prompt Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between">
                  <span>Description du visuel (Prompt)</span>
                  <span className="text-[11px] text-zinc-500">Français ou Anglais</span>
                </label>
                <textarea
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  placeholder="Ex: Un renard néon cyberpunk dans une ruelle de Tokyo sous la pluie nocturne, lumières volumétriques 8k..."
                  rows={3}
                  className="w-full rounded-xl border border-white/15 bg-black/40 p-3 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none transition-all leading-relaxed"
                />

                {/* Quick Inspirations */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    '🍌 Paysage futuriste utopique en verre et végétation',
                    '💎 Logo 3D isométrique minimaliste pour startup IA',
                    '⚡ Portrait cinématique 35mm d’un astronaute sur Mars',
                    '🎨 Coucher de soleil sur une baie océanique en aquarelle',
                  ].map((sug, idx) => (
                    <button
                      key={idx}
                      onClick={() => setImagePrompt(sug.slice(2))}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-400 hover:text-violet-300 hover:border-violet-500/30 transition-all text-left truncate max-w-full"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              {/* Engine Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-violet-400" />
                  <span>Moteur de Rendu IA</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'banana',
                      name: '🍌 Gemini Banana / Imagen 3',
                      badge: 'Google AI (Inclus)',
                      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                      desc: 'Haute fidélité & prompt multimodal',
                    },
                    {
                      id: 'flux',
                      name: '⚡ Flux.1 Pro High-Res',
                      badge: '100% Gratuit',
                      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                      desc: 'Détails fins 8k sans clé requise',
                    },
                    {
                      id: 'turbo',
                      name: '🚀 SDXL Turbo Instant',
                      badge: 'Ultra-Rapide (~2s)',
                      badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
                      desc: 'Génération instantanée',
                    },
                    {
                      id: 'krea',
                      name: '💎 Krea.ai 1 Pro',
                      badge: 'Token Krea',
                      badgeColor: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
                      desc: 'Rendu créatif & 3D Octane',
                    },
                    {
                      id: 'minimax',
                      name: '🎁 MiniMax Image-01',
                      badge: 'Crédits Gratuits',
                      badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
                      desc: 'Hailuo AI Photoréalisme',
                    },
                    {
                      id: 'agnes',
                      name: '🌸 Agnes Image 2.1 Flash',
                      badge: 'Zero-Retention 🛡️',
                      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
                      desc: 'Rendu éclair anonymisé & haute précision',
                    },
                    {
                      id: 'h3',
                      name: '🎬 Kling H3 Cinema',
                      badge: 'Style 70mm',
                      badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
                      desc: 'Cadrage cinéma & anamorphique',
                    },
                  ].map((eng) => (
                    <button
                      key={eng.id}
                      onClick={() => setImageEngine(eng.id)}
                      className={`flex flex-col p-2.5 rounded-xl border text-left transition-all ${
                        imageEngine === eng.id
                          ? 'bg-violet-600/15 border-violet-500 text-white shadow-md shadow-violet-900/20'
                          : 'bg-white/[0.02] border-white/10 text-zinc-300 hover:border-white/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-semibold text-xs truncate">{eng.name}</span>
                      </div>
                      <span
                        className={`inline-block w-fit px-1.5 py-0.5 rounded text-[9px] font-mono border ${eng.badgeColor}`}
                      >
                        {eng.badge}
                      </span>
                      <span className="text-[10px] text-zinc-500 mt-1 line-clamp-1">
                        {eng.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Format / Aspect Ratio & Styles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Aspect Ratio */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Format & Ratio</label>
                  <div className="flex gap-1.5">
                    {[
                      { id: '1:1', label: '1:1 Carré (1024x1024)' },
                      { id: '16:9', label: '16:9 Paysage (1280x720)' },
                      { id: '9:16', label: '9:16 Story (720x1280)' },
                      { id: '4:3', label: '4:3 Classique' },
                    ].map((ratio) => (
                      <button
                        key={ratio.id}
                        onClick={() => setImageAspectRatio(ratio.id)}
                        className={`flex-1 py-1.5 px-2 rounded-lg border text-center text-xs font-medium transition-all ${
                          imageAspectRatio === ratio.id
                            ? 'bg-violet-600 text-white border-violet-500'
                            : 'bg-white/[0.02] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {ratio.id}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Style preset */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Style Esthétique</label>
                  <select
                    value={imageStyle}
                    onChange={(e) => setImageStyle(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  >
                    <option value="cinematic">Cinématique 35mm & Éclairage Studio</option>
                    <option value="photoreal">Photographie Réaliste Ultra-Détaillée</option>
                    <option value="3d">Rendu 3D Octane / Krea Digital Art</option>
                    <option value="anime">Anime & Illustration Artistique</option>
                    <option value="minimalist">Minimaliste & Graphique Moderne</option>
                    <option value="none">Brut (Sans modificateur de style)</option>
                  </select>
                </div>
              </div>

              {/* Error Message */}
              {imageError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                  <span>{imageError}</span>
                </div>
              )}

              {/* Live Image Preview (if generated) */}
              {generatedImageResult && (
                <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between text-xs text-emerald-300 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Image générée avec succès !
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {generatedImageResult.creditInfo}
                    </span>
                  </div>

                  <div className="relative aspect-video max-h-56 w-full overflow-hidden rounded-lg border border-white/10 bg-black flex items-center justify-center">
                    <img
                      src={generatedImageResult.proxyUrl || generatedImageResult.url}
                      alt={generatedImageResult.prompt}
                      referrerPolicy="no-referrer"
                      crossOrigin="anonymous"
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      onClick={() => handleInsertCurrentMedia(generatedImageResult)}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow-lg hover:from-emerald-500 hover:to-teal-500 transition-all active:scale-95"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Insérer dans la Conversation</span>
                    </button>
                  </div>
                </div>
              )}

              {/* In-Progress Image Feedback */}
              {isGeneratingImage && (
                <AiActivityProgress
                  isActive={isGeneratingImage}
                  variant="card"
                  label="Génération de l'Image IA en cours..."
                  modelName={imageEngine}
                  steps={[
                    'Encodage du prompt & paramètres de style',
                    'Diffusion latente & synthèse des textures',
                    'Rendu haute résolution & post-traitement',
                  ]}
                />
              )}

              {/* Action Button */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    {imageEngine === 'flux' || imageEngine === 'turbo'
                      ? '100% Gratuit Illimité (0€)'
                      : imageEngine === 'banana'
                      ? 'Quota Gemini inclus'
                      : imageEngine === 'minimax'
                      ? 'Crédits Gratuits d’inscription'
                      : 'Token API'}
                  </span>
                </div>

                <button
                  onClick={handleGenerateImage}
                  disabled={isGeneratingImage || !imagePrompt.trim()}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/30 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all"
                >
                  <Wand2 className={`h-4 w-4 ${isGeneratingImage ? 'animate-spin' : ''}`} />
                  <span>{isGeneratingImage ? 'Génération en cours…' : 'Générer l’Image'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: VIDEO GENERATION */}
          {activeTab === 'video' && (
            <div className="space-y-4">
              {/* Prompt Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between">
                  <span>Description de la scène & mouvement (Prompt Vidéo)</span>
                  <span className="text-[11px] text-zinc-500">Mouvement dynamique</span>
                </label>
                <textarea
                  value={videoPrompt}
                  onChange={(e) => setVideoPrompt(e.target.value)}
                  placeholder="Ex: Vol de drone au-dessus d'une cité futuriste illuminée de néons violets au crépuscule, mouvement de caméra fluide 4k 60fps..."
                  rows={3}
                  className="w-full rounded-xl border border-white/15 bg-black/40 p-3 text-xs text-white placeholder-zinc-500 focus:border-pink-500 focus:outline-none transition-all leading-relaxed"
                />

                {/* Quick Inspirations */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    '🎬 Goutte d’eau en ultra ralenti tombant dans un lac miroir',
                    '✨ Voyage hyperespace interstellaire avec distorsion lumineuse',
                    '🏎️ Course de voitures cyberpunk dans un tunnel de néons',
                    '🌊 Vagues océaniques bioluminescentes sous la lune',
                  ].map((sug, idx) => (
                    <button
                      key={idx}
                      onClick={() => setVideoPrompt(sug.slice(2))}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-400 hover:text-pink-300 hover:border-pink-500/30 transition-all text-left truncate max-w-full"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              {/* Video Engine Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                  <Film className="h-3.5 w-3.5 text-pink-400" />
                  <span>Moteur de Génération Vidéo</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    {
                      id: 'agnes-video',
                      name: '🌸 Agnes Video 1.0',
                      badge: 'Anonymat Total 🛡️',
                      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                      desc: 'Moteur vidéo instantané sans conservation de données',
                    },
                    {
                      id: 'minimax-video',
                      name: '🌟 MiniMax Video-01 v2',
                      badge: 'Hailuo AI Video-01 (Officiel)',
                      badgeColor: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
                      desc: 'API Video-01 V2 réelle (5s-6s, 720p/1080p, text & image to video via clé API MiniMax)',
                    },
                    {
                      id: 'gemini-omni',
                      name: '🎬 Google Gemini Omni Flash',
                      badge: `Payant ${formatEur(usdToEur(geminiVideoCostUsd(OMNI_DEFAULT_MODEL, 8, '720p') ?? 0), true)} / 8 s`,
                      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                      desc: 'Remplaçant de Veo · audio natif · 3–15 s · clé Gemini (palier payant)',
                    },
                  ].map((eng) => (
                    <button
                      key={eng.id}
                      onClick={() => setVideoEngine(eng.id)}
                      className={`flex flex-col p-2.5 rounded-xl border text-left transition-all ${
                        videoEngine === eng.id
                          ? 'bg-pink-600/15 border-pink-500 text-white shadow-md shadow-pink-900/20'
                          : 'bg-white/[0.02] border-white/10 text-zinc-300 hover:border-white/20 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-semibold text-xs truncate">{eng.name}</span>
                      </div>
                      <span
                        className={`inline-block w-fit px-1.5 py-0.5 rounded text-[9px] font-mono border ${eng.badgeColor}`}
                      >
                        {eng.badge}
                      </span>
                      <span className="text-[10px] text-zinc-500 mt-1 line-clamp-1">
                        {eng.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Specific Options for MiniMax Video-01 v2 */}
              {videoEngine === 'minimax-video' && (
                <div className="rounded-xl border border-pink-500/30 bg-pink-950/20 p-3 space-y-3 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between text-xs text-pink-300 font-semibold border-b border-pink-500/20 pb-2">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-pink-400" />
                      Paramètres Avancés MiniMax Video-01 V2
                    </span>
                    <a
                      href="https://platform.minimax.io/docs/api-reference/video-generation-v2-create"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] text-pink-400 hover:text-pink-300 flex items-center gap-1 underline"
                    >
                      <span>Doc Officielle</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {/* Image-to-Video Option */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                      <Camera className="h-3 w-3 text-pink-400" />
                      <span>Première image / Image-to-Video (URL optionnelle)</span>
                    </label>
                    <input
                      type="text"
                      value={firstFrameImage}
                      onChange={(e) => setFirstFrameImage(e.target.value)}
                      placeholder="https://... (Laissez vide pour Text-to-Video pur)"
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-pink-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    {/* Resolution */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-zinc-300">Résolution</label>
                      <div className="flex gap-2">
                        {(['720p', '1080p'] as const).map((res) => (
                          <button
                            key={res}
                            type="button"
                            onClick={() => setVideoResolution(res)}
                            className={`flex-1 py-1 rounded-lg border text-center text-xs font-mono transition-all ${
                              videoResolution === res
                                ? 'bg-pink-600 text-white border-pink-500'
                                : 'bg-black/40 border-white/10 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {res}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Prompt Optimizer */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-zinc-300">Optimiseur MiniMax</label>
                      <button
                        type="button"
                        onClick={() => setPromptOptimizer(!promptOptimizer)}
                        className={`w-full py-1 rounded-lg border text-center text-xs font-medium transition-all flex items-center justify-center gap-1.5 ${
                          promptOptimizer
                            ? 'bg-pink-600/30 border-pink-500 text-pink-200'
                            : 'bg-black/40 border-white/10 text-zinc-400'
                        }`}
                      >
                        <Zap className="h-3 w-3 text-pink-400" />
                        <span>{promptOptimizer ? 'Activé (Recommandé)' : 'Désactivé'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Duration & Aspect Ratio */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Durée du Clip</label>
                  <div className="flex gap-2">
                    {(videoEngine === 'minimax-video' ? ['5s', '6s'] : videoEngine === 'gemini-omni' ? ['4s', '8s', '10s'] : ['5s', '10s']).map((dur) => (
                      <button
                        key={dur}
                        onClick={() => setVideoDuration(dur)}
                        className={`flex-1 py-1.5 rounded-lg border text-center text-xs font-medium transition-all ${
                          videoDuration === dur
                            ? 'bg-pink-600 text-white border-pink-500'
                            : 'bg-white/[0.02] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {dur}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Format</label>
                  <div className="flex gap-2">
                    {[
                      { id: '16:9', label: '16:9 Cinéma' },
                      { id: '9:16', label: '9:16 Reels' },
                    ].map((r) => (
                      <button
                        key={r.id}
                        onClick={() => setVideoAspectRatio(r.id)}
                        className={`flex-1 py-1.5 rounded-lg border text-center text-xs font-medium transition-all ${
                          videoAspectRatio === r.id
                            ? 'bg-pink-600 text-white border-pink-500'
                            : 'bg-white/[0.02] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {r.id}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Error Message */}
              {videoError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                  <span>{videoError}</span>
                </div>
              )}

              {/* Video Preview */}
              {generatedVideoResult && (
                <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between text-xs text-emerald-300 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Vidéo générée avec succès !
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {generatedVideoResult.creditInfo}
                    </span>
                  </div>

                  <div className="relative aspect-video max-h-60 w-full overflow-hidden rounded-lg border border-white/10 bg-black">
                    <video
                      src={generatedVideoResult.url}
                      controls
                      autoPlay
                      loop
                      muted
                      poster={generatedVideoResult.posterUrl}
                      className="h-full w-full object-contain"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      onClick={() => handleInsertCurrentMedia(generatedVideoResult)}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow-lg hover:from-emerald-500 hover:to-teal-500 transition-all active:scale-95"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Insérer la Vidéo dans le Chat</span>
                    </button>
                  </div>
                </div>
              )}

              {/* In-Progress Video Feedback */}
              {isGeneratingVideo && (
                <AiActivityProgress
                  isActive={isGeneratingVideo}
                  variant="card"
                  label={videoStatusText || "Génération du Clip Vidéo IA en cours..."}
                  modelName={videoEngine === 'minimax-video' ? 'MiniMax Video-01 v2' : videoEngine}
                  steps={[
                    'Storyboard & interpolation spatio-temporelle',
                    'Calcul des vecteurs de mouvement & frames clés',
                    'Encodage MP4 / H.264 & rendu final',
                  ]}
                />
              )}

              {/* Action Button */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5 text-emerald-400" />
                  <span>
                    {videoEngine === 'gemini-omni'
                      ? `Payant : ${(geminiVideoCostUsd(OMNI_DEFAULT_MODEL, parseInt(videoDuration, 10) || 8, '720p') ?? 0).toFixed(3)} $ (720p), confirmation avant envoi`
                      : videoEngine === 'motion'
                      ? '100% Gratuit Illimité (0€)'
                      : videoEngine === 'minimax-video'
                      ? 'Crédits Gratuits d’inscription Hailuo'
                      : 'Moteur Vidéo Pro'}
                  </span>
                </div>

                <button
                  onClick={handleGenerateVideo}
                  disabled={isGeneratingVideo || !videoPrompt.trim()}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-pink-600/30 hover:from-pink-500 hover:to-rose-500 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all"
                >
                  <Wand2 className={`h-4 w-4 ${isGeneratingVideo ? 'animate-spin' : ''}`} />
                  <span>{isGeneratingVideo ? 'Génération du clip vidéo…' : 'Générer la Vidéo'}</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: CREDITS & QUOTAS STATUS */}
          {activeTab === 'credits' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-emerald-400" />
                    <span>Statut des Crédits & Quotas Gratuits</span>
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Services dont une clé est configurée côté serveur (les soldes ne sont pas mesurés)
                  </p>
                </div>

                <button
                  onClick={loadCredits}
                  disabled={isLoadingCredits}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/[0.08] active:scale-95 transition-all"
                >
                  <RefreshCw className={`h-3 w-3 ${isLoadingCredits ? 'animate-spin text-emerald-400' : ''}`} />
                  <span>Actualiser</span>
                </button>
              </div>

              {/* Free Generative AI Banner */}
              <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 to-teal-950/20 p-3 text-xs text-emerald-200">
                <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Statut des services (présence des clés)</span>
                </div>
                <p className="text-[11px] text-emerald-200/90 mt-1">
                  Ce panneau indique seulement si une clé est présente. La validité des clés, les crédits restants et les limites ne sont pas vérifiés : en cas de refus du fournisseur, l’erreur réelle s’affiche lors de la génération.</p>
              </div>

              {/* Services Grid */}
              <div className="space-y-2">
                {creditsServices.map((srv) => (
                  <div
                    key={srv.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] transition-all"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#181b2e] border border-white/10 text-sm">
                        {srv.id.includes('banana')
                          ? '🍌'
                          : srv.id.includes('flux')
                          ? '⚡'
                          : srv.id.includes('minimax')
                          ? '🎁'
                          : srv.id.includes('krea')
                          ? '💎'
                          : srv.id.includes('veo')
                          ? '🎬'
                          : '🤖'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-zinc-100">{srv.name}</span>
                          <span
                            className={`rounded-full px-2 py-0.2 text-[10px] font-semibold border ${
                              srv.isFree
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-violet-500/15 border-violet-500/30 text-violet-300'
                            }`}
                          >
                            {srv.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">{srv.desc}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 pt-1 sm:pt-0 border-t sm:border-t-0 border-white/5">
                      <div className="text-right">
                        <div className="text-xs font-mono font-semibold text-emerald-400">
                          {srv.quota}
                        </div>
                        <div className="text-[10px] text-zinc-500">{srv.creditBalance}</div>
                      </div>

                      {srv.link && (
                        <a
                          href={srv.link}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-zinc-400 hover:text-white hover:bg-white/20 transition-colors"
                          title="Accéder au portail officiel"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {creditsTimestamp && (
                <div className="text-[10px] text-zinc-500 text-center pt-1 font-mono">
                  Dernière vérification du solde : {new Date(creditsTimestamp).toLocaleTimeString()}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
