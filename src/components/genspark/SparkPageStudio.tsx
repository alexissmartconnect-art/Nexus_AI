import React, { useState } from 'react';
import {
  FileText,
  Sparkles,
  Download,
  FileCode,
  Copy,
  Check,
  RefreshCw,
  Eye,
  CheckCircle2,
  BookOpen,
  Layers,
  Share2,
  ChevronRight,
  Printer,
  Share,
  X,
  Palette,
  Headphones,
  Wand2,
  Archive,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SparkPage, SparkPageSection } from '../../types/genspark';
import { generateStandaloneSparkPageHtml } from '../../lib/sparkPageHtml';
import { generateStyledDocumentPDF } from '../../lib/pdfGenerator';
import { DOCUMENT_TEMPLATES, TemplateType } from '../../lib/documentTemplates';
import { generateLinkedInPost, generateInstagramCarousel, LinkedInPost, InstagramCarousel } from '../../lib/socialMediaExport';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { AiActivityProgress } from '../AiActivityProgress';
import { BrandKitModal } from '../BrandKitModal';
import { PodcastStudioModal } from '../PodcastStudioModal';
import { getStoredBrandKit, BrandKit } from '../../lib/brandKit';
import { generateCampaignPackZip } from '../../lib/packCampaign';
import { getActiveUserEmail, executeOrchestratedChat } from '../../lib/orchestratorEngine';
import { ApiKeyRecord } from '../../types';

interface SparkPageStudioProps {
  apiKeys?: ApiKeyRecord[];
  defaultModel?: string;
  onSendToNotes?: (title: string, content: string) => void;
}

const DEFAULT_SPARKPAGE: SparkPage = {
  id: 'spark-dossier-2026',
  title: 'Dossier Stratégique : Déploiement & Souveraineté Multi-IA en Entreprise',
  subtitle: 'Analyse d’impact opérationnel, réduction des coûts d’inférence et gouvernance des données pour 2026.',
  category: 'Recherche & Stratégie',
  readTime: '6 min de lecture',
  author: 'GenSpark Research Labs',
  date: '2026-08-31',
  executiveSummary:
    'L’intégration d’un cockpit multi-modèles permet aux organisations de mutualiser leurs dépenses d’inférence tout en évitant le vendor lock-in et en garantissant un chiffrement de bout en bout.',
  keyTakeaways: [
    'Réduction mesurée de 85% des coûts par rapport aux abonnements individuels SaaS cumulés.',
    'Bascule automatique en cascade vers un modèle alternatif en cas de saturation ou de panne de quota.',
    'Souveraineté des clés API et chiffrement côté client AES-GCM 256-bit sans partage de données d’entraînement.',
    'Automatisation des tâches complexes via les serveurs d’outils du protocole MCP (Model Context Protocol).',
  ],
  sections: [
    {
      id: 'sec-1',
      title: 'Contexte et Rupture du Modèle SaaS Traditionnel',
      contentMarkdown: `### 1.1 L'impasse des abonnements individuels
Jusqu'en 2024, le modèle dominant consistait à attribuer des licences payantes individuelles (ChatGPT Plus, Claude Pro, Gemini Advanced) aux collaborateurs. Ce schéma présente trois faiblesses critiques :
- **Surcoût massif** : Chaque utilisateur consomme en moyenne moins de 15% de son quota mensuel payé au forfait.
- **Cloisonnement des flux** : Impossibilité de consolider l'historique ou de déployer des prompts standardisés d'entreprise.
- **Absence de résilience** : Une indisponibilité de service paralyse immédiatement les opérations.

### 1.2 Le passage au paiement strict à l'usage (Token-Based Invoicing)
Avec l'accès direct aux APIs officielles de Google, Anthropic et OpenAI, l'entreprise ne paie que ce qu'elle consomme réellement, divisant la facture globale par un facteur 6 à 10.`,
      prosCons: {
        pros: [
          'Facturation transparente au token consommé',
          'Accès instantané aux derniers modèles Flash et Pro',
          'Interopérabilité multi-outils sans friction',
        ],
        cons: [
          'Nécessite la configuration initiale des clés API',
          'Gestion des quotas à superviser dans le tableau de bord',
        ],
      },
    },
    {
      id: 'sec-2',
      title: 'Architecture Technique & Cascade Routing',
      contentMarkdown: `### 2.1 Le principe du Cascade Failover
Le moteur intelligent analyse la requête entrante et tente d'interroger en priorité le modèle le plus performant. En cas d'erreur 503 (haute demande) ou 429 (rate limit), le routeur bascule automatiquement en moins de 200ms vers un modèle équivalent.

\`\`\`text
Requête Utilisateur 
  ↳ Tentative 1 : Gemini 2.5 Pro (Haute Raisonnement)
      ↳ [Erreur 503] 
  ↳ Secours Immédiat : Gemini 3.5 Flash
      ↳ [Succès 200 OK] -> Réponse fluide sans interruption
\`\`\`

### 2.2 Sécurité & Chiffrement Client
Les clés d'accès API sont stockées dans le coffre local chiffré par dérivation de clé PBKDF2 et AES-GCM 256-bit, garantissant qu'aucun serveur tiers n'accède à vos identifiants.`,
      actionItems: [
        'Définir les seuils d’alerte de budget mensuel dans l’onglet Budget.',
        'Ajouter une clé de secours par fournisseur dans le Coffre API.',
        'Auditer régulièrement les logs de consommation.',
      ],
    },
    {
      id: 'sec-3',
      title: 'Plan de Déploiement Recommandé sur 90 Jours',
      contentMarkdown: `### 3.1 Phase 1 : Initialisation & Formation (Jours 1 - 30)
- Déploiement de l'instance Cockpit Multi-IA sur serveur Hostinger ou conteneur Cloud Run.
- Création des profils utilisateurs et attribution des clés API d'entreprise.
- Session de prise en main de l'Orchestrateur et de la bibliothèque de Prompts.

### 3.2 Phase 2 : Automatisation & Agents (Jours 31 - 60)
- Raccordement des serveurs d'outils MCP (Bases de données SQL, Dépôts GitHub, Outils Web).
- Mise en place des workflows d'analyse documentaire et de génération de rapports.

### 3.3 Phase 3 : Mesure du ROI & Échelle (Jours 61 - 90)
- Revue budgétaire comparée aux anciens abonnements SaaS.
- Extension aux départements marketing, produit et service client.`,
    },
  ],
};

