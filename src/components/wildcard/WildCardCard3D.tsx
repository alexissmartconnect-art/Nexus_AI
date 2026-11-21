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

function paintTexture(profile: WildCardProfile, face: 'front' | 'back'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1536;
  const g = c.getContext('2d');
  if (!g) return c;
  const grd = g.createLinearGradient(0, 0, 0, 1536);
  grd.addColorStop(0, '#0b1020');
  grd.addColorStop(1, '#15102a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 1024, 1536);
  g.strokeStyle = 'rgba(80, 220, 255, 0.7)';
  g.lineWidth = 8;
  g.strokeRect(24, 24, 976, 1488);
  g.strokeStyle = 'rgba(160, 80, 255, 0.45)';
  g.lineWidth = 2;
  g.strokeRect(40, 40, 944, 1456);
  g.fillStyle = 'rgba(80, 220, 255, 0.12)';
  for (let y = 80; y < 1500; y += 28) {
    g.fillRect(48, y, 928, 1);
  }
  g.fillStyle = '#7ad7ff';
  g.font = '600 28px sans-serif';
  g.fillText(profile.isFiction ? 'FICTION' : profile.mode === 'historical' ? 'HISTORIQUE' : 'DOSSIER RÉEL', 80, 120);
  if (face === 'front') {
    g.fillStyle = 'rgba(80, 220, 255, 0.15)';
    g.beginPath();
    g.arc(512, 430, 180, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#7ad7ff';
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = '#e8f7ff';
    g.font = '700 120px sans-serif';
    g.textAlign = 'center';
    g.fillText(monogram(profile.identity.fullName.value), 512, 470);
    g.textAlign = 'left';
    g.fillStyle = '#f4f7ff';
    g.font = '700 52px sans-serif';
    wrap(g, profile.identity.fullName.value, 80, 720, 860, 60);
    g.fillStyle = '#9ae8ff';
    g.font = '400 32px sans-serif';
    wrap(g, profile.identity.occupation.value, 80, 900, 860, 42);
    g.fillStyle = 'rgba(200,210,230,0.85)';
    g.font = '400 26px sans-serif';
    wrap(g, `${profile.identity.nationality.value}  ·  ${profile.identity.dateOfBirth.value}`, 80, 1040, 860, 36);
  } else {
    g.fillStyle = '#f4f7ff';
    g.font = '700 40px sans-serif';
    g.fillText('INDICATEURS', 80, 180);
    profile.statistics.forEach((s, i) => {
      const y = 260 + i * 140;
      g.fillStyle = '#c8d4ee';
      g.font = '500 28px sans-serif';
      g.fillText(STAT_LABELS[s.key], 80, y);
      g.strokeStyle = 'rgba(122,215,255,0.4)';
      g.strokeRect(80, y + 16, 860, 28);
      const w = s.score === null ? 0 : (s.score / 100) * 860;
      g.fillStyle = '#5ce1ff';
      g.fillRect(80, y + 16, w, 28);
      g.fillStyle = '#7ad7ff';
      g.font = '500 24px sans-serif';
      g.fillText(s.score === null ? 'n/d' : String(s.score), 860, y);
    });
  }
  return c;
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number): void {
  const words = (text || '').split(/\s+/);
  let line = '';
  let yy = y;
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w;
    if (g.measureText(trial).width > maxW && line) {
      g.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else line = trial;
  }
  if (line) g.fillText(line, x, yy);
}

const FallbackCard: React.FC<{ profile: WildCardProfile }> = ({ profile }) => (
  <div data-testid="wildcard-card-fallback" className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl border border-cyan-400/40 bg-zinc-950 p-5 text-left shadow-[0_0_40px_rgba(80,180,255,0.2)]">
    <div className="text-[10px] uppercase tracking-[0.25em] text-cyan-300">{profile.isFiction ? 'Fiction' : profile.mode === 'historical' ? 'Historique' : 'Dossier réel'}</div>
    <div className="mt-6 flex h-24 w-24 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-400/10 text-3xl font-bold text-cyan-100">
      {monogram(profile.identity.fullName.value)}
    </div>
    <h3 className="mt-5 text-xl font-semibold text-white">{profile.identity.fullName.value}</h3>
    <p className="mt-1 text-sm text-cyan-200">{profile.identity.occupation.value}</p>
    <p className="mt-2 text-xs text-zinc-400">{profile.identity.nationality.value} · {profile.identity.dateOfBirth.value}</p>
  </div>
);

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
        const ambient = new THREE.AmbientLight(0x88aaff, 0.7);
        const key = new THREE.PointLight(0x66e0ff, 1.4, 20);
        key.position.set(3, 4, 5);
        const rim = new THREE.PointLight(0xaa66ff, 1.1, 20);
        rim.position.set(-4, -2, 4);
        scene.add(ambient, key, rim);

        const frontTex = new THREE.CanvasTexture(paintTexture(profile, 'front'));
        const backTex = new THREE.CanvasTexture(paintTexture(profile, 'back'));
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
          new THREE.LineBasicMaterial({ color: 0x7ad7ff, transparent: true, opacity: 0.8 }),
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
