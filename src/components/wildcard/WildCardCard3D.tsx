import React, { useEffect, useRef, useState } from 'react';
import { STAT_LABELS, type WildCardProfile } from '../../lib/wildcard/types';

interface Props {
  profile: WildCardProfile;
  className?: string;
  onCaptureReady?: (capture: () => string | null) => void;
}

function monogram(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (!parts.length) return 'WC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function defaultPalette(profile: WildCardProfile) {
  return profile.physical.cardPalette || {
    accent: '#5ce1ff',
    glow: '#b9f3ff',
    mid: '#07101d',
    ink: '#ffffff',
    panel: 'rgba(4,8,18,0.88)',
  };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawCover(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  focus: { x: number; y: number } | null,
): void {
  const fx = focus?.x ?? 0.5;
  const fy = focus?.y ?? 0.4;
  const ir = img.width / img.height;
  const tr = dw / dh;
  let sw: number;
  let sh: number;
  let sx: number;
  let sy: number;
  if (ir > tr) {
    sh = img.height;
    sw = img.height * tr;
    sx = Math.max(0, Math.min(img.width - sw, img.width * fx - sw / 2));
    sy = 0;
  } else {
    sw = img.width;
    sh = img.width / tr;
    sx = 0;
    sy = Math.max(0, Math.min(img.height - sh, img.height * fy - sh / 2));
  }
  g.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawContrastText(g: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  g.lineJoin = 'round';
  g.miterLimit = 2;
  g.lineWidth = 10;
  g.strokeStyle = 'rgba(0,0,0,0.92)';
  g.strokeText(text, x, y);
  g.fillStyle = '#ffffff';
  g.fillText(text, x, y);
}

function wrapContrast(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number): number {
  const words = (text || '').split(/\s+/);
  let line = '';
  let yy = y;
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (g.measureText(trial).width > maxW && line) {
      drawContrastText(g, line, x, yy);
      line = w;
      yy += lineH;
    } else line = trial;
  }
  if (line) drawContrastText(g, line, x, yy);
  return yy;
}

function paintHoloOverlay(c: HTMLCanvasElement, t: number): void {
  const g = c.getContext('2d');
  if (!g) return;
  const w = c.width;
  const h = c.height;
  g.clearRect(0, 0, w, h);
  const offset = (t * 28) % 10;
  g.fillStyle = 'rgba(180, 245, 255, 0.07)';
  for (let y = -10 + offset; y < h; y += 5) g.fillRect(0, y, w, 1.2);
  const travel = ((t * 0.28) % 1.8) - 0.4;
  const x0 = travel * w * 1.2;
  const shine = g.createLinearGradient(x0, 0, x0 + w * 0.35, h * 0.2);
  shine.addColorStop(0, 'rgba(255,255,255,0)');
  shine.addColorStop(0.5, 'rgba(190,245,255,0.28)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  g.fillRect(0, 0, w, h);
  const scanY = ((t * 90) % (h + 80)) - 40;
  const line = g.createLinearGradient(0, scanY - 18, 0, scanY + 18);
  line.addColorStop(0, 'rgba(120,230,255,0)');
  line.addColorStop(0.5, 'rgba(180,250,255,0.35)');
  line.addColorStop(1, 'rgba(120,230,255,0)');
  g.fillStyle = line;
  g.fillRect(0, scanY - 18, w, 36);
}

async function paintTexture(profile: WildCardProfile, face: 'front' | 'back'): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1536;
  const g = c.getContext('2d');
  if (!g) return c;
  const pal = defaultPalette(profile);
  const grd = g.createLinearGradient(0, 0, 0, 1536);
  grd.addColorStop(0, pal.mid || '#07101d');
  grd.addColorStop(1, '#090614');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1536);

  const portrait = profile.physical.portraitUrl;
  if (face === 'front' && portrait && (portrait.startsWith('data:image/') || /^https?:\/\//i.test(portrait))) {
    const img = await loadImage(portrait);
    if (img) {
      drawCover(g, img, 0, 0, 1024, 1536, profile.physical.photoFocus);
      const tint = g.createLinearGradient(0, 0, 0, 1536);
      tint.addColorStop(0, 'rgba(8,16,40,0.15)');
      tint.addColorStop(0.45, 'rgba(8,16,40,0.05)');
      tint.addColorStop(1, 'rgba(4,8,18,0.62)');
      g.fillStyle = tint;
      g.fillRect(0, 0, 1024, 1536);
    }
  }

  g.strokeStyle = pal.accent;
  g.lineWidth = 10;
  g.strokeRect(24, 24, 976, 1488);
  g.strokeStyle = pal.glow;
  g.globalAlpha = 0.7;
  g.lineWidth = 3;
  g.strokeRect(42, 42, 940, 1452);
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 70; y < 1500; y += 26) g.fillRect(48, y, 928, 1);

  g.font = '700 36px sans-serif';
  g.textAlign = 'left';
  const label = profile.isFiction ? 'FICTION' : profile.mode === 'historical' ? 'HISTORIQUE' : 'DOSSIER RÉEL';
  g.fillStyle = 'rgba(4,8,18,0.72)';
  g.fillRect(64, 72, 460, 78);
  drawContrastText(g, label, 80, 126);

  if (face === 'front') {
    const hasPhoto = !!(portrait && (portrait.startsWith('data:image/') || /^https?:\/\//i.test(portrait)));
    if (!hasPhoto) {
      g.fillStyle = 'rgba(80, 220, 255, 0.15)';
      g.beginPath();
      g.arc(512, 430, 180, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = pal.accent;
      g.lineWidth = 4;
      g.stroke();
      g.font = '700 120px sans-serif';
      g.textAlign = 'center';
      drawContrastText(g, monogram(profile.identity.fullName.value), 512, 470);
      g.textAlign = 'left';
    }
    g.fillStyle = pal.panel || 'rgba(4,8,18,0.88)';
    g.fillRect(56, 1000, 912, 460);
    g.font = '700 70px sans-serif';
    const afterName = wrapContrast(g, profile.identity.fullName.value, 80, 1110, 860, 78);
    g.font = '600 42px sans-serif';
    const afterJob = wrapContrast(g, profile.identity.occupation.value, 80, afterName + 58, 860, 50);
    g.font = '500 34px sans-serif';
    wrapContrast(g, `${profile.identity.nationality.value}  ·  ${profile.identity.dateOfBirth.value}`, 80, afterJob + 52, 860, 42);
  } else {
    g.fillStyle = pal.panel || 'rgba(4,8,18,0.88)';
    g.fillRect(56, 120, 912, 1340);
    g.font = '700 48px sans-serif';
    drawContrastText(g, 'INDICATEURS', 80, 200);
    profile.statistics.forEach((s, i) => {
      const y = 280 + i * 145;
      g.font = '600 34px sans-serif';
      drawContrastText(g, STAT_LABELS[s.key], 80, y);
      g.strokeStyle = pal.glow;
      g.strokeRect(80, y + 18, 860, 32);
      const w = s.score === null ? 0 : (s.score / 100) * 860;
      g.fillStyle = pal.accent;
      g.fillRect(80, y + 18, w, 32);
      g.font = '600 28px sans-serif';
      drawContrastText(g, s.score === null ? 'n/d' : String(s.score), 850, y);
    });
  }
  return c;
}

const HOLO_CSS = `
  @keyframes wc-holo-scan { from { background-position: 0 0; } to { background-position: 0 18px; } }
  @keyframes wc-holo-shine { 0% { transform: translateX(-130%) rotate(18deg); } 100% { transform: translateX(230%) rotate(18deg); } }
  .wc-holo-scan {
    background: repeating-linear-gradient(to bottom, rgba(180,245,255,0.12) 0 1px, transparent 1px 6px);
    animation: wc-holo-scan 0.9s linear infinite;
    pointer-events: none;
  }
  .wc-holo-shine {
    position: absolute; inset: -20% -40%;
    background: linear-gradient(90deg, transparent, rgba(200,250,255,0.28), transparent);
    width: 40%;
    animation: wc-holo-shine 3.2s ease-in-out infinite;
    pointer-events: none;
  }
`;

const FallbackCard: React.FC<{ profile: WildCardProfile }> = ({ profile }) => {
  const portrait = profile.physical.portraitUrl;
  const showPhoto = !!(portrait && (portrait.startsWith('data:image/') || /^https?:\/\//i.test(portrait)));
  const pal = defaultPalette(profile);
  return (
    <div data-testid="wildcard-card-fallback" className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border bg-zinc-950 p-5 text-left shadow-[0_0_40px_rgba(80,180,255,0.2)]" style={{ borderColor: pal.accent }}>
      <style>{HOLO_CSS}</style>
      {showPhoto && <img src={portrait!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />}
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-900/90 via-zinc-950/60 to-zinc-950/90" />
      <div className="wc-holo-scan absolute inset-0" />
      <div className="wc-holo-shine" />
      <div className="relative h-full">
        <div className="text-xs uppercase tracking-[0.25em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{profile.isFiction ? 'Fiction' : profile.mode === 'historical' ? 'Historique' : 'Dossier réel'}</div>
        {!showPhoto && (
          <div className="mt-6 flex h-24 w-24 items-center justify-center rounded-full border border-white/30 bg-black/40 text-3xl font-bold text-white">
            {monogram(profile.identity.fullName.value)}
          </div>
        )}
        <div className="absolute bottom-0 left-0 right-0 rounded-xl bg-black/80 p-3">
          <h3 className="text-2xl font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{profile.identity.fullName.value}</h3>
          <p className="mt-1 text-base text-white">{profile.identity.occupation.value}</p>
          <p className="mt-2 text-sm text-zinc-100">{profile.identity.nationality.value} · {profile.identity.dateOfBirth.value}</p>
        </div>
      </div>
    </div>
  );
};

export const WildCardCard3D: React.FC<Props> = ({ profile, className, onCaptureReady }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const captureRef = useRef<() => string | null>(() => null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      try {
        const THREE = await import('three');
        if (disposed || !hostRef.current) return;
        const width = host.clientWidth || 320;
        const height = host.clientHeight || 480;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.setClearColor(0x000000, 0);
        host.innerHTML = '';
        host.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 100);
        camera.position.set(0, 0, 6.2);
        const pal = defaultPalette(profile);
        const accent = Number.parseInt((pal.accent || '#5ce1ff').slice(1), 16) || 0x5ce1ff;
        const glow = Number.parseInt((pal.glow || '#b9f3ff').slice(1), 16) || 0xb9f3ff;
        const ambient = new THREE.AmbientLight(0xffffff, 0.85);
        const key = new THREE.PointLight(glow, 1.7, 20);
        key.position.set(3, 4, 5);
        const rim = new THREE.PointLight(0xaa66ff, 1.2, 20);
        rim.position.set(-4, -2, 4);
        const sweepLight = new THREE.PointLight(0x88eeff, 0.9, 12);
        sweepLight.position.set(-3, 2, 4);
        scene.add(ambient, key, rim, sweepLight);

        const frontTex = new THREE.CanvasTexture(await paintTexture(profile, 'front'));
        const backTex = new THREE.CanvasTexture(await paintTexture(profile, 'back'));
        frontTex.colorSpace = THREE.SRGBColorSpace;
        backTex.colorSpace = THREE.SRGBColorSpace;
        const materials = [
          new THREE.MeshStandardMaterial({ color: 0x14304a, metalness: 0.4, roughness: 0.3, emissive: 0x062030 }),
          new THREE.MeshStandardMaterial({ color: 0x14304a, metalness: 0.4, roughness: 0.3, emissive: 0x062030 }),
          new THREE.MeshStandardMaterial({ color: 0x14304a, metalness: 0.4, roughness: 0.3 }),
          new THREE.MeshStandardMaterial({ color: 0x14304a, metalness: 0.4, roughness: 0.3 }),
          new THREE.MeshStandardMaterial({ map: frontTex, metalness: 0.15, roughness: 0.35, emissive: 0x102030, emissiveIntensity: 0.25 }),
          new THREE.MeshStandardMaterial({ map: backTex, metalness: 0.15, roughness: 0.35, emissive: 0x102030, emissiveIntensity: 0.2 }),
        ];
        const card = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, 0.06), materials);
        scene.add(card);
        const edge = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(2.42, 3.62, 0.08)),
          new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: 0.95 }),
        );
        card.add(edge);

        const overlayCanvas = document.createElement('canvas');
        overlayCanvas.width = 512;
        overlayCanvas.height = 768;
        const overlayTex = new THREE.CanvasTexture(overlayCanvas);
        const overlayMat = new THREE.MeshBasicMaterial({
          map: overlayTex,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const overlayGeom = new THREE.PlaneGeometry(2.4, 3.6);
        const overlayFront = new THREE.Mesh(overlayGeom, overlayMat);
        overlayFront.position.z = 0.035;
        const overlayBack = new THREE.Mesh(overlayGeom, overlayMat);
        overlayBack.position.z = -0.035;
        overlayBack.rotation.y = Math.PI;
        card.add(overlayFront, overlayBack);

        const particleCount = 90;
        const particlePos = new Float32Array(particleCount * 3);
        const particleVel = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
          particlePos[i * 3] = (Math.random() - 0.5) * 5.2;
          particlePos[i * 3 + 1] = (Math.random() - 0.5) * 6.2;
          particlePos[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
          particleVel[i * 3] = (Math.random() - 0.5) * 0.004;
          particleVel[i * 3 + 1] = 0.003 + Math.random() * 0.006;
          particleVel[i * 3 + 2] = (Math.random() - 0.5) * 0.003;
        }
        const particleGeom = new THREE.BufferGeometry();
        particleGeom.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
        const particles = new THREE.Points(
          particleGeom,
          new THREE.PointsMaterial({
            color: 0x9ae8ff,
            size: 0.045,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        scene.add(particles);

        let baseY = 0.15;
        let baseX = 0.08;
        let hoverTiltX = 0;
        let hoverTiltY = 0;
        let hoverX = 0;
        let hoverY = 0;
        let hovering = false;
        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        const onDown = (e: PointerEvent) => {
          dragging = true;
          hovering = true;
          lastX = e.clientX;
          lastY = e.clientY;
          host.setPointerCapture(e.pointerId);
        };
        const applyHover = (e: PointerEvent) => {
          const rect = host.getBoundingClientRect();
          const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
          hoverX = Math.max(-1, Math.min(1, nx));
          hoverY = Math.max(-1, Math.min(1, ny));
        };
        const onMove = (e: PointerEvent) => {
          hovering = true;
          if (dragging) {
            baseY += (e.clientX - lastX) * 0.01;
            baseX += (e.clientY - lastY) * 0.008;
            baseX = Math.max(-0.6, Math.min(0.6, baseX));
            lastX = e.clientX;
            lastY = e.clientY;
          } else {
            applyHover(e);
          }
        };
        const onEnter = (e: PointerEvent) => { hovering = true; applyHover(e); };
        const onLeave = () => { if (!dragging) hovering = false; };
        const onUp = () => { dragging = false; };
        host.addEventListener('pointerdown', onDown);
        host.addEventListener('pointermove', onMove);
        host.addEventListener('pointerup', onUp);
        host.addEventListener('pointercancel', onUp);
        host.addEventListener('pointerenter', onEnter);
        host.addEventListener('pointerleave', onLeave);

        let raf = 0;
        const clock = new THREE.Clock();
        const loop = () => {
          const t = clock.getElapsedTime();
          if (!dragging && !hovering) {
            baseY += 0.0045;
            baseX += (0.08 - baseX) * 0.06;
          }
          const wantTiltX = hovering && !dragging ? hoverY * -0.28 : 0;
          const wantTiltY = hovering && !dragging ? hoverX * 0.38 : 0;
          hoverTiltX += (wantTiltX - hoverTiltX) * 0.12;
          hoverTiltY += (wantTiltY - hoverTiltY) * 0.12;
          card.rotation.y = baseY + hoverTiltY;
          card.rotation.x = baseX + hoverTiltX;
          sweepLight.position.set(Math.sin(t * 0.7) * 3.2, Math.cos(t * 0.5) * 1.6, 4);
          paintHoloOverlay(overlayCanvas, t);
          overlayTex.needsUpdate = true;
          const pos = particleGeom.getAttribute('position');
          for (let i = 0; i < particleCount; i++) {
            particlePos[i * 3] += particleVel[i * 3];
            particlePos[i * 3 + 1] += particleVel[i * 3 + 1];
            particlePos[i * 3 + 2] += particleVel[i * 3 + 2];
            if (particlePos[i * 3 + 1] > 3.4) particlePos[i * 3 + 1] = -3.4;
            if (Math.abs(particlePos[i * 3]) > 3) particleVel[i * 3] *= -1;
          }
          pos.needsUpdate = true;
          renderer.render(scene, camera);
          raf = requestAnimationFrame(loop);
        };
        loop();
        const onResize = () => {
          const w = host.clientWidth || width;
          const h = host.clientHeight || height;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };
        window.addEventListener('resize', onResize);
        captureRef.current = () => {
          try {
            renderer.render(scene, camera);
            return renderer.domElement.toDataURL('image/png');
          } catch {
            return null;
          }
        };
        onCaptureReady?.(captureRef.current);
        cleanup = () => {
          cancelAnimationFrame(raf);
          window.removeEventListener('resize', onResize);
          host.removeEventListener('pointerdown', onDown);
          host.removeEventListener('pointermove', onMove);
          host.removeEventListener('pointerup', onUp);
          host.removeEventListener('pointercancel', onUp);
          host.removeEventListener('pointerenter', onEnter);
          host.removeEventListener('pointerleave', onLeave);
          renderer.dispose();
          materials.forEach((m) => m.dispose());
          overlayMat.dispose();
          overlayGeom.dispose();
          particleGeom.dispose();
          (particles.material as InstanceType<typeof THREE.PointsMaterial>).dispose();
          frontTex.dispose();
          backTex.dispose();
          overlayTex.dispose();
          if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
        };
      } catch {
        if (!disposed) setFallback(true);
      }
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [profile, onCaptureReady]);

  if (fallback) return <div className={className}><FallbackCard profile={profile} /></div>;
  return (
    <div className={className}>
      <div ref={hostRef} data-testid="wildcard-card-3d" className="h-full min-h-[360px] w-full touch-none" />
    </div>
  );
};

export default WildCardCard3D;
