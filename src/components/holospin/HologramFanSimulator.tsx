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

export const HologramFanSimulator: React.FC<HologramFanSimulatorProps> = ({
  mediaUrl,
  isVideo,
  bladeCount,
  rpm,
  isSpinning,
  popOutIntensity = 1.3,
  showBladeGhost = true,
  fovAngle = 24,
  activeEffectId = 'extreme_burst',
  previewLabel = null,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const angleRef = useRef(0);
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

      if (isSpinning) {
        angleRef.current += (rpm / 60) * Math.PI * 2 * dt;
        pulsePhaseRef.current += dt * 1.5;
      } else {
        pulsePhaseRef.current += dt * 0.35;
      }

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const fanRadius = Math.min(cx, cy) * 0.72;
      const t = pulsePhaseRef.current;

      ctx.fillStyle = '#010204';
      ctx.fillRect(0, 0, w, h);

      // Ambient neon wash
      const wash = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.min(w, h) * 0.55);
      wash.addColorStop(0, 'rgba(6, 182, 212, 0.16)');
      wash.addColorStop(0.45, 'rgba(139, 92, 246, 0.08)');
      wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, fanRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.12)';
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx, cy, fanRadius * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, fanRadius * 0.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const popOutScale = 1.0 + (popOutIntensity - 1.0) * (0.85 + 0.15 * Math.sin(t));
      const effectiveRenderRadius = fanRadius * popOutScale;

      const glowGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, effectiveRenderRadius * 0.95);
      glowGrad.addColorStop(0, 'rgba(6, 182, 212, 0.28)');
      glowGrad.addColorStop(0.55, 'rgba(139, 92, 246, 0.12)');
      glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, effectiveRenderRadius * 0.95, 0, Math.PI * 2);
      ctx.fill();

      const hasMedia =
        (isVideo && videoRef.current && videoRef.current.readyState >= 2) ||
        (!isVideo && imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0);

      if (hasMedia) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.translate(0, Math.sin(t * 0.5) * 4);
        const renderW = effectiveRenderRadius * 2;
        const renderH = effectiveRenderRadius * 2;
        ctx.shadowColor = 'rgba(34, 211, 238, 0.45)';
        ctx.shadowBlur = 18;
        if (isVideo && videoRef.current) {
          ctx.drawImage(videoRef.current, -renderW / 2, -renderH / 2, renderW, renderH);
        } else if (imageRef.current) {
          ctx.drawImage(imageRef.current, -renderW / 2, -renderH / 2, renderW, renderH);
        }
        // Holographic scanlines
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = '#22d3ee';
        const scanY = ((t * 80) % renderH) - renderH / 2;
        ctx.fillRect(-renderW / 2, scanY, renderW, 3);
        ctx.globalAlpha = 1;
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(cx, cy);
        const rot = angleRef.current * 0.15;
        const explodeDist = 38 * popOutScale;
        ctx.rotate(rot);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#06b6d4';
        ctx.shadowBlur = 12;
        ctx.strokeRect(-48 * popOutScale, -30 * popOutScale, 96 * popOutScale, 60 * popOutScale);
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(
          -35 * popOutScale - explodeDist * 0.4,
          -22 * popOutScale - explodeDist * 0.6,
          70 * popOutScale,
          44 * popOutScale,
        );
        const wheelCoords = [[-55, -45], [55, -45], [-55, 45], [55, 45]] as const;
        wheelCoords.forEach(([wx, wy], idx) => {
          ctx.save();
          ctx.translate(
            wx * popOutScale + (wx > 0 ? explodeDist * 0.8 : -explodeDist * 0.8),
            wy * popOutScale + (wy > 0 ? explodeDist * 0.8 : -explodeDist * 0.8),
          );
          ctx.rotate(rot * (idx % 2 === 0 ? 2 : -2));
          ctx.strokeStyle = '#a855f7';
          ctx.shadowColor = '#c084fc';
          ctx.shadowBlur = 8;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 14 * popOutScale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.lineWidth = 1;
          for (let s = 0; s < 5; s++) {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            const sa = (s * Math.PI * 2) / 5;
            ctx.lineTo(Math.cos(sa) * 14 * popOutScale, Math.sin(sa) * 14 * popOutScale);
            ctx.stroke();
          }
          ctx.restore();
        });
        ctx.save();
        ctx.translate(0, -explodeDist * 0.5);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.9)';
        ctx.shadowColor = '#fb923c';
        ctx.shadowBlur = 16;
        ctx.fillRect(-18 * popOutScale, -12 * popOutScale, 36 * popOutScale, 24 * popOutScale);
        ctx.restore();
        ctx.restore();
      }

      if (isSpinning && showBladeGhost) {
        ctx.save();
        ctx.translate(cx, cy);
        const bladeAngleStep = (Math.PI * 2) / Math.max(1, bladeCount);
        // Persistence trails
        for (let ghost = 4; ghost >= 0; ghost--) {
          const alpha = 0.08 + (4 - ghost) * 0.07;
          ctx.globalAlpha = alpha;
          for (let b = 0; b < bladeCount; b++) {
            const bAngle = angleRef.current - ghost * 0.09 + b * bladeAngleStep;
            ctx.save();
            ctx.rotate(bAngle);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.fillRect(-3, 0, 6, fanRadius);
            const grad = ctx.createLinearGradient(0, 8, 0, fanRadius);
            grad.addColorStop(0, 'rgba(34, 211, 238, 0.15)');
            grad.addColorStop(1, 'rgba(168, 85, 247, 0.55)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, 8);
            ctx.lineTo(0, fanRadius - 2);
            ctx.stroke();
            ctx.fillStyle = '#67e8f9';
            ctx.shadowColor = '#22d3ee';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(0, fanRadius - 3, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#090d16';
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#67e8f9';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (popOutIntensity > 1.1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.45)';
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1;
        [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach((mAngle) => {
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(mAngle) * fanRadius, cy + Math.sin(mAngle) * fanRadius);
          ctx.lineTo(cx + Math.cos(mAngle) * effectiveRenderRadius, cy + Math.sin(mAngle) * effectiveRenderRadius);
          ctx.stroke();
        });
        ctx.restore();
      }

      if (activeEffectId === 'knocking_screen' || activeEffectId === 'touch_poke') {
        ctx.save();
        for (let r = 0; r < 3; r++) {
          const knockPhase = (t * 3 + r * 0.9) % Math.PI;
          const rippleR = 16 + knockPhase * 28;
          const rippleAlpha = Math.max(0, 1 - knockPhase / Math.PI);
          ctx.strokeStyle = `rgba(${r === 1 ? '168, 85, 247' : '56, 189, 248'}, ${rippleAlpha * 0.75})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx - 18, cy - 8, rippleR, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (activeEffectId === 'glass_shatter') {
        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.shadowColor = '#67e8f9';
        ctx.shadowBlur = 8;
        const crackAngles = [0.3, 0.9, 1.7, 2.5, 3.4, 4.2, 5.1, 5.8];
        crackAngles.forEach((a) => {
          const life = (t * 1.1 + a) % 2.4;
          const fly = life * 22;
          ctx.strokeStyle = `rgba(224, 242, 254, ${Math.max(0.15, 1 - life / 2.4)})`;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * (30 + fly * 0.4), cy + Math.sin(a) * (30 + fly * 0.4));
          ctx.lineTo(cx + Math.cos(a + 0.1) * (75 + fly), cy + Math.sin(a + 0.1) * (75 + fly));
          ctx.lineTo(cx + Math.cos(a - 0.05) * (130 + fly * 1.4), cy + Math.sin(a - 0.05) * (130 + fly * 1.4));
          ctx.stroke();
          // Flying shard
          ctx.fillStyle = `rgba(186, 230, 253, ${Math.max(0, 0.7 - life / 2.4)})`;
          const sx = cx + Math.cos(a) * (40 + fly * 1.6);
          const sy = cy + Math.sin(a) * (40 + fly * 1.6);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + Math.cos(a + 0.4) * 10, sy + Math.sin(a + 0.4) * 10);
          ctx.lineTo(sx + Math.cos(a - 0.3) * 16, sy + Math.sin(a - 0.3) * 16);
          ctx.closePath();
          ctx.fill();
        });
        [28, 55, 90].forEach((cr, i) => {
          ctx.strokeStyle = `rgba(224, 242, 254, ${0.55 - i * 0.12})`;
          ctx.beginPath();
          ctx.arc(cx, cy, cr + Math.sin(t * 2 + i) * 3, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.restore();
      } else if (activeEffectId === 'charging_run') {
        ctx.save();
        for (let i = 0; i < 8; i++) {
          const a = -0.4 + i * 0.12;
          const len = 40 + (Math.sin(t * 6 + i) * 0.5 + 0.5) * 50;
          ctx.strokeStyle = `rgba(34, 211, 238, ${0.15 + i * 0.05})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 20, cy + 80 + Math.sin(a) * 10);
          ctx.lineTo(cx + Math.cos(a) * (20 + len), cy + 80 - len);
          ctx.stroke();
        }
        ctx.restore();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    animationFrameRef.current = requestAnimationFrame(render);
    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [bladeCount, rpm, isSpinning, isVideo, mediaUrl, popOutIntensity, showBladeGhost, fovAngle, activeEffectId]);

  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden p-2">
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
      <div className="relative max-w-full aspect-square w-[320px] sm:w-[380px] lg:w-[460px] rounded-full p-2 bg-gradient-to-b from-cyan-950/40 via-slate-950 to-violet-950/40 border border-cyan-400/30 shadow-[0_0_80px_rgba(6,182,212,0.28)] flex items-center justify-center">
        <div className="absolute inset-0 rounded-full blur-2xl bg-cyan-500/15 pointer-events-none" />
        <div className="absolute inset-6 rounded-full blur-3xl bg-violet-500/10 pointer-events-none" />
        <canvas ref={canvasRef} width={640} height={640} className="w-full h-full rounded-full object-contain relative z-10" />
        <div className="absolute top-2 left-2 text-[9px] font-mono text-cyan-300 uppercase tracking-widest bg-slate-950/85 px-2 py-0.5 rounded border border-cyan-500/40">
          POV {bladeCount}P · {rpm} RPM · {fovAngle} mm
        </div>
        <div className="absolute bottom-2 right-2 text-[9px] font-mono text-amber-300 uppercase tracking-widest bg-slate-950/85 px-2 py-0.5 rounded border border-amber-500/40">
          Pop-out +{Math.round((popOutIntensity - 1) * 100)} % hors écran
        </div>
        {previewLabel && (
          <div className="absolute top-2 right-2 text-[9px] font-mono text-violet-200 uppercase tracking-widest bg-slate-950/85 px-2 py-0.5 rounded border border-violet-400/40">
            {previewLabel}
          </div>
        )}
      </div>
    </div>
  );
};
