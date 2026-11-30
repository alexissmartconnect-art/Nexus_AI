/**
 * 🗄️ DOSSIER RENSEIGNEMENT — Unité de renseignement du Studio Nexus.
 *
 * Génère la fiche d'investigation biométrique, analytique et le script voix-off
 * holographique d'une personnalité (historique ou contemporaine) :
 *   1&2 Carte supérieure   : biométrie vérifiée + profil psychologique traduit en actes
 *   3   Carte latérale G.  : 4 compétences /100 avec jauges d'impact
 *   4   Carte latérale D.  : 3 forces · 3 failles · accomplissements mesurables
 *   5   Carte inférieure   : cloisonnement juridique [PROUVÉ] [EN COURS] [NON PROUVÉ]
 *   6   Script voix off 50s: 115–130 mots, Face → Profil → Arrière → Dessus, TTS + copie
 *
 * Emplacements API (onglet Configuration API) : chaque capacité passe par un slot
 * explicite (provider + modèle) branché sur les endpoints réels du serveur —
 * texte via executeOrchestratedChat, image via /api/media/generate-image,
 * vidéo via /api/media/generate-video (Agnes/MiniMax) ou /api/media/openrouter-video (catalogue OpenRouter), voix via /api/gemini/tts.
 *
 * Exports : PNG 1200×1600 (html2canvas) · PDF (impression système) · Markdown · JSON.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ScanEye, Search, Loader2, Sparkles, ShieldCheck, Dna, Brain, Gauge, Swords, ShieldAlert,
  Trophy, Scale, FileText, FileJson, Printer, ImageDown, Copy, Check, Play, Square, Trash2,
  LibraryBig, KeyRound, Clapperboard, Users, AlertTriangle, BadgeCheck,
  Mic, RefreshCw, Download, Info, CheckCircle2, XCircle, RotateCw, Video,
  Fingerprint, CircleDot, Plus, ArrowRight, Volume2, FileSearch, Globe, Image as ImageIcon, UploadCloud,
  Rocket, Swords as SwordsIcon,
} from 'lucide-react';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';
import { ApiKeyRecord } from '../types';
import { useLaptekTheme } from '../context/LaptekThemeContext';
import { DossierExportSheet } from './dossier/DossierExportSheet';
import { generateDossier, countWords, resolveTextModel } from '../lib/dossier/generate';
import {
  exportDossierMarkdown, exportDossierJson, exportDossierPng, printDossier, safeSlug, dossierToMarkdown,
  dossierToPlainText, downloadTextFile,
} from '../lib/dossier/exports';
import { buildFlowPrompts, buildVideoScenePrompt } from '../lib/dossier/flowPrompts';
import { playVoiceOff, stopVoice, type VoicePlaybackState } from '../lib/dossier/voice';
import {
  DEFAULT_API_SLOTS, GEMINI_TTS_VOICES, IMAGE_ENGINE_OPTIONS, IMAGE_MODEL_PRESETS, SOCIAL_TARGETS,
  TEXT_MODEL_PRESETS, VOICEOFF_MAX_WORDS, VOICEOFF_MIN_WORDS,
} from '../lib/dossier/constants';
import { runOmniVideo } from '../lib/omniVideoClient';
import {
  fetchTariffs, askCostConfirmation, CostRefusedError, type PublicTariff,
} from '../lib/costGuardClient';
import {
  loadLibrary, loadSlots, saveLibrary, saveSlots, upsertLibraryEntry, removeLibraryEntry, ensureExampleLibrary,
} from '../lib/dossier/library';
import {
  parseImageDataUrl, resolveReference, formatBytes,
  REFERENCE_IMAGE_ACCEPT, REFERENCE_IMAGE_MAX_FILE_BYTES, REFERENCE_IMAGE_TARGET_EDGE, REFERENCE_IMAGE_JPEG_QUALITY,
  type ReferenceImage,
} from '../lib/dossier/referenceImage';
import { TELEMETRY_HUD_PROMPT, looksLikeContentRefusal } from '../lib/dossier/sanitize';
import { computeAutoSeconds } from '../lib/dossier/autoDuration';
import {
  duelToMarkdown, duelToPlainText, generateDuelScript, avgSkillScore, legalEntryCount,
} from '../lib/dossier/duel';
import {
  loadLaunch, saveLaunch, buildSchedule, averages, retentionAdvice, nextStatus, launchToMarkdown,
  suggestHashtags, newPost, MAX_LAUNCH_POSTS, STATUS_LABEL, STATUS_TONE, LAUNCH_ADVICE,
  type LaunchState, type LaunchPlatform,
} from '../lib/dossier/launchPlan';
import type { DossierApiSlots, DossierData, DossierLibraryEntry, DossierView } from '../lib/dossier/types';

/**
 * Catalogue vidéo de repli (si /api/cost/models est injoignable) : le Flash gratuit.
 * Les autres modèles (Agnes 2.5, MiniMax Video-01, OpenRouter payant) sont proposés
 * dès que le catalogue serveur répond — jamais de modèle inventé.
 */
const FALLBACK_VIDEO_CATALOG: PublicTariff[] = [
  {
    id: 'agnes:agnes-video-2.5-flash', provider: 'agnes', model: 'agnes-video-2.5-flash', kind: 'video',
    label: 'Agnes Video 2.5 Flash', free: true, badge: 'Gratuit',
    defaultQuery: { seconds: 5, resolution: '720p' }, defaultEur: 0, approx: false,
    resolutions: ['720p'], durations: [4, 5, 6, 8, 10, 12], minSeconds: 4, maxSeconds: 12,
    supportsAudio: false, note: 'Gratuit (promotion), 720P uniquement',
  },
];

/** Identifiant tarifaire du slot vidéo courant (aligné sur /api/cost/models). */
const videoTariffIdOf = (video: DossierApiSlots['video']): string => {
  if (video.engine === 'agnes-video') return `agnes:${video.model || 'agnes-video-2.5-flash'}`;
  if (video.engine === 'minimax-video') return 'minimax:video-01';
  if (video.engine === 'gemini-omni') return `gemini:${video.model || 'gemini-omni-1.2-flash'}`;
  return `openrouter:${video.model}`;
};

interface DossierRenseignementViewProps {
  apiKeys: ApiKeyRecord[];
  onSendToNotes?: (title: string, content: string) => void;
}

const SUGGESTIONS = ['Alan Turing', 'Marie Curie', 'Winston Churchill', 'Steve Jobs', 'Cléopâtre', 'Nelson Mandela'];

type RotMode = 'face' | 'profile' | 'back' | 'top';
const ROTATION: Array<{ id: RotMode; label: string; short: string; transform: string }> = [
  { id: 'face', label: 'FACE', short: '000°', transform: 'rotateY(0deg)' },
  { id: 'profile', label: 'PROFIL', short: '090°', transform: 'rotateY(72deg)' },
  { id: 'back', label: 'ARRIÈRE', short: '180°', transform: 'rotateY(168deg)' },
  { id: 'top', label: 'DESSUS', short: 'ZENITH', transform: 'rotateX(52deg) rotateY(18deg)' },
];

const BEAT_TIMES = ['0 – 12,5 s', '12,5 – 25 s', '25 – 37,5 s', '37,5 – 50 s'];

const toAbsoluteUrl = (url: string): string => {
  try { return new URL(url, window.location.origin).toString(); } catch { return url; }
};

const clipSlug = (name: string) => safeSlug(name);

