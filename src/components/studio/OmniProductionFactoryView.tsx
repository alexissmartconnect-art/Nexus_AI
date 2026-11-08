import React, { useState } from 'react';
import { imageRequestExtras } from '../../lib/studioFree';
import {
  Factory,
  Sparkles,
  FileText,
  Image as ImageIcon,
  Film,
  Presentation,
  Share2,
  Download,
  Copy,
  Check,
  Play,
  RefreshCw,
  Sliders,
  Send,
  Eye,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  Layers,
  Wand2,
  Clock,
  Zap,
  ShieldCheck,
  Maximize2,
  ChevronRight,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLaptekTheme } from '../../context/LaptekThemeContext';
import { ApiKeyRecord } from '../../types';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { generateStyledDocumentPDF } from '../../lib/pdfGenerator';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface OmniProductionFactoryViewProps {
  apiKeys?: ApiKeyRecord[];
  onNavigateToTab?: (tab: 'image' | 'video' | 'document' | 'capacities') => void;
  onSendToNotes?: (title: string, content: string) => void;
}

interface FactoryProductionResult {
  topic: string;
  timestamp: string;
  document: {
    title: string;
    summary: string;
    contentMarkdown: string;
  };
  photos: {
    id: string;
    label: string;
    aspectRatio: string;
    prompt: string;
    imageUrl?: string;
    isLoading?: boolean;
    error?: string;
  }[];
  clipStoryboard: {
    id: string;
    shotNumber: number;
    title: string;
    durationSec: number;
    cameraMotion: string;
    visualDescription: string;
    voiceover: string;
    videoPrompt: string;
    taskId?: string;
    videoUrl?: string;
    isGenerating?: boolean;
  }[];
  slides: {
    id: string;
    slideNumber: number;
    title: string;
    subtitle: string;
    badge: string;
    points: string[];
    speakerNote: string;
  }[];
  socialMedia: {
    linkedInPost: string;
    twitterThread: string[];
    reelScript: string;
  };
}

const PRESET_TEMPLATES = [
  {
    id: 'saas-ai',
    title: 'Lancement SaaS IA Générative',
    description: 'Pack complet pour une plateforme tech : livre blanc, visuels néon 4K, clip teaser et pitch deck.',
    tone: 'Futuriste Cyber & Tech',
    audience: 'Décideurs Tech, CTO & Développeurs',
  },
  {
    id: 'luxury-eco',
    title: 'Marque de Luxe Éco-responsable',
    description: 'Campagne haute couture durable : dossier éditorial, photographies studio 70mm et spot cinématographique.',
    tone: 'Minimaliste Éditorial & Luxe',
    audience: 'Clientèle Prestige & Médias',
  },
  {
    id: 'cyber-cloud',
    title: 'Livre Blanc Cybersécurité Cloud',
    description: 'Rapport stratégique d’audit Comex, infographies 3D haute précision et diaporama pour RSSI.',
    tone: 'Corporate Exécutif & Premium',
    audience: 'RSSI, DSI & Membres Comex',
  },
  {
    id: 'viral-creator',
    title: 'Spot Publicitaire Viral & TikTok',
    description: 'Campagne de conversion explosive : script vidéo dynamique, visuels percutants et stratégie multi-réseaux.',
    tone: 'Vibrant & Storytelling Audacieux',
    audience: 'Grand Public & Réseaux Sociaux',
  },
];

