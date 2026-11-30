import { accountCreation, useCreationDraft } from '../../hooks/useCreationDraft';
import { ProgressBar } from '../ProgressBar';
import { takeVideoStudioPrefill, takeVideoStudioPrefillMeta } from '../../lib/videoRemake';
import React, { useState, useEffect, useRef } from 'react';
import {
  Film,
  Sparkles,
  Play,
  Download,
  RefreshCw,
  Clock,
  Layers,
  Image as ImageIcon,
  Music,
  Video,
  CheckCircle2,
  AlertCircle,
  Wand2,
  Sliders,
  ExternalLink,
  ShieldCheck,
  Zap,
  Info,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { askCostConfirmation, CostRefusedError, fetchTariffs, type PublicTariff } from '../../lib/costGuardClient';
import { formatEur } from '../../lib/mediaTariffs';
import { geminiKeyOf, logOmniExpense, pollOmniVideo, startOmniVideo, OmniClientError, type OmniMode } from '../../lib/omniVideoClient';
import { useLaptekTheme } from '../../context/LaptekThemeContext';

export interface AgnesVideoTask {
  id: string;
  videoId: string;
  prompt: string;
  mode: 'text' | 'keyframe' | 'reference';
  size: '360P' | '720P' | '1080P' | '1K' | '2K' | '4K';
  aspectRatio: string;
  seconds: string;
  status: 'processing' | 'completed' | 'failed';
  /** Identifiant tarifaire (ex. agnes:agnes-video-2.5-flash, openrouter:<id>) : sert au suivi et au coût affiché. */
  modelId?: string;
  modelLabel?: string;
  /** Résumé de coût renvoyé par le serveur (« Coût estimé : ≈ 0,12 € »). */
  costText?: string;
  /** Contenu servi par notre proxy (OpenRouter) : récupéré avec la clé de l'utilisateur, jamais persisté en blob. */
  proxyPath?: string;
  videoUrl?: string;
  /** Pourcentage RENVOYÉ par le fournisseur ; absent = inconnu (pas de valeur inventée). */
  progress?: number;
  phase?: 'queued' | 'processing';
  error?: string;
  createdAt: string;
}

interface AgnesVideoStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  onSaveApiKey?: (record: ApiKeyRecord) => void;
}

const STORAGE_KEY = 'agnes_video_studio_tasks_v1';

/** Modèle gratuit par défaut : jamais de dépense sans choix explicite + confirmation. */
const FREE_MODEL_ID = 'agnes:agnes-video-2.5-flash';
const FALLBACK_FREE: PublicTariff = {
  id: FREE_MODEL_ID, provider: 'agnes', model: 'agnes-video-2.5-flash', kind: 'video', label: 'Agnes Video 2.5 Flash', free: true,
  badge: 'Gratuit', defaultQuery: { seconds: 5, resolution: '720p' }, defaultEur: 0, approx: false, resolutions: ['720p'],
  durations: [], minSeconds: 4, maxSeconds: 12, supportsAudio: false, note: '',
};
const DURATION_CHOICES = [3, 4, 5, 6, 8, 10, 12, 15, 20];
/** Formats acceptés par Gemini Omni (doc officielle) : paysage ou vertical. */
const OMNI_ASPECTS = ['16:9', '9:16'];

/** Vrai si le compte de l'utilisateur contient une clé pour ce fournisseur (le gratuit n'en exige pas côté interface). */
function hasKeyFor(provider: string, keys: ApiKeyRecord[]): boolean {
  return keys.some((k) => (k.provider === provider || String(k.service || '').toLowerCase().includes(provider)) && k.key?.trim());
}
function keyOf(provider: string, keys: ApiKeyRecord[]): string {
  return keys.find((k) => (k.provider === provider || String(k.service || '').toLowerCase().includes(provider)) && k.key?.trim())?.key?.trim() || '';
}

