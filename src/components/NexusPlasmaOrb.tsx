import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { OrbUiMode } from '../lib/orbVoiceUi';

/**
 * Orbe plasma de Nexus (style de la vidéo de référence) :
 * sphère translucide faite de rubans d'énergie qui se tordent (bruit simplex 3D), cœur net + halo, dégradé cyan → indigo,
 * croisements blancs ; gerbes de particules ; 6 panneaux de verre (fonctions de Nexus) qui tournent sur un anneau magenta
 * pendant la réflexion, convergent au moment de la parole, éclair blanc/cyan + flare horizontal, puis le cœur pulse avec
 * l'audio réellement joué.
 *
 * - Un seul canvas WebGL (three.js), cadence adaptative (la résolution baisse si l'appareil rame), pause quand l'onglet est caché.
 * - `prefers-reduced-motion` : mouvement presque figé, ni gerbes ni éclair ni panneaux tournants.
 * - Repli CSS si WebGL est indisponible ou perdu.
 */

export interface NexusPlasmaOrbProps {
  mode: OrbUiMode;
  /** 0..1 : niveau micro réel (écoute) ou audio réellement joué (parole). */
  level: number;
  reducedMotion: boolean;
  className?: string;
}

const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const SHELL_VERT = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main(){
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const SHELL_FRAG = /* glsl */ `
precision highp float;
uniform float uTime; uniform float uEnergy; uniform float uGlow; uniform float uBack; uniform float uHue; uniform float uErr;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE_GLSL}
void main(){
  vec3 p = normalize(vP);
  float t = uTime;
  vec3 q = p * 1.12 + vec3(t * 0.13, -t * 0.09, t * 0.07);
  vec3 w = vec3(snoise(q + 3.1), snoise(q + 7.7), snoise(q + 11.3));
  q += w * (0.22 + 0.22 * uEnergy);
  float n1 = snoise(q + vec3(0.0, t * 0.10, 0.0));
  float n2 = snoise(q * 1.22 + vec3(5.2, 1.3, t * 0.08));
  float a1 = abs(n1); float a2 = abs(n2);
  float core1 = 1.0 - smoothstep(0.0, 0.052 + 0.018 * uEnergy, a1);
  float core2 = 1.0 - smoothstep(0.0, 0.046 + 0.016 * uEnergy, a2);
  float halo = (exp(-a1 * 7.5) + exp(-a2 * 7.5)) * 0.34;
  float cross = exp(-(a1 + a2) * 11.0);
  float hue = clamp(0.5 * snoise(p * 1.1 + t * 0.05 + 9.0) + uHue, 0.0, 1.0);
  vec3 cyan = vec3(0.0, 0.93, 1.0);
  vec3 indigo = vec3(0.34, 0.38, 0.96);
  vec3 base = mix(cyan, indigo, smoothstep(0.25, 0.85, hue));
  vec3 col = base * (max(core1, core2) * 1.15 + halo) + vec3(1.0) * cross * 1.5;
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
  col += mix(cyan, indigo, 0.45) * fres * 0.5;
  col += base * 0.035;
  col *= uGlow * uBack;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(1.0, 0.30, 0.22) * l * 1.2, uErr);
  gl_FragColor = vec4(col, clamp(l * 1.2, 0.0, 1.0));
}`;

function softTexture(size: number, stops: Array<[number, string]>): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

type IconName = 'wand' | 'document' | 'clap' | 'bubble' | 'image' | 'wave';
export const PANEL_ICONS: IconName[] = ['document', 'clap', 'wave', 'bubble', 'wand', 'image'];

/** Panneau de verre dépoli : fond translucide, liseré lumineux, icône blanche au trait. */
function panelTexture(icon: IconName): THREE.CanvasTexture {
  const W = 256, H = 192;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, 'rgba(190,235,255,0.34)'); bg.addColorStop(1, 'rgba(120,170,255,0.16)');
  rr(6, 6, W - 12, H - 12, 22); g.fillStyle = bg; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(210,245,255,0.85)'; g.stroke();
  g.strokeStyle = '#ffffff'; g.fillStyle = '#ffffff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(160,230,255,0.9)'; g.shadowBlur = 10;
  const cx = W / 2, cy = H / 2;
  g.beginPath();
  switch (icon) {
    case 'document':
      rr(cx - 30, cy - 42, 60, 84, 8); g.stroke();
      g.moveTo(cx - 16, cy - 14); g.lineTo(cx + 16, cy - 14); g.moveTo(cx - 16, cy + 4); g.lineTo(cx + 16, cy + 4); g.moveTo(cx - 16, cy + 22); g.lineTo(cx + 6, cy + 22); g.stroke();
      break;
    case 'clap':
      rr(cx - 44, cy - 16, 88, 56, 8); g.stroke();
      g.moveTo(cx - 44, cy - 16); g.lineTo(cx - 36, cy - 44); g.lineTo(cx + 44, cy - 30); g.lineTo(cx + 44, cy - 16); g.stroke();
      g.beginPath(); g.moveTo(cx - 8, cy + 2); g.lineTo(cx + 16, cy + 14); g.lineTo(cx - 8, cy + 26); g.closePath(); g.stroke();
      break;
    case 'wave':
      for (let i = -4; i <= 4; i++) { const h = [10, 24, 40, 56, 66, 50, 34, 20, 8][i + 4]; g.moveTo(cx + i * 15, cy - h / 2); g.lineTo(cx + i * 15, cy + h / 2); }
      g.stroke();
      break;
    case 'bubble':
      rr(cx - 46, cy - 36, 92, 62, 18); g.stroke();
      g.beginPath(); g.moveTo(cx - 20, cy + 26); g.lineTo(cx - 28, cy + 46); g.lineTo(cx - 4, cy + 26); g.stroke();
      g.beginPath(); g.moveTo(cx, cy - 18); g.lineTo(cx, cy + 8); g.moveTo(cx - 13, cy - 5); g.lineTo(cx + 13, cy - 5); g.stroke();
      break;
    case 'wand':
      g.moveTo(cx - 40, cy + 40); g.lineTo(cx + 12, cy - 12); g.stroke();
      g.beginPath(); g.moveTo(cx + 30, cy - 44); g.lineTo(cx + 30, cy - 18); g.moveTo(cx + 17, cy - 31); g.lineTo(cx + 43, cy - 31); g.moveTo(cx + 36, cy + 4); g.lineTo(cx + 36, cy + 14); g.moveTo(cx + 31, cy + 9); g.lineTo(cx + 41, cy + 9); g.stroke();
      break;
    case 'image':
      rr(cx - 46, cy - 36, 92, 72, 10); g.stroke();
      g.beginPath(); g.moveTo(cx - 40, cy + 28); g.lineTo(cx - 14, cy - 4); g.lineTo(cx + 6, cy + 18); g.lineTo(cx + 20, cy + 2); g.lineTo(cx + 42, cy + 28); g.stroke();
      g.beginPath(); g.arc(cx + 22, cy - 16, 8, 0, Math.PI * 2); g.stroke();
      break;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const damp = (cur: number, target: number, rate: number, dt: number) => lerp(cur, target, 1 - Math.exp(-rate * dt));

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Repli sans WebGL : sphère CSS qui respire, lueur et anneaux selon l'état. */
export const CssPlasmaOrb: React.FC<{ mode: OrbUiMode; level: number; reducedMotion: boolean }> = ({ mode, level, reducedMotion }) => {
  const energy = mode === 'thinking' ? 1 : mode === 'stopped' ? 0.35 : 0.6 + level * 0.8;
  return (
    <div className="absolute inset-0 flex items-center justify-center" data-orb-fallback="css">
      <style>{`@keyframes plasmafb-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion: reduce){.plasmafb{animation:none!important}}`}</style>
      <div
        className="relative rounded-full"
        style={{
          width: '46%', height: '46%', opacity: 0.55 + energy * 0.4,
          background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.9) 0%, rgba(0,229,255,0.45) 22%, rgba(65,105,225,0.3) 55%, rgba(0,229,255,0.05) 75%, transparent 78%)',
          boxShadow: `0 0 ${24 + energy * 40}px rgba(0,229,255,0.45), inset 0 0 28px rgba(123,104,238,0.5)`,
          transform: reducedMotion ? undefined : `scale(${1 + level * 0.12})`,
          transition: 'transform 90ms linear',
        }}
      >
        <div className="plasmafb absolute inset-0 rounded-full" style={{ background: 'conic-gradient(from 0deg, rgba(0,255,255,0.0), rgba(0,255,255,0.55), rgba(123,104,238,0.0), rgba(123,104,238,0.5), rgba(0,255,255,0.0))', animation: `plasmafb-spin ${mode === 'thinking' ? 3 : 9}s linear infinite`, mixBlendMode: 'screen' }} />
      </div>
      {mode === 'thinking' && <div className="plasmafb absolute rounded-full border border-fuchsia-400/70" style={{ width: '78%', height: '78%', animation: 'plasmafb-spin 6s linear infinite', borderStyle: 'dashed' }} />}
    </div>
  );
};