const PRESET_TOPICS = [
  {
    title: '📑 Audit Stratégique Multi-IA 2026',
    prompt: 'Rédige un dossier de recherche complet et ultra-professionnel sur la transition des entreprises vers un cockpit unifié multi-LLM (Gemini 2.5, Claude Sonnet 5.5, GPT-4o) avec analyse du ROI, plan d’action et gouvernance des données.',
    category: 'Stratégie & ROI',
  },
  {
    title: '🔬 Étude Comparative Approfondie des LLMs',
    prompt: 'Rédige une étude comparative détaillée des meilleurs modèles d’IA actuels : forces et faiblesses pour le code, le raisonnement, le traitement multimodal et le coût d’inférence.',
    category: 'Benchmark IA',
  },
  {
    title: '🛡️ Livre Blanc : Souveraineté & RGPD de l’IA',
    prompt: 'Rédige un livre blanc exhaustif sur la protection des données d’entreprise face aux IA génératives : chiffrement client, non-entraînement sur données privées et conformité réglementaire.',
    category: 'Gouvernance & Sécurité',
  },
  {
    title: '🚀 Cahier des Charges Produit (PRD) Plateforme IA',
    prompt: 'Rédige un document de spécification produit (PRD) complet pour une plateforme de productivité assistée par IA avec architecture système, personas, user stories et métriques de succès.',
    category: 'Spécification Produit',
  },
];

