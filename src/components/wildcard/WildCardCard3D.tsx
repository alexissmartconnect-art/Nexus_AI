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
      const shine = g.createLinearGradient(0, 80, 900, 1460);
      shine.addColorStop(0.35, 'rgba(255,255,255,0)');
      shine.addColorStop(0.5, 'rgba(180,240,255,0.16)');
      shine.addColorStop(0.65, 'rgba(255,255,255,0)');
      g.fillStyle = shine;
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
  g.fillStyle = 'rgba(255,255,255,0.14)';
  for (let y = 70; y < 1500; y += 26) g.fillRect(48, y, 928, 1);

  g.font = '700 30px sans-serif';
  g.textAlign = 'left';
  const label = profile.isFiction ? 'FICTION' : profile.mode === 'historical' ? 'HISTORIQUE' : 'DOSSIER RÉEL';
  g.fillStyle = 'rgba(4,8,18,0.72)';
  g.fillRect(64, 72, 420, 70);
  drawContrastText(g, label, 80, 120);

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
    g.fillRect(56, 1040, 912, 420);
    g.font = '700 58px sans-serif';
    const afterName = wrapContrast(g, profile.identity.fullName.value, 80, 1140, 860, 66);
    g.font = '600 34px sans-serif';
    const afterJob = wrapContrast(g, profile.identity.occupation.value, 80, afterName + 56, 860, 42);
    g.font = '500 28px sans-serif';
    wrapContrast(g, `${profile.identity.nationality.value}  ·  ${profile.identity.dateOfBirth.value}`, 80, afterJob + 48, 860, 36);
  } else {
    g.fillStyle = pal.panel || 'rgba(4,8,18,0.88)';
    g.fillRect(56, 120, 912, 1340);
    g.font = '700 40px sans-serif';
    drawContrastText(g, 'INDICATEURS', 80, 190);
    profile.statistics.forEach((s, i) => {
      const y = 270 + i * 140;
      g.font = '600 28px sans-serif';
      drawContrastText(g, STAT_LABELS[s.key], 80, y);
      g.strokeStyle = pal.glow;
      g.strokeRect(80, y + 16, 860, 28);
      const w = s.score === null ? 0 : (s.score / 100) * 860;
      g.fillStyle = pal.accent;
      g.fillRect(80, y + 16, w, 28);
      g.font = '600 24px sans-serif';
      drawContrastText(g, s.score === null ? 'n/d' : String(s.score), 860, y);
    });
  }
  return c;
}

const FallbackCard: React.FC<{ profile: WildCardProfile }> = ({ profile }) => {
  const portrait = profile.physical.portraitUrl;
  const showPhoto = !!(portrait && (portrait.startsWith('data:image/') || /^https?:\/\//i.test(portrait)));
  const pal = defaultPalette(profile);
  return (
    <div data-testid="wildcard-card-fallback" className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border bg-zinc-950 p-5 text-left shadow-[0_0_40px_rgba(80,180,255,0.2)]" style={{ borderColor: pal.accent }}>
      {showPhoto && <img src={portrait!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80" />}
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-900/90 via-zinc-950/60 to-zinc-950/90" />
      <div className="relative">
        <div className="text-[10px] uppercase tracking-[0.25em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{profile.isFiction ? 'Fiction' : profile.mode === 'historical' ? 'Historique' : 'Dossier réel'}</div>
        {!showPhoto && (
          <div className="mt-6 flex h-24 w-24 items-center justify-center rounded-full border border-white/30 bg-black/40 text-3xl font-bold text-white">
            {monogram(profile.identity.fullName.value)}
          </div>
        )}
        <div className="absolute bottom-0 left-0 right-0 rounded-xl bg-black/80 p-3">
          <h3 className="text-xl font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">{profile.identity.fullName.value}</h3>
          <p className="mt-1 text-sm text-white">{profile.identity.occupation.value}</p>
          <p className="mt-2 text-xs text-zinc-100">{profile.identity.nationality.value} · {profile.identity.dateOfBirth.value}</p>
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
        const key = new THREE.PointLight(glow, 1.6, 20);
        key.position.set(3, 4, 5);
        const rim = new THREE.PointLight(0xaa66ff, 1.1, 20);
        rim.position.set(-4, -2, 4);
        scene.add(ambient, key, rim);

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

        let rotY = 0.15;
        let rotX = 0.08;
        let dragging = false;
        let lastX = 0;
        let lastY = 0;
        const onDown = (e: PointerEvent) => {
          dragging = true;
          lastX = e.clientX;
          lastY = e.clientY;
          host.setPointerCapture(e.pointerId);
        };
        const onMove = (e: PointerEvent) => {
          if (!dragging) return;
          rotY += (e.clientX - lastX) * 0.01;
          rotX += (e.clientY - lastY) * 0.008;
          rotX = Math.max(-0.6, Math.min(0.6, rotX));
          lastX = e.clientX;
          lastY = e.clientY;
        };
        const onUp = () => { dragging = false; };
        host.addEventListener('pointerdown', onDown);
        host.addEventListener('pointermove', onMove);
        host.addEventListener('pointerup', onUp);
        host.addEventListener('pointercancel', onUp);

        let raf = 0;
        const loop = () => {
          if (!dragging) rotY += 0.006;
          card.rotation.y = rotY;
          card.rotation.x = rotX;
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
          renderer.dispose();
          materials.forEach((m) => m.dispose());
          frontTex.dispose();
          backTex.dispose();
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
      <div ref={hostRef} data-testid="wildcard-card-3d" className="h-full min-h-[320px] w-full touch-none" />
    </div>
  );
};
