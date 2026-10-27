import React, { useState, useEffect } from 'react';
import {
  Download,
  Copy,
  Check,
  Maximize2,
  FileText,
  Sparkles,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Play,
  RotateCcw,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { MessageMediaItem } from '../types';
import { fetchSignedProxyUrl } from '../lib/imageProxy';

interface ChatMediaCardProps {
  media: MessageMediaItem;
  onOpenLightbox?: (media: MessageMediaItem) => void;
  onSaveNote?: (title: string, content: string) => void;
  onNavigateTab?: (tab: string) => void;
}

export const ChatMediaCard: React.FC<ChatMediaCardProps> = ({
  media,
  onOpenLightbox,
  onSaveNote,
  onNavigateTab,
}) => {
  const [copied, setCopied] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [hasTriedProxy, setHasTriedProxy] = useState(false);

  // Compute active image source with proxy fallback support
  const getInitialSrc = () => {
    if (media.type !== 'image') return media.url;
    if (media.url.startsWith('data:')) return media.url;
    return media.proxyUrl || media.url;
  };

  const [currentSrc, setCurrentSrc] = useState(getInitialSrc);

  // Update src if media changes
  useEffect(() => {
    setIsLoading(true);
    setHasError(false);
    setHasTriedProxy(false);
    setCurrentSrc(getInitialSrc());
  }, [media.url, media.proxyUrl]);

  const isVideo = media.type === 'video';

  const handleImageError = () => {
    // Première erreur : on demande au serveur une URL de proxy signée (le lien d'origine, ou un proxyUrl expiré, a échoué)
    if (!hasTriedProxy && !media.url.startsWith('data:')) {
      setHasTriedProxy(true);
      void fetchSignedProxyUrl(media.url).then((proxied) => {
        if (proxied) setCurrentSrc(proxied);
        else { setIsLoading(false); setHasError(true); }
      });
      return;
    }
    // If proxy also failed or data url
    setIsLoading(false);
    setHasError(true);
  };

  const handleRetry = () => {
    setIsLoading(true);
    setHasError(false);
    const retryBuster = `${media.url}${media.url.includes('?') ? '&' : '?'}t=${Date.now()}`;
    void fetchSignedProxyUrl(retryBuster).then((retryProxy) => {
      if (retryProxy) setCurrentSrc(retryProxy);
      else { setIsLoading(false); setHasError(true); }
    });
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(media.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = currentSrc || media.url;
    a.download = `${isVideo ? 'video_ia' : 'image_ia'}_${Date.now()}.${isVideo ? 'mp4' : 'png'}`;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSaveToNotes = () => {
    if (!onSaveNote) return;
    const title = `${isVideo ? '🎬 Vidéo' : '🎨 Image'} IA : ${media.prompt.slice(0, 40)}`;
    const content = `### ${isVideo ? 'Vidéo' : 'Image'} générée par IA (${media.model})\n\n**Prompt :**\n> ${media.prompt}\n\n**Moteur :** ${media.engine} | **Format :** ${media.aspectRatio || '1:1'}\n**Lien média :** [Télécharger le média](${media.url})\n\n${!isVideo ? `![${media.prompt}](${media.url})` : `*Vidéo accessible via : ${media.url}*`}`;
    onSaveNote(title, content);
  };

  return (
    <div className="group relative my-2.5 overflow-hidden rounded-2xl border border-white/15 bg-black/40 shadow-xl transition-all hover:border-violet-500/40 max-w-lg w-full">
      {/* Top Engine & Quota Badge Bar */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#121424] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs">
            {media.engine.includes('banana')
              ? '🍌'
              : media.engine.includes('flux')
              ? '⚡'
              : media.engine.includes('krea')
              ? '💎'
              : media.engine.includes('minimax')
              ? '🎁'
              : isVideo
              ? '🎬'
              : '🎨'}
          </span>
          <span className="font-semibold text-zinc-200 truncate">{media.model}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
          {media.freeTier ? (
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.2 text-emerald-300 font-semibold">
              🟢 {media.creditInfo || '100% Gratuit'}
            </span>
          ) : (
            <span className="rounded-full bg-violet-500/15 border border-violet-500/30 px-2 py-0.2 text-violet-300 font-semibold">
              🔑 {media.creditInfo || 'Token API'}
            </span>
          )}
        </div>
      </div>

      {/* Media Canvas / Player */}
      <div className="relative bg-[#080911] min-h-[220px] flex items-center justify-center overflow-hidden">
        {isVideo ? (
          <div className="relative w-full aspect-video">
            <video
              src={media.url}
              poster={media.posterUrl}
              controls
              loop
              playsInline
              onPlay={() => setIsVideoPlaying(true)}
              onPause={() => setIsVideoPlaying(false)}
              className="h-full w-full object-contain"
            />
          </div>
        ) : (
          <div className="relative w-full aspect-square max-h-[380px] flex items-center justify-center overflow-hidden bg-black/60">
            {/* Loading Skeleton */}
            {isLoading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-br from-[#0c0e1a] to-[#16192e] text-center p-4">
                <Loader2 className="h-7 w-7 animate-spin text-violet-400 mb-2.5" />
                <span className="text-xs font-semibold text-zinc-300">Rendu HD en cours de chargement...</span>
                <span className="text-[10px] text-zinc-500 mt-1 line-clamp-1 max-w-[240px]">
                  « {media.prompt} »
                </span>
              </div>
            )}

            {/* Error Fallback Box */}
            {hasError ? (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#101222] p-5 text-center">
                <AlertCircle className="h-8 w-8 text-amber-400 mb-2" />
                <span className="text-xs font-semibold text-zinc-200">Image en cours de traitement</span>
                <p className="text-[11px] text-zinc-400 mt-1 mb-3 max-w-[280px]">
                  Le serveur de rendu finalise le fichier haute définition. Cliquez pour recharger l'image :
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleRetry}
                    className="flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition-all shadow-md active:scale-95"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Réessayer l'affichage</span>
                  </button>
                  <a
                    href={media.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Lien direct</span>
                  </a>
                </div>
              </div>
            ) : (
              <div
                onClick={() => onOpenLightbox && onOpenLightbox({ ...media, url: currentSrc || media.url })}
                className="relative w-full h-full cursor-pointer group/img flex items-center justify-center"
              >
                <img
                  src={currentSrc}
                  alt={media.prompt}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                  onLoad={() => setIsLoading(false)}
                  onError={handleImageError}
                  className={`h-full w-full object-cover sm:object-contain transition-all duration-300 group-hover/img:scale-[1.02] ${
                    isLoading ? 'opacity-0' : 'opacity-100'
                  }`}
                />
                {!isLoading && (
                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="flex items-center gap-1 rounded-full bg-black/70 backdrop-blur-md px-3 py-1.5 text-xs text-white border border-white/20 shadow-lg">
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Agrandir</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Prompt Caption & Action Toolbar */}
      <div className="p-3 bg-[#0d0f1c] space-y-2 border-t border-white/10">
        <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2" title={media.prompt}>
          <span className="text-zinc-500 font-medium">Prompt : </span>
          {media.prompt}
        </p>

        <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/5">
          <div className="flex items-center gap-1">
            <button
              onClick={handleDownload}
              className="flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
              title="Télécharger en haute qualité"
            >
              <Download className="h-3 w-3 text-emerald-400" />
              <span>HD</span>
            </button>

            <button
              onClick={handleCopyUrl}
              className="flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:text-white transition-colors"
              title="Copier le lien"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-400">Copié</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Lien</span>
                </>
              )}
            </button>

            {onSaveNote && (
              <button
                onClick={handleSaveToNotes}
                className="flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 px-2 py-1 text-[11px] text-zinc-300 hover:text-violet-300 transition-colors"
                title="Sauvegarder dans vos Notes"
              >
                <FileText className="h-3 w-3 text-violet-400" />
                <span className="hidden sm:inline">Notes</span>
              </button>
            )}
          </div>

          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab(isVideo ? 'video_viral' : 'creative_studio')}
              className="flex items-center gap-1.5 rounded-lg bg-violet-600/20 border border-violet-500/30 hover:bg-violet-600/30 px-2.5 py-1 text-xs text-violet-200 font-medium transition-all min-h-[36px]"
              title={isVideo ? 'Ouvrir dans le Studio Vidéo' : 'Ouvrir dans le Studio Image'}
            >
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              <span>{isVideo ? 'Studio Vidéo' : 'Studio Image'} →</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
