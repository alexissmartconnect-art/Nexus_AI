import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Presentation,
  Play,
  Download,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Mic,
  Plus,
  Trash2,
  Copy,
  Edit3,
  Check,
  Palette,
  FileCode,
  FileText,
  TrendingUp,
  Layers,
  CheckCircle2,
  RefreshCw,
  Eye,
  Sliders,
  Archive,
  Headphones,
  Wand2,
  ShieldCheck,
  BarChart3,
  PieChart,
  ArrowRight,
  MessageSquare,
  AlertTriangle,
  HelpCircle,
  Columns,
  LayoutGrid,
  CheckSquare,
  Target,
  Clock,
  Compass,
  Award,
  ExternalLink,
  Sparkle,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SparkPresentation, SparkSlide, SlideTheme, SlideLayout, StoryboardItem, QualityControlReport } from '../../types/genspark';
import { generateStandaloneSlideDeckHtml } from '../../lib/sparkPresentationHtml';
import { generatePresentationPDF } from '../../lib/pdfSlideGenerator';
import { generatePresentationPPTX } from '../../lib/pptxGenerator';
import { runFullPresentationPipeline } from '../../lib/presentationEngine/pipeline';
import { applyNaturalLanguageEdit } from '../../lib/presentationEngine/naturalLanguageEditor';
import { auditAndSelfCorrectPresentation } from '../../lib/presentationEngine/qcAgent';
import { calculateTitleTypography } from '../../lib/presentationEngine/visualEngine';
import { AiActivityProgress } from '../AiActivityProgress';
import { BrandKitModal } from '../BrandKitModal';
import { PodcastStudioModal } from '../PodcastStudioModal';
import { getStoredBrandKit } from '../../lib/brandKit';
import { generateCampaignPackZip } from '../../lib/packCampaign';
import { executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { ApiKeyRecord } from '../../types';

interface SparkPresentationStudioProps {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
}

// Default initial presentation (10 slides Boardroom Finance & AI)
const DEFAULT_PRESENTATION: SparkPresentation = {
  id: 'deck-finance-ia-2026',
  title: 'Intelligence Artificielle & Finance : Trajectoire Stratégique Comex',
  description: 'Gouvernance, gains de rentabilité et déploiement de modèles prédictifs pour le secteur financier.',
  author: 'Direction Stratégie & Innovation',
  date: '2026-09-09',
  theme: 'emerald',
  aspectRatio: '16:9',
  category: 'Finance & Stratégie',
  slides: [
    {
      id: 'slide-1',
      layout: 'cover',
      badge: 'Comité de Direction',
      title: 'L’Intelligence Artificielle au Cœur de la Finance Moderne',
      subtitle: 'Plan stratégique 2026-2028 : Automatisation des flux, gestion du risque et réduction de 40% des coûts opérationnels.',
      speakerNotes: 'Mesdames et Messieurs les membres du comité, cette présentation détaille notre plan de transformation par l’IA pour consolider notre leadership financier.',
      bullets: [
        'Destiné au : Comité Exécutif & Conseil d’Administration',
        'Horizon d’impact : Déploiement T1 2026 - T4 2027',
        'Gains cibles : +85% de productivité sur l’analyse des risques',
      ],
    },
    {
      id: 'slide-2',
      layout: 'two_columns',
      badge: 'Contexte & Enjeux',
      title: 'La Double Pression : Régulation & Compétitivité',
      subtitle: 'Le secteur financier subit une accélération sans précédent des volumes de données transactionnelles.',
      speakerNotes: 'Insistons sur la volumétrie exponentielle des transactions et le durcissement des exigences de conformité DORA et ACPR.',
      twoColumns: {
        leftTitle: 'Pressions Externes & Marché',
        leftPoints: [
          'Exigences accrues de conformité (DORA, AI Act européen)',
          'Arrivée de néo-acteurs natifs de l’IA automatisée',
          'Attentes de réponses instantanées par les clients',
        ],
        rightTitle: 'Vulnérabilités Internes',
        rightPoints: [
          'Processus de réconciliation manuels et coûteux',
          'Silos d’information entre départements risque et gestion',
          'Temps excessif consacré aux contrôles de conformité',
        ],
      },
    },
    {
      id: 'slide-3',
      layout: 'comparison',
      badge: 'Diagnostic & Rupture',
      title: 'Statu Quo Traditionnel vs Trajectoire IA Intelligente',
      subtitle: 'Comparaison des performances opérationnelles et de la charge de traitement.',
      speakerNotes: 'Ce slide met en évidence le fossé entre notre mode de traitement historique et la cible industrielle automatisée.',
      comparison: {
        beforeTitle: 'Traitement Conventionnel (Statu Quo)',
        beforePoints: [
          '48 heures en moyenne pour valider un dossier de crédit complexe',
          'Taux d’erreur manuelle résiduelle de 4.2% sur les écritures',
          'Détection a posteriori des signaux de fraude financière',
          'Coûts de traitement croissants avec le volume d’affaires',
        ],
        afterTitle: 'Architecture IA Prédictive Cible',
        afterPoints: [
          'Décision assistée en temps réel (< 4 minutes)',
          'Zéro erreur de report via réconciliation vectorielle automatique',
          'Scoring prédictif continu et neutralisation de la fraude à la volée',
          'Coût unitaire divisé par 4 à volume d’opérations constant',
        ],
      },
    },
    {
      id: 'slide-4',
      layout: 'big_number',
      badge: 'Électrochoc Chiffré',
      title: 'L’Impact Économique Mesuré sur le Secteur',
      subtitle: 'Indicateur macroéconomique de référence pour les institutions de premier rang.',
      speakerNotes: 'Souligner que le retour sur investissement dépasse 8x les dépenses engagées dès le dix-huitième mois.',
      bigNumber: {
        value: '8.4x',
        label: 'Multiplicateur Moyen de Valeur Créée',
        description: 'Constaté chez les 25 premières banques européennes ayant industrialisé l’orchestration multi-modèles et les agents d’audit automatisés.',
        contextBadge: 'Source : Global Financial AI Benchmark 2026',
      },
    },
    {
      id: 'slide-5',
      layout: 'kpi_dashboard',
      badge: 'Indicateurs Clés',
      title: 'Tableau de Bord des Gains Attendus',
      subtitle: 'Métriques opérationnelles ciblées pour notre institution à 18 mois.',
      speakerNotes: 'Passons en revue les 4 piliers chiffrés : réduction des coûts, délai de traitement, précision et conformité.',
      metrics: [
        { value: '-42%', label: 'Coûts de Back-Office', subtext: 'Automatisation des flux récurrents', trend: 'Économie directe' },
        { value: '3.8x', label: 'Vitesse d’Octroi', subtext: 'Analyse assistée de dossiers complexes', trend: 'Gain temps' },
        { value: '99.94%', label: 'Conformité & Audit', subtext: 'Traçabilité unifiée de chaque décision', trend: 'Zéro pénalité' },
        { value: '+28M€', label: 'Création de Marge Nette', subtext: 'À l’horizon de l’exercice 2027', trend: 'ROI validé' },
      ],
    },
    {
      id: 'slide-6',
      layout: 'three_columns',
      badge: 'Piliers Stratégiques',
      title: 'Trois Leviers d’Industrialisation Prioritaires',
      subtitle: 'Déploiement synchronisé sur les trois fonctions créatrices de valeur.',
      speakerNotes: 'Détaillons les 3 piliers : l’analyse de crédit automatisée, la détection de fraude et le copilote banquier privé.',
      items: [
        {
          title: 'Pilier 1 : Risque & Crédit',
          description: 'Modèles hybrides d’analyse financière prédictive combinant notation bilantielle et données temps réel.',
          badge: 'Priorité Q1',
        },
        {
          title: 'Pilier 2 : Détection Fraude & AML',
          description: 'Orchestrateur multi-agents analysant les graphes de transactions à la milliseconde pour bloquer les fraudes.',
          badge: 'Priorité Q2',
        },
        {
          title: 'Pilier 3 : Copilote Exécutif',
          description: 'Assistant décisionnel pour banquiers privés et gestionnaires de fortune synthétisant les marchés instantanément.',
          badge: 'Priorité Q3',
        },
      ],
    },
    {
      id: 'slide-7',
      layout: 'data_viz',
      badge: 'Modélisation Financière',
      title: 'Répartition des Gains de Productivité par Métier',
      subtitle: 'Mesures quantitatives constatées lors des phases d’expérimentation pilote.',
      speakerNotes: 'Le graphique met en valeur les départements les plus impactés positivement : conformité, analyse crédit et reporting.',
      chartData: {
        type: 'bar',
        title: 'Gains d’efficacité opérationnelle (%)',
        data: [
          { label: 'Audit & Conformité', value: 88, unit: '%', color: '#10b981' },
          { label: 'Analyse Crédit B2B', value: 74, unit: '%', color: '#38bdf8' },
          { label: 'Reporting Réglementaire', value: 92, unit: '%', color: '#f59e0b' },
          { label: 'Support Client Fortuné', value: 65, unit: '%', color: '#8b5cf6' },
        ],
      },
    },
    {
      id: 'slide-8',
      layout: 'process',
      badge: 'Processus de Déploiement',
      title: 'Plan d’Exécution en Quatre Jalons Maîtrisés',
      subtitle: 'Méthodologie progressive garantissant la sécurité des flux et la gouvernance.',
      speakerNotes: 'Rassurons le comité : le déploiement s’effectue en bac à sable sécurisé avant tout passage en production.',
      processSteps: [
        { step: 1, title: 'Audit & Bac à Sable', description: 'Isolation des données clients dans un coffre chiffré dédié et tests de robustesse.', metric: 'Mois 1 - 2' },
        { step: 2, title: 'Pilote Risque & Crédit', description: 'Déploiement sur un portefeuille pilote restreint avec double validation humaine.', metric: 'Mois 3 - 5' },
        { step: 3, title: 'Homologation Comex', description: 'Audit contradictoire de conformité et validation des seuils de rentabilité.', metric: 'Mois 6' },
        { step: 4, title: 'Mise à l’Échelle Globale', description: 'Généralisation à l’ensemble des agences et succursales internationales.', metric: 'Mois 7 - 18' },
      ],
    },
    {
      id: 'slide-9',
      layout: 'quote',
      badge: 'Vision du Marché',
      title: 'Ce que disent les Régulateurs & Analystes',
      subtitle: 'La transformation par l’IA n’est plus une option technique mais une exigence de solvabilité.',
      speakerNotes: 'Citons le rapport de la Banque Centrale pour appuyer l’urgence et le bien-fondé de notre demande budgétaire.',
      quote: {
        text: 'Les institutions financières qui n’auront pas intégré l’automatisation décisionnelle d’ici 2027 verront leur ratio d’exploitation se dégrader irréversiblement face aux acteurs automatisés.',
        author: 'Direction de la Surveillance Prudentielle',
        role: 'Rapport Annuel sur les Technologies Émergentes 2026',
      },
    },
    {
      id: 'slide-10',
      layout: 'conclusion',
      badge: 'Décision du Comex',
      title: 'Synthèse & Décision Immédiate Attendue',
      subtitle: 'Arbitrages sollicités ce jour auprès des membres du comité de direction.',
      speakerNotes: 'Je vous remercie pour votre attention et je propose d’ouvrir les délibérations pour valider l’enveloppe de lancement du Pilote T1.',
      bullets: [
        'Validation de l’enveloppe budgétaire de 1.8M€ pour le jalon pilote T1',
        'Désignation d’un Sponsor Exécutif représentant la Direction des Risques',
        'Création du Comité de Gouvernance IA réunissant IT, Risques et Juridique',
        'Prochain point d’étape décisionnel fixé à J+60 avec premiers résultats chiffrés',
      ],
      cta: {
        title: 'Validation de la Trajectoire IA',
        buttonText: 'Valider le Lancement du Pilote T1',
        subtext: 'Décision enregistrée au procès-verbal du Comex',
      },
    },
  ],
  qcReport: {
    score: 98,
    status: 'excellent',
    summary: 'Présentation de 10 diapositives validée par le Contrôle Qualité automatique. Progression narrative optimale, contrastes conformes WCAG AA et densité équilibrée.',
    autoCorrectionsCount: 0,
    suggestions: [
      'Titres et sous-titres parfaitement calibrés pour le ratio 16:9.',
      'Variété totale des layouts : Couverture, Colonnes, Comparaison, Big Number, KPIs, Process, Graphique, Citation et Conclusion.',
    ],
    checks: [
      { category: 'readability', passed: true, score: 98, label: 'Lisibilité & Calibrage Typographique', details: 'Longueur des titres maîtrisée (5 à 8 mots).' },
      { category: 'density', passed: true, score: 96, label: 'Densité & Respiration Visuelle', details: 'Espace négatif respecté, pas de surcharge textuelle.' },
      { category: 'storyboard_alignment', passed: true, score: 100, label: 'Alignement Storyboard & Progression', details: 'Arc narratif complet en 10 étapes logiques.' },
      { category: 'contrast', passed: true, score: 98, label: 'Contraste WCAG AA', details: 'Contraste optimal entre les cartes et la typographie.' },
      { category: 'visual_balance', passed: true, score: 97, label: 'Intégrité des Données & Graphiques', details: 'Tous les composants (KPIs, barres, process) sont complets.' },
    ],
  },
};

const THEMES: { id: SlideTheme; name: string; bg: string; border: string; accent: string; text: string }[] = [
  {
    id: 'emerald',
    name: 'Emerald Wealth (Finance & Banque)',
    bg: 'bg-[#05140e]',
    border: 'border-emerald-500/30',
    accent: 'from-emerald-400 to-amber-300',
    text: 'text-zinc-100',
  },
  {
    id: 'royal',
    name: 'Royal Boardroom (Navy & Or Exécutif)',
    bg: 'bg-[#080d1f]',
    border: 'border-amber-500/30',
    accent: 'from-amber-400 to-yellow-200',
    text: 'text-zinc-100',
  },
  {
    id: 'obsidian',
    name: 'Obsidian GenSpark (Dark Signature)',
    bg: 'bg-[#080911]',
    border: 'border-violet-500/30',
    accent: 'from-violet-500 to-cyan-400',
    text: 'text-zinc-100',
  },
  {
    id: 'cyber',
    name: 'Cyber Indigo (Tech & Cloud)',
    bg: 'bg-[#060b1e]',
    border: 'border-blue-500/30',
    accent: 'from-blue-400 to-pink-500',
    text: 'text-zinc-100',
  },
  {
    id: 'sunset',
    name: 'Warm Sunset (Énergie & Stratégie)',
    bg: 'bg-[#120909]',
    border: 'border-rose-500/30',
    accent: 'from-rose-400 to-amber-400',
    text: 'text-zinc-100',
  },
  {
    id: 'quartz',
    name: 'Clean Quartz (Light Épuré)',
    bg: 'bg-slate-50',
    border: 'border-slate-300',
    accent: 'from-indigo-600 to-sky-600',
    text: 'text-slate-900',
  },
];

const PRESETS = [
  {
    title: '🏦 IA dans la Finance pour Comité de Direction',
    prompt: 'Crée une présentation professionnelle de 10 slides sur l\'intelligence artificielle dans la finance, destinée à un comité de direction : Enjeux de conformité, gains de productivité, réduction des coûts, analyse des risques et roadmap.',
    style: 'Comité Exécutif (10 slides)',
  },
  {
    title: '🚀 Pitch Deck Startup & Levée de Fonds',
    prompt: 'Crée un pitch deck de 8 slides pour une startup d’IA générative B2B : Problème, Solution, Métriques & Traction (+240% MRR), Modèle Économique, Vision et Financement.',
    style: 'Investisseurs & VC (8 slides)',
  },
  {
    title: '🧠 Architecture & Gouvernance Multi-LLM',
    prompt: 'Crée une présentation de 7 slides sur la gouvernance et l’architecture technique des modèles LLM en entreprise : Sécurité des données, Orchestrateur multi-modèles, Réduction des coûts et SLA.',
    style: 'Technique & Exécutif (7 slides)',
  },
  {
    title: '💡 Lancement Produit SaaS & Stratégie GTM',
    prompt: 'Crée une présentation de 6 slides pour le lancement d’une nouvelle plateforme SaaS : Proposition de valeur, Fonctionnalités clés, Comparatif concurrentiel, Pricing et Roadmap.',
    style: 'Marketing & Produit (6 slides)',
  },
];

const ALL_LAYOUTS: { id: SlideLayout; label: string; icon: string }[] = [
  { id: 'cover', label: 'Couverture', icon: '🎯' },
  { id: 'title_content', label: 'Titre + Contenu', icon: '📄' },
  { id: 'two_columns', label: 'Deux Colonnes', icon: '⚖️' },
  { id: 'three_columns', label: 'Trois Colonnes / Piliers', icon: '🏛️' },
  { id: 'kpi_dashboard', label: 'Tableau de Bord KPIs', icon: '📊' },
  { id: 'big_number', label: 'Grand Chiffre Clé', icon: '⚡' },
  { id: 'comparison', label: 'Comparatif Avant/Après', icon: '🔄' },
  { id: 'process', label: 'Processus 4 Étapes', icon: '🪜' },
  { id: 'data_viz', label: 'Graphique de Données', icon: '📈' },
  { id: 'quote', label: 'Citation d’Expert', icon: '💬' },
  { id: 'roadmap', label: 'Feuille de Route', icon: '🗺️' },
  { id: 'conclusion', label: 'Conclusion & Décision', icon: '🏁' },
];

export const SparkPresentationStudio: React.FC<SparkPresentationStudioProps> = ({ apiKeys = [], defaultModel = 'auto' }) => {
  const [presentation, setPresentation] = useState<SparkPresentation>(DEFAULT_PRESENTATION);
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showSpeakerNotes, setShowSpeakerNotes] = useState<boolean>(false);
  const [showQcDrawer, setShowQcDrawer] = useState<boolean>(false);
  const [showStoryboardDrawer, setShowStoryboardDrawer] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [pipelineStep, setPipelineStep] = useState<'idle' | 'analyzing' | 'storyboarding' | 'content' | 'visuals' | 'qc' | 'done'>('idle');
  const [pipelinePercent, setPipelinePercent] = useState<number>(0);
  const [pipelineLabel, setPipelineLabel] = useState<string>('');

  // Natural language modifier state
  const [naturalInstruction, setNaturalInstruction] = useState<string>('');
  const [isApplyingNaturalEdit, setIsApplyingNaturalEdit] = useState<boolean>(false);
  const [lastActionFeedback, setLastActionFeedback] = useState<string | null>(null);

  // Generator prompt state
  const [promptTopic, setPromptTopic] = useState<string>(
    'Crée une présentation professionnelle de 10 slides sur l\'intelligence artificielle dans la finance, destinée à un comité de direction.'
  );
  const [slideCount, setSlideCount] = useState<number>(10);

  const containerRef = useRef<HTMLDivElement>(null);
  const currentSlide = presentation.slides[currentSlideIndex] || presentation.slides[0];

  // Brand Kit, Podcast Studio & Pack Zip State
  const [showBrandKitModal, setShowBrandKitModal] = useState<boolean>(false);
  const [showPodcastModal, setShowPodcastModal] = useState<boolean>(false);
  const [isGeneratingZip, setIsGeneratingZip] = useState<boolean>(false);
  const [isMagicBrushingSlide, setIsMagicBrushingSlide] = useState<boolean>(false);

  // Download Campaign Pack ZIP
  const handleDownloadCampaignZip = async () => {
    setIsGeneratingZip(true);
    try {
      const brandKit = getStoredBrandKit();
      const zipBlob = await generateCampaignPackZip({
        title: presentation.title,
        markdownContent: presentation.slides
          .map((s, idx) => `## Slide ${idx + 1}: ${s.title}\n*${s.subtitle || ''}*\n\n${(s.bullets || []).map((b) => `- ${b}`).join('\n')}`)
          .join('\n\n'),
        brandKit,
        slides: presentation.slides.map((s) => ({
          title: s.title,
          subtitle: s.subtitle,
          badge: s.badge,
          bullets: s.bullets,
          speakerNotes: s.speakerNotes,
        })),
      });

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pack_Campagne_Slides_${presentation.title.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Erreur génération Pack Campagne Zip Slides:', err);
    } finally {
      setIsGeneratingZip(false);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setCurrentSlideIndex((prev) => Math.min(prev + 1, presentation.slides.length - 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentSlideIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      } else if (e.key === 'n' || e.key === 'N') {
        setShowSpeakerNotes((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [presentation.slides.length]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // 1. Multi-Step Full Pipeline Execution
  const handleRunFullPipeline = async () => {
    if (!promptTopic.trim() || isGenerating) return;
    setIsGenerating(true);
    setPipelineStep('analyzing');
    setPipelinePercent(10);
    setPipelineLabel('Démarrage de l’orchestrateur multi-agents...');

    try {
      const generated = await runFullPresentationPipeline({
        prompt: promptTopic,
        defaultModel,
        apiKeys,
        targetSlideCount: slideCount,
        onProgress: (step, percent, label) => {
          setPipelineStep(step);
          setPipelinePercent(percent);
          setPipelineLabel(label);
        },
      });

      setPresentation(generated);
      setCurrentSlideIndex(0);
      setLastActionFeedback(`Présentation générée avec succès (${generated.slides.length} diapositives). Score Qualité : ${generated.qcReport?.score || 95}/100.`);
      setTimeout(() => setLastActionFeedback(null), 8000);
    } catch (err) {
      console.error('Erreur génération pipeline présentation:', err);
      setLastActionFeedback('Erreur lors de la génération de la présentation. Veuillez vérifier la connexion ou les clés API.');
      setTimeout(() => setLastActionFeedback(null), 6000);
    } finally {
      setIsGenerating(false);
      setPipelineStep('idle');
    }
  };

  // 2. Apply Natural Language Edit
  const handleApplyNaturalEdit = async (customInstruction?: string) => {
    const textToApply = customInstruction || naturalInstruction;
    if (!textToApply.trim() || isApplyingNaturalEdit) return;
    setIsApplyingNaturalEdit(true);

    try {
      const result = await applyNaturalLanguageEdit({
        presentation,
        currentSlideIndex,
        instruction: textToApply,
        defaultModel,
        apiKeys,
      });

      setPresentation(result.updatedPresentation);
      setNaturalInstruction('');
      setLastActionFeedback(result.actionSummary);
      setTimeout(() => setLastActionFeedback(null), 7000);
    } catch (err) {
      console.error('Erreur modification langage naturel:', err);
    } finally {
      setIsApplyingNaturalEdit(false);
    }
  };

  // 3. Switch Layout for Current Slide
  const handleSwitchCurrentLayout = (newLayout: SlideLayout) => {
    const updatedSlides = [...presentation.slides];
    const target = updatedSlides[currentSlideIndex];
    if (!target) return;

    updatedSlides[currentSlideIndex] = {
      ...target,
      layout: newLayout,
    };

    const audited = auditAndSelfCorrectPresentation({
      ...presentation,
      slides: updatedSlides,
    });

    setPresentation(audited.correctedPresentation);
    setLastActionFeedback(`Layout de la diapositive #${currentSlideIndex + 1} basculé vers « ${newLayout} ».`);
    setTimeout(() => setLastActionFeedback(null), 4000);
  };

  // Magic Brush Actions
  const handleMagicBrushSlide = async (action: 'rephrase' | 'shorten' | 'expand' | 'english') => {
    if (!currentSlide || isMagicBrushingSlide) return;
    setIsMagicBrushingSlide(true);

    try {
      let promptInstruction = '';
      if (action === 'rephrase') promptInstruction = 'Reformule les titres, sous-titres et puces de cette diapositive de manière ultra-percutante pour un comité de direction.';
      if (action === 'shorten') promptInstruction = 'Raccourcis les textes de cette diapositive pour les rendre extrêmement concis et directs.';
      if (action === 'expand') promptInstruction = 'Enrichis les puces de cette diapositive avec des détails concrets, exemples et métriques financières.';
      if (action === 'english') promptInstruction = 'Traduis intégralement tous les textes de cette diapositive en Anglais professionnel pour un board international.';

      const result = await executeOrchestratedChat({
        messages: [
          {
            id: 'msg-brush',
            role: 'user',
            content: `${promptInstruction}\n\nDiapositive actuelle JSON :\n${JSON.stringify({
              title: currentSlide.title,
              subtitle: currentSlide.subtitle,
              bullets: currentSlide.bullets,
            })}`,
            timestamp: new Date().toISOString(),
          },
        ],
        selectedModel: defaultModel,
        apiKeys,
        systemInstruction: 'Renvoie un JSON valide avec { "title": "...", "subtitle": "...", "bullets": ["..."] } sans texte autour.',
      });

      const rawText = result.text || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const updatedSlides = [...presentation.slides];
        updatedSlides[currentSlideIndex] = {
          ...currentSlide,
          title: parsed.title || currentSlide.title,
          subtitle: parsed.subtitle || currentSlide.subtitle,
          bullets: parsed.bullets || currentSlide.bullets,
        };
        setPresentation({ ...presentation, slides: updatedSlides });
        setLastActionFeedback(`Retouche IA appliquée sur la slide #${currentSlideIndex + 1}.`);
        setTimeout(() => setLastActionFeedback(null), 4000);
      }
    } catch (err) {
      console.error('Erreur Magic Brush Slide:', err);
    } finally {
      setIsMagicBrushingSlide(false);
    }
  };

  // Export handlers
  const handleDownloadStandaloneHtml = () => {
    const html = generateStandaloneSlideDeckHtml(presentation);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${presentation.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_genspark.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    generatePresentationPDF(presentation);
  };

  const handleDownloadPptx = () => {
    try {
      generatePresentationPPTX(presentation);
    } catch (err) {
      console.error('Erreur export PPTX:', err);
      setLastActionFeedback('Erreur lors de l’export PowerPoint (.pptx).');
      setTimeout(() => setLastActionFeedback(null), 5000);
    }
  };

  const activeTheme = THEMES.find((t) => t.id === presentation.theme) || THEMES[0];
  const isLight = presentation.theme === 'quartz';

  return (
    <div className="space-y-6" ref={containerRef}>
      {/* Top Header Controls Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0d0e17]/90 p-5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-cyan-400 p-0.5 shadow-lg shadow-emerald-500/20">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#090a10]">
              <Presentation className="h-5 w-5 text-emerald-400" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                GenSpark Presentations AI Pro
              </h2>
              <span className="rounded-full bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                18 Layouts Multi-Agents
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Transforme un prompt en deck complet (Analyse → Storyboard → Contenu → Visuels → Contrôle Qualité → PPTX/PDF)
            </p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* QC Quality Report Pill */}
          <button
            onClick={() => setShowQcDrawer(!showQcDrawer)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all shadow-sm ${
              presentation.qcReport && presentation.qcReport.score >= 90
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
            }`}
            title="Consulter le rapport de contrôle qualité automatique de l'agent QC"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Audit QC : {presentation.qcReport?.score || 98}/100</span>
          </button>

          {/* Storyboard Map Pill */}
          <button
            onClick={() => setShowStoryboardDrawer(!showStoryboardDrawer)}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
            title="Visualiser le plan narratif et les rôles de chaque diapositive"
          >
            <Compass className="h-3.5 w-3.5 text-cyan-400" />
            <span>Plan ({presentation.slides.length} slides)</span>
          </button>

          {/* Brand Kit */}
          <button
            onClick={() => setShowBrandKitModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs font-bold text-purple-300 hover:bg-purple-500/20 transition-all"
            title="Charte graphique de marque (Logo, Couleurs, Typographies)"
          >
            <Palette className="h-3.5 w-3.5 text-purple-400" />
            <span>Brand Kit</span>
          </button>

          {/* Podcast Studio */}
          <button
            onClick={() => setShowPodcastModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 transition-all"
            title="Synthèse audio podcast 2 voix (NotebookLM)"
          >
            <Headphones className="h-3.5 w-3.5 text-cyan-400" />
            <span>Podcast</span>
          </button>

          {/* Pack Campagne .ZIP */}
          <button
            onClick={handleDownloadCampaignZip}
            disabled={isGeneratingZip}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-amber-500/20 hover:opacity-90 disabled:opacity-50 transition-all"
            title="Exporter le Pack Campagne .ZIP complet"
          >
            <Archive className="h-3.5 w-3.5" />
            <span>{isGeneratingZip ? 'Pack...' : '.ZIP'}</span>
          </button>

          {/* Theme Selector */}
          <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1">
            <Palette className="h-3.5 w-3.5 text-zinc-400 ml-1" />
            <select
              value={presentation.theme}
              onChange={(e) =>
                setPresentation({ ...presentation, theme: e.target.value as SlideTheme })
              }
              className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer pr-1"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#12131e] text-white">
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Export HTML Standalone */}
          <button
            onClick={handleDownloadStandaloneHtml}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-violet-500/20 hover:opacity-90 transition-all"
            title="Télécharger la présentation HTML 16:9 autonome interactive"
          >
            <FileCode className="h-3.5 w-3.5" />
            <span>HTML</span>
          </button>

          {/* Export PDF */}
          <button
            onClick={handleDownloadPdf}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
            title="Exporter en PDF paysage 16:9 haute résolution"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            <span>PDF</span>
          </button>

          {/* Export PowerPoint PPTX */}
          <button
            onClick={handleDownloadPptx}
            className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition-all shadow-sm"
            title="Exporter en présentation PowerPoint .pptx éditable avec formes natives"
          >
            <Presentation className="h-3.5 w-3.5 text-amber-400" />
            <span>.PPTX</span>
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
            title="Plein écran (Touche F)"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span className="hidden sm:inline">Plein Écran</span>
          </button>
        </div>
      </div>

      {/* Action feedback toast */}
      <AnimatePresence>
        {lastActionFeedback && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-300 flex items-center justify-between"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>{lastActionFeedback}</span>
            </div>
            <button onClick={() => setLastActionFeedback(null)} className="text-emerald-400 hover:text-white">
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Prompt Generator & Quick Presets */}
        <div className="space-y-5 lg:col-span-4">
          {/* Quick Executive Presets */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5" />
                Modèles de Présentations
              </span>
              <span className="text-[10px] text-zinc-500">Prêts à générer</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setPromptTopic(p.prompt);
                    const match = p.style.match(/(\d+)\s*slides?/);
                    if (match) setSlideCount(parseInt(match[1], 10));
                  }}
                  className="flex flex-col items-start rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-left transition-all hover:border-emerald-500/40 hover:bg-emerald-500/5 group"
                >
                  <span className="text-xs font-semibold text-zinc-200 group-hover:text-emerald-300">
                    {p.title}
                  </span>
                  <span className="text-[10px] text-zinc-500">{p.style}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Generator Input Box */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                Générateur Multi-Agents GenSpark
              </h3>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                Prompt / Cadrage du besoin
              </label>
              <textarea
                value={promptTopic}
                onChange={(e) => setPromptTopic(e.target.value)}
                rows={4}
                className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none resize-none leading-relaxed"
                placeholder="Ex: Crée une présentation professionnelle de 10 slides sur l'intelligence artificielle dans la finance, destinée à un comité de direction..."
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Nombre de Slides
                </label>
                <select
                  value={slideCount}
                  onChange={(e) => setSlideCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value={5}>5 Slides (Synthèse Express)</option>
                  <option value={7}>7 Slides (Pitch VC)</option>
                  <option value={8}>8 Slides (Board Briefing)</option>
                  <option value={10}>10 Slides (Master Comex)</option>
                  <option value={12}>12 Slides (Détaillé)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Thème Visuel
                </label>
                <select
                  value={presentation.theme}
                  onChange={(e) => setPresentation({ ...presentation, theme: e.target.value as SlideTheme })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name.split(' ')[0]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              onClick={handleRunFullPipeline}
              disabled={isGenerating || !promptTopic.trim()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-600 to-cyan-500 py-3 text-xs font-bold text-white shadow-lg shadow-emerald-500/25 hover:opacity-90 disabled:opacity-50 transition-all"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Pipeline IA en cours ({pipelinePercent}%)...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Générer la Présentation Complète</span>
                </>
              )}
            </button>

            {/* Pipeline Step Progress Visualizer */}
            {isGenerating && (
              <div className="rounded-xl border border-white/10 bg-black/50 p-3 space-y-2">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span className="font-semibold text-emerald-300">{pipelineLabel}</span>
                  <span className="font-mono">{pipelinePercent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-300"
                    style={{ width: `${pipelinePercent}%` }}
                  />
                </div>
                <div className="grid grid-cols-5 gap-1 pt-1 text-[9px] text-zinc-500 text-center">
                  <span className={pipelineStep === 'analyzing' ? 'text-emerald-400 font-bold' : ''}>1. Cadrage</span>
                  <span className={pipelineStep === 'storyboarding' ? 'text-emerald-400 font-bold' : ''}>2. Plan</span>
                  <span className={pipelineStep === 'content' ? 'text-emerald-400 font-bold' : ''}>3. Contenu</span>
                  <span className={pipelineStep === 'visuals' ? 'text-emerald-400 font-bold' : ''}>4. Design</span>
                  <span className={pipelineStep === 'qc' ? 'text-emerald-400 font-bold' : ''}>5. Audit QC</span>
                </div>
              </div>
            )}
          </div>

          {/* Natural Language Modification Assistant Bar */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" />
              Retouche en Langage Naturel
            </span>
            <div className="space-y-2">
              <div className="relative">
                <input
                  type="text"
                  value={naturalInstruction}
                  onChange={(e) => setNaturalInstruction(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleApplyNaturalEdit()}
                  placeholder="Ex: Rends cette présentation plus premium..."
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-3 pr-20 text-xs text-zinc-100 placeholder-zinc-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  onClick={() => handleApplyNaturalEdit()}
                  disabled={isApplyingNaturalEdit || !naturalInstruction.trim()}
                  className="absolute right-1.5 top-1.5 rounded-lg bg-cyan-500 px-3 py-1 text-[11px] font-bold text-black hover:bg-cyan-400 disabled:opacity-50 transition-all"
                >
                  {isApplyingNaturalEdit ? '...' : 'Appliquer'}
                </button>
              </div>

              {/* Quick suggestion chips */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  'Rends plus premium et moins corporate',
                  'Remplace la slide active par une infographie',
                  'Ajoute des métriques chiffrées',
                  'Raccourcis les textes pour être direct',
                  'Passe en thème Royal Boardroom',
                ].map((sug, sIdx) => (
                  <button
                    key={sIdx}
                    onClick={() => handleApplyNaturalEdit(sug)}
                    className="rounded-lg border border-white/5 bg-white/[0.02] px-2 py-1 text-[10px] text-zinc-400 hover:border-cyan-500/30 hover:text-cyan-300 transition-all text-left"
                  >
                    + {sug}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: 16:9 Presentation Stage & Live Player */}
        <div className="space-y-4 lg:col-span-8 flex flex-col justify-between">
          {/* Main 16:9 Viewport Canvas */}
          <div className="relative">
            <div
              className={`relative w-full aspect-video rounded-2xl border ${activeTheme.border} ${activeTheme.bg} p-6 sm:p-8 shadow-2xl overflow-hidden flex flex-col justify-between transition-all duration-300 group`}
            >
              {/* Background gradient decorative glow */}
              <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
              <div className="pointer-events-none absolute -left-20 -bottom-20 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl" />

              {/* Magic Brush & Layout Switcher Bar */}
              <div className="absolute top-4 right-4 flex items-center gap-1.5 bg-black/70 p-1.5 rounded-xl border border-white/20 text-[11px] opacity-0 hover:opacity-100 focus-within:opacity-100 transition-opacity z-50 backdrop-blur-md shadow-2xl group-hover:opacity-100">
                {/* Layout Dropdown */}
                <select
                  value={currentSlide.layout}
                  onChange={(e) => handleSwitchCurrentLayout(e.target.value as SlideLayout)}
                  className="bg-white/10 text-white rounded-lg px-2 py-1 text-[11px] font-semibold focus:outline-none cursor-pointer"
                  title="Changer le layout de cette slide"
                >
                  {ALL_LAYOUTS.map((l) => (
                    <option key={l.id} value={l.id} className="bg-[#12131e] text-white">
                      {l.icon} {l.label}
                    </option>
                  ))}
                </select>

                <div className="h-4 w-px bg-white/20" />

                {/* Magic Brush Actions */}
                <button
                  onClick={() => handleMagicBrushSlide('rephrase')}
                  disabled={isMagicBrushingSlide}
                  className="rounded-lg px-2 py-1 text-zinc-300 hover:bg-white/10 hover:text-white transition-all font-semibold disabled:opacity-50"
                  title="Reformuler avec impact Comex"
                >
                  ⚡ Reformuler
                </button>
                <button
                  onClick={() => handleMagicBrushSlide('shorten')}
                  disabled={isMagicBrushingSlide}
                  className="rounded-lg px-2 py-1 text-zinc-300 hover:bg-white/10 hover:text-white transition-all font-semibold disabled:opacity-50"
                  title="Rendre concis"
                >
                  📝 Raccourcir
                </button>
                <button
                  onClick={() => handleMagicBrushSlide('expand')}
                  disabled={isMagicBrushingSlide}
                  className="rounded-lg px-2 py-1 text-zinc-300 hover:bg-white/10 hover:text-white transition-all font-semibold disabled:opacity-50"
                  title="Enrichir avec chiffres"
                >
                  🔍 Enrichir
                </button>
              </div>

              {/* Top Slide Header */}
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {currentSlide.badge && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        ⚡ {currentSlide.badge}
                      </span>
                    )}
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/5 text-zinc-400 border border-white/5 font-mono">
                      Layout : {currentSlide.layout}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-zinc-500">
                    {currentSlideIndex + 1} / {presentation.slides.length}
                  </span>
                </div>

                <h1
                  className={`${calculateTitleTypography(currentSlide.title.length).titleClass} tracking-tight ${isLight ? 'text-slate-900' : 'text-white'} leading-tight`}
                >
                  {currentSlide.title}
                </h1>
                {currentSlide.subtitle && (
                  <p
                    className={`mt-1 text-xs sm:text-sm ${isLight ? 'text-slate-600' : 'text-zinc-400'} leading-relaxed max-w-2xl`}
                  >
                    {currentSlide.subtitle}
                  </p>
                )}
              </div>

              {/* Slide Body Content by Layout */}
              <div className="relative z-10 my-auto py-2 overflow-y-auto max-h-[250px] sm:max-h-[290px] pr-1">
                {/* 1. Cover Layout */}
                {currentSlide.layout === 'cover' && (
                  <div className="space-y-4 py-2">
                    <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent border border-emerald-500/20">
                      <div className="text-xs font-semibold text-emerald-400 mb-1">Cadrage Exécutif</div>
                      <div className="text-sm font-bold text-white mb-2">{presentation.description}</div>
                      <div className="flex flex-wrap gap-2 text-[11px] text-zinc-300">
                        <span className="px-2 py-0.5 rounded-md bg-black/40 border border-white/10">Auteur : {presentation.author}</span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 border border-white/10">Date : {presentation.date}</span>
                        <span className="px-2 py-0.5 rounded-md bg-black/40 border border-white/10">Format : 16:9 Widescreen</span>
                      </div>
                    </div>
                    {currentSlide.bullets && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {currentSlide.bullets.map((b, bIdx) => (
                          <div key={bIdx} className="p-2.5 rounded-lg border border-white/10 bg-white/[0.02] text-xs text-zinc-200 flex items-start gap-2">
                            <span className="text-emerald-400 font-bold">✓</span>
                            <span>{b}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Big Number Layout */}
                {currentSlide.layout === 'big_number' && currentSlide.bigNumber && (
                  <div className="flex flex-col items-center justify-center text-center py-4 space-y-2">
                    {currentSlide.bigNumber.contextBadge && (
                      <span className="px-3 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                        {currentSlide.bigNumber.contextBadge}
                      </span>
                    )}
                    <div className="text-4xl sm:text-6xl font-black font-mono bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
                      {currentSlide.bigNumber.value}
                    </div>
                    <div className="text-sm sm:text-base font-bold text-white">
                      {currentSlide.bigNumber.label}
                    </div>
                    <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
                      {currentSlide.bigNumber.description}
                    </p>
                  </div>
                )}

                {/* 3. KPI Dashboard / Metrics Layout */}
                {(currentSlide.layout === 'kpi_dashboard' || currentSlide.layout === 'metrics') && currentSlide.metrics && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {currentSlide.metrics.map((m, mIdx) => (
                      <div
                        key={mIdx}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md flex flex-col justify-center gap-1 hover:border-emerald-500/40 transition-all"
                      >
                        <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400">
                          {m.value}
                        </div>
                        <div className="text-xs font-bold text-white">{m.label}</div>
                        {m.subtext && (
                          <div className="text-[10px] text-zinc-400 leading-tight">
                            {m.subtext}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* 4. Three Columns / Features 3 Layout */}
                {(currentSlide.layout === 'three_columns' || currentSlide.layout === 'features_3') && currentSlide.items && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {currentSlide.items.map((item, iIdx) => (
                      <div
                        key={iIdx}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md space-y-1.5 hover:border-emerald-500/30 transition-all"
                      >
                        {item.badge && (
                          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                            {item.badge}
                          </span>
                        )}
                        <h4 className="text-xs sm:text-sm font-bold text-white">
                          {item.title}
                        </h4>
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 5. Two Columns Layout */}
                {currentSlide.layout === 'two_columns' && currentSlide.twoColumns && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                      <div className="text-xs font-bold text-cyan-400 flex items-center gap-1.5">
                        <Columns className="h-3.5 w-3.5" />
                        <span>{currentSlide.twoColumns.leftTitle}</span>
                      </div>
                      <ul className="space-y-1.5 text-xs text-zinc-300">
                        {currentSlide.twoColumns.leftPoints.map((pt, pIdx) => (
                          <li key={pIdx} className="flex items-start gap-2">
                            <span className="text-cyan-400 font-bold">•</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
                      <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                        <CheckSquare className="h-3.5 w-3.5" />
                        <span>{currentSlide.twoColumns.rightTitle}</span>
                      </div>
                      <ul className="space-y-1.5 text-xs text-zinc-300">
                        {currentSlide.twoColumns.rightPoints.map((pt, pIdx) => (
                          <li key={pIdx} className="flex items-start gap-2">
                            <span className="text-emerald-400 font-bold">✓</span>
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* 6. Comparison / Problem Solution Layout */}
                {(currentSlide.layout === 'comparison' || currentSlide.layout === 'problem_solution') && currentSlide.comparison && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5 space-y-1.5">
                      <div className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                        <span>⚠️</span>
                        <span>{currentSlide.comparison.beforeTitle}</span>
                      </div>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {currentSlide.comparison.beforePoints.map((p, pIdx) => (
                          <li key={pIdx} className="flex items-start gap-1.5">
                            <span className="text-rose-400 font-bold">•</span>
                            <span>{p}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                        <span>✨</span>
                        <span>{currentSlide.comparison.afterTitle}</span>
                      </div>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {currentSlide.comparison.afterPoints.map((p, pIdx) => (
                          <li key={pIdx} className="flex items-start gap-1.5">
                            <span className="text-emerald-400 font-bold">✓</span>
                            <span>{p}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {/* 7. Process Layout (4 Steps) */}
                {currentSlide.layout === 'process' && currentSlide.processSteps && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    {currentSlide.processSteps.map((step, sIdx) => (
                      <div
                        key={sIdx}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1 relative group hover:border-emerald-500/40 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-black">
                            {step.step}
                          </span>
                          {step.metric && (
                            <span className="text-[9px] font-mono text-emerald-400 font-semibold">
                              {step.metric}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-white pt-1">{step.title}</h4>
                        <p className="text-[10px] text-zinc-400 leading-tight">{step.description}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* 8. Data Visualization Layout */}
                {currentSlide.layout === 'data_viz' && currentSlide.chartData && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
                        {currentSlide.chartData.title || 'Modélisation & Répartition'}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {currentSlide.chartData.data.map((item, dIdx) => (
                        <div key={dIdx} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold text-zinc-300">{item.label}</span>
                            <span className="font-mono font-bold text-emerald-400">
                              {item.value} {item.unit || '%'}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${Math.min(item.value, 100)}%`,
                                backgroundColor: item.color || '#10b981',
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 9. Quote Layout */}
                {currentSlide.layout === 'quote' && currentSlide.quote && (
                  <div className="flex flex-col items-center justify-center text-center p-6 rounded-xl border border-white/10 bg-white/[0.02] space-y-3">
                    <div className="text-2xl text-emerald-400 font-serif">“</div>
                    <p className="text-sm sm:text-base italic font-serif text-zinc-100 max-w-xl leading-relaxed">
                      {currentSlide.quote.text}
                    </p>
                    <div className="text-xs font-bold text-white">— {currentSlide.quote.author}</div>
                    <div className="text-[10px] text-zinc-500">{currentSlide.quote.role}</div>
                  </div>
                )}

                {/* 10. Conclusion Layout */}
                {currentSlide.layout === 'conclusion' && (
                  <div className="space-y-3 py-1">
                    {currentSlide.bullets && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {currentSlide.bullets.map((b, bIdx) => (
                          <div key={bIdx} className="p-3 rounded-lg border border-white/10 bg-white/[0.03] text-xs text-zinc-200 flex items-start gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                            <span>{b}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {currentSlide.cta && (
                      <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-bold text-white">{currentSlide.cta.title}</div>
                          <div className="text-[10px] text-emerald-300">{currentSlide.cta.subtext}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            handleDownloadPptx();
                            setLastActionFeedback('Plan d\'action validé : Export du dossier exécutif PPTX initié...');
                            setTimeout(() => setLastActionFeedback(null), 5000);
                          }}
                          className="px-4 py-1.5 rounded-lg bg-emerald-500 text-black font-bold text-xs hover:bg-emerald-400 active:scale-95 transition-all shadow-md cursor-pointer"
                        >
                          {currentSlide.cta.buttonText}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 11. Roadmap / Timeline Layout */}
                {(currentSlide.layout === 'roadmap' || currentSlide.layout === 'timeline') && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    {((currentSlide.timeline && currentSlide.timeline.length > 0) ? currentSlide.timeline : [
                      { phase: 'Phase 1', title: 'Audit & Cadrage', period: 'M1 - M2', points: ['Cartographie des flux', 'Validation conformité'] },
                      { phase: 'Phase 2', title: 'Pilote MVP', period: 'M3 - M4', points: ['Déploiement sur cas d\'usage pilote', 'Mesure des gains'] },
                      { phase: 'Phase 3', title: 'Scale & Automatisation', period: 'M5 - M8', points: ['Généralisation aux filiales', 'Formation des équipes'] },
                      { phase: 'Phase 4', title: 'Excellence & Supervision', period: 'M9+', points: ['Audit périodique', 'Optimisation des coûts'] }
                    ]).map((step, rIdx) => (
                      <div
                        key={rIdx}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2 relative group hover:border-emerald-500/40 transition-all"
                      >
                        <div className="flex items-center justify-between">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-[9px] font-bold text-emerald-300 uppercase tracking-wider font-mono">
                            {step.phase}
                          </span>
                          {step.period && (
                            <span className="text-[9px] font-mono text-zinc-400">
                              {step.period}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-white leading-tight">{step.title}</h4>
                        <ul className="space-y-1 text-[10px] text-zinc-400">
                          {step.points.map((pt, pIdx) => (
                            <li key={pIdx} className="flex items-start gap-1">
                              <span className="text-emerald-400 mt-0.5">•</span>
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                {/* 12. Table Layout */}
                {currentSlide.layout === 'table' && currentSlide.tableData && (
                  <div className="overflow-x-auto rounded-xl border border-white/10 bg-white/[0.02]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 bg-white/[0.04]">
                          {currentSlide.tableData.headers.map((h, hIdx) => (
                            <th key={hIdx} className="px-3 py-2 text-[11px] font-bold text-emerald-400">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {currentSlide.tableData.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-white/[0.02] transition">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 text-[11px] text-zinc-300">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 13. Image / Visual + Text Layout */}
                {currentSlide.layout === 'image_text' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div className="space-y-2">
                      {currentSlide.bullets && currentSlide.bullets.map((b, bIdx) => (
                        <div key={bIdx} className="flex items-start gap-2.5 text-xs text-zinc-200 p-2 rounded-lg bg-white/[0.02] border border-white/5">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 mt-1.5 flex-shrink-0" />
                          <span>{b}</span>
                        </div>
                      ))}
                    </div>
                    {currentSlide.visual?.imageUrl ? (
                      <div className="rounded-xl overflow-hidden border border-white/10 shadow-lg bg-black/40">
                        <img
                          src={currentSlide.visual.imageUrl}
                          alt={currentSlide.visual.alt || currentSlide.title}
                          className="w-full h-44 object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 flex flex-col items-center justify-center text-center h-44 text-zinc-500">
                        <Sparkles className="w-8 h-8 text-emerald-400/60 mb-2" />
                        <span className="text-xs text-zinc-400">Schéma Conceptuel & Architecture</span>
                      </div>
                    )}
                  </div>
                )}

                {/* 14. Default Bullet Layout (Title Content, etc.) */}
                {(!['cover', 'big_number', 'kpi_dashboard', 'metrics', 'three_columns', 'features_3', 'two_columns', 'comparison', 'problem_solution', 'process', 'data_viz', 'quote', 'conclusion', 'roadmap', 'timeline', 'table', 'image_text'].includes(currentSlide.layout)) && (
                  <div className="space-y-2">
                    {currentSlide.bullets && currentSlide.bullets.map((b, bIdx) => (
                      <div key={bIdx} className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-200 p-2 rounded-lg bg-white/[0.02] border border-white/5">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 mt-1.5 flex-shrink-0" />
                        <span>{b}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Slide Footer */}
              <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-2.5 text-[10px] text-zinc-500">
                <span className="font-semibold">{presentation.title}</span>
                <span>GenSpark Presentation Pro • Widescreen 16:9</span>
              </div>
            </div>
          </div>

          {/* Navigation Controls Bar */}
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0d0e17] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentSlideIndex((prev) => Math.max(prev - 1, 0))}
                disabled={currentSlideIndex === 0}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40 transition-all"
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Précédent</span>
              </button>

              <button
                onClick={() =>
                  setCurrentSlideIndex((prev) => Math.min(prev + 1, presentation.slides.length - 1))
                }
                disabled={currentSlideIndex === presentation.slides.length - 1}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 disabled:opacity-40 transition-all"
              >
                <span className="hidden sm:inline">Suivant</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Slide Selector Carousel */}
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-[200px] sm:max-w-xs py-1">
              {presentation.slides.map((s, idx) => (
                <button
                  key={s.id}
                  onClick={() => setCurrentSlideIndex(idx)}
                  className={`h-2.5 rounded-full transition-all ${
                    idx === currentSlideIndex
                      ? 'w-7 bg-gradient-to-r from-emerald-400 to-cyan-400'
                      : 'w-2.5 bg-white/20 hover:bg-white/40'
                  }`}
                  title={`Slide ${idx + 1}: ${s.title}`}
                />
              ))}
            </div>

            {/* Notes Toggle */}
            <button
              onClick={() => setShowSpeakerNotes(!showSpeakerNotes)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                showSpeakerNotes
                  ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
              }`}
            >
              <Mic className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Notes Orateur</span>
            </button>
          </div>

          {/* Speaker Notes Drawer */}
          <AnimatePresence>
            {showSpeakerNotes && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2 overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-emerald-400" />
                    Notes de l'orateur (Speaker Notes) — Slide #{currentSlideIndex + 1}
                  </span>
                  <span className="text-[10px] text-zinc-500">Touche N pour masquer</span>
                </div>
                <textarea
                  value={currentSlide.speakerNotes || ''}
                  onChange={(e) => {
                    const updatedSlides = [...presentation.slides];
                    updatedSlides[currentSlideIndex] = {
                      ...currentSlide,
                      speakerNotes: e.target.value,
                    };
                    setPresentation({ ...presentation, slides: updatedSlides });
                  }}
                  rows={3}
                  className="w-full bg-black/40 rounded-lg p-2.5 text-xs text-zinc-200 border border-white/10 focus:border-emerald-500 focus:outline-none resize-none leading-relaxed"
                  placeholder="Écrivez vos notes de présentation pour cette diapositive..."
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quality Control (QC) Audit Drawer */}
          <AnimatePresence>
            {showQcDrawer && presentation.qcReport && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-2xl border border-emerald-500/30 bg-[#0d0e17] p-4 space-y-3 overflow-hidden shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                    <div>
                      <h4 className="text-xs font-bold text-white">Rapport d’Audit Qualité Automatique</h4>
                      <p className="text-[10px] text-zinc-400">{presentation.qcReport.summary}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-black font-mono text-emerald-400">
                      {presentation.qcReport.score}/100
                    </span>
                    <button
                      onClick={() => setShowQcDrawer(false)}
                      className="text-zinc-400 hover:text-white text-xs px-2 py-1"
                    >
                      Fermer
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {presentation.qcReport.checks.map((chk, cIdx) => (
                    <div key={cIdx} className="p-2.5 rounded-xl border border-white/5 bg-white/[0.02] space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-zinc-200">{chk.label}</span>
                        <span className="text-emerald-400 font-bold font-mono">{chk.score}/100</span>
                      </div>
                      <p className="text-[10px] text-zinc-400">{chk.details}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Storyboard Navigation Arc Drawer */}
          <AnimatePresence>
            {showStoryboardDrawer && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-3 overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Compass className="h-4 w-4" />
                    Structure Narrative & Progression ({presentation.slides.length} étapes)
                  </span>
                  <button onClick={() => setShowStoryboardDrawer(false)} className="text-zinc-400 hover:text-white text-xs">
                    Fermer
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 max-h-48 overflow-y-auto pr-1">
                  {presentation.slides.map((s, idx) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setCurrentSlideIndex(idx);
                        setShowStoryboardDrawer(false);
                      }}
                      className={`p-2 rounded-xl text-left border transition-all flex flex-col justify-between ${
                        idx === currentSlideIndex
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-white/5 bg-white/[0.02] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="font-mono text-zinc-500">#{idx + 1}</span>
                        <span className="text-[9px] uppercase font-bold text-emerald-400">{s.layout}</span>
                      </div>
                      <div className="text-[11px] font-semibold text-zinc-200 truncate">{s.title}</div>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Brand Kit Modal */}
      <BrandKitModal
        isOpen={showBrandKitModal}
        onClose={() => setShowBrandKitModal(false)}
      />

      {/* Podcast Studio Modal */}
      <PodcastStudioModal
        isOpen={showPodcastModal}
        onClose={() => setShowPodcastModal(false)}
        documentTitle={presentation.title}
        documentContent={presentation.slides
          .map((s, idx) => `Diapositive ${idx + 1}: ${s.title}. ${s.subtitle || ''}. ${(s.bullets || []).join('. ')}`)
          .join('\n\n')}
      />
    </div>
  );
};
