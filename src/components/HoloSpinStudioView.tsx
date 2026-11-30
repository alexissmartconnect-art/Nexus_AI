import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Copy,
  Download,
  Fan,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Smartphone,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { runFreeTextModel } from '../lib/chatCompaction';
import { askCostConfirmation, CostRefusedError, fetchTariffs, type PublicTariff } from '../lib/costGuardClient';
import { geminiKeyOf, OMNI_TARIFF_ID, runOmniVideo } from '../lib/omniVideoClient';
import type { ApiKeyRecord } from '../types';
import { getUserStorageKey } from '../lib/userStorageKeys';
import { loadLocalAccountSettings } from '../lib/accountState';
import { generateHoloImage, holoKey, holoTextKeys, HoloVideoFailedError, pollHoloVideo, startHoloVideo, uploadHoloReference, type HoloVideoJob } from '../lib/holospin/generation';
import {
  CAMERA_LENSES,
  DEFAULT_EFFECT_ID,
  DEFAULT_FAN_ID,
  DEFAULT_PHONE_ID,
  EFFECT_CATEGORY_LABEL,
  GESTURE_CHIPS,
  HOLO_DEVICES,
  HOLO_PRESETS,
  INTENSITY_MAX,
  INTENSITY_MIN,
  LIGHTING_PRESETS,
  POP_OUT_EFFECTS,
  PROMPT_FORMALISMS,
  REFERENCE_ACCEPT,
  REFERENCE_MAX_FILE_BYTES,
  RENDER_ENGINES,
  SMARTPHONE_DEVICES,
} from '../lib/holospin/constants';
import { downloadUrlAsFile, resolveExportSpec, triggerDownload } from '../lib/holospin/export';
import { loadLibrary, removeLibraryEntry, upsertLibraryEntry } from '../lib/holospin/library';
import { automaticGeometry, effectProfile } from '../lib/holospin/effectProfiles';
import { buildHoloPrompt, findEffect, findFan, findPhone, formalismText } from '../lib/holospin/prompt';
import type {
  HoloLibraryEntry,
  HoloPromptInput,
  SupportKind,
  WallpaperFit,
} from '../lib/holospin/types';
import { stashVideoStudioPrefill } from '../lib/videoRemake';
import { HologramFanSimulator } from './holospin/HologramFanSimulator';
import { SmartphoneSimulator } from './holospin/SmartphoneSimulator';

type StudioTab = 'editor' | 'hardware' | 'presets' | 'guide' | 'library';
type BusyKind = 'prompt' | 'image' | 'video' | null;

interface ReferencePhoto {
  dataUrl: string;
  name: string;
  bytes: number;
}

interface LocalImport {
  url: string;
  isVideo: boolean;
  name: string;
}

interface GeneratedMedia {
  url: string;
  isVideo: boolean;
  mimeType: 'image/png' | 'image/jpeg' | 'video/mp4';
  prompt: string;
  creditInfo?: string;
}

interface HoloSpinStudioViewProps {
  userId?: string | null;
  onNavigateTab?: (tab: string) => void;
  apiKeys?: ApiKeyRecord[];
}

interface PendingHoloVideo extends HoloVideoJob {
  subject: string; targetDevice: string; supportType: SupportKind; promptFr: string;
}
const pendingKey = (userId?: string | null) => getUserStorageKey(userId, 'holospin_pending_video');
function loadPending(userId?: string | null): PendingHoloVideo | null {
  try {
    const item = JSON.parse(localStorage.getItem(pendingKey(userId)) || 'null');
    if (item && typeof item.id === 'string' && typeof item.model === 'string' && typeof item.prompt === 'string'
      && typeof item.aspectRatio === 'string' && typeof item.subject === 'string' && typeof item.targetDevice === 'string'
      && typeof item.promptFr === 'string' && (item.supportType === 'fan' || item.supportType === 'smartphone')) return item;
  } catch { /* stockage indisponible */ }
  return null;
}

const TABS: { id: StudioTab; label: string; shortLabel: string }[] = [
  { id: 'editor', label: 'Éditeur Pop-Out', shortLabel: 'Éditeur' },
  { id: 'hardware', label: 'Matériel', shortLabel: 'Matériel' },
  { id: 'presets', label: 'Presets', shortLabel: 'Presets' },
  { id: 'guide', label: 'Guide & Formats', shortLabel: 'Guide' },
  { id: 'library', label: 'Bibliothèque', shortLabel: 'Bibliothèque' },
];

function newId(): string {
  return `holo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${s} s`;
}

function parisClock(now = new Date()): { time: string; date: string } {
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const date = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  return { time, date: date.charAt(0).toUpperCase() + date.slice(1) };
}

async function readReferenceFile(file: File): Promise<ReferencePhoto> {
  if (file.size > REFERENCE_MAX_FILE_BYTES) throw new Error('Image trop lourde (max 8 Mo).');
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) throw new Error('Format accepté : PNG, JPEG ou WebP.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onload = () => {
        const max = 1024;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Image illisible.'));
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
  const comma = dataUrl.indexOf(',');
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
  const bytes = Math.floor((b64.length * 3) / 4);
  return { dataUrl, name: file.name, bytes };
}

const fieldClass =
  'w-full min-h-11 rounded-xl border border-cyan-500/20 bg-black/50 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/40';
const btnBase =
  'inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-3 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

