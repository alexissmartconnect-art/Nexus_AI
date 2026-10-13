import React, { useEffect, useRef } from 'react';

interface Jarvis3DOrbCanvasProps {
  jarvisState: 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing' | 'error';
  speechVolume: number; // 0.0 to 1.0
  onClick?: () => void;
  size?: 'compact' | 'default' | 'large' | 'fullscreen';
  className?: string;
}

export const Jarvis3DOrbCanvas: React.FC<Jarvis3DOrbCanvasProps> = ({
  jarvisState,
  speechVolume,
  onClick,
  size = 'default',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animIdRef = useRef<number | null>(null);

  const isLarge = size === 'large' || size === 'fullscreen';
  const nativeResolution = size === 'fullscreen' ? 512 : size === 'large' ? 440 : 360;
  const scaleRatio = size === 'fullscreen' ? 1.55 : size === 'large' ? 1.35 : 1.0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = (canvas.width = nativeResolution);
    let height = (canvas.height = nativeResolution);
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;

    // Generate 3D sphere particles scaled to resolution
    const particleCount = isLarge ? 340 : 280;
    const particles: { theta: number; phi: number; baseRadius: number; speed: number; size: number }[] = [];
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        theta: Math.random() * Math.PI * 2,
        phi: Math.acos(Math.random() * 2 - 1),
        baseRadius: (65 + Math.random() * 15) * scaleRatio,
        speed: 0.005 + Math.random() * 0.015,
        size: (1.2 + Math.random() * 2.2) * (isLarge ? 1.25 : 1.0),
      });
    }

    // Rings coordinates scaled to resolution
    const rings = [
      { radius: 95 * scaleRatio, tiltX: 0.7, tiltY: 0.4, speed: 0.02, angle: 0 },
      { radius: 110 * scaleRatio, tiltX: -0.5, tiltY: 0.8, speed: -0.015, angle: 0 },
      { radius: 125 * scaleRatio, tiltX: 0.3, tiltY: -0.6, speed: 0.025, angle: 0 },
    ];

    let t = 0;

    const render = () => {
      t += 0.03;
      ctx.clearRect(0, 0, width, height);

      const centerX = width / 2;
      const centerY = height / 2;
      const vol = Math.min(1, Math.max(0, speechVolume));

      // Color pallete based on Jarvis State
      let primaryColor = { r: 6, g: 182, b: 212 }; // Cyan / Blue default
      let coreColor = { r: 56, g: 189, b: 248 };
      let glowColor = 'rgba(6, 182, 212, ';

      if (jarvisState === 'listening') {
        primaryColor = { r: 245, g: 158, b: 11 }; // Amber / Gold
        coreColor = { r: 251, g: 191, b: 36 };
        glowColor = 'rgba(245, 158, 11, ';
      } else if (jarvisState === 'thinking') {
        primaryColor = { r: 192, g: 38, b: 211 }; // Purple / Fuchsia
        coreColor = { r: 232, g: 121, b: 249 };
        glowColor = 'rgba(192, 38, 211, ';
      } else if (jarvisState === 'executing') {
        primaryColor = { r: 168, g: 85, b: 247 }; // Electric Purple / Amber Core
        coreColor = { r: 245, g: 158, b: 11 };
        glowColor = 'rgba(168, 85, 247, ';
      } else if (jarvisState === 'speaking') {
        primaryColor = { r: 14, g: 165, b: 233 }; // High Voltage Electric Blue
        coreColor = { r: 125, g: 211, b: 252 };
        glowColor = 'rgba(14, 165, 233, ';
      }

      // Base rotation speeds
      const rotSpeed = jarvisState === 'executing' ? 0.05 : jarvisState === 'thinking' ? 0.04 : jarvisState === 'speaking' ? 0.025 : 0.012;
      rotX += rotSpeed * 0.7;
      rotY += rotSpeed;
      rotZ += rotSpeed * 0.5;

      // 1. Ambient Background Core Glow
      const bgGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        10,
        centerX,
        centerY,
        110 + vol * 40
      );
      bgGlow.addColorStop(0, `${glowColor}${0.6 + vol * 0.4})`);
      bgGlow.addColorStop(0.35, `${glowColor}${0.2 + vol * 0.25})`);
      bgGlow.addColorStop(0.7, `${glowColor}${0.05 + vol * 0.1})`);
      bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, 150, 0, Math.PI * 2);
      ctx.fill();

      // 2. Render Soft Liquid Fluid Plumes (Organic wave pulses - no hard stroked traits)
      rings.forEach((ring) => {
        ring.angle += ring.speed * (1 + vol * 1.5);
        ctx.save();
        ctx.translate(centerX, centerY);

        const currentRadius = ring.radius + Math.sin(t * 2 + ring.radius) * 6 + vol * 22;
        const waveGrad = ctx.createRadialGradient(0, 0, currentRadius * 0.7, 0, 0, currentRadius * 1.15);
        waveGrad.addColorStop(0, `${glowColor}${0.12 + vol * 0.15})`);
        waveGrad.addColorStop(0.5, `${glowColor}${0.06 + vol * 0.08})`);
        waveGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.fillStyle = waveGrad;
        ctx.beginPath();
        ctx.arc(0, 0, currentRadius * 1.15, 0, Math.PI * 2);
        ctx.fill();

        // Organic floating liquid droplet bead
        const beadAngle = ring.angle * 2;
        const bx = Math.cos(beadAngle) * currentRadius;
        const by = Math.sin(beadAngle) * currentRadius * Math.sin(ring.tiltX);
        const bz = Math.sin(beadAngle) * currentRadius * Math.cos(ring.tiltX);
        const bscale = 300 / (300 + bz);
        const beadX = bx * bscale;
        const beadY = (by * Math.cos(ring.tiltY) - bz * Math.sin(ring.tiltY)) * bscale;

        ctx.fillStyle = `rgb(${coreColor.r}, ${coreColor.g}, ${coreColor.b})`;
        ctx.shadowColor = `rgb(${primaryColor.r}, ${primaryColor.g}, ${primaryColor.b})`;
        ctx.shadowBlur = 10 + vol * 8;
        ctx.beginPath();
        ctx.arc(beadX, beadY, (2.2 + vol * 1.8) * bscale, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 3. Render 3D Particle Cloud Matrix (Atmosphere)
      const projectedParticles: { x: number; y: number; z: number; size: number; alpha: number }[] = [];

      particles.forEach((p) => {
        p.theta += p.speed;
        const pulse = Math.sin(t * 3 + p.phi * 4) * 8 * (vol + 0.3);
        const radius = p.baseRadius + pulse + vol * 30;

        // Spherical to 3D Cartesian
        let x = radius * Math.sin(p.phi) * Math.cos(p.theta);
        let y = radius * Math.sin(p.phi) * Math.sin(p.theta);
        let z = radius * Math.cos(p.phi);

        // Rotate 3D Euler angles
        // Rotate Y
        let cosY = Math.cos(rotY), sinY = Math.sin(rotY);
        let x1 = x * cosY + z * sinY;
        let z1 = -x * sinY + z * cosY;

        // Rotate X
        let cosX = Math.cos(rotX), sinX = Math.sin(rotX);
        let y2 = y * cosX - z1 * sinX;
        let z2 = y * sinX + z1 * cosX;

        // Perspective Projection
        const fov = 260;
        const scale = fov / (fov + z2 + 80);
        const projX = centerX + x1 * scale;
        const projY = centerY + y2 * scale;
        const alpha = Math.max(0.15, Math.min(1, (z2 + 80) / 160)) * (0.6 + vol * 0.4);

        projectedParticles.push({
          x: projX,
          y: projY,
          z: z2,
          size: p.size * scale * (1 + vol * 0.8),
          alpha,
        });
      });

      // Sort particles back-to-front (Painter's algorithm)
      projectedParticles.sort((a, b) => a.z - b.z);

      // Draw particles & connect nearest nodes
      ctx.shadowBlur = 8;
      ctx.shadowColor = `rgb(${primaryColor.r}, ${primaryColor.g}, ${primaryColor.b})`;

      for (let i = 0; i < projectedParticles.length; i++) {
        const p = projectedParticles[i];
        ctx.fillStyle = `rgba(${coreColor.r}, ${coreColor.g}, ${coreColor.b}, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Central Solid Pulsing Core Reactor
      const coreR = (26 + Math.sin(t * 4) * 3) * (1 + vol * 0.6);
      const innerCoreGlow = ctx.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        coreR
      );
      innerCoreGlow.addColorStop(0, '#ffffff');
      innerCoreGlow.addColorStop(0.3, `rgb(${coreColor.r}, ${coreColor.g}, ${coreColor.b})`);
      innerCoreGlow.addColorStop(0.8, `rgba(${primaryColor.r}, ${primaryColor.g}, ${primaryColor.b}, 0.8)`);
      innerCoreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = innerCoreGlow;
      ctx.beginPath();
      ctx.arc(centerX, centerY, coreR, 0, Math.PI * 2);
      ctx.fill();

      // 5. Sound wave ripples when speaking or listening
      if (jarvisState === 'speaking' || jarvisState === 'listening') {
        for (let k = 1; k <= 3; k++) {
          const waveRadius = ((t * 40 * k) % 110) + 30;
          const waveAlpha = Math.max(0, 1 - waveRadius / 140) * (0.5 + vol * 0.5);
          ctx.strokeStyle = `rgba(${primaryColor.r}, ${primaryColor.g}, ${primaryColor.b}, ${waveAlpha})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(centerX, centerY, waveRadius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      animIdRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animIdRef.current) {
        cancelAnimationFrame(animIdRef.current);
      }
    };
  }, [jarvisState, speechVolume]);

  const sizeClass =
    size === 'fullscreen'
      ? 'w-[320px] h-[320px] xs:w-[360px] xs:h-[360px] sm:w-[420px] sm:h-[420px] md:w-[480px] md:h-[480px] max-w-[95vw] max-h-[60vh] object-contain'
      : size === 'large'
      ? 'w-64 h-64 sm:w-80 sm:h-80 md:w-96 md:h-96'
      : size === 'compact'
      ? 'w-36 h-36 sm:w-48 sm:h-48'
      : 'w-56 h-56 sm:w-72 sm:h-72';

  return (
    <div
      onClick={onClick}
      className={`relative flex items-center justify-center cursor-pointer group select-none transition-transform active:scale-95 ${className}`}
      title="Cliquez pour parler ou changer d'état neural"
    >
      <canvas
        ref={canvasRef}
        width={nativeResolution}
        height={nativeResolution}
        className={`${sizeClass} drop-shadow-[0_0_35px_rgba(6,182,212,0.4)] group-hover:drop-shadow-[0_0_55px_rgba(6,182,212,0.65)] transition-all`}
      />
    </div>
  );
};