export const SparkPageStudio: React.FC<SparkPageStudioProps> = ({
  apiKeys = [],
  defaultModel = 'auto',
  onSendToNotes,
}) => {
  const [page, setPage] = useState<SparkPage>(DEFAULT_SPARKPAGE);
  const [promptTopic, setPromptTopic] = useState<string>(
    'Rédiger un dossier complet et approfondi sur l’adoption des architectures multi-agents autonomes et du protocole MCP en entreprise.'
  );
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateType>('report');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [copiedNotes, setCopiedNotes] = useState<boolean>(false);

  // Social Media Export Modal state
  const [showSocialModal, setShowSocialModal] = useState<boolean>(false);
  const [isGeneratingSocial, setIsGeneratingSocial] = useState<boolean>(false);
  const [linkedinPost, setLinkedinPost] = useState<LinkedInPost | null>(null);
  const [instaCarousel, setInstaCarousel] = useState<InstagramCarousel | null>(null);
  const [copiedSocialPost, setCopiedSocialPost] = useState<boolean>(false);

  const handleGenerateSocialPosts = async () => {
    setIsGeneratingSocial(true);
    setShowSocialModal(true);
    try {
      const topic = page.title || promptTopic;
      const post = await generateLinkedInPost(topic, 'expert', []);
      const carousel = await generateInstagramCarousel(topic, []);
      setLinkedinPost(post);
      setInstaCarousel(carousel);
    } catch (err) {
      console.error('Erreur génération social posts:', err);
    } finally {
      setIsGeneratingSocial(false);
    }
  };

  const handleGenerateDossierAI = async () => {
    if (!promptTopic.trim() || isGenerating) return;
    setIsGenerating(true);

    try {
      const templateConfig = DOCUMENT_TEMPLATES[selectedTemplate];
      const systemInstruction = `Tu es un analyste de recherche et rédacteur exécutif de classe mondiale (style GenSpark SparkPages, Gartner, Harvard Business Review).
Format & Modèle sélectionné : ${templateConfig.name} (${templateConfig.description}).
Directives spécifiques au format :
${templateConfig.sections.map((s) => `- ${s.title}: ${s.instruction}`).join('\n')}

Tu dois produire un dossier approfondi, structuré et captivant au format JSON STRICT.

Structure JSON attendue :
{
  "title": "Titre magistral du dossier",
  "subtitle": "Sous-titre d'accroche analytique",
  "category": "${templateConfig.name}",
  "readTime": "6 min de lecture",
  "author": "GenSpark Research Labs",
  "date": "${new Date().toLocaleDateString('fr-FR')}",
  "executiveSummary": "Synthèse exécutif en 2-3 phrases percutantes",
  "keyTakeaways": [
    "Conclusion majeure 1 avec chiffres concrets",
    "Conclusion majeure 2",
    "Conclusion majeure 3",
    "Conclusion majeure 4"
  ],
  "sections": [
    {
      "id": "sec-1",
      "title": "Titre de la Section 1",
      "contentMarkdown": "Texte détaillé rédigé en Markdown avec ### sous-titres, tableaux comparatifs, listes à puces et explications poussées.",
      "prosCons": {
        "pros": ["Point fort 1", "Point fort 2"],
        "cons": ["Défi 1", "Défi 2"]
      },
      "actionItems": ["Action recommandée 1", "Action recommandée 2"]
    }
  ]
}

Rédige au moins 4 à 5 sections substantielles en français soigné, professionnel et très structuré. Renvoie UNIQUEMENT le JSON valide.`;

      const result = await executeOrchestratedChat({
        messages: [{ id: 'msg-dossier', role: 'user', content: promptTopic, timestamp: new Date().toISOString() }],
        selectedModel: defaultModel,
        apiKeys,
        systemInstruction,
      });

      const rawText = result.text || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.sections && Array.isArray(parsed.sections)) {
          setPage({
            id: `spark-${Date.now()}`,
            title: parsed.title || 'Dossier de Recherche GenSpark',
            subtitle: parsed.subtitle || '',
            category: parsed.category || 'Recherche & Stratégie',
            readTime: parsed.readTime || '5 min de lecture',
            author: parsed.author || 'GenSpark Multi-IA',
            date: new Date().toLocaleDateString('fr-FR'),
            executiveSummary: parsed.executiveSummary || '',
            keyTakeaways: parsed.keyTakeaways || [],
            sections: parsed.sections.map((s: SparkPageSection, idx: number) => ({
              ...s,
              id: s.id || `sec-${idx + 1}`,
            })),
          });
        }
      }
    } catch (err) {
      console.error('Erreur génération dossier:', err);
      setErrorMsg('Impossible de générer le dossier. Veuillez vérifier votre connexion et vos clés API.');
      setTimeout(() => setErrorMsg(null), 7000);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadStandaloneHtml = () => {
    const html = generateStandaloneSparkPageHtml(page);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${page.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_sparkpage.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const [pdfTheme, setPdfTheme] = useState<'light' | 'dark' | 'executive'>('light');

  // Brand Kit & Podcast Studio Modals
  const [showBrandKitModal, setShowBrandKitModal] = useState<boolean>(false);
  const [showPodcastModal, setShowPodcastModal] = useState<boolean>(false);
  const [isGeneratingZip, setIsGeneratingZip] = useState<boolean>(false);
  const [activeMagicSectionId, setActiveMagicSectionId] = useState<string | null>(null);
  const [isMagicBrushing, setIsMagicBrushing] = useState<boolean>(false);

  const handleDownloadCampaignZip = async () => {
    setIsGeneratingZip(true);
    try {
      const brandKit = getStoredBrandKit();
      const zipBlob = await generateCampaignPackZip({
        title: page.title,
        markdownContent: page.sections.map((s) => `## ${s.title}\n\n${s.contentMarkdown}`).join('\n\n'),
        pdfTheme,
        brandKit,
        linkedinPost,
        instagramCarousel: instaCarousel?.slides || null,
        slides: page.sections.map((s) => ({
          title: s.title,
          subtitle: s.contentMarkdown.slice(0, 100),
          badge: 'SECTION',
          bullets: s.actionItems || [],
        })),
      });

      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Pack_Campagne_${page.title.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Erreur génération Pack Campagne Zip:', err);
    } finally {
      setIsGeneratingZip(false);
    }
  };

  const handleMagicBrush = async (sectionId: string, action: 'rephrase' | 'shorten' | 'expand' | 'english') => {
    const secIndex = page.sections.findIndex((s) => s.id === sectionId);
    if (secIndex === -1) return;
    const targetSec = page.sections[secIndex];

    setIsMagicBrushing(true);
    setActiveMagicSectionId(sectionId);

    try {
      let promptInstruction = '';
      if (action === 'rephrase') promptInstruction = 'Reformule ce texte avec un style percutant, exécutif et concis en conservant le sens exact.';
      if (action === 'shorten') promptInstruction = 'Raccourcis ce texte de 50% sous forme de synthèse ultra-claire et fluide.';
      if (action === 'expand') promptInstruction = 'Développe ce texte avec des détails supplémentaires, des exemples concrets et des arguments convaincants.';
      if (action === 'english') promptInstruction = 'Traduis intégralement ce texte en Anglais professionnel et fluide.';

      const result = await executeOrchestratedChat({
        messages: [{ id: 'msg-brush', role: 'user', content: `${promptInstruction}\n\nTexte d'origine :\n${targetSec.contentMarkdown}`, timestamp: new Date().toISOString() }],
        selectedModel: defaultModel,
        apiKeys,
        systemInstruction: 'Tu es un éditeur et rédacteur de niveau mondial.',
      });

      const rewritten = result.text || targetSec.contentMarkdown;

      const updatedSections = [...page.sections];
      updatedSections[secIndex] = { ...targetSec, contentMarkdown: rewritten };
      setPage({ ...page, sections: updatedSections });
    } catch (err) {
      console.error('Erreur Magic Brush:', err);
    } finally {
      setIsMagicBrushing(false);
      setActiveMagicSectionId(null);
    }
  };

  const handleDownloadPdf = (theme?: 'light' | 'dark' | 'executive') => {
    const activePdfTheme = theme || pdfTheme;
    const markdownForPdf = `# ${page.title}\n\n*${page.subtitle}*\n\n## Points Clés Exécutifs\n${page.keyTakeaways.map((t) => `- **${t}**`).join('\n')}\n\n${page.sections
      .map((s, idx) => `## ${idx + 1}. ${s.title}\n\n${s.contentMarkdown}`)
      .join('\n\n')}`;
    generateStyledDocumentPDF(page.title, markdownForPdf, activePdfTheme);
  };

  const handleCopyToNotes = () => {
    if (onSendToNotes) {
      const fullText = `# ${page.title}\n\n> ${page.subtitle}\n\n## Points Clés\n${page.keyTakeaways.map((t) => `- ${t}`).join('\n')}\n\n${page.sections.map((s, i) => `## ${i + 1}. ${s.title}\n\n${s.contentMarkdown}`).join('\n\n')}`;
      onSendToNotes(page.title, fullText);
      setCopiedNotes(true);
      setTimeout(() => setCopiedNotes(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0d0e17]/80 p-5 backdrop-blur-xl sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 p-0.5 shadow-lg shadow-cyan-500/20">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-[#090a10]">
              <FileText className="h-5 w-5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white font-['Plus_Jakarta_Sans']">
                Studio GenSpark SparkPages
              </h2>
              <span className="rounded-full bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                Interactive AI Dossier
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Générateur de dossiers de recherche interactifs, livres blancs et rapports exécutifs
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Brand Kit Config */}
          <button
            onClick={() => setShowBrandKitModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2 text-xs font-bold text-purple-300 hover:bg-purple-500/20 transition-all"
            title="Configurer la Charte Graphique Enterprise (Logo, Couleurs, Polices)"
          >
            <Palette className="h-3.5 w-3.5 text-purple-400" />
            <span>Brand Kit</span>
          </button>

          {/* Podcast Studio */}
          <button
            onClick={() => setShowPodcastModal(true)}
            className="flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-300 hover:bg-cyan-500/20 transition-all"
            title="Écouter & Générer le Podcast Audio AI 2-Voix (NotebookLM)"
          >
            <Headphones className="h-3.5 w-3.5 text-cyan-400" />
            <span>Studio Podcast</span>
          </button>

          {/* Pack Campagne .ZIP */}
          <button
            onClick={handleDownloadCampaignZip}
            disabled={isGeneratingZip}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-amber-500/20 hover:opacity-90 disabled:opacity-50 transition-all"
            title="Exporter le Pack Campagne Complet .ZIP (PDF + PPTX + Social + Source MD)"
          >
            <Archive className="h-3.5 w-3.5" />
            <span>{isGeneratingZip ? 'Pack .ZIP...' : 'Pack Campagne (.ZIP)'}</span>
          </button>

          {onSendToNotes && (
            <button
              onClick={handleCopyToNotes}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition-all"
              title="Transférer vers l'onglet Prompts & Notes"
            >
              {copiedNotes ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-violet-400" />
              )}
              <span>{copiedNotes ? 'Envoyé' : 'Vers Notes'}</span>
            </button>
          )}

          <button
            onClick={handleDownloadStandaloneHtml}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-cyan-500/20 hover:opacity-90 transition-all"
            title="Exporter en page web autonome interactive SparkPage"
          >
            <FileCode className="h-3.5 w-3.5" />
            <span>HTML SparkPage</span>
          </button>

          {/* PDF Theme Selector + Download */}
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
            <select
              value={pdfTheme}
              onChange={(e) => setPdfTheme(e.target.value as 'light' | 'dark' | 'executive')}
              className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer px-1"
            >
              <option value="light" className="bg-[#12131e] text-white">PDF Clair</option>
              <option value="dark" className="bg-[#12131e] text-white">PDF Sombre</option>
              <option value="executive" className="bg-[#12131e] text-white">PDF Exécutif</option>
            </select>
            <button
              onClick={() => handleDownloadPdf()}
              className="flex items-center gap-1.5 rounded-lg bg-cyan-600/30 px-2.5 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-600/50 transition-all"
              title="Exporter le PDF avec le thème sélectionné"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              <span>PDF</span>
            </button>
          </div>

          <button
            onClick={handleGenerateSocialPosts}
            className="flex items-center gap-1.5 rounded-xl border border-pink-500/30 bg-pink-500/10 px-3.5 py-2 text-xs font-bold text-pink-300 hover:bg-pink-500/20 transition-all shadow-sm"
            title="Générer automatiquement des posts LinkedIn & carrousels Instagram à partir de ce document"
          >
            <Share2 className="h-3.5 w-3.5 text-pink-400" />
            <span>Export Social (LinkedIn / Insta)</span>
          </button>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: AI Prompt & Preset Generator */}
        <div className="space-y-5 lg:col-span-4">
          {/* Preset Topics */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-4 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
              ⚡ Modèles de Dossiers GenSpark
            </span>
            <div className="grid grid-cols-1 gap-2">
              {PRESET_TOPICS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setPromptTopic(p.prompt);
                  }}
                  className="flex flex-col items-start rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-left transition-all hover:border-cyan-500/40 hover:bg-cyan-500/5 group"
                >
                  <span className="text-xs font-semibold text-zinc-200 group-hover:text-cyan-200">
                    {p.title}
                  </span>
                  <span className="text-[10px] text-zinc-500">{p.category}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Generator Form */}
          <div className="rounded-2xl border border-white/10 bg-[#0d0e17] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                Générateur de SparkPage IA
              </h3>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start justify-between gap-2 animate-fadeIn">
                <span>{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="text-rose-400 hover:text-white font-bold"
                >
                  ✕
                </button>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                Format / Modèle de Document GenSpark
              </label>
              <select
                value={selectedTemplate}
                onChange={(e) => setSelectedTemplate(e.target.value as TemplateType)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200 focus:border-cyan-500 focus:outline-none mb-3"
              >
                {Object.entries(DOCUMENT_TEMPLATES).map(([key, tpl]) => (
                  <option key={key} value={key} className="bg-[#12131e] text-white">
                    {tpl.iconEmoji} {tpl.name}
                  </option>
                ))}
              </select>

              <label className="block text-[11px] font-semibold text-zinc-400 mb-1.5">
                Sujet de Recherche & Objectif
              </label>
              <textarea
                value={promptTopic}
                onChange={(e) => setPromptTopic(e.target.value)}
                rows={5}
                className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-cyan-500 focus:outline-none resize-none leading-relaxed"
                placeholder="Décrivez votre sujet d'étude ou document de synthèse..."
              />
            </div>

            <button
              onClick={handleGenerateDossierAI}
              disabled={isGenerating || !promptTopic.trim()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 via-indigo-600 to-violet-600 py-3 text-xs font-bold text-white shadow-lg shadow-cyan-600/30 hover:opacity-90 disabled:opacity-50 transition-all"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Recherche & Rédaction en cours...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Générer le Dossier SparkPage</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Live Interactive SparkPage View */}
        <div className="lg:col-span-8 space-y-6">
          <div className="relative rounded-2xl border border-white/10 bg-[#0d0e17] p-6 sm:p-8 shadow-2xl space-y-6 overflow-hidden">
            {isGenerating && (
              <AiActivityProgress
                isActive={isGenerating}
                variant="overlay"
                label="Recherche Approfondie & Rédaction du Dossier"
                modelName="Gemini 3.5 Flash"
                steps={[
                  'Formulation du plan directeur & axes de recherche',
                  'Synthèse des points clés & synthèse exécutive',
                  'Rédaction des sections thématiques & recommandations',
                ]}
              />
            )}
            {/* Header Hero */}
            <div className="border-b border-white/10 pb-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-[10px] font-bold text-cyan-300 uppercase tracking-wider">
                  ⚡ {page.category}
                </span>
                <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[10px] text-zinc-400">
                  ⏱️ {page.readTime}
                </span>
                <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[10px] text-zinc-400">
                  📅 {page.date}
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-tight">
                {page.title}
              </h1>

              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {page.subtitle}
              </p>
            </div>

            {/* Key Takeaways Callout Card */}
            <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Points Clés & Synthèse Exécutive</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {page.keyTakeaways.map((takeaway, tIdx) => (
                  <div
                    key={tIdx}
                    className="flex items-start gap-2 rounded-lg bg-black/40 border border-white/5 p-3 text-xs text-zinc-200"
                  >
                    <CheckCircle2 className="h-4 w-4 text-cyan-400 flex-shrink-0 mt-0.5" />
                    <span>{takeaway}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Sections Content */}
            <div className="space-y-6 divide-y divide-white/5 pt-2">
              {page.sections.map((section, sIdx) => (
                <div key={section.id} className="pt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-2">
                    <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-500/20 text-xs text-violet-300 font-mono">
                        {sIdx + 1}
                      </span>
                      <span>{section.title}</span>
                    </h2>

                    {/* Magic AI Brush Toolbar */}
                    <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-[11px]">
                      <span className="text-[10px] font-bold text-amber-400 px-1.5 flex items-center gap-1">
                        <Wand2 className="h-3 w-3" />
                        <span>Pinceau IA</span>
                      </span>
                      <button
                        onClick={() => handleMagicBrush(section.id, 'rephrase')}
                        disabled={isMagicBrushing && activeMagicSectionId === section.id}
                        className="rounded-lg px-2 py-0.5 text-zinc-300 hover:bg-white/10 hover:text-white transition-all disabled:opacity-50"
                        title="Reformuler cette section avec un style percutant et exécutif"
                      >
                        ⚡ Reformuler
                      </button>
                      <button
                        onClick={() => handleMagicBrush(section.id, 'shorten')}
                        disabled={isMagicBrushing && activeMagicSectionId === section.id}
                        className="rounded-lg px-2 py-0.5 text-zinc-300 hover:bg-white/10 hover:text-white transition-all disabled:opacity-50"
                        title="Raccourcir en résumé concis"
                      >
                        📝 Raccourcir
                      </button>
                      <button
                        onClick={() => handleMagicBrush(section.id, 'expand')}
                        disabled={isMagicBrushing && activeMagicSectionId === section.id}
                        className="rounded-lg px-2 py-0.5 text-zinc-300 hover:bg-white/10 hover:text-white transition-all disabled:opacity-50"
                        title="Développer avec plus de détails et d'arguments"
                      >
                        🔍 Développer
                      </button>
                      <button
                        onClick={() => handleMagicBrush(section.id, 'english')}
                        disabled={isMagicBrushing && activeMagicSectionId === section.id}
                        className="rounded-lg px-2 py-0.5 text-zinc-300 hover:bg-white/10 hover:text-white transition-all disabled:opacity-50"
                        title="Traduire en Anglais"
                      >
                        🌐 EN
                      </button>
                    </div>
                  </div>

                  {/* Section Markdown */}
                  <div className="prose prose-invert prose-sm max-w-none text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    <MarkdownRenderer content={section.contentMarkdown} />
                  </div>

                  {/* Pros & Cons if present */}
                  {section.prosCons && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-2">
                        <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          <span>✓</span>
                          <span>Avantages & Leviers</span>
                        </div>
                        <ul className="space-y-1 text-xs text-zinc-300">
                          {section.prosCons.pros.map((p, pIdx) => (
                            <li key={pIdx} className="flex items-start gap-1.5">
                              <span className="text-emerald-400 font-bold">•</span>
                              <span>{p}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5 space-y-2">
                        <div className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                          <span>⚠️</span>
                          <span>Risques & Points de Vigilance</span>
                        </div>
                        <ul className="space-y-1 text-xs text-zinc-300">
                          {section.prosCons.cons.map((c, cIdx) => (
                            <li key={cIdx} className="flex items-start gap-1.5">
                              <span className="text-rose-400 font-bold">•</span>
                              <span>{c}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  {/* Action items checklist */}
                  {section.actionItems && section.actionItems.length > 0 && (
                    <div className="rounded-xl border border-violet-500/20 bg-violet-500/5 p-3.5 space-y-2">
                      <div className="text-xs font-bold text-violet-300">
                        ⚡ Plan d'Action Recommandé
                      </div>
                      <div className="space-y-1.5">
                        {section.actionItems.map((item, aIdx) => (
                          <div
                            key={aIdx}
                            className="flex items-center gap-2 text-xs text-zinc-200"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="border-t border-white/10 pt-4 flex items-center justify-between text-[11px] text-zinc-500">
              <span>Cockpit Multi-IA Pro — GenSpark SparkPages Engine</span>
              <span>Édition Officielle</span>
            </div>
          </div>
        </div>
      </div>

      {/* Social Media Export Modal */}
      <AnimatePresence>
        {showSocialModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-pink-500/30 bg-[#0d0e17] p-6 shadow-2xl space-y-6"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-pink-500 to-violet-600 p-0.5">
                    <Share2 className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Export Social Media GenSpark (LinkedIn & Instagram)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Génération automatique de posts viraux et carrousels prêts à publier
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowSocialModal(false)}
                  className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isGeneratingSocial ? (
                <div className="py-12 text-center space-y-4">
                  <RefreshCw className="h-8 w-8 animate-spin text-pink-400 mx-auto" />
                  <p className="text-sm font-semibold text-zinc-200">
                    Génération des posts LinkedIn & carrousels Instagram en cours...
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* LinkedIn Post Column */}
                  <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                        <Share2 className="h-4 w-4" /> Post LinkedIn Professional
                      </span>
                      {linkedinPost && (
                        <button
                          onClick={() => {
                            const fullText = linkedinPost.fullPost || `${linkedinPost.hook}\n\n${linkedinPost.body}\n\n🎯 ${linkedinPost.callToAction}\n\n${linkedinPost.hashtags.join(' ')}`;
                            navigator.clipboard.writeText(fullText);
                            setCopiedSocialPost(true);
                            setTimeout(() => setCopiedSocialPost(false), 2000);
                          }}
                          className="flex items-center gap-1 rounded-lg bg-blue-600/30 border border-blue-500/40 px-2.5 py-1 text-[11px] font-semibold text-blue-200 hover:bg-blue-600/50 transition-all"
                        >
                          {copiedSocialPost ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          <span>{copiedSocialPost ? 'Copié !' : 'Copier Tout'}</span>
                        </button>
                      )}
                    </div>

                    {linkedinPost && (
                      <div className="space-y-3 text-xs text-zinc-200 bg-black/40 p-4 rounded-xl border border-white/5 font-sans leading-relaxed whitespace-pre-wrap">
                        <p className="font-bold text-white text-sm">{linkedinPost.hook}</p>
                        <p>{linkedinPost.body}</p>
                        <p className="font-semibold text-cyan-300">🎯 {linkedinPost.callToAction}</p>
                        <p className="text-blue-400 font-mono text-[11px]">
                          {linkedinPost.hashtags.join(' ')}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Instagram Carousel Column */}
                  <div className="rounded-xl border border-pink-500/30 bg-pink-950/20 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-pink-400 flex items-center gap-1.5">
                        <Layers className="h-4 w-4" /> Carrousel Instagram ({instaCarousel?.slides.length || 0} Slides)
                      </span>
                    </div>

                    {instaCarousel && (
                      <div className="space-y-3 overflow-y-auto max-h-[350px] pr-1">
                        {instaCarousel.slides.map((slide, sIdx) => (
                          <div
                            key={sIdx}
                            className="rounded-xl border border-pink-500/20 bg-gradient-to-br from-pink-950/40 to-violet-950/40 p-3.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono font-bold text-pink-300">
                              <span>SLIDE #{slide.slideNumber}</span>
                            </div>
                            <h4 className="text-xs font-bold text-white">{slide.title}</h4>
                            <p className="text-[11px] text-zinc-300 leading-snug">{slide.content}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Brand Kit Modal */}
      <BrandKitModal
        isOpen={showBrandKitModal}
        onClose={() => setShowBrandKitModal(false)}
      />

      {/* Podcast Studio Audio Modal */}
      <PodcastStudioModal
        isOpen={showPodcastModal}
        onClose={() => setShowPodcastModal(false)}
        documentTitle={page.title}
        documentContent={page.sections.map((s) => `${s.title}: ${s.contentMarkdown}`).join('\n\n')}
      />
    </div>
  );
};