export const HoloSpinStudioView: React.FC<HoloSpinStudioViewProps> = ({ userId = null, onNavigateTab, apiKeys = [] }) => {
  const [support, setSupport] = useState<SupportKind>('fan');
  const [tab, setTab] = useState<StudioTab>('editor');
  const [fanId, setFanId] = useState(DEFAULT_FAN_ID);
  const [phoneId, setPhoneId] = useState(DEFAULT_PHONE_ID);
  const [effectId, setEffectId] = useState(DEFAULT_EFFECT_ID);
  const [intensity, setIntensity] = useState(1.45);
  const [subject, setSubject] = useState('androïde chrome blanc');
  const [characterInstructions, setCharacterInstructions] = useState('');
  const [imageProvider, setImageProvider] = useState<'auto' | 'pollinations'>('auto');
  const [pollinationsConsent, setPollinationsConsent] = useState(false);
  const [geometryOverride, setGeometryOverride] = useState<string | null>(null);
  const [gesture, setGesture] = useState('');
  const [lensId, setLensId] = useState('24mm');
  const [lightingId, setLightingId] = useState('cyber_neon_glow');
  const [engineId, setEngineId] = useState('unreal');
  const [blackBackground, setBlackBackground] = useState(true);
  const [zeroShadow, setZeroShadow] = useState(true);
  const [showBlades, setShowBlades] = useState(true);
  const [spinning, setSpinning] = useState(true);
  const [wallpaperFit, setWallpaperFit] = useState<WallpaperFit>('popout_breach');
  const [showClock, setShowClock] = useState(true);
  const [clock, setClock] = useState(() => parisClock());
  const [reference, setReference] = useState<ReferencePhoto | null>(null);
  const [localImport, setLocalImport] = useState<LocalImport | null>(null);
  const [generated, setGenerated] = useState<GeneratedMedia | null>(null);
  const [formalismId, setFormalismId] = useState('standard');
  const [promptOverride, setPromptOverride] = useState<{ text: string; inputKey: string } | null>(null);
  const [library, setLibrary] = useState<HoloLibraryEntry[]>(() => loadLibrary(userId));
  const [busy, setBusy] = useState<BusyKind>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowTs, setNowTs] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [pendingVideo, setPendingVideo] = useState<PendingHoloVideo | null>(() => loadPending(userId));
  const [videoModels, setVideoModels] = useState<PublicTariff[]>([]);
  const [videoModelId, setVideoModelId] = useState('agnes:agnes-video-2.5-flash');
  const agnesKey = holoKey(apiKeys, 'agnes');
  const selectedVideo = videoModels.find((m) => m.id === videoModelId);
  const savePending = (job: PendingHoloVideo | null) => {
    setPendingVideo(job);
    try { if (job) localStorage.setItem(pendingKey(userId), JSON.stringify(job)); else localStorage.removeItem(pendingKey(userId)); } catch { /* suivi disponible pendant la session */ }
  };
  const abortRef = useRef<AbortController | null>(null);
  const importUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setLibrary(loadLibrary(userId));
    setPendingVideo(loadPending(userId));
  }, [userId]);

  useEffect(() => {
    let alive = true;
    fetchTariffs('video').then((list) => {
      if (alive) setVideoModels(list.filter((m) => (m.provider === 'agnes' || m.id === OMNI_TARIFF_ID) && (m.durations?.length ? m.durations.includes(5) : (m.minSeconds ?? 0) <= 5 && (m.maxSeconds ?? 999) >= 5)));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setClock(parisClock()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!busy || !startedAt) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [busy, startedAt]);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (importUrlRef.current) URL.revokeObjectURL(importUrlRef.current);
  }, []);

  const fan = findFan(fanId);
  const phone = findPhone(phoneId);
  const effect = findEffect(effectId);
  const autoGeometry = automaticGeometry(effectId, support);
  const geometry = geometryOverride ?? autoGeometry.fr;
  const exportSpec = resolveExportSpec({ support, deviceId: support === 'fan' ? fanId : phoneId, subject, kind: 'image' });

  const promptInput: HoloPromptInput = useMemo(() => ({
    subject,
    characterInstructions,
    geometry,
    geometryEnglish: geometryOverride === null ? autoGeometry.en : undefined,
    gesture,
    effectId,
    lightingId,
    lensId,
    engineId,
    support,
    deviceId: support === 'fan' ? fanId : phoneId,
    intensity,
    blackBackground,
    zeroShadow,
    hasReference: !!reference,
    aspectRatio: support === 'fan' ? fan.aspectRatio : phone.exportRatio,
  }), [subject, characterInstructions, geometry, geometryOverride, autoGeometry.en, gesture, effectId, lightingId, lensId, engineId, support, fanId, phoneId, intensity, blackBackground, zeroShadow, reference, fan.aspectRatio, phone.exportRatio]);

  const promptInputKey = JSON.stringify(promptInput);
  const bundle = useMemo(() => buildHoloPrompt(promptInput, promptOverride?.inputKey === promptInputKey ? promptOverride.text : undefined), [promptInput, promptOverride, promptInputKey]);

  const activeFormalism = formalismText(bundle, formalismId);
  const mediaUrl = generated?.url || localImport?.url || reference?.dataUrl || null;
  const mediaIsVideo = generated ? generated.isVideo : !!localImport?.isVideo;
  const previewLabel = generated ? (generated.isVideo ? 'Rendu vidéo' : 'Rendu 3D') : localImport ? 'Import Nexus' : reference ? 'Aperçu référence' : null;

  const beginBusy = (kind: BusyKind) => {
    abortRef.current?.abort();
    const c = new AbortController();
    abortRef.current = c;
    setBusy(kind);
    setStartedAt(Date.now());
    setNowTs(Date.now());
    setError('');
    setStatus(kind === 'prompt' ? 'Optimisation du prompt…' : kind === 'image' ? (imageProvider === 'pollinations' ? 'Génération Pollinations en cours ; frais possibles…' : 'Génération de l’image, services gratuits d’abord…') : 'Génération de la vidéo, service gratuit d’abord…');
    return c;
  };

  const endBusy = () => {
    setBusy(null);
    setStartedAt(null);
  };

  const stopAll = () => {
    abortRef.current?.abort();
    setStatus(busy === 'video' ? 'Suivi arrêté. Le fournisseur peut continuer la génération ; reprends le suivi si une tâche a été créée.' : busy === 'image' && imageProvider === 'pollinations' ? 'Arrêt demandé. Pollinations peut continuer et facturer la génération ; vérifie ton historique avant de relancer.' : 'Arrêt demandé.');
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('Copie impossible dans le presse-papiers.');
    }
  };

  const onReferenceFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const photo = await readReferenceFile(file);
      setReference(photo);
      setPromptOverride(null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import de la photo impossible.');
    }
  };

  const onImportFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setError('Importe une image ou une vidéo depuis tes fichiers.');
      return;
    }
    if (importUrlRef.current) URL.revokeObjectURL(importUrlRef.current);
    const url = URL.createObjectURL(file);
    importUrlRef.current = url;
    setLocalImport({ url, isVideo, name: file.name });
    setGenerated(null);
  };

  const applyPreset = (id: string) => {
    const preset = HOLO_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setSubject(preset.subject);
    setGeometryOverride(null);
    setGesture('');
    setEffectId(preset.effectId);
    setLightingId(preset.lightingId);
    setEngineId(preset.engineId);
    setLensId(preset.cameraFov);
    setIntensity(preset.popOutLevel === 'extreme_burst' ? 1.5 : preset.popOutLevel === 'strong' ? 1.35 : 1.2);
    setPromptOverride(null);
    setTab('editor');
  };

  const optimizePrompt = async () => {
    const ctrl = beginBusy('prompt');
    try {
      const text = await runFreeTextModel({
        systemInstruction:
          'Tu es un directeur artistique 3D spécialisé en hologrammes LED et fonds d’écran pop-out. Améliore le prompt anglais en conservant toutes les modifications demandées pour le sujet, ses vêtements, son thème et sa posture. La photo sert de référence sans empêcher les changements explicitement demandés. Conserve le support et l’effet demandés. Réponds uniquement par le prompt anglais final, sans guillemets, sans titre et sans commentaire. Tu ne vois pas la photo pendant cette étape.',
        content: `Dossier :\n${bundle.displayFr}\n\nPrompt actuel :\n${bundle.modelEn}`,
        signal: ctrl.signal,
        apiKeys: holoTextKeys(apiKeys),
      });
      const clean = text.trim().replace(/^```(?:\w+)?\s*|\s*```$/g, '').trim();
      if (!clean) throw new Error('Le modèle gratuit n’a renvoyé aucun prompt.');
      setPromptOverride({ text: clean, inputKey: promptInputKey });
      setStatus('Prompt optimisé (cascade gratuite).');
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return;
      setStatus('');
      setError(e instanceof Error ? e.message : 'Optimisation impossible pour le moment.');
    } finally {
      endBusy();
    }
  };

  const persistGeneration = (media: GeneratedMedia, job?: PendingHoloVideo) => {
    const entry: HoloLibraryEntry = {
      id: newId(), type: media.isVideo ? 'video' : 'image', url: media.url, mimeType: media.mimeType,
      prompt: media.prompt, promptFr: job?.promptFr ?? bundle.displayFr,
      subject: job?.subject ?? (subject.trim() || 'Sujet'), targetDevice: job?.targetDevice ?? (support === 'fan' ? fan.name : phone.name),
      supportType: job?.supportType ?? support, aspectRatio: (job?.aspectRatio ?? exportSpec.aspectRatio) as HoloLibraryEntry['aspectRatio'],
      createdAt: new Date().toISOString(), creditInfo: media.creditInfo,
    };
    setLibrary((prev) => upsertLibraryEntry(userId, prev, entry));
  };

  const generateImage = async () => {
    if (imageProvider === 'pollinations' && !pollinationsConsent) {
      setError('Confirme les frais possibles et l’envoi de la photo à Pollinations avant la génération.');
      return;
    }
    const ctrl = beginBusy('image');
    try {
      const accountSettings = loadLocalAccountSettings(userId);
      const result = await generateHoloImage({ prompt: bundle.modelEn, aspectRatio: exportSpec.aspectRatio,
        reference: reference?.dataUrl, keys: apiKeys, cloudflareAccountId: accountSettings.cloudflareAccountId,
        cloudflareApiToken: accountSettings.cloudflareApiToken, imageProvider, pollinationsConsent, signal: ctrl.signal });
      const media: GeneratedMedia = { url: result.url, isVideo: false, mimeType: 'image/png', prompt: bundle.modelEn, creditInfo: result.creditInfo };
      setGenerated(media);
      persistGeneration(media);
      setStatus(result.creditInfo || 'Image prête.');
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') { setStatus(''); setError(e instanceof Error ? e.message : 'Génération image impossible.'); }
    } finally { endBusy(); }
  };

  const followVideo = async (job: PendingHoloVideo, ctrl: AbortController) => {
    try {
      const url = await pollHoloVideo({ job, key: agnesKey, signal: ctrl.signal, onStatus: setStatus });
      const media: GeneratedMedia = { url, isVideo: true, mimeType: 'video/mp4', prompt: job.prompt, creditInfo: job.creditInfo };
      setGenerated(media);
      persistGeneration(media, job);
      savePending(null);
      setStatus(job.creditInfo || 'Vidéo prête.');
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return;
      if (e instanceof HoloVideoFailedError) savePending(null);
      setStatus(e instanceof HoloVideoFailedError ? '' : 'Suivi en pause.');
      setError(`${e instanceof Error ? e.message : 'Suivi vidéo impossible.'}${e instanceof HoloVideoFailedError ? '' : ' Reprends le suivi de cette tâche sans relancer la génération.'}`);
    }
  };

  const resumeVideo = async () => {
    if (!pendingVideo) return;
    const ctrl = beginBusy('video');
    try { await followVideo(pendingVideo, ctrl); } finally { endBusy(); }
  };

  const generateVideo = async () => {
    if (pendingVideo) { setError('Une vidéo est déjà en cours : reprends son suivi avant d’en lancer une autre.'); return; }
    const ctrl = beginBusy('video');
    let sending = false;
    try {
      const model = selectedVideo?.model || 'agnes-video-2.5-flash';
      if (selectedVideo?.provider === 'gemini') {
        // Gemini Omni : photo de référence → image → vidéo, audio natif ; devis + accord demandés par runOmniVideo.
        if (exportSpec.aspectRatio !== '16:9' && exportSpec.aspectRatio !== '9:16') throw new Error('Gemini Omni ne sait faire que du 16:9 ou du 9:16 : choisis un autre support ou le modèle Agnes.');
        const out = await runOmniVideo(
          { prompt: bundle.modelEn, seconds: 5, resolution: '720p', aspectRatio: exportSpec.aspectRatio, model, ...(reference ? { images: [reference.dataUrl], mode: 'image' as const } : {}) },
          { apiKey: geminiKeyOf(apiKeys), signal: ctrl.signal, onStatus: setStatus },
        );
        const media: GeneratedMedia = { url: out.blobUrl, isVideo: true, mimeType: 'video/mp4', prompt: bundle.modelEn, creditInfo: out.cost?.text };
        setGenerated(media); persistGeneration(media); setStatus(out.cost?.text || 'Vidéo prête.');
        return;
      }
      let token: string | undefined;
      if (selectedVideo && !selectedVideo.free) {
        const confirmation = await askCostConfirmation({ modelId: selectedVideo.id, seconds: 5, resolution: '720p' });
        token = confirmation.token;
      }
      if (ctrl.signal.aborted) return;
      let referenceUrl: string | undefined;
      if (reference) {
        setStatus('Envoi temporaire de la photo de référence…');
        referenceUrl = await uploadHoloReference(reference.dataUrl, ctrl.signal, window.location.origin);
      }
      const snapshot = { subject: subject.trim() || 'Sujet', targetDevice: support === 'fan' ? fan.name : phone.name,
        supportType: support, promptFr: bundle.displayFr };
      setStatus('Création de la tâche vidéo Agnes…');
      sending = true;
      const result = await startHoloVideo({ prompt: bundle.modelEn, aspectRatio: exportSpec.aspectRatio, model, seconds: 5,
        key: agnesKey, referenceUrl, costConfirmToken: token, signal: ctrl.signal });
      sending = false;
      if (result.url) {
        const media: GeneratedMedia = { url: result.url, isVideo: true, mimeType: 'video/mp4', prompt: bundle.modelEn, creditInfo: result.creditInfo };
        setGenerated(media); persistGeneration(media); setStatus(result.creditInfo || 'Vidéo prête.');
      } else if (result.job) {
        const job: PendingHoloVideo = { ...result.job, ...snapshot };
        savePending(job);
        await followVideo(job, ctrl);
      }
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') {
        if (sending) setStatus('Création interrompue : vérifie ton compte Agnes avant de relancer, une tâche a peut-être été créée.');
      } else if (e instanceof CostRefusedError) setStatus(e.message);
      else { setStatus(''); setError(e instanceof Error ? e.message : 'Génération vidéo impossible.'); }
    } finally { endBusy(); }
  };

  const sendToStudio = () => {
    stashVideoStudioPrefill(bundle.modelEn, { aspectRatio: exportSpec.aspectRatio, ...(reference ? { imageDataUrl: reference.dataUrl, mode: 'reference' as const } : {}) });
    onNavigateTab?.('creative_studio');
  };

  const exportCurrent = async () => {
    if (!generated?.url) {
      setError('Génère d’abord une image ou une vidéo à exporter.');
      return;
    }
    const spec = resolveExportSpec({ support, deviceId: support === 'fan' ? fanId : phoneId, subject, kind: generated.isVideo ? 'video' : 'image' });
    try {
      await downloadUrlAsFile(generated.url, spec.filename);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export impossible.');
    }
  };

  const elapsed = busy && startedAt ? formatElapsed(nowTs - startedAt) : null;

  return (
    <div data-testid="holospin-root" className="relative flex h-[calc(100dvh-var(--app-header-h,3.5rem)-5.75rem-var(--keyboard-inset,0px))] max-h-[calc(100dvh-var(--app-header-h,3.5rem)-5.75rem-var(--keyboard-inset,0px))] lg:h-[calc(100dvh-var(--app-header-h,3.5rem)-1.5rem-var(--keyboard-inset,0px))] lg:max-h-[calc(100dvh-var(--app-header-h,3.5rem)-1.5rem-var(--keyboard-inset,0px))] flex-col overflow-hidden bg-[#06080f] text-zinc-100">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(6,182,212,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(139,92,246,0.14),_transparent_50%)]" />

      <header className="relative z-10 shrink-0 border-b border-cyan-500/20 px-3 py-2 sm:px-5 sm:py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.28em] text-cyan-300/80">Nexus · Studio holographique</p>
            <h1 className="bg-gradient-to-r from-cyan-300 via-white to-violet-300 bg-clip-text text-2xl font-black tracking-tight text-transparent sm:text-3xl">
              HoloSpin 3D
            </h1>
            <p className="mt-0.5 hidden text-xs text-zinc-400 sm:block">Prompts et rendus 3D pour hélices LED et fonds d’écran pop-out.</p>
          </div>
          <div className="flex rounded-2xl border border-cyan-500/30 bg-black/40 p-1 shadow-[0_0_30px_rgba(6,182,212,0.15)]">
            <button type="button" className={`${btnBase} flex-1 px-4 ${support === 'fan' ? 'bg-cyan-500 text-black shadow-[0_0_20px_rgba(34,211,238,0.45)]' : 'text-cyan-200 hover:bg-white/5'}`} onClick={() => { setSupport('fan'); setGeometryOverride(null); setGesture(''); setPromptOverride(null); }} aria-pressed={support === 'fan'}>
              <Fan className="h-4 w-4" /> Hélice LED
            </button>
            <button type="button" className={`${btnBase} flex-1 px-4 ${support === 'smartphone' ? 'bg-violet-500 text-black shadow-[0_0_20px_rgba(167,139,250,0.45)]' : 'text-violet-200 hover:bg-white/5'}`} onClick={() => { setSupport('smartphone'); setGeometryOverride(null); setGesture(''); setPromptOverride(null); }} aria-pressed={support === 'smartphone'}>
              <Smartphone className="h-4 w-4" /> Smartphone Pop-Out
            </button>
          </div>
        </div>
        <nav className="mt-2 flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Sections HoloSpin">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`${btnBase} shrink-0 px-2.5 text-xs sm:px-3 ${tab === item.id ? 'border border-cyan-400/50 bg-cyan-500/15 text-cyan-100' : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/5'}`}
              aria-current={tab === item.id ? 'page' : undefined}
            >
              <span className="sm:hidden">{item.shortLabel}</span>
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          ))}
        </nav>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === 'editor' && (
          <div className="grid min-h-0 flex-1 grid-cols-1 content-start items-start gap-3 overflow-y-auto p-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(22rem,28rem)] lg:grid-rows-1 lg:content-stretch lg:items-stretch lg:overflow-hidden">
            <section className="flex w-full flex-col self-start rounded-2xl border border-cyan-500/20 bg-[#070b14] p-2 shadow-[0_0_40px_rgba(6,182,212,0.08)] lg:h-full lg:min-h-0 lg:self-stretch lg:overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
                {support === 'fan' ? (
                  <>
                    <button type="button" className={`${btnBase} text-xs ${showBlades ? 'bg-cyan-500/20 text-cyan-100' : 'bg-white/5 text-zinc-400'}`} onClick={() => setShowBlades((v) => !v)}>Pales simulées {showBlades ? 'on' : 'off'}</button>
                    <button type="button" className={`${btnBase} text-xs ${spinning ? 'bg-cyan-500/20 text-cyan-100' : 'bg-white/5 text-zinc-400'}`} onClick={() => setSpinning((v) => !v)}>{spinning ? `${fan.rpm} RPM` : 'Pause'}</button>
                    <span className="rounded-full border border-cyan-500/30 px-2 py-1 text-[10px] uppercase tracking-wide text-cyan-300">{fan.name}</span>
                  </>
                ) : (
                  <>
                    <button type="button" className={`${btnBase} text-xs ${showClock ? 'bg-violet-500/20 text-violet-100' : 'bg-white/5 text-zinc-400'}`} onClick={() => setShowClock((v) => !v)}>Horloge {showClock ? 'visible' : 'masquée'}</button>
                    <button type="button" className={`${btnBase} text-xs ${wallpaperFit === 'popout_breach' ? 'bg-violet-500/20 text-violet-100' : 'bg-white/5 text-zinc-400'}`} onClick={() => setWallpaperFit((v) => (v === 'cover_full' ? 'popout_breach' : 'cover_full'))}>
                      {wallpaperFit === 'cover_full' ? 'Plein cadre' : 'Débordement'}
                    </button>
                    <span className="rounded-full border border-violet-500/30 px-2 py-1 text-[10px] uppercase tracking-wide text-violet-200">{phone.name}</span>
                  </>
                )}
              </div>
              <p className="px-2 text-[11px] text-zinc-400">{support === 'fan' ? 'Aperçu simulé : le téléchargement reste le média original, sans masque ni redimensionnement.' : 'Aperçu simulé du fond d’écran.'}</p>
              <div className="relative flex h-[min(36dvh,300px)] min-h-[240px] shrink-0 items-center justify-center overflow-hidden lg:h-auto lg:min-h-0 lg:flex-1 lg:shrink">
                {support === 'fan' ? (
                  <HologramFanSimulator
                    mediaUrl={mediaUrl}
                    isVideo={mediaIsVideo}
                    bladeCount={fan.bladeCount}
                    rpm={fan.rpm}
                    isSpinning={spinning}
                    aspectRatio={fan.aspectRatio}
                    popOutIntensity={intensity}
                    showBladeGhost={showBlades}
                    fovAngle={Number(lensId.replace('mm', '')) || 24}
                    activeEffectId={effectId}
                    previewLabel={previewLabel}
                  />
                ) : (
                  <SmartphoneSimulator
                    mediaUrl={mediaUrl}
                    isVideo={mediaIsVideo}
                    phone={phone}
                    popOutIntensity={intensity}
                    showLockScreenOverlay={showClock}
                    wallpaperFitMode={wallpaperFit}
                    timeString={clock.time}
                    dateString={clock.date}
                    activeEffectId={effectId}
                    previewLabel={previewLabel}
                  />
                )}
              </div>
            </section>

            <aside className="flex w-full flex-col gap-3 pb-8 lg:h-full lg:min-h-0 lg:overflow-auto lg:pb-24">
              <div className="rounded-2xl border border-cyan-500/20 bg-black/40 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-cyan-100">Photo de référence</h2>
                  {reference && <button type="button" className="text-xs text-zinc-400 hover:text-white" onClick={() => setReference(null)}>Retirer</button>}
                </div>
                <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-500/30 bg-cyan-500/5 px-3 py-4 text-center text-xs text-zinc-300 transition-colors hover:border-cyan-400/60 hover:bg-cyan-500/10">
                  {reference ? (
                    <>
                      <img src={reference.dataUrl} alt="" className="h-16 w-16 rounded-lg object-cover ring-1 ring-cyan-400/40" />
                      <span>{reference.name}</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-5 w-5 text-cyan-300" />
                      <span>Dépose une photo ou ouvre tes fichiers. Elle est envoyée à l’IA pour caler le visuel.</span>
                    </>
                  )}
                  <input type="file" accept={REFERENCE_ACCEPT} className="sr-only" onChange={(e) => { void onReferenceFiles(e.target.files); e.target.value = ''; }} />
                </label>
              </div>

              <div className="rounded-2xl border border-cyan-500/20 bg-black/40 p-3">
                <h2 className="mb-2 text-sm font-semibold text-cyan-100">Effet pop-out</h2>
                <div className="grid grid-cols-1 gap-1.5">
                  {POP_OUT_EFFECTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { setEffectId(item.id); setGeometryOverride(null); setGesture(''); setPromptOverride(null); }}
                      className={`${btnBase} justify-start px-3 text-left ${effectId === item.id ? 'border border-cyan-400/50 bg-cyan-500/15 text-white' : 'border border-transparent bg-white/5 text-zinc-300 hover:bg-white/10'}`}
                    >
                      <span className="flex-1">
                        <span className="block text-sm font-semibold">{support === 'fan' ? effectProfile(item.id).fanLabel : item.label}</span>
                        <span className="block text-[11px] font-normal text-zinc-400">{support === 'fan' ? effectProfile(item.id).fanDescription : item.description}</span>
                      </span>
                      <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-cyan-300">{EFFECT_CATEGORY_LABEL[item.category]}</span>
                    </button>
                  ))}
                </div>
                <label className="mt-3 block text-xs text-zinc-400">
                  Intensité de jaillissement · {intensity.toFixed(2).replace('.', ',')}×
                  <input
                    type="range"
                    min={INTENSITY_MIN}
                    max={INTENSITY_MAX}
                    step={0.01}
                    value={intensity}
                    onChange={(e) => setIntensity(Number(e.target.value))}
                    className="mt-1 w-full accent-cyan-400"
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-cyan-500/20 bg-black/40 p-3 space-y-2">
                <label className="block text-xs text-zinc-400">Sujet
                  <input className={`${fieldClass} mt-1`} value={subject} onChange={(e) => { setSubject(e.target.value); setPromptOverride(null); }} placeholder="Ex. SUV compact, androïde, basket technique…" />
                </label>
                <label className="block text-xs text-zinc-400">Modifier le personnage ou le sujet
                  <textarea className={`${fieldClass} mt-1 min-h-20 resize-y`} value={characterInstructions} maxLength={1500} onChange={(e) => { setCharacterInstructions(e.target.value); setPromptOverride(null); }} placeholder="Ex. garde son visage, habille-la en mère Noël, décorations de Noël, debout les bras ouverts…" />
                </label>
                <p className="text-[11px] text-zinc-400">Ces instructions sont ajoutées au prompt final, même après optimisation IA. La photo est envoyée au générateur d’image, pas à l’optimiseur de texte.</p>
                <label className="block text-xs text-zinc-400">Pièces / géométrie
                  <textarea className={`${fieldClass} mt-1 min-h-20 resize-y`} value={geometry} onChange={(e) => { setGeometryOverride(e.target.value); setPromptOverride(null); }} placeholder="Capot, jantes, grilles, mains, éclats…" />
                </label>
                <p className="text-[11px] text-zinc-400">{geometryOverride === null ? 'Géométrie automatique selon l’effet et le support.' : 'Géométrie personnalisée.'} <button type="button" className="text-cyan-300 underline" onClick={() => { setGeometryOverride(null); setPromptOverride(null); }}>Rétablir automatique</button></p>
                <label className="block text-xs text-zinc-400">Action spécifique ou geste
                  <input className={`${fieldClass} mt-1`} value={gesture} onChange={(e) => { setGesture(e.target.value); setPromptOverride(null); }} placeholder="Décris le geste librement" />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GESTURE_CHIPS.filter((chip) => support === 'smartphone' || ['approach', 'spin'].includes(chip.id)).map((chip) => (
                    <button key={chip.id} type="button" className={`${btnBase} h-9 min-h-9 px-2.5 text-xs ${gesture === chip.label ? 'bg-violet-500/25 text-violet-100' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`} onClick={() => { setGesture(chip.label); setPromptOverride(null); }}>
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-cyan-500/20 bg-black/40 p-3 sm:grid-cols-3">
                <label className="text-xs text-zinc-400">Focale
                  <select className={`${fieldClass} mt-1`} value={lensId} onChange={(e) => { setLensId(e.target.value); setPromptOverride(null); }}>
                    {CAMERA_LENSES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                </label>
                <label className="text-xs text-zinc-400">Éclairage rim
                  <select className={`${fieldClass} mt-1`} value={lightingId} onChange={(e) => { setLightingId(e.target.value); setPromptOverride(null); }}>
                    {LIGHTING_PRESETS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                </label>
                <label className="text-xs text-zinc-400">Moteur 3D
                  <select className={`${fieldClass} mt-1`} value={engineId} onChange={(e) => { setEngineId(e.target.value); setPromptOverride(null); }}>
                    {RENDER_ENGINES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </select>
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-200">
                  <input type="checkbox" disabled={support === 'fan'} checked={support === 'fan' || blackBackground} onChange={(e) => setBlackBackground(e.target.checked)} className="accent-cyan-400" />
                  Fond noir #000000
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-200 sm:col-span-2">
                  <input type="checkbox" disabled={support === 'fan'} checked={support === 'fan' || zeroShadow} onChange={(e) => setZeroShadow(e.target.checked)} className="accent-cyan-400" />
                  Zéro ombre au sol
                </label>
              </div>

              <div className="rounded-2xl border border-pink-500/25 bg-black/40 p-3">
                <label htmlFor="holo-image-provider" className="block text-sm font-semibold text-pink-300">Fournisseur du rendu image</label>
                <select id="holo-image-provider" className={`${fieldClass} mt-2`} value={imageProvider} disabled={!!busy} onChange={(e) => { setImageProvider(e.target.value as 'auto' | 'pollinations'); setPollinationsConsent(false); }}>
                  <option value="auto">Automatique · services habituels</option>
                  <option value="pollinations">Pollinations · clé personnelle</option>
                </select>
                {imageProvider === 'pollinations' && (
                  <label className="mt-2 flex items-start gap-2 text-xs text-amber-200">
                    <input type="checkbox" checked={pollinationsConsent} onChange={(e) => setPollinationsConsent(e.target.checked)} className="mt-0.5" />
                    <span>J’accepte l’envoi du prompt et de la photo à Pollinations et les frais possibles sur mon compte. Le coût dépend du modèle et n’est pas mesuré ni plafonné par Nexus. Vérifie ton solde et les autorisations du jeton.</span>
                  </label>
                )}
                {imageProvider === 'pollinations' && <p className="mt-2 text-xs text-zinc-400">Clé secrète sk_ du Coffre requise. Avec une photo : retouche GPT Image 1 Mini ; sans photo : FLUX.1 Schnell. Aucun repli automatique après un échec. Pollinations est refusé si la rétention zéro est exigée ; selon la configuration du serveur, ce réglage peut ne pas être désactivable.</p>}
              </div>

              <div className="rounded-2xl border border-violet-500/25 bg-black/40 p-3">
                <label htmlFor="holo-video-model" className="block text-sm font-semibold text-violet-100">Modèle vidéo Agnes · 5 s / 720p</label>
                <select id="holo-video-model" className={`${fieldClass} mt-2`} value={videoModelId} disabled={!!busy || !!pendingVideo} onChange={(e) => setVideoModelId(e.target.value)}>
                  {!videoModels.some((m) => m.id === 'agnes:agnes-video-2.5-flash') && <option value="agnes:agnes-video-2.5-flash">Agnes Video 2.5 Flash · gratuit</option>}
                  {videoModels.map((m) => <option key={m.id} value={m.id}>{m.label} · {m.free ? 'gratuit' : 'payant (accord requis)'}</option>)}
                </select>
                <p className="mt-2 text-xs text-zinc-400">Clé Agnes du Coffre requise. Un modèle payant demande ton accord avant la génération.</p>
              </div>

              <button type="button" onClick={() => void optimizePrompt()} disabled={!!busy} className={`${btnBase} w-full bg-gradient-to-r from-cyan-500 to-violet-500 text-black shadow-[0_0_24px_rgba(34,211,238,0.35)]`}>
                {busy === 'prompt' ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>Générer / Optimiser le prompt avec toutes les infos</span>}
              </button>

              <div className="rounded-2xl border border-cyan-500/20 bg-black/40 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-cyan-100">Formalisme du prompt</h2>
                  <div className="flex gap-1">
                    <button type="button" className={`${btnBase} h-9 min-h-9 px-2 text-xs bg-white/5`} onClick={() => void copyText(activeFormalism)}><Copy className="h-3.5 w-3.5" /> {copied ? 'Copié' : 'Copier'}</button>
                    <button type="button" className={`${btnBase} h-9 min-h-9 px-2 text-xs bg-white/5`} onClick={() => triggerDownload(new Blob([activeFormalism], { type: 'text/plain;charset=utf-8' }), `holospin-prompt-${formalismId}.txt`)}>
                      <Download className="h-3.5 w-3.5" /> Télécharger
                    </button>
                  </div>
                </div>
                <div className="mb-2 flex flex-wrap gap-1">
                  {PROMPT_FORMALISMS.map((f) => (
                    <button key={f.id} type="button" onClick={() => setFormalismId(f.id)} className={`${btnBase} h-9 min-h-9 px-2.5 text-xs ${formalismId === f.id ? 'bg-cyan-500/20 text-cyan-100' : 'bg-white/5 text-zinc-400'}`}>{f.label}</button>
                  ))}
                </div>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-black/60 p-3 text-[11px] leading-relaxed text-cyan-50/90">{activeFormalism}</pre>
                <p className="mt-2 text-[11px] text-zinc-500">Le prompt destiné aux moteurs est affiché ici ; tes instructions libres sont conservées telles que saisies.</p>
              </div>

              <label className={`${btnBase} w-full border border-dashed border-violet-500/30 bg-violet-500/5 text-violet-100`}>
                <FolderOpen className="h-4 w-4" /> Importer un fichier Nexus
                <input type="file" accept="image/*,video/*" className="sr-only" onChange={(e) => { onImportFile(e.target.files); e.target.value = ''; }} />
              </label>
            </aside>
          </div>
        )}

        {tab === 'hardware' && (
          <div className="overflow-auto p-4">
            <p className="mb-3 text-xs text-zinc-400">{support === 'fan' ? 'Profils types d’hélices : les chiffres (RPM, LED, lumens) sont indicatifs, pas des fiches constructeur.' : 'Profils d’écran avec résolutions publiques. L’export des moteurs reste en 9:16.'}</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(support === 'fan' ? HOLO_DEVICES : SMARTPHONE_DEVICES).map((item) => {
                const selected = support === 'fan' ? item.id === fanId : item.id === phoneId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => (support === 'fan' ? setFanId(item.id) : setPhoneId(item.id))}
                    className={`rounded-2xl border p-4 text-left transition-colors ${selected ? 'border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_24px_rgba(34,211,238,0.2)]' : 'border-white/10 bg-black/30 hover:border-cyan-500/30'}`}
                  >
                    <p className="font-semibold text-white">{'name' in item ? item.name : item.id}</p>
                    {'profileLabel' in item && <p className="text-[11px] uppercase tracking-wide text-cyan-300/80">{item.profileLabel}</p>}
                    {'targetResolution' in item && <p className="mt-2 text-xs text-zinc-400">{item.targetResolution} · {item.aspectRatio} · {item.bladeCount} pales · {item.rpm} RPM</p>}
                    {'resolutionText' in item && <p className="mt-2 text-xs text-zinc-400">{item.resolutionText} · export 9:16</p>}
                    <p className="mt-1 text-xs text-zinc-500">{'formatNote' in item ? item.formatNote : item.recommendedFov}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'presets' && (
          <div className="overflow-auto p-4">
            <p className="mb-3 text-xs text-zinc-400">Sujets génériques, sans marque. Tu peux ensuite taper le nom que tu veux dans le champ Sujet.</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {HOLO_PRESETS.map((preset) => (
                <button key={preset.id} type="button" onClick={() => applyPreset(preset.id)} className="rounded-2xl border border-white/10 bg-black/30 p-4 text-left transition-colors hover:border-violet-400/40 hover:bg-violet-500/10">
                  <p className="font-semibold text-white">{preset.name}</p>
                  <p className="mt-1 text-xs text-zinc-400">{findEffect(preset.effectId).label} · {preset.cameraFov} · {preset.subject}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'guide' && (
          <div className="overflow-auto p-4 text-sm leading-relaxed text-zinc-300">
            <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-cyan-500/20 bg-black/30 p-5">
              <h2 className="text-lg font-semibold text-white">Formats et fond noir</h2>
              <p>Pour les hélices, le noir est non lumineux, mais pas un canal de transparence. L’aperçu est une simulation : aucune profondeur physique ni compatibilité matérielle n’est garantie. Évite ombres, brouillard et décor.</p>
              <p>La simulation masque les coins pour une hélice simple et respecte les proportions mur ou totem. Le téléchargement est le média original, sans masque, redimensionnement ni conversion : vérifie son format et adapte-le dans le logiciel du fabricant.</p>
              <p>Profil cible indicatif : {exportSpec.formatNote}</p>
              <p>HoloSpin utilise les mêmes routes que les studios image et vidéo. Les préférences de coût du Studio image s’appliquent aux images ; pour une vidéo Agnes payante, un devis et ton accord sont requis avant la génération.</p>
              <p>La bibliothèque est isolée par compte, limitée à 1 Mo, et ne stocke jamais une vidéo en base64.</p>
            </div>
          </div>
        )}

        {tab === 'library' && (
          <div className="overflow-auto p-4">
            {library.length === 0 ? (
              <p className="text-sm text-zinc-400">Pas encore de création dans ce compte. Génère un rendu pour l’y retrouver.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {library.map((item) => (
                  <article key={item.id} className="overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                    <div className="aspect-square bg-black">
                      {item.type === 'video' && item.url ? (
                        <video src={item.url} className="h-full w-full object-contain" muted loop playsInline controls />
                      ) : item.url ? (
                        <img src={item.url} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-zinc-500">Aperçu indisponible</div>
                      )}
                    </div>
                    <div className="space-y-2 p-3">
                      <p className="text-sm font-semibold text-white">{item.subject}</p>
                      <p className="text-[11px] text-zinc-400">{item.targetDevice} · {item.aspectRatio}{item.creditInfo ? ` · ${item.creditInfo}` : ''}</p>
                      <div className="flex flex-wrap gap-1">
                        <button type="button" className={`${btnBase} h-9 min-h-9 px-2 text-xs bg-white/5`} onClick={() => { setGenerated({ url: item.url, isVideo: item.type === 'video', mimeType: item.mimeType, prompt: item.prompt, creditInfo: item.creditInfo }); setSubject(item.subject); setTab('editor'); }}>Voir</button>
                        <button type="button" className={`${btnBase} h-9 min-h-9 px-2 text-xs bg-white/5`} onClick={() => item.url && downloadUrlAsFile(item.url, resolveExportSpec({ support: item.supportType, deviceId: item.supportType === 'fan' ? fanId : phoneId, subject: item.subject, kind: item.type }).filename)}>Export</button>
                        <button type="button" className={`${btnBase} h-9 min-h-9 px-2 text-xs bg-white/5 text-red-300`} onClick={() => setLibrary((prev) => removeLibraryEntry(userId, prev, item.id))}><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="relative z-20 shrink-0 border-t border-cyan-500/20 bg-[#06080f]/95 px-3 py-2 pr-14 backdrop-blur-md sm:py-3 lg:pr-3">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-center">
          {busy ? (
            <button type="button" onClick={stopAll} className={`${btnBase} col-span-2 bg-red-500 text-black sm:col-span-1`}><Square className="h-4 w-4" /> Arrêter{elapsed ? ` · ${elapsed}` : ''}</button>
          ) : null}
          <button type="button" disabled={!!busy} onClick={() => void generateImage()} className={`${btnBase} flex-1 bg-cyan-400 text-black shadow-[0_0_24px_rgba(34,211,238,0.35)]`}>
            {busy === 'image' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
            <span className="sm:hidden">Rendu 3D ({exportSpec.aspectRatio})</span>
            <span className="hidden sm:inline">Générer rendu 3D ({exportSpec.aspectRatio})</span>
          </button>
          {pendingVideo && !busy && <>
            <button type="button" onClick={() => void resumeVideo()} className={`${btnBase} bg-amber-500 text-black`}>Reprendre le suivi vidéo</button>
            <button type="button" onClick={() => {
              if (window.confirm('Abandonner le suivi ? La génération peut continuer chez Agnes et être facturée.')) {
                savePending(null); setError(''); setStatus('Suivi abandonné ; la tâche peut continuer chez Agnes.');
              }
            }} className={`${btnBase} bg-white/10 text-zinc-200`}>Abandonner le suivi</button>
          </>}
          <button type="button" disabled={!!busy || !!pendingVideo} onClick={() => void generateVideo()} className={`${btnBase} flex-1 bg-violet-400 text-black shadow-[0_0_24px_rgba(167,139,250,0.35)]`}>
            {busy === 'video' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
            <span className="sm:hidden">Animation vidéo</span>
            <span className="hidden sm:inline">Générer animation vidéo</span>
          </button>
          <span className="hidden sm:contents">
            <button type="button" onClick={() => void copyText(activeFormalism)} className={`${btnBase} bg-white/10 text-white`}>{copied ? 'Prompt copié' : 'Copier prompt'}</button>
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 pr-2 text-xs text-zinc-400">
          <button type="button" onClick={() => void copyText(activeFormalism)} className="font-medium text-white underline-offset-2 hover:text-cyan-200 hover:underline sm:hidden">{copied ? 'Prompt copié' : 'Copier prompt'}</button>
          <button type="button" className="underline-offset-2 hover:text-cyan-200 hover:underline" onClick={sendToStudio}>Envoyer au Studio vidéo</button>
          <button type="button" className="underline-offset-2 hover:text-cyan-200 hover:underline" onClick={() => void exportCurrent()}>Exporter le média</button>
          {status && <span role="status" className="text-cyan-300">{status}{elapsed && busy ? ` · ${elapsed}` : ''}</span>}
          {error && <span role="alert" className="text-red-300">{error}</span>}
        </div>
      </div>
    </div>
  );
};
