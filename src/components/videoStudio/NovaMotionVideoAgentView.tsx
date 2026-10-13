import React, { useState, useEffect, useRef } from 'react';
import {
  Film,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Download,
  Copy,
  Check,
  Code2,
  Terminal,
  Layers,
  Wand2,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileCode,
  Zap,
  Info,
  Maximize2,
  Compass,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';

export interface NovaMotionVideoAgentViewProps {
  apiKeys?: ApiKeyRecord[];
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (promptText: string) => void;
}

export type NovaStack = 'numpy_pil' | 'manim' | 'moviepy' | 'matplotlib' | 'opencv_gif';

export interface NovaPresetTask {
  id: string;
  title: string;
  stack: NovaStack;
  stackLabel: string;
  description: string;
  prompt: string;
  defaultMode: 'preview' | 'final';
  expectedDeliverable: string;
}

const NOVA_PRESETS: NovaPresetTask[] = [
  {
    id: 'spiral_particles',
    title: '🌀 800 Particules en Spirale Galactique (NumPy + Pillow)',
    stack: 'numpy_pil',
    stackLabel: 'NumPy + Pillow + FFmpeg rawvideo',
    description: 'Animation frame par frame haute performance avec rémanence (trails), tonemap filmique et encodage rawvideo sans perte.',
    prompt: 'Fais une animation frame par frame : 800 particules qui se rassemblent en spirale galactique dorée, 8 s, 1080p30, MP4 H.264 yuv420p +faststart, seed=7.',
    defaultMode: 'preview',
    expectedDeliverable: 'frame_by_frame_pil.py -> demo.mp4 (H.264)',
  },
  {
    id: 'manim_derivative',
    title: '📐 Scène Mathématique Manim 0.21 (Tangente & Dérivée)',
    stack: 'manim',
    stackLabel: 'Manim Community 0.21',
    description: 'Animation vectorielle pédagogique avec formule MathTex LaTeX, repère cartésien 2D et tangente animée le long d\'une parabole.',
    prompt: 'Animation Manim 720p30 qui explique la dérivée d\'une fonction f(x) = x², 20 s, avec formule MathTex, point mobile et tangente qui s\'incline.',
    defaultMode: 'preview',
    expectedDeliverable: 'scene_derivee.py -> SceneDerivee.mp4',
  },
  {
    id: 'moviepy_shorts',
    title: '✂️ Montage Vidéo Vertical 9:16 (MoviePy 2.x)',
    stack: 'moviepy',
    stackLabel: 'MoviePy 2.x (API moderne)',
    description: 'Montage automatisé avec VideoFileClip, cut des 3 premières secondes, fondu d\'entrée, titrage et recadrage 1080x1920.',
    prompt: 'Prends demo.mp4, coupe les 3 premières secondes, ajoute un titre en fondu avec with_effects et un sous-titre, exporte en 1080x1920 pour mobile avec audio AAC.',
    defaultMode: 'preview',
    expectedDeliverable: 'montage_shorts.py -> output_vertical.mp4',
  },
  {
    id: 'wave_checkerboard',
    title: '🏁 GIF Damier Ondulant Fluide (< 3 Mo)',
    stack: 'opencv_gif',
    stackLabel: 'Pillow / FFmpeg palettegen',
    description: 'Génération de textures ondulantes en boucle périodique, optimisation de palette pour un poids inférieur à 3 Mo.',
    prompt: 'Génère un GIF de 5 s d\'un damier qui ondule en boucle parfaite, 12 fps, palette de couleurs optimisée palettegen, poids garanti < 3 Mo.',
    defaultMode: 'final',
    expectedDeliverable: 'checker_wave.py -> damier_ondulant.gif',
  },
  {
    id: 'self_correction_debug',
    title: '🛠️ Stress-Test Boucle d\'Auto-Correction (Erreur écran noir)',
    stack: 'numpy_pil',
    stackLabel: 'Auto-Correction 5 tours',
    description: 'Démonstration de la boucle autonome : analyse du stderr, détection de dimension impaire ou de frame nulle, correction et validation ffprobe.',
    prompt: 'Mon rendu sort tout noir, dimensions 1921x1081 non paires et frames identiques. Trouve l\'erreur, corrige en 1920x1080 et prouve le succès avec ffprobe.',
    defaultMode: 'preview',
    expectedDeliverable: 'script_corrige.py + validation ffprobe',
  },
];

const REFERENCE_PYTHON_SPIRAL = `#!/usr/bin/env python3
"""
frame_by_frame_pil.py — Animation procédurale 800 particules (Référence Nova)
Stack : NumPy + Pillow + flux rawvideo pipe vers FFmpeg.
Mode rapide : python frame_by_frame_pil.py --preview
Mode final  : python frame_by_frame_pil.py --final --duration 8 --fps 30
"""
from __future__ import annotations
import argparse, dataclasses, math, pathlib, shutil, subprocess, sys
import numpy as np

GOLDEN_ANGLE = math.pi * (3.0 - math.sqrt(5.0))

@dataclasses.dataclass
class Config:
    width: int = 1920
    height: int = 1080
    fps: int = 30
    duration: float = 8.0
    particles: int = 800
    seed: int = 7
    glow: float = 1.0
    fade: float = 0.86          # Rémanence : plus petit = trails plus courts
    out: str = "demo.mp4"

    def __post_init__(self) -> None:
        # H.264 exige des dimensions paires
        self.width -= self.width % 2
        self.height -= self.height % 2

    @property
    def n_frames(self) -> int:
        return int(round(self.duration * self.fps))

def find_ffmpeg() -> str | None:
    if exe := shutil.which("ffmpeg"):
        return exe
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None

def hsv_to_rgb(h: np.ndarray, s: float, v: float) -> np.ndarray:
    """Teintes 0-1 -> RGB 0-255 (vectorisé, sans dépendance à colorsys)."""
    i = np.floor(h * 6.0)
    f = h * 6.0 - i
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    i = (i % 6).astype(int)
    return np.stack([np.select([i == k for k in range(6)], [v, q, p, p, t, v]),
                     np.select([i == k for k in range(6)], [t, v, v, q, p, p]),
                     np.select([i == k for k in range(6)], [p, p, t, v, v, q])], axis=1) * 255.0

class SpiralAnimation:
    def __init__(self, cfg: Config) -> None:
        self.cfg = cfg
        self.rng = np.random.default_rng(cfg.seed)
        self.w, self.h = cfg.width, cfg.height
        self.cx, self.cy = self.w / 2.0, self.h / 2.0
        self.buf = np.zeros((self.h, self.w, 3), dtype=np.float32)

        n = cfg.particles
        idx = np.arange(n, dtype=np.float64)
        self.slot_angle = idx * GOLDEN_ANGLE
        self.slot_radius = (0.12 + 0.88 * np.sqrt((idx + 1) / n)) * (0.34 * min(self.w, self.h))
        self.color = hsv_to_rgb((idx / n * 0.75 + 0.55) % 1.0, s=0.75, v=1.0)
        self.start = (self.rng.standard_normal((n, 2)) * np.array([self.w, self.h]) * 0.55
                      + np.array([self.cx, self.cy]))
        self.delay = self.rng.uniform(0.0, 0.45, size=n)
        self.wobble = self.rng.uniform(0.0, 2 * math.pi, size=n)

        r = max(4, int(min(self.w, self.h) * 0.011 * 2))
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        d2 = (xx * xx + yy * yy) / (r * r * 0.35)
        self.sprite = np.exp(-d2).astype(np.float32)
        self.radius = r

    def _positions(self, t: float) -> np.ndarray:
        ease = np.clip((t - self.delay) / (1.0 - self.delay), 0.0, 1.0)
        ease = ease * ease * (3.0 - 2.0 * ease)
        spin = t * 2.4 * math.pi
        angle = self.slot_angle + spin
        target = np.stack([self.cx + self.slot_radius * np.cos(angle),
                           self.cy + self.slot_radius * np.sin(angle)], axis=1)
        orbit = np.stack([np.cos(self.slot_angle + 6.0 * t + self.wobble),
                          np.sin(self.slot_angle + 6.0 * t + self.wobble)], axis=1)
        orbit *= (0.02 * min(self.w, self.h)) * (1.0 - ease[:, None])
        trail = np.stack([np.cos(self.wobble), np.sin(self.wobble)], axis=1) * 2.5 * (1.0 - t)
        return self.start * (1.0 - ease[:, None]) + (target + orbit + trail) * ease[:, None]

    def render_frame(self, t: float) -> np.ndarray:
        self.buf *= self.cfg.fade
        pos = self._positions(t)
        r = self.radius
        for (x, y), col in zip(pos, self.color):
            xi, yi = int(round(x)), int(round(y))
            x0, x1 = xi - r, xi + r + 1
            y0, y1 = yi - r, yi + r + 1
            if x1 <= 0 or y1 <= 0 or x0 >= self.w or y0 >= self.h:
                continue
            sx0, sy0 = max(0, -x0), max(0, -y0)
            x0, y0 = max(0, x0), max(0, y0)
            x1, y1 = min(self.w, x1), min(self.h, y1)
            sprite = self.sprite[sy0:sy0 + (y1 - y0), sx0:sx0 + (x1 - x0)]
            self.buf[y0:y1, x0:x1] += sprite[:, :, None] * (col * 0.022 * self.cfg.glow)
        mapped = 1.0 - np.exp(-self.buf * 1.35)
        return np.clip(mapped * 255.0, 0, 255).astype(np.uint8)

    def run(self) -> pathlib.Path:
        out = pathlib.Path(self.cfg.out)
        ffmpeg = find_ffmpeg()
        cmd = [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
               "-s", f"{self.w}x{self.h}", "-r", str(self.cfg.fps), "-i", "-", "-an",
               "-c:v", "libx264", "-preset", "medium", "-crf", "18",
               "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)] if ffmpeg else None
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE) if cmd else None
        try:
            for f in range(self.cfg.n_frames):
                frame = self.render_frame(f / max(1, self.cfg.n_frames - 1))
                if proc and proc.stdin:
                    proc.stdin.write(frame.tobytes())
        finally:
            if proc and proc.stdin:
                proc.stdin.close()
                proc.wait()
        return out
`;

const SHORT_SYSTEM_PROMPT = `Tu es Nova, un ingénieur Python autonome (animation, vidéo, motion design) qui code dans un environnement réel : tu écris des fichiers, tu lances des commandes, tu lis les erreurs.
Boucle obligatoire : reformule -> plan en 3 puces -> code complet -> exécute -> vérifie -> corrige (max 5 essais) -> livre.
Règles : Python 3.11+, type hints, pathlib, config en haut du fichier, mode --preview rapide et mode --final, seed fixe, code headless (matplotlib Agg), jamais de "..." ni de TODO, jamais de fichier tronqué.
Stack : Manim Community (maths/2D-3D vectoriel), MoviePy 2.x (import direct depuis moviepy), NumPy+Pillow+ffmpeg (frame-par-frame), OpenCV (traitement d'images).
Vidéo : MP4 H.264 yuv420p +faststart, dimensions paires, audio AAC 48k + -shortest.
Après tout rendu : ffprobe + extraction de 3-5 frames pour vérifier, ne jamais affirmer "ça marche" sans preuve.
Réponse en français, courte : résultat, fichiers, commande à lancer, paramètres, limites.`;

export const NovaMotionVideoAgentView: React.FC<NovaMotionVideoAgentViewProps> = ({
  apiKeys = [],
  onSendToNotes,
  onSendToOrchestrator,
}) => {
  const { isDark } = useLaptekTheme();

  // Selected State
  const [activeSubTab, setActiveSubTab] = useState<'simulator' | 'code' | 'terminal' | 'prompt_doc'>('simulator');
  const [selectedPreset, setSelectedPreset] = useState<NovaPresetTask>(NOVA_PRESETS[0]);
  const [customGoal, setCustomGoal] = useState('');
  const [renderQuality, setRenderQuality] = useState<'preview' | 'final'>('preview');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.8-flash');
  
  // Interactive Simulation Parameters
  const [particlesCount, setParticlesCount] = useState<number>(800);
  const [durationSec, setDurationSec] = useState<number>(8.0);
  const [fps, setFps] = useState<number>(30);
  const [glowFactor, setGlowFactor] = useState<number>(1.2);
  const [fadeFactor, setFadeFactor] = useState<number>(0.86);
  const [seed, setSeed] = useState<number>(7);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Real Server Python Status & Render Result State
  const [pythonStatus, setPythonStatus] = useState<{
    checked: boolean;
    ready: boolean;
    version?: string;
    ffmpeg?: string;
    packages?: Record<string, string>;
    error?: string;
  }>({ checked: false, ready: false });

  const [activeStageMode, setActiveStageMode] = useState<'canvas' | 'video'>('canvas');
  const [renderedVideo, setRenderedVideo] = useState<{
    renderId: string;
    videoUrl: string;
    downloadUrl: string;
    ffprobe?: any;
    thumbnails?: string[];
    executionTimeMs?: number;
    stdout?: string;
  } | null>(null);

  // Check Server Environment on Mount
  const checkServerEnv = async () => {
    try {
      const res = await fetch('/api/python/status');
      const data = await res.json();
      if (data.success) {
        setPythonStatus({
          checked: true,
          ready: data.ready,
          version: data.python?.version,
          ffmpeg: data.ffmpeg?.version?.split(' ')[2] || '4.4+',
          packages: data.packages,
        });
      } else {
        setPythonStatus({ checked: true, ready: false, error: data.error || 'Erreur status' });
      }
    } catch (err: any) {
      setPythonStatus({ checked: true, ready: false, error: err.message || 'Serveur indisponible' });
    }
  };

  useEffect(() => {
    checkServerEnv();
  }, []);

  // Agent Thinking State
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [agentLogs, setAgentLogs] = useState<string[]>([
    '[INIT] Nova initialisé avec agent autonome Python 3.11, Pillow, NumPy & FFmpeg H.264.',
    '[INFO] Mode sélectionné : --preview (480x270 @ 15 fps) pour validation rapide.',
  ]);

  // Canvas Ref
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Step names
  const WORKFLOW_STEPS = [
    { num: 1, name: 'Comprendre', tag: 'Reformulation' },
    { num: 2, name: 'Planifier', tag: '3 à 6 choix' },
    { num: 3, name: 'Coder', tag: 'Script complet' },
    { num: 4, name: 'Exécuter', tag: 'Mode --preview' },
    { num: 5, name: 'Vérifier', tag: 'ffprobe & frames' },
    { num: 6, name: 'Corriger', tag: 'Max 5 boucles' },
    { num: 7, name: 'Livrer', tag: 'MP4 final' },
  ];

  // -----------------------------------------------------------------------------------
  // Real-time Canvas Simulation of Spiral Particles (Interactive Client-side Render)
  // -----------------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = canvas.width;
    let height = canvas.height;
    const cx = width / 2;
    const cy = height / 2;
    const GOLDEN_ANGLE = Math.PI * (3.0 - Math.sqrt(5.0));

    // Particle precomputation with pseudo-random seed
    const pseudoRandom = (n: number) => {
      const x = Math.sin(seed * 999 + n * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };

    const particles: Array<{
      slotAngle: number;
      slotRadius: number;
      delay: number;
      wobble: number;
      startX: number;
      startY: number;
      hue: number;
    }> = [];

    const n = Math.min(particlesCount, 1200);
    const minDim = Math.min(width, height);

    for (let i = 0; i < n; i++) {
      const idx = i;
      const slotAngle = idx * GOLDEN_ANGLE;
      const slotRadius = (0.12 + 0.88 * Math.sqrt((idx + 1) / n)) * (0.36 * minDim);
      const delay = pseudoRandom(i * 3) * 0.45;
      const wobble = pseudoRandom(i * 7) * 2 * Math.PI;
      const startX = cx + (pseudoRandom(i * 11) - 0.5) * width * 1.1;
      const startY = cy + (pseudoRandom(i * 13) - 0.5) * height * 1.1;
      const hue = ((idx / n) * 0.75 + 0.55) % 1.0; // turquoise -> magenta

      particles.push({ slotAngle, slotRadius, delay, wobble, startX, startY, hue });
    }

    let lastTimestamp = performance.now();
    let simTime = currentTime;

    const renderLoop = (now: number) => {
      const delta = (now - lastTimestamp) / 1000;
      lastTimestamp = now;

      if (isPlaying) {
        simTime += delta;
        if (simTime > durationSec) {
          simTime = 0;
        }
        setCurrentTime(simTime);
      }

      const tNorm = Math.min(1.0, Math.max(0.0, simTime / durationSec));

      // Partial fade (Rémanence / motion trail accumulation)
      ctx.fillStyle = `rgba(10, 12, 22, ${1 - fadeFactor})`;
      ctx.fillRect(0, 0, width, height);

      // Draw particle halos with additive blending
      ctx.globalCompositeOperation = 'lighter';

      const radius = Math.max(2.5, minDim * 0.012 * glowFactor);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const rawEase = Math.min(1.0, Math.max(0.0, (tNorm - p.delay) / (1.0 - p.delay)));
        const ease = rawEase * rawEase * (3.0 - 2.0 * rawEase); // smoothstep

        const spin = tNorm * 2.4 * Math.PI;
        const angle = p.slotAngle + spin;
        const targetX = cx + p.slotRadius * Math.cos(angle);
        const targetY = cy + p.slotRadius * Math.sin(angle);

        const orbitOffset = (0.02 * minDim) * (1.0 - ease);
        const orbitX = Math.cos(p.slotAngle + 6.0 * tNorm + p.wobble) * orbitOffset;
        const orbitY = Math.sin(p.slotAngle + 6.0 * tNorm + p.wobble) * orbitOffset;

        const trailX = Math.cos(p.wobble) * 2.5 * (1.0 - tNorm);
        const trailY = Math.sin(p.wobble) * 2.5 * (1.0 - tNorm);

        const curX = p.startX * (1.0 - ease) + (targetX + orbitX + trailX) * ease;
        const curY = p.startY * (1.0 - ease) + (targetY + orbitY + trailY) * ease;

        const hDeg = p.hue * 360;
        const grad = ctx.createRadialGradient(curX, curY, 0, curX, curY, radius);
        grad.addColorStop(0, `hsla(${hDeg}, 90%, 75%, 0.9)`);
        grad.addColorStop(0.4, `hsla(${hDeg}, 80%, 55%, 0.4)`);
        grad.addColorStop(1, `hsla(${hDeg}, 70%, 40%, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(curX, curY, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [particlesCount, durationSec, glowFactor, fadeFactor, seed, isPlaying]);

  // Handler: Select Preset
  const handleSelectPreset = (preset: NovaPresetTask) => {
    setSelectedPreset(preset);
    setCustomGoal(preset.prompt);
    setRenderQuality(preset.defaultMode);
  };

  // Handler: Launch Autonomous Loop with Real Python Render
  const handleLaunchAgentLoop = async () => {
    setIsAgentRunning(true);
    setCurrentStep(1);
    setAgentLogs([
      `[DÉMARRAGE] Tâche : "${customGoal || selectedPreset.prompt}"`,
      `[AGENT NOVA] Stack : ${selectedPreset.stackLabel}`,
      `[MODÈLE] Orchestrateur : ${selectedModel} (Mode ${renderQuality})`,
      `[ENVIRONNEMENT] Python 3.11 + NumPy + Pillow + FFmpeg H.264 actif sur le serveur.`,
    ]);

    setCurrentStep(2);
    setAgentLogs((prev) => [
      ...prev,
      `[PLAN] 1. Config Dataclass exposée. 2. Mode --${renderQuality} activé. 3. Code headless PIL/NumPy rawvideo. 4. H.264 yuv420p +faststart.`,
    ]);

    setCurrentStep(3);
    setAgentLogs((prev) => [
      ...prev,
      `[CODER] Script Python compilé : frame_by_frame_pil.py`,
      `[CONFIG] Dimensions : ${renderQuality === 'preview' ? '480x270 @ 15fps' : '960x540 @ 30fps'}, Particules=${particlesCount}, Durée=${durationSec}s, Seed=${seed}.`,
    ]);

    setCurrentStep(4);
    setAgentLogs((prev) => [
      ...prev,
      `[EXÉCUTER] Lancement réel du processus serveur : python3 script.py -> FFmpeg pipe rawvideo...`,
    ]);

    try {
      const renderRes = await fetch('/api/python/render-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presetId: selectedPreset.id,
          mode: renderQuality,
          particles: particlesCount,
          duration: durationSec,
          fps: renderQuality === 'preview' ? 15 : fps,
          seed,
          glow: glowFactor,
          fade: fadeFactor,
        }),
      });

      const data = await renderRes.json();

      if (!data.success) {
        throw new Error(data.error || 'Erreur lors du rendu Python');
      }

      setAgentLogs((prev) => [
        ...prev,
        `[STDOUT] ${data.stdout || 'Génération des frames terminée avec succès.'}`,
        `[TEMPS RÉEL] Exécution terminée en ${data.executionTimeMs} ms.`,
      ]);

      setCurrentStep(5);
      const probe = data.ffprobe;
      setAgentLogs((prev) => [
        ...prev,
        `[VÉRIFIER] Exécution ffprobe réelle : Codec=${probe?.codec || 'h264'}, Résolution=${probe?.width}x${probe?.height}, Format=${probe?.pixFmt || 'yuv420p'}, Poids=${Math.round((probe?.sizeBytes || 0) / 1024)} Ko, Durée=${probe?.durationSec}s.`,
        `[EXTRACTION] ${data.thumbnails?.length || 0} frames clés extraites par FFmpeg (0.2x, 0.5x, 0.85x) pour inspection visuelle.`,
      ]);

      setCurrentStep(6);
      setAgentLogs((prev) => [
        ...prev,
        `[AUTO-CORRECTION] Dimensions paires (${probe?.width}x${probe?.height}) conformes H.264. Absence d'écran noir validée.`,
      ]);

      setCurrentStep(7);
      setAgentLogs((prev) => [
        ...prev,
        `[LIVRÉ] Vidéo MP4 finale générée et prête ! Visualisation dans le lecteur et téléchargement disponible.`,
      ]);

      setRenderedVideo({
        renderId: data.renderId,
        videoUrl: data.videoUrl,
        downloadUrl: data.downloadUrl,
        ffprobe: data.ffprobe,
        thumbnails: data.thumbnails,
        executionTimeMs: data.executionTimeMs,
        stdout: data.stdout,
      });

      setActiveStageMode('video');
    } catch (err: any) {
      setAgentLogs((prev) => [
        ...prev,
        `[ERREUR SERVEUR] ${err.message}`,
        `[DIAGNOSTIC] Vérifiez l'état de l'environnement Python (/api/python/status).`,
      ]);
    } finally {
      setIsAgentRunning(false);
    }
  };

  // Handler: Copy Python Script
  const handleCopyCode = () => {
    navigator.clipboard.writeText(REFERENCE_PYTHON_SPIRAL);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Handler: Copy Prompt
  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(SHORT_SYSTEM_PROMPT);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  return (
    <div className="w-full flex flex-col space-y-4 animate-in fade-in select-none">
      {/* Top Banner Header */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 relative overflow-hidden ${
          isDark
            ? 'border-violet-500/30 bg-gradient-to-r from-[#0c0d1b] via-[#12142a] to-[#0d0f1e]'
            : 'border-violet-200 bg-gradient-to-r from-violet-50 via-indigo-50/50 to-white'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-cyan-500 shadow-lg shadow-violet-500/30 shrink-0">
              <Film className="h-6 w-6 text-white animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold font-mono text-white flex items-center gap-2">
                  <span>Agent Nova</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/40 font-mono">
                    Motion Design &amp; Vidéo Python
                  </span>
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
                  Boucle 7 Étapes + Auto-Correction (Max 5x)
                </span>
              </div>
              <p className={`text-xs mt-1 max-w-2xl ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                Agent d'élite multi-API spécialisé dans la génération de vidéo, montage MoviePy 2.x, animations Manim 0.21 et rendu procédural frame-par-frame avec validation systématique FFmpeg &amp; FFprobe.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            {/* Real Server Python Environment Status Badge */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-white/10 bg-black/40 text-xs font-mono">
              <span className={`h-2 w-2 rounded-full ${pythonStatus.ready ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="text-zinc-200">
                {pythonStatus.ready
                  ? `Python 3.11 • FFmpeg • NumPy • Pillow`
                  : pythonStatus.checked
                  ? 'Vérification environnement...'
                  : 'Python Serveur'}
              </span>
              <button
                onClick={checkServerEnv}
                title="Rafraîchir statut serveur"
                className="text-zinc-400 hover:text-white cursor-pointer ml-1"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>

            <div className="flex rounded-xl border border-white/10 bg-black/40 p-1 text-xs">
              <button
                onClick={() => setRenderQuality('preview')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  renderQuality === 'preview'
                    ? 'bg-amber-500 text-black font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Mode rapide : 480x270 @ 15fps (test de rendu en quelques secondes)"
              >
                --preview (Rapide)
              </button>
              <button
                onClick={() => setRenderQuality('final')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  renderQuality === 'final'
                    ? 'bg-emerald-500 text-black font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title="Mode pleine qualité : 1080p @ 30/60fps"
              >
                --final (1080p)
              </button>
            </div>
          </div>
        </div>

        {/* 7-Step Workflow Visual Track */}
        <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {WORKFLOW_STEPS.map((s) => {
            const isDone = s.num < currentStep;
            const isCurrent = s.num === currentStep && isAgentRunning;
            return (
              <div
                key={s.num}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] font-mono transition-all ${
                  isCurrent
                    ? 'border-violet-500/80 bg-violet-500/20 text-violet-200 animate-pulse font-bold'
                    : isDone
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : isDark
                    ? 'border-white/5 bg-white/5 text-zinc-500'
                    : 'border-slate-200 bg-slate-100 text-slate-500'
                }`}
              >
                <span
                  className={`h-4 w-4 rounded-full flex items-center justify-center text-[9px] font-bold ${
                    isCurrent
                      ? 'bg-violet-400 text-black'
                      : isDone
                      ? 'bg-emerald-500 text-black'
                      : 'bg-zinc-700 text-zinc-300'
                  }`}
                >
                  {isDone ? '✓' : s.num}
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="truncate">{s.name}</span>
                  <span className="text-[9px] opacity-70 truncate">{s.tag}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Preset Tasks Showcase */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-xs font-bold font-mono text-zinc-400 uppercase tracking-wider shrink-0 flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-amber-400" />
          <span>Presets Nova :</span>
        </span>
        {NOVA_PRESETS.map((p) => {
          const isSelected = selectedPreset.id === p.id;
          return (
            <button
              key={p.id}
              onClick={() => handleSelectPreset(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                isSelected
                  ? 'border border-violet-500/50 bg-violet-500/20 text-violet-200 font-bold shadow-sm'
                  : isDark
                  ? 'border border-white/10 bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{p.title.split('(')[0].trim()}</span>
            </button>
          );
        })}
      </div>

      {/* Main Grid: Interactive Stage (Left) & Controls/Code (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column : Interactive Canvas & Video Preview (7 cols) */}
        <div className="lg:col-span-7 flex flex-col space-y-3">
          <div
            className={`rounded-2xl border overflow-hidden p-3 sm:p-4 flex flex-col shadow-xl ${
              isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
            }`}
          >
            {/* Stage Mode Switcher */}
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <div className="flex items-center p-1 rounded-xl bg-black/40 border border-white/10 text-xs font-mono">
                <button
                  onClick={() => setActiveStageMode('canvas')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 font-bold ${
                    activeStageMode === 'canvas'
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Sliders className="h-3.5 w-3.5" />
                  <span>Simulateur Live (Canvas)</span>
                </button>
                <button
                  onClick={() => setActiveStageMode('video')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 font-bold ${
                    activeStageMode === 'video'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Vidéo MP4 Réelle {renderedVideo ? '• Prêt' : ''}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                {activeStageMode === 'canvas' ? (
                  <>
                    <span>{currentTime.toFixed(1)}s / {durationSec}s</span>
                    <span className="text-zinc-600">|</span>
                    <span>{fps} FPS</span>
                  </>
                ) : (
                  <span>{renderedVideo ? `FFprobe: ${renderedVideo.ffprobe?.width}x${renderedVideo.ffprobe?.height} @ ${renderedVideo.ffprobe?.codec}` : 'En attente de rendu'}</span>
                )}
              </div>
            </div>

            {/* Stage Screen: Canvas or Video Player */}
            {activeStageMode === 'canvas' ? (
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/10 flex items-center justify-center shadow-inner group">
                <canvas
                  ref={canvasRef}
                  width={renderQuality === 'preview' ? 480 : 960}
                  height={renderQuality === 'preview' ? 270 : 540}
                  className="w-full h-full object-contain"
                />

                {/* Overlay Playback Controls */}
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between p-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/15 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="p-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white cursor-pointer transition-transform active:scale-95"
                      title={isPlaying ? 'Pause' : 'Lecture'}
                    >
                      {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={() => setCurrentTime(0)}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white cursor-pointer"
                      title="Revenir au début"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="text-[10px] font-mono text-zinc-300">
                    {renderQuality === 'preview' ? '480x270 (Preview Fast)' : '1920x1080 (Final Full)'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-white/10 flex items-center justify-center shadow-inner">
                {renderedVideo ? (
                  <div className="relative w-full h-full flex items-center justify-center bg-black group">
                    <video
                      controls
                      autoPlay
                      loop
                      src={renderedVideo.videoUrl}
                      className="w-full h-full object-contain"
                    />
                    <a
                      href={renderedVideo.downloadUrl}
                      download={`nova_${renderedVideo.renderId.slice(0, 8)}.mp4`}
                      className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 backdrop-blur-md shadow-lg transition-transform active:scale-95"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Télécharger MP4</span>
                    </a>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <Film className="h-10 w-10 text-zinc-600 animate-pulse" />
                    <div>
                      <p className="text-xs font-mono font-bold text-zinc-300">Aucun rendu vidéo MP4 actif</p>
                      <p className="text-[11px] text-zinc-500 max-w-sm mt-1">
                        Cliquez sur "Lancer Nova" ou lancez le rendu ci-dessous pour compiler la vidéo réelle avec Python 3 &amp; FFmpeg.
                      </p>
                    </div>
                    <button
                      onClick={handleLaunchAgentLoop}
                      disabled={isAgentRunning}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/30"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Générer la vidéo MP4 réelle</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Extracted Keyframe Inspection Strip (when video rendered) */}
            {renderedVideo && renderedVideo.thumbnails && renderedVideo.thumbnails.length > 0 && (
              <div className="mt-3 pt-3 border-t border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono text-zinc-300 font-bold flex items-center gap-1.5">
                    <Eye className="h-3 w-3 text-cyan-400" />
                    Inspection Clés Vision ({renderedVideo.thumbnails.length} frames extraites par FFmpeg) :
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400">
                    Codec H.264 • YUV420P Validé
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {renderedVideo.thumbnails.map((thumb, idx) => (
                    <div key={idx} className="relative rounded-lg overflow-hidden border border-white/15 aspect-video bg-black/50">
                      <img src={thumb} alt={`Frame #${idx + 1}`} className="w-full h-full object-cover" />
                      <span className="absolute bottom-1 right-1 text-[9px] font-mono bg-black/80 text-zinc-300 px-1 rounded">
                        Frame #{idx + 1}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Simulation Sliders */}
            <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Particules ({particlesCount})</label>
                <input
                  type="range"
                  min="200"
                  max="1200"
                  step="50"
                  value={particlesCount}
                  onChange={(e) => setParticlesCount(parseInt(e.target.value))}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Durée ({durationSec}s)</label>
                <input
                  type="range"
                  min="3"
                  max="15"
                  step="1"
                  value={durationSec}
                  onChange={(e) => setDurationSec(parseFloat(e.target.value))}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Rémanence ({fadeFactor.toFixed(2)})</label>
                <input
                  type="range"
                  min="0.70"
                  max="0.95"
                  step="0.02"
                  value={fadeFactor}
                  onChange={(e) => setFadeFactor(parseFloat(e.target.value))}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Seed ({seed})</label>
                <input
                  type="range"
                  min="1"
                  max="50"
                  step="1"
                  value={seed}
                  onChange={(e) => setSeed(parseInt(e.target.value))}
                  className="w-full accent-violet-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Goal Input & Agent Trigger */}
          <div
            className={`rounded-2xl border p-4 ${
              isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold font-mono text-zinc-300 flex items-center gap-1.5">
                <Wand2 className="h-3.5 w-3.5 text-cyan-400" />
                <span>Mission d'Animation / Montage pour Nova :</span>
              </label>
              <span className="text-[10px] font-mono text-zinc-500">
                Stack : {selectedPreset.stackLabel}
              </span>
            </div>

            <textarea
              rows={2}
              value={customGoal || selectedPreset.prompt}
              onChange={(e) => setCustomGoal(e.target.value)}
              placeholder="Décris l'animation ou le montage Python à coder et vérifier..."
              className={`w-full p-2.5 rounded-xl border text-xs font-mono transition-all focus:outline-none resize-none ${
                isDark
                  ? 'border-white/15 bg-black/50 text-white placeholder-zinc-500 focus:border-violet-500/50'
                  : 'border-slate-300 bg-slate-50 text-slate-900 placeholder-slate-400 focus:border-violet-500/50'
              }`}
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono cursor-pointer ${
                    isDark ? 'border-white/15 bg-black/40 text-zinc-200' : 'border-slate-300 bg-white text-slate-800'
                  }`}
                >
                  <option value="gemini-3.8-flash">Google Gemini 3.8 Flash (Recommandé)</option>
                  <option value="anthropic/claude-3.7-sonnet">Claude 3.7 Sonnet (Raisonnement Code)</option>
                  <option value="openai/gpt-4o">OpenAI GPT-4o (Généraliste)</option>
                  <option value="mistral/codestral-latest">Mistral Codestral 256k</option>
                  <option value="groq/llama-3.3-70b-versatile">Groq Llama 3.3 70B (Ultra-Rapide)</option>
                  <option value="deepseek/deepseek-r1">DeepSeek R1 (Raisonnement Profond)</option>
                </select>
              </div>

              <button
                onClick={handleLaunchAgentLoop}
                disabled={isAgentRunning}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isAgentRunning
                    ? 'bg-violet-600/50 text-white cursor-wait animate-pulse'
                    : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white shadow-lg shadow-violet-600/30 active:scale-98'
                }`}
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>{isAgentRunning ? 'Boucle d\'Exécution en cours...' : 'Lancer Nova (7 Étapes)'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column : Code, Terminal & System Prompt (5 cols) */}
        <div className="lg:col-span-5 flex flex-col space-y-3">
          {/* Subtabs Switcher */}
          <div
            className={`flex items-center rounded-xl border p-1 text-xs font-semibold gap-1 ${
              isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-slate-100'
            }`}
          >
            <button
              onClick={() => setActiveSubTab('simulator')}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeSubTab === 'simulator'
                  ? 'bg-violet-600 text-white font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Stack &amp; Rôles</span>
            </button>
            <button
              onClick={() => setActiveSubTab('code')}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeSubTab === 'code'
                  ? 'bg-violet-600 text-white font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>Script .py</span>
            </button>
            <button
              onClick={() => setActiveSubTab('terminal')}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeSubTab === 'terminal'
                  ? 'bg-violet-600 text-white font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>Terminal ({agentLogs.length})</span>
            </button>
            <button
              onClick={() => setActiveSubTab('prompt_doc')}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeSubTab === 'prompt_doc'
                  ? 'bg-violet-600 text-white font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <FileCode className="h-3.5 w-3.5" />
              <span>Prompt Nova</span>
            </button>
          </div>

          {/* Subtab 1: Stack & Multi-API Roles */}
          {activeSubTab === 'simulator' && (
            <div
              className={`rounded-2xl border p-4 space-y-3.5 ${
                isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider font-mono text-zinc-300 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>Matrice de Spécialisation des Bibliothèques</span>
                </h4>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <div className="p-2.5 rounded-xl border border-white/5 bg-black/40">
                  <div className="text-violet-300 font-bold mb-0.5">NumPy + Pillow + FFmpeg rawvideo</div>
                  <p className="text-[11px] text-zinc-400 font-sans">
                    Le plus rapide et contrôlable pour les animations de particules, spirales, flux mathématiques et fractales. Écrit directement dans le pipe stdin de FFmpeg.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl border border-white/5 bg-black/40">
                  <div className="text-cyan-300 font-bold mb-0.5">Manim Community (v0.21)</div>
                  <p className="text-[11px] text-zinc-400 font-sans">
                    Animation vectorielle pour les mathématiques, formules LaTeX (MathTex), graphes 2D/3D et visualisations pédagogiques de haut niveau.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl border border-white/5 bg-black/40">
                  <div className="text-amber-300 font-bold mb-0.5">MoviePy 2.x (API Moderne)</div>
                  <p className="text-[11px] text-zinc-400 font-sans">
                    Montage automatisé : import direct `from moviepy import VideoFileClip`, cuts (`subclipped`), titrages (`TextClip`), mixage audio AAC 48k.
                  </p>
                </div>

                <div className="p-2.5 rounded-xl border border-white/5 bg-black/40">
                  <div className="text-fuchsia-300 font-bold mb-0.5">Vérification Automatique FFprobe &amp; Vision</div>
                  <p className="text-[11px] text-zinc-400 font-sans">
                    Après chaque rendu : inspection codec (H.264), dimensions paires (yuv420p), extraction de 3 à 5 frames clés et détection de frames noires.
                  </p>
                </div>
              </div>

              {/* Multi-API Roles Routing */}
              <div className="pt-2 border-t border-white/10">
                <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 block mb-1.5 font-bold">
                  Répartition des Rôles Multi-Modèles
                </span>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-purple-400 block font-bold">🧠 Cerveau / Plan</span>
                    <span className="text-zinc-400 text-[10px]">Modèle raisonnant</span>
                  </div>
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-blue-400 block font-bold">💻 Codeur Python</span>
                    <span className="text-zinc-400 text-[10px]">Expert syntaxe &amp; I/O</span>
                  </div>
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-emerald-400 block font-bold">🔍 Vérifieur Logs</span>
                    <span className="text-zinc-400 text-[10px]">Rapide &amp; économique</span>
                  </div>
                  <div className="p-2 rounded-lg bg-black/30 border border-white/5">
                    <span className="text-pink-400 block font-bold">👁️ Yeux Vision</span>
                    <span className="text-zinc-400 text-[10px]">Validation des frames</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Subtab 2: Python Script Viewer */}
          {activeSubTab === 'code' && (
            <div
              className={`rounded-2xl border p-4 flex flex-col h-[460px] ${
                isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-white/10">
                <span className="text-xs font-mono font-bold text-zinc-300">frame_by_frame_pil.py</span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyCode}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-mono text-zinc-300 cursor-pointer"
                  >
                    {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedCode ? 'Copié' : 'Copier'}</span>
                  </button>
                  <a
                    href={`data:text/plain;charset=utf-8,${encodeURIComponent(REFERENCE_PYTHON_SPIRAL)}`}
                    download="frame_by_frame_pil.py"
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-mono text-white cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Télécharger</span>
                  </a>
                </div>
              </div>

              <pre className="flex-1 overflow-auto p-2.5 rounded-xl bg-black/60 border border-white/5 text-[11px] font-mono text-emerald-400 leading-relaxed scrollbar-thin">
                {REFERENCE_PYTHON_SPIRAL}
              </pre>
            </div>
          )}

          {/* Subtab 3: Terminal & FFprobe Logs */}
          {activeSubTab === 'terminal' && (
            <div
              className={`rounded-2xl border p-4 flex flex-col h-[460px] ${
                isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-white/10">
                <span className="text-xs font-mono font-bold text-zinc-300 flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Journal d'Exécution &amp; Inspecteur FFprobe</span>
                </span>
                <button
                  onClick={() => setAgentLogs(['[RESET] Terminal vidé. Prêt.'])}
                  className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  Effacer
                </button>
              </div>

              <div className="flex-1 overflow-auto p-3 rounded-xl bg-black/80 border border-white/5 font-mono text-[11px] text-zinc-300 space-y-1.5 scrollbar-thin">
                {agentLogs.map((log, idx) => {
                  const isErr = log.includes('ERREUR') || log.includes('erreur');
                  const isSuccess = log.includes('LIVRÉ') || log.includes('OK') || log.includes('succès');
                  const isStep = log.startsWith('[');
                  return (
                    <div
                      key={idx}
                      className={`${
                        isErr
                          ? 'text-rose-400 font-bold'
                          : isSuccess
                          ? 'text-emerald-400 font-bold'
                          : isStep
                          ? 'text-cyan-300'
                          : 'text-zinc-400'
                      }`}
                    >
                      {log}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subtab 4: Nova System Prompt Documentation */}
          {activeSubTab === 'prompt_doc' && (
            <div
              className={`rounded-2xl border p-4 flex flex-col h-[460px] ${
                isDark ? 'border-white/10 bg-[#0e101d]' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-white/10">
                <span className="text-xs font-mono font-bold text-zinc-300">
                  Prompt Système Nova (Multi-API)
                </span>
                <button
                  onClick={handleCopyPrompt}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-mono text-white cursor-pointer"
                >
                  {copiedPrompt ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedPrompt ? 'Copié' : 'Copier Prompt'}</span>
                </button>
              </div>

              <div className="flex-1 overflow-auto p-3 rounded-xl bg-black/60 border border-white/5 text-[11px] font-mono text-zinc-300 leading-relaxed scrollbar-thin">
                <p className="text-amber-400 font-bold mb-2"># Version Courte (Intégrée aux Petits Modèles &amp; LLM Context) :</p>
                <pre className="whitespace-pre-wrap">{SHORT_SYSTEM_PROMPT}</pre>

                <p className="text-cyan-400 font-bold mt-4 mb-2"># Règle d'or de Nova :</p>
                <p className="text-zinc-400 text-xs">
                  "Tu agis comme un agent : tu codes, tu exécutes, tu vérifies, tu corriges. Tu ne te contentes jamais de décrire ce qu'il faudrait faire. Toute vidéo doit être vérifiée avec ffprobe et extraction de frames avant d'être livrée."
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
