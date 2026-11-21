import React, { useEffect, useRef } from 'react';
import type { SmartphoneSpec, WallpaperFit } from '../../lib/holospin/types';

interface SmartphoneSimulatorProps {
  mediaUrl: string | null;
  isVideo: boolean;
  phone: SmartphoneSpec;
  popOutIntensity: number;
  showLockScreenOverlay: boolean;
  wallpaperFitMode?: WallpaperFit;
  timeString?: string;
  dateString?: string;
  activeEffectId?: string;
  previewLabel?: string | null;
}

export const SmartphoneSimulator: React.FC<SmartphoneSimulatorProps> = ({
  mediaUrl,
  isVideo,
  phone,
  popOutIntensity = 1.35,
  showLockScreenOverlay = true,
  wallpaperFitMode = 'cover_full',
  timeString = '09:41',
  dateString = 'Mardi 17 novembre',
  activeEffectId = 'extreme_burst',
  previewLabel = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const pulsePhaseRef = useRef(0);

  useEffect(() => {
    if (mediaUrl && !isVideo) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = mediaUrl;
      imageRef.current = img;
    } else {
      imageRef.current = null;
    }
  }, [mediaUrl, isVideo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let lastTime = performance.now();

    const render = (time: number) => {
      const dt = Math.min(0.05, (time - lastTime) / 1000);
      lastTime = time;
      pulsePhaseRef.current += dt * 1.5;
      const t = pulsePhaseRef.current;
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = '#020306';
      ctx.fillRect(0, 0, w, h);
      const ambi = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, h * 0.6);
      ambi.addColorStop(0, 'rgba(139, 92, 246, 0.12)');
      ambi.addColorStop(0.5, 'rgba(6, 182, 212, 0.06)');
      ambi.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ambi;
      ctx.fillRect(0, 0, w, h);

      const phoneH = 620;
      const phoneAspectWtoH = phone.pixelWidth / phone.pixelHeight;
      const phoneW = Math.round(phoneH * phoneAspectWtoH);
      const phoneX = (w - phoneW) / 2;
      const phoneY = (h - phoneH) / 2;
      const cornerRadius = phone.notchType === 'Dynamic Island' ? 44 : 38;

      ctx.save();
      ctx.shadowColor = 'rgba(6, 182, 212, 0.35)';
      ctx.shadowBlur = 42;
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.roundRect(phoneX, phoneY, phoneW, phoneH, cornerRadius);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(phoneX - 1.5, phoneY - 1.5, phoneW + 3, phoneH + 3, cornerRadius + 1.5);
      ctx.stroke();
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(phoneX, phoneY, phoneW, phoneH, cornerRadius);
      ctx.stroke();
      ctx.restore();

      const bezel = 5;
      const sX = phoneX + bezel;
      const sY = phoneY + bezel;
      const sW = phoneW - bezel * 2;
      const sH = phoneH - bezel * 2;
      const sRadius = cornerRadius - 4;

      ctx.save();
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.roundRect(sX, sY, sW, sH, sRadius);
      ctx.fill();
      ctx.restore();

      const hasMedia =
        (isVideo && videoRef.current && videoRef.current.readyState >= 2) ||
        (!isVideo && imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0);

      const subjectCenterX = sX + sW / 2;
      const subjectCenterY = sY + sH * 0.58;
      const popOutScale = 1.0 + (popOutIntensity - 1.0) * (0.85 + 0.15 * Math.sin(t));

      if (hasMedia) {
        if (wallpaperFitMode === 'cover_full') {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(sX, sY, sW, sH, sRadius);
          ctx.clip();
          let mWidth = 16;
          let mHeight = 9;
          if (isVideo && videoRef.current) {
            mWidth = videoRef.current.videoWidth || 16;
            mHeight = videoRef.current.videoHeight || 9;
          } else if (imageRef.current) {
            mWidth = imageRef.current.naturalWidth || 16;
            mHeight = imageRef.current.naturalHeight || 9;
          }
          const screenRatio = sW / sH;
          const mediaRatio = mWidth / mHeight;
          let renderW = sW;
          let renderH = sH;
          if (mediaRatio > screenRatio) {
            renderH = sH;
            renderW = sH * mediaRatio;
          } else {
            renderW = sW;
            renderH = sW / mediaRatio;
          }
          const renderX = sX + (sW - renderW) / 2;
          const renderY = sY + (sH - renderH) / 2;
          if (isVideo && videoRef.current) ctx.drawImage(videoRef.current, renderX, renderY, renderW, renderH);
          else if (imageRef.current) ctx.drawImage(imageRef.current, renderX, renderY, renderW, renderH);
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(subjectCenterX, subjectCenterY + Math.sin(t) * 4);
          const renderW = sW * popOutScale * 1.08;
          const renderH = sW * popOutScale * 1.08;
          const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, renderW * 0.5);
          glow.addColorStop(0, 'rgba(6, 182, 212, 0.35)');
          glow.addColorStop(0.55, 'rgba(168, 85, 247, 0.14)');
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(0, 0, renderW * 0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowColor = 'rgba(34, 211, 238, 0.45)';
          ctx.shadowBlur = 16;
          if (isVideo && videoRef.current) ctx.drawImage(videoRef.current, -renderW / 2, -renderH / 2, renderW, renderH);
          else if (imageRef.current) ctx.drawImage(imageRef.current, -renderW / 2, -renderH / 2, renderW, renderH);
          ctx.restore();
        }
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(sX, sY, sW, sH, sRadius);
        ctx.clip();
        const demoGrad = ctx.createLinearGradient(sX, sY, sX, sY + sH);
        demoGrad.addColorStop(0, '#060a14');
        demoGrad.addColorStop(0.45, '#020306');
        demoGrad.addColorStop(1, '#14061a');
        ctx.fillStyle = demoGrad;
        ctx.fillRect(sX, sY, sW, sH);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1;
        for (let y = sY + 30; y < sY + sH; y += 40) {
          ctx.beginPath();
          ctx.moveTo(sX, y);
          ctx.lineTo(sX + sW, y);
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.translate(subjectCenterX, subjectCenterY);
        const rot = t * 0.25;
        const explode = 34 * popOutScale;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, 65, 65 * popOutScale, 18 * popOutScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(Math.sin(rot) * 0.08);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#06b6d4';
        ctx.shadowBlur = 14;
        ctx.strokeRect(-55 * popOutScale, -32 * popOutScale, 110 * popOutScale, 64 * popOutScale);
        ([[-60, -48], [60, -48], [-60, 48], [60, 48]] as const).forEach(([wx, wy]) => {
          ctx.save();
          ctx.translate(
            wx * popOutScale + (wx > 0 ? explode * 0.7 : -explode * 0.7),
            wy * popOutScale + (wy > 0 ? explode * 0.7 : -explode * 0.7),
          );
          ctx.strokeStyle = '#c084fc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 16 * popOutScale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        });
        ctx.fillStyle = '#fb923c';
        ctx.shadowColor = '#fb923c';
        ctx.shadowBlur = 12;
        ctx.fillRect(-18 * popOutScale, -12 * popOutScale, 36 * popOutScale, 24 * popOutScale);
        ctx.restore();
      }

      if (showLockScreenOverlay) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '600 13px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 6;
        ctx.fillText(dateString, sX + sW / 2, sY + 84);
        ctx.font = '800 66px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
        ctx.shadowBlur = 12;
        ctx.fillText(timeString, sX + sW / 2, sY + 150);
        ctx.restore();
      }

      if (activeEffectId === 'knocking_screen' || activeEffectId === 'touch_poke') {
        ctx.save();
        for (let r = 0; r < 3; r++) {
          const knockPhase = (t * 3 + r * 0.9) % Math.PI;
          const ripR = 16 + knockPhase * 24;
          const ripAlpha = Math.max(0, 1 - knockPhase / Math.PI);
          ctx.strokeStyle = `rgba(168, 85, 247, ${ripAlpha * 0.85})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(subjectCenterX, subjectCenterY - 20, ripR, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (activeEffectId === 'glass_shatter') {
        ctx.save();
        ctx.lineWidth = 1.8;
        ctx.shadowColor = '#c084fc';
        ctx.shadowBlur = 10;
        const angles = [0.2, 0.8, 1.5, 2.3, 3.1, 3.9, 4.7, 5.6];
        angles.forEach((a) => {
          const life = (t * 1.15 + a) % 2.4;
          const fly = life * 20;
          ctx.strokeStyle = `rgba(240, 249, 255, ${Math.max(0.2, 1 - life / 2.4)})`;
          ctx.beginPath();
          ctx.moveTo(subjectCenterX, subjectCenterY);
          ctx.lineTo(subjectCenterX + Math.cos(a) * (28 + fly * 0.4), subjectCenterY + Math.sin(a) * (28 + fly * 0.4));
          ctx.lineTo(subjectCenterX + Math.cos(a + 0.1) * (70 + fly), subjectCenterY + Math.sin(a + 0.1) * (70 + fly));
          ctx.lineTo(subjectCenterX + Math.cos(a - 0.05) * (120 + fly * 1.3), subjectCenterY + Math.sin(a - 0.05) * (120 + fly * 1.3));
          ctx.stroke();
          ctx.fillStyle = `rgba(224, 242, 254, ${Math.max(0, 0.65 - life / 2.4)})`;
          const sx = subjectCenterX + Math.cos(a) * (36 + fly * 1.5);
          const sy = subjectCenterY + Math.sin(a) * (36 + fly * 1.5);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(a + 0.4) * 9, sy + Math.sin(a + 0.4) * 9);
          ctx.lineTo(sx + Math.cos(a - 0.3) * 14, sy + Math.sin(a - 0.3) * 14);
          ctx.closePath();
          ctx.fill();
        });
        ctx.restore();
      }

      ctx.save();
      if (phone.notchType === 'Dynamic Island') {
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.roundRect(sX + sW / 2 - 42, sY + 12, 84, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(sX + sW / 2 + 22, sY + 24, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#000000';
        ctx.beginPath();
        ctx.arc(sX + sW / 2, sY + 18, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (showLockScreenOverlay) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.beginPath();
        ctx.roundRect(sX + sW / 2 - 50, sY + sH - 10, 100, 4, 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.beginPath();
        ctx.arc(sX + 32, sY + sH - 42, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(sX + sW - 32, sY + sH - 42, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    animationFrameRef.current = requestAnimationFrame(render);
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [mediaUrl, isVideo, phone, popOutIntensity, showLockScreenOverlay, wallpaperFitMode, timeString, dateString, activeEffectId]);

  return (
    <div className="absolute inset-0 overflow-hidden p-2">
      {isVideo && mediaUrl && (
        <video
          ref={videoRef}
          src={mediaUrl}
          playsInline
          muted
          loop
          autoPlay
          style={{ opacity: 0, position: 'absolute', pointerEvents: 'none', width: 0, height: 0 }}
        />
      )}
      <div className="absolute inset-2 flex items-center justify-center">
        <div className="relative w-auto max-w-full" style={{ aspectRatio: '9 / 19.5', height: '100%', maxHeight: '100%', minHeight: 0 }}>
        <canvas
          ref={canvasRef}
          width={440}
          height={720}
          className="relative z-10 h-full w-full object-contain drop-shadow-[0_0_48px_rgba(6,182,212,0.28)]"
          style={{ maxHeight: '100%', maxWidth: '100%' }}
        />
        <div className="absolute bottom-2 right-2 rounded border border-cyan-500/40 bg-slate-950/85 px-2 py-0.5 font-mono text-[9px] uppercase tracking-widest text-cyan-300">
          {wallpaperFitMode === 'cover_full' ? 'Plein cadre' : 'Pop-out'}
        </div>
        {previewLabel && (
          <div className="absolute top-2 right-2 text-[9px] font-mono text-cyan-200 uppercase tracking-widest bg-slate-950/85 px-2 py-0.5 rounded border border-cyan-400/40">
            {previewLabel}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