export const NexusPlasmaOrb: React.FC<NexusPlasmaOrbProps> = ({ mode, level, reducedMotion, className = '' }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const flareRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<OrbUiMode>(mode);
  const levelRef = useRef<number>(level);
  const reducedRef = useRef<boolean>(reducedMotion);
  const [useFallback, setUseFallback] = useState<boolean>(() => typeof document !== 'undefined' && !webglAvailable());
  modeRef.current = mode;
  levelRef.current = level;
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || useFallback) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
    } catch {
      setUseFallback(true);
      return;
    }
    const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    let dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    const el = renderer.domElement;
    el.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none;background:transparent';
    mount.appendChild(el);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 0, 7.4);
    const R = 1.12; // rayon de la sphère
    const root = new THREE.Group();
    scene.add(root);
    const disposables: Array<{ dispose: () => void }> = [];
    const keep = <T extends { dispose: () => void }>(o: T): T => { disposables.push(o); return o; };

    // ---- Sphère de rubans (dos puis face : on voit l'arrière à travers l'avant)
    const shellGeo = keep(new THREE.SphereGeometry(R, coarse ? 48 : 64, coarse ? 36 : 48));
    const mkShell = (side: THREE.Side, back: number) => keep(new THREE.ShaderMaterial({
      vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, side,
      uniforms: { uTime: { value: 0 }, uEnergy: { value: 0.4 }, uGlow: { value: 0.6 }, uBack: { value: back }, uHue: { value: 0.5 }, uErr: { value: 0 } },
    }));
    const backMat = mkShell(THREE.BackSide, 0.55);
    const frontMat = mkShell(THREE.FrontSide, 1.0);
    const backShell = new THREE.Mesh(shellGeo, backMat); backShell.renderOrder = 1;
    const frontShell = new THREE.Mesh(shellGeo, frontMat); frontShell.renderOrder = 4;
    root.add(backShell, frontShell);

    // ---- Lueurs (halo large + cœur)
    const haloTex = keep(softTexture(128, [[0, 'rgba(120,230,255,0.55)'], [0.35, 'rgba(70,120,255,0.18)'], [1, 'rgba(0,0,0,0)']]));
    const coreTex = keep(softTexture(128, [[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(190,250,255,0.85)'], [0.5, 'rgba(0,229,255,0.22)'], [1, 'rgba(0,0,0,0)']]));
    const mkSprite = (tex: THREE.Texture, order: number) => {
      const m = keep(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      const s = new THREE.Sprite(m); s.renderOrder = order; return { s, m };
    };
    const halo = mkSprite(haloTex, 0); root.add(halo.s);
    const core = mkSprite(coreTex, 3); root.add(core.s);
    const flash = mkSprite(coreTex, 6); root.add(flash.s);

    // ---- Anneaux magenta fins + panneaux de verre sur axe incliné
    const tilt = new THREE.Group(); tilt.rotation.set(0.42, 0, -0.36); root.add(tilt);
    const spinGroup = new THREE.Group(); tilt.add(spinGroup);
    const RING_R = 1.72;
    const ringMats: THREE.MeshBasicMaterial[] = [];
    const ringMeshes: THREE.Mesh[] = [];
    [[RING_R, 0.007, 0], [RING_R * 1.06, 0.005, 0.18], [RING_R * 0.94, 0.005, -0.22]].forEach(([r, tube, tiltX], i) => {
      const geo = keep(new THREE.TorusGeometry(r, tube, 6, 160));
      const mat = keep(new THREE.MeshBasicMaterial({ color: 0xff00ff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
      const m = new THREE.Mesh(geo, mat); m.rotation.x = Math.PI / 2 + tiltX; m.rotation.y = i * 0.5; m.renderOrder = 5;
      ringMats.push(mat); spinGroup.add(m);
      (m.userData as { spin: number }).spin = [1, -0.7, 1.4][i];
      ringMeshes.push(m);
    });
    const arc = 0.82;
    const panelGeo = keep(new THREE.CylinderGeometry(RING_R, RING_R, 0.9, 18, 1, true, -arc / 2, arc));
    const panelMats: THREE.MeshBasicMaterial[] = [];
    PANEL_ICONS.forEach((icon, i) => {
      const tex = keep(panelTexture(icon));
      const mat = keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      const mesh = new THREE.Mesh(panelGeo, mat);
      mesh.rotation.y = (i / PANEL_ICONS.length) * Math.PI * 2; mesh.renderOrder = 5;
      panelMats.push(mat); spinGroup.add(mesh);
    });

    // ---- Particules (gerbes qui ralentissent, montent et s'estompent)
    const N = coarse ? 170 : 280;
    const pPos = new Float32Array(N * 3), pCol = new Float32Array(N * 3), pVel = new Float32Array(N * 3), pAge = new Float32Array(N).fill(99), pLife = new Float32Array(N).fill(1);
    const pGeo = keep(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const dotTex = keep(softTexture(32, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(160,250,255,0.8)'], [1, 'rgba(0,0,0,0)']]));
    const pMat = keep(new THREE.PointsMaterial({ size: 0.085, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; points.renderOrder = 7; root.add(points);
    let pNext = 0;
    const burst = (count: number, speed: number) => {
      for (let k = 0; k < count; k++) {
        const i = pNext; pNext = (pNext + 1) % N;
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
        const sp = speed * (0.35 + Math.random() * 0.9);
        pPos[i * 3] = u * 0.1; pPos[i * 3 + 1] = s * Math.cos(th) * 0.1; pPos[i * 3 + 2] = s * Math.sin(th) * 0.1;
        pVel[i * 3] = s * Math.cos(th) * sp; pVel[i * 3 + 1] = u * sp; pVel[i * 3 + 2] = s * Math.sin(th) * sp;
        pAge[i] = 0; pLife[i] = 1.6 + Math.random() * 1.8;
      }
    };

    // ---- Boucle d'animation
    const clock = new THREE.Clock();
    let raf: number | null = null;
    let tAnim = 0, spin = 0, floatT = 0;
    let energy = 0.35, glow = 0.55, lvl = 0, hue = 0.5, err = 0;
    let panelsAmt = 0, radius = 1, converge = -1, flashAmt = 0, prevMode: OrbUiMode = modeRef.current;
    let slowFrames = 0, frames = 0, acc = 0;

    const render = () => {
      raf = requestAnimationFrame(render);
      const dt = Math.min(0.05, clock.getDelta());
      const m = modeRef.current;
      const reduced = reducedRef.current;
      const rawLevel = clamp01(levelRef.current);
      lvl = damp(lvl, rawLevel, rawLevel > lvl ? 22 : 9, dt);

      // changements d'état
      if (m !== prevMode) {
        if (!reduced) {
          if (m === 'thinking') burst(90, 1.5);
          if (m === 'speaking' && prevMode === 'thinking' && panelsAmt > 0.3) converge = 0;
          else if (m === 'speaking') { flashAmt = 0.6; burst(60, 1.6); }
          if (m === 'listening') burst(18, 0.7);
        }
        prevMode = m;
      }

      const eTarget = m === 'thinking' ? 1.35 : m === 'speaking' ? 0.9 + lvl * 0.9 : m === 'listening' ? 0.55 + lvl * 1.5 : m === 'error' ? 0.8 : 0.3;
      const gTarget = m === 'thinking' ? 1.0 : m === 'speaking' ? 0.85 + lvl * 0.6 : m === 'listening' ? 0.75 + lvl * 0.7 : m === 'error' ? 0.8 : 0.5;
      const hTarget = m === 'thinking' ? 0.68 : m === 'listening' ? 0.38 : m === 'speaking' ? 0.45 : 0.5;
      energy = damp(energy, eTarget, 4, dt); glow = damp(glow, gTarget, 5, dt); hue = damp(hue, hTarget, 2.5, dt);
      err = damp(err, m === 'error' ? 0.85 : 0, 6, dt);
      const speedK = reduced ? 0.08 : 0.28 + energy * 0.62;
      tAnim += dt * speedK; floatT += dt * (reduced ? 0.1 : 1);

      // panneaux
      if (converge >= 0) {
        converge += dt;
        const k = Math.min(1, converge / 0.75);
        radius = 1 - k * k * 0.98;
        spin += dt * (1.2 + k * k * 11);
        if (k >= 1) { converge = -1; panelsAmt = 0; radius = 1; flashAmt = 1; burst(150, 2.6); }
      } else {
        panelsAmt = damp(panelsAmt, m === 'thinking' ? 1 : 0, m === 'thinking' ? 4 : 7, dt);
        if (panelsAmt < 0.003) panelsAmt = 0;
        radius = damp(radius, 1, 6, dt);
        spin += dt * (reduced ? 0 : 1.15) * (0.4 + panelsAmt);
      }
      const showPanels = reduced ? (m === 'thinking' ? 1 : 0) : panelsAmt;
      spinGroup.rotation.y = spin;
      tilt.scale.setScalar(Math.max(0.001, radius));
      tilt.visible = showPanels > 0.004 || ringMats[0].opacity > 0.01;
      panelMats.forEach((pm) => { pm.opacity = 0.9 * showPanels; });
      ringMats.forEach((rm, i) => { rm.opacity = (0.16 + 0.8 * showPanels) * (i === 0 ? 1 : 0.7) * (m === 'stopped' ? 0.5 : 1); });
      ringMeshes.forEach((rm) => { rm.rotation.z += dt * (rm.userData as { spin: number }).spin * 0.6 * (reduced ? 0 : 1); });

      // éclair
      flashAmt = Math.max(0, flashAmt - dt * (flashAmt > 0.5 ? 1.6 : 2.2));
      const speakPulse = m === 'speaking' ? lvl : 0;

      // sphère
      const hover = reduced ? 0 : Math.sin(floatT * 0.9) * 0.05;
      root.position.y = hover;
      root.rotation.y = reduced ? 0 : floatT * 0.06;
      root.rotation.x = reduced ? 0 : Math.sin(floatT * 0.4) * 0.08;
      for (const mat of [backMat, frontMat]) {
        mat.uniforms.uTime.value = tAnim; mat.uniforms.uEnergy.value = energy; mat.uniforms.uGlow.value = glow * (1 + flashAmt * 0.8);
        mat.uniforms.uHue.value = hue; mat.uniforms.uErr.value = err;
      }
      const pulse = reduced ? 1 : 1 + speakPulse * 0.1 + (m === 'listening' ? lvl * 0.06 : 0);
      backShell.scale.setScalar(pulse); frontShell.scale.setScalar(pulse);
      core.s.scale.setScalar(R * (1.1 + glow * 0.5 + speakPulse * 1.25 + flashAmt * 1.5));
      core.m.opacity = clamp01(0.35 + glow * 0.45 + speakPulse * 0.45);
      halo.s.scale.setScalar(R * (3.0 + glow * 0.9 + lvl * (m === 'listening' ? 1.1 : 0.5)));
      halo.m.opacity = clamp01(0.35 + glow * 0.45);
      flash.s.scale.setScalar(R * (2.2 + flashAmt * 3.8)); flash.m.opacity = clamp01(flashAmt);
      if (flareRef.current) flareRef.current.style.opacity = reduced ? '0' : String(clamp01(flashAmt * 1.05));

      // particules
      if (!reduced && m === 'thinking' && Math.random() < dt * 14) burst(1, 0.5);
      for (let i = 0; i < N; i++) {
        const age = pAge[i] += dt;
        const life = pLife[i];
        if (age >= life) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
        const drag = Math.exp(-1.7 * dt);
        pVel[i * 3] *= drag; pVel[i * 3 + 1] = pVel[i * 3 + 1] * drag + dt * 0.12; pVel[i * 3 + 2] *= drag;
        pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
        const f = Math.pow(1 - age / life, 1.4);
        pCol[i * 3] = 0.25 * f; pCol[i * 3 + 1] = 0.95 * f; pCol[i * 3 + 2] = 1.0 * f;
      }
      pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;

      renderer.render(scene, camera);

      // résolution adaptative : si l'appareil rame, on baisse la netteté plutôt que la fluidité
      acc += dt; frames++;
      if (acc >= 1) {
        const fps = frames / acc; acc = 0; frames = 0;
        slowFrames = fps < 40 ? slowFrames + 1 : 0;
        if (slowFrames >= 2 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); resize(); slowFrames = 0; }
      }
    };

    const resize = () => {
      const w = mount.clientWidth || 300, h = mount.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(mount);

    const start = () => { if (raf === null && !document.hidden) { clock.getDelta(); raf = requestAnimationFrame(render); } };
    const stop = () => { if (raf !== null) { cancelAnimationFrame(raf); raf = null; } };
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);
    const onLost = (e: Event) => { e.preventDefault(); stop(); setUseFallback(true); };
    el.addEventListener('webglcontextlost', onLost);
    start();

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
      el.removeEventListener('webglcontextlost', onLost);
      ro?.disconnect();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      if (mount.contains(el)) mount.removeChild(el);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useFallback]);

  return (
    <div className={`pointer-events-none absolute inset-0 ${className}`} data-plasma-orb={useFallback ? 'css' : 'webgl'} data-plasma-mode={mode} aria-hidden="true">
      {/* flare horizontal bleu au moment de l'éclair (hors WebGL : léger et toujours disponible) */}
      <div
        ref={flareRef}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: '260%', height: '5%', opacity: 0, background: 'radial-gradient(ellipse at center, rgba(190,235,255,0.95) 0%, rgba(0,160,255,0.55) 18%, rgba(30,90,255,0.18) 46%, transparent 72%)', filter: 'blur(2px)', mixBlendMode: 'screen' }}
      />
      {useFallback ? <CssPlasmaOrb mode={mode} level={level} reducedMotion={reducedMotion} /> : <div ref={mountRef} className="absolute inset-0" />}
    </div>
  );
};