export const OmniProductionFactoryView: React.FC<OmniProductionFactoryViewProps> = ({
  apiKeys = [],
  onNavigateToTab,
  onSendToNotes,
}) => {
  const { isDark } = useLaptekTheme();

  // Configuration state
  const [topic, setTopic] = useState('Lancement d’une plateforme SaaS multi-IA d’entreprise souveraine et frugale en tokens');
  const [targetAudience, setTargetAudience] = useState('Comité Exécutif, Directeurs Techniques & Investisseurs');
  const [visualTone, setVisualTone] = useState<'cyber' | 'corporate' | 'cinema' | 'minimal' | 'vibrant'>('corporate');
  const [selectedModel, setSelectedModel] = useState('agnes/agnes-2.5-flash');

  // Module inclusion flags
  const [includeDocument, setIncludeDocument] = useState(true);
  const [includePhotos, setIncludePhotos] = useState(true);
  const [includeClip, setIncludeClip] = useState(true);
  const [includeSlides, setIncludeSlides] = useState(true);
  const [includeSocial, setIncludeSocial] = useState(true);

  // Execution state
  const [isManufacturing, setIsManufacturing] = useState(false);
  const [currentStage, setCurrentStage] = useState<string>('');
  const [stageProgress, setStageProgress] = useState(0);
  const [productionResult, setProductionResult] = useState<FactoryProductionResult | null>(null);
  const [factoryError, setFactoryError] = useState<string | null>(null);

  // Result tab viewer
  const [activeOutputTab, setActiveOutputTab] = useState<'document' | 'photos' | 'clip' | 'slides' | 'social'>('document');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedSlideIndex, setSelectedSlideIndex] = useState(0);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleLaunchProduction = async () => {
    if (!topic.trim() || isManufacturing) return;

    setIsManufacturing(true);
    setFactoryError(null);
    setStageProgress(10);
    setCurrentStage('Phase 1/5 : Cadrage stratégique & Découpage omni-modal par Agnes 2.5 Flash (512k)...');

    try {
      // 1. Plan and Architect Master Generation with Agnes 2.5 Flash
      const prompt = `Tu es le Directeur de Création & Architecte de Production en chef d'une usine de médias omni-modale propulsée par Agnes AI.
Nous devons fabriquer un pack complet et sur-mesure sur le sujet suivant :
"${topic.trim()}"

Audience cible : "${targetAudience}"
Direction visuelle : "${visualTone}"

Génère une réponse structurée au format JSON STRICT EXACT (sans aucun texte d'introduction ni de conclusion, uniquement le bloc JSON valide) :
{
  "document": {
    "title": "Titre percutant et professionnel",
    "summary": "Résumé exécutif de 2 à 3 phrases denses avec enjeux chiffrés",
    "contentMarkdown": "# Titre du document\\n\\n## 1. Contexte & Problématique Marché\\n[Texte détaillé]\\n\\n## 2. Solution Architecturale & Piliers Clés\\n[Texte détaillé avec métriques]\\n\\n## 3. Plan de Déploiement & Retour sur Investissement (ROI)\\n[Texte détaillé avec jalons]"
  },
  "photos": [
    {
      "id": "photo-hero",
      "label": "Visuel Principal Hero (Bannière 16:9)",
      "aspectRatio": "16:9",
      "prompt": "Prompt en anglais hautement détaillé pour Agnes Image 2.0 Flash (style cinéma, 8k, éclairage volumétrique, composition soignée)"
    },
    {
      "id": "photo-product",
      "label": "Gros Plan Produit / Concept (Carré 1:1)",
      "aspectRatio": "1:1",
      "prompt": "Prompt en anglais pour Agnes Image 2.0 Flash focalisé sur le produit ou le cœur de la technologie, photoréaliste"
    },
    {
      "id": "photo-social",
      "label": "Visuel Vertical Story / Réseaux (Format 9:16)",
      "aspectRatio": "9:16",
      "prompt": "Prompt en anglais pour Agnes Image 2.0 Flash au format vertical, très impactant"
    }
  ],
  "clipStoryboard": [
    {
      "id": "shot-1",
      "shotNumber": 1,
      "title": "Accroche Visuelle (Hook)",
      "durationSec": 5,
      "cameraMotion": "Dolly in lent avec travelling avant",
      "visualDescription": "Description visuelle cinématographique du premier plan",
      "voiceover": "Phrase d'accroche percutante prononcée par la voix off",
      "videoPrompt": "Prompt cinématique en anglais pour Agnes Video 2.5 avec description de caméra et de mouvement"
    },
    {
      "id": "shot-2",
      "shotNumber": 2,
      "title": "La Rupture / Le Défi",
      "durationSec": 5,
      "cameraMotion": "Panoramique horizontal fluide",
      "visualDescription": "Description de la tension ou de l'ancien paradigme",
      "voiceover": "Texte voix off décrivant le défi à surmonter",
      "videoPrompt": "Prompt cinématique en anglais pour Agnes Video 2.5"
    },
    {
      "id": "shot-3",
      "shotNumber": 3,
      "title": "Révélation de la Solution",
      "durationSec": 5,
      "cameraMotion": "Mouvement orbital 360 degrés dynamique",
      "visualDescription": "Mise en lumière de la solution innovante",
      "voiceover": "Texte voix off expliquant la proposition de valeur",
      "videoPrompt": "Prompt cinématique en anglais pour Agnes Video 2.5"
    },
    {
      "id": "shot-4",
      "shotNumber": 4,
      "title": "Appel à l'Action & Clôture",
      "durationSec": 5,
      "cameraMotion": "Zoom arrière majestueux avec logo ou signature",
      "visualDescription": "Plan final mémorable et élégant",
      "voiceover": "Call to action clair et mémorable",
      "videoPrompt": "Prompt cinématique en anglais pour Agnes Video 2.5"
    }
  ],
  "slides": [
    {
      "id": "s-1",
      "slideNumber": 1,
      "title": "Titre Slide 1",
      "subtitle": "Sous-titre explicatif",
      "badge": "Vision",
      "points": ["Point clé 1", "Point clé 2", "Point clé 3"],
      "speakerNote": "Note pour l'orateur lors de la prise de parole"
    },
    {
      "id": "s-2",
      "slideNumber": 2,
      "title": "Titre Slide 2",
      "subtitle": "Sous-titre",
      "badge": "Diagnostic",
      "points": ["Point 1", "Point 2", "Point 3"],
      "speakerNote": "Notes orateur"
    },
    {
      "id": "s-3",
      "slideNumber": 3,
      "title": "Titre Slide 3",
      "subtitle": "Sous-titre",
      "badge": "Impact & ROI",
      "points": ["Point 1", "Point 2", "Point 3"],
      "speakerNote": "Notes orateur"
    }
  ],
  "socialMedia": {
    "linkedInPost": "Post LinkedIn complet avec Hook, développement aéré, Call to Action et hashtags #AI #Innovation",
    "twitterThread": [
      "Tweet 1/4 : Accroche du thread avec statistiques marquantes 🧵👇",
      "Tweet 2/4 : Explication du problème et de la solution",
      "Tweet 3/4 : Les résultats chiffrés majeurs",
      "Tweet 4/4 : Conclusion et invitation à échanger"
    ],
    "reelScript": "00:00 - 00:03 : [Hook face caméra]\\n00:03 - 00:15 : [Démonstration concrète]\\n00:15 - 00:30 : [Enseignement clé et CTA pour s'abonner]"
  }
}`;

      const aiResponse = await executeOrchestratedChat({
        messages: [
          {
            id: 'factory-req-1',
            role: 'user',
            content: prompt,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel: selectedModel || 'agnes/agnes-2.5-flash',
        apiKeys,
        systemInstruction:
          'Tu es une usine omni-modale de production de contenus d’élite. Renvoie STRICTEMENT un JSON valide sans backticks markdown ni bavardage.',
      });

      setStageProgress(45);
      setCurrentStage('Phase 2/5 : Parsing du plan de fabrication et génération des livrables textuels...');

      let parsed: any;
      try {
        const cleanJson = (aiResponse.text || '')
          .replace(/```json/g, '')
          .replace(/```/g, '')
          .trim();
        parsed = JSON.parse(cleanJson);
      } catch (parseErr) {
        // Fallback parsing regex
        const jsonMatch = aiResponse.text?.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          parsed = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('La réponse du moteur Agnes n’a pas pu être convertie en JSON structuré.');
        }
      }

      setStageProgress(60);
      setCurrentStage('Phase 3/5 : Rendu des visuels HD en parallèle via Agnes Image 2.0 Flash (Top 20 Mondial)...');

      // 2. Render Photos via Agnes Image 2.0 Flash in parallel
      const renderedPhotos = [...(parsed.photos || [])];
      if (includePhotos && renderedPhotos.length > 0) {
        await Promise.allSettled(
          renderedPhotos.map(async (photoItem: any, index: number) => {
            try {
              photoItem.isLoading = true;
              const agnesApiKey = apiKeys.find(
                (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
              )?.key?.trim();
              const res = await fetch('/api/media/generate-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  prompt: photoItem.prompt,
                  engine: 'agnes',
                  model: 'agnes-image-2.0-flash',
                  aspectRatio: photoItem.aspectRatio || '16:9',
                  customApiKey: agnesApiKey,
                ...imageRequestExtras(),
                }),
              });
              if (res.ok) {
                const data = await res.json();
                if (data.ok && (data.imageUrl || data.proxyUrl)) {
                  photoItem.imageUrl = data.proxyUrl || data.imageUrl;
                }
              }
            } catch (imgErr: any) {
              photoItem.error = imgErr?.message || 'Erreur de rendu photo';
            } finally {
              photoItem.isLoading = false;
            }
          })
        );
      }

      setStageProgress(85);
      setCurrentStage('Phase 4/5 : Assemblage des scénarios de clips vidéo & Diaporama 16:9...');

      const finalPackage: FactoryProductionResult = {
        topic: topic.trim(),
        timestamp: new Date().toISOString(),
        document: parsed.document || {
          title: topic,
          summary: 'Synthèse exécutif du projet.',
          contentMarkdown: `# ${topic}\n\nDocument produit via l'Usine Multimodale Agnes AI.`,
        },
        photos: renderedPhotos,
        clipStoryboard: parsed.clipStoryboard || [],
        slides: parsed.slides || [],
        socialMedia: parsed.socialMedia || {
          linkedInPost: '',
          twitterThread: [],
          reelScript: '',
        },
      };

      setStageProgress(100);
      setCurrentStage('Phase 5/5 : Pack complet fabriqué avec succès !');
      setProductionResult(finalPackage);
    } catch (err: any) {
      setFactoryError(err?.message || 'Erreur pendant l’exécution de l’Usine de Production');
    } finally {
      setIsManufacturing(false);
    }
  };

  const handleDownloadDocumentPdf = () => {
    if (!productionResult?.document) return;
    generateStyledDocumentPDF(
      productionResult.document.title,
      productionResult.document.contentMarkdown,
      isDark ? 'dark' : 'executive'
    );
  };

  const handleSendDocToNotes = () => {
    if (!productionResult?.document || !onSendToNotes) return;
    onSendToNotes(
      productionResult.document.title,
      `${productionResult.document.summary}\n\n---\n\n${productionResult.document.contentMarkdown}`
    );
  };

  // Launch single video clip rendering for a storyboard shot
  const handleLaunchVideoShot = async (shotIndex: number) => {
    if (!productionResult || !productionResult.clipStoryboard[shotIndex]) return;
    const shot = productionResult.clipStoryboard[shotIndex];
    shot.isGenerating = true;
    setProductionResult({ ...productionResult });

    try {
      const agnesApiKey = apiKeys.find(
        (key) => (key.provider === 'agnes' || key.service.toLowerCase().includes('agnes')) && key.key?.trim(),
      )?.key?.trim();
      const res = await fetch('/api/videos/create-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: shot.videoPrompt,
          model: 'agnes-video-2.5-flash',
          customApiKey: agnesApiKey,
          duration: shot.durationSec || 5,
          resolution: '720p',
          aspect_ratio: '16:9',
        }),
      });

      const data = await res.json().catch(() => ({ ok: false, error: `Erreur HTTP (${res.status})` }));
      if (res.ok && data?.ok && (data?.task_id || data?.taskId || data?.videoId)) {
        setFactoryError(null);
        shot.taskId = data.task_id || data.taskId || data.videoId;
        // Optionally switch to video tab to watch task live
        if (onNavigateToTab) {
          onNavigateToTab('video');
        }
      } else {
        setFactoryError(`Échec du lancement vidéo : ${data?.error || 'Erreur de tâche'}`);
      }
    } catch (err: any) {
      setFactoryError(`Erreur réseau : ${err?.message}`);
    } finally {
      shot.isGenerating = false;
      setProductionResult({ ...productionResult });
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 space-y-6">
      {/* Hero Cockpit */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-5 sm:p-7 shadow-xl ${
          isDark
            ? 'border-fuchsia-500/20 bg-gradient-to-br from-[#0c0d16] via-[#111224] to-[#0c0d16]'
            : 'border-fuchsia-200 bg-gradient-to-br from-white via-fuchsia-50/40 to-white'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-fuchsia-600 via-violet-600 to-cyan-500 shadow-xl shadow-fuchsia-500/25 shrink-0 text-white">
              <Factory className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  className={`text-xl sm:text-2xl font-black font-['Plus_Jakarta_Sans'] tracking-tight ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Usine de Production Multimodale Sur Mesure
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-gradient-to-r from-fuchsia-500/20 to-cyan-500/20 text-fuchsia-300 border border-fuchsia-500/30">
                  <Zap className="h-3 w-3" /> Agnes Omni-Hub 360°
                </span>
              </div>
              <p className={`text-xs sm:text-sm mt-1 ${isDark ? 'text-zinc-300' : 'text-slate-600'}`}>
                1 brief unique &rarr; Génération coordonnée de Documents illustrés, Photos HD (ELO 1,184), Clips vidéo 2.5 et Diaporamas de présentation.
              </p>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {PRESET_TEMPLATES.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setTopic(p.title);
                  setTargetAudience(p.audience);
                }}
                className={`text-xs px-3 py-1.5 rounded-xl border shrink-0 font-medium transition-all cursor-pointer ${
                  isDark
                    ? 'border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300'
                    : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                }`}
              >
                {p.title}
              </button>
            ))}
          </div>
        </div>

        {/* Input Brief Section */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <div>
              <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                Sujet ou Brief de Production Global
              </label>
              <textarea
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                rows={3}
                placeholder="Ex : Lancement d'un robot de livraison autonome à hydrogène pour les zones urbaines denses..."
                className={`w-full rounded-xl border p-3 text-sm focus:outline-none focus:ring-2 focus:ring-fuchsia-500/50 transition-all ${
                  isDark
                    ? 'border-white/10 bg-black/40 text-white placeholder-zinc-500'
                    : 'border-slate-200 bg-white text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  Audience Cible
                </label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-fuchsia-500/50 ${
                    isDark
                      ? 'border-white/10 bg-black/40 text-white placeholder-zinc-500'
                      : 'border-slate-200 bg-white text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <div>
                <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                  Direction Visuelle &amp; Esthétique
                </label>
                <select
                  value={visualTone}
                  onChange={(e) => setVisualTone(e.target.value as any)}
                  className={`w-full rounded-xl border px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-fuchsia-500/50 ${
                    isDark
                      ? 'border-white/10 bg-[#161726] text-white'
                      : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <option value="corporate">Corporate Exécutif &amp; FinTech Premium</option>
                  <option value="cyber">Futuriste Cyber, Tech &amp; Néon Dark</option>
                  <option value="cinema">Photographie Cinématique 70mm &amp; Rendu Réaliste</option>
                  <option value="minimal">Minimaliste Éditorial &amp; Typographie Suisse</option>
                  <option value="vibrant">Vibrant, Pop 3D &amp; Storytelling Créatif</option>
                </select>
              </div>
            </div>
          </div>

          {/* Module Pickers & Launch Action */}
          <div
            className={`lg:col-span-4 rounded-xl border p-4 flex flex-col justify-between ${
              isDark ? 'border-white/10 bg-black/25' : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div>
              <span className={`block text-xs font-bold uppercase tracking-wider mb-2.5 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                Composants à Fabriquer :
              </span>
              <div className="space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDocument}
                    onChange={(e) => setIncludeDocument(e.target.checked)}
                    className="rounded text-fuchsia-600 focus:ring-fuchsia-500"
                  />
                  <FileText className="w-3.5 h-3.5 text-fuchsia-400" />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-700'}>
                    Document Exécutif 512k tokens
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePhotos}
                    onChange={(e) => setIncludePhotos(e.target.checked)}
                    className="rounded text-fuchsia-600 focus:ring-fuchsia-500"
                  />
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-700'}>
                    Pack Photos HD (Agnes Image 2.0 Flash)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeClip}
                    onChange={(e) => setIncludeClip(e.target.checked)}
                    className="rounded text-fuchsia-600 focus:ring-fuchsia-500"
                  />
                  <Film className="w-3.5 h-3.5 text-amber-400" />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-700'}>
                    Clip Vidéo 2.5 &amp; Storyboard minuté
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSlides}
                    onChange={(e) => setIncludeSlides(e.target.checked)}
                    className="rounded text-fuchsia-600 focus:ring-fuchsia-500"
                  />
                  <Presentation className="w-3.5 h-3.5 text-violet-400" />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-700'}>
                    Diaporama &amp; Slides 16:9
                  </span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSocial}
                    onChange={(e) => setIncludeSocial(e.target.checked)}
                    className="rounded text-fuchsia-600 focus:ring-fuchsia-500"
                  />
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className={isDark ? 'text-zinc-200' : 'text-slate-700'}>
                    Diffusion Réseaux (LinkedIn &amp; X)
                  </span>
                </label>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10">
              <button
                onClick={handleLaunchProduction}
                disabled={isManufacturing || !topic.trim()}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-sm text-white bg-gradient-to-r from-fuchsia-600 via-violet-600 to-cyan-600 hover:opacity-95 shadow-lg shadow-fuchsia-500/25 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
              >
                {isManufacturing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Fabrication en cours...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Lancer la Fabrication Multimodale</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Manufacturing progress bar */}
        {isManufacturing && (
          <div className="mt-5 p-4 rounded-xl border border-fuchsia-500/30 bg-fuchsia-950/20 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className="text-fuchsia-300 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                {currentStage}
              </span>
              <span className="text-fuchsia-400 font-mono">{stageProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-fuchsia-500 via-violet-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${stageProgress}%` }}
              />
            </div>
          </div>
        )}

        {factoryError && (
          <div className="mt-4 p-3 rounded-xl border border-red-500/30 bg-red-950/20 text-red-300 text-xs">
            ❌ {factoryError}
          </div>
        )}
      </div>

      {/* Production Output Cockpit */}
      {productionResult && (
        <div className="space-y-4 animate-in fade-in duration-300">
          {/* Sub-Tabs Switcher */}
          <div
            className={`flex items-center justify-between flex-wrap gap-2 border-b pb-3 ${
              isDark ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                onClick={() => setActiveOutputTab('document')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeOutputTab === 'document'
                    ? 'bg-fuchsia-500/20 text-fuchsia-400 border border-fuchsia-500/30'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Document Exécutif</span>
              </button>

              <button
                onClick={() => setActiveOutputTab('photos')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeOutputTab === 'photos'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Pack Photos HD ({productionResult.photos.length})</span>
              </button>

              <button
                onClick={() => setActiveOutputTab('clip')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeOutputTab === 'clip'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>Clip Vidéo &amp; Storyboard ({productionResult.clipStoryboard.length} plans)</span>
              </button>

              <button
                onClick={() => setActiveOutputTab('slides')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeOutputTab === 'slides'
                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Presentation className="w-3.5 h-3.5" />
                <span>Diaporama ({productionResult.slides.length} slides)</span>
              </button>

              <button
                onClick={() => setActiveOutputTab('social')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeOutputTab === 'social'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Kit Réseaux</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadDocumentPdf}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-fuchsia-600 text-white hover:bg-fuchsia-500 shadow-md cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter PDF</span>
              </button>
              {onSendToNotes && (
                <button
                  onClick={handleSendDocToNotes}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    isDark
                      ? 'border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Envoyer aux Notes</span>
                </button>
              )}
            </div>
          </div>

          {/* TAB 1: DOCUMENT */}
          {activeOutputTab === 'document' && (
            <div
              className={`rounded-2xl border p-6 sm:p-8 space-y-6 ${
                isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
              }`}
            >
              <div className="border-b pb-4">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-fuchsia-400">
                  Rapport Exécutif &bull; Contexte 512k Agnes AI
                </span>
                <h1 className={`text-2xl sm:text-3xl font-black mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {productionResult.document.title}
                </h1>
                <p className={`text-sm mt-2 italic p-3 rounded-xl border ${
                  isDark ? 'border-white/10 bg-white/5 text-zinc-300' : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}>
                  💡 <strong>Synthèse Clé :</strong> {productionResult.document.summary}
                </p>
              </div>

              {/* Photos hero insertion */}
              {productionResult.photos[0]?.imageUrl && (
                <div className="rounded-xl overflow-hidden border border-white/10 max-h-96">
                  <img
                    src={productionResult.photos[0].imageUrl}
                    alt="Hero Visual"
                    className="w-full h-full object-cover"
                  />
                  <div className={`p-2 text-center text-xs ${isDark ? 'bg-black/80 text-zinc-400' : 'bg-slate-100 text-slate-600'}`}>
                    Illustration HD générée sur mesure par Agnes Image 2.0 Flash (Top 20 Mondial — ELO 1,184)
                  </div>
                </div>
              )}

              <div className="prose max-w-none dark:prose-invert">
                <MarkdownRenderer content={productionResult.document.contentMarkdown} />
              </div>
            </div>
          )}

          {/* TAB 2: PHOTOS */}
          {activeOutputTab === 'photos' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {productionResult.photos.map((photo) => (
                  <div
                    key={photo.id}
                    className={`rounded-2xl border overflow-hidden flex flex-col justify-between ${
                      isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-video sm:aspect-square bg-black/40 flex items-center justify-center overflow-hidden">
                        {photo.imageUrl ? (
                          <img
                            src={photo.imageUrl}
                            alt={photo.label}
                            className="w-full h-full object-cover transition-transform hover:scale-105 duration-300"
                          />
                        ) : photo.isLoading ? (
                          <div className="flex flex-col items-center gap-2 text-fuchsia-400">
                            <RefreshCw className="w-6 h-6 animate-spin" />
                            <span className="text-xs">Rendu Agnes Image 2.0 Flash...</span>
                          </div>
                        ) : (
                          <div className="text-center p-4 text-xs text-zinc-500">
                            Aucun rendu disponible
                          </div>
                        )}
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-black/60 text-white backdrop-blur-md">
                          {photo.aspectRatio}
                        </span>
                      </div>
                      <div className="p-4 space-y-2">
                        <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {photo.label}
                        </h4>
                        <p className={`text-xs line-clamp-3 ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
                          {photo.prompt}
                        </p>
                      </div>
                    </div>

                    <div className={`p-3 border-t flex items-center justify-between ${isDark ? 'border-white/10' : 'border-slate-100'}`}>
                      {photo.imageUrl && (
                        <a
                          href={photo.imageUrl}
                          download={`photo-${photo.id}.jpg`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Télécharger HD</span>
                        </a>
                      )}
                      <button
                        onClick={() => copyToClipboard(photo.prompt, photo.id)}
                        className={`text-xs px-2 py-1 rounded-md border flex items-center gap-1 ${
                          isDark ? 'border-white/10 text-zinc-300' : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {copiedKey === photo.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>Prompt</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: CLIP VIDEO STORYBOARD */}
          {activeOutputTab === 'clip' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-amber-500/20 bg-amber-500/5 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                    <Film className="w-4 h-4" /> Storyboard Agnes Video 2.5 Cinématique
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Découpage plan-séquence avec prompt caméra, timing et voix off prêts pour la génération sur Agnes Video 2.5.
                  </p>
                </div>
                {onNavigateToTab && (
                  <button
                    onClick={() => onNavigateToTab('video')}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500 text-black hover:bg-amber-400"
                  >
                    <span>Ouvrir Studio Vidéo</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {productionResult.clipStoryboard.map((shot, idx) => (
                  <div
                    key={shot.id}
                    className={`rounded-2xl border p-5 flex flex-col justify-between ${
                      isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          Plan #{shot.shotNumber} &bull; {shot.durationSec}s
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400">
                          {shot.cameraMotion}
                        </span>
                      </div>

                      <h4 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {shot.title}
                      </h4>

                      <p className={`text-xs ${isDark ? 'text-zinc-300' : 'text-slate-700'}`}>
                        🎬 <strong>Mise en scène :</strong> {shot.visualDescription}
                      </p>

                      <div className={`p-2.5 rounded-xl border text-xs italic ${
                        isDark ? 'border-white/10 bg-white/5 text-amber-200' : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}>
                        🎙️ <strong>Voix off :</strong> "{shot.voiceover}"
                      </div>

                      <div className={`p-2 rounded-lg text-[11px] font-mono ${
                        isDark ? 'bg-black/50 text-zinc-400' : 'bg-slate-100 text-slate-600'
                      }`}>
                        🎥 Prompt Agnes Video : {shot.videoPrompt}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                      <button
                        onClick={() => copyToClipboard(shot.videoPrompt, shot.id)}
                        className={`text-xs px-2.5 py-1 rounded-md border flex items-center gap-1 ${
                          isDark ? 'border-white/10 text-zinc-300' : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {copiedKey === shot.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>Copier Prompt Vidéo</span>
                      </button>

                      <button
                        onClick={() => handleLaunchVideoShot(idx)}
                        disabled={shot.isGenerating}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-500 text-black hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {shot.isGenerating ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Envoi...</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Lancer ce Plan</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: SLIDES */}
          {activeOutputTab === 'slides' && (
            <div className="space-y-4">
              <div
                className={`relative aspect-[16/9] max-w-4xl mx-auto rounded-3xl border p-8 sm:p-12 shadow-2xl flex flex-col justify-between overflow-hidden ${
                  isDark
                    ? 'border-violet-500/30 bg-gradient-to-br from-[#0e0f1e] via-[#14152e] to-[#0e0f1e]'
                    : 'border-violet-200 bg-gradient-to-br from-white via-violet-50/50 to-white'
                }`}
              >
                {productionResult.slides[selectedSlideIndex] && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="px-3 py-1 rounded-full text-xs font-black bg-violet-500/20 text-violet-300 border border-violet-500/30">
                        {productionResult.slides[selectedSlideIndex].badge}
                      </span>
                      <span className="text-xs font-mono text-zinc-400">
                        Diapositive {selectedSlideIndex + 1} / {productionResult.slides.length}
                      </span>
                    </div>

                    <div className="my-auto space-y-4">
                      <h2 className={`text-2xl sm:text-4xl font-extrabold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {productionResult.slides[selectedSlideIndex].title}
                      </h2>
                      <p className={`text-sm sm:text-base ${isDark ? 'text-violet-200' : 'text-slate-600'}`}>
                        {productionResult.slides[selectedSlideIndex].subtitle}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                        {productionResult.slides[selectedSlideIndex].points.map((pt, i) => (
                          <div
                            key={i}
                            className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium ${
                              isDark ? 'border-white/10 bg-white/5 text-zinc-200' : 'border-slate-200 bg-white text-slate-800'
                            }`}
                          >
                            ✓ {pt}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className={`p-3 rounded-xl border text-xs italic ${
                      isDark ? 'border-white/10 bg-black/40 text-zinc-400' : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}>
                      🎙️ <strong>Note Orateur :</strong> {productionResult.slides[selectedSlideIndex].speakerNote}
                    </div>
                  </>
                )}
              </div>

              {/* Slide selector pill buttons */}
              <div className="flex items-center justify-center gap-2 pt-2">
                {productionResult.slides.map((s, idx) => (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSlideIndex(idx)}
                    className={`h-9 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      selectedSlideIndex === idx
                        ? 'bg-violet-600 text-white shadow-md scale-105'
                        : isDark
                        ? 'bg-white/5 text-zinc-400 hover:text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Slide {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: SOCIAL MEDIA */}
          {activeOutputTab === 'social' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* LinkedIn */}
              <div
                className={`rounded-2xl border p-6 space-y-4 ${
                  isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between border-b pb-3">
                  <h4 className="text-sm font-bold text-sky-400 flex items-center gap-1.5">
                    <Share2 className="w-4 h-4" /> Post LinkedIn Viral &amp; Exécutif
                  </h4>
                  <button
                    onClick={() => copyToClipboard(productionResult.socialMedia.linkedInPost, 'linkedin')}
                    className={`text-xs px-2.5 py-1 rounded-md border flex items-center gap-1 ${
                      isDark ? 'border-white/10 text-zinc-300' : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {copiedKey === 'linkedin' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>Copier</span>
                  </button>
                </div>
                <div className={`p-4 rounded-xl border whitespace-pre-line text-xs sm:text-sm font-sans leading-relaxed ${
                  isDark ? 'border-white/10 bg-white/5 text-zinc-200' : 'border-slate-200 bg-slate-50 text-slate-800'
                }`}>
                  {productionResult.socialMedia.linkedInPost}
                </div>
              </div>

              {/* Twitter & Reel Script */}
              <div className="space-y-5">
                <div
                  className={`rounded-2xl border p-6 space-y-4 ${
                    isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between border-b pb-3">
                    <h4 className="text-sm font-bold text-cyan-400 flex items-center gap-1.5">
                      <Share2 className="w-4 h-4" /> Thread Twitter / X (4 Tweets)
                    </h4>
                    <button
                      onClick={() =>
                        copyToClipboard(productionResult.socialMedia.twitterThread.join('\n\n---\n\n'), 'twitter')
                      }
                      className={`text-xs px-2.5 py-1 rounded-md border flex items-center gap-1 ${
                        isDark ? 'border-white/10 text-zinc-300' : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {copiedKey === 'twitter' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>Copier Thread</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {productionResult.socialMedia.twitterThread.map((tweet, i) => (
                      <div
                        key={i}
                        className={`p-3 rounded-xl border text-xs ${
                          isDark ? 'border-white/10 bg-white/5 text-zinc-300' : 'border-slate-200 bg-slate-50 text-slate-800'
                        }`}
                      >
                        {tweet}
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  className={`rounded-2xl border p-6 space-y-4 ${
                    isDark ? 'border-white/10 bg-[#0d0e17]' : 'border-slate-200 bg-white shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between border-b pb-3">
                    <h4 className="text-sm font-bold text-fuchsia-400 flex items-center gap-1.5">
                      <Film className="w-4 h-4" /> Script Reel / Shorts / TikTok (30s)
                    </h4>
                    <button
                      onClick={() => copyToClipboard(productionResult.socialMedia.reelScript, 'reel')}
                      className={`text-xs px-2.5 py-1 rounded-md border flex items-center gap-1 ${
                        isDark ? 'border-white/10 text-zinc-300' : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {copiedKey === 'reel' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>Copier</span>
                    </button>
                  </div>
                  <div className={`p-3.5 rounded-xl border whitespace-pre-line text-xs font-mono leading-relaxed ${
                    isDark ? 'border-white/10 bg-white/5 text-zinc-300' : 'border-slate-200 bg-slate-50 text-slate-800'
                  }`}>
                    {productionResult.socialMedia.reelScript}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
