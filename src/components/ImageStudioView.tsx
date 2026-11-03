import { ProgressBar } from './ProgressBar';
import React, { useState, useEffect } from 'react';
import {
  Image as ImageIcon,
  Sparkles,
  Download,
  RefreshCw,
  Palette,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Wand2,
  Lock,
  Unlock,
  Dice5,
  Zap,
  SlidersHorizontal,
  LayoutGrid,
  ArrowRight,
  FolderOpen,
  Key,
  ShieldCheck,
  AlertCircle,
  Cpu,
  Gift,
  CheckCircle2,
  Sliders,
  Sparkle,
  Layers,
  HelpCircle,
} from 'lucide-react';
import { ApiKeyRecord } from '../types';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';
import { imageBadge, imageRequestExtras, loadImagePrefs, saveImagePrefs, type ImagePrefs } from '../lib/studioFree';

export interface GeneratedImageItem {
  id: string;
  url: string;
  prompt: string;
  model: string;
  style: string;
  aspectRatio: string;
  seed: number;
  timestamp: string;
  provider?: string;
  mode?: 'generate' | 'edit' | 'upscale' | 'render';
  filter?: string;
  rating?: number;
  tags?: string[];
  /** Résultat réel de la chaîne gratuite : fournisseur, gratuité, filigrane. */
  label?: string;
  tier?: 'free' | 'paid';
  watermark?: boolean;
  costEur?: number;
}

