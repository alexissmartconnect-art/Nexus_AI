import React, { useEffect, useRef } from 'react';

interface HologramFanSimulatorProps {
  mediaUrl: string | null;
  isVideo: boolean;
  bladeCount: number;
  rpm: number;
  isSpinning: boolean;
  aspectRatio: string;
  popOutIntensity: number;
  showBladeGhost: boolean;
  fovAngle: number;
  activeEffectId?: string;
  previewLabel?: string | null;
}

/** Aperçu indicatif, indépendant du fichier téléchargé. Ne crée pas de profondeur physique. */
export const HologramFanSimulator: React.FC<HologramFanSimulatorProps> = ({
  mediaUrl, isVideo, bladeCount, rpm, isSpinning, aspectRatio, showBladeGhost, previewLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const angleRef = useRef(0);

  useEffect(() => {
    imageRef.current = null;
    if (mediaUrl && !isVideo) {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = mediaUrl;
      imageRef.current = image;
    }
  }, [mediaUrl, isVideo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const circle = aspectRatio === '1:1';
    let frame = 0;
    let last = performance.now();
    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (isSpinning) angleRef.current += (rpm / 60) * Math.PI * 2 * dt;
      const { width: w, height: h } = canvas;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      if (circle) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
        ctx.clip();
      }
      const image = imageRef.current;
      const video = videoRef.current;
      const source = isVideo ? (video && video.readyState >= 2 ? video : null) : (image?.complete && image.naturalWidth ? image : null);
      if (source) {
        const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
        const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
        if (sw && sh) {
          const scale = Math.min(w / sw, h / sh);
          ctx.drawImage(source, (w - sw * scale) / 2, (h - sh * scale) / 2, sw * scale, sh * scale);
        }
      } else {
        ctx.fillStyle = '#9ca3af';
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Aucun média chargé', w / 2, h / 2);
      }
      if (circle && isSpinning && showBladeGhost) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(angleRef.current);
        ctx.strokeStyle = 'rgba(100, 220, 240, 0.18)';
        ctx.lineWidth = 2;
        for (let i = 0; i < bladeCount; i++) {
          ctx.rotate(2 * Math.PI / bladeCount);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, h / 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [mediaUrl, isVideo, aspectRatio, isSpinning, showBladeGhost, bladeCount, rpm]);

  const dimensions = aspectRatio === '16:9' ? [640, 360] : aspectRatio === '9:16' ? [360, 640] : [640, 640];
  const circle = aspectRatio === '1:1';
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden p-3">
      {isVideo && mediaUrl && <video ref={videoRef} src={mediaUrl} playsInline muted loop autoPlay className="hidden" />}
      <div className="relative flex h-full w-full items-center justify-center">
        <canvas ref={canvasRef} width={dimensions[0]} height={dimensions[1]} className={`h-auto w-auto max-h-full max-w-full border border-cyan-400/40 bg-black object-contain ${circle ? 'rounded-full' : ''}`} />
        <span className="absolute left-2 top-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] text-cyan-200">Simulation · {aspectRatio}{previewLabel ? ` · ${previewLabel}` : ''}</span>
      </div>
    </div>
  );
};