export const DossierRenseignementView: React.FC<DossierRenseignementViewProps> = ({ apiKeys, onSendToNotes }) => {
  const { isDark } = useLaptekTheme();
  const dk = useCallback((dark: string, light: string) => (isDark ? dark : light), [isDark]);

  // ── État global de l'outil ───────────────────────────────────────────────
  const [activeView, setActiveView] = useState<DossierView>('dossier');
  const [query, setQuery] = useState('');
  const [slots, setSlots] = useState<DossierApiSlots>(() => loadSlots());
  const [library, setLibrary] = useState<DossierLibraryEntry[]>(() => ensureExampleLibrary(loadLibrary()));

  const [dossier, setDossier] = useState<DossierData | null>(null);
  const [portraitUrl, setPortraitUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStep, setGenStep] = useState('');
  const [genError, setGenError] = useState<string | null>(null);
  const [portraitError, setPortraitError] = useState<string | null>(null);
  const [portraitBusy, setPortraitBusy] = useState(false);

  const [voiceState, setVoiceState] = useState<VoicePlaybackState>('idle');
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pngBusy, setPngBusy] = useState(false);

  const [rotation, setRotation] = useState<RotMode>('face');
  const [autoRotate, setAutoRotate] = useState(true);

  // ── Vidéo sociale ────────────────────────────────────────────────────────
  const [socialTarget, setSocialTarget] = useState('tiktok');
  const [usePortraitRef, setUsePortraitRef] = useState(true);
  const [customRefImage, setCustomRefImage] = useState<ReferenceImage | null>(null);
  const [useCustomReference, setUseCustomReference] = useState(true);
  const [refImageBusy, setRefImageBusy] = useState(false);
  const [telemetryHud, setTelemetryHud] = useState(false);
  const [autoDuration, setAutoDuration] = useState(false);
  const [videoPrompt, setVideoPrompt] = useState('');
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoTaskId, setVideoTaskId] = useState<string | null>(null);
  const [videoStatus, setVideoStatus] = useState('');
  const [sessionClips, setSessionClips] = useState<Array<{ id: string; url: string; target: string; seconds: number; createdAt: string }>>([]);

  // ── Tests de slots (Configuration API) ──────────────────────────────────
  const [slotTest, setSlotTest] = useState<Record<string, string>>({});

  const abortRef = useRef<AbortController | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    duelAbortRef.current?.abort();
    if (pollRef.current) clearTimeout(pollRef.current);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    stopVoice();
  }, []);

  // Rotation holographique automatique (Face → Profil → Arrière → Dessus)
  useEffect(() => {
    if (!autoRotate) return undefined;
    const order: RotMode[] = ['face', 'profile', 'back', 'top'];
    const t = setInterval(() => {
      setRotation((prev) => order[(order.indexOf(prev) + 1) % order.length]);
    }, 2600);
    return () => clearInterval(t);
  }, [autoRotate]);

  // ── Clés du Coffre ──────────────────────────────────────────────────────
  const hasVaultKey = useCallback(
    (...providers: string[]) =>
      apiKeys.some((k) => providers.includes(k.provider) && (((k.key || '').trim().length > 0) || k.hasKey === true)),
    [apiKeys],
  );
  const geminiKey = useMemo(() => apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key, [apiKeys]);
  const agnesKey = useMemo(() => apiKeys.find((k) => k.provider === 'agnes' && k.key?.trim())?.key, [apiKeys]);
  const minimaxKey = useMemo(() => apiKeys.find((k) => k.provider === 'minimax' && k.key?.trim())?.key, [apiKeys]);
  const openrouterKey = useMemo(() => apiKeys.find((k) => k.provider === 'openrouter' && k.key?.trim())?.key, [apiKeys]);

  // Catalogue vidéo réel (Agnes + MiniMax + OpenRouter compatibles), rafraîchi depuis le serveur.
  const [videoCatalog, setVideoCatalog] = useState<PublicTariff[]>(FALLBACK_VIDEO_CATALOG);
  useEffect(() => {
    let alive = true;
    fetchTariffs('video')
      .then((list) => {
        if (!alive) return;
        const usable = (Array.isArray(list) ? list : []).filter((t) => t.provider === 'agnes' || t.provider === 'gemini' || t.provider === 'minimax' || t.provider === 'openrouter');
        if (usable.length) setVideoCatalog(usable);
      })
      .catch(() => undefined); // repli local : le Flash gratuit
    return () => { alive = false; };
  }, []);
  const selectedVideoTariff = useMemo(
    () => videoCatalog.find((t) => t.id === videoTariffIdOf(slots.video)) ?? videoCatalog.find((t) => t.id === 'agnes:agnes-video-2.5-flash') ?? videoCatalog[0],
    [videoCatalog, slots.video],
  );
  const videoPaid = selectedVideoTariff ? !selectedVideoTariff.free : slots.video.model !== 'agnes-video-2.5-flash';
  const videoPriceLabel = selectedVideoTariff && !selectedVideoTariff.free ? `≈ ${selectedVideoTariff.defaultEur.toFixed(2).replace('.', ',')} €` : '';
  const imagePresets = IMAGE_MODEL_PRESETS[slots.image.engine];
  const imageModelIsPreset = imagePresets.some((m) => m.id === slots.image.model);
  const videoSlotTestMessage = selectedVideoTariff?.free
    ? 'ok:Modèle gratuit — aucun coût ; génération tentée même sans clé en session (coffre du compte lu par le serveur)'
    : slots.video.engine === 'gemini-omni'
      ? (geminiKey ? 'ok:Clé Gemini détectée dans la session (Omni exige le palier payant)' : 'ko:Clé Gemini non visible localement — le serveur tentera le coffre de votre compte ; sinon ajoutez-la au Coffre')
    : slots.video.engine === 'openrouter-video'
      ? (openrouterKey ? 'ok:Clé OpenRouter détectée dans la session' : 'ko:Clé OpenRouter non visible localement — le serveur tentera le coffre de votre compte ; sinon ajoutez-la au Coffre')
      : slots.video.engine === 'minimax-video'
        ? (minimaxKey ? 'ok:Clé MiniMax détectée dans la session' : 'ko:Clé MiniMax non visible localement — le serveur tentera le coffre de votre compte ; sinon ajoutez-la au Coffre')
        : (agnesKey ? 'ok:Clé Agnes détectée dans la session' : 'ko:Clé Agnes non visible localement — le serveur tentera le coffre de votre compte ; sinon ajoutez-la au Coffre');

  const persistSlots = useCallback((next: DossierApiSlots) => { setSlots(next); saveSlots(next); }, []);
  const patchSlots = useCallback(<K extends keyof DossierApiSlots>(section: K, patch: Partial<DossierApiSlots[K]>) => {
    setSlots((prev) => { const next = { ...prev, [section]: { ...prev[section], ...patch } }; saveSlots(next); return next; });
  }, []);

  const words = useMemo(() => countWords(dossier?.voiceOff.script ?? ''), [dossier]);
  const scriptOk = words >= VOICEOFF_MIN_WORDS && words <= VOICEOFF_MAX_WORDS;

  const copyText = useCallback(async (text: string, tag: string) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch { /* silencieux */ } document.body.removeChild(ta);
    }
    setCopied(tag); showToast('Copié dans le presse-papier');
    setTimeout(() => setCopied(null), 1800);
  }, [showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // GÉNÉRATION DU DOSSIER
  // ══════════════════════════════════════════════════════════════════════
  const entryFrom = useCallback((d: DossierData, portrait: string | null, clips = 0): DossierLibraryEntry => ({
    id: `dossier_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: d.fullName, title: d.title, portraitUrl: portrait,
    createdAt: new Date().toISOString(), clips, dossier: d,
  }), []);

  const requestPortrait = useCallback(async (personLabel: string): Promise<string> => {
    const prompt = [
      `Full-body 3D holographic biometric scan of ${personLabel}`,
      'standing upright in a calm, neutral posture, full body visible from head to toe, centered on a vertical frame',
      'translucent glowing electric cyan and deep blue hologram with fine horizontal scanlines, volumetric light rays, subtle digital grid particles',
      'subtle vertical biometric height-scale ruler lines beside the body (no numbers)',
      'sleek semi-transparent dark glassmorphic floating HUD cards with glowing cyan neon borders, corner brackets and thin pointer lines: a wide blank header card above the head, blank side panels with empty horizontal progress-bar slots, a bottom status panel with three blank color-coded status frames (red, amber, yellow)',
      'ALL floating cards and slots must remain completely blank — strictly zero text, zero numbers, zero symbols, no letters of any kind',
      'isolated on a pure solid black background (#000000), sharp rim lighting, high-tech sci-fi biometric scanner aesthetic',
      'cinematic, ultra detailed — artificial intelligence artistic reconstruction, NOT a real photograph',
    ].join(', ');
    const res = await fetch('/api/media/generate-image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(geminiKey ? { 'x-gemini-api-key': geminiKey } : {}),
      },
      body: JSON.stringify({
        prompt,
        engine: slots.image.engine,
        model: slots.image.model.trim() || undefined,
        aspectRatio: '3:4',
        seed: Math.floor(Math.random() * 1_000_000),
        ...(slots.image.engine === 'agnes' && agnesKey ? { customApiKey: agnesKey } : {}),
        ...(slots.image.engine === 'krea' || slots.image.engine === 'minimax'
          ? { customApiKey: apiKeys.find((k) => k.provider === slots.image.engine && k.key?.trim())?.key }
          : {}),
      }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: `Erreur serveur (${res.status})` }));
    if (!res.ok || !data.ok) throw new Error(data.error || `Portrait impossible (${res.status})`);
    const url: string = data.proxyUrl || data.imageUrl;
    if (!url) throw new Error('Réponse image sans URL.');
    return url;
  }, [slots.image.engine, slots.image.model, geminiKey, agnesKey, apiKeys]);

  const runGenerate = useCallback(async (rawName?: string) => {
    const name = (rawName ?? query).trim();
    if (!name || isGenerating) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setGenError(null);
    setPortraitError(null);
    setDossier(null);
    setPortraitUrl(null);
    setVoiceState('idle');
    stopVoice();
    setGenStep('Interrogation des sources publiques…');

    try {
      const { dossier: d, truncatedWarning } = await generateDossier(name, slots, apiKeys, controller.signal);
      if (controller.signal.aborted) return;
      setDossier(d);
      setActiveView('dossier');
      setLibrary((prev) => upsertLibraryEntry(prev, entryFrom(d, null)));
      if (truncatedWarning) showToast(truncatedWarning);

      // Portrait biométrique automatique (échec non bloquant)
      setGenStep('Génération du portrait biométrique…');
      setPortraitBusy(true);
      try {
        const url = await requestPortrait(d.fullName);
        if (!controller.signal.aborted) {
          setPortraitUrl(url);
          setLibrary((prev) => upsertLibraryEntry(prev, entryFrom(d, url)));
        }
      } catch (e: any) {
        setPortraitError(e?.message || 'Portrait indisponible — le dossier reste exploitable.');
      } finally {
        setPortraitBusy(false);
      }
    } catch (e: any) {
      if (controller.signal.aborted) return;
      const msg = e?.message || 'Échec de génération du dossier.';
      setGenError(msg);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setIsGenerating(false);
      setGenStep('');
    }
  }, [query, isGenerating, slots, apiKeys, entryFrom, requestPortrait, showToast]);

  const regeneratePortrait = useCallback(async () => {
    if (!dossier || portraitBusy) return;
    setPortraitBusy(true);
    setPortraitError(null);
    try {
      const url = await requestPortrait(dossier.fullName);
      setPortraitUrl(url);
      setLibrary((prev) => upsertLibraryEntry(prev, entryFrom(dossier, url)));
      showToast('Portrait régénéré');
    } catch (e: any) {
      setPortraitError(e?.message || 'Échec du portrait.');
    } finally {
      setPortraitBusy(false);
    }
  }, [dossier, portraitBusy, requestPortrait, entryFrom, showToast]);

  const handlePickReferenceImage = useCallback(async (file: File | null) => {
    if (!file) return;
    setRefImageBusy(true);
    try {
      if (file.size > REFERENCE_IMAGE_MAX_FILE_BYTES) throw new Error('Fichier trop lourd : 8 Mo maximum avant compression.');
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Format non supporté — PNG, JPEG ou WebP uniquement.');
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const longEdge = Math.max(img.width, img.height);
            const scale = Math.min(1, REFERENCE_IMAGE_TARGET_EDGE / longEdge);
            // Petite image déjà légère : garder l'original (préserve la transparence PNG/WebP).
            if (scale >= 1 && file.size <= 1_500_000) { resolve(String(reader.result)); return; }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) { reject(new Error('Compression de l’image impossible dans ce navigateur.')); return; }
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', REFERENCE_IMAGE_JPEG_QUALITY));
          };
          img.onerror = () => reject(new Error('Image illisible — PNG, JPEG ou WebP uniquement.'));
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
      const parsed = parseImageDataUrl(dataUrl);
      const base = file.name.replace(/\.[^.]+$/, '');
      setCustomRefImage({
        dataUrl,
        name: parsed?.mime === 'image/jpeg' && file.type !== 'image/jpeg' ? `${base}.jpg` : file.name,
        bytes: parsed?.bytes ?? Math.floor(((dataUrl.split(',')[1]?.length ?? 0) * 3) / 4),
      });
      setUseCustomReference(true);
      showToast('Image de référence chargée — utilisée au prochain clip.');
    } catch (e: any) {
      showToast(e?.message || 'Image de référence invalide.');
    } finally {
      setRefImageBusy(false);
    }
  }, [showToast]);

  const clearCustomRefImage = useCallback(() => setCustomRefImage(null), []);

  // Envoi au serveur au moment de la génération uniquement : jeton à forte entropie, mémoire serveur, TTL 15 min.
  const uploadCustomReference = useCallback(async (image: ReferenceImage): Promise<string> => {
    const res = await fetch('/api/media/reference-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl: image.dataUrl }),
    });
    const data = await res.json().catch(() => ({} as any));
    if (!res.ok || !data?.path) throw new Error(data?.error || `Envoi de la référence impossible (${res.status}) — rien n’a été généré.`);
    return toAbsoluteUrl(String(data.path));
  }, []);

  const loadFromLibrary = useCallback((entry: DossierLibraryEntry) => {
    stopVoice();
    setDossier(entry.dossier);
    setPortraitUrl(entry.portraitUrl);
    setQuery(entry.name);
    setActiveView('dossier');
    setGenError(null);
    setPortraitError(null);
  }, []);

  const deleteFromLibrary = useCallback((id: string) => {
    setLibrary((prev) => removeLibraryEntry(prev, id));
    showToast('Entrée supprimée de la bibliothèque');
  }, [showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // VOIX OFF
  // ══════════════════════════════════════════════════════════════════════
  const toggleVoice = useCallback(() => {
    if (!dossier) return;
    if (voiceState === 'playing' || voiceState === 'loading') { stopVoice(); setVoiceState('idle'); return; }
    playVoiceOff(
      dossier.voiceOff.script,
      slots.voice,
      { onStateChange: setVoiceState, onError: (m) => showToast(m) },
      geminiKey,
    );
  }, [dossier, voiceState, slots.voice, geminiKey, showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // EXPORTS
  // ══════════════════════════════════════════════════════════════════════
  const handleExportPng = useCallback(async () => {
    if (!dossier) return;
    const sheet = document.getElementById('dossier-export-sheet') as HTMLElement | null;
    if (!sheet) { showToast('Planche d’export introuvable — réessayez.'); return; }
    setPngBusy(true);
    try {
      const { replacedImages } = await exportDossierPng(sheet, dossier.fullName);
      showToast(
        replacedImages > 0
          ? `Planche PNG téléchargée — ${replacedImages} image(s) distante(s) sans CORS remplacée(s) par des initiales (le portrait original reste visible ici).`
          : 'Planche PNG 1200×1600 téléchargée',
      );
    }
    catch (e: any) { showToast(e?.message || 'Export PNG impossible'); }
    finally { setPngBusy(false); }
  }, [dossier, showToast]);

  const handleExportFlowPrompts = useCallback(() => {
    if (!dossier) return;
    downloadTextFile(`prompts-flow-${safeSlug(dossier.fullName)}.txt`, buildFlowPrompts(dossier));
    showToast('Prompts Flow téléchargés (.txt)');
  }, [dossier, showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // VIDÉO SOCIALE (TikTok / Reels / FB)
  // ══════════════════════════════════════════════════════════════════════
  const targetSpec = useMemo(() => SOCIAL_TARGETS.find((t) => t.id === socialTarget) ?? SOCIAL_TARGETS[0], [socialTarget]);
  const autoSeconds = useMemo(() => computeAutoSeconds(dossier), [dossier]);
  const effectiveSeconds = autoDuration ? autoSeconds : slots.video.seconds;

  useEffect(() => {
    if (dossier) {
      setVideoPrompt(buildVideoScenePrompt(dossier));
    }
  }, [dossier?.fullName]); // eslint-disable-line react-hooks/exhaustive-deps

  const generateVideo = useCallback(async (autoRetried = false) => {
    if (!dossier || (videoBusy && !autoRetried)) return;
    const telemetry = telemetryHud || autoRetried;
    const prompt = (telemetry ? TELEMETRY_HUD_PROMPT : videoPrompt).trim();
    if (!prompt) { setVideoError('Le prompt vidéo est vide.'); return; }
    if (slots.video.engine === 'gemini-omni') {
      // Gemini Omni : le portrait / visuel du dossier devient la première image (image → vidéo), audio natif inclus.
      const prefer = Boolean(customRefImage) && useCustomReference;
      const resolved = resolveReference(prefer, customRefImage, usePortraitRef ? portraitUrl : null);
      const refImage = resolved.source === 'custom' && customRefImage ? customRefImage.dataUrl : resolved.source === 'portrait' ? portraitUrl : null;
      setVideoBusy(true);
      setVideoError(null);
      setVideoUrl(null);
      setVideoTaskId(null);
      try {
        const out = await runOmniVideo(
          { prompt, seconds: effectiveSeconds, resolution: '720p', aspectRatio: targetSpec.aspectRatio, model: slots.video.model, ...(refImage ? { images: [refImage], mode: 'image' as const } : {}) },
          { apiKey: geminiKey, onStatus: setVideoStatus, onStarted: ({ jobId }) => setVideoTaskId(jobId) },
        );
        setVideoStatus(out.cost?.text || '');
        finishVideo(out.blobUrl, String(effectiveSeconds));
      } catch (e: any) {
        setVideoError(e instanceof CostRefusedError ? 'Génération annulée — rien n’a été facturé.' : `${e?.message || 'Échec Gemini Omni.'}${e?.helpUrl ? ` (${e.helpUrl})` : ''}`);
        setVideoBusy(false);
      }
      return;
    }
    const isAgnes = slots.video.engine === 'agnes-video';
    const isOpenRouter = slots.video.engine === 'openrouter-video';
    const key = isAgnes ? agnesKey : isOpenRouter ? openrouterKey : minimaxKey; // undefined possible : le coffre serveur du compte sera tenté
    // Garde-fou payant AVANT tout appel : devis, alerte « Annuler / Continuer », jeton à usage unique.
    const tariffId = videoTariffIdOf(slots.video);
    const isPaid = selectedVideoTariff ? !selectedVideoTariff.free : slots.video.model !== 'agnes-video-2.5-flash';
    let costConfirmToken: string | undefined;
    if (isPaid) {
      try {
        const confirmation = await askCostConfirmation({ modelId: tariffId, seconds: effectiveSeconds, resolution: '720p' });
        costConfirmToken = confirmation.token;
      } catch (e: any) {
        setVideoError(e instanceof CostRefusedError ? 'Génération annulée — rien n’a été facturé.' : (e?.message || 'Confirmation de coût impossible — rien n’a été lancé.'));
        return;
      }
    } else if (!key) {
      // Pas de clé côté session locale : on tente quand même — le serveur lit le coffre du compte connecté.
      setVideoStatus('Clé non détectée localement — tentative via le coffre du compte…');
    }
    // ── Référence image (portrait IA ou visuel personnalisé) — jamais de repli silencieux ──
    const prefer = Boolean(customRefImage) && useCustomReference;
    const resolved = resolveReference(prefer, customRefImage, usePortraitRef ? portraitUrl : null);
    if (resolved.notice) setVideoStatus(resolved.notice);
    let referenceUrl: string | null = null;
    if (resolved.source && !isAgnes) {
      setVideoStatus(isOpenRouter
        ? 'Référence image non supportée par OpenRouter — clip généré en mode texte.'
        : 'Référence image non supportée par MiniMax — clip généré en mode texte.');
    } else if (resolved.source === 'custom' && customRefImage) {
      try {
        setVideoStatus('Envoi de votre image de référence (mémoire serveur, 15 min max)…');
        referenceUrl = await uploadCustomReference(customRefImage);
      } catch (e: any) {
        setVideoError(e?.message || 'Envoi de la référence impossible — rien n’a été généré.');
        return;
      }
    } else if (resolved.source === 'portrait' && portraitUrl) {
      referenceUrl = toAbsoluteUrl(portraitUrl);
    }
    setVideoBusy(true);
    setVideoError(null);
    setVideoUrl(null);
    setVideoTaskId(null);
    setVideoStatus('Création de la tâche…');

    if (isOpenRouter) {
      // ── OpenRouter (modèles vidéo du catalogue serveur — payant, devis déjà validé) ──
      if (resolved.source) setVideoStatus('Référence image non supportée par OpenRouter — clip généré en mode texte.');
      try {
        const orRes = await fetch('/api/media/openrouter-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt, model: slots.video.model, seconds: effectiveSeconds, resolution: '720p',
            aspectRatio: targetSpec.aspectRatio,
            ...(costConfirmToken ? { costConfirmToken } : {}),
          }),
        });
        const orData = await orRes.json().catch(() => ({} as any));
        if (!orRes.ok || !orData?.taskId) {
          const orMsg = String(orData?.error || `Création OpenRouter impossible (${orRes.status}) — rien n’a été facturé.`);
          throw new Error(looksLikeContentRefusal(orMsg)
            ? `${orMsg} — Le fournisseur refuse le contenu : activez le « Mode Télémétrie HUD » (interrupteur au-dessus du bouton) et relancez.`
            : orMsg);
        }
        const taskId: string = String(orData.taskId);
        setVideoTaskId(taskId);
        setVideoStatus('Rendu OpenRouter en cours…');
        let attempts = 0;
        const pollOr = async () => {
          attempts += 1;
          try {
            const sres = await fetch(`/api/media/openrouter-video/status?id=${encodeURIComponent(taskId)}`);
            const sdata = await sres.json().catch(() => ({} as any));
            const st = String(sdata?.status || '').toLowerCase();
            if (st === 'done' || st === 'completed') {
              const src = typeof sdata?.videoUrl === 'string' && sdata.videoUrl ? sdata.videoUrl : `/api/media/openrouter-video/content?id=${encodeURIComponent(taskId)}`;
              // <video src> direct : la requête n'emporterait pas le jeton d'identité → blob via fetch (x-id-token ajouté).
              const r = await fetch(src);
              if (!r.ok) throw new Error(`Vidéo prête mais téléchargement impossible (HTTP ${r.status}).`);
              const blob = await r.blob();
              finishVideo(URL.createObjectURL(blob), String(effectiveSeconds));
              return;
            }
            if (st === 'failed') { setVideoError(String(sdata?.error || 'Le fournisseur a échoué la vidéo — rien n’a été facturé au-delà des plafonds.')); setVideoBusy(false); return; }
            if (attempts >= 60) { setVideoError('Délai dépassé — la vidéo tourne peut-être encore côté fournisseur.'); setVideoBusy(false); return; }
            setVideoStatus(`Rendu OpenRouter en cours… (essai ${attempts}/60)`);
            pollRef.current = setTimeout(pollOr, 5000);
          } catch (e: any) {
            if (attempts >= 60) { setVideoError(e?.message || 'Statut OpenRouter illisible plusieurs fois de suite.'); setVideoBusy(false); return; }
            pollRef.current = setTimeout(pollOr, 5000);
          }
        };
        pollRef.current = setTimeout(pollOr, 4000);
      } catch (e: any) {
        setVideoError(e?.message || 'Échec de la génération OpenRouter.');
        setVideoBusy(false);
      }
      return;
    }

    const body: Record<string, unknown> = {
      prompt,
      engine: slots.video.engine,
      model: isAgnes ? slots.video.model : undefined,
      seconds: String(effectiveSeconds),
      size: '720P',
      aspectRatio: targetSpec.aspectRatio,
      mode: referenceUrl ? 'reference' : 'text',
      ...(key ? { customApiKey: key } : {}),
      ...(costConfirmToken ? { costConfirmToken } : {}),
      ...(isAgnes ? {} : { duration: `${effectiveSeconds}s` }),
    };
    if (referenceUrl) body.images = [referenceUrl];

    try {
      const res = await fetch('/api/media/generate-video', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({ ok: false, error: `Erreur serveur (${res.status})` }));
      if (!res.ok || !data.ok) {
        const msg = String(data.error || `Création vidéo impossible (${res.status})`);
        // Refus de filtre de contenu sur le Flash gratuit → UN nouvel essai automatique avec le prompt aseptisé.
        // Jamais sur un moteur payant (aucun surcoût silencieux), jamais plus d'une fois.
        if (!autoRetried && isAgnes && slots.video.model === 'agnes-video-2.5-flash' && looksLikeContentRefusal(msg)) {
          showToast('Refus fournisseur détecté — nouvel essai automatique en mode Télémétrie HUD (zéro visage, zéro allégation).');
          setVideoStatus('Filtre de contenu — passage en mode Télémétrie HUD…');
          setVideoBusy(false);
          return generateVideo(true);
        }
        throw new Error(looksLikeContentRefusal(msg) && !telemetry
          ? `${msg} — Activez le « Mode Télémétrie HUD » (interrupteur au-dessus du bouton) et relancez.`
          : msg);
      }

      const directUrl: string = data.videoUrl || '';
      if (directUrl) {
        finishVideo(directUrl, String(effectiveSeconds));
        return;
      }
      const taskId: string = data.videoId || data.taskId || '';
      setVideoTaskId(taskId);
      if (!taskId) throw new Error('Tâche créée mais identifiant absent de la réponse.');
      if (!isAgnes) {
        setVideoStatus(`Tâche MiniMax créée (${taskId}) — le rendu final sera disponible sur la plateforme MiniMax.`);
        setVideoBusy(false);
        return;
      }
      // Polling du statut Agnes (même modèle que la création)
      setVideoStatus('Rendu en cours… 0 %');
      let attempts = 0;
      const poll = async () => {
        attempts += 1;
        try {
          const sres = await fetch(`/api/media/agnes-video/status?video_id=${encodeURIComponent(taskId)}&model=${encodeURIComponent(slots.video.model)}`, {
            headers: key ? { 'x-api-key': key } : {}, // sinon : le coffre du compte est tenté côté serveur
          });
          const sdata = await sres.json().catch(() => ({}));
          const url: string = sdata?.videoUrl || sdata?.url || '';
          const status: string = String(sdata?.status || '').toLowerCase();
          const progress = typeof sdata?.progress === 'number' ? Math.round(sdata.progress) : undefined;
          if (url && (status === 'completed' || status === 'succeed' || status === 'success' || status === 'done')) {
            finishVideo(url, String(effectiveSeconds));
            return;
          }
          setVideoStatus(`Rendu en cours… ${progress != null ? `${progress} %` : `essai ${attempts}/45`}`);
          if (attempts >= 45) {
            setVideoError('Délai dépassé — la tâche tourne peut-être encore côté fournisseur. Vérifiez le statut avec l’identifiant affiché.');
            setVideoBusy(false);
            return;
          }
          pollRef.current = setTimeout(poll, 6000);
        } catch {
          if (attempts >= 45) { setVideoError('Statut illisible plusieurs fois de suite.'); setVideoBusy(false); return; }
          pollRef.current = setTimeout(poll, 6000);
        }
      };
      pollRef.current = setTimeout(poll, 5000);
    } catch (e: any) {
      setVideoError(e?.message || 'Échec de la génération vidéo.');
      setVideoBusy(false);
    }

    function finishVideo(url: string, seconds: string) {
      setVideoUrl(url);
      setVideoTaskId(null);
      setVideoStatus('Clip prêt');
      setVideoBusy(false);
      setSessionClips((prev) => [{ id: `clip_${Date.now()}`, url, target: targetSpec.label, seconds: parseInt(seconds, 10) || 5, createdAt: new Date().toISOString() }, ...prev]);
      // Compte le clip dans la fiche bibliothèque correspondante
      const target = dossier;
      if (target) {
        setLibrary((prev) => {
          const idx = prev.findIndex((e) => e.name.trim().toLowerCase() === target.fullName.trim().toLowerCase());
          if (idx < 0) return prev;
          const next = prev.map((e, i) => (i === idx ? { ...e, clips: e.clips + 1 } : e));
          saveLibrary(next);
          return next;
        });
      }
      showToast('🎬 Clip vidéo prêt — téléchargement possible');
    }
  }, [dossier, videoBusy, videoPrompt, slots.video, agnesKey, minimaxKey, openrouterKey, geminiKey, selectedVideoTariff, portraitUrl, usePortraitRef, useCustomReference, customRefImage, targetSpec, showToast, uploadCustomReference, telemetryHud, effectiveSeconds]);

  // ══════════════════════════════════════════════════════════════════════
  // TESTS DE SLOTS (onglet Configuration API)
  // ══════════════════════════════════════════════════════════════════════
  const setSlotTestState = useCallback((slot: string, value: string) => {
    setSlotTest((prev) => ({ ...prev, [slot]: value }));
  }, []);

  const testTextSlot = useCallback(async () => {
    setSlotTestState('text', 'run');
    try {
      const r = await executeOrchestratedChat({
        messages: [{ id: 'slot-test', role: 'user', content: 'Réponds uniquement par le mot : OK', timestamp: new Date().toISOString() }],
        selectedModel: resolveTextModel(slots),
        apiKeys,
        systemInstruction: 'Tu es un test de connectivité. Réponds brièvement.',
        suppressMcpTools: true,
      });
      const text = (r?.text || '').trim();
      setSlotTestState('text', text ? `ok:Réponse reçue — « ${text.slice(0, 48)} »` : 'ko:Réponse vide du moteur');
    } catch (e: any) {
      setSlotTestState('text', `ko:${e?.message || 'Échec'}`);
    }
  }, [slots, apiKeys, setSlotTestState]);

  const testImageSlot = useCallback(async () => {
    setSlotTestState('image', 'run');
    try {
      const res = await fetch('/api/media/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(geminiKey ? { 'x-gemini-api-key': geminiKey } : {}) },
        body: JSON.stringify({ prompt: 'minimal cyan HUD frame test pattern, dark background, centered circle', engine: slots.image.engine, model: slots.image.model.trim() || undefined, aspectRatio: '1:1', seed: 42 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && (data.imageUrl || data.proxyUrl)) {
        setSlotTestState('image', `ok:Image reçue (${data.engine || slots.image.engine} · ${data.model || 'modèle auto'})`);
      } else {
        setSlotTestState('image', `ko:${data?.error || `HTTP ${res.status}`}`);
      }
    } catch (e: any) {
      setSlotTestState('image', `ko:${e?.message || 'Échec réseau'}`);
    }
  }, [slots.image.engine, slots.image.model, geminiKey, setSlotTestState]);

  const testVoiceSlot = useCallback(() => {
    setSlotTestState('voice', 'run');
    playVoiceOff('Dossier de renseignement prêt.', slots.voice, {
      onStateChange: (s) => { if (s === 'playing') setSlotTestState('voice', 'ok:Voix lue — la synthèse fonctionne'); },
      onError: (m) => setSlotTestState('voice', `ko:${m}`),
    }, geminiKey);
  }, [slots.voice, geminiKey, setSlotTestState]);

  const saveToNotes = useCallback(() => {
    if (!dossier || !onSendToNotes) return;
    onSendToNotes(`Dossier — ${dossier.fullName}`, dossierToMarkdown(dossier));
    showToast('Dossier envoyé dans les Notes');
  }, [dossier, onSendToNotes, showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // DUEL (deux fiches côte à côte — AUCUN gagnant désigné)
  // ══════════════════════════════════════════════════════════════════════
  const [duelNameA, setDuelNameA] = useState('Steve Jobs');
  const [duelNameB, setDuelNameB] = useState('Bill Gates');
  const [duelA, setDuelA] = useState<DossierData | null>(null);
  const [duelB, setDuelB] = useState<DossierData | null>(null);
  const [duelScript, setDuelScript] = useState<string | null>(null);
  const [duelScriptWords, setDuelScriptWords] = useState<number | null>(null);
  const [duelBusy, setDuelBusy] = useState(false);
  const [duelError, setDuelError] = useState<string | null>(null);
  const [duelVoiceState, setDuelVoiceState] = useState<VoicePlaybackState>('idle');
  const duelAbortRef = useRef<AbortController | null>(null);

  const runDuel = useCallback(async () => {
    const a = duelNameA.trim(); const b = duelNameB.trim();
    if (!a || !b || duelBusy) return;
    if (a.toLowerCase() === b.toLowerCase()) { setDuelError('Choisissez deux sujets différents.'); return; }
    duelAbortRef.current?.abort();
    const controller = new AbortController();
    duelAbortRef.current = controller;
    setDuelBusy(true);
    setDuelError(null);
    setDuelA(null);
    setDuelB(null);
    setDuelScript(null);
    setDuelScriptWords(null);
    stopVoice();
    const [ra, rb] = await Promise.allSettled([
      generateDossier(a, slots, apiKeys, controller.signal),
      generateDossier(b, slots, apiKeys, controller.signal),
    ]);
    if (controller.signal.aborted) { setDuelBusy(false); return; }
    const da = ra.status === 'fulfilled' ? ra.value.dossier : null;
    const db = rb.status === 'fulfilled' ? rb.value.dossier : null;
    setDuelA(da);
    setDuelB(db);
    // Archive les dossiers réussis dans la bibliothèque (artefacts réels, pas des doublons de session).
    setLibrary((prev) => {
      let next = prev;
      if (da) next = upsertLibraryEntry(next, entryFrom(da, null));
      if (db) next = upsertLibraryEntry(next, entryFrom(db, null));
      return next;
    });
    const failures: string[] = [];
    if (ra.status === 'rejected') failures.push(`${a} — ${ra.reason?.message || 'échec'}`);
    if (rb.status === 'rejected') failures.push(`${b} — ${rb.reason?.message || 'échec'}`);
    if (failures.length) setDuelError(`Échec partiel : ${failures.join(' · ')}`);
    if (da && db) {
      try {
        const { script, words } = await generateDuelScript(da, db, slots, apiKeys, controller.signal);
        if (!controller.signal.aborted) { setDuelScript(script); setDuelScriptWords(words); }
      } catch (e: any) {
        if (!controller.signal.aborted) setDuelError((prev) => prev ? `${prev} · Script Duel : ${e?.message || 'échec'}` : `Script Duel non généré : ${e?.message || 'échec'} — les fiches restent exploitables.`);
      }
    }
    setDuelBusy(false);
  }, [duelNameA, duelNameB, duelBusy, slots, apiKeys, entryFrom]);

  const toggleDuelVoice = useCallback(() => {
    if (!duelScript) return;
    if (duelVoiceState === 'playing' || duelVoiceState === 'loading') { stopVoice(); setDuelVoiceState('idle'); return; }
    playVoiceOff(
      duelScript,
      slots.voice,
      { onStateChange: setDuelVoiceState, onError: (m) => showToast(m) },
      geminiKey,
    );
  }, [duelScript, duelVoiceState, slots.voice, geminiKey, showToast]);

  const exportDuelMarkdown = useCallback(() => {
    if (!duelA || !duelB) return;
    downloadTextFile(`duel-${safeSlug(duelA.fullName)}-vs-${safeSlug(duelB.fullName)}.md`, duelToMarkdown(duelA, duelB, duelScript), 'text/markdown;charset=utf-8');
    showToast('Duel exporté en Markdown');
  }, [duelA, duelB, duelScript, showToast]);

  const exportDuelJson = useCallback(() => {
    if (!duelA || !duelB) return;
    downloadTextFile(
      `duel-${safeSlug(duelA.fullName)}-vs-${safeSlug(duelB.fullName)}.json`,
      JSON.stringify({ a: duelA, b: duelB, duelScript, exportedAt: new Date().toISOString() }, null, 2),
      'application/json;charset=utf-8',
    );
    showToast('Duel exporté en JSON');
  }, [duelA, duelB, duelScript, showToast]);

  const duelPlain = duelA && duelB ? duelToPlainText(duelA, duelB, duelScript) : '';

  // ══════════════════════════════════════════════════════════════════════
  // LANCEMENT (playbook du compte — local, saisie manuelle)
  // ══════════════════════════════════════════════════════════════════════
  const [launch, setLaunch] = useState<LaunchState>(() => loadLaunch());
  const patchLaunch = useCallback((updater: (prev: LaunchState) => LaunchState) => {
    setLaunch((prev) => { const next = updater(prev); saveLaunch(next); return next; });
  }, []);
  const updatePost = useCallback((id: string, patch: Partial<LaunchState['posts'][number]>) => {
    patchLaunch((prev) => ({ ...prev, posts: prev.posts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  }, [patchLaunch]);
  const cyclePostStatus = useCallback((id: string) => {
    patchLaunch((prev) => ({ ...prev, posts: prev.posts.map((p) => (p.id === id ? { ...p, status: nextStatus(p.status) } : p)) }));
  }, [patchLaunch]);
  const removePost = useCallback((id: string) => {
    patchLaunch((prev) => ({ ...prev, posts: prev.posts.filter((p) => p.id !== id) }));
  }, [patchLaunch]);
  const addPost = useCallback(() => {
    patchLaunch((prev) => (prev.posts.length >= MAX_LAUNCH_POSTS
      ? prev
      : { ...prev, posts: [...prev.posts, newPost('')] }));
  }, [patchLaunch]);
  const launchPlatforms = useMemo(
    () => (Object.keys(launch.platforms) as LaunchPlatform[]).filter((p) => launch.platforms[p]),
    [launch.platforms],
  );
  const schedule = useMemo(() => buildSchedule(launch), [launch]);
  const launchAvg = useMemo(() => averages(launch.posts), [launch.posts]);
  const launchAdvice = retentionAdvice(launchAvg.retention);
  const exportLaunchMd = useCallback(() => {
    downloadTextFile(`plan-lancement-${safeSlug(launch.handle.replace(/^@/, '') || 'compte')}.md`, launchToMarkdown(launch), 'text/markdown;charset=utf-8');
    showToast('Plan de lancement exporté en Markdown');
  }, [launch, showToast]);
  const copyLaunchCalendar = useCallback(() => {
    const lines = schedule.map((row) => `${row.index}. ${row.label} — ${row.subject || '—'} (${STATUS_LABEL[row.status]})`);
    void copyText(lines.join('\n'), 'launch-calendar');
  }, [schedule, copyText]);
  const genFromLaunch = useCallback((subject: string) => {
    const name = subject.trim();
    if (!name) { showToast('Renseignez un sujet d’abord.'); return; }
    setQuery(name);
    setActiveView('dossier');
    void runGenerate(name);
  }, [runGenerate, showToast]);

  // ══════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════
  const scriptBeats = dossier ? [dossier.voiceOff.beats.face, dossier.voiceOff.beats.profile, dossier.voiceOff.beats.back, dossier.voiceOff.beats.top] : [];
  const rotationMeta = ROTATION.find((r) => r.id === rotation) ?? ROTATION[0];

  return (
    <div className={`relative mx-auto w-full max-w-[1600px] px-3 sm:px-5 py-4 sm:py-5 space-y-4 ${dk('text-zinc-200', 'text-slate-800')}`}>
      {/* ═══ EN-TÊTE ═══ */}
      <div className={`flex flex-col lg:flex-row lg:items-center gap-3 justify-between border-b pb-3 ${dk('border-cyan-500/15', 'border-slate-200')}`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/25 via-teal-500/10 to-transparent shadow-[0_0_24px_rgba(34,211,238,0.25)]">
            <Fingerprint className="h-6 w-6 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight font-['Plus_Jakarta_Sans'] bg-gradient-to-r from-cyan-300 via-teal-200 to-emerald-300 bg-clip-text text-transparent">
                Dossier Renseignement
              </h1>
              <span className="rounded border border-rose-400/50 bg-rose-500/10 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.2em] text-rose-300">Confidentiel · Synthèse IA</span>
              {dossier?.entityType === 'fictional' && (
                <span className="rounded border border-violet-400/60 bg-violet-500/10 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.2em] text-violet-300">Personnage de fiction</span>
              )}
              {dossier?.generatedBy?.startsWith('exemple') && (
                <span className="rounded border border-amber-400/50 bg-amber-500/10 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.2em] text-amber-300">Exemple</span>
              )}
            </div>
            <p className={`text-[10px] sm:text-[11px] mt-0.5 ${dk('text-zinc-500', 'text-slate-500')}`}>
              Unité de renseignement — fiche biométrique, profil analytique &amp; voix off holographique <span className="text-cyan-500">Face → Profil → Arrière → Dessus</span>
            </p>
          </div>
        </div>

        {/* Exports */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={handleExportPng} disabled={!dossier || pngBusy} className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Planche infographique 1200×1600 px">
            {pngBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageDown className="h-3.5 w-3.5" />} PNG 1:1
          </button>
          <button onClick={printDossier} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Imprimer ou enregistrer en PDF (boîte de dialogue système)">
            <Printer className="h-3.5 w-3.5" /> PDF / Imprimer
          </button>
          <button onClick={() => dossier && exportDossierMarkdown(dossier)} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            <FileText className="h-3.5 w-3.5" /> .md
          </button>
          <button onClick={() => dossier && exportDossierJson(dossier)} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            <FileJson className="h-3.5 w-3.5" /> .json
          </button>
          <button onClick={() => dossier && copyText(dossierToPlainText(dossier), 'fiche')} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Copier toute la fiche en texte brut (coller dans un post, un brief, un chat)">
            {copied === 'fiche' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Copier la fiche
          </button>
          <button onClick={handleExportFlowPrompts} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-teal-400/40 bg-teal-500/10 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-teal-200 hover:bg-teal-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors" title="Télécharger les prompts externes (Google Flow T2V/I2V, Extend clip par clip, Midjourney, Flux, Kling, Runway) pour ce personnage">
            <Download className="h-3.5 w-3.5" /> Prompts Flow
          </button>
          {onSendToNotes && (
            <button onClick={saveToNotes} disabled={!dossier} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              <FileSearch className="h-3.5 w-3.5" /> Notes
            </button>
          )}
        </div>
      </div>

      {/* ═══ BARRE DE RECHERCHE ═══ */}
      <div className={`rounded-2xl border p-3 sm:p-4 ${dk('border-cyan-400/20 bg-[#0b1220]', 'border-slate-200 bg-white')}`}>
        <form
          className="flex flex-col sm:flex-row gap-2"
          onSubmit={(e) => { e.preventDefault(); runGenerate(); }}
        >
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cyan-400/70" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nom de la personnalité… ex : Alan Turing, Marie Curie, Winston Churchill, Steve Jobs…"
              aria-label="Nom de la personnalité à analyser"
              className={`w-full rounded-xl border py-3 pl-10 pr-4 text-sm outline-none transition-all placeholder:text-zinc-600 focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-500/20 ${dk('border-white/10 bg-black/50 text-cyan-100', 'border-slate-300 bg-slate-50 text-slate-900')}`}
            />
          </div>
          <button
            type="submit"
            disabled={isGenerating || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-gradient-to-r from-cyan-500 to-teal-500 px-5 py-3 text-sm font-extrabold uppercase tracking-wider text-[#03252b] shadow-lg shadow-cyan-500/25 transition-all hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanEye className="h-4 w-4" />}
            {isGenerating ? 'Analyse…' : 'Générer le dossier'}
          </button>
        </form>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className={`text-[10px] uppercase tracking-widest ${dk('text-zinc-600', 'text-slate-400')}`}>Cibles :</span>
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => { setQuery(s); }} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold text-zinc-400 hover:border-cyan-400/40 hover:text-cyan-300 transition-colors">
              {s}
            </button>
          ))}
        </div>
        {/* Progression / erreur */}
        {isGenerating && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-cyan-300">
            <span className="relative flex h-2.5 w-2.5"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-70" /><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400" /></span>
            {genStep || 'Analyse…'}
          </div>
        )}
        {genError && (
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div><span className="font-bold">Échec du dossier — </span>{genError}</div>
          </div>
        )}
      </div>

      {/* ═══ ONGLETS ═══ */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {([
          { id: 'dossier', label: 'Dossier', icon: BadgeCheck },
          { id: 'video', label: 'Vidéo TikTok / Reels / FB', icon: Clapperboard },
          { id: 'duel', label: 'Duel', icon: SwordsIcon },
          { id: 'launch', label: 'Lancement', icon: Rocket },
          { id: 'library', label: `Personnages (${library.length})`, icon: Users },
          { id: 'api', label: 'Configuration API', icon: KeyRound },
        ] as Array<{ id: DossierView; label: string; icon: React.ElementType }>).map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveView(tab.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-[11px] sm:text-xs font-bold transition-all border ${
                active
                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
                  : dk('border-white/8 bg-white/[0.03] text-zinc-500 hover:text-zinc-200 hover:bg-white/5', 'border-slate-200 bg-slate-100 text-slate-500 hover:text-slate-800')
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {/* ══════════════════════════════════════════════════════════════
          VUE : DOSSIER
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'dossier' && (
        <>
          {!dossier && !isGenerating && (
            <div className={`rounded-2xl border border-dashed p-8 sm:p-12 text-center ${dk('border-cyan-400/25 bg-[#0b1220]/60', 'border-slate-300 bg-slate-50')}`}>
              <ScanEye className="mx-auto h-14 w-14 text-cyan-400/70" strokeWidth={1.2} />
              <h2 className="mt-4 text-xl font-black text-cyan-100">Aucune cible chargée</h2>
              <p className={`mx-auto mt-1.5 max-w-xl text-xs ${dk('text-zinc-500', 'text-slate-500')}`}>
                Entrez un nom dans la barre de recherche. L'unité applique le <strong className="text-cyan-300">protocole d'objectivité absolue</strong> :
                biométrie sourcée, profil ancré dans les actes, cloisonnement juridique strict — aucune flatterie, aucune invention.
              </p>
              <div className="mt-5 grid grid-cols-2 md:grid-cols-4 gap-2 max-w-3xl mx-auto text-left">
                {[
                  { icon: Dna, t: 'Biométrie', d: 'Taille, poids (officiel/estimé), posture' },
                  { icon: Brain, t: 'Psychologie', d: 'Profil dominant → actes concrets' },
                  { icon: Gauge, t: '4 compétences', d: 'Notées /100 avec jauges d’impact' },
                  { icon: Scale, t: 'Juridique', d: 'PROUVÉ / EN COURS / NON PROUVÉ' },
                ].map((c, i) => {
                  const Icon = c.icon;
                  return (
                    <div key={i} className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                      <Icon className="h-4 w-4 text-cyan-400" />
                      <div className="mt-1.5 text-[11px] font-bold text-zinc-200">{c.t}</div>
                      <div className="text-[9px] text-zinc-500 leading-snug">{c.d}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {dossier && (
            <div className="space-y-4">
              {/* ── CARTE SUPÉRIEURE (1 & 2) + PORTRAIT ─────────────────── */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                {/* Portrait biométrique HUD + rotation 3D */}
                <div className="xl:col-span-4 rounded-2xl border border-cyan-400/25 bg-[#0b1220] overflow-hidden relative flex flex-col">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-cyan-400/15">
                    <div className="flex items-center gap-2 text-[9px] font-extrabold uppercase tracking-[0.25em] text-cyan-400">
                      <CircleDot className="h-3 w-3" /> Portrait biométrique · IA
                    </div>
                    <button onClick={regeneratePortrait} disabled={portraitBusy} title="Régénérer le portrait" className="rounded-md p-1.5 text-zinc-500 hover:text-cyan-300 hover:bg-white/5 disabled:opacity-40 transition-colors">
                      {portraitBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  <div className="relative flex-1 min-h-[280px] flex items-center justify-center p-4 [perspective:1200px]">
                    <div
                      className="relative w-44 sm:w-52 aspect-[3/4] transition-transform duration-700 ease-out [transform-style:preserve-3d]"
                      style={{ transform: rotationMeta.transform }}
                    >
                      {portraitUrl ? (
                        <img src={portraitUrl} alt={`Portrait biométrique IA de ${dossier.fullName}`} crossOrigin="anonymous" className="absolute inset-0 h-full w-full rounded-xl object-cover border border-cyan-400/40 shadow-[0_0_40px_rgba(34,211,238,0.22)]" />
                      ) : (
                        <div className="absolute inset-0 rounded-xl border border-cyan-400/25 bg-[#060c18] flex flex-col items-center justify-center gap-2">
                          {portraitBusy
                            ? <Loader2 className="h-8 w-8 animate-spin text-cyan-400" />
                            : <Fingerprint className="h-14 w-14 text-cyan-500/50" strokeWidth={1.1} />}
                          <span className="text-[8px] uppercase tracking-[0.25em] text-cyan-700">{portraitBusy ? 'Scan facial…' : 'Portrait non généré'}</span>
                        </div>
                      )}
                      {/* Grille HUD */}
                      <div className="pointer-events-none absolute inset-0 rounded-xl overflow-hidden">
                        <div className="absolute inset-0 hud-grid" />
                        <div className="absolute left-0 right-0 h-10 hud-scanline" />
                        {[['top-1.5 left-1.5 border-r-0 border-b-0'], ['top-1.5 right-1.5 border-l-0 border-b-0'], ['bottom-1.5 left-1.5 border-r-0 border-t-0'], ['bottom-1.5 right-1.5 border-l-0 border-t-0']].map((c, i) => (
                          <div key={i} className={`absolute h-5 w-5 border-2 border-cyan-400 rounded-sm ${c[0]}`} />
                        ))}
                        <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between font-mono text-[8px] text-cyan-300/90">
                          <span>ID.{Math.abs(hashStr(dossier.fullName)).toString(16).toUpperCase().padStart(8, '0')}</span>
                          <span>{rotationMeta.label} · {rotationMeta.short}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Simulateur de rotation */}
                  <div className="px-3 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {ROTATION.map((r) => (
                          <button key={r.id} onClick={() => { setAutoRotate(false); setRotation(r.id); }} className={`rounded-md px-2 py-1 text-[8px] font-extrabold tracking-widest border transition-colors ${rotation === r.id ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200' : 'border-white/10 text-zinc-500 hover:text-zinc-300'}`}>{r.label}</button>
                        ))}
                      </div>
                      <button onClick={() => setAutoRotate((v) => !v)} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[8px] font-bold border ${autoRotate ? 'border-emerald-400/50 text-emerald-300 bg-emerald-500/10' : 'border-white/10 text-zinc-500'}`} title="Rotation automatique Face → Profil → Arrière → Dessus">
                        <RotateCw className={`h-3 w-3 ${autoRotate ? 'animate-spin [animation-duration:2.5s]' : ''}`} /> AUTO
                      </button>
                    </div>
                    {portraitError && <p className="mt-1.5 text-[9px] leading-snug text-amber-400/90">⚠ {portraitError}</p>}
                    <p className="mt-1.5 text-[8px] text-zinc-600">Reconstruction artistique IA — pas une photographie réelle. Simulateur 3D (rotation caméra, pas de scan volumétrique).</p>
                  </div>
                </div>

                {/* Cartes 1&2 : biométrie + psychologie */}
                <div className="xl:col-span-8 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* 1 — Biométrie */}
                  <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
                    <CardHeader icon={Dna} index="01" title="Biométrie vérifiée" tint="text-cyan-300" />
                    <div className="mt-2.5 space-y-1.5 text-[11px]">
                      <BioRow label="Taille" value={dossier.biometrics.heightCm != null ? `${dossier.biometrics.heightCm} cm` : 'Non mesurée publiquement'} />
                      <BioRow label="Poids" value={dossier.biometrics.weightKg != null ? `${dossier.biometrics.weightKg} kg · ${dossier.biometrics.weightKind}` : `Inconnu · ${dossier.biometrics.weightKind}`} />
                      <BioRow label="Corpulence" value={dossier.biometrics.build} />
                      <BioRow label="Posture" value={dossier.biometrics.posture} />
                      <BioRow label="Signes distinctifs" value={dossier.biometrics.distinctiveSigns} />
                      <BioRow label="Mensuration" value={dossier.biometrics.measurementContext} />
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-[9px] text-zinc-600"><ShieldCheck className="h-3 w-3 text-emerald-400" /> Mensurations marquées « estimé » lorsqu’elles ne sont pas officielles.</div>
                  </div>

                  {/* 2 — Psychologie */}
                  <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
                    <CardHeader icon={Brain} index="02" title="Profil psychologique" tint="text-violet-300" />
                    <div className="mt-2.5">
                      <div className="text-sm font-extrabold text-zinc-100">{dossier.psychology.dominantProfile}</div>
                      <div className="text-[10px] text-violet-300/90 font-semibold">Courant : {dossier.psychology.philosophicalCurrent}</div>
                      <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-400">{dossier.psychology.translationInActs}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {dossier.psychology.temperament.map((t, i) => <span key={`t${i}`} className="rounded bg-violet-500/10 border border-violet-400/20 px-1.5 py-0.5 text-[9px] text-violet-200">{t}</span>)}
                        {dossier.psychology.motivators.map((t, i) => <span key={`m${i}`} className="rounded bg-cyan-500/10 border border-cyan-400/20 px-1.5 py-0.5 text-[9px] text-cyan-200">{t}</span>)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Identité / synthèse */}
              <div className="rounded-2xl border border-white/10 bg-[#0e101a] px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-base sm:text-lg font-black text-zinc-50 leading-tight">{dossier.fullName}</div>
                  <div className="text-[10px] sm:text-[11px] text-cyan-300 font-semibold">{dossier.title}</div>
                </div>
                <p className="text-[11px] leading-snug text-zinc-400 md:max-w-2xl">{dossier.summary}</p>
              </div>

              {/* ── CARTES LATÉRALES (3 & 4) ────────────────────────────── */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* 3 — Compétences */}
                <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
                  <CardHeader icon={Gauge} index="03" title="4 compétences clés /100" tint="text-emerald-300" />
                  <div className="mt-3 space-y-3">
                    {dossier.skills.map((s, i) => (
                      <div key={i}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-bold text-zinc-200">{s.name}</span>
                          <span className="font-mono text-xs font-extrabold text-emerald-300">{s.score}<span className="text-[9px] text-zinc-600">/100</span></span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-white/8 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-cyan-300 transition-all duration-1000" style={{ width: `${s.score}%` }} />
                        </div>
                        <p className="mt-1 text-[9px] leading-snug text-zinc-500">{s.impact}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4 — Forces / failles / accomplissements */}
                <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4 space-y-3">
                  <CardHeader icon={Swords} index="04" title="Forces · Failles · Actes" tint="text-amber-300" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest text-emerald-400"><CheckCircle2 className="h-3 w-3" /> Forces ({dossier.strengths.length}/3)</div>
                      <ul className="mt-1.5 space-y-1">
                        {dossier.strengths.map((s, i) => <li key={i} className="text-[10px] leading-snug text-zinc-300 flex gap-1"><span className="text-emerald-500">▸</span>{s}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest text-amber-400"><ShieldAlert className="h-3 w-3" /> Failles ({dossier.weaknesses.length}/3)</div>
                      <ul className="mt-1.5 space-y-1">
                        {dossier.weaknesses.map((s, i) => <li key={i} className="text-[10px] leading-snug text-zinc-300 flex gap-1"><span className="text-amber-500">▸</span>{s}</li>)}
                      </ul>
                    </div>
                  </div>
                  <div className="border-t border-white/8 pt-2">
                    <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-widest text-cyan-400"><Trophy className="h-3 w-3" /> Accomplissements à impact mesurable</div>
                    <ul className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
                      {dossier.accomplishments.map((a, i) => (
                        <li key={i} className="text-[10px] leading-snug">
                          <span className="text-zinc-200 font-semibold">{a.label}</span>
                          <span className="block font-mono text-[8.5px] text-cyan-400/90">{[a.metric, a.year && `(${a.year})`].filter(Boolean).join(' · ')}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* ── CARTE INFÉRIEURE (5) — CLOISONNEMENT JURIDIQUE ──────── */}
              <div className="rounded-2xl border border-rose-400/20 bg-[#0e101a] p-4">
                <div className="flex items-center justify-between gap-2">
                  <CardHeader icon={Scale} index="05" title="Cloisonnement juridique" tint="text-rose-300" />
                  <span className="hidden md:inline-flex items-center gap-1 text-[8.5px] uppercase tracking-widest text-zinc-600"><Info className="h-3 w-3" /> Non prouvé = conditionnel</span>
                </div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                  <LegalBucket title="[PROUVÉ / CONDAMNÉ]" entries={dossier.legal.proven} tone="proven" />
                  <LegalBucket title="[EN COURS]" entries={dossier.legal.ongoing} tone="ongoing" />
                  <LegalBucket title="[NON PROUVÉ / FORTE SUSPICION]" entries={dossier.legal.unproven} tone="unproven" />
                </div>
              </div>

              {/* ── SCRIPT VOIX OFF (6) ─────────────────────────────────── */}
              <div className="rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-[#0b1626] to-[#0e101a] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardHeader icon={Mic} index="06" title="Script voix off · 50 s" tint="text-cyan-300" />
                  <div className="flex items-center gap-1.5">
                    <span className={`rounded-md px-2 py-1 font-mono text-[9px] font-bold border ${scriptOk ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/40 bg-amber-500/10 text-amber-300'}`}>
                      {words} mots · cible {VOICEOFF_MIN_WORDS}–{VOICEOFF_MAX_WORDS}
                    </span>
                    <button onClick={toggleVoice} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition-colors ${voiceState === 'playing' ? 'border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'}`}>
                      {voiceState === 'loading' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : voiceState === 'playing' ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      {voiceState === 'loading' ? 'Chargement…' : voiceState === 'playing' ? 'Stop' : 'Écouter'}
                    </button>
                    <button onClick={() => copyText(dossier.voiceOff.script, 'script')} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white transition-colors">
                      {copied === 'script' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Copier
                    </button>
                  </div>
                </div>

                {/* Déroulé synchronisé Face → Profil → Arrière → Dessus */}
                <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                  {['FACE', 'PROFIL', 'ARRIÈRE', 'DESSUS'].map((label, i) => (
                    <div key={label} className="rounded-lg border border-cyan-400/20 bg-cyan-950/20 p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-extrabold tracking-[0.2em] text-cyan-300">{label}</span>
                        <span className="font-mono text-[8px] text-zinc-600">{BEAT_TIMES[i]}</span>
                      </div>
                      <p className="mt-1 text-[9px] leading-snug text-zinc-400">{scriptBeats[i]}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-zinc-200 border-l-2 border-cyan-500/40 pl-3 italic">« {dossier.voiceOff.script} »</p>
                <p className="mt-2 text-[8.5px] text-zinc-600">Généré par {dossier.generatedBy} · {new Date(dossier.generatedAt).toLocaleString('fr-FR')} · Protocole d'objectivité : {dossier.objectivityNote}</p>
              </div>
            </div>
          )}
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════
          VUE : VIDÉO SOCIALE
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'video' && (
        <VideoPanel
          dossier={dossier}
          portraitUrl={portraitUrl}
          slots={slots}
          agnesKey={agnesKey}
          minimaxKey={minimaxKey}
          openrouterKey={openrouterKey}
          socialTarget={socialTarget}
          setSocialTarget={setSocialTarget}
          usePortraitRef={usePortraitRef}
          setUsePortraitRef={setUsePortraitRef}
          customRefImage={customRefImage}
          useCustomReference={useCustomReference}
          refImageBusy={refImageBusy}
          onPickReferenceImage={handlePickReferenceImage}
          onClearReferenceImage={clearCustomRefImage}
          onUseCustomReferenceChange={setUseCustomReference}
          videoPrompt={videoPrompt}
          setVideoPrompt={setVideoPrompt}
          videoBusy={videoBusy}
          videoError={videoError}
          videoUrl={videoUrl}
          videoTaskId={videoTaskId}
          videoStatus={videoStatus}
          sessionClips={sessionClips}
          onGenerate={generateVideo}
          onGoToDossier={() => setActiveView('dossier')}
          onVideoSecondsChange={(seconds) => patchSlots('video', { seconds })}
          targetSpecLabel={targetSpec.label}
          aspectRatio={targetSpec.aspectRatio}
          telemetryHud={telemetryHud}
          onTelemetryHudChange={setTelemetryHud}
          autoDuration={autoDuration}
          onAutoDurationChange={setAutoDuration}
          autoSeconds={autoSeconds}
          effectiveSeconds={effectiveSeconds}
        />
      )}

      {/* ══════════════════════════════════════════════════════════════
          VUE : DUEL (comparaison documentaire — aucun gagnant désigné)
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'duel' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-fuchsia-400/25 bg-[#140b1c] p-4">
            <div className="flex items-center gap-2">
              <SwordsIcon className="h-5 w-5 text-fuchsia-300" />
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-widest text-fuchsia-200">Duel — comparaison documentaire</h2>
                <p className="text-[10px] text-zinc-500">Deux fiches complètes générées via votre moteur texte (coût habituel des deux analyses), mises côte à côte + script voix off 50 s alterné. <strong className="text-fuchsia-300/90">Aucun gagnant désigné</strong> — le Duel expose, il ne tranche pas. Les deux dossiers sont archivés dans la bibliothèque.</p>
              </div>
            </div>
            <form className="mt-3 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto] gap-2 items-center" onSubmit={(e) => { e.preventDefault(); void runDuel(); }}>
              <input
                value={duelNameA}
                onChange={(e) => setDuelNameA(e.target.value)}
                list="duel-library-a"
                placeholder="Sujet A — ex : Steve Jobs"
                aria-label="Sujet A du duel"
                className="w-full rounded-xl border border-fuchsia-400/30 bg-black/50 px-3 py-2.5 text-sm text-fuchsia-100 outline-none focus:border-fuchsia-400/60"
              />
              <datalist id="duel-library-a">{library.map((e) => <option key={`a-${e.id}`} value={e.name} />)}</datalist>
              <span className="text-center text-sm font-black tracking-widest text-fuchsia-400">VS</span>
              <input
                value={duelNameB}
                onChange={(e) => setDuelNameB(e.target.value)}
                list="duel-library-b"
                placeholder="Sujet B — ex : Bill Gates"
                aria-label="Sujet B du duel"
                className="w-full rounded-xl border border-fuchsia-400/30 bg-black/50 px-3 py-2.5 text-sm text-fuchsia-100 outline-none focus:border-fuchsia-400/60"
              />
              <datalist id="duel-library-b">{library.map((e) => <option key={`b-${e.id}`} value={e.name} />)}</datalist>
              <button
                type="submit"
                disabled={duelBusy || !duelNameA.trim() || !duelNameB.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-fuchsia-400/50 bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-white transition-all hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {duelBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SwordsIcon className="h-4 w-4" />}
                {duelBusy ? 'Analyse…' : 'Générer le duel'}
              </button>
            </form>
            {duelError && (
              <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[10px] leading-snug text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{duelError}</span>
              </div>
            )}
          </div>

          {(duelA || duelB) && (
            <>
              {/* Comparatif côte à côte */}
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
                <DuelCompareCard dossier={duelA} side="A" />
                <div className="flex lg:flex-col items-center justify-center gap-2 py-1">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-fuchsia-400/50 bg-fuchsia-500/15 font-mono text-xs font-black text-fuchsia-300">VS</div>
                  {duelA && duelB && (
                    <div className="text-center font-mono text-[9px] text-zinc-600">
                      MOY. {avgSkillScore(duelA)}<br />vs<br />{avgSkillScore(duelB)}
                    </div>
                  )}
                </div>
                <DuelCompareCard dossier={duelB} side="B" />
              </div>

              {/* Script Duel */}
              {(duelA && duelB) && (
                <div className="rounded-2xl border border-fuchsia-400/25 bg-gradient-to-br from-[#170b21] to-[#0e101a] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Mic className="h-4 w-4 text-fuchsia-300" />
                      <span className="text-[11px] font-extrabold uppercase tracking-widest text-fuchsia-200">Script Duel · 50 s</span>
                      {duelScriptWords != null && (
                        <span className={`rounded-md border px-2 py-0.5 font-mono text-[9px] font-bold ${duelScriptWords >= 115 && duelScriptWords <= 130 ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300' : 'border-amber-400/40 bg-amber-500/10 text-amber-300'}`}>{duelScriptWords} mots</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={toggleDuelVoice} disabled={!duelScript} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition-colors disabled:opacity-40 ${duelVoiceState === 'playing' ? 'border-rose-400/50 bg-rose-500/15 text-rose-200' : 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200 hover:bg-fuchsia-500/25'}`}>
                        {duelVoiceState === 'loading' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : duelVoiceState === 'playing' ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {duelVoiceState === 'loading' ? 'Chargement…' : duelVoiceState === 'playing' ? 'Stop' : 'Écouter'}
                      </button>
                      <button onClick={() => duelScript && copyText(duelScript, 'duel-script')} disabled={!duelScript} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white transition-colors disabled:opacity-40">
                        {copied === 'duel-script' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Script
                      </button>
                    </div>
                  </div>
                  {duelScript
                    ? <p className="mt-3 text-[11px] leading-relaxed text-zinc-200 border-l-2 border-fuchsia-500/40 pl-3 italic">« {duelScript} »</p>
                    : <p className="mt-3 text-[10px] text-zinc-500">Script indisponible (moteur texte en échec ou en cours) — les deux fiches ci-dessus restent exploitables.</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <button onClick={exportDuelMarkdown} className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/10 px-2.5 py-1.5 text-[10px] font-bold text-fuchsia-200 hover:bg-fuchsia-500/20"><FileText className="h-3.5 w-3.5" /> .md</button>
                    <button onClick={exportDuelJson} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white"><FileJson className="h-3.5 w-3.5" /> .json</button>
                    <button onClick={() => copyText(duelPlain, 'duel-plain')} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white">
                      {copied === 'duel-plain' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Copier le duel
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          VUE : LANCEMENT (playbook du compte — local & manuel)
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'launch' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/5 p-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Rocket className="h-5 w-5 text-emerald-300" />
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-widest text-emerald-200">Lancement — playbook du compte</h2>
                  <p className="text-[10px] text-zinc-500">Batching de 10 vidéos, rythme 1/jour 18h–20h, hashtags par plateforme, rétention suivie à la main. <strong>Aucune donnée envoyée aux réseaux</strong> — tout est stocké localement sur cette machine.</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button onClick={copyLaunchCalendar} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white">
                  {copied === 'launch-calendar' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Calendrier
                </button>
                <button onClick={exportLaunchMd} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/20"><FileText className="h-3.5 w-3.5" /> .md</button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Compte
                <input value={launch.handle} onChange={(e) => patchLaunch((p) => ({ ...p, handle: e.target.value }))} placeholder="@NomDuCompte" className="mt-1 block w-40 rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-[11px] text-emerald-100 outline-none focus:border-emerald-400/60" />
              </label>
              <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Départ
                <input type="date" value={launch.startDate} onChange={(e) => patchLaunch((p) => ({ ...p, startDate: e.target.value }))} className="mt-1 block rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-[11px] text-emerald-100 outline-none focus:border-emerald-400/60" />
              </label>
              <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Heure
                <input type="time" value={launch.time} onChange={(e) => patchLaunch((p) => ({ ...p, time: e.target.value }))} className="mt-1 block rounded-lg border border-white/10 bg-black/50 px-2.5 py-2 text-[11px] text-emerald-100 outline-none focus:border-emerald-400/60" />
              </label>
              <fieldset className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Plateformes
                <div className="mt-1 flex flex-wrap items-center gap-2 normal-case tracking-normal">
                  {([['tiktok', 'TikTok'], ['reels', 'Reels'], ['shorts', 'Shorts'], ['facebook', 'Facebook']] as Array<[LaunchPlatform, string]>).map(([id, label]) => (
                    <label key={id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[10px] font-semibold text-zinc-300 hover:border-emerald-400/40">
                      <input type="checkbox" checked={launch.platforms[id]} onChange={(e) => patchLaunch((p) => ({ ...p, platforms: { ...p.platforms, [id]: e.target.checked } }))} className="accent-emerald-500" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </div>

          {/* File des vidéos */}
          <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 flex items-center gap-2"><Clapperboard className="h-4 w-4 text-emerald-400" /> File des vidéos ({launch.posts.length})</h3>
              <button onClick={addPost} disabled={launch.posts.length >= MAX_LAUNCH_POSTS} className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-1.5 text-[9px] font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> Sujet</button>
            </div>
            <ul className="mt-2 space-y-1.5">
              {launch.posts.map((post, i) => {
                const tags = suggestHashtags(post.subject, launchPlatforms);
                return (
                  <li key={post.id} className="rounded-xl border border-white/8 bg-white/[0.03] px-2 py-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="w-6 shrink-0 text-center font-mono text-[10px] font-bold text-zinc-600">{String(i + 1).padStart(2, '0')}</span>
                      <input
                        value={post.subject}
                        onChange={(e) => updatePost(post.id, { subject: e.target.value })}
                        placeholder="Nom de la personnalité…"
                        aria-label={`Sujet de la vidéo ${i + 1}`}
                        className="min-w-0 flex-1 basis-36 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-[11px] font-semibold text-zinc-100 outline-none transition-colors focus:border-emerald-400/40 focus:bg-black/40"
                      />
                      <button
                        onClick={() => cyclePostStatus(post.id)}
                        className={`shrink-0 rounded-lg border px-2 py-1.5 text-[8px] font-extrabold uppercase tracking-wider transition-colors ${STATUS_TONE[post.status]}`}
                        title="Cliquer pour avancer le statut (À générer → Fiche → Vidéo → Programmée → Publiée)"
                      >{STATUS_LABEL[post.status]}</button>
                      <button onClick={() => genFromLaunch(post.subject)} className="shrink-0 rounded-lg border border-cyan-400/40 bg-cyan-500/10 p-1.5 text-cyan-300 hover:bg-cyan-500/20" title="Générer la fiche de ce sujet"><ScanEye className="h-4 w-4" /></button>
                      <button onClick={() => removePost(post.id)} className="shrink-0 rounded-lg border border-white/10 p-1.5 text-zinc-500 hover:text-rose-300 hover:border-rose-500/40" title="Retirer ce sujet"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    {tags.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 pl-8">
                        {tags.map((t) => <span key={t} className="rounded bg-emerald-500/8 border border-emerald-400/20 px-1.5 py-0.5 text-[8px] font-semibold text-emerald-300/90">{t}</span>)}
                        <button onClick={() => copyText(tags.join(' '), `tags-${post.id}`)} className="ml-1 inline-flex items-center gap-1 text-[8px] font-bold text-zinc-500 hover:text-emerald-300">
                          {copied === `tags-${post.id}` ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />} copier
                        </button>
                      </div>
                    )}
                    {post.status === 'publiee' && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-8 text-[8.5px] text-zinc-500">
                        <label className="inline-flex items-center gap-1">vues <input type="number" min={0} value={post.views ?? ''} onChange={(e) => updatePost(post.id, { views: e.target.value === '' ? null : Number(e.target.value) })} className="w-20 rounded border border-white/10 bg-black/50 px-1.5 py-1 text-[9px] text-zinc-200 outline-none focus:border-emerald-400/50" /></label>
                        <label className="inline-flex items-center gap-1">rétention % <input type="number" min={0} max={100} value={post.retention ?? ''} onChange={(e) => updatePost(post.id, { retention: e.target.value === '' ? null : Number(e.target.value) })} className="w-14 rounded border border-white/10 bg-black/50 px-1.5 py-1 text-[9px] text-zinc-200 outline-none focus:border-emerald-400/50" /></label>
                        <label className="inline-flex items-center gap-1">comments <input type="number" min={0} value={post.comments ?? ''} onChange={(e) => updatePost(post.id, { comments: e.target.value === '' ? null : Number(e.target.value) })} className="w-16 rounded border border-white/10 bg-black/50 px-1.5 py-1 text-[9px] text-zinc-200 outline-none focus:border-emerald-400/50" /></label>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Calendrier + moyennes */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-3 rounded-2xl border border-white/10 bg-[#0e101a] p-4">
              <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400 flex items-center gap-2"><Globe className="h-4 w-4 text-emerald-400" /> Calendrier éditorial</h3>
              <ol className="mt-2 divide-y divide-white/5 text-[10.5px]">
                {schedule.map((row) => (
                  <li key={row.index} className="flex items-center gap-2 py-1.5">
                    <span className="w-6 shrink-0 font-mono text-[9px] text-zinc-600">{String(row.index).padStart(2, '0')}</span>
                    <span className="w-44 shrink-0 capitalize text-zinc-400">{row.label}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-zinc-200">{row.subject || '—'}</span>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-wider ${STATUS_TONE[row.status]}`}>{STATUS_LABEL[row.status]}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="lg:col-span-2 space-y-3">
              <div className="rounded-2xl border border-emerald-400/20 bg-[#0b1611] p-4">
                <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">Moyennes (vidéos publiées)</h3>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-white/8 bg-black/30 p-2"><div className="font-mono text-base font-black text-emerald-300">{launchAvg.views ?? '—'}</div><div className="text-[7.5px] uppercase tracking-wider text-zinc-500">vues / vidéo</div></div>
                  <div className="rounded-lg border border-white/8 bg-black/30 p-2"><div className="font-mono text-base font-black text-emerald-300">{launchAvg.retention != null ? `${launchAvg.retention}%` : '—'}</div><div className="text-[7.5px] uppercase tracking-wider text-zinc-500">rétention moy.</div></div>
                  <div className="rounded-lg border border-white/8 bg-black/30 p-2"><div className="font-mono text-base font-black text-emerald-300">{launchAvg.comments ?? '—'}</div><div className="text-[7.5px] uppercase tracking-wider text-zinc-500">commentaires</div></div>
                </div>
                <p className="mt-2 text-[9px] leading-snug text-emerald-200/80">{launchAdvice}</p>
                <p className="mt-1 text-[8px] text-zinc-600">{launchAvg.published} publiée(s) sur {launch.posts.length} programmées. Saisie manuelle — Nexus ne lit pas les statistiques de vos réseaux.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
                <h3 className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400">Conseils du playbook</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-[9px] leading-snug text-zinc-400">
                  {LAUNCH_ADVICE.map((advice, i) => <li key={i}>{advice}</li>)}
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          VUE : BIBLIOTHÈQUE DE PERSONNAGES
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'library' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-widest text-zinc-300 flex items-center gap-2"><LibraryBig className="h-4 w-4 text-cyan-400" /> Bibliothèque de personnages</h2>
              <p className="text-[10px] text-zinc-500">{library.length}/60 fiches conservées localement sur cette machine — portrait, titre, date d’analyse et clips générés.</p>
            </div>
            {library.length > 0 && (
              <button onClick={() => { setLibrary([]); saveLibrary([]); showToast('Bibliothèque vidée'); }} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20 transition-colors">Tout effacer</button>
            )}
          </div>
          {library.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center">
              <Users className="mx-auto h-10 w-10 text-zinc-700" />
              <p className="mt-3 text-xs text-zinc-500">Aucun personnage analysé pour l’instant.<br />Générez un premier dossier : il sera archivé ici automatiquement.</p>
              <button onClick={() => setActiveView('dossier')} className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-4 py-2 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25"><Plus className="h-4 w-4" /> Nouvelle analyse</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {library.map((entry) => (
                <div key={entry.id} className="group rounded-2xl border border-white/10 bg-[#0e101a] overflow-hidden hover:border-cyan-400/40 transition-all">
                  <div className="relative h-40 bg-[#060a14]">
                    {entry.portraitUrl ? (
                      <img src={entry.portraitUrl} alt={entry.name} loading="lazy" className="h-full w-full object-cover object-top opacity-90 group-hover:opacity-100 transition-opacity" onError={(e) => { (e.target as HTMLImageElement).style.opacity = '0'; }} />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-4xl font-black text-cyan-800">{initialsOf(entry.name)}</div>
                    )}
                    <div className="absolute top-2 right-2 rounded bg-black/70 backdrop-blur px-1.5 py-0.5 text-[8px] font-mono text-cyan-300 border border-cyan-400/30">{entry.clips} clip{entry.clips > 1 ? 's' : ''}</div>
                    {entry.example && (
                      <div className="absolute top-2 left-2 rounded bg-violet-950/80 backdrop-blur px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-widest text-violet-300 border border-violet-400/50" title="Fiche d’exemple pré-validée — vous pouvez la supprimer">Exemple</div>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="text-xs font-extrabold text-zinc-100 truncate" title={entry.name}>{entry.name}</div>
                    <div className="text-[9px] text-cyan-400/80 truncate" title={entry.title}>{entry.title}</div>
                    <div className="mt-1 text-[8.5px] font-mono text-zinc-600">{new Date(entry.createdAt).toLocaleDateString('fr-FR')} · {new Date(entry.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button onClick={() => loadFromLibrary(entry)} className="flex-1 rounded-lg border border-cyan-400/40 bg-cyan-500/10 px-2 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20 transition-colors inline-flex items-center justify-center gap-1"><ArrowRight className="h-3 w-3" /> Reconsulter</button>
                      <button onClick={() => deleteFromLibrary(entry.id)} className="rounded-lg border border-white/10 p-1.5 text-zinc-500 hover:text-rose-300 hover:border-rose-500/40 transition-colors" title="Supprimer de la bibliothèque"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          VUE : CONFIGURATION API (EMPLACEMENTS PAR MODÈLE)
      ══════════════════════════════════════════════════════════════ */}
      {activeView === 'api' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-cyan-400/25 bg-[#0b1220] p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-widest text-cyan-300 flex items-center gap-2"><KeyRound className="h-4 w-4" /> Emplacements API — chaque besoin, son modèle</h2>
              <p className="text-[10px] text-zinc-500 mt-0.5 max-w-2xl">Chaque capacité de l’unité passe par un slot explicite ci-dessous. Les clés sont lues depuis le <strong>Coffre</strong> (aucune clé en dur) ; sans clé, la chaîne gratuite du serveur ou le repli navigateur prennent le relais quand ils existent.</p>
            </div>
            <button onClick={() => { persistSlots({ ...DEFAULT_API_SLOTS }); showToast('Emplacements restaurés par défaut'); }} className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[10px] font-bold text-zinc-400 hover:text-white transition-colors">Réinitialiser les défauts</button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* ── SLOT 1 : TEXTE ─────────────────────────────────────── */}
            <SlotCard
              icon={FileSearch} index="A" title="Analyse & rédaction du dossier" subtitle="Texte · /api via orchestrateur"
              status={slots.text.engine === 'auto' ? (hasVaultKey('agnes', 'gemini', 'groq', 'openrouter') ? 'ok' : 'free') : (hasVaultKey(...engineProviders(slots.text.engine)) ? 'ok' : 'warn')}
              statusText={slots.text.engine === 'auto' ? (hasVaultKey('agnes', 'gemini', 'groq', 'openrouter') ? 'Coffre détecté' : 'Chaîne gratuite / serveur') : (hasVaultKey(...engineProviders(slots.text.engine)) ? 'Clé dans le Coffre' : 'Clé absente')}
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Moteur
                  <select value={slots.text.engine} onChange={(e) => { const engine = e.target.value as DossierApiSlots['text']['engine']; patchSlots('text', { engine, model: TEXT_MODEL_PRESETS[engine][0] }); }} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                    <option value="auto">Auto (cascade)</option>
                    <option value="agnes">Agnes</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="groq">Groq</option>
                    <option value="openrouter">OpenRouter</option>
                  </select>
                </label>
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Modèle
                  <select value={TEXT_MODEL_PRESETS[slots.text.engine].includes(slots.text.model) ? slots.text.model : '__custom'} onChange={(e) => { if (e.target.value !== '__custom') patchSlots('text', { model: e.target.value }); }} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                    {TEXT_MODEL_PRESETS[slots.text.engine].map((m) => <option key={m} value={m}>{m}</option>)}
                    {!TEXT_MODEL_PRESETS[slots.text.engine].includes(slots.text.model) && <option value="__custom">{slots.text.model} (personnalisé)</option>}
                  </select>
                </label>
              </div>
              <label className="mt-2 block text-[9px] font-bold uppercase tracking-widest text-zinc-500">Modèle personnalisé
                <input value={slots.text.model} onChange={(e) => patchSlots('text', { model: e.target.value })} spellCheck={false} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 font-mono text-[10px] text-cyan-200 outline-none focus:border-cyan-400/60" placeholder="ex : agnes/agnes-3.0-flash" />
              </label>
              <label className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-2 cursor-pointer">
                <span className="text-[10px] text-zinc-400 flex items-center gap-1.5"><Globe className="h-3.5 w-3.5 text-zinc-500" /> Recherche web temps réel (vérification des faits)</span>
                <input type="checkbox" checked={slots.text.webSearch} onChange={(e) => patchSlots('text', { webSearch: e.target.checked })} className="h-4 w-4 accent-cyan-500" />
              </label>
              <SlotTestRow state={slotTest.text} onTest={testTextSlot} label="Tester la clé (1 micro-appel)" />
            </SlotCard>

            {/* ── SLOT 2 : PORTRAIT (IMAGE) ──────────────────────────── */}
            <SlotCard
              icon={ImageIcon} index="B" title="Portrait biométrique" subtitle="Image · /api/media/generate-image"
              status={slots.image.engine === 'auto' ? (hasVaultKey('agnes', 'gemini', 'google', 'cloudflare', 'openrouter') ? 'ok' : 'free') : hasVaultKey(...engineProviders(slots.image.engine)) ? 'ok' : 'warn'}
              statusText={slots.image.engine === 'auto' ? 'Cascade gratuite du serveur' : hasVaultKey(...engineProviders(slots.image.engine)) ? 'Clé dans le Coffre' : 'Clé absente — échec probable'}
            >
              <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Moteur d’image
                <select value={slots.image.engine} onChange={(e) => { const engine = e.target.value as DossierApiSlots['image']['engine']; patchSlots('image', { engine, model: IMAGE_MODEL_PRESETS[engine][0]?.id ?? '' }); }} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                  {IMAGE_ENGINE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
              <p className="mt-1.5 text-[9px] text-zinc-600 leading-snug">{IMAGE_ENGINE_OPTIONS.find((o) => o.id === slots.image.engine)?.note}</p>
              {imagePresets.length === 0 ? (
                <p className="mt-2 rounded-lg border border-sky-400/20 bg-sky-500/5 px-2.5 py-2 text-[9px] leading-snug text-sky-300/90">Chaîne serveur (aucun modèle à saisir) : Agnes 2.0 → 2.1 → Cloudflare FLUX → Gemini image ; OpenRouter en payant en dernier, uniquement si vos plafonds l’autorisent.</p>
              ) : (
                <>
                  <label className="mt-2 block text-[9px] font-bold uppercase tracking-widest text-zinc-500">Modèle image compatible
                    <select value={imageModelIsPreset ? slots.image.model : '__custom'} onChange={(e) => { if (e.target.value !== '__custom') patchSlots('image', { model: e.target.value }); }} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                      {imagePresets.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                      {!imageModelIsPreset && <option value="__custom">{slots.image.model || '(personnalisé)'} — personnalisé</option>}
                    </select>
                  </label>
                  <p className="mt-1 text-[8.5px] text-zinc-600">{imagePresets.find((m) => m.id === slots.image.model)?.note ?? 'Modèle saisi librement — doit exister chez le fournisseur.'}</p>
                  {!imageModelIsPreset && (
                    <input value={slots.image.model} onChange={(e) => patchSlots('image', { model: e.target.value })} spellCheck={false} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 font-mono text-[10px] text-cyan-200 outline-none focus:border-cyan-400/60" placeholder={imagePresets[0].id} />
                  )}
                </>
              )}
              <SlotTestRow state={slotTest.image} onTest={testImageSlot} label="Tester le moteur (1 image de test)" />
            </SlotCard>

            {/* ── SLOT 3 : VIDÉO SOCIALE ─────────────────────────────── */}
            <SlotCard
              icon={Clapperboard} index="C" title="Vidéo TikTok / Reels / FB" subtitle="Vidéo · /api/media/generate-video · /api/media/openrouter-video"
              status={videoPaid ? 'warn' : 'free'}
              statusText={videoPaid ? `Modèle payant (${videoPriceLabel}) — devis + confirmation requis` : 'Modèle gratuit — 0 €'}
            >
              <label className="block text-[9px] font-bold uppercase tracking-widest text-zinc-500">Modèle vidéo compatible (catalogue serveur)
                <select
                  value={selectedVideoTariff?.id ?? 'agnes:agnes-video-2.5-flash'}
                  onChange={(e) => {
                    const t = videoCatalog.find((x) => x.id === e.target.value);
                    if (!t) return;
                    if (t.provider === 'agnes') patchSlots('video', { engine: 'agnes-video', model: t.model });
                    else if (t.provider === 'minimax') patchSlots('video', { engine: 'minimax-video', model: t.model });
                    else if (t.provider === 'gemini') patchSlots('video', { engine: 'gemini-omni', model: t.model });
                    else patchSlots('video', { engine: 'openrouter-video', model: t.model });
                  }}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60"
                >
                  {videoCatalog.map((t) => (
                    <option key={t.id} value={t.id}>{t.free ? '🆓' : '💳'} {t.label}{t.free ? ' — Gratuit' : ` — ≈ ${t.defaultEur.toFixed(2).replace('.', ',')} €`}</option>
                  ))}
                </select>
              </label>
              <p className="mt-1.5 text-[9px] text-zinc-600 leading-snug">
                {videoPaid
                  ? `Payant — ${videoPriceLabel} au lancement : devis + votre confirmation (plafonds journée/génération) sont exigés à chaque rendu. 720P · 4–6 s · ${slots.video.aspectRatio}.`
                  : `Gratuit — aucune dépense. 720P · 4–6 s (serveur : 4–12 s) · ${slots.video.aspectRatio}.`}
              </p>
              {slots.video.engine === 'agnes-video' && (
                <label className="mt-2 block text-[9px] font-bold uppercase tracking-widest text-zinc-500">Modèle personnalisé Agnes (autre identifiant exposé par votre compte)
                  <input value={slots.video.model} onChange={(e) => patchSlots('video', { model: e.target.value })} spellCheck={false} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 font-mono text-[10px] text-cyan-200 outline-none focus:border-cyan-400/60" placeholder="agnes-video-2.5-flash" />
                </label>
              )}
              {slots.video.engine === 'openrouter-video' && (
                <p className="mt-1.5 rounded-lg border border-violet-400/20 bg-violet-500/5 px-2.5 py-2 text-[9px] leading-snug text-violet-300/90">Rendu par OpenRouter avec <strong>votre clé OpenRouter</strong> (Coffre). Texte → vidéo uniquement (pas de référence portrait). Le clip est récupéré via le proxy signé du serveur — jamais l’URL fournisseur brute.</p>
              )}
              <SlotTestRow state={slotTest.video} onTest={() => setSlotTestState('video', videoSlotTestMessage)} label="Vérifier la clé (aucun appel facturé)" />
            </SlotCard>

            {/* ── SLOT 4 : VOIX OFF (TTS) ────────────────────────────── */}
            <SlotCard
              icon={Volume2} index="D" title="Voix off holographique" subtitle="TTS · /api/gemini/tts → repli navigateur"
              status={slots.voice.engine === 'browser' ? 'free' : hasVaultKey('gemini', 'google') ? 'ok' : 'free'}
              statusText={slots.voice.engine === 'browser' ? 'Voix du navigateur (gratuite)' : hasVaultKey('gemini', 'google') ? 'Clé Gemini dans le Coffre' : 'Sans clé → repli navigateur'}
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Moteur
                  <select value={slots.voice.engine} onChange={(e) => patchSlots('voice', { engine: e.target.value as DossierApiSlots['voice']['engine'] })} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                    <option value="auto">Auto (Gemini → navigateur)</option>
                    <option value="browser">Navigateur uniquement</option>
                  </select>
                </label>
                <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Langue
                  <select value={slots.voice.languageCode} onChange={(e) => patchSlots('voice', { languageCode: e.target.value })} className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-2 py-2 text-[11px] text-zinc-100 outline-none focus:border-cyan-400/60">
                    <option value="fr-FR">Français (FR)</option>
                    <option value="fr-CA">Français (CA)</option>
                    <option value="en-US">Anglais (US)</option>
                    <option value="en-GB">Anglais (GB)</option>
                  </select>
                </label>
              </div>
              <div className="mt-2">
                <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Voix pré-intégrée</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {GEMINI_TTS_VOICES.map((v) => (
                    <button key={v.id} onClick={() => patchSlots('voice', { voiceName: v.id })} title={v.label} className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${slots.voice.voiceName === v.id ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200' : 'border-white/10 text-zinc-500 hover:text-zinc-300'}`}>{v.id}</button>
                  ))}
                </div>
              </div>
              <SlotTestRow state={slotTest.voice} onTest={testVoiceSlot} label="Tester la voix (1 lecture)" />
            </SlotCard>
          </div>

          {/* ── SLOT 5 : EXPORTS / STOCKAGE (passif) ─────────────────── */}
          <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-emerald-400/30 bg-emerald-500/10"><Download className="h-5 w-5 text-emerald-300" /></div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-extrabold text-zinc-100">Exports &amp; bibliothèque — locaux, sans modèle</div>
              <p className="text-[9.5px] text-zinc-500 leading-snug">PNG 1200×1600 (html2canvas) · PDF via impression système (boîte « Enregistrer au format PDF ») · Markdown · JSON structuré. Bibliothèque de personnages et emplacements API : localStorage de votre machine, rien n’est envoyé.</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[8px] font-mono text-emerald-300">PNG</span>
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[8px] font-mono text-emerald-300">PDF</span>
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[8px] font-mono text-emerald-300">.MD</span>
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[8px] font-mono text-emerald-300">.JSON</span>
            </div>
          </div>
        </div>
      )}

      {/* ═══ PLANCHE D'EXPORT (hors écran, PNG + impression) ═══ */}
      {dossier && (
        <div aria-hidden style={{ position: 'fixed', left: -20000, top: 0, width: 1200, zIndex: -1 }}>
          <DossierExportSheet dossier={dossier} portraitUrl={portraitUrl} />
        </div>
      )}

      {/* ═══ TOAST ═══ */}
      {toast && (
        <div className="fixed bottom-20 sm:bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-cyan-400/40 bg-[#0b1220]/95 px-4 py-2 text-[11px] font-semibold text-cyan-200 shadow-2xl backdrop-blur">{toast}</div>
      )}

      {/* ═══ CSS : grille HUD, scanline, impression ═══ */}
      <style>{`
        .hud-grid {
          background-image:
            linear-gradient(rgba(34,211,238,0.12) 1px, transparent 1px),
            linear-gradient(90deg, rgba(34,211,238,0.12) 1px, transparent 1px);
          background-size: 22px 22px;
        }
        @keyframes hudScan { 0% { top: -15%; opacity: 0 } 12% { opacity: 1 } 88% { opacity: 1 } 100% { top: 110%; opacity: 0 } }
        .hud-scanline { position: absolute; left: 0; height: 40px; background: linear-gradient(180deg, transparent, rgba(103,232,249,0.5) 45%, rgba(103,232,249,0.9) 50%, rgba(103,232,249,0.5) 55%, transparent); animation: hudScan 2.8s linear infinite; }
        @media print {
          @page { size: A4 portrait; margin: 6mm; }
          body * { visibility: hidden !important; }
          #dossier-export-sheet, #dossier-export-sheet * { visibility: visible !important; }
          #dossier-export-sheet { position: fixed !important; left: 0 !important; top: 0 !important; transform: scale(0.58); transform-origin: top left; }
        }
      `}</style>
    </div>
  );
};

/* ══════════════════════════════════════════════════════════════════════
   SOUS-COMPOSANTS
════════════════════════════════════════════════════════════════════════ */

const CardHeader: React.FC<{ icon: React.ElementType; index: string; title: string; tint?: string }> = ({ icon: Icon, index, title, tint = 'text-cyan-300' }) => (
  <div className="flex items-center gap-2">
    <div className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/5">
      <Icon className={`h-4 w-4 ${tint}`} />
    </div>
    <div>
      <div className="font-mono text-[8px] uppercase tracking-[0.3em] text-zinc-600">CARTE {index}</div>
      <h3 className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.18em] ${tint}`}>{title}</h3>
    </div>
  </div>
);

const BioRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-start gap-2 border-b border-white/5 pb-1.5">
    <span className="w-28 shrink-0 pt-0.5 text-[8.5px] font-bold uppercase tracking-wider text-zinc-600">{label}</span>
    <span className="text-[10px] leading-snug text-zinc-200">{value}</span>
  </div>
);

const LEGAL_TONES = {
  proven: { border: 'border-emerald-500/35', bg: 'bg-emerald-500/5', text: 'text-emerald-300', dot: 'bg-emerald-400', empty: 'Aucun fait juridiquement établi.' },
  ongoing: { border: 'border-amber-500/35', bg: 'bg-amber-500/5', text: 'text-amber-300', dot: 'bg-amber-400', empty: 'Aucune procédure en cours connue.' },
  unproven: { border: 'border-rose-500/35', bg: 'bg-rose-500/5', text: 'text-rose-300', dot: 'bg-rose-400', empty: 'Aucune allégation non établie.' },
} as const;

const LegalBucket: React.FC<{ title: string; entries: DossierData['legal']['proven']; tone: keyof typeof LEGAL_TONES }> = ({ title, entries, tone }) => {
  const t = LEGAL_TONES[tone];
  return (
    <div className={`rounded-xl border ${t.border} ${t.bg} p-3 min-h-[120px]`}>
      <div className={`flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.18em] ${t.text}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} />{title}
      </div>
      <div className="mt-2 space-y-2">
        {entries.length === 0 && <p className="text-[9.5px] italic text-zinc-600">{t.empty}</p>}
        {entries.map((e, i) => (
          <div key={i}>
            <div className="text-[10px] font-bold leading-snug text-zinc-200">{e.title}</div>
            <div className="text-[8.5px] leading-snug text-zinc-500">{e.detail}</div>
            {e.nuance && <div className="text-[8.5px] leading-snug text-zinc-600 italic">↳ {e.nuance}</div>}
          </div>
        ))}
      </div>
    </div>
  );
};

const engineProviders = (engine: string): string[] => {
  switch (engine) {
    case 'agnes': return ['agnes'];
    case 'gemini': return ['gemini', 'google'];
    case 'groq': return ['groq'];
    case 'openrouter': return ['openrouter'];
    case 'banana': return ['gemini', 'google'];
    case 'krea': return ['krea'];
    case 'minimax': return ['minimax'];
    default: return [];
  }
};

const SlotCard: React.FC<{
  icon: React.ElementType; index: string; title: string; subtitle: string;
  status: 'ok' | 'warn' | 'free'; statusText: string; children: React.ReactNode;
}> = ({ icon: Icon, index, title, subtitle, status, statusText, children }) => {
  const tone = status === 'ok'
    ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
    : status === 'warn'
      ? 'border-amber-400/40 bg-amber-500/10 text-amber-300'
      : 'border-sky-400/40 bg-sky-500/10 text-sky-300';
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/25 bg-cyan-500/10"><Icon className="h-5 w-5 text-cyan-300" /></div>
          <div>
            <div className="font-mono text-[8px] uppercase tracking-[0.3em] text-zinc-600">EMPLACEMENT {index}</div>
            <h3 className="text-[11px] font-extrabold text-zinc-100">{title}</h3>
            <div className="text-[8.5px] font-mono text-zinc-600">{subtitle}</div>
          </div>
        </div>
        <span className={`shrink-0 rounded border px-1.5 py-1 text-[8px] font-bold uppercase tracking-wider ${tone}`}>{statusText}</span>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
};

const SlotTestRow: React.FC<{ state?: string; onTest: () => void; label: string }> = ({ state, onTest, label }) => {
  const isRun = state === 'run';
  const ok = state?.startsWith('ok:');
  const ko = state?.startsWith('ko:');
  return (
    <div className="mt-2.5 flex items-center gap-2">
      <button onClick={onTest} disabled={isRun} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[9px] font-bold text-zinc-300 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50">
        {isRun ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3 text-cyan-400" />} {label}
      </button>
      {ok && <span className="text-[9px] leading-snug text-emerald-400 break-all">{state.slice(3)}</span>}
      {ko && <span className="text-[9px] leading-snug text-rose-400 break-all">{state.slice(3)}</span>}
    </div>
  );
};

// ════════════════════════════════════════════════════════════════════
// CARTE COMPARATIVE (Duel) — AUCUN gagnant désigné ; données côte à côte.
// ════════════════════════════════════════════════════════════════════
const DuelCompareCard: React.FC<{ dossier: DossierData | null; side: 'A' | 'B' }> = ({ dossier, side }) => {
  const accent = side === 'A' ? 'fuchsia' : 'cyan';
  const border = side === 'A' ? 'border-fuchsia-400/30' : 'border-cyan-400/30';
  const text = side === 'A' ? 'text-fuchsia-300' : 'text-cyan-300';
  const bg = side === 'A' ? 'bg-fuchsia-500/10' : 'bg-cyan-500/10';
  if (!dossier) {
    return (
      <div className={`rounded-2xl border border-dashed ${border} bg-black/30 p-6 text-center text-[10px] text-zinc-600`}>
        Fiche {side} indisponible — relancez le Duel.
      </div>
    );
  }
  const legal = legalEntryCount(dossier);
  return (
    <div className={`rounded-2xl border ${border} bg-[#0e101a] p-4 space-y-3`}>
      <div>
        <div className={`text-[8px] font-extrabold uppercase tracking-widest ${text}`}>Fiche {side}</div>
        <h3 className="mt-0.5 text-sm font-black leading-tight text-zinc-100">{dossier.fullName}</h3>
        <p className="text-[9px] text-zinc-500">{dossier.title}</p>
        <p className="mt-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">{dossier.era} · {dossier.nationality} · {dossier.domain}</p>
      </div>
      <div className={`rounded-lg border ${border} ${bg} px-2.5 py-2 text-[9.5px] leading-snug text-zinc-300`}>{dossier.summary}</div>
      <div>
        <div className="text-[8px] font-extrabold uppercase tracking-widest text-zinc-500">Compétences</div>
        <ul className="mt-1 space-y-1">
          {dossier.skills.map((skill) => (
            <li key={skill.name} className="flex items-center gap-1.5 text-[9px]">
              <span className="w-28 shrink-0 truncate text-zinc-400" title={skill.impact}>{skill.name}</span>
              <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/8">
                <div className={`h-full rounded-full ${side === 'A' ? 'bg-fuchsia-500' : 'bg-cyan-500'}`} style={{ width: `${Math.max(0, Math.min(100, skill.score))}%` }} />
              </div>
              <span className="w-6 shrink-0 text-right font-mono text-[8px] text-zinc-500">{skill.score}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[9px] leading-snug">
        <div>
          <div className="text-[8px] font-extrabold uppercase tracking-widest text-emerald-400/80">Forces</div>
          <ul className="mt-0.5 list-disc pl-4 text-zinc-400">{dossier.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
        <div>
          <div className="text-[8px] font-extrabold uppercase tracking-widest text-rose-400/80">Failles</div>
          <ul className="mt-0.5 list-disc pl-4 text-zinc-400">{dossier.weaknesses.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </div>
      </div>
      <div className="text-[9px]">
        <div className="text-[8px] font-extrabold uppercase tracking-widest text-zinc-500">Cloisonnement juridique</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[8px] text-zinc-500">
          <span><strong className="text-emerald-400">{dossier.legal.proven.length}</strong> PROUVÉ</span>
          <span><strong className="text-amber-400">{dossier.legal.ongoing.length}</strong> EN COURS</span>
          <span><strong className="text-zinc-400">{dossier.legal.unproven.length}</strong> NON PROUVÉ</span>
          <span className="text-zinc-700">· {legal} entrée{legal > 1 ? 's' : ''}</span>
        </div>
      </div>
      <div className="text-[9px]">
        <div className="text-[8px] font-extrabold uppercase tracking-widest text-zinc-500">Accomplissements mesurables</div>
        <ul className="mt-0.5 space-y-0.5 text-zinc-400">
          {dossier.accomplishments.slice(0, 4).map((a, i) => (
            <li key={i}><span className="text-zinc-200">• {a.label}</span>{a.metric ? <span className="text-zinc-600"> — {a.metric}</span> : null}{a.year ? <span className="text-zinc-700"> ({a.year})</span> : null}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};

const VideoPanel: React.FC<{
  dossier: DossierData | null;
  portraitUrl: string | null;
  slots: DossierApiSlots;
  agnesKey?: string;
  minimaxKey?: string;
  openrouterKey?: string;
  socialTarget: string;
  setSocialTarget: (v: string) => void;
  usePortraitRef: boolean;
  setUsePortraitRef: (v: boolean) => void;
  customRefImage: ReferenceImage | null;
  useCustomReference: boolean;
  refImageBusy: boolean;
  onPickReferenceImage: (file: File | null) => void | Promise<void>;
  onClearReferenceImage: () => void;
  onUseCustomReferenceChange: (v: boolean) => void;
  videoPrompt: string;
  setVideoPrompt: (v: string) => void;
  videoBusy: boolean;
  videoError: string | null;
  videoUrl: string | null;
  videoTaskId: string | null;
  videoStatus: string;
  sessionClips: Array<{ id: string; url: string; target: string; seconds: number; createdAt: string }>;
  onGenerate: () => void;
  onGoToDossier: () => void;
  onVideoSecondsChange: (seconds: 4 | 5 | 6) => void;
  targetSpecLabel: string;
  aspectRatio: '9:16' | '16:9';
  telemetryHud: boolean;
  onTelemetryHudChange: (v: boolean) => void;
  autoDuration: boolean;
  onAutoDurationChange: (v: boolean) => void;
  autoSeconds: number;
  effectiveSeconds: number;
}> = (props) => {
  const { dossier } = props;
  if (!dossier) {
    return (
      <div className="rounded-2xl border border-dashed border-cyan-400/25 bg-[#0b1220]/60 p-10 text-center">
        <Clapperboard className="mx-auto h-12 w-12 text-cyan-500/60" strokeWidth={1.2} />
        <h2 className="mt-3 text-lg font-black text-cyan-100">Aucune fiche à animer</h2>
        <p className="mt-1 text-[11px] text-zinc-500">Générez d’abord un dossier : le clip social animera le hologramme du personnage (Face → Profil → Arrière → Dessus).</p>
        <button onClick={props.onGoToDossier} className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-4 py-2 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25"><ArrowRight className="h-4 w-4" /> Générer un dossier</button>
      </div>
    );
  }
  const isAgnes = props.slots.video.engine === 'agnes-video';
  const isOpenRouter = props.slots.video.engine === 'openrouter-video';
  const hasKey = isAgnes ? Boolean(props.agnesKey) : isOpenRouter ? Boolean(props.openrouterKey) : Boolean(props.minimaxKey);
  const engineLabel = isAgnes
    ? (props.slots.video.model || 'agnes-video-2.5-flash')
    : isOpenRouter
      ? props.slots.video.model
      : 'MiniMax Video-01';
  const engineNote = isAgnes
    ? (props.slots.video.model === 'agnes-video-2.5-flash' || !props.slots.video.model ? 'Gratuit (Flash) · 720P' : 'Payant — devis + confirmation')
    : isOpenRouter
      ? 'OpenRouter — devis + confirmation requise'
      : 'Payant — devis + confirmation (clé MiniMax)';
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Panneau de configuration */}
      <div className="xl:col-span-7 space-y-4">
        <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-extrabold uppercase tracking-widest text-zinc-300 flex items-center gap-2"><Clapperboard className="h-4 w-4 text-cyan-400" /> Format social</h3>
            <span className="font-mono text-[9px] text-zinc-600">{props.aspectRatio} · 720P</span>
          </div>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {SOCIAL_TARGETS.map((t) => {
              const active = props.socialTarget === t.id;
              return (
                <button key={t.id} onClick={() => props.setSocialTarget(t.id)} className={`rounded-xl border p-2.5 text-left transition-all ${active ? 'border-cyan-400/60 bg-cyan-500/15 shadow-[0_0_16px_rgba(34,211,238,0.15)]' : 'border-white/10 hover:border-white/20'}`}>
                  <div className={`text-[10px] font-extrabold ${active ? 'text-cyan-200' : 'text-zinc-300'}`}>{t.label}</div>
                  <div className="text-[8px] font-mono text-zinc-600">{t.hint}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Durée</span>
            <div className="flex items-center gap-1">
              {([4, 5, 6] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => props.onVideoSecondsChange(s)}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-extrabold font-mono transition-colors disabled:opacity-50 ${!props.autoDuration && props.slots.video.seconds === s ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200' : 'border-white/10 text-zinc-500 hover:text-zinc-200'}`}
                  disabled={props.autoDuration}
                >
                  {s}s
                </button>
              ))}
            </div>
            <span className="text-[8px] text-zinc-600">serveur : 4 s minimum</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-cyan-500/5 px-2 py-1 text-[9px] font-semibold text-cyan-200">
              <input type="checkbox" checked={props.autoDuration} onChange={(e) => props.onAutoDurationChange(e.target.checked)} className="h-3.5 w-3.5 accent-cyan-500" />
              Durée auto {props.autoDuration && <span className="font-mono text-[9px] text-cyan-300">→ {props.effectiveSeconds}s</span>}
            </label>
          </div>
          {props.autoDuration && (
            <p className="mt-1 text-[8.5px] leading-snug text-zinc-600">Calculé depuis la densité de la fiche (capacités, voix off, volume juridique) : 4 s base, +1 s si ≥ 5 capacités, +1 s si voix off &gt; 124 mots, +1 s si ≥ 3 entrées juridiques — borné 4–6 s.</p>
          )}
        </div>

        {/* Prompt */}
        <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
          <label className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Prompt cinématique ({props.telemetryHud ? 'Télémétrie HUD — aseptisé' : 'auto — modifiable'})</label>
          <textarea value={props.telemetryHud ? TELEMETRY_HUD_PROMPT : props.videoPrompt} onChange={(e) => props.setVideoPrompt(e.target.value)} readOnly={props.telemetryHud} rows={3} className={`mt-1.5 w-full resize-none rounded-lg border p-2.5 text-[11px] outline-none ${props.telemetryHud ? 'border-amber-400/30 bg-amber-500/5 text-amber-100/80 italic' : 'border-white/10 bg-black/50 text-zinc-100 focus:border-cyan-400/60'}`} />

          {/* Image de référence personnalisée — image-to-vidéo */}
          <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-400 flex items-center gap-1.5"><ImageIcon className="h-3.5 w-3.5 text-zinc-500" /> Image de référence personnalisée <span className="text-zinc-600">(optionnel)</span></span>
              {props.customRefImage && (
                <button onClick={props.onClearReferenceImage} className="inline-flex items-center gap-1 text-[9px] text-zinc-500 hover:text-rose-300 transition-colors" title="Retirer votre image"><Trash2 className="h-3 w-3" /> Retirer</button>
              )}
            </div>
            {!props.customRefImage ? (
              <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-cyan-400/30 bg-cyan-500/5 px-3 py-3 text-center transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/10">
                {props.refImageBusy ? <Loader2 className="h-5 w-5 animate-spin text-cyan-400" /> : <UploadCloud className="h-5 w-5 text-cyan-500/70" />}
                <span className="text-[9px] font-semibold text-cyan-200/90">Choisir une image — PNG, JPEG ou WebP · 8 Mo max</span>
                <span className="text-[8px] leading-snug text-zinc-600">Redimensionnée à 1024 px. Envoyée uniquement au fournisseur vidéo choisi, conservée en mémoire serveur 15 min max — jamais enregistrée dans la bibliothèque.</span>
                <input type="file" accept={REFERENCE_IMAGE_ACCEPT} className="hidden" disabled={props.refImageBusy} onChange={(e) => { void props.onPickReferenceImage(e.target.files?.[0] ?? null); e.currentTarget.value = ''; }} />
              </label>
            ) : (
              <div className="mt-1.5 flex items-center gap-2">
                <img src={props.customRefImage.dataUrl} alt="Référence personnalisée" className="h-16 w-16 shrink-0 rounded-lg border border-cyan-400/30 object-cover" />
                <div className="min-w-0 text-[9px] text-zinc-400">
                  <div className="truncate font-semibold text-zinc-200" title={props.customRefImage.name}>{props.customRefImage.name}</div>
                  <div className="font-mono text-[8.5px] text-zinc-600">{formatBytes(props.customRefImage.bytes)}</div>
                  <div className="mt-0.5 leading-snug text-zinc-600">Frame de base pour Agnes Video (mode référence). MiniMax / OpenRouter : clip généré en texte.</div>
                </div>
              </div>
            )}
            {props.customRefImage && props.portraitUrl && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/5 pt-1.5 text-[9px] text-zinc-400">
                <span className="uppercase tracking-widest text-zinc-600">Référence utilisée</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="radio" name="ref-source" checked={!props.useCustomReference} onChange={() => props.onUseCustomReferenceChange(false)} className="accent-cyan-500" /> Portrait IA</label>
                <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="radio" name="ref-source" checked={props.useCustomReference} onChange={() => props.onUseCustomReferenceChange(true)} className="accent-cyan-500" /> Mon image</label>
              </div>
            )}
          </div>

          <label className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-2 cursor-pointer">
            <span className="text-[10px] text-zinc-400 flex items-center gap-1.5"><ImageIcon className="h-3.5 w-3.5 text-zinc-500" /> Animer le portrait généré (mode référence — mêmes traits que la fiche)</span>
            <input type="checkbox" checked={props.usePortraitRef} disabled={!props.portraitUrl} onChange={(e) => props.setUsePortraitRef(e.target.checked)} className="h-4 w-4 accent-cyan-500 disabled:opacity-30" />
          </label>
          {!props.portraitUrl && <p className="mt-1 text-[8.5px] text-zinc-600">Portrait absent : génération texte→vidéo. Générez un dossier avec portrait pour activer la référence.</p>}

          {/* Mode Télémétrie HUD — anti-filtre optionnel, toujours signalé */}
          <label className={`mt-2 flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${props.telemetryHud ? 'border-amber-400/40 bg-amber-500/10' : 'border-amber-400/20 bg-amber-500/5 hover:border-amber-400/35'}`}>
            <span className="text-[10px] leading-snug text-amber-200/90">
              <span className="flex items-center gap-1.5 font-extrabold uppercase tracking-wider text-amber-300"><ScanEye className="h-3.5 w-3.5" /> Mode Télémétrie HUD <span className="rounded border border-amber-400/40 px-1 py-0.5 text-[7px] font-black">ANTI-FILTRE</span></span>
              Prompt aseptisé : silhouette biométrique holographique abstraite, zéro visage réel, zéro nom, zéro allégation, zéro texte affiché — le clip est un habillage HUD générique. Le filtre de contenu des fournisseurs vidéo est contourné par la forme, pas par le fond. Un nouvel essai automatique est tenté uniquement sur le Flash gratuit en cas de refus ; jamais sur moteur payant.
            </span>
            <input type="checkbox" checked={props.telemetryHud} onChange={(e) => props.onTelemetryHudChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-amber-500" />
          </label>

          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-[9px] text-zinc-600 leading-snug">
              Moteur : <span className="font-mono text-cyan-400">{engineLabel}</span><br />
              {engineNote}
            </div>
            <button onClick={props.onGenerate} disabled={props.videoBusy} className="inline-flex items-center gap-2 rounded-xl border border-fuchsia-400/50 bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white shadow-lg shadow-fuchsia-500/25 transition-all hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed">
              {props.videoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
              {props.videoBusy ? 'Rendu…' : 'Générer le clip'}
            </button>
          </div>
          {!hasKey && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {isAgnes
                ? 'Clé Agnes non visible dans la session locale. Le serveur tentera le coffre de votre compte connecté ; si la clé n’y est pas non plus, ajoutez-la dans le Coffre → Agnes AI (https://platform.agnes-ai.com/).'
                : isOpenRouter
                  ? 'Clé OpenRouter non visible dans la session locale. Le serveur tentera le coffre de votre compte connecté ; sinon Coffre → OpenRouter, ou choisissez le modèle gratuit Agnes Flash.'
                  : 'Clé MiniMax non visible dans la session locale. Le serveur tentera le coffre de votre compte connecté, sinon Coffre → MiniMax (https://platform.minimax.io/console/access).'}
            </div>
          )}
          {props.videoError && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[10px] text-rose-300">
              <XCircle className="h-4 w-4 shrink-0" />{props.videoError}
            </div>
          )}
        </div>

        {/* Clips de la session */}
        {props.sessionClips.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4">
            <h4 className="text-[10px] font-extrabold uppercase tracking-widest text-zinc-400">Clips de cette session</h4>
            <ul className="mt-2 space-y-1.5">
              {props.sessionClips.map((clip) => (
                <li key={clip.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-zinc-400">
                  <span className="truncate">🎬 {clip.target} · {clip.seconds}s · {new Date(clip.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                  <a href={clip.url} download target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-cyan-400 hover:text-cyan-300"><Download className="h-3.5 w-3.5" /> MP4</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Lecteur */}
      <div className="xl:col-span-5">
        <div className="rounded-2xl border border-cyan-400/25 bg-[#0b1220] overflow-hidden flex flex-col h-full min-h-[420px]">
          <div className="flex items-center justify-between border-b border-cyan-400/15 px-3 py-2">
            <span className="text-[9px] font-extrabold uppercase tracking-[0.25em] text-cyan-400">◉ Moniteur holographique · {props.targetSpecLabel}</span>
            {props.videoUrl && <a href={props.videoUrl} download={`dossier-${clipSlug(dossier.fullName)}.mp4`} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[9px] font-bold text-emerald-300 hover:bg-emerald-500/25"><Download className="h-3.5 w-3.5" /> Télécharger MP4</a>}
          </div>
          <div className="flex-1 flex items-center justify-center p-4">
            {props.videoUrl ? (
              <video key={props.videoUrl} src={props.videoUrl} controls autoPlay loop playsInline className={`max-h-[480px] w-full rounded-xl border border-cyan-400/30 bg-black ${props.aspectRatio === '9:16' ? 'aspect-[9/16] max-w-[270px]' : 'aspect-video'}`} />
            ) : (
              <div className="text-center">
                {props.videoBusy ? (
                  <>
                    <Loader2 className="mx-auto h-10 w-10 animate-spin text-cyan-400" />
                    <p className="mt-3 text-[11px] font-mono text-cyan-300">{props.videoStatus || 'Rendu…'}</p>
                    <p className="mt-1 text-[9px] text-zinc-600">Le hologramme tourne — Face → Profil → Arrière → Dessus.</p>
                  </>
                ) : (
                  <>
                    <Video className="mx-auto h-12 w-12 text-cyan-500/40" strokeWidth={1.2} />
                    <p className="mt-3 text-[11px] text-zinc-500">Le clip apparaîtra ici dès la fin du rendu.<br />Format {props.aspectRatio} · 720P · {props.effectiveSeconds}s</p>
                    {props.videoTaskId && <p className="mt-2 font-mono text-[9px] text-zinc-600">Tâche : {props.videoTaskId}</p>}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return h;
}
