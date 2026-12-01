import { RecreateVideoPanel } from './videoAnalyzer/RecreateVideoPanel';
import React, { useState, useRef, useEffect } from 'react';
import { ProgressBar } from './ProgressBar';
import { formatBytes, isAbortError, postWithUploadProgress, toFraction } from '../lib/progress';
import {
  Video,
  Sparkles,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Download,
  Copy,
  Check,
  Zap,
  Flame,
  TrendingUp,
  Target,
  Clock,
  Layers,
  Search,
  RefreshCw,
  Sliders,
  FileText,
  FileCode,
  Share2,
  ChevronRight,
  HelpCircle,
  Film,
  MessageSquare,
  Send,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Radio,
  ArrowRight,
  Compass,
  SlidersHorizontal,
  Bot,
  ExternalLink,
  Scissors,
  Wand2,
  ListOrdered,
  BookOpen,
  Share,
  FileDown,
  Edit3,
  Info,
  Mic,
  Square,
  KeyRound,
  CreditCard,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { VideoViralAnalysis, VideoPresetExample } from '../types/videoAnalysis';
import { generateVideoViralReportPDF } from '../lib/videoAnalysisPdf';
import { ApiKeyRecord } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { executeOrchestratedChat } from '../lib/orchestratorEngine';
import { auth } from '../lib/firebase';
import { buildProviderKeysMap } from '../lib/providerKeys';
import { VoiceAudioRecorder, type VoiceRecorderState } from '../lib/voiceAudioRecorder';
import { youTubeEmbedUrl, youTubeVideoId, youTubeWatchUrl } from '../lib/youtubeVideo';

interface AnalyzerErrorState {
  message: string;
  code?: string;
  hint?: string;
  actionUrl?: string;
  persistent?: boolean;
}

const PERSISTENT_ANALYZER_ERROR_CODES = [
  'GEMINI_BILLING_DEPLETED',
  'BILLING_DEPLETED',
  'MISSING_API_KEY',
  'MISSING_TRANSCRIPTION_KEY',
  'GEMINI_KEY_REQUIRED_FOR_VIDEO',
  'INVALID_API_KEY',
  'VIDEO_CONTENT_UNAVAILABLE',
  'YOUTUBE_VIDEO_UNREADABLE',
];

// Preset Viral Video Benchmarks
const PRESET_EXAMPLES: VideoPresetExample[] = [
  {
    id: 'preset-ai-tools',
    title: '3 Outils IA Inconnus qui Remplacent 10 Heures de Travail',
    platform: 'tiktok',
    views: '4.8M vues',
    niche: 'Productivité & IA',
    description: 'Structure virale explosive à haute rétention avec Hook "Arrêtez tout" et démonstration visuelle ultra-rapide.',
    sampleTranscript: `00:00 [Créateur] Arrêtez immédiatement tout ce que vous faites si vous passez encore plus de 2 heures par jour sur vos emails et rapports.
00:03 Voici les 3 outils d'intelligence artificielle gratuits que 99% des gens ignorent totalement.
00:07 Outil numéro 1 : Cet outil scanne n'importe quel PDF de 50 pages et vous en fait un résumé audio en 10 secondes.
00:15 Outil numéro 2 : Celui-ci transforme n'importe quelle vidéo brute en 10 clips TikTok sous-titrés avec zoom automatique.
00:27 Et le plus puissant, c'est le troisième : il génère votre site web complet avec panier d'achat à partir d'un simple prompt vocal.
00:38 Commente "OUTILS" sous cette vidéo et je t'envoie la liste complète des liens en message privé.`,
    sampleAnalysis: {
      id: 'analysis-preset-1',
      title: '3 Outils IA Inconnus qui Remplacent 10 Heures de Travail',
      detectedLanguage: 'Français',
      durationEstimated: '42 secondes',
      platformCategory: 'tiktok',
      viralScore: 94,
      scores: {
        hookStrength: 96,
        retentionPacing: 92,
        emotionalImpact: 88,
        shareability: 97,
        algorithmFit: 95,
      },
      executiveSummary:
        'Cette vidéo applique à la perfection la trame des "listicles à haute valeur perçue". Le Hook brise le pattern de scroll en ciblant une frustration universelle (le temps perdu), suivi d’un rythme saccadé (changement de plan toutes les 2.8s) et d’un CTA d’engagement par commentaire qui explose l’algorithme.',
      hookAnalysis: {
        hookText: 'Arrêtez immédiatement tout ce que vous faites si vous passez encore plus de 2 heures par jour sur vos emails.',
        hookType: 'Pattern Interrupt + Aversion à la Perte',
        hookRating: 'S-Tier',
        whyItWorks:
          'L’impératif "Arrêtez tout" déclenche une réaction d’alerte réflexe chez le spectateur, couplée à un chiffre concret ("2 heures") auquel chacun s’identifie.',
        alternativeHooks: [
          'Le secret que votre patron ne veut surtout pas que vous découvriez en 2026...',
          'Si vous travaillez sur un ordinateur, cette vidéo va vous faire économiser 500h cette année.',
          'Voici pourquoi 95% des professionnels travaillent encore pour rien sans ces 3 IAs.',
        ],
      },
      timelineBreakdown: [
        {
          timestamp: '00:00 - 00:03',
          phase: '0-3s : Accroche & Rupture de Scroll',
          actionDescription: 'Gros plan visage expressif avec zoom rapide et sous-titres jaunes animés.',
          spokenText: 'Arrêtez immédiatement tout ce que vous faites...',
          retentionSignal: 'high',
          editingTip: 'Effet Whoosh sonore + Cut sec sur le premier mot sans silence.',
        },
        {
          timestamp: '00:03 - 00:07',
          phase: '3-7s : Promesse & Cadre',
          actionDescription: 'Transition rapide vers écran partagé avec curseur survolant une interface futuriste.',
          spokenText: 'Voici les 3 outils d’IA gratuits que 99% des gens ignorent...',
          retentionSignal: 'high',
          editingTip: 'Mentionner le mot "Gratuit" pour lever toute friction.',
        },
        {
          timestamp: '00:07 - 00:27',
          phase: '7-27s : Démonstration Rapide (Outils 1 & 2)',
          actionDescription: 'B-Rolls accélérés, zoom in/out toutes les 2 secondes avec effets sonores pop/click.',
          spokenText: 'Outil numéro 1... Outil numéro 2...',
          retentionSignal: 'high',
          editingTip: 'Ne jamais montrer le nom de l’outil trop tôt pour préserver le suspense.',
        },
        {
          timestamp: '00:27 - 00:38',
          phase: '27-38s : Climax (Le 3ème Outil)',
          actionDescription: 'Retour en face caméra ou gros plan sur l’écran avec effet d’étonnement.',
          spokenText: 'Et le plus puissant, c’est le troisième...',
          retentionSignal: 'high',
          editingTip: 'Le "meilleur pour la fin" force le spectateur à regarder jusqu’au bout.',
        },
        {
          timestamp: '00:38 - 00:42',
          phase: '38-42s : Appel à l’Action (CTA)',
          actionDescription: 'Flèche animée pointant vers le bas avec texte "Commente OUTILS".',
          spokenText: 'Commente OUTILS et je t’envoie les liens.',
          retentionSignal: 'high',
          editingTip: 'Le mot-clé court favorise les commentaires automatisés par bot/DM.',
        },
      ],
      psychologicalTriggers: [
        {
          trigger: 'FOMO & Curiosité (Fear of Missing Out)',
          explanation: 'La formule "que 99% des gens ignorent" crée une peur de passer à côté d’un avantage concurrentiel.',
        },
        {
          trigger: 'Règle de 3 & Progression Logique',
          explanation: 'La structure en 3 points crée une attente mentale rythmée et facile à digérer sans surcharge.',
        },
        {
          trigger: 'Effet Pygmalion / Statut',
          explanation: 'Posséder ces outils donne au spectateur le sentiment d’appartenir à une élite productive.',
        },
      ],
      keyThemes: ['Intelligence Artificielle', 'Productivité', 'Automatisation', 'Gain de temps'],
      targetAudience: {
        persona: 'Créateurs, entrepreneurs, étudiants et salariés de bureau (20 - 45 ans)',
        painPoint: 'Surcharge mentale et tâches chronophages',
        desire: 'Travailler plus vite et gagner en liberté',
      },
      transcriptSegments: [
        { time: '00:00', speaker: 'Créateur', text: 'Arrêtez immédiatement tout ce que vous faites si vous passez encore plus de 2 heures par jour sur vos emails.' },
        { time: '00:03', speaker: 'Créateur', text: 'Voici les 3 outils d’intelligence artificielle gratuits que 99% des gens ignorent totalement.' },
        { time: '00:07', speaker: 'Créateur', text: 'Outil numéro 1 : Cet outil scanne n’importe quel PDF de 50 pages et vous en fait un résumé audio en 10 secondes.' },
        { time: '00:15', speaker: 'Créateur', text: 'Outil numéro 2 : Celui-ci transforme n’importe quelle vidéo brute en 10 clips TikTok sous-titrés avec zoom automatique.' },
        { time: '00:27', speaker: 'Créateur', text: 'Et le plus puissant, c’est le troisième : il génère votre site web complet avec panier d’achat à partir d’un simple prompt vocal.' },
        { time: '00:38', speaker: 'Créateur', text: 'Commente "OUTILS" sous cette vidéo et je t’envoie la liste complète des liens en message privé.' },
      ],
      fullTranscript: `Arrêtez immédiatement tout ce que vous faites si vous passez encore plus de 2 heures par jour sur vos emails et rapports. Voici les 3 outils d'intelligence artificielle gratuits que 99% des gens ignorent totalement. Outil numéro 1 : Cet outil scanne n'importe quel PDF de 50 pages et vous en fait un résumé audio en 10 secondes. Outil numéro 2 : Celui-ci transforme n'importe quelle vidéo brute en 10 clips TikTok sous-titrés avec zoom automatique. Et le plus puissant, c'est le troisième : il génère votre site web complet avec panier d'achat à partir d'un simple prompt vocal. Commente "OUTILS" sous cette vidéo et je t'envoie la liste complète des liens en message privé.`,
      speakingSpeedWpm: 172,
      remakeBlueprint: {
        titleIdea: '3 IAs Gratuites pour Gagner 10h/Semaine en 2026',
        suggestedHook: 'Ne travaillez plus jamais comme en 2023 : voici les 3 IAs secrètes de 2026.',
        stepByStepScript: [
          {
            shot: 'Plan 1 (0-3s)',
            visualDirection: 'Face caméra avec regard intense, zoom dynamique avant rapide',
            audioVoiceover: 'Ne travaillez plus jamais comme avant : voici les 3 IAs que personne ne vous montre.',
            onScreenText: '🚨 LE SECRET DES PROS',
            soundEffectOrMusic: 'Whoosh rapide + Bass synth',
          },
          {
            shot: 'Plan 2 (3-15s)',
            visualDirection: 'Capture d’écran du premier outil en action accélérée',
            audioVoiceover: 'La première analyse vos réunions et rédige vos devis automatiquement.',
            onScreenText: '⚡ OUTIL 1 : AUTO-PILOT',
            soundEffectOrMusic: 'Click son de souris rapide',
          },
          {
            shot: 'Plan 3 (15-28s)',
            visualDirection: 'Capture du 2ème outil avec résultat en temps réel',
            audioVoiceover: 'La deuxième crée des visuels et vidéos 3D ultra-réalistes en un clic.',
            onScreenText: '🎨 OUTIL 2 : STUDIO 3D',
            soundEffectOrMusic: 'Pop de validation',
          },
          {
            shot: 'Plan 4 (28-40s)',
            visualDirection: 'Retour face caméra avec main montrant l’écran',
            audioVoiceover: 'Et la dernière gère toute votre comptabilité. Dis "IA" pour recevoir le pack.',
            onScreenText: '👇 Commente "IA"',
            soundEffectOrMusic: 'Sub bass drop + Chime',
          },
        ],
        recommendedHashtags: ['#intelligenceartificielle', '#astuce', '#productivite', '#tiktokviral', '#ia2026'],
        thumbnailConcept: 'Gros plan créateur surpris avec texte jaune "NE FAITES PLUS ÇA" et logo IA',
        bestCallToAction: 'Commente "IA" pour recevoir le dossier complet en message privé.',
      },
    },
  },
  {
    id: 'preset-business-story',
    title: 'Comment cette Boisson a Vaincu Coca-Cola avec 0€ de Pub',
    platform: 'reels',
    views: '2.9M vues',
    niche: 'Storytelling & Business',
    description: 'Une masterclass de storytelling en arc narratif : Conflit initial, twist inattendu, leçon mémorable.',
    sampleTranscript: `00:00 [Créateur] En 1997, deux amis ont lancé une boisson avec 500€ en poche.
00:04 Tout le monde leur disait que Coca-Cola allait les écraser en 2 semaines.
00:09 Mais ils ont utilisé une technique psychologique géniale appelée le "Marketing de Guerilla".
00:16 Au lieu de payer des affiches publicitaires, ils ont placé des stands déguisés devant les plus grands festivals.
00:25 Résultat ? 10 ans plus tard, leur entreprise a été rachetée pour plus de 200 millions d'euros.
00:34 La leçon pour votre business : ne vous battez jamais sur le terrain de vos concurrents, changez les règles du jeu. Abonne-toi pour plus d'histoires business.`,
    sampleAnalysis: {
      id: 'analysis-preset-2',
      title: 'Comment cette Boisson a Vaincu Coca-Cola avec 0€ de Pub',
      detectedLanguage: 'Français',
      durationEstimated: '38 secondes',
      platformCategory: 'reels',
      viralScore: 91,
      scores: {
        hookStrength: 90,
        retentionPacing: 94,
        emotionalImpact: 92,
        shareability: 89,
        algorithmFit: 90,
      },
      executiveSummary:
        'Ce script repose sur l’archétype universel de "David contre Goliath". Le spectateur est immédiatement captivé par le combat asymétrique contre un géant mondial, suivi d’une révélation stratégique et d’une morale inspirante.',
      hookAnalysis: {
        hookText: 'En 1997, deux amis ont lancé une boisson avec 500€ en poche face à Coca-Cola.',
        hookType: 'Story Hook & David vs Goliath',
        hookRating: 'S-Tier',
        whyItWorks:
          'L’ancrage temporel précis et le contraste extrême (500€ vs multinationale) déclenchent une curiosité narrative irrésistible.',
        alternativeHooks: [
          'L’arnaque de génie qui a permis à deux inconnus de voler des millions à Coca-Cola.',
          'Si vous n’avez pas de budget marketing, copiez exactement cette stratégie de 1997.',
          'Comment créer un empire à 200M€ avec seulement 500€ : l’histoire folle d’Innocent.',
        ],
      },
      timelineBreakdown: [
        {
          timestamp: '00:00 - 00:05',
          phase: '0-5s : L’Amorce & L’Enjeu',
          actionDescription: 'Photo d’archive vintage ou reconstitution avec texte dramatique.',
          spokenText: 'En 1997, deux amis ont lancé une boisson...',
          retentionSignal: 'high',
          editingTip: 'Musique cinématographique intrigante en fond sonore.',
        },
        {
          timestamp: '00:05 - 00:15',
          phase: '5-15s : Le Conflit & L’Obstacle',
          actionDescription: 'Image du géant concurrent et tension sur l’échec imminent.',
          spokenText: 'Tout le monde disait qu’ils allaient être écrasés...',
          retentionSignal: 'high',
          editingTip: 'Utiliser un effet de pulsation sonore pour marquer le danger.',
        },
        {
          timestamp: '00:15 - 00:28',
          phase: '15-28s : Le Coup de Génie (Twist)',
          actionDescription: 'Animation explicative du stratagème avec schéma clair.',
          spokenText: 'Ils ont utilisé une technique appelée le Guerilla Marketing...',
          retentionSignal: 'high',
          editingTip: 'Rythmer chaque étape du plan avec des effets sonores distincts.',
        },
        {
          timestamp: '00:28 - 00:38',
          phase: '28-38s : Le Triomphe & La Morale',
          actionDescription: 'Gros chiffre 200M€ qui apparaît avec confettis subtils et face caméra.',
          spokenText: 'Racheté 200 millions... La leçon : changez les règles du jeu.',
          retentionSignal: 'high',
          editingTip: 'Conclure sur une maxime inspirante que les gens voudront partager en Story.',
        },
      ],
      psychologicalTriggers: [
        {
          trigger: 'Effet Underdog (Soutien au plus faible)',
          explanation: 'L’empathie naturelle pousse le public à encourager les petits créateurs contre les monopoles.',
        },
        {
          trigger: 'Dissonance Cognitive',
          explanation: '500€ de budget ne devrait pas battre des milliards : le cerveau cherche la clé de l’énigme.',
        },
      ],
      keyThemes: ['Business', 'Storytelling', 'Marketing', 'Entrepreneuriat'],
      targetAudience: {
        persona: 'Entrepreneurs, marketeurs, étudiants en commerce et curieux de success stories',
        painPoint: 'Manque de budget pour se faire connaître',
        desire: 'Trouver des astuces ingénieuses pour réussir',
      },
      transcriptSegments: [
        { time: '00:00', speaker: 'Narrateur', text: 'En 1997, deux amis ont lancé une boisson avec 500€ en poche.' },
        { time: '00:04', speaker: 'Narrateur', text: 'Tout le monde leur disait que Coca-Cola allait les écraser en 2 semaines.' },
        { time: '00:09', speaker: 'Narrateur', text: 'Mais ils ont utilisé une technique psychologique géniale appelée le "Marketing de Guerilla".' },
        { time: '00:16', speaker: 'Narrateur', text: 'Au lieu de payer des affiches publicitaires, ils ont placé des stands déguisés devant les plus grands festivals.' },
        { time: '00:25', speaker: 'Narrateur', text: 'Résultat ? 10 ans plus tard, leur entreprise a été rachetée pour plus de 200 millions d’euros.' },
        { time: '00:34', speaker: 'Narrateur', text: 'La leçon pour votre business : ne vous battez jamais sur le terrain de vos concurrents, changez les règles du jeu. Abonne-toi pour plus d’histoires business.' },
      ],
      fullTranscript: `En 1997, deux amis ont lancé une boisson avec 500€ en poche. Tout le monde leur disait que Coca-Cola allait les écraser en 2 semaines. Mais ils ont utilisé une technique psychologique géniale appelée le "Marketing de Guerilla". Au lieu de payer des affiches publicitaires, ils ont placé des stands déguisés devant les plus grands festivals. Résultat ? 10 ans plus tard, leur entreprise a été rachetée pour plus de 200 millions d'euros. La leçon pour votre business : ne vous battez jamais sur le terrain de vos concurrents, changez les règles du jeu. Abonne-toi pour plus d'histoires business.`,
      speakingSpeedWpm: 155,
      remakeBlueprint: {
        titleIdea: 'L’Histoire Folle du Guerilla Marketing qui a Battu un Monopole',
        suggestedHook: 'Comment battre un géant qui a 1000x votre budget avec 1 seule idée.',
        stepByStepScript: [
          {
            shot: 'Plan 1 (0-4s)',
            visualDirection: 'Photo en noir et blanc de deux fondateurs avec logo géant barré en rouge',
            audioVoiceover: 'Comment battre un géant avec 1000x moins de budget ?',
            onScreenText: '🥊 LE COMBAT IMPOSSIBLE',
            soundEffectOrMusic: 'Suspense hit',
          },
          {
            shot: 'Plan 2 (4-14s)',
            visualDirection: 'Graphique montrant l’écart financier massif',
            audioVoiceover: 'En 2002, cette startup a utilisé une ruse que personne n’avait vue venir.',
            onScreenText: '💡 L’IDÉE DE GÉNIE',
            soundEffectOrMusic: 'Glitches audio',
          },
          {
            shot: 'Plan 3 (14-25s)',
            visualDirection: 'Séquence explicative en animation dynamique',
            audioVoiceover: 'Au lieu de payer la pub, ils ont fait parler d’eux gratuitement partout.',
            onScreenText: '📈 EXPLOSION VIRALE',
            soundEffectOrMusic: 'Cash register sound',
          },
          {
            shot: 'Plan 4 (25-35s)',
            visualDirection: 'Face caméra avec message final percutant',
            audioVoiceover: 'Retenez ceci : la créativité bat toujours le capital. Enregistre pour t’en souvenir.',
            onScreenText: '💾 Enregistre cette vidéo',
            soundEffectOrMusic: 'Uplifting finale',
          },
        ],
        recommendedHashtags: ['#business', '#storytelling', '#marketingviral', '#success', '#entrepreneur'],
        thumbnailConcept: 'Deux personnes tenant un produit mystère devant un building de géant',
        bestCallToAction: 'Enregistre ce post pour t’en inspirer dans ton prochain projet.',
      },
    },
  },
];

interface VideoViralAnalyzerViewProps {
  apiKeys?: ApiKeyRecord[];
  userEmail?: string;
  onSendToNotes?: (title: string, content: string) => void;
  onSendToOrchestrator?: (text: string) => void;
  onNavigateTab?: (tab: string) => void;
}

export const VideoViralAnalyzerView: React.FC<VideoViralAnalyzerViewProps> = ({
  apiKeys = [],
  userEmail,
  onSendToNotes,
  onSendToOrchestrator,
  onNavigateTab,
}) => {
  // Mode & Inputs
  const [inputMode, setInputMode] = useState<'upload' | 'url' | 'script' | 'presets' | 'micro'>('url');
  const [selectedPreset, setSelectedPreset] = useState<VideoPresetExample>(PRESET_EXAMPLES[0]);
  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [rawScriptInput, setRawScriptInput] = useState<string>('');
  const [nicheInput, setNicheInput] = useState<string>('Tech & Business');
  const [platformTarget, setPlatformTarget] = useState<'tiktok' | 'shorts' | 'reels' | 'youtube_long'>('tiktok');

  // Media state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [videoBase64, setVideoBase64] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);

  // Analysis result
  const [analysis, setAnalysis] = useState<VideoViralAnalysis>(PRESET_EXAMPLES[0].sampleAnalysis);
  /** Faux tant qu'aucune vraie analyse n'a été renvoyée par le serveur : on n'affiche alors aucun score. */
  const [hasAnalysis, setHasAnalysis] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<string>('');
  // Progression réelle : lecture du fichier (FileReader), envoi (XHR upload), puis étapes serveur.
  const [fileReadFraction, setFileReadFraction] = useState<number | null>(null);
  const [analysisStageIndex, setAnalysisStageIndex] = useState<number>(0);
  const [uploadFraction, setUploadFraction] = useState<number | null>(null);
  const [uploadDetail, setUploadDetail] = useState<string>('');
  const analysisAbortRef = useRef<AbortController | null>(null);
  const [analyzerError, setAnalyzerError] = useState<AnalyzerErrorState | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState<{ provider?: string; model?: string; warning?: string } | null>(null);
  const [savedSummaryToNotes, setSavedSummaryToNotes] = useState<boolean>(false);

  // UI Tabs inside results
  const [activeResultTab, setActiveResultTab] = useState<
    'overview' | 'hook' | 'timeline' | 'transcript' | 'remake' | 'chat'
  >('overview');

  // Copy & Action feedback
  const [copiedFormat, setCopiedFormat] = useState<string | null>(null);
  const [copiedHookIdx, setCopiedHookIdx] = useState<number | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState<boolean>(false);
  const [isSourcePanelCollapsed, setIsSourcePanelCollapsed] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Text Summary & Transformation on demand
  const [summaryType, setSummaryType] = useState<'bullet_points' | 'executive' | 'threads' | 'action_items' | 'linkedin'>('bullet_points');
  const [generatedSummary, setGeneratedSummary] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState<boolean>(false);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [selectedModel, setSelectedModel] = useState<string>('auto');

  // Interactive AI Video Chat
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([
    {
      role: 'assistant',
      text: 'Bonjour ! Je suis votre analyste vidéo & viralité IA. Posez-moi n’importe quelle question sur ce contenu : réécriture pour une autre niche, optimisation des 3 premières secondes, idées de B-Rolls ou estimation de rétention.',
    },
  ]);
  const [chatInput, setChatInput] = useState<string>('');
  const [isChatting, setIsChatting] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Lecteur YouTube : dès qu'un lien YouTube valide est collé (ou renvoyé par
  // l'analyse), la vidéo officielle s'affiche dans le lecteur synchronisé —
  // sans téléchargement, donc sans écran noir.
  const youTubePlayerId =
    (inputMode === 'url' ? youTubeVideoId(videoUrlInput) : '') ||
    youTubeVideoId(analysis.realVideoStats?.videoId) ||
    '';

  // ---------------------------------------------------------------------------
  // 🎤 Micro — dictée vocale (script à analyser ou question du chat IA).
  // Chrome/Edge : reconnaissance navigateur 100 % gratuite (aucun crédit).
  // Sinon : transcription serveur Gemini → Groq Whisper → OpenAI Whisper.
  // ---------------------------------------------------------------------------
  const [micState, setMicState] = useState<VoiceRecorderState>({
    status: 'idle',
    durationSec: 0,
    audioLevel: 0,
    interimText: '',
    errorMessage: null,
    errorActionHint: null,
  });
  const [micTarget, setMicTarget] = useState<'script' | 'chat'>('script');
  const micTargetRef = useRef<'script' | 'chat'>('script');
  const recorderRef = useRef<VoiceAudioRecorder | null>(null);
  const apiKeysRef = useRef(apiKeys);
  const userEmailRef = useRef(userEmail);
  useEffect(() => {
    apiKeysRef.current = apiKeys;
  }, [apiKeys]);
  useEffect(() => {
    userEmailRef.current = userEmail;
  }, [userEmail]);
  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, []);

  const ensureRecorder = (): VoiceAudioRecorder => {
    if (!recorderRef.current) {
      recorderRef.current = new VoiceAudioRecorder({
        onStateChange: (state) => setMicState(state),
        onTranscriptResult: (text) => {
          const clean = text.trim();
          if (!clean) return;
          if (micTargetRef.current === 'chat') {
            setChatInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
          } else {
            setRawScriptInput((prev) => (prev.trim() ? `${prev.trim()}\n${clean}` : clean));
          }
        },
        getApiKey: () => buildProviderKeysMap(apiKeysRef.current).gemini,
        getUserEmail: () => userEmailRef.current || auth.currentUser?.email || undefined,
      });
      // Dictée de script : pas d'arrêt automatique après une courte pause.
      recorderRef.current.setSilenceDuration(60000);
    }
    return recorderRef.current;
  };

  const handleToggleMic = async (target: 'script' | 'chat') => {
    micTargetRef.current = target;
    setMicTarget(target);
    const recorder = ensureRecorder();
    if (micState.status === 'recording' || micState.status === 'requesting') {
      await recorder.stop();
    } else if (micState.status !== 'transcribing') {
      recorder.clearError();
      await recorder.start();
    }
  };

  const isMicRecording = micState.status === 'recording' || micState.status === 'requesting';
  const micDurationLabel = `${String(Math.floor(micState.durationSec / 60)).padStart(2, '0')}:${String(micState.durationSec % 60).padStart(2, '0')}`;

  // Handle file upload
  const handleFileUpload = (file: File) => {
    setVideoFile(file);
    const url = URL.createObjectURL(file);
    setVideoPreviewUrl(url);

    const reader = new FileReader();
    setVideoBase64(null);
    setFileReadFraction(0);
    reader.onprogress = (ev) => setFileReadFraction(ev.lengthComputable ? toFraction(ev.loaded, ev.total) : null);
    reader.onload = () => {
      const b64 = reader.result as string;
      setVideoBase64(b64);
      setFileReadFraction(null);
    };
    reader.onerror = () => setFileReadFraction(null);
    reader.readAsDataURL(file);
  };

  // Run AI Video Analysis (le mode 🎤 Micro analyse le script dicté)
  const handleRunAnalysis = async (forcedMode?: 'url') => {
    const currentMode = forcedMode || inputMode;
    const effectiveMode: 'upload' | 'url' | 'script' | 'presets' = currentMode === 'micro' ? 'script' : currentMode;
    if (effectiveMode === 'url' && !videoUrlInput.trim()) {
      setAnalyzerError({ message: 'Colle d’abord le lien de ta vidéo (TikTok, YouTube, Reels…).', persistent: false });
      setTimeout(() => setAnalyzerError(null), 6000);
      return;
    }
    if (effectiveMode === 'script' && !rawScriptInput.trim()) {
      setAnalyzerError({
        message:
          inputMode === 'micro'
            ? 'Aucun texte à analyser : appuyez sur le micro et dictez votre script, puis relancez l’analyse.'
            : 'Collez d’abord un script ou une transcription — ou dictez-la via l’onglet 🎤 Micro (gratuit sur Chrome/Edge).',
        persistent: true,
      });
      return;
    }
    setIsAnalyzing(true);
    setAnalyzerError(null);
    setAnalysisNotice(null);
    setAnalysisStageIndex(0);
    setUploadFraction(null);
    setUploadDetail('');
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    const isTikTok = effectiveMode === 'url' && /tiktok\.com/i.test(videoUrlInput);
    const isYouTube = effectiveMode === 'url' && /(?:youtu\.be\/|youtube\.com)/i.test(videoUrlInput);
    if (isTikTok) {
      setAnalysisProgress('Connexion au flux TikTok & extraction des métriques réelles...');
    } else if (isYouTube) {
      setAnalysisProgress('Gemini regarde la vidéo YouTube (images + son) puis analyse le montage...');
    } else {
      setAnalysisProgress('Extraction de la parole et analyse multimodale du rythme...');
    }

    try {
      let bodyPayload: any = {
        platformCategory: platformTarget,
        niche: nicheInput,
      };

      if (effectiveMode === 'upload' && videoBase64) {
        bodyPayload.videoBase64 = videoBase64;
        bodyPayload.mimeType = videoFile?.type || 'video/mp4';
      } else if (effectiveMode === 'url' && videoUrlInput) {
        bodyPayload.videoUrl = videoUrlInput;
        bodyPayload.topic = `Analyse de la vidéo à partir du lien : ${videoUrlInput}`;
      } else if (effectiveMode === 'script' && rawScriptInput) {
        bodyPayload.transcriptText = rawScriptInput;
        if (inputMode === 'micro') bodyPayload.topic = 'Script dicté au micro par le créateur';
      } else if (effectiveMode === 'presets' && selectedPreset) {
        bodyPayload.transcriptText = selectedPreset.sampleTranscript;
        bodyPayload.topic = selectedPreset.title;
      }

      setAnalysisProgress('Calcul des scores de viralité et autopsie de l’accroche...');

      // Extract active Gemini API key if available in user's vault
      const activeGeminiKey =
        apiKeys.find(
          (k) =>
            (k.provider === 'gemini' || k.provider === 'google' || k.id === 'k_gemini_server') &&
            k.key &&
            k.key.trim().length > 5
        )?.key || '';

      let authToken = '';
      try {
        if (auth.currentUser) {
          authToken = await auth.currentUser.getIdToken();
        }
      } catch {}

      const effectiveEmail = userEmail || auth.currentUser?.email || '';

      const reqHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (activeGeminiKey) {
        reqHeaders['x-gemini-api-key'] = activeGeminiKey;
      }
      if (authToken) {
        reqHeaders['Authorization'] = `Bearer ${authToken}`;
      }
      if (effectiveEmail) {
        reqHeaders['x-user-email'] = effectiveEmail;
      }

      if (activeGeminiKey) {
        bodyPayload.apiKey = activeGeminiKey;
      }
      // Toutes les clés du coffre : si Gemini est en crédits épuisés (402),
      // le serveur bascule automatiquement sur Groq/OpenRouter/Mistral…
      const providerKeysMap = buildProviderKeysMap(apiKeys);
      if (Object.keys(providerKeysMap).length > 0) {
        bodyPayload.apiKeys = providerKeysMap;
      }
      if (effectiveEmail) {
        bodyPayload.userEmail = effectiveEmail;
      }

      // Étape 1 « Envoi… » : progression mesurée octet par octet (XHR), puis analyse côté serveur.
      setAnalysisStageIndex(1);
      const res = await postWithUploadProgress('/api/video/analyze-viral', {
        headers: reqHeaders,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
        onUploadProgress: ({ loaded, total }) => {
          setUploadFraction(toFraction(loaded, total));
          setUploadDetail(total ? `${formatBytes(loaded)} / ${formatBytes(total)}` : formatBytes(loaded));
        },
        onUploadDone: () => {
          setUploadFraction(null);
          setUploadDetail('');
          setAnalysisStageIndex(2);
        },
      });
      setAnalysisStageIndex(3);

      if (!res.ok) {
        const errJson = res.json();
        const structuredError = new Error(errJson?.error || 'Erreur lors de l’analyse vidéo.') as Error & {
          code?: string;
          hint?: string;
          actionUrl?: string;
        };
        structuredError.code = typeof errJson?.code === 'string' ? errJson.code : undefined;
        structuredError.hint = typeof errJson?.hint === 'string' ? errJson.hint : undefined;
        structuredError.actionUrl = typeof errJson?.actionUrl === 'string' ? errJson.actionUrl : undefined;
        throw structuredError;
      }

      const data = res.json() || {};
      if (data.data) {
        setAnalysis(data.data);
        setHasAnalysis(true);
        setActiveResultTab('overview');
        if (data.warning || data.provider) {
          setAnalysisNotice({ provider: data.provider, model: data.model, warning: data.warning });
        }

        // If TikTok extractor retrieved the live MP4 stream URL, bind it to preview player!
        if (data.data.realVideoStats?.videoDownloadUrl && !videoPreviewUrl) {
          setVideoPreviewUrl(data.data.realVideoStats.videoDownloadUrl);
        }
      }
    } catch (err: any) {
      if (isAbortError(err)) {
        setAnalyzerError({ message: 'Analyse annulée.', persistent: false });
        setTimeout(() => setAnalyzerError(null), 4000);
        return;
      }
      console.error('Erreur analyse vidéo:', err);
      const code = typeof err?.code === 'string' ? err.code : undefined;
      const persistent = code ? PERSISTENT_ANALYZER_ERROR_CODES.includes(code) : false;
      setAnalyzerError({
        message: err.message || 'Impossible d’effectuer l’analyse vidéo. Veuillez vérifier la connexion ou les clés API.',
        code,
        hint: typeof err?.hint === 'string' ? err.hint : undefined,
        actionUrl: typeof err?.actionUrl === 'string' ? err.actionUrl : undefined,
        persistent,
      });
      // Les erreurs de facturation/clé restent affichées (liens de résolution à lire) ;
      // seules les erreurs transitoires disparaissent automatiquement.
      if (!persistent) {
        setTimeout(() => setAnalyzerError(null), 8000);
      }
    } finally {
      analysisAbortRef.current = null;
      setIsAnalyzing(false);
      setAnalysisProgress('');
      setUploadFraction(null);
      setUploadDetail('');
    }
  };

  const analysisStages = ['Préparation…', inputMode === 'upload' ? 'Envoi de la vidéo…' : 'Envoi…', 'Analyse IA…', 'Rédaction du rapport…'];
  const analysisProgressBar = (
    <ProgressBar
      id="videoAnalysisProgress"
      active={isAnalyzing}
      stages={analysisStages}
      stageIndex={analysisStageIndex}
      value={analysisStageIndex === 1 ? uploadFraction : null}
      detail={analysisStageIndex === 1 ? uploadDetail : undefined}
      label={analysisStageIndex === 2 ? analysisProgress || undefined : undefined}
      onCancel={() => analysisAbortRef.current?.abort()}
    />
  );

  // Send message in interactive Video Chat
  const handleSendChatMessage = async () => {
    if (!chatInput.trim() || isChatting) return;
    const userMsg = chatInput.trim();
    setChatInput('');
    setChatMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setIsChatting(true);

    try {
      const contextPrompt = `Tu es un expert mondial en viralité vidéo. Tu as sous les yeux l'analyse complète de la vidéo suivante :
Titre : ${analysis.title}
Score Viral : ${analysis.viralScore}/100
Hook : ${analysis.hookAnalysis.hookText}
Transcription complète : ${analysis.fullTranscript}
Blueprint Remake : ${JSON.stringify(analysis.remakeBlueprint)}

L'utilisateur te pose une question sur cette vidéo : "${userMsg}"
Réponds de manière ultra-précise, actionnable, en français et avec des conseils de créateur de contenu expérimenté.`;

      const result = await executeOrchestratedChat({
        messages: [{ id: `msg-${Date.now()}`, role: 'user', content: contextPrompt, timestamp: new Date().toISOString() }],
        selectedModel,
        apiKeys,
        systemInstruction: 'Tu es un expert mondial en viralité vidéo, algorithmes TikTok/Reels/Shorts et rétention d audience.',
      });

      if (result.text) {
        setChatMessages((prev) => [...prev, { role: 'assistant', text: result.text }]);
      }
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Désolé, une erreur est survenue lors de la génération de la réponse.' },
      ]);
    } finally {
      setIsChatting(false);
    }
  };

  // Generate Summary / Reformatting on Demand
  const handleGenerateSummary = async (typeOverride?: typeof summaryType) => {
    const selectedType = typeOverride || summaryType;
    setIsSummarizing(true);
    try {
      let promptTask = '';
      if (selectedType === 'bullet_points') {
        promptTask = 'Génère une synthèse en 5 points clés ultra-clairs et actionnables du contenu de cette vidéo. Utilise des emojis et du gras.';
      } else if (selectedType === 'executive') {
        promptTask = 'Rédige un résumé exécutif condensé (1 paragraphe de contexte, 1 paragraphe de solution, 1 conclusion clé).';
      } else if (selectedType === 'threads') {
        promptTask = 'Transforme ce texte en un Thread Twitter/X viral de 5 tweets accrocheurs avec emojis et call to action.';
      } else if (selectedType === 'action_items') {
        promptTask = 'Extrais une checklist de passage à l’action (To-Do List concrète) à appliquer immédiatement après avoir vu cette vidéo.';
      } else if (selectedType === 'linkedin') {
        promptTask = 'Rédige un post LinkedIn percutant basé sur ces apprentissages (Hook fort, aération, enseignements business, question d’ouverture pour les commentaires).';
      }

      const prompt = `Voici la transcription intégrale d'une vidéo virale :
"""
${analysis.fullTranscript}
"""

Titre de la vidéo : ${analysis.title}
Niche : ${analysis.platformCategory}

MISSION : ${promptTask}
Réponds en français avec un ton expert, percutant et soigné.`;

      const result = await executeOrchestratedChat({
        messages: [{ id: `sum-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date().toISOString() }],
        selectedModel,
        apiKeys,
        systemInstruction: 'Tu es un expert en synthèse et copywriting pour créateurs de contenu.',
      });

      if (result.text) {
        setGeneratedSummary(result.text);
      }
    } catch (err) {
      console.error('Erreur génération résumé:', err);
      setGeneratedSummary('Erreur lors de la génération du résumé. Veuillez vérifier la connexion.');
    } finally {
      setIsSummarizing(false);
    }
  };

  // Download raw transcript as .TXT
  const handleDownloadTranscriptTxt = () => {
    const header = `TITRE : ${analysis.title}\nPLATEFORME : ${analysis.platformCategory}\nDURÉE : ${analysis.durationEstimated}\nSCORE VIRAL : ${analysis.viralScore}/100\n\n=== TRANSCRIPTION INTÉGRALE ===\n\n`;
    const body = analysis.transcriptSegments.map((s) => `[${s.time}] ${s.speaker} : ${s.text}`).join('\n');
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transcription_${analysis.title.slice(0, 30).replace(/\s+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Download raw transcript as .SRT
  const handleDownloadTranscriptSrt = () => {
    let srt = '';
    analysis.transcriptSegments.forEach((seg, idx) => {
      // Formater le temps approximatif
      const parts = seg.time.split(':');
      const min = parts[0] || '00';
      const sec = parts[1] || '00';
      const start = `00:${min.padStart(2, '0')}:${sec.padStart(2, '0')},000`;
      const endSec = (parseInt(sec, 10) + 3).toString().padStart(2, '0');
      const end = `00:${min.padStart(2, '0')}:${endSec},000`;
      
      srt += `${idx + 1}\n${start} --> ${end}\n${seg.text}\n\n`;
    });

    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sous-titres_${analysis.title.slice(0, 30).replace(/\s+/g, '_')}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Send content to Orchestrator AI
  const handleSendToOrchestratorAI = (customPrompt?: string) => {
    if (onSendToOrchestrator) {
      const text = customPrompt || `Voici le script et la transcription de la vidéo "${analysis.title}" :\n\n${analysis.fullTranscript}\n\nPeux-tu m'aider à créer une stratégie complète basée sur ce contenu ?`;
      onSendToOrchestrator(text);
    }
  };

  // Export PDF Report
  const handleExportPDF = () => {
    generateVideoViralReportPDF(analysis);
  };

  // Copy Full Markdown / Script
  const handleCopyMarkdown = () => {
    const md = `# Rapport de Viralité : ${analysis.title}\n\n**Score Viral : ${analysis.viralScore}/100**\n\n## 1. Accroche (Hook)\n- **Texte :** « ${analysis.hookAnalysis.hookText} »\n- **Type :** ${analysis.hookAnalysis.hookType}\n- **Pourquoi ça marche :** ${analysis.hookAnalysis.whyItWorks}\n\n## 2. Transcription Synchronisée\n${analysis.transcriptSegments.map((s) => `[${s.time}] **${s.speaker}** : ${s.text}`).join('\n')}\n\n## 3. Script de Remake\n${analysis.remakeBlueprint.stepByStepScript.map((step) => `### ${step.shot}\n- **Visuel :** ${step.visualDirection}\n- **Voix-off :** ${step.audioVoiceover}\n- **Texte écran :** ${step.onScreenText} (${step.soundEffectOrMusic})`).join('\n\n')}`;
    navigator.clipboard.writeText(md);
    setCopiedFormat('md');
    setTimeout(() => setCopiedFormat(null), 2000);
  };

  // Send to Prompts & Notes
  const handleSendToNotes = () => {
    if (onSendToNotes) {
      const fullText = `# Analyse Vidéo & Script Viral : ${analysis.title}\n\n> ${analysis.executiveSummary}\n\n## Hook Analysé\n« ${analysis.hookAnalysis.hookText} »\n\n## Script Prêt à Tourner\n${analysis.remakeBlueprint.stepByStepScript.map((st) => `- **${st.shot}** : ${st.audioVoiceover} *(Visuel: ${st.visualDirection})*`).join('\n')}\n\n## Hashtags\n${analysis.remakeBlueprint.recommendedHashtags.join(' ')}`;
      onSendToNotes(analysis.title, fullText);
      setCopiedFormat('notes');
      setTimeout(() => setCopiedFormat(null), 2000);
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6" id="videoViralAnalyzerContainer">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#0d0e17]/90 p-5 backdrop-blur-xl shadow-2xl">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-tr from-rose-500 via-violet-600 to-amber-400 p-0.5 shadow-lg shadow-rose-500/20">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#090a10]">
              <Flame className="h-6 w-6 text-rose-400" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold text-white font-['Plus_Jakarta_Sans']">
                Analyseur Vidéo IA & Rétention Virale
              </h1>
              <span className="rounded-full bg-gradient-to-r from-rose-500/20 to-amber-500/20 border border-rose-500/30 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                ⚡ TikTok • Shorts • Reels
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Extraction de parole, 🎤 dictée micro, autopsie de l’accroche (Hook 0-3s), psychologie de rétention et générateur de scripts prêts à tourner. Bascule automatique multi-fournisseurs si les crédits Gemini sont épuisés.
            </p>
          </div>
        </div>

        {/* Action Header Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsSourcePanelCollapsed(!isSourcePanelCollapsed)}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 transition-all"
            title={isSourcePanelCollapsed ? 'Afficher le panneau de configuration' : 'Masquer le panneau pour agrandir le rapport'}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-rose-400" />
            <span>{isSourcePanelCollapsed ? 'Afficher Source' : 'Plein Écran'}</span>
          </button>

          {hasAnalysis && onSendToNotes && (
            <button
              onClick={handleSendToNotes}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
              title="Envoyer vers l’onglet Prompts & Notes"
            >
              {copiedFormat === 'notes' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-violet-400" />
              )}
              <span>{copiedFormat === 'notes' ? 'Envoyé !' : 'Vers Notes'}</span>
            </button>
          )}

          {hasAnalysis && (<button
            onClick={handleCopyMarkdown}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
            title="Copier le rapport complet au format Markdown"
          >
            {copiedFormat === 'md' ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <FileCode className="h-3.5 w-3.5 text-cyan-400" />
            )}
            <span>{copiedFormat === 'md' ? 'Copié !' : 'Copier Script'}</span>
          </button>)}

          {hasAnalysis && (<button
            onClick={handleExportPDF}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 via-violet-600 to-amber-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-rose-600/20 hover:opacity-90 transition-all"
            title="Télécharger le rapport de viralité complet en PDF"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Rapport PDF</span>
          </button>)}
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Input Selector & Media Player */}
        {!isSourcePanelCollapsed && (
          <div className="space-y-5 lg:col-span-4">
            {/* Mode Tabs */}
            <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5" /> Source Vidéo
                </span>
                <span className="text-[10px] text-zinc-400">Sélectionnez le mode</span>
              </div>

              {/* Mode Switcher Buttons */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 rounded-xl bg-black/40 p-1 border border-white/5">
                <button
                  onClick={() => setInputMode('presets')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                    inputMode === 'presets'
                      ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Zap className="h-3 w-3" />
                  <span>Presets</span>
                </button>
                <button
                  onClick={() => setInputMode('upload')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                    inputMode === 'upload'
                      ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Upload className="h-3 w-3" />
                  <span>Fichier</span>
                </button>
                <button
                  onClick={() => setInputMode('url')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                    inputMode === 'url'
                      ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Radio className="h-3 w-3" />
                  <span>Lien URL</span>
                </button>
                <button
                  onClick={() => setInputMode('script')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                    inputMode === 'script'
                      ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <FileText className="h-3 w-3" />
                  <span>Script</span>
                </button>
                <button
                  onClick={() => setInputMode('micro')}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold transition-all ${
                    inputMode === 'micro'
                      ? 'bg-gradient-to-r from-rose-600 to-violet-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title="Dictez votre script au micro — gratuit sur Chrome/Edge, sans crédit Gemini"
                >
                  <Mic className="h-3 w-3" />
                  <span>Micro</span>
                </button>
              </div>

              {/* Mode 1: Presets Showcase */}
              {inputMode === 'presets' && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-zinc-400 block">
                    Exemples de vidéos à analyser (le diagnostic est calculé au clic) :
                  </span>
                  <div className="space-y-2">
                    {PRESET_EXAMPLES.map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => {
                          setSelectedPreset(preset);
                        }}
                        className={`w-full flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                          selectedPreset.id === preset.id
                            ? 'border-rose-500/50 bg-rose-500/10 shadow-md shadow-rose-500/10'
                            : 'border-white/5 bg-white/[0.02] hover:border-white/20 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className="text-xs font-bold text-white line-clamp-1">
                            {preset.title}
                          </span>
                          <span className="rounded-full bg-rose-500/20 border border-rose-500/30 px-2 py-0.5 text-[9px] font-bold text-rose-300">
                            🔥 {preset.views}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-1 line-clamp-2">
                          {preset.description}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Mode 2: Upload File */}
              {inputMode === 'upload' && (
                <div className="space-y-3">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileUpload(e.target.files[0]);
                      }
                    }}
                    accept="video/mp4,video/webm,video/quicktime,audio/*"
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-white/15 bg-black/40 p-6 text-center cursor-pointer hover:border-rose-500/50 hover:bg-rose-500/5 transition-all"
                  >
                    <Upload className="h-8 w-8 text-rose-400 mb-2" />
                    <span className="text-xs font-bold text-white">
                      Glissez votre vidéo ou cliquez pour importer
                    </span>
                    <span className="text-[10px] text-zinc-500 mt-1">
                      MP4, MOV, WEBM, MP3 (Max 50 Mo)
                    </span>
                  </div>

                  {videoFile && (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
                      <span className="truncate font-semibold">{videoFile.name}</span>
                      <span className="text-[10px] opacity-75">
                        {(videoFile.size / (1024 * 1024)).toFixed(1)} Mo
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Mode 3: Video URL */}
              {inputMode === 'url' && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-zinc-400">
                        Lien YouTube, TikTok, Shorts ou Reels
                      </label>
                      <span className="text-[10px] text-rose-400 font-medium flex items-center gap-1">
                        <Zap className="h-3 w-3" /> YouTube & TikTok Supportés
                      </span>
                    </div>
                    <input
                      type="url"
                      value={videoUrlInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVideoUrlInput(val);
                        if (/tiktok\.com/i.test(val)) {
                          setPlatformTarget('tiktok');
                        } else if (/youtube\.com\/shorts/i.test(val)) {
                          setPlatformTarget('shorts');
                        } else if (/youtu\.be|youtube\.com\/(?:watch|embed|v)/i.test(val)) {
                          setPlatformTarget('youtube_long');
                        } else if (/instagram\.com\/(reel|p)\//i.test(val)) {
                          setPlatformTarget('reels');
                        }
                      }}
                      placeholder="https://www.youtube.com/watch?v=... ou TikTok"
                      className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-white placeholder-zinc-500 focus:border-rose-500 focus:outline-none font-mono"
                    />
                  </div>

                  {/* Fast Test Presets */}
                  <div className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5 space-y-1.5">
                    <span className="text-[10px] font-semibold text-zinc-400 flex items-center gap-1">
                      <span>⚡</span> Tester un lien réel en 1 clic :
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setVideoUrlInput('https://www.youtube.com/watch?v=eBgFW2n0Svg');
                          setPlatformTarget('youtube_long');
                          setNicheInput('Interview & Humour');
                        }}
                        className="rounded-lg border border-red-500/20 bg-red-500/10 px-2 py-1 text-[10px] font-medium text-red-300 hover:bg-red-500/20 transition-all"
                      >
                        🎬 YouTube Legend (Redouane)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoUrlInput('https://www.tiktok.com/@scout2015/video/6718335390845095173');
                          setPlatformTarget('tiktok');
                          setNicheInput('Animaux & Lifestyle');
                        }}
                        className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-2 py-1 text-[10px] font-medium text-rose-300 hover:bg-rose-500/20 transition-all"
                      >
                        🐶 TikTok Chiot Viral (Scout)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVideoUrlInput('https://www.tiktok.com/@zachking/video/6768504823336881414');
                          setPlatformTarget('tiktok');
                          setNicheInput('Magie & Effets Visuels');
                        }}
                        className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-300 hover:bg-amber-500/20 transition-all"
                      >
                        🧙 Zach King Magic Broom
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Mode 4: Script / Transcript */}
              {inputMode === 'script' && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-zinc-400">
                        Collez le Script ou la Transcription de la vidéo
                      </label>
                      <button
                        type="button"
                        onClick={() => setInputMode('micro')}
                        className="flex items-center gap-1 text-[10px] font-bold text-rose-300 hover:text-rose-200"
                        title="Dicter le script à la voix plutôt que le taper"
                      >
                        <Mic className="h-3 w-3" /> Dicter au micro
                      </button>
                    </div>
                    <textarea
                      value={rawScriptInput}
                      onChange={(e) => setRawScriptInput(e.target.value)}
                      rows={6}
                      placeholder="Collez ici le texte prononcé, les horodatages ou le script complet à analyser..."
                      className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-white placeholder-zinc-500 focus:border-rose-500 focus:outline-none resize-none leading-relaxed"
                    />
                  </div>
                </div>
              )}

              {/* Mode 5: 🎤 Micro — Dictée vocale du script */}
              {inputMode === 'micro' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-rose-500/25 bg-gradient-to-br from-rose-950/40 via-black/40 to-violet-950/30 p-4 space-y-3">
                    <div className="flex flex-col items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleMic('script')}
                        disabled={micState.status === 'transcribing'}
                        className={`flex h-16 w-16 items-center justify-center rounded-full text-white shadow-xl transition-all disabled:opacity-50 ${
                          isMicRecording
                            ? 'bg-rose-600 shadow-rose-600/40 animate-pulse'
                            : 'bg-gradient-to-tr from-rose-600 via-violet-600 to-amber-500 shadow-violet-600/30 hover:scale-105'
                        }`}
                        title={isMicRecording ? 'Arrêter et transcrire' : 'Démarrer la dictée'}
                      >
                        {micState.status === 'transcribing' ? (
                          <RefreshCw className="h-7 w-7 animate-spin" />
                        ) : isMicRecording ? (
                          <Square className="h-7 w-7" />
                        ) : (
                          <Mic className="h-7 w-7" />
                        )}
                      </button>
                      <div className="text-center">
                        <div className="text-xs font-bold text-white">
                          {micState.status === 'transcribing'
                            ? 'Transcription en cours…'
                            : isMicRecording
                              ? `🔴 Enregistrement… ${micDurationLabel}`
                              : 'Appuyez et dictez votre script à voix haute'}
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          Chrome/Edge : reconnaissance du navigateur 100 % gratuite, aucun crédit requis.
                          Sinon : Gemini → Groq Whisper (gratuit).
                        </p>
                      </div>
                      {isMicRecording && (
                        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all duration-150"
                            style={{ width: `${Math.min(100, Math.round(micState.audioLevel * 100))}%` }}
                          />
                        </div>
                      )}
                      {isMicRecording && (
                        <p className="w-full rounded-lg bg-black/40 border border-white/10 p-2 text-[11px] text-zinc-300 italic min-h-[36px]">
                          {micState.interimText ? `🎙️ ${micState.interimText}` : 'Parlez maintenant…'}
                        </p>
                      )}
                    </div>

                    {micState.errorMessage && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200 space-y-1">
                        <div className="font-bold">{micState.errorMessage}</div>
                        {micState.errorActionHint && <div className="text-rose-300/90">{micState.errorActionHint}</div>}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-semibold text-zinc-400">
                        Script dicté (modifiable avant analyse)
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-zinc-500">
                          {rawScriptInput.trim() ? rawScriptInput.trim().split(/\s+/).length : 0} mots
                        </span>
                        {rawScriptInput.trim() && (
                          <button
                            type="button"
                            onClick={() => setRawScriptInput('')}
                            className="text-[10px] font-semibold text-zinc-400 hover:text-rose-300"
                          >
                            Effacer
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      value={rawScriptInput}
                      onChange={(e) => setRawScriptInput(e.target.value)}
                      rows={6}
                      placeholder="Votre dictée apparaîtra ici. Vous pouvez aussi taper ou corriger le texte, puis lancer l’autopsie ci-dessous."
                      className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-white placeholder-zinc-500 focus:border-rose-500 focus:outline-none resize-none leading-relaxed"
                    />
                    <p className="text-[10px] text-zinc-500 mt-1">
                      💡 Astuce rétention : dictez votre accroche des 3 premières secondes telle que vous la prononcerez face caméra — l’analyse mesurera son impact réel.
                    </p>
                  </div>
                </div>
              )}

              {/* Configuration Selectors */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                    Format Cible
                  </label>
                  <select
                    value={platformTarget}
                    onChange={(e) => setPlatformTarget(e.target.value as any)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-rose-500 focus:outline-none"
                  >
                    <option value="tiktok">TikTok (9:16)</option>
                    <option value="shorts">YouTube Shorts</option>
                    <option value="reels">Instagram Reels</option>
                    <option value="youtube_long">YouTube (16:9 Long)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-zinc-400 mb-1">
                    Thématique / Niche
                  </label>
                  <input
                    type="text"
                    value={nicheInput}
                    onChange={(e) => setNicheInput(e.target.value)}
                    placeholder="Ex: Tech, E-com, Finance"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              {analyzerError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-100 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-rose-200">
                      {analyzerError.code === 'GEMINI_BILLING_DEPLETED' || analyzerError.code === 'BILLING_DEPLETED' ? (
                        <>
                          <CreditCard className="h-4 w-4 text-amber-400" /> Crédits Gemini épuisés (402)
                        </>
                      ) : analyzerError.code === 'MISSING_API_KEY' || analyzerError.code === 'GEMINI_KEY_REQUIRED_FOR_VIDEO' ? (
                        <>
                          <KeyRound className="h-4 w-4 text-amber-400" /> Clé API à configurer
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-4 w-4 text-rose-400" /> Erreur d’analyse
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAnalyzerError(null)}
                      className="text-rose-400 hover:text-white font-bold"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="leading-relaxed">{analyzerError.message}</p>
                  {analyzerError.hint && (
                    <p className="text-[11px] leading-relaxed text-amber-200/90 bg-black/30 border border-amber-500/20 rounded-lg p-2">
                      ✅ {analyzerError.hint}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {analyzerError.code === 'VIDEO_CONTENT_UNAVAILABLE' && (
                      <button
                        type="button"
                        id="videoUploadFallbackBtn"
                        onClick={() => {
                          setInputMode('upload');
                          setAnalyzerError(null);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 transition-all"
                      >
                        <Upload className="h-3 w-3" /> Importer le fichier MP4
                      </button>
                    )}
                    {analyzerError.actionUrl && (
                      <a
                        href={analyzerError.actionUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-amber-500 to-rose-500 px-2.5 py-1.5 text-[11px] font-bold text-white hover:opacity-90 transition-all"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {analyzerError.actionUrl.includes('groq') ? 'Clé Groq gratuite' : 'Clé gratuite AI Studio'}
                      </a>
                    )}
                    {onNavigateTab && analyzerError.code !== 'VIDEO_CONTENT_UNAVAILABLE' && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('api_vault')}
                        className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-100 hover:bg-white/10 transition-all"
                      >
                        <KeyRound className="h-3 w-3 text-cyan-400" /> Ouvrir le Coffre API
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('micro');
                        setAnalyzerError(null);
                      }}
                      className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/25 transition-all"
                    >
                      <Mic className="h-3 w-3" /> Utiliser le Micro (gratuit)
                    </button>
                  </div>
                </div>
              )}

              {fileReadFraction !== null && (
                <ProgressBar
                  id="videoFileReadProgress"
                  active
                  compact
                  label="Lecture du fichier vidéo…"
                  value={fileReadFraction}
                  detail={videoFile ? formatBytes(videoFile.size) : undefined}
                />
              )}

              {/* Launch Analysis Button */}
              <button
                onClick={() => handleRunAnalysis()}
                disabled={isAnalyzing || fileReadFraction !== null}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 via-violet-600 to-amber-500 py-3 text-xs font-bold text-white shadow-lg shadow-rose-600/30 hover:opacity-90 disabled:opacity-50 transition-all"
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>{analysisProgress || 'Analyse en cours...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Lancer l’Autopsie & Diagnostic</span>
                  </>
                )}
              </button>
              {analysisProgressBar}
            </div>

            {/* Lecteur synchronisé : fichier importé, flux TikTok, ou vidéo YouTube officielle */}
            {(videoPreviewUrl || youTubePlayerId) && (
              <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                  <Film className="h-3.5 w-3.5" /> Lecteur Vidéo Synchronisé
                </span>
                <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-white/10">
                  {videoPreviewUrl ? (
                    <video
                      ref={videoRef}
                      src={videoPreviewUrl}
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                      className="w-full h-full object-contain"
                      controls
                    />
                  ) : (
                    <iframe
                      src={youTubeEmbedUrl(youTubePlayerId)}
                      title="Lecteur YouTube — analyse vidéo"
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                    />
                  )}
                </div>
                {!videoPreviewUrl && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                    <span>Vidéo YouTube officielle — Gemini l’analyse directement (images + son).</span>
                    <a
                      href={youTubeWatchUrl(youTubePlayerId)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 font-semibold text-zinc-300 hover:bg-white/5 transition-all"
                    >
                      <ExternalLink className="h-3 w-3" /> YouTube
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Right Column : état vide honnête tant qu'aucune vraie analyse n'existe */}
        {!hasAnalysis && (
          <div
            className={`${isSourcePanelCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'} flex items-center justify-center`}
            data-testid="viral-empty-state"
          >
            <div className="w-full max-w-xl space-y-4 rounded-2xl border border-white/10 bg-[#0d0e17] p-8 text-center shadow-2xl">
              <h2 className="text-lg font-bold text-white">Analyse ta vidéo</h2>
              <p className="text-sm text-zinc-400">
                Colle le lien d’une vidéo courte. Le score et les conseils apparaissent ici une fois l’analyse terminée.
              </p>
              <input
                type="url"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isAnalyzing) {
                    setInputMode('url');
                    handleRunAnalysis('url');
                  }
                }}
                placeholder="https://www.tiktok.com/@compte/video/…"
                aria-label="Lien de la vidéo"
                className="w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-rose-400/60 focus:outline-none"
              />
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => {
                  setInputMode('url');
                  handleRunAnalysis('url');
                }}
                className="w-full rounded-xl bg-gradient-to-r from-rose-600 via-violet-600 to-amber-500 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {isAnalyzing ? 'Analyse en cours…' : 'Analyser'}
              </button>
              {analysisProgressBar}
              <p className="text-xs text-zinc-500">Tu peux aussi envoyer un fichier, coller un script ou dicter au micro dans le panneau de gauche.</p>
            </div>
          </div>
        )}

        {/* Right Column: Deep Viral Diagnostic Dashboard */}
        {hasAnalysis && (
        <div className={`${isSourcePanelCollapsed ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-5 transition-all`}>
          {/* Main Results Card */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-6 shadow-2xl space-y-6">
            {/* Top Score Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-rose-500/10 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-300 uppercase tracking-wider">
                    🔥 {analysis.platformCategory.toUpperCase()} DIAGNOSTIC
                  </span>
                  <span className="text-xs text-zinc-500">
                    ⏱️ {analysis.durationEstimated} • {analysis.speakingSpeedWpm} WPM
                  </span>
                  {analysis.watchedVideoProvider === 'youtube' ? (
                    <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      ✓ Vidéo YouTube Regardée par Gemini
                    </span>
                  ) : analysis.isDirectAudioPresent ? (
                    <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      ✓ Flux Multimodal Direct Inspecté
                    </span>
                  ) : analysis.analysisMethod === 'transcript_grounded' ? (
                    <span className="rounded-full bg-violet-500/10 border border-violet-500/30 px-2 py-0.5 text-[9px] font-bold text-violet-300">
                      ✓ Transcription Fournie Inspectée
                    </span>
                  ) : (
                    <span className="rounded-full bg-blue-500/10 border border-blue-500/30 px-2 py-0.5 text-[9px] font-bold text-blue-300">
                      ✓ Métadonnées Certifiées & Grounding Web
                    </span>
                  )}
                  {analysis.realVideoStats && (
                    <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                      {analysis.realVideoStats.videoId
                        ? '✓ Source YouTube Vérifiée'
                        : analysis.realVideoStats.extractedVia?.includes('youtube')
                          ? '✓ Source YouTube Vérifiée'
                          : '✓ Métriques Réelles'}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-white mt-1.5 line-clamp-1">
                  {analysis.title}
                </h2>
                {analysis.realVideoStats?.authorName && (
                  <div className="flex items-center gap-2 text-xs text-zinc-400 mt-1">
                    {analysis.realVideoStats.authorAvatar && (
                      <img
                        src={analysis.realVideoStats.authorAvatar}
                        alt="Author"
                        className="w-4 h-4 rounded-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <span className="text-zinc-300 font-medium">{analysis.realVideoStats.authorName}</span>
                    {analysis.realVideoStats.authorHandle && (
                      <span className="text-zinc-500">@{analysis.realVideoStats.authorHandle}</span>
                    )}
                    {analysis.realVideoStats.soundTitle && (
                      <span className="text-zinc-400 text-[11px] truncate max-w-xs">
                        🎵 {analysis.realVideoStats.soundTitle}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Big Viral Score Meter */}
              <div className="flex items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5">
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    Score de Viralité
                  </div>
                  <div className="text-[11px] text-zinc-400">Potentiel Algorithmique</div>
                </div>
                <div className="text-3xl font-black font-mono bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 bg-clip-text text-transparent">
                  {analysis.viralScore}
                  <span className="text-xs text-zinc-400 font-normal">/100</span>
                </div>
              </div>
            </div>

            {/* Fallback provider notice (ex. Gemini 402 → Groq) */}
            {analysisNotice?.warning && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-start justify-between gap-2 text-xs">
                <span className="flex items-start gap-2 text-amber-100 leading-relaxed">
                  <Zap className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-amber-300">Bascule automatique :</strong> {analysisNotice.warning}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setAnalysisNotice(null)}
                  className="text-amber-400 hover:text-white font-bold"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Real TikTok Engagement Metrics (if available) */}
            {analysis.realVideoStats && (
              <div className="rounded-xl border border-rose-500/20 bg-gradient-to-r from-rose-950/30 via-black/40 to-violet-950/30 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-rose-400 font-bold">⚡ Engagement Réel Constaté :</span>
                </div>
                <div className="flex items-center gap-4 sm:gap-6 flex-wrap font-mono">
                  {analysis.realVideoStats.views !== undefined && (
                    <div>
                      <span className="text-zinc-500 text-[10px] block">VUES</span>
                      <span className="text-white font-bold">{analysis.realVideoStats.views.toLocaleString('fr-FR')}</span>
                    </div>
                  )}
                  {analysis.realVideoStats.likes !== undefined && (
                    <div>
                      <span className="text-zinc-500 text-[10px] block">LIKES</span>
                      <span className="text-rose-400 font-bold">{analysis.realVideoStats.likes.toLocaleString('fr-FR')}</span>
                    </div>
                  )}
                  {analysis.realVideoStats.comments !== undefined && (
                    <div>
                      <span className="text-zinc-500 text-[10px] block">COMMENTAIRES</span>
                      <span className="text-amber-400 font-bold">{analysis.realVideoStats.comments.toLocaleString('fr-FR')}</span>
                    </div>
                  )}
                  {analysis.realVideoStats.shares !== undefined && (
                    <div>
                      <span className="text-zinc-500 text-[10px] block">PARTAGES</span>
                      <span className="text-cyan-400 font-bold">{analysis.realVideoStats.shares.toLocaleString('fr-FR')}</span>
                    </div>
                  )}
                </div>
                {analysis.realVideoStats.videoDownloadUrl && (
                  <a
                    href={analysis.realVideoStats.videoDownloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/30 transition-all"
                  >
                    <Download className="h-3 w-3" /> Télécharger MP4 Direct
                  </a>
                )}
              </div>
            )}

            {/* 5 Pillars Metric Gauges */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-center space-y-1">
                <span className="text-[10px] text-zinc-400 block">🪝 Hook (0-3s)</span>
                <span className="text-lg font-black font-mono text-rose-400">
                  {analysis.scores.hookStrength}%
                </span>
                <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-rose-500 h-full rounded-full"
                    style={{ width: `${analysis.scores.hookStrength}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-center space-y-1">
                <span className="text-[10px] text-zinc-400 block">⏱️ Rétention</span>
                <span className="text-lg font-black font-mono text-amber-400">
                  {analysis.scores.retentionPacing}%
                </span>
                <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full"
                    style={{ width: `${analysis.scores.retentionPacing}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-center space-y-1">
                <span className="text-[10px] text-zinc-400 block">🧠 Émotion</span>
                <span className="text-lg font-black font-mono text-violet-400">
                  {analysis.scores.emotionalImpact}%
                </span>
                <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-violet-500 h-full rounded-full"
                    style={{ width: `${analysis.scores.emotionalImpact}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-center space-y-1">
                <span className="text-[10px] text-zinc-400 block">🚀 Partage</span>
                <span className="text-lg font-black font-mono text-cyan-400">
                  {analysis.scores.shareability}%
                </span>
                <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-cyan-500 h-full rounded-full"
                    style={{ width: `${analysis.scores.shareability}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-center space-y-1 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-zinc-400 block">🤖 Algorithme</span>
                <span className="text-lg font-black font-mono text-emerald-400">
                  {analysis.scores.algorithmFit}%
                </span>
                <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full"
                    style={{ width: `${analysis.scores.algorithmFit}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="flex items-center gap-1.5 border-b border-white/10 pb-2 overflow-x-auto">
              <button
                onClick={() => setActiveResultTab('overview')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'overview'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Diagnostic & Synthèse</span>
              </button>

              <button
                onClick={() => setActiveResultTab('hook')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'hook'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Autopsie Hook (0-3s)</span>
              </button>

              <button
                onClick={() => setActiveResultTab('timeline')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'timeline'
                    ? 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>Timeline & Rétention</span>
              </button>

              <button
                onClick={() => setActiveResultTab('remake')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'remake'
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>Script de Remake</span>
              </button>

              <button
                onClick={() => setActiveResultTab('transcript')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'transcript'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Paroles & Transcription</span>
              </button>

              <button
                onClick={() => setActiveResultTab('chat')}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all whitespace-nowrap ${
                  activeResultTab === 'chat'
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Chat IA avec la Vidéo</span>
              </button>
            </div>

            {/* TAB 1: Overview & Executive Diagnostic */}
            {activeResultTab === 'overview' && (
              <div className="space-y-5">
                {/* Executive Summary */}
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4.5 space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" /> Pourquoi cette vidéo fonctionne (ou échoue) :
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {analysis.executiveSummary}
                  </p>
                </div>

                {/* Psychological Triggers Grid */}
                <div className="space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    🧠 Leviers Psychologiques Identifiés
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {analysis.psychologicalTriggers.map((trig, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 space-y-1"
                      >
                        <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                          <span>⚡</span>
                          <span>{trig.trigger}</span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {trig.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Target Audience Profile */}
                <div className="rounded-xl border border-violet-500/20 bg-violet-950/20 p-4 space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                    🎯 Profil d'Audience & Persona
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Cible Idéale</span>
                      <span className="font-semibold text-zinc-200">
                        {analysis.targetAudience.persona}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Frustration Majeure (Pain)</span>
                      <span className="font-semibold text-rose-300">
                        {analysis.targetAudience.painPoint}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 block text-[10px]">Désir Profond</span>
                      <span className="font-semibold text-emerald-300">
                        {analysis.targetAudience.desire}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Hook Anatomy (L'Accroche) */}
            {activeResultTab === 'hook' && (
              <div className="space-y-5">
                {/* Main Hook Box */}
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      L'Accroche Utilisée (0 - 3 secondes)
                    </span>
                    <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                      {analysis.hookAnalysis.hookRating} • {analysis.hookAnalysis.hookType}
                    </span>
                  </div>

                  <div className="text-base sm:text-lg font-bold text-white italic border-l-2 border-amber-400 pl-3 py-1">
                    « {analysis.hookAnalysis.hookText} »
                  </div>

                  <div className="text-xs text-zinc-300 leading-relaxed pt-1">
                    <strong className="text-amber-300">Pourquoi elle fonctionne :</strong>{' '}
                    {analysis.hookAnalysis.whyItWorks}
                  </div>
                </div>

                {/* Alternative Hooks */}
                <div className="space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    ✨ 3 Hooks Alternatifs Recommandés par l’IA (À Tester en A/B Testing)
                  </span>
                  <div className="space-y-2">
                    {analysis.hookAnalysis.alternativeHooks.map((alt, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3.5 hover:border-rose-500/30 hover:bg-rose-500/5 transition-all group"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/20 text-[10px] font-bold text-rose-300 flex-shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="text-xs sm:text-sm text-zinc-200 font-medium">
                            « {alt} »
                          </span>
                        </div>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(alt);
                            setCopiedHookIdx(idx);
                            setTimeout(() => setCopiedHookIdx(null), 2000);
                          }}
                          className="flex items-center gap-1 text-zinc-500 hover:text-rose-400 p-1 transition-colors text-[11px]"
                          title="Copier ce hook"
                        >
                          {copiedHookIdx === idx ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-400 font-bold">Copié !</span>
                            </>
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Timeline & Retention Heatmap */}
            {activeResultTab === 'timeline' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-zinc-400 pb-1">
                  <span>Découpage Séquentiel & Alertes de Décrochage</span>
                  <div className="flex items-center gap-2 text-[10px]">
                    <span className="flex items-center gap-1 text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" /> Forte rétention
                    </span>
                    <span className="flex items-center gap-1 text-amber-400">
                      <span className="h-2 w-2 rounded-full bg-amber-500" /> Risque modéré
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  {analysis.timelineBreakdown.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-white/10 bg-black/20 p-4 space-y-2 relative overflow-hidden"
                    >
                      {/* Left accent bar */}
                      <div
                        className={`absolute left-0 top-0 bottom-0 w-1 ${
                          item.retentionSignal === 'high' ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 pl-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-cyan-400">
                            ⏱️ {item.timestamp}
                          </span>
                          <span className="text-xs font-bold text-white">{item.phase}</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.retentionSignal === 'high'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {item.retentionSignal === 'high' ? '⚡ Rétention Maximale' : '⚠️ Vigilance Rythme'}
                        </span>
                      </div>

                      <div className="pl-2 space-y-1.5 text-xs">
                        <div className="text-zinc-300">
                          <strong className="text-zinc-400">Visuel :</strong> {item.actionDescription}
                        </div>
                        {item.spokenText && (
                          <div className="text-zinc-400 italic">
                            <strong className="text-zinc-500 not-italic">Paroles :</strong> « {item.spokenText} »
                          </div>
                        )}
                        <div className="text-violet-300 text-[11px] pt-1">
                          💡 <strong>Conseil Montage :</strong> {item.editingTip}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: Remake Blueprint (Script Prêt à Tourner) */}
            {activeResultTab === 'remake' && (
              <div className="space-y-5">
                <RecreateVideoPanel analysis={analysis} onNavigateTab={onNavigateTab} />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-cyan-300 block">
                      Idée de Titre Viral Recommandée
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {analysis.remakeBlueprint.titleIdea}
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-zinc-500 block">Call-to-Action (CTA)</span>
                    <span className="text-xs font-semibold text-amber-300">
                      {analysis.remakeBlueprint.bestCallToAction}
                    </span>
                  </div>
                </div>

                {/* Step by Step Script Table */}
                <div className="space-y-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                    🎬 Guide de Tournage & Découpage Plan par Plan :
                  </span>
                  <div className="space-y-2.5">
                    {analysis.remakeBlueprint.stepByStepScript.map((step, sIdx) => (
                      <div
                        key={sIdx}
                        className="rounded-xl border border-white/10 bg-black/40 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-cyan-400">{step.shot}</span>
                          <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] font-mono text-zinc-400">
                            {step.soundEffectOrMusic}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1">
                            <span className="text-[10px] text-zinc-500 font-semibold uppercase block">
                              Visuel & Cadrage
                            </span>
                            <p className="text-zinc-300">{step.visualDirection}</p>
                            <span className="text-[10px] text-amber-400 block font-mono">
                              Texte écran : {step.onScreenText}
                            </span>
                          </div>

                          <div className="space-y-1 sm:border-l sm:border-white/10 sm:pl-3">
                            <span className="text-[10px] text-zinc-500 font-semibold uppercase block">
                              Voix-off (Ce que vous dites)
                            </span>
                            <p className="text-white font-medium italic">
                              « {step.audioVoiceover} »
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Hashtags & Concept Thumbnail */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-1.5">
                    <span className="text-[11px] font-bold text-zinc-400">
                      🏷️ Hashtags Optimisés
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.remakeBlueprint.recommendedHashtags.map((tag, tIdx) => (
                        <span
                          key={tIdx}
                          className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-2 py-0.5 text-[10px] font-semibold text-rose-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 space-y-1.5">
                    <span className="text-[11px] font-bold text-zinc-400">
                      🖼️ Concept de Miniature (Thumbnail)
                    </span>
                    <p className="text-xs text-zinc-300">
                      {analysis.remakeBlueprint.thumbnailConcept}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: Full Speech Transcript & AI Text Suite */}
            {activeResultTab === 'transcript' && (
              <div className="space-y-5">
                {/* Method Transparency Notice */}
                {!analysis.isDirectAudioPresent && (
                  <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 flex items-start gap-3 text-xs">
                    <Info className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <span className="font-bold text-blue-300">
                        Mode : Synthèse Structurelle & Temps Forts Vérifiés (Anti-Hallucination)
                      </span>
                      <p className="text-zinc-300 text-[11px] leading-relaxed">
                        Le fichier audio/vidéo binaire direct n'ayant pas été téléversé, l'analyse s'appuie sur le titre authentifié et la recherche factuelle. Pour garantir une véracité absolue, le système s'interdit d'inventer de faux dialogues imaginaires.
                      </p>
                      <p className="text-blue-400/90 text-[11px] pt-0.5">
                        💡 <em>Pour obtenir une retranscription audio intégrale mot-à-mot synchronisée au millième de seconde (.SRT), déposez directement le fichier MP4/MP3 dans l'onglet « Fichier Vidéo / Audio ».</em>
                      </p>
                    </div>
                  </div>
                )}

                {/* Text Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 bg-white/[0.02] border border-white/10 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 mr-1">
                      <FileText className="h-4 w-4" /> Texte Brut & Outils :
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(analysis.fullTranscript);
                        setCopiedTranscript(true);
                        setTimeout(() => setCopiedTranscript(false), 2000);
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-all"
                    >
                      {copiedTranscript ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Copié dans le presse-papier !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copier Texte Complet</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={handleDownloadTranscriptTxt}
                      className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10 transition-all"
                      title="Télécharger la transcription au format texte brut (.txt)"
                    >
                      <FileDown className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Fichier .TXT</span>
                    </button>

                    <button
                      onClick={handleDownloadTranscriptSrt}
                      className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/10 transition-all"
                      title="Télécharger les sous-titres synchronisés au format .srt"
                    >
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                      <span>Fichier .SRT</span>
                    </button>
                  </div>

                  {/* Transfer to other tools */}
                  <div className="flex flex-wrap items-center gap-2">
                    {onSendToNotes && (
                      <button
                        onClick={() => {
                          onSendToNotes(
                            `Transcription - ${analysis.title}`,
                            `# Transcription Vidéo : ${analysis.title}\n\n**Durée :** ${analysis.durationEstimated}\n**Langue :** ${analysis.detectedLanguage}\n\n## Texte Intégral\n${analysis.fullTranscript}\n\n## Découpage par Locuteur\n${analysis.transcriptSegments.map((s) => `- **[${s.time}] ${s.speaker} :** ${s.text}`).join('\n')}`
                          );
                          setCopiedFormat('notes_transcript');
                          setTimeout(() => setCopiedFormat(null), 2000);
                        }}
                        className="flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-300 hover:bg-violet-500/20 transition-all"
                        title="Envoyer ce texte dans votre bloc-notes & prompts"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{copiedFormat === 'notes_transcript' ? 'Ajouté aux Notes !' : 'Envoyer aux Notes'}</span>
                      </button>
                    )}

                    {onSendToOrchestrator && (
                      <button
                        onClick={() => handleSendToOrchestratorAI()}
                        className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 shadow-lg shadow-indigo-600/20 transition-all"
                        title="Basculer vers l'Orchestrateur IA pour réutiliser ce texte dans une conversation"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        <span>Utiliser dans l'Orchestrateur</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* AI Summary on Demand Box */}
                <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/30 via-[#0d0e17] to-black/60 p-5 space-y-4 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-500/20 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
                        <Wand2 className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                          Résumer & Transformer le Texte sur Demande
                          <span className="rounded bg-indigo-500/20 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                            IA Express
                          </span>
                        </h4>
                        <p className="text-[11px] text-zinc-400">
                          Sélectionnez le format souhaité pour extraire l'essence du contenu en 1 clic
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-black/50 px-2.5 py-1.5 text-xs text-zinc-300">
                        <Bot className="h-3.5 w-3.5 text-indigo-400" />
                        <select
                          value={selectedModel}
                          onChange={(e) => setSelectedModel(e.target.value)}
                          className="bg-transparent font-medium text-white focus:outline-none cursor-pointer text-xs"
                        >
                          <option value="auto" className="bg-[#121422] text-white">✨ Auto-Routeur</option>
                          <option value="gemini-3.5-flash" className="bg-[#121422] text-white">Gemini 3.5 Flash</option>
                          <option value="openrouter/anthropic/claude-sonnet-4.5" className="bg-[#121422] text-white">Claude Sonnet 4.5</option>
                          <option value="openrouter/deepseek/deepseek-chat" className="bg-[#121422] text-white">DeepSeek Chat</option>
                          <option value="openrouter/mistralai/mistral-large-4-0" className="bg-[#121422] text-white">Mistral Large</option>
                          <option value="openrouter/openai/gpt-4o-mini" className="bg-[#121422] text-white">GPT-4o Mini</option>
                        </select>
                      </div>

                      <button
                        onClick={() => handleGenerateSummary()}
                        disabled={isSummarizing}
                        className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-600/25 hover:opacity-90 disabled:opacity-40 transition-all"
                      >
                        {isSummarizing ? (
                          <>
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            <span>Génération en cours...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Générer ce Résumé</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Summary Format Selector */}
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'bullet_points', label: '📌 5 Points Clés', desc: 'Synthèse condensée' },
                      { id: 'executive', label: '📄 Résumé Exécutif', desc: 'Format corporate' },
                      { id: 'action_items', label: '✅ Checklist Action', desc: 'To-do list concrète' },
                      { id: 'threads', label: '🧵 Thread Twitter/X', desc: '5 tweets percutants' },
                      { id: 'linkedin', label: '💼 Post LinkedIn', desc: 'Format engageant' },
                    ].map((fmt) => (
                      <button
                        key={fmt.id}
                        onClick={() => {
                          setSummaryType(fmt.id as any);
                          handleGenerateSummary(fmt.id as any);
                        }}
                        className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                          summaryType === fmt.id
                            ? 'bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 shadow-md shadow-indigo-500/10'
                            : 'bg-white/5 border border-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        <span>{fmt.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Generated Summary Display */}
                  {generatedSummary && (
                    <div className="relative rounded-xl border border-indigo-500/20 bg-black/40 p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-white/5 pb-2">
                        <span className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5" /> Résultat de la synthèse :
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(generatedSummary);
                              setCopiedSummary(true);
                              setTimeout(() => setCopiedSummary(false), 2000);
                            }}
                            className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-indigo-300 bg-white/5 hover:bg-white/10 px-2.5 py-1 rounded-lg transition-colors"
                          >
                            {copiedSummary ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" />
                                <span className="text-emerald-400 font-bold">Copié !</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                <span>Copier</span>
                              </>
                            )}
                          </button>

                          {onSendToNotes && (
                            <button
                              onClick={() => {
                                onSendToNotes(`Synthèse - ${analysis.title}`, generatedSummary);
                                setSavedSummaryToNotes(true);
                                setTimeout(() => setSavedSummaryToNotes(false), 2500);
                              }}
                              className={`flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg transition-colors ${
                                savedSummaryToNotes
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'text-zinc-400 hover:text-violet-300 bg-white/5 hover:bg-white/10'
                              }`}
                              title="Enregistrer ce résumé dans vos notes"
                            >
                              <FileText className="h-3 w-3" />
                              <span>{savedSummaryToNotes ? 'Enregistré dans Notes ✓' : 'Enregistrer en Note'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="text-xs sm:text-sm text-zinc-200 leading-relaxed max-h-[300px] overflow-y-auto pr-2">
                        <MarkdownRenderer content={generatedSummary} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Synchronized Speech Segments List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      🎙️ Retranscription Découpée & Synchronisée
                    </span>
                    <div className="relative max-w-xs w-full sm:w-64">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Filtrer mot-clé..."
                        className="w-full rounded-xl border border-white/10 bg-black/40 pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {analysis.transcriptSegments
                      .filter(
                        (s) =>
                          !searchTerm ||
                          s.text.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.speaker.toLowerCase().includes(searchTerm.toLowerCase())
                      )
                      .map((seg, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.01] p-3 text-xs hover:bg-white/5 transition-all group"
                        >
                          <span className="font-mono text-cyan-400 font-semibold mt-0.5">
                            {seg.time}
                          </span>
                          <div className="flex-1 space-y-0.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold text-violet-300 uppercase">
                                {seg.speaker}
                              </span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(seg.text);
                                }}
                                className="opacity-0 group-hover:opacity-100 transition-opacity text-zinc-500 hover:text-zinc-300 p-0.5"
                                title="Copier cette phrase"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="text-zinc-200 leading-relaxed">{seg.text}</p>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: Interactive AI Chat with Video */}
            {activeResultTab === 'chat' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between bg-black/40 border border-white/10 rounded-xl px-3 py-2">
                  <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                    <Bot className="h-4 w-4 text-rose-400" />
                    Copilote Viral Multi-Modèles
                  </span>
                  <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300">
                    <select
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      className="bg-transparent font-medium text-white focus:outline-none cursor-pointer text-xs"
                    >
                      <option value="auto" className="bg-[#121422] text-white">✨ Auto-Routeur</option>
                      <option value="gemini-3.5-flash" className="bg-[#121422] text-white">Gemini 3.5 Flash</option>
                      <option value="openrouter/anthropic/claude-sonnet-4.5" className="bg-[#121422] text-white">Claude Sonnet 4.5</option>
                      <option value="openrouter/deepseek/deepseek-chat" className="bg-[#121422] text-white">DeepSeek Chat</option>
                      <option value="openrouter/mistralai/mistral-large-4-0" className="bg-[#121422] text-white">Mistral Large</option>
                      <option value="openrouter/openai/gpt-4o-mini" className="bg-[#121422] text-white">GPT-4o Mini</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3 h-[320px] overflow-y-auto">
                  {chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex gap-2.5 ${
                        msg.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <div
                        className={`rounded-2xl p-3 text-xs max-w-[85%] leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-rose-600 text-white rounded-tr-none'
                            : 'bg-white/5 border border-white/10 text-zinc-200 rounded-tl-none'
                        }`}
                      >
                        <MarkdownRenderer content={msg.text} />
                      </div>
                    </div>
                  ))}
                  {isChatting && (
                    <div className="flex items-center gap-2 text-xs text-zinc-400 italic">
                      <RefreshCw className="h-3 w-3 animate-spin" /> L’IA analyse et rédige...
                    </div>
                  )}
                </div>

                {/* Chat Input */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendChatMessage();
                    }}
                    placeholder="Posez une question sur la vidéo (ex: Adapte ce script pour une marque de sport)..."
                    className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder-zinc-500 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleToggleMic('chat')}
                    disabled={micState.status === 'transcribing' && micTarget === 'chat'}
                    className={`flex items-center justify-center rounded-xl px-3 py-2.5 text-xs font-bold transition-all disabled:opacity-40 ${
                      micTarget === 'chat' && isMicRecording
                        ? 'bg-rose-600 text-white animate-pulse'
                        : 'border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
                    }`}
                    title={micTarget === 'chat' && isMicRecording ? 'Arrêter la dictée' : 'Dicter votre question au micro (gratuit sur Chrome/Edge)'}
                  >
                    {micTarget === 'chat' && micState.status === 'transcribing' ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : micTarget === 'chat' && isMicRecording ? (
                      <Square className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4 text-rose-400" />
                    )}
                  </button>
                  <button
                    onClick={handleSendChatMessage}
                    disabled={isChatting || !chatInput.trim()}
                    className="flex items-center justify-center rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40 transition-all"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