/** Badge « Gratuit / Payant » : affiche le fournisseur réellement utilisé. */
const ImageFreeBadge: React.FC<{ item: Pick<GeneratedImageItem, 'label' | 'model' | 'tier' | 'watermark' | 'costEur'> }> = ({ item }) => {
  const badge = imageBadge(item);
  if (!badge) return null;
  return (
    <span
      title={badge.detail}
      data-testid="image-free-badge"
      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
        badge.tone === 'free'
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      }`}
    >
      {badge.text}
      {item.watermark ? ' · filigrane' : ''}
    </span>
  );
};

const STORAGE_KEY = 'cockpit_image_studio_gallery_v3';

const DEFAULT_GALLERY: GeneratedImageItem[] = [
  {
    id: 'agnes-demo-1',
    url: 'https://platform-outputs.agnes-ai.space/images/t2i/task_EfIOQgu0ihkGw2P47VfscSyR3I8soKvR/output_563e43cfbe6c43aba0a9677518e4c1f6.png',
    prompt: 'A sleek luminous glass cube with soft ambient lighting on dark background, ultra sharp, 8k',
    model: 'Agnes Image 2.0 Flash (exemple)',
    style: '3D Octane / Unreal 5',
    aspectRatio: '1:1',
    seed: 7771,
    timestamp: 'Aujourd’hui 15:30',
    provider: 'agnes',
    tags: ['Exemple', 'Agnes AI', '3D Render'],
  },
];

const STYLE_PRESETS = [
  {
    id: 'social_linkedin',
    name: 'LinkedIn Post & Infographie Pro',
    icon: '💼',
    badge: 'LinkedIn Pro',
    suffix: ', ultra clean professional corporate aesthetic, crisp modern editorial lighting, high dynamic range, executive studio quality, hyper-detailed minimalist composition, 8k resolution',
  },
  {
    id: 'social_insta',
    name: 'Instagram & Carousel Trendy',
    icon: '✨',
    badge: 'Instagram',
    suffix: ', trending on Instagram aesthetic, vibrant warm natural lighting, film photography tone, stylish aesthetic composition, depth of field, high fashion editorial, award-winning visual',
  },
  {
    id: 'social_tiktok',
    name: 'TikTok / Reels Viral Impact',
    icon: '⚡',
    badge: 'TikTok / Story',
    suffix: ', dynamic vertical composition, high saturation neon glow accents, energetic lighting, cinematic video frame still, viral creator studio quality, 4k sharp details',
  },
  {
    id: 'social_fb',
    name: 'Facebook & Bannière Événement',
    icon: '🌐',
    badge: 'Facebook',
    suffix: ', engaging marketing banner style, balanced high contrast composition, clean typography-ready negative space, modern commercial studio lighting, ultra sharp',
  },
  {
    id: 'photo',
    name: 'Photographie 35mm',
    icon: '📸',
    badge: 'Réaliste',
    suffix: ', highly detailed 8k professional photography, 35mm cinematic lens, natural lighting, sharp depth of field, award-winning',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk & Néon',
    icon: '🌆',
    badge: 'Tendance',
    suffix: ', cyberpunk neon aesthetic, glowing neon lights, dark moody atmosphere, volumetric fog, high tech reflections, 8k',
  },
  {
    id: 'octane',
    name: '3D Octane / Unreal 5',
    icon: '💎',
    badge: 'CGI Pro',
    suffix: ', 3D digital art, octane render, unreal engine 5, ray tracing, studio rim lighting, glossy shaders, pristine texture',
  },
  {
    id: 'anime',
    name: 'Anime Japonais HD',
    icon: '🌸',
    badge: 'Shinkai',
    suffix: ', Makoto Shinkai and Ghibli inspired anime art, vivid color grading, celestial sky, exquisite lineart, 4k masterwork',
  },
  {
    id: 'cinema',
    name: 'Plan de Cinéma IMAX',
    icon: '🎬',
    badge: 'Cinématique',
    suffix: ', cinematic movie still, anamorphic lens, color graded, dramatic lighting, shot on 70mm IMAX, film grain',
  },
  {
    id: 'vector',
    name: 'Design Vectoriel & Flat Art',
    icon: '🎨',
    badge: 'Marketing',
    suffix: ', modern minimalist vector illustration, clean lines, flat pastel color palette, elegant UI aesthetic, dribbble top',
  },
];

const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1 Carré', desc: 'Instagram Feed / LinkedIn / Avatar', w: 1024, h: 1024, tag: 'Insta / LinkedIn' },
  { id: '4:5', label: '4:5 Portrait', desc: 'Instagram Post / Facebook Feed (Optimal)', w: 896, h: 1120, tag: 'Insta / FB Feed' },
  { id: '9:16', label: '9:16 Story', desc: 'TikTok / Instagram Reels / Shorts / Stories', w: 720, h: 1280, tag: 'TikTok / Reels' },
  { id: '16:9', label: '16:9 Paysage', desc: 'YouTube Banner / Facebook Cover / Web', w: 1280, h: 720, tag: 'YouTube / Web' },
  { id: '1.91:1', label: '1.91:1 Link', desc: 'LinkedIn & Facebook Post Partage de Lien', w: 1200, h: 630, tag: 'LinkedIn / FB' },
  { id: '4:3', label: '4:3 Standard', desc: 'Article / Slide Présentation / Document', w: 1024, h: 768, tag: 'Slides / Doc' },
];

const INSPIRATION_CATEGORIES = [
  {
    category: '📱 Réseaux Sociaux & Marketing (LinkedIn, Insta, TikTok)',
    prompts: [
      'Visuel percutant LinkedIn : un workspace moderne et épuré avec un laptop en verre holographique, plante verte et café, lumière zénithale douce',
      'Post Instagram lifestyle & tech : une créatrice de contenu souriante avec un smartphone futuriste dans un café branché à Tokyo, golden hour',
      'TikTok / Reels cover dynamique : un jeune entrepreneur dans un décor cyberpunk néon violet et cyan avec des graphiques de croissance lumineux',
      'Bannière publicitaire Facebook : composition 3D minimaliste avec des formes géométriques flottantes dorées et bleu saphir sur fond neutre studio',
    ],
  },
  {
    category: '🚀 Futuriste & Tech (Krea / Flux)',
    prompts: [
      'Un cockpit d’astronef traversant un anneau planétaire avec hologrammes tactiles flottants, reflets bleus et dorés',
      'Un renard mécanique avec engrenages en cuivre et cœur en cristal d’énergie dans un atelier steampunk',
    ],
  },
  {
    category: '🌟 MiniMax Image-01 & Ultra Réalisme',
    prompts: [
      'Portrait hyperréaliste d’un explorateur spatial observant une aurore boréale sur une planète océanique, reflets sur le casque, 8k',
      'Architecture biophilique futuriste intégrant des cascades intérieures et jardins verticaux luxuriants sous une verrière géodésique',
    ],
  },
];

export type ImageEngineType = 'auto' | 'banana' | 'flux' | 'turbo' | 'krea' | 'minimax' | 'h3' | 'agnes';

interface ImageStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  onSaveApiKey?: (record: ApiKeyRecord) => void;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToArtefacts?: (title: string, html: string) => void;
}

export const ImageStudioView: React.FC<ImageStudioViewProps> = ({
  apiKeys = [],
  onSaveApiKey,
  onSendToNotes,
}) => {
  // Navigation & State
  const [activeTab, setActiveTab] = useState<'create' | 'gallery'>('create');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [showNegative, setShowNegative] = useState(false);
  const [selectedStyle, setSelectedStyle] = useState(STYLE_PRESETS[0].id);
  const [selectedRatio, setSelectedRatio] = useState<'1:1' | '4:5' | '9:16' | '16:9' | '1.91:1' | '4:3'>('1:1');
  
  // Engine selection (Agnes AI default premier)
  const [selectedEngine, setSelectedEngine] = useState<ImageEngineType>('auto');
  const [showAdvancedEngine, setShowAdvancedEngine] = useState(false);
  const [imagePrefs, setImagePrefs] = useState<ImagePrefs>(() => loadImagePrefs());
  const updateImagePrefs = (patch: Partial<ImagePrefs>) => {
    setImagePrefs((prev) => {
      const next = { ...prev, ...patch };
      saveImagePrefs(next);
      return next;
    });
  };
  const [agnesModel, setAgnesModel] = useState<'agnes-image-2.0-flash' | 'agnes-image-2.1-flash'>('agnes-image-2.0-flash');
  const [agnesWorkflow, setAgnesWorkflow] = useState<'text-to-image' | 'image-to-image' | 'multi-image'>('text-to-image');
  const [agnesResolution, setAgnesResolution] = useState<'1K' | '2K' | '3K' | '4K'>('1K');
  const [referenceImages, setReferenceImages] = useState<string[]>([]);
  const [inputRefImage, setInputRefImage] = useState<string>('');
  const [kreaModel, setKreaModel] = useState<'krea-1' | 'flux-schnell' | 'flux-dev'>('krea-1');
  const [minimaxPromptOptimizer, setMinimaxPromptOptimizer] = useState(true);

  // Lightbox loading & error states
  const [lightboxImgLoading, setLightboxImgLoading] = useState(true);
  const [lightboxImgError, setLightboxImgError] = useState(false);

  // API Keys modal & quick tokens
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [activeKeyTab, setActiveKeyTab] = useState<'krea' | 'minimax'>('krea');
  
  const kreaKeyRecord = apiKeys.find((k) => k.provider === 'krea');
  const minimaxKeyRecord = apiKeys.find((k) => k.provider === 'minimax');

  const [inputKreaToken, setInputKreaToken] = useState(kreaKeyRecord?.key || '');
  const [inputMinimaxKey, setInputMinimaxKey] = useState(minimaxKeyRecord?.key || '');
  const [kreaStatus, setKreaStatus] = useState<{ ok: boolean; latency?: number; msg?: string; testing?: boolean } | null>(null);
  const [minimaxStatus, setMinimaxStatus] = useState<{ ok: boolean; latency?: number; msg?: string; testing?: boolean } | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  // Sync inputs if props change
  useEffect(() => {
    if (kreaKeyRecord?.key && !inputKreaToken) setInputKreaToken(kreaKeyRecord.key);
    if (minimaxKeyRecord?.key && !inputMinimaxKey) setInputMinimaxKey(minimaxKeyRecord.key);
  }, [kreaKeyRecord?.key, minimaxKeyRecord?.key]);

  // Seed & Generation
  const [customSeed, setCustomSeed] = useState<number | null>(null);
  const [lockSeed, setLockSeed] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEnhancingPrompt, setIsEnhancingPrompt] = useState(false);
  const [enhanceSuccessMsg, setEnhanceSuccessMsg] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  // Gallery
  const [hasLoadedCloud, setHasLoadedCloud] = useState(false);
  const [gallery, setGallery] = useState<GeneratedImageItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_GALLERY;
  });

  // Lightbox
  const [selectedImage, setSelectedImage] = useState<GeneratedImageItem | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [brightness, setBrightness] = useState<number>(100);
  const [contrast, setContrast] = useState<number>(100);

  // Save gallery to local storage
  useEffect(() => {
    try {
      // Les images en data: sont trop lourdes pour le stockage local : elles restent dans la session.
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gallery.filter((g) => !g.url.startsWith('data:'))));
    } catch {}
  }, [gallery]);

  // Test Krea Connection
  const handleTestKrea = async () => {
    setKreaStatus({ ok: false, testing: true });
    try {
      const res = await fetch('/api/krea/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: inputKreaToken }),
      });
      const data = await res.json();
      setKreaStatus({
        ok: data.ok,
        latency: data.latency || 48,
        msg: data.ok ? 'Token Krea.ai validé avec succès !' : data.error || 'Erreur Krea',
        testing: false,
      });
    } catch (e: any) {
      setKreaStatus({
        ok: false,
        msg: e?.message || 'Impossible de joindre le serveur de validation Krea',
        testing: false,
      });
    }
  };

  // Test MiniMax Connection
  const handleTestMinimax = async () => {
    setMinimaxStatus({ ok: false, testing: true });
    try {
      const res = await fetch('/api/minimax/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: inputMinimaxKey }),
      });
      const data = await res.json();
      setMinimaxStatus({
        ok: data.ok,
        latency: data.latency || 52,
        msg: data.ok ? 'Clé MiniMax validée (Crédits gratuits prêts à l’emploi)' : data.error || 'Erreur MiniMax',
        testing: false,
      });
    } catch (e: any) {
      setMinimaxStatus({
        ok: false,
        msg: e?.message || 'Impossible de joindre le serveur MiniMax',
        testing: false,
      });
    }
  };

  // Save Key locally & propagate
  const handleSaveKeys = (provider: 'krea' | 'minimax') => {
    if (provider === 'krea') {
      const record: ApiKeyRecord = {
        id: kreaKeyRecord?.id || 'key-krea-token',
        provider: 'krea',
        service: 'Krea.ai API Token (Studio Image)',
        key: inputKreaToken.trim(),
        date: new Date().toISOString(),
      };
      if (onSaveApiKey) onSaveApiKey(record);
      setSavedFeedback('Token Krea.ai enregistré !');
      setTimeout(() => setSavedFeedback(null), 2500);
    } else {
      const record: ApiKeyRecord = {
        id: minimaxKeyRecord?.id || 'key-minimax-api',
        provider: 'minimax',
        service: 'MiniMax API Key (Hailuo AI)',
        key: inputMinimaxKey.trim(),
        date: new Date().toISOString(),
      };
      if (onSaveApiKey) onSaveApiKey(record);
      setSavedFeedback('Clé MiniMax enregistrée !');
      setTimeout(() => setSavedFeedback(null), 2500);
    }
  };

  // AI Prompt Enhancer via Multi-Model Orchestrator
  const handleEnhancePrompt = async () => {
    if (!prompt.trim() || isEnhancingPrompt) return;
    setIsEnhancingPrompt(true);
    setEnhanceSuccessMsg(false);

    try {
      const activeStyleObj = STYLE_PRESETS.find((s) => s.id === selectedStyle);
      const userPrompt = `Tu es un directeur artistique et ingénieur de prompt d'élite spécialisé dans Agnes Image 2.0 Flash (Artificial Analysis Top 20, ELO 1,184).
Transforme et sublime le prompt suivant en une description visuelle ultra-détaillée, percutante et saisissante en ANGLAIS :
"${prompt.trim()}"

Style souhaité : ${activeStyleObj?.name || 'Photorealism'}.
Format : ${selectedRatio}.
Moteur cible : AGNES IMAGE 2.0 FLASH (Top 20 Mondial).

Directives de composition :
1. Précise le sujet principal, la composition scénique, l'éclairage volumétrique, les textures matérielles, les contrastes et l'atmosphère chromatique.
2. Renvoie UNIQUEMENT le prompt enrichi en anglais sans guillemets, sans politesses, sans texte d'accompagnement.`;

      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'enhance-p',
            role: 'user',
            content: userPrompt,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel: 'agnes/agnes-2.5-flash',
        apiKeys,
        systemInstruction: 'Tu es un directeur artistique et ingénieur de prompt d élite pour IA générative d images.',
      });

      if (result.text && result.text.trim()) {
        setPrompt(result.text.trim());
        setEnhanceSuccessMsg(true);
        setTimeout(() => setEnhanceSuccessMsg(false), 3000);
      } else {
        const enriched = `${prompt.trim()}, highly detailed, 8k resolution, volumetric dramatic lighting, photorealistic textures, masterwork octane render`;
        setPrompt(enriched);
      }
    } catch {
      const enriched = `${prompt.trim()}, highly detailed, 8k resolution, volumetric dramatic lighting, photorealistic textures, masterwork octane render`;
      setPrompt(enriched);
    } finally {
      setIsEnhancingPrompt(false);
    }
  };

  // Main Image Generation Handler
  const handleGenerate = async (overrideSeed?: number) => {
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setGenError(null);

    const activeRatioObj = ASPECT_RATIOS.find((r) => r.id === selectedRatio) || ASPECT_RATIOS[0];
    const activeStyleObj = STYLE_PRESETS.find((s) => s.id === selectedStyle);

    let enrichedPrompt = prompt.trim();
    if (activeStyleObj && !enrichedPrompt.includes(activeStyleObj.suffix)) {
      enrichedPrompt += activeStyleObj.suffix;
    }

    if (showNegative && negativePrompt.trim()) {
      enrichedPrompt += ` (negative: ${negativePrompt.trim()})`;
    }

    const seed =
      overrideSeed ??
      (lockSeed && customSeed !== null ? customSeed : Math.floor(Math.random() * 1_000_000));
    if (!lockSeed) setCustomSeed(seed);

    try {
      const engineToUse = selectedEngine;
      const customKey =
        engineToUse === 'agnes' || engineToUse === 'auto'
          ? apiKeys.find((k) => (k.provider === 'agnes' || k.service.toLowerCase().includes('agnes')) && k.key?.trim())?.key
          : engineToUse === 'banana'
          ? apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key
          : engineToUse === 'krea'
          ? inputKreaToken || kreaKeyRecord?.key
          : engineToUse === 'minimax'
          ? inputMinimaxKey || minimaxKeyRecord?.key
          : undefined;

      const geminiHeaderKey = apiKeys.find((k) => (k.provider === 'gemini' || k.provider === 'google') && k.key?.trim())?.key;
      const res = await fetch('/api/media/generate-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(geminiHeaderKey ? { 'x-gemini-api-key': geminiHeaderKey } : {}),
        },
        body: JSON.stringify({
          prompt: enrichedPrompt,
          engine: engineToUse,
          model: engineToUse === 'agnes' ? agnesModel : undefined,
          resolution: engineToUse === 'agnes' ? agnesResolution : undefined,
          images: engineToUse === 'agnes' && (agnesWorkflow === 'image-to-image' || agnesWorkflow === 'multi-image') ? referenceImages : undefined,
          aspectRatio: selectedRatio,
          seed,
          customApiKey: customKey,
          style: activeStyleObj?.name || 'Standard',
          ...imageRequestExtras(imagePrefs),
        }),
      });

      const data = await res.json().catch(() => ({ ok: false, error: `Erreur serveur (${res.status})` }));

      if (!res.ok || !data.ok || !data.imageUrl) {
        throw new Error(data.error || `Erreur de génération d'image (${res.status})`);
      }

      const newItem: GeneratedImageItem = {
        id: `img_${Date.now()}_${seed}`,
        url: data.imageUrl,
        prompt: prompt.trim(),
        model:
          data.model ||
          (engineToUse === 'agnes'
            ? 'Agnes Image 2.1 Flash'
            : engineToUse === 'banana'
            ? 'Gemini 3.1 Flash Image'
            : engineToUse === 'krea'
            ? 'Krea.ai 1 Pro'
            : engineToUse === 'minimax'
            ? 'MiniMax Image-01'
            : engineToUse === 'turbo'
            ? 'SDXL Turbo Rapide'
            : 'Image générée'),
        style: activeStyleObj?.name || 'Standard',
        aspectRatio: selectedRatio,
        seed: data.seed || seed,
        timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        provider: data.engine || engineToUse,
        label: typeof data.label === 'string' ? data.label : undefined,
        tier: data.tier === 'free' || data.tier === 'paid' ? data.tier : undefined,
        watermark: data.watermark === true,
        costEur: typeof data.costEur === 'number' ? data.costEur : undefined,
        tags: [activeStyleObj?.name || 'Création', selectedRatio],
      };

      setGallery((prev) => [newItem, ...prev]);
      setSelectedImage(newItem);
      setIsGenerating(false);
      setGenError(null);
    } catch (err: any) {
      setIsGenerating(false);
      setGenError(err?.message || 'Erreur inattendue lors de la génération.');
    }
  };

  // Download Handler
  const handleDownload = async (item: GeneratedImageItem) => {
    try {
      const resp = await fetch(item.url);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const cleanPrompt = item.prompt.slice(0, 20).replace(/[^a-zA-Z0-9]/g, '_');
      a.download = `studio_image_${cleanPrompt}_${item.seed}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      window.open(item.url, '_blank');
    }
  };

  const handleCopyPrompt = (item: GeneratedImageItem) => {
    navigator.clipboard.writeText(item.prompt);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDelete = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setGallery((prev) => prev.filter((i) => i.id !== id));
    if (selectedImage?.id === id) setSelectedImage(null);
  };

  const handleRemix = (item: GeneratedImageItem) => {
    setPrompt(item.prompt);
    const styleObj = STYLE_PRESETS.find((s) => s.name === item.style);
    if (styleObj) setSelectedStyle(styleObj.id);
    if (['1:1', '4:5', '9:16', '16:9', '1.91:1', '4:3'].includes(item.aspectRatio)) {
      setSelectedRatio(item.aspectRatio as any);
    }
    const newSeed = Math.floor(Math.random() * 1_000_000);
    setCustomSeed(newSeed);
    setActiveTab('create');
    handleGenerate(newSeed);
  };

  const handleSendToNotesStudio = (item: GeneratedImageItem) => {
    if (onSendToNotes) {
      const content = `### Rendu Visuel : ${item.prompt.slice(0, 40)}...\n\n- **Moteur / Modèle :** ${item.model}\n- **Style :** ${item.style}\n- **Format :** ${item.aspectRatio}\n- **Seed :** ${item.seed}\n\n![Image](${item.url})\n\n**Prompt complet :**\n> ${item.prompt}`;
      onSendToNotes(`Image: ${item.prompt.slice(0, 30)}`, content);
    }
  };

  // Filtered gallery
  const filteredGallery = gallery.filter((item) => {
    const matchSearch =
      searchQuery === '' ||
      item.prompt.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.style.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.model && item.model.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchFilter =
      activeFilter === 'all' ||
      item.style.includes(activeFilter) ||
      item.aspectRatio === activeFilter ||
      (item.provider && item.provider === activeFilter);
    return matchSearch && matchFilter;
  });

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="imageStudioContainer">
      {/* Top Banner & Mode Selector */}
      

      {/* VIEW: CREATE & GENERATE */}
      {activeTab === 'create' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Prompting Workshop (Col 7) */}
          <div className="lg:col-span-7 space-y-5">
            {/* Prompt Input Box */}
            <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-violet-400" />
                  Description de votre vision créative
                </label>
                <button
                  type="button"
                  onClick={() => setShowNegative(!showNegative)}
                  className="text-xs text-zinc-400 hover:text-violet-300 transition-colors"
                >
                  {showNegative ? '− Masquer prompt négatif' : '+ Éléments à exclure (Negative)'}
                </button>
              </div>

              <div className="relative">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Décrivez précisément ce que vous souhaitez générer (ex: Une cité futuriste sous un dôme de verre sur Mars au coucher du soleil, brume pourpre, véhicules volants holographiques, reflets dorés)..."
                  rows={4}
                  className="w-full resize-none rounded-xl border border-white/15 bg-black/50 p-4 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
                  id="imageStudioPrompt"
                />

                {/* AI Prompt Enhancer Button */}
                <div className="absolute bottom-3 right-3 flex items-center gap-2">
                  {enhanceSuccessMsg && (
                    <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1 animate-in fade-in">
                      <Check className="h-3 w-3" /> Prompt enrichi !
                    </span>
                  )}
                  <button
                    onClick={handleEnhancePrompt}
                    disabled={!prompt.trim() || isEnhancingPrompt}
                    className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 px-3 py-1.5 text-xs font-bold text-white shadow-md hover:opacity-90 disabled:opacity-40 transition-all"
                    title="Enrichir et sublimer la description avec Gemini"
                  >
                    {isEnhancingPrompt ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>Enrichissement...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                        <span>Enrichir par IA</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Negative Prompt */}
              {showNegative && (
                <div className="space-y-1.5 animate-in fade-in">
                  <label className="text-[11px] font-semibold text-rose-300">
                    Mots-clés à bannir (Negative Prompt) :
                  </label>
                  <input
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="ex: flou, déformation, texte, filigrane, mauvaise anatomie, basse résolution..."
                    className="w-full rounded-xl border border-rose-500/30 bg-rose-950/20 px-3.5 py-2 text-xs text-rose-200 placeholder-rose-400/40 focus:border-rose-400 focus:outline-none"
                  />
                </div>
              )}

              {/* Inspiration Ideas by Category */}
              <div className="space-y-2 pt-1 border-t border-white/5">
                <span className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider block">
                  💡 Suggestions de thèmes & Inspirations :
                </span>
                <div className="space-y-1.5">
                  {INSPIRATION_CATEGORIES.map((cat, idx) => (
                    <div key={idx} className="space-y-1">
                      <span className="text-[10px] text-violet-400 font-bold">{cat.category}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {cat.prompts.map((p, pIdx) => (
                          <button
                            key={pIdx}
                            onClick={() => setPrompt(p)}
                            className="rounded-lg border border-white/5 bg-white/[0.02] hover:bg-white/10 hover:border-violet-500/40 px-2.5 py-1 text-[11px] text-zinc-300 text-left transition-all truncate max-w-full"
                          >
                            "{p.slice(0, 60)}..."
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Style Selector Grid */}
            <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                  <Palette className="h-4 w-4 text-cyan-400" />
                  Style Artistique Appliqué ({STYLE_PRESETS.length})
                </label>
                <span className="text-[11px] text-zinc-400">Cliquez pour appliquer</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {STYLE_PRESETS.map((st) => {
                  const isSelected = selectedStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      onClick={() => setSelectedStyle(st.id)}
                      className={`flex flex-col items-start justify-between rounded-xl p-3 border transition-all text-left ${
                        isSelected
                          ? 'border-violet-400 bg-violet-600/20 ring-1 ring-violet-400 shadow-md shadow-violet-600/20'
                          : 'border-white/10 bg-white/[0.02] hover:bg-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <span className="text-base">{st.icon}</span>
                        <span className="text-[9px] font-bold text-violet-300 bg-violet-500/10 px-1.5 py-0.5 rounded">
                          {st.badge}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-white leading-tight">{st.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Parameters & Engine Selection (Col 5) */}
          <div className="lg:col-span-5 space-y-5">
            {/* Parameters Control Box */}
            <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-white/5">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-violet-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Moteur &amp; rendu
                  </h3>
                </div>
                <button
                  onClick={() => setShowKeyModal(true)}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-semibold"
                >
                  <Key className="h-3 w-3" /> Clés API
                </button>
              </div>

              {/* Mode simple : création automatique, gratuit d'abord */}
              <div
                className={`rounded-2xl border p-3.5 space-y-3 ${
                  selectedEngine === 'auto' || !showAdvancedEngine
                    ? 'border-emerald-400/60 bg-emerald-950/20'
                    : 'border-white/10 bg-white/[0.02]'
                }`}
                data-testid="image-auto-mode"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-emerald-400" /> Création automatique
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    Gratuit d’abord
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  L’appli essaie d’abord les services gratuits (Agnes, Cloudflare FLUX, Gemini) et vous indique celui qui a servi.
                </p>
                <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={imagePrefs.allowPublicFree}
                    onChange={(e) => updateImagePrefs({ allowPublicFree: e.target.checked })}
                  />
                  <span>
                    Si aucun service gratuit avec clé n’est disponible, utiliser le service public gratuit Pollinations
                    <span className="text-zinc-500"> (image avec filigrane ; votre texte est envoyé à un service public, sans vos secrets).</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={imagePrefs.allowPaid}
                    onChange={(e) => updateImagePrefs({ allowPaid: e.target.checked })}
                  />
                  <span>
                    Autoriser un dernier secours payant
                    <span className="text-zinc-500"> (environ 0,03 € par image, plafonné chaque jour ; désactivé par défaut).</span>
                  </span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !showAdvancedEngine;
                  setShowAdvancedEngine(next);
                  if (!next) setSelectedEngine('auto');
                }}
                className="w-full text-left text-[11px] font-semibold text-zinc-400 hover:text-white flex items-center justify-between rounded-lg border border-white/10 px-3 py-2 cursor-pointer"
                aria-expanded={showAdvancedEngine}
                data-testid="image-advanced-toggle"
              >
                <span>Options avancées (choisir un moteur : Agnes, Krea, MiniMax)</span>
                <span>{showAdvancedEngine ? '▲' : '▼'}</span>
              </button>

              {showAdvancedEngine && (
              <>
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-zinc-400 block">
                  Moteur choisi à la main :
                </label>
                <button
                  type="button"
                  onClick={() => setSelectedEngine('agnes')}
                  className={`w-full rounded-2xl p-3 border text-left transition-all cursor-pointer ${
                    selectedEngine === 'agnes'
                      ? 'border-fuchsia-400 bg-fuchsia-950/30 ring-1 ring-fuchsia-400'
                      : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-fuchsia-200 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-fuchsia-400" /> Agnes Image
                    </span>
                    <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Gratuit (offre Agnes)
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300">
                    Pour retoucher une image, utiliser des images de référence ou choisir la résolution (1K à 4K).
                  </p>
                </button>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {/* Krea AI */}
                  <button
                    onClick={() => setSelectedEngine('krea')}
                    className={`rounded-xl p-2.5 border text-left transition-all cursor-pointer ${
                      selectedEngine === 'krea'
                        ? 'border-violet-400 bg-violet-600/25 ring-1 ring-violet-400'
                        : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs font-bold text-violet-200">Krea.ai</span>
                      <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-violet-500/20 text-violet-300">
                        Token
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400">Krea 1 Pro</p>
                  </button>

                  {/* MiniMax */}
                  <button
                    onClick={() => setSelectedEngine('minimax')}
                    className={`rounded-xl p-2.5 border text-left transition-all cursor-pointer ${
                      selectedEngine === 'minimax'
                        ? 'border-emerald-400 bg-emerald-600/25 ring-1 ring-emerald-400'
                        : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs font-bold text-emerald-200">MiniMax</span>
                      <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                        Image-01
                      </span>
                    </div>
                    <p className="text-[10px] text-zinc-400">Hailuo AI</p>
                  </button>
                </div>
              </div>

              {/* Agnes AI Dedicated Suite Controls */}
              {selectedEngine === 'agnes' && (
                <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-b from-fuchsia-950/20 to-black/40 p-4 space-y-3.5 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-white/5">
                    <span className="text-xs font-bold text-fuchsia-300 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" /> Paramètres Agnes Image API Hub
                    </span>
                    <a
                      href="https://www.agnes-ai.com/en/docs/agnes-image-20-flash"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-fuchsia-400 hover:underline flex items-center gap-1"
                    >
                      Doc Officielle <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>

                  {/* Workflow mode */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-zinc-300 block">
                      Workflow de Rendu :
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'text-to-image', label: 'Text-to-Image', desc: 'Création pure' },
                        { id: 'image-to-image', label: 'Retouche Img', desc: 'Édition guidée' },
                        { id: 'multi-image', label: 'Multi-Images', desc: 'Composition' },
                      ].map((wf) => (
                        <button
                          key={wf.id}
                          type="button"
                          onClick={() => setAgnesWorkflow(wf.id as any)}
                          className={`p-2 rounded-xl border text-center transition-all cursor-pointer ${
                            agnesWorkflow === wf.id
                              ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200 font-bold shadow'
                              : 'border-white/5 bg-black/40 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <div className="text-[11px] font-semibold leading-tight">{wf.label}</div>
                          <div className="text-[9px] text-zinc-400">{wf.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Model Choice & Resolution Tier */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 mb-1 block">Modèle :</label>
                      <select
                        value={agnesModel}
                        onChange={(e) => setAgnesModel(e.target.value as any)}
                        className="w-full rounded-xl border border-white/10 bg-black/60 p-2 text-xs text-white focus:outline-none focus:border-fuchsia-400 font-semibold"
                      >
                        <option value="agnes-image-2.0-flash">Agnes Image 2.0 Flash</option>
                        <option value="agnes-image-2.1-flash">Agnes Image 2.1 Flash (HD)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 mb-1 block">Résolution :</label>
                      <div className="grid grid-cols-4 gap-1">
                        {(['1K', '2K', '3K', '4K'] as const).map((resTier) => (
                          <button
                            key={resTier}
                            type="button"
                            onClick={() => setAgnesResolution(resTier)}
                            className={`py-1.5 rounded-lg border text-center text-xs font-bold transition-all cursor-pointer ${
                              agnesResolution === resTier
                                ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200'
                                : 'border-white/5 bg-black/40 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {resTier}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Reference Image input for Img-to-Img or Multi-Img */}
                  {(agnesWorkflow === 'image-to-image' || agnesWorkflow === 'multi-image') && (
                    <div className="space-y-2 p-3 rounded-xl border border-fuchsia-500/20 bg-black/40 animate-in fade-in">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-fuchsia-300">
                          {agnesWorkflow === 'image-to-image' ? 'Image Source (extra_body.image) :' : 'Images de Référence (Composition) :'}
                        </span>
                        <span className="text-[10px] text-zinc-400">{referenceImages.length} image(s)</span>
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={inputRefImage}
                          onChange={(e) => setInputRefImage(e.target.value)}
                          placeholder="URL publique HTTPS de l'image..."
                          className="flex-1 rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-fuchsia-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (inputRefImage.trim()) {
                              setReferenceImages([...referenceImages, inputRefImage.trim()]);
                              setInputRefImage('');
                            }
                          }}
                          disabled={!inputRefImage.trim()}
                          className="px-3 py-1.5 bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 rounded-lg text-xs font-bold hover:bg-fuchsia-500/30 disabled:opacity-40"
                        >
                          + Ajouter
                        </button>
                      </div>

                      {/* File upload button */}
                      <div>
                        <label className="text-[11px] text-zinc-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5">
                          <ImageIcon className="h-3.5 w-3.5 text-fuchsia-400" />
                          <span>Ou importer un fichier local (PNG / JPEG)</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    setReferenceImages([...referenceImages, reader.result]);
                                  }
                                };
                                reader.readAsDataURL(file);
                              }
                            }}
                          />
                        </label>
                      </div>

                      {referenceImages.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {referenceImages.map((img, idx) => (
                            <div key={idx} className="relative group w-14 h-14 rounded-lg overflow-hidden border border-white/20">
                              <img src={img} alt={`Ref ${idx + 1}`} className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => setReferenceImages(referenceImages.filter((_, i) => i !== idx))}
                                className="absolute inset-0 bg-black/70 text-rose-300 font-bold opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-xs"
                              >
                                × Supprimer
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 text-[11px] text-emerald-400">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Toutes les résolutions 1K, 2K, 3K, 4K sont gratuites (0$)
                    </span>
                  </div>
                </div>
              )}

              {/* Sub-engine specific controls */}
              {selectedEngine === 'krea' && (
                <div className="rounded-xl border border-violet-500/20 bg-violet-950/20 p-3 space-y-2 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-violet-300">Modèle Krea.ai :</span>
                    <a
                      href="https://www.krea.ai/docs/api-reference/introduction"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-violet-400 hover:underline flex items-center gap-1"
                    >
                      Doc API Krea <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    {[
                      { id: 'krea-1', label: 'Krea 1 Pro' },
                      { id: 'flux-schnell', label: 'Flux Schnell' },
                      { id: 'flux-dev', label: 'Flux Dev' },
                    ].map((km) => (
                      <button
                        key={km.id}
                        type="button"
                        onClick={() => setKreaModel(km.id as any)}
                        className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold border transition-all ${
                          kreaModel === km.id
                            ? 'bg-violet-600 border-violet-400 text-white shadow'
                            : 'bg-black/30 border-white/5 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {km.label}
                      </button>
                    ))}
                  </div>
                  {!(inputKreaToken || kreaKeyRecord?.key) && (
                    <div className="flex items-center justify-between pt-1 border-t border-violet-500/20 text-[10px] text-amber-300">
                      <span>Token Krea.ai non renseigné</span>
                      <button
                        onClick={() => {
                          setActiveKeyTab('krea');
                          setShowKeyModal(true);
                        }}
                        className="underline font-bold text-violet-300"
                      >
                        Ajouter mon Token
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedEngine === 'minimax' && (
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3 space-y-2 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-emerald-300">Modèle MiniMax : Image-01</span>
                    <a
                      href="https://platform.minimax.io/docs/api-reference/api-overview"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      Doc MiniMax <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={minimaxPromptOptimizer}
                      onChange={(e) => setMinimaxPromptOptimizer(e.target.checked)}
                      className="rounded accent-emerald-500"
                    />
                    <span>Activer l’optimiseur de prompt automatique IA MiniMax</span>
                  </label>
                  {!(inputMinimaxKey || minimaxKeyRecord?.key) && (
                    <div className="flex items-center justify-between pt-1 border-t border-emerald-500/20 text-[10px] text-amber-300">
                      <span>Clé MiniMax non configurée</span>
                      <button
                        onClick={() => {
                          setActiveKeyTab('minimax');
                          setShowKeyModal(true);
                        }}
                        className="underline font-bold text-emerald-300"
                      >
                        Obtenir mes Crédits Gratuits
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Aspect Ratio */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-zinc-400 block">
                  Format d'Image & Réseaux Sociaux :
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ASPECT_RATIOS.map((ratio) => (
                    <button
                      key={ratio.id}
                      onClick={() => setSelectedRatio(ratio.id as any)}
                      className={`rounded-xl p-2.5 border text-left transition-all ${
                        selectedRatio === ratio.id
                          ? 'border-violet-400 bg-violet-600/20 text-white font-bold ring-1 ring-violet-400'
                          : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-white">{ratio.label}</span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-cyan-300">
                          {ratio.tag}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400">
                        <span className="truncate">{ratio.desc}</span>
                        <span className="font-mono text-[9px] text-zinc-500 shrink-0 ml-1">
                          {ratio.w}x{ratio.h}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              </>
              )}

              {/* Seed Lock & Randomization */}
              <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs text-zinc-400">
                <div className="flex items-center gap-1.5">
                  <Dice5 className="h-4 w-4 text-violet-400" />
                  <span>Seed : {customSeed !== null ? customSeed : 'Aléatoire'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setLockSeed(!lockSeed)}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                    lockSeed
                      ? 'bg-violet-600/30 border border-violet-500/40 text-violet-200'
                      : 'bg-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  {lockSeed ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  <span>{lockSeed ? 'Seed figée' : 'Graine aléatoire'}</span>
                </button>
              </div>

              {/* Error feedback banner if any */}
              {genError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-300 flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Échec de la génération :</p>
                    <p className="text-[11px] opacity-90">{genError}</p>
                    {selectedEngine === 'krea' && (
                      <button
                        onClick={() => {
                          setActiveKeyTab('krea');
                          setShowKeyModal(true);
                        }}
                        className="text-[10px] underline text-violet-300 font-bold block pt-1"
                      >
                        Vérifier mon Token API Krea.ai
                      </button>
                    )}
                    {selectedEngine === 'minimax' && (
                      <button
                        onClick={() => {
                          setActiveKeyTab('minimax');
                          setShowKeyModal(true);
                        }}
                        className="text-[10px] underline text-emerald-300 font-bold block pt-1"
                      >
                        Vérifier ma Clé MiniMax / Hailuo
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Action Button */}
              <button
                onClick={() => handleGenerate()}
                disabled={!prompt.trim() || isGenerating}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 py-3.5 text-sm font-bold text-white shadow-xl shadow-violet-600/30 hover:opacity-95 disabled:opacity-40 transition-all cursor-pointer"
                id="generateImageBtn"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-white" />
                    <span>Création en cours…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    <span>
                      {selectedEngine === 'auto'
                        ? 'Créer l’image (gratuit d’abord)'
                        : `Créer avec ${
                            selectedEngine === 'krea' ? 'Krea.ai' : selectedEngine === 'minimax' ? 'MiniMax' : 'Agnes Image'
                          }`}
                    </span>
                  </>
                )}
              </button>
              <ProgressBar id="imageGenProgress" active={isGenerating} label="Génération de l’image…" />
            </div>

            {/* Last Created Showcase Quick Card */}
            {gallery.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-[#0e101a] p-4 shadow-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Dernière Création ({gallery[0].model})
                  </span>
                  <button
                    onClick={() => setActiveTab('gallery')}
                    className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-0.5"
                  >
                    <span>Voir tout ({gallery.length})</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>

                <ImageFreeBadge item={gallery[0]} />
                <div
                  className="relative aspect-video rounded-xl overflow-hidden bg-black/40 border border-white/10 cursor-pointer group"
                  onClick={() => setSelectedImage(gallery[0])}
                >
                  <img
                    src={gallery[0].url}
                    alt={gallery[0].prompt}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-3">
                    <p className="text-xs text-white line-clamp-1 font-medium">
                      {gallery[0].prompt}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW: GALLERY & LIGHTBOX */}
      {activeTab === 'gallery' && (
        <div className="space-y-5">
          {/* Filter and Search Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0e101a] p-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Toutes les créations' },
                { id: 'krea', label: '✨ Krea.ai' },
                { id: 'minimax', label: '🌟 MiniMax' },
                { id: 'LinkedIn', label: '💼 LinkedIn' },
                { id: 'Instagram', label: '✨ Instagram' },
                { id: 'TikTok', label: '⚡ TikTok' },
                { id: '1:1', label: '1:1' },
                { id: '16:9', label: '16:9' },
                { id: '9:16', label: '9:16' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveFilter(f.id)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                    activeFilter === f.id
                      ? 'bg-violet-600/30 border border-violet-400 text-violet-200 font-bold'
                      : 'bg-white/5 border border-white/5 text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher prompt ou modèle..."
                className="rounded-lg border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
              />
              {gallery.length > 0 && (
                <button
                  onClick={() => {
                    if (window.confirm('Voulez-vous supprimer toutes les images enregistrées ?')) {
                      setGallery([]);
                    }
                  }}
                  className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-900/40"
                  title="Vider la galerie"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Images Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredGallery.map((item) => (
              <div
                key={item.id}
                className="group relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d0e17] shadow-lg hover:border-violet-500/50 transition-all flex flex-col justify-between"
              >
                <div
                  className="relative aspect-square cursor-pointer overflow-hidden bg-black/50"
                  onClick={() => setSelectedImage(item)}
                >
                  <img
                    src={item.url}
                    alt={item.prompt}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload(item);
                      }}
                      className="rounded-lg bg-black/70 p-1.5 text-white hover:bg-violet-600 transition-colors"
                      title="Télécharger"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={(e) => handleDelete(item.id, e)}
                      className="rounded-lg bg-black/70 p-1.5 text-zinc-400 hover:bg-rose-600 hover:text-white transition-colors"
                      title="Supprimer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Footer details */}
                <div className="p-3 space-y-2">
                  <p className="text-xs text-zinc-300 line-clamp-2 font-medium">{item.prompt}</p>
                  <ImageFreeBadge item={item} />

                  <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[11px] text-zinc-500">
                    <span className="font-mono text-[10px] text-violet-300 truncate max-w-[120px]">
                      {item.model}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleRemix(item)}
                        className="rounded p-1 text-zinc-400 hover:text-cyan-300"
                        title="Remixer dans l'atelier"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleCopyPrompt(item)}
                        className="rounded p-1 text-zinc-400 hover:text-white"
                        title="Copier le prompt"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => handleSendToNotesStudio(item)}
                        className="rounded p-1 text-zinc-400 hover:text-violet-300"
                        title="Envoyer vers Notes"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX & STUDIO INSPECTOR */}
      {selectedImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xl animate-in fade-in"
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="max-h-[92vh] max-w-5xl w-full overflow-hidden rounded-3xl border border-white/20 bg-[#0f111c] shadow-2xl flex flex-col md:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left/Main Image Canvas */}
            <div className="relative flex-1 bg-black flex items-center justify-center min-h-[350px] p-4">
              <img
                src={selectedImage.url}
                alt={selectedImage.prompt}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-xl shadow-2xl"
                style={{
                  filter: `brightness(${brightness}%) contrast(${contrast}%)`,
                }}
              />
            </div>

            {/* Right Inspector & Actions Sidebar */}
            <div className="w-full md:w-80 p-5 space-y-4 border-t md:border-t-0 md:border-l border-white/10 bg-[#0c0e18] flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-violet-400">
                    Détails du Rendu
                  </span>
                  <button
                    onClick={() => setSelectedImage(null)}
                    className="text-xs text-zinc-400 hover:text-white"
                  >
                    Fermer ✕
                  </button>
                </div>

                <div className="rounded-xl bg-white/[0.03] p-3 border border-white/5 space-y-1.5">
                  <label className="text-[10px] uppercase font-bold text-zinc-500">
                    Prompt Utilisé :
                  </label>
                  <p className="text-xs text-zinc-200 leading-relaxed max-h-36 overflow-y-auto">
                    {selectedImage.prompt}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                    <span className="text-[10px] text-zinc-500 block">Modèle</span>
                    <span className="font-semibold text-zinc-200 text-[11px] truncate block">
                      {selectedImage.model}
                    </span>
                    <ImageFreeBadge item={selectedImage} />
                  </div>
                  <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                    <span className="text-[10px] text-zinc-500 block">Format</span>
                    <span className="font-semibold text-zinc-200">{selectedImage.aspectRatio}</span>
                  </div>
                  <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                    <span className="text-[10px] text-zinc-500 block">Style</span>
                    <span className="font-semibold text-zinc-200">{selectedImage.style}</span>
                  </div>
                  <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                    <span className="text-[10px] text-zinc-500 block">Graine (Seed)</span>
                    <span className="font-mono text-zinc-300">{selectedImage.seed}</span>
                  </div>
                </div>

                {/* Lighting Quick Tweak Sliders */}
                <div className="space-y-2 pt-2 border-t border-white/5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                    Ajustement Visuel :
                  </span>
                  <div className="space-y-1 text-[11px] text-zinc-400">
                    <div className="flex justify-between">
                      <span>Luminosité</span>
                      <span>{brightness}%</span>
                    </div>
                    <input
                      type="range"
                      min="60"
                      max="140"
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                      className="w-full accent-violet-500"
                    />
                  </div>
                </div>
              </div>

              {/* Bottom CTAs */}
              <div className="space-y-2 pt-3 border-t border-white/10">
                <button
                  onClick={() => handleDownload(selectedImage)}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 py-2.5 text-xs font-bold text-white shadow-lg hover:opacity-90 transition-all"
                >
                  <Download className="h-4 w-4" />
                  <span>Télécharger en Haute Résolution</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      setSelectedImage(null);
                      handleRemix(selectedImage);
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-all"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Remixer</span>
                  </button>

                  <button
                    onClick={() => handleSendToNotesStudio(selectedImage)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 transition-all"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>Vers Notes</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: KREA.AI & MINIMAX API TOKENS CONFIGURATOR */}
      {showKeyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowKeyModal(false)}
        >
          <div
            className="max-w-2xl w-full rounded-3xl border border-white/15 bg-[#0f111c] p-6 shadow-2xl space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600/20 border border-violet-500/30">
                  <Key className="h-5 w-5 text-violet-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                    Gestionnaire de Tokens & Clés API Studio Image
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Connectez Krea.ai et MiniMax pour débloquer les rendus professionnels et les crédits offerts
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowKeyModal(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Provider Tabs */}
            <div className="flex items-center gap-2 border-b border-white/10 pb-2">
              <button
                onClick={() => setActiveKeyTab('krea')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                  activeKeyTab === 'krea'
                    ? 'bg-violet-600 text-white shadow-lg'
                    : 'text-zinc-400 hover:text-white bg-white/[0.02]'
                }`}
              >
                <Sparkle className="h-3.5 w-3.5" />
                <span>Krea.ai Pro (Tokens)</span>
              </button>
              <button
                onClick={() => setActiveKeyTab('minimax')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                  activeKeyTab === 'minimax'
                    ? 'bg-emerald-600 text-white shadow-lg'
                    : 'text-zinc-400 hover:text-white bg-white/[0.02]'
                }`}
              >
                <Gift className="h-3.5 w-3.5" />
                <span>MiniMax / Hailuo (Crédits Gratuits)</span>
              </button>
            </div>

            {/* KREA TAB CONTENT */}
            {activeKeyTab === 'krea' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-violet-500/20 bg-violet-950/20 p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-violet-200">Générer un Token API Krea</h4>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Accédez à votre compte Krea.ai pour copier votre jeton d'authentification API.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href="https://www.krea.ai/settings/api-tokens"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-500 shadow transition-all"
                      >
                        <span>Obtenir mon Token</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://www.krea.ai/docs/api-reference/introduction"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                      >
                        <span>Documentation</span>
                      </a>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Votre Token API Krea.ai :
                    </label>
                    <input
                      type="password"
                      value={inputKreaToken}
                      onChange={(e) => setInputKreaToken(e.target.value)}
                      placeholder="Collez votre token Krea (ex: krea_live_...)"
                      className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Status & Test result */}
                {kreaStatus && (
                  <div
                    className={`rounded-xl p-3 border text-xs flex items-center justify-between ${
                      kreaStatus.ok
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                        : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {kreaStatus.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-rose-400" />
                      )}
                      <span>{kreaStatus.msg}</span>
                    </div>
                    {kreaStatus.latency && (
                      <span className="font-mono text-[10px] text-zinc-400">{kreaStatus.latency}ms</span>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    onClick={handleTestKrea}
                    disabled={!inputKreaToken.trim() || kreaStatus?.testing}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 hover:text-white disabled:opacity-40"
                  >
                    {kreaStatus?.testing ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 text-violet-400" />
                    )}
                    <span>Tester la Connexion</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {savedFeedback && (
                      <span className="text-xs text-emerald-400 font-semibold animate-in fade-in">
                        {savedFeedback}
                      </span>
                    )}
                    <button
                      onClick={() => handleSaveKeys('krea')}
                      disabled={!inputKreaToken.trim()}
                      className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-500 shadow-lg shadow-violet-600/30 disabled:opacity-40"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Enregistrer dans le Coffre-fort</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* MINIMAX TAB CONTENT */}
            {activeKeyTab === 'minimax' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/20 p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-xs font-bold text-emerald-200">
                          Crédits Gratuits & Clé API MiniMax / Hailuo
                        </h4>
                        <span className="rounded bg-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                          Offre Gratuite
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        MiniMax offre des crédits gratuits lors de l’inscription sur leur plateforme officielle.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href="https://platform.minimax.io/console/access"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 shadow transition-all"
                      >
                        <span>Platform MiniMax</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href="https://platform.minimax.io/docs/api-reference/api-overview"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                      >
                        <span>Doc API</span>
                      </a>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2">
                    <label className="text-[11px] font-semibold text-zinc-300">
                      Votre Clé API MiniMax :
                    </label>
                    <input
                      type="password"
                      value={inputMinimaxKey}
                      onChange={(e) => setInputMinimaxKey(e.target.value)}
                      placeholder="Collez votre clé API MiniMax (ex: eyJhbGciOi...)"
                      className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Status & Test result */}
                {minimaxStatus && (
                  <div
                    className={`rounded-xl p-3 border text-xs flex items-center justify-between ${
                      minimaxStatus.ok
                        ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                        : 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {minimaxStatus.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-rose-400" />
                      )}
                      <span>{minimaxStatus.msg}</span>
                    </div>
                    {minimaxStatus.latency && (
                      <span className="font-mono text-[10px] text-zinc-400">{minimaxStatus.latency}ms</span>
                    )}
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    onClick={handleTestMinimax}
                    disabled={!inputMinimaxKey.trim() || minimaxStatus?.testing}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-zinc-300 hover:text-white disabled:opacity-40"
                  >
                    {minimaxStatus?.testing ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    <span>Tester la Connexion & Crédits</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {savedFeedback && (
                      <span className="text-xs text-emerald-400 font-semibold animate-in fade-in">
                        {savedFeedback}
                      </span>
                    )}
                    <button
                      onClick={() => handleSaveKeys('minimax')}
                      disabled={!inputMinimaxKey.trim()}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-500 shadow-lg shadow-emerald-600/30 disabled:opacity-40"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Enregistrer dans le Coffre-fort</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