const AgnesVideoStudioViewInner: React.FC<AgnesVideoStudioViewProps> = ({
  apiKeys = [],
}) => {
  const { isDark } = useLaptekTheme();
  const agnesApiKey = apiKeys.find(
    (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
  )?.key?.trim() || '';

  // Mode & Prompt
  const prefillMeta = (() => { try { return takeVideoStudioPrefillMeta(); } catch { return null; } })();
  const [mode, setMode] = useState<'text' | 'keyframe' | 'reference'>(prefillMeta?.mode || (prefillMeta?.imageDataUrl ? 'keyframe' : 'text'));
  // Prompt « Recréer cette vidéo » envoyé par l'Analyseur (lu une fois puis effacé).
  const [prompt, setPrompt] = useState(() => takeVideoStudioPrefill() || '');
  const [seconds, setSeconds] = useState<string>('5');
  const [size, setSize] = useState<AgnesVideoTask['size']>('720P');
  const [aspectRatio, setAspectRatio] = useState<string>(prefillMeta?.aspectRatio || '16:9');

  // Modèle (gratuit par défaut) et catalogue tarifaire du serveur
  const [modelId, setModelId] = useState<string>(() => (prefillMeta?.modelId && /^[a-z]+:[\w./-]+$/i.test(prefillMeta.modelId) ? prefillMeta.modelId : FREE_MODEL_ID));
  const [catalog, setCatalog] = useState<PublicTariff[]>([FALLBACK_FREE]);
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  useEffect(() => {
    let alive = true;
    fetchTariffs('video').then((list) => {
      // Cette vue lance Agnes (gratuit d'abord), Gemini Omni (Google, clé de l'utilisateur) et OpenRouter.
      const usable = list.filter((t) => t.provider === 'agnes' || t.provider === 'gemini' || t.provider === 'openrouter');
      if (alive && usable.length) setCatalog(usable);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const tariff = catalog.find((t) => t.id === modelId) || catalog.find((t) => t.id === FREE_MODEL_ID) || FALLBACK_FREE;
  const keyMissing = (t: PublicTariff) => !t.free && !hasKeyFor(t.provider, apiKeys);
  const durationChoices = (() => {
    const base = tariff.durations?.length ? tariff.durations : DURATION_CHOICES.filter((d) => d >= (tariff.minSeconds ?? 1) && d <= (tariff.maxSeconds ?? 20));
    return base.length ? base : [5];
  })();
  const sizeChoices: string[] = tariff.provider === 'agnes'
    ? (tariff.free ? ['720P'] : ['720P', '1080P', '1K', '2K'])
    : (tariff.resolutions?.length ? tariff.resolutions.map((r) => r.toUpperCase()) : ['720P']);
  useEffect(() => {
    if (!durationChoices.map(String).includes(seconds)) setSeconds(String(durationChoices.includes(5) ? 5 : durationChoices[0]));
    if (!sizeChoices.includes(size)) setSize((sizeChoices.includes('720P') ? '720P' : sizeChoices[0]) as any);
    if (tariff.provider === 'gemini' && !OMNI_ASPECTS.includes(aspectRatio)) setAspectRatio('16:9');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelId, catalog]);

  // Keyframe controls
  // Image envoyée par un autre outil (Wild Card, HoloSpin, visuel de document…) : première image en mode Keyframe.
  const [firstFrame, setFirstFrame] = useState(() => (prefillMeta?.imageDataUrl && (prefillMeta.mode ?? 'keyframe') === 'keyframe' ? prefillMeta.imageDataUrl : ''));
  const [lastFrame, setLastFrame] = useState('');

  // Multimodal references
  const [referenceImages, setReferenceImages] = useState<string[]>(() => prefillMeta?.imageDataUrl ? [prefillMeta.imageDataUrl] : []);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [referenceAudios, setReferenceAudios] = useState<string[]>([]);
  const [newAudioUrl, setNewAudioUrl] = useState('');
  const [referenceVideoUrl, setReferenceVideoUrl] = useState('');
  const [videoStartSeconds, setVideoStartSeconds] = useState<number>(0);
  const [videoRequireAudio, setVideoRequireAudio] = useState<boolean>(false);

  // Status & Tasks
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<AgnesVideoTask | null>(null);
  const [tasks, setTasks, storageError] = useCreationDraft<AgnesVideoTask[]>('video-gallery', []);
  const [trackingPaused, setTrackingPaused] = useState(false);
  const trackingStarted = useRef(Date.now());
  const pollingBusy = useRef(false);

  // Polling ref
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

  // Check active tasks
  useEffect(() => {
    if (trackingPaused) return;
    let alive = true;
    const processingTasks = tasks.filter((t) => t.status === 'processing');
    if (processingTasks.length === 0) {
      if (pollingRef.current) clearInterval(pollingRef.current);
      return;
    }

    pollingRef.current = setInterval(async () => {
      if (!alive || pollingBusy.current) return;
      if (Date.now() - trackingStarted.current > 15 * 60 * 1000) {
        setTrackingPaused(true);
        setErrorMsg('Suivi en pause après 15 min. Reprends le suivi du même job : aucune nouvelle génération ne sera lancée.');
        return;
      }
      pollingBusy.current = true;
      try {
      for (const task of processingTasks) {
        try {
          if (task.modelId?.startsWith('gemini:')) {
            const patch = (p: Partial<AgnesVideoTask>) => {
              setTasks((prev) => prev.map((t) => (t.videoId === task.videoId ? { ...t, ...p } : t)));
              setActiveVideo((prev) => (prev && prev.videoId === task.videoId ? { ...prev, ...p } : prev));
            };
            try {
              const st = await pollOmniVideo(task.videoId, { signal: AbortSignal.timeout(20000) });
              if (st.status === 'done') {
                patch({ status: 'completed', proxyPath: st.videoUrl, progress: 100, ...(st.cost?.text ? { costText: st.cost.text } : {}) });
                if (st.cost) logOmniExpense({ cost: st.cost, model: st.model || task.modelId.slice(7), usage: st.usage }, Number(task.seconds));
              } else if (st.status === 'failed') {
                patch({ status: 'failed', error: `${st.error || 'Génération échouée.'}${st.helpUrl ? ` (${st.helpUrl})` : ''}` });
              } else {
                patch({ phase: 'processing' });
              }
            } catch (e) {
              if (e instanceof OmniClientError && e.code === 'NOT_FOUND') patch({ status: 'failed', error: e.message });
              else throw e;
            }
            continue;
          }
          if (task.modelId?.startsWith('openrouter:')) {
            const orKey = keyOf('openrouter', apiKeys);
            const r = await fetch(`/api/media/openrouter-video/status?id=${encodeURIComponent(task.videoId)}`, {
              signal: AbortSignal.timeout(20000),
              headers: orKey ? { Authorization: `Bearer ${orKey}` } : {},
            });
            const d = await r.json().catch(() => ({} as any));
            const patch = (p: Partial<AgnesVideoTask>) => {
              setTasks((prev) => prev.map((t) => (t.videoId === task.videoId ? { ...t, ...p } : t)));
              setActiveVideo((prev) => (prev && prev.videoId === task.videoId ? { ...prev, ...p } : prev));
            };
            if (d.status === 'done') {
              patch({ status: 'completed', proxyPath: d.videoUrl, progress: 100, ...(d.cost?.text ? { costText: d.cost.text } : {}) });
              continue;
            }
            if (d.status === 'failed' || (!r.ok && r.status >= 400 && r.status < 500 && r.status !== 429)) {
              patch({ status: 'failed', error: d.error || 'Génération échouée. Le coût réservé est une estimation : vérifiez votre compte OpenRouter.' });
              continue;
            }
            if (!r.ok && r.status >= 500) throw new Error(`HTTP ${r.status}`);
            patch({ progress: typeof d.progress === 'number' ? d.progress : undefined, phase: d.status === 'processing' ? 'processing' : 'queued' });
            continue;
          }
          const res = await fetch(`/api/media/agnes-video/status?video_id=${encodeURIComponent(task.videoId)}${task.modelId ? `&model=${encodeURIComponent(task.modelId.replace(/^agnes:/, ''))}` : ''}`, {
            signal: AbortSignal.timeout(20000),
            headers: agnesApiKey ? { 'x-api-key': agnesApiKey } : {},
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (!data.ok) throw new Error(data.error || 'Suivi vidéo indisponible');
          if (data.ok) {
            if (data.status === 'completed' && data.videoUrl) {
              setTasks((prev) =>
                prev.map((t) =>
                  t.videoId === task.videoId
                    ? { ...t, status: 'completed', videoUrl: data.videoUrl, progress: 100 }
                    : t
                )
              );
              if (activeVideo?.videoId === task.videoId) {
                setActiveVideo((prev) =>
                  prev ? { ...prev, status: 'completed', videoUrl: data.videoUrl, progress: 100 } : null
                );
              }
            } else if (data.status === 'failed') {
              setTasks((prev) =>
                prev.map((t) =>
                  t.videoId === task.videoId
                    ? { ...t, status: 'failed', error: data.error || 'Génération échouée' }
                    : t
                )
              );
            } else {
              setTasks((prev) =>
                prev.map((t) =>
                  t.videoId === task.videoId
                    ? { ...t, progress: typeof data.progress === 'number' ? data.progress : undefined, phase: 'processing' }
                    : t
                )
              );
            }
          }
        } catch {
          if (alive) {
            setTrackingPaused(true);
            setErrorMsg('Suivi vidéo interrompu (réseau ou service). Reprends le même job depuis ce bouton, sans repayer une génération.');
          }
        }
      }
      } finally { pollingBusy.current = false; }
    }, 3000);

    return () => {
      alive = false;
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [tasks, activeVideo, agnesApiKey, trackingPaused]);

  // Vidéo servie par notre proxy (OpenRouter) : téléchargée avec la clé de l'utilisateur puis lue en local.
  useEffect(() => {
    let revoked: string | null = null;
    let alive = true;
    setResolvedUrl('');
    if (!activeVideo?.proxyPath || activeVideo.videoUrl) return;
    const orKey = activeVideo.modelId?.startsWith('openrouter:') ? keyOf('openrouter', apiKeys) : '';
    fetch(activeVideo.proxyPath, { headers: orKey ? { Authorization: `Bearer ${orKey}` } : {} })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((b) => { if (alive) { revoked = URL.createObjectURL(b); setResolvedUrl(revoked); } })
      .catch(() => { if (alive) setErrorMsg('Vidéo prête mais impossible de la récupérer. Réessayez depuis l’historique.'); });
    return () => { alive = false; if (revoked) URL.revokeObjectURL(revoked); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVideo?.id, activeVideo?.proxyPath, activeVideo?.videoUrl]);

  const handleCreateVideo = async () => {
    if (!prompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setErrorMsg(null);

    try {
      if (keyMissing(tariff)) throw new Error(`Ce modèle payant demande votre clé ${tariff.provider === 'openrouter' ? 'OpenRouter' : tariff.provider === 'gemini' ? 'Gemini (palier payant)' : tariff.provider} (Coffre d’API). Choisissez le modèle gratuit ou ajoutez la clé.`);

      if (tariff.provider === 'gemini') {
        // Gemini Omni : texte → vidéo, image → vidéo, première + dernière image, jusqu'à 6 images de référence. Audio natif inclus.
        let images: string[] = [];
        let omniMode: OmniMode = 'text';
        if (mode === 'keyframe') {
          images = [firstFrame.trim(), lastFrame.trim()].filter(Boolean);
          if (!images.length) throw new Error('En mode Keyframe, ajoute la première image (et la dernière si tu veux une transition).');
          omniMode = images.length === 2 ? 'frames' : 'image';
          if (omniMode === 'frames' && Number(seconds) > 10) throw new Error('Première + dernière image : 10 secondes maximum avec Gemini Omni.');
        } else if (mode === 'reference') {
          if (referenceAudios.length || referenceVideoUrl.trim()) throw new Error('Gemini Omni n’accepte que des images de référence (pas d’audio ni de vidéo importée).');
          images = referenceImages.slice(0, 6);
          if (!images.length) throw new Error('En mode Référence, ajoute au moins une image (6 max avec Gemini Omni).');
          omniMode = images.length === 1 ? 'image' : 'reference';
        }
        const started = await startOmniVideo(
          { prompt: prompt.trim(), seconds: Number(seconds), resolution: size.toLowerCase() as any, aspectRatio: aspectRatio as '16:9' | '9:16', mode: omniMode, images, model: tariff.model },
          { apiKey: geminiKeyOf(apiKeys) }
        );
        const omniTask: AgnesVideoTask = {
          id: `vid_${Date.now()}`, videoId: started.jobId, prompt: prompt.trim(), mode, size, aspectRatio, seconds,
          status: 'processing', phase: 'processing', modelId: tariff.id, modelLabel: tariff.label, costText: started.costText,
          createdAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };
        trackingStarted.current = Date.now();
        setTasks((prev) => [omniTask, ...prev]);
        setActiveVideo(omniTask);
        setIsGenerating(false);
        return;
      }
      // 1) Devis + alerte « payant » : gratuit = aucune étape ; payant = montant, alternative gratuite, Annuler / Continuer.
      const confirmation = await askCostConfirmation({ modelId: tariff.id, seconds: Number(seconds), resolution: size.toLowerCase() });

      if (tariff.provider === 'openrouter') {
        const orRes = await fetch('/api/media/openrouter-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keyOf('openrouter', apiKeys)}` },
          body: JSON.stringify({ prompt: prompt.trim(), model: tariff.model, seconds: Number(seconds), resolution: size.toLowerCase(), aspectRatio, costConfirmToken: confirmation.token }),
        });
        const orData = await orRes.json().catch(() => ({} as any));
        if (!orRes.ok || !orData.taskId) throw new Error(orData.error || `Erreur de génération OpenRouter (${orRes.status}). Rien n’a été facturé.`);
        const orTask: AgnesVideoTask = {
          id: `vid_${Date.now()}`, videoId: orData.taskId, prompt: prompt.trim(), mode, size: size as any, aspectRatio, seconds,
          status: 'processing', progress: undefined, phase: 'queued', modelId: tariff.id, modelLabel: tariff.label, costText: orData.cost?.text,
          createdAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        };
        setTasks((prev) => [orTask, ...prev]);
        setActiveVideo(orTask);
        setIsGenerating(false);
        return;
      }

      const payload: Record<string, any> = {
        prompt: prompt.trim(),
        mode,
        seconds,
        size,
        aspectRatio,
        engine: 'agnes-video',
        model: tariff.model,
        costConfirmToken: confirmation.token,
        customApiKey: agnesApiKey || undefined,
      };

      if (mode === 'keyframe') {
        if (!firstFrame.trim() && !lastFrame.trim()) {
          throw new Error('En mode Keyframe, renseignez au moins la Première Image (first_frame) ou la Dernière Image (last_frame).');
        }
        if (firstFrame.trim()) payload.first_frame = firstFrame.trim();
        if (lastFrame.trim()) payload.last_frame = lastFrame.trim();
      } else if (mode === 'reference') {
        if (referenceImages.length === 0 && referenceAudios.length === 0 && !referenceVideoUrl.trim()) {
          throw new Error('En mode Référence, ajoutez au moins une image, un audio ou une vidéo de référence.');
        }
        if (referenceImages.length > 0) payload.images = referenceImages;
        if (referenceAudios.length > 0) payload.audios = referenceAudios;
        if (referenceVideoUrl.trim()) {
          payload.videos = [
            {
              url: referenceVideoUrl.trim(),
              start_seconds: videoStartSeconds,
              require_audio: videoRequireAudio,
            },
          ];
        }
      }

      const res = await fetch('/api/media/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({ ok: false, error: `Erreur HTTP ${res.status}` }));

      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Erreur de génération Agnes Video (${res.status})`);
      }

      const newTask: AgnesVideoTask = {
        id: `vid_${Date.now()}`,
        videoId: data.videoId || data.taskId || `task_${Date.now()}`,
        prompt: prompt.trim(),
        mode,
        size,
        aspectRatio,
        seconds,
        status: data.videoUrl ? 'completed' : 'processing',
        modelId: tariff.id,
        modelLabel: tariff.label,
        costText: data.cost?.text,
        videoUrl: data.videoUrl || undefined,
        progress: data.videoUrl ? 100 : undefined,
        createdAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      };

      setTasks((prev) => [newTask, ...prev]);
      setActiveVideo(newTask);
      setIsGenerating(false);
    } catch (err: any) {
      setIsGenerating(false);
      setErrorMsg(err instanceof CostRefusedError ? err.message : err?.message || 'Erreur inattendue');
    }
  };

  const handleAddImageRef = () => {
    if (newImageUrl.trim() && referenceImages.length < 8) {
      setReferenceImages([...referenceImages, newImageUrl.trim()]);
      setNewImageUrl('');
    }
  };

  const handleAddAudioRef = () => {
    if (newAudioUrl.trim() && referenceAudios.length < 3) {
      setReferenceAudios([...referenceAudios, newAudioUrl.trim()]);
      setNewAudioUrl('');
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6 animate-in fade-in">
      {/* Banner */}
      <div className={`p-4 sm:p-5 rounded-2xl border ${isDark ? 'border-cyan-500/20 bg-gradient-to-r from-cyan-950/30 via-violet-950/20 to-black/40' : 'border-cyan-200 bg-cyan-50/50'} flex flex-col md:flex-row md:items-center justify-between gap-4`}>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-violet-600 text-white shadow-lg shadow-cyan-500/20 shrink-0">
            <Film className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className={`text-base sm:text-lg font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Studio vidéo — gratuit d’abord
              </h2>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                Payant = alerte + plafond
              </span>
            </div>
            <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Génération vidéo par texte, contrôle d'images clés (Keyframe) et composition multimodale audio/visuelle synchronisée.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className={`px-2.5 py-1 rounded-lg border font-mono ${isDark ? 'border-white/10 bg-white/5 text-zinc-300' : 'border-slate-200 bg-white text-slate-700'}`}>
            {tariff.label}
          </span>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Parameters (Col 7) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Mode Selector */}
          <div className={`rounded-2xl border p-4 sm:p-5 ${isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'} space-y-4`}>
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400 block">
              Mode de génération
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                  mode === 'text'
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300 shadow-md ring-1 ring-cyan-400'
                    : isDark ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5' : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Wand2 className="h-4 w-4 mb-1" />
                <span className="text-xs font-bold">Text-to-Video</span>
                <span className="text-[10px] text-zinc-400">Description textuelle</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('keyframe')}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                  mode === 'keyframe'
                    ? 'border-violet-400 bg-violet-500/20 text-violet-300 shadow-md ring-1 ring-violet-400'
                    : isDark ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5' : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Layers className="h-4 w-4 mb-1" />
                <span className="text-xs font-bold">Keyframe Control</span>
                <span className="text-[10px] text-zinc-400">1ère &amp; dernière image</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('reference')}
                className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                  mode === 'reference'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300 shadow-md ring-1 ring-amber-400'
                    : isDark ? 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5' : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Video className="h-4 w-4 mb-1" />
                <span className="text-xs font-bold">Multimodal Ref</span>
                <span className="text-[10px] text-zinc-400">Images, audio, rythme</span>
              </button>
            </div>

            {/* Prompt input */}
            <div className="space-y-2 pt-2">
              <label className="text-xs font-bold text-zinc-300 flex items-center justify-between">
                <span>Description de la scène &amp; Mouvement de caméra</span>
                <span className="text-[11px] text-zinc-400 font-normal">Sujet + Action + Mouvement + Style</span>
              </label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="Ex: Une rue de métropole futuriste sous une pluie battante, reflets des néons violets sur le bitume, une voiture sportive argentée glissant en travelling fluide, cinématographique 4k..."
                className={`w-full resize-none rounded-xl border p-3.5 text-sm ${isDark ? 'border-white/15 bg-black/50 text-white placeholder-zinc-500 focus:border-cyan-500' : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400 focus:border-cyan-600'} focus:outline-none`}
              />
            </div>

            {/* Keyframe inputs */}
            {mode === 'keyframe' && (
              <div className="space-y-3 p-3.5 rounded-xl border border-violet-500/30 bg-violet-950/10 animate-in fade-in">
                <span className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5" /> Contrôle des images clés (URLs publiques HTTPS ou Data URI)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block">Première Image (first_frame) :</label>
                    <input
                      type="url"
                      value={firstFrame}
                      onChange={(e) => setFirstFrame(e.target.value)}
                      placeholder="https://.../frame-depart.png"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400 mb-1 block">Dernière Image (last_frame) :</label>
                    <input
                      type="url"
                      value={lastFrame}
                      onChange={(e) => setLastFrame(e.target.value)}
                      placeholder="https://.../frame-fin.png"
                      className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-400"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Reference inputs */}
            {mode === 'reference' && (
              <div className="space-y-3 p-3.5 rounded-xl border border-amber-500/30 bg-amber-950/10 animate-in fade-in">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Music className="h-3.5 w-3.5" /> Références Multimodales (Max 8 images, 3 audios, 1 vidéo)
                </span>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="URL image de référence (<Picture N>)..."
                      className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddImageRef}
                      disabled={!newImageUrl.trim() || referenceImages.length >= 8}
                      className="px-3 py-1.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-bold hover:bg-amber-500/30 disabled:opacity-40"
                    >
                      + Image ({referenceImages.length}/8)
                    </button>
                  </div>
                  {referenceImages.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {referenceImages.map((img, idx) => (
                        <span key={idx} className="text-[10px] bg-black/60 border border-white/10 px-2 py-0.5 rounded text-zinc-300 flex items-center gap-1">
                          &lt;Picture {idx + 1}&gt;
                          <button onClick={() => setReferenceImages(referenceImages.filter((_, i) => i !== idx))} className="text-rose-400 font-bold ml-1">×</button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2 pt-2">
                    <input
                      type="url"
                      value={newAudioUrl}
                      onChange={(e) => setNewAudioUrl(e.target.value)}
                      placeholder="URL audio de référence (<Audio N> pour synchronisation)..."
                      className="flex-1 rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddAudioRef}
                      disabled={!newAudioUrl.trim() || referenceAudios.length >= 3}
                      className="px-3 py-1.5 bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 rounded-lg text-xs font-bold hover:bg-cyan-500/30 disabled:opacity-40"
                    >
                      + Audio ({referenceAudios.length}/3)
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Video Parameters & Resolution */}
          <div className={`rounded-2xl border p-4 sm:p-5 ${isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'} space-y-4`}>
            <label className="text-xs font-bold uppercase tracking-wider text-zinc-400 block">
              Format, Durée &amp; Résolution
            </label>

            {/* Modèle : gratuit par défaut, badge de coût, payant seulement avec la clé correspondante */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1.5 block" htmlFor="video-model">Modèle :</label>
              <div className="flex items-center gap-2">
                <select
                  id="video-model"
                  data-testid="video-model"
                  value={tariff.id}
                  onChange={(e) => setModelId(e.target.value)}
                  className={`flex-1 min-w-0 rounded-xl border p-2 text-xs font-semibold ${isDark ? 'border-white/15 bg-black/60 text-white' : 'border-slate-300 bg-white text-slate-900'} focus:outline-none`}
                >
                  {catalog.map((t) => (
                    <option key={t.id} value={t.id} disabled={keyMissing(t)}>
                      {t.label} — {t.badge}{keyMissing(t) ? ` (clé ${t.provider === 'openrouter' ? 'OpenRouter' : t.provider} requise)` : ''}
                    </option>
                  ))}
                </select>
                <span
                  data-testid="video-model-badge"
                  className={`shrink-0 text-[10px] font-extrabold px-2 py-1 rounded-full border ${tariff.free ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-amber-500/15 text-amber-300 border-amber-500/40'}`}
                >
                  {tariff.badge}
                </span>
              </div>
              {tariff.free && tariff.promoNote && <p className="mt-1 text-[10px] text-zinc-500">{tariff.promoNote}</p>}
              {!tariff.free && <p className="mt-1 text-[10px] text-amber-300/80">Une alerte avec le montant s’affichera avant le lancement ; le payant reste désactivé tant que vous n’avez pas fixé un plafond.</p>}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Duration */}
              <div>
                <label className="text-[11px] text-zinc-400 mb-1.5 block">Durée :</label>
                <select
                  value={seconds}
                  onChange={(e) => setSeconds(e.target.value)}
                  className={`w-full rounded-xl border p-2 text-xs font-semibold ${isDark ? 'border-white/15 bg-black/60 text-white' : 'border-slate-300 bg-white text-slate-900'} focus:outline-none`}
                >
                  {durationChoices.map((d) => (
                    <option key={d} value={String(d)}>{d} secondes</option>
                  ))}
                </select>
              </div>

              {/* Resolution Tier */}
              <div>
                <label className="text-[11px] text-zinc-400 mb-1.5 block">Qualité / Size :</label>
                <select
                  value={size}
                  onChange={(e) => setSize(e.target.value as any)}
                  className={`w-full rounded-xl border p-2 text-xs font-semibold ${isDark ? 'border-white/15 bg-black/60 text-white' : 'border-slate-300 bg-white text-slate-900'} focus:outline-none`}
                >
                  {sizeChoices.map((r) => (
                    <option key={r} value={r}>{r}{tariff.free && tariff.provider === 'agnes' ? ' (fixe, gratuit)' : ''}</option>
                  ))}
                </select>
              </div>

              {/* Aspect Ratio */}
              <div className="sm:col-span-2">
                <label className="text-[11px] text-zinc-400 mb-1.5 block">Ratio Cadrage :</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: '16:9', label: '16:9', desc: 'Paysage' },
                    { id: '9:16', label: '9:16', desc: 'Mobile' },
                    { id: '1:1', label: '1:1', desc: 'Carré' },
                    { id: '4:3', label: '4:3', desc: 'Classique' },
                    { id: '3:4', label: '3:4', desc: 'Portrait' },
                    { id: '21:9', label: '21:9', desc: 'Cinéma' },
                  ].filter((r) => tariff.provider !== 'gemini' || OMNI_ASPECTS.includes(r.id)).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAspectRatio(r.id)}
                      className={`px-2 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                        aspectRatio === r.id
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                          : isDark ? 'border-white/10 text-zinc-400 hover:text-white' : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {r.id} <span className="text-[9px] font-normal opacity-75">{r.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {trackingPaused && <button className="p-2 text-amber-300" onClick={() => { trackingStarted.current = Date.now(); setErrorMsg(null); setTrackingPaused(false); }}>Reprendre le suivi (sans nouvelle génération)</button>}
          {(errorMsg || storageError) && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg || storageError}</span>
              </div>
            )}

            {/* Launch button */}
            <button
              type="button"
              onClick={handleCreateVideo}
              disabled={!prompt.trim() || isGenerating}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-600 to-fuchsia-600 text-white font-bold text-sm shadow-lg shadow-cyan-500/20 hover:opacity-95 disabled:opacity-40 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Envoi de la tâche vidéo…</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-white" />
                  <span>{tariff.free ? `Générer la vidéo (${tariff.label}, gratuit)` : `Générer la vidéo (${tariff.badge.replace('Payant ', '')})`}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Preview & Player (Col 5) */}
        <div className="lg:col-span-5 space-y-5">
          <div className={`rounded-2xl border p-5 ${isDark ? 'border-white/10 bg-[#0e101a]' : 'border-slate-200 bg-white'} space-y-4`}>
            <div className="flex items-center justify-between pb-2 border-b border-white/5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                <Play className="h-4 w-4 text-cyan-400" />
                Lecteur &amp; Résultat Vidéo
              </h3>
              {activeVideo && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  activeVideo.status === 'completed'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : activeVideo.status === 'failed'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 animate-pulse'
                }`}>
                  {activeVideo.status === 'completed' ? 'Prêt' : activeVideo.status === 'failed' ? 'Échoué' : 'Rendu en cours...'}
                </span>
              )}
            </div>

            {/* Video Player or Empty State */}
            <div className="aspect-video w-full rounded-xl border border-white/10 bg-black/80 flex items-center justify-center overflow-hidden relative">
              {(activeVideo?.videoUrl || resolvedUrl) ? (
                <video
                  src={activeVideo?.videoUrl || resolvedUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full h-full object-contain"
                />
              ) : activeVideo?.status === 'processing' ? (
                <div className="w-full max-w-md p-6 text-center space-y-3">
                  <ProgressBar
                    id="videoGenProgress"
                    active
                    stages={['Envoi…', 'En file d’attente…', 'Génération…', 'Récupération…']}
                    stageIndex={activeVideo.phase === 'processing' ? 2 : 1}
                    value={typeof activeVideo.progress === 'number' ? activeVideo.progress / 100 : null}
                  />
                  <div>
                    <p className="text-sm font-bold text-white">Génération vidéo asynchrone...</p>
                    <p className="text-xs text-zinc-400 mt-1">ID Tâche : {activeVideo.videoId}</p>
                    <p className="text-[11px] text-cyan-300 mt-2">Interrogation automatique toutes les 3s</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const vid = activeVideo.videoId;
                      setTasks((prev) => prev.map((t) => (t.videoId === vid ? { ...t, status: 'failed', error: 'Suivi arrêté par l’utilisateur.' } : t)));
                      setActiveVideo((prev) => (prev && prev.videoId === vid ? { ...prev, status: 'failed', error: 'Suivi arrêté par l’utilisateur.' } : prev));
                    }}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Arrêter le suivi
                  </button>
                </div>
              ) : (
                <div className="text-center p-6 text-zinc-500 space-y-2">
                  <Film className="h-10 w-10 mx-auto text-zinc-600" />
                  <p className="text-xs">Aucune vidéo générée pour le moment.</p>
                  <p className="text-[11px] text-zinc-600">Sélectionnez vos paramètres et lancez la création.</p>
                </div>
              )}
            </div>

            {activeVideo?.costText && (
              <p data-testid="video-cost-summary" className="text-[11px] text-zinc-400">
                {activeVideo.modelLabel ? `${activeVideo.modelLabel} · ` : ''}{activeVideo.costText}
              </p>
            )}

            {(activeVideo?.videoUrl || resolvedUrl) && (
              <div className="flex items-center gap-2 pt-2">
                <a
                  href={activeVideo?.videoUrl || resolvedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download="agnes_video.mp4"
                  className="flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-xs font-bold hover:bg-cyan-500/30"
                >
                  <Download className="h-3.5 w-3.5" /> Télécharger MP4
                </a>
                <a
                  href={activeVideo?.videoUrl || resolvedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-lg border border-white/10 text-zinc-300 hover:text-white"
                  title="Ouvrir dans un nouvel onglet"
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            )}

            {/* Tasks History list */}
            {tasks.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-white/5">
                <label className="text-[11px] font-bold text-zinc-400 uppercase">
                  Historique des Récents ({tasks.length})
                </label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {tasks.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setActiveVideo(t)}
                      className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex items-center justify-between ${
                        activeVideo?.id === t.id
                          ? 'border-cyan-400 bg-cyan-500/10'
                          : 'border-white/5 bg-white/[0.02] hover:bg-white/5'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-xs font-semibold text-white truncate">{t.prompt}</p>
                        <p className="text-[10px] text-zinc-400">
                          {t.modelLabel ? `${t.modelLabel} • ` : ''}{t.size} • {t.aspectRatio} • {t.seconds}s • {t.createdAt}
                        </p>
                      </div>
                      <span className={`text-[10px] font-bold shrink-0 px-2 py-0.5 rounded ${
                        t.status === 'completed'
                          ? 'text-emerald-400 bg-emerald-500/10'
                          : t.status === 'failed'
                          ? 'text-rose-400 bg-rose-500/10'
                          : 'text-cyan-400 bg-cyan-500/10 animate-pulse'
                      }`}>
                        {t.status === 'completed' ? '✓ Prêt' : t.status === 'failed' ? '✗ Échec' : '⏳ Rendu'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AgnesVideoStudioView = accountCreation(AgnesVideoStudioViewInner);
