import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Send,
  RefreshCw,
  Download,
  Code,
  Eye,
  History,
  Copy,
  Check,
  ExternalLink,
  Layers,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ArrowRight,
  Maximize2,
  Minimize2,
  Zap,
  Shield,
  Palette,
  Terminal,
  RotateCcw,
  Bot,
  BrainCircuit,
  Sliders,
  FolderSearch,
  FileText,
  PanelLeftClose,
  PanelLeft,
  Globe,
  MousePointerClick,
  Layout,
  Layers as LayersIcon,
  FileArchive,
  Columns,
  Crosshair,
  Target,
  X,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import {
  WebProjectFile,
  WebChatMessage,
  WebProjectRevision,
  AgentTaskStep,
  SpecializedAgentRole,
} from './webStudioTypes';
import { VisualSelection } from '../../lib/visualInspectorTypes';
import { executeMultiAgentWebWorkflow } from './webStudioAgentOrchestrator';
import { GoogleStudioLivePreview } from './GoogleStudioLivePreview';
import { WebProjectCodeEditor } from './WebProjectCodeEditor';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';
import { WebUniversalExportModal } from './WebUniversalExportModal';
import { WebZipImportModal } from './WebZipImportModal';
import { ZipAnalysisResult } from './zipProjectAnalyzer';
import { TEMPLATE_PRESETS } from './webTemplatesData';
import { WebCloneInspectionResult } from '../../types/webClone';
import { generateCompleteProjectFiles } from '../../lib/webCloneGenerator';

interface WebLiveSandboxChatProps {
  files: WebProjectFile[];
  onFilesChange: (files: WebProjectFile[]) => void;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  apiKeys?: ApiKeyRecord[];
  onOpenAuditor?: () => void;
  onOpenCloner?: () => void;
  onOpenBuilder?: () => void;
  onOpenPremiumGenerator?: () => void;
}

const QUICK_PROMPT_PILLS = [
  {
    label: '🌙 Mode Sombre / Clair',
    prompt: 'Ajoute un sélecteur moderne Dark / Light mode fonctionnel avec transition fluide et persistance locale.',
  },
  {
    label: '📱 Optimiser Mobile',
    prompt: 'Optimise le responsive design pour smartphone (menu burger moderne, padding adaptés, typographie fluide).',
  },
  {
    label: '💳 Section Tarifs 3 Paliers',
    prompt: 'Ajoute une section Tarifs moderne avec 3 cartes (Starter, Pro, Entreprise) et un toggle Mensuel / Annuel interactif.',
  },
  {
    label: '✉️ Formulaire Contact + Toast',
    prompt: 'Ajoute un formulaire de contact élégant avec validation des champs en direct et notification toast de succès.',
  },
  {
    label: '⭐ Témoignages & Avis 5 Étoiles',
    prompt: 'Ajoute un carrousel ou une grille de témoignages clients avec photos avatars et notes 5 étoiles.',
  },
  {
    label: '❓ FAQ Dépliable Interactive',
    prompt: 'Ajoute une section FAQ interactive avec accordéons dépliables animés en JavaScript pur.',
  },
  {
    label: '🔍 Audit SEO & OpenGraph',
    prompt: 'Optimise toutes les balises SEO (meta description, OpenGraph, Twitter Cards, Schema.org JSON-LD).',
  },
  {
    label: '✨ Effet Glassmorphism & Flou',
    prompt: 'Applique un style Glassmorphism moderne (flou d’arrière-plan, bordures subtiles lumineuses, dégradés).',
  },
];

export const WebLiveSandboxChat: React.FC<WebLiveSandboxChatProps> = ({
  files,
  onFilesChange,
  projectName = 'Mon Projet Web',
  onProjectNameChange,
  apiKeys = [],
  onOpenAuditor,
  onOpenCloner,
  onOpenBuilder,
  onOpenPremiumGenerator,
}) => {
  const [activeTab, setActiveTab] = useState<'split' | 'preview' | 'code' | 'history'>('split');
  const [selectedFilePath, setSelectedFilePath] = useState<string>(() => files[0]?.path || 'index.html');
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isZipImportModalOpen, setIsZipImportModalOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-3.5-flash-lite');
  const [activeRoleMode, setActiveRoleMode] = useState<'moa_full' | SpecializedAgentRole>('moa_full');
  const [isChatCollapsed, setIsChatCollapsed] = useState(false);

  const handleZipProjectLoaded = (newFiles: WebProjectFile[], newProjectName: string, analysis: ZipAnalysisResult) => {
    onFilesChange(newFiles);
    if (onProjectNameChange) {
      onProjectNameChange(newProjectName);
    }
    setSelectedFilePath(newFiles[0]?.path || 'index.html');
    setActiveTab('split');

    // Add revision
    const importRev: WebProjectRevision = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: Date.now(),
      prompt: `Importation ZIP : ${newProjectName} (${analysis.typeLabel})`,
      model: 'Analyseur ZIP',
      files: JSON.parse(JSON.stringify(newFiles)),
      summary: analysis.summary,
    };
    setRevisions((prev) => [importRev, ...prev]);

    // Add assistant message
    const welcomeMsg: WebChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'assistant',
      content: `📦 **Projet ZIP Importé & Reconstitué avec Succès !**\n\n- **Nom du projet :** **${newProjectName}**\n- **Architecture détectée :** \`${analysis.typeLabel}\`\n- **Fichiers décompressés :** **${analysis.stats.totalFiles} fichiers** (${(analysis.stats.totalSize / 1024).toFixed(1)} Ko)\n- **Diagnostic :** ${analysis.reproductionNotes}\n\n✨ **Vous pouvez dès maintenant :**\n1. **Demander des modifications** en direct au Chat MOA (*"Change le titre"*, *"Ajoute une grille de prix"*, *"Passe en palette sombre"*).\n2. **Inspecter & modifier le code source** dans l'onglet **Éditeur de Code** (HTML, CSS, PHP WordPress, composants React, etc.).\n3. **Exporter votre site pour n'importe quel hébergeur** via **Exporter Multi-Formats** (prêt pour Hostinger / cPanel, Thème WordPress 6+ ou Serveur Node.js).`,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, welcomeMsg]);
  };

  // Omni-Bar Direct Prompt / URL Input
  const [omniInput, setOmniInput] = useState('');
  const isUrlInput = Boolean(
    omniInput.trim().match(/^https?:\/\//i) ||
    omniInput.trim().match(/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/i) ||
    omniInput.toLowerCase().startsWith('www.')
  );

  // Multi-Agent Execution State
  const [liveAgentSteps, setLiveAgentSteps] = useState<AgentTaskStep[]>([]);
  const [currentAiStatus, setCurrentAiStatus] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);

  // Chat State
  const [chatMessages, setChatMessages] = useState<WebChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `👋 Bienvenue dans l'**Usine Web & Studio Google AI** !\n\nJe suis votre **MOA (Directeur de Projet & Architecte)**. J'orchestre une équipe d'agents experts (**UI/UX Designer, Développeur Frontend, Architecte Sécurité/Python et Auditeur QA/SEO**) pour concevoir, modifier et perfectionner votre site web en direct.\n\nDemandez n'importe quelle modification en langage naturel (ex: *"Ajoute un mode sombre"*, *"Intègre une section Tarifs"*) ou collez directement une **URL** pour la cloner fidèlement.`,
      timestamp: Date.now(),
    },
  ]);
  const [inputPrompt, setInputPrompt] = useState('');

  // Visual Inspector & Live Targeted Edit State
  const [isInspectorActive, setIsInspectorActive] = useState<boolean>(false);
  const [activeVisualSelection, setActiveVisualSelection] = useState<VisualSelection | null>(null);

  // Invalidate visual selection whenever project files change (prevents cross-revision mismatch)
  useEffect(() => {
    setActiveVisualSelection(null);
  }, [files]);

  // Revisions
  const [revisions, setRevisions] = useState<WebProjectRevision[]>([
    {
      id: 'initial',
      timestamp: Date.now(),
      prompt: 'Version initiale',
      model: 'System Starter',
      files: JSON.parse(JSON.stringify(files)),
      summary: 'Projet initial chargé dans le studio',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Scroll to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, liveAgentSteps, isProcessing]);

  // Keep selected file in sync
  useEffect(() => {
    if (!files.some((f) => f.path === selectedFilePath) && files.length > 0) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath]);

  // In-Chat 5-Pillar Security, SEO, RGAA & Code Audit
  const handleRunAuditInChat = () => {
    if (isProcessing) return;
    let criticalCount = 0;
    let warningCount = 0;
    const issuesFound: string[] = [];

    files.forEach((f) => {
      // Check exposed secret keys
      if (f.content.includes('sk-') || f.content.includes('AIzaSy') || f.content.includes('ghp_') || f.content.includes('AKIA')) {
        criticalCount++;
        issuesFound.push(`🔐 Clé API secrète exposée dans \`${f.path}\``);
      }
      // Check tabnabbing vulnerability
      if (f.content.includes('target="_blank"') && !f.content.includes('rel="noopener')) {
        criticalCount++;
        issuesFound.push(`⚠️ Vulnérabilité Tabnabbing (\`target="_blank"\` sans rel="noopener") dans \`${f.path}\``);
      }
      // Check viewport
      if (f.path.endsWith('.html') && !f.content.includes('<meta name="viewport"')) {
        criticalCount++;
        issuesFound.push(`📱 Balise viewport responsive manquante dans \`${f.path}\``);
      }
      // Check img alt
      if (f.content.includes('<img') && !f.content.includes('alt=')) {
        warningCount++;
        issuesFound.push(`♿ Image sans attribut alt (Accessibilité RGAA / SEO) dans \`${f.path}\``);
      }
    });

    const score = Math.max(25, 100 - criticalCount * 20 - warningCount * 5);

    const auditMsg: WebChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'assistant',
      content: `🛡️ **Rapport d'Audit Sécurité & Qualité de Code :**\n\n- **Score Global :** **${score}/100**\n- **Fichiers analysés :** ${files.length}\n- **Diagnostic :** **${criticalCount} anomalie(s) critique(s)**, **${warningCount} avertissement(s)**\n\n${
        issuesFound.length > 0
          ? issuesFound.map((i) => `• ${i}`).join('\n')
          : '✅ Aucune faille de sécurité majeure détectée ! Votre code est propre et conforme.'
      }\n\n💡 **Vous avez le code à disposition et la visu en temps réel côte à côte !** Vous pouvez modifier manuellement chaque ligne dans l'éditeur de code ou demander au MOA de tout corriger automatiquement.`,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, auditMsg]);
    setActiveTab('split');
  };

  // High-Fidelity URL Cloning Execution
  const handleDirectClone = async (targetUrl: string, customPrompt?: string) => {
    if (isProcessing) return;
    setIsProcessing(true);
    setLiveAgentSteps([]);
    setActiveTab('split');
    setCurrentAiStatus(`🌐 Connexion & Extraction du site : ${targetUrl}...`);

    const userMsg: WebChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'user',
      content: customPrompt ? `Cloner ${targetUrl} et adapter : ${customPrompt}` : `Cloner le site web ${targetUrl}`,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, userMsg]);

    try {
      setCurrentAiStatus(`🎨 Analyse du code source, du style et de l'archétype...`);
      const res = await fetch('/api/web-clone/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Échec de connexion à l'URL (Statut ${res.status})`);
      }

      const data: WebCloneInspectionResult = await res.json();
      const detectedArch = data.extractedContent?.archetype || 'saas';
      setCurrentAiStatus(`⚡ Génération du code source haute fidélité (${detectedArch})...`);

      const generated = generateCompleteProjectFiles(data, {
        targetStack: 'html_tailwind',
        targetTheme: data.designSystem?.hasDarkMode ? 'dark_oled' : 'auto',
        includeSections: {
          navbar: true,
          hero: true,
          bentoFeatures: true,
          pricing: detectedArch === 'saas',
          testimonials: true,
          faq: true,
          footer: true,
          interactiveCart: detectedArch === 'ecommerce',
        },
        enableAnimations: true,
        dmcaSafeContent: true,
        customPrompt,
      });

      const finalProjectFiles: WebProjectFile[] = Object.entries(generated.files).map(([path, content]) => ({
        path,
        content,
        size: new Blob([content]).size,
        isModified: true,
      }));

      onFilesChange(finalProjectFiles);

      const siteTitle = typeof data.title === 'string' && data.title.trim() ? data.title : 'Site Web';
      onProjectNameChange?.(`Clone : ${siteTitle}`);

      const newRev: WebProjectRevision = {
        id: Math.random().toString(36).substring(2, 9),
        timestamp: Date.now(),
        prompt: `Clone de ${targetUrl}`,
        model: 'Rétro-Ingénierie & MOA',
        files: JSON.parse(JSON.stringify(finalProjectFiles)),
        summary: `Clonage haute fidélité de ${targetUrl} (Archétype: ${detectedArch})`,
      };
      setRevisions((prev) => [newRev, ...prev]);

      const paletteList = (data.designSystem?.palette || [])
        .map((p) => p.hex)
        .filter(Boolean)
        .slice(0, 4);

      const assistantMsg: WebChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'assistant',
        content: `🎯 **Site cloné avec succès : ${siteTitle}**\n\n- **URL Source :** \`${targetUrl}\`\n- **Archétype identifié :** \`${detectedArch.toUpperCase()}\`\n- **Typographie :** ${data.designSystem?.typography?.primaryFont || 'Plus Jakarta Sans'}\n- **Palette extraite :** ${paletteList.length > 0 ? paletteList.join(', ') : '#6366f1, #0f172a'}\n\n✨ Le site est maintenant **affiché en direct dans la fenêtre de visualisation**. Vous pouvez tester les liens, le mode sombre, le menu responsive et me demander n'importe quelle personnalisation dans ce chat !`,
        timestamp: Date.now(),
        modifiedFiles: Object.keys(generated.files),
      };
      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      console.error('Erreur clonage direct:', err);
      const errorMsg: WebChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'assistant',
        content: `❌ **Échec du clonage :** ${err?.message || 'Impossible d\'extraire ce site'}.\n\nVérifiez que le lien est bien accessible publiquement (ex: \`https://stripe.com\`, \`https://linear.app\`).`,
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsProcessing(false);
      setCurrentAiStatus('');
    }
  };

  // Instant Template Loader
  const handleLoadTemplate = (presetId: string) => {
    if (isProcessing) return;
    const tpl = TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!tpl) return;

    onFilesChange(tpl.defaultFiles);
    setActiveTab('preview');
    onProjectNameChange?.(tpl.title);

    const newRev: WebProjectRevision = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: Date.now(),
      prompt: `Template : ${tpl.title}`,
      model: 'Template Engine',
      files: JSON.parse(JSON.stringify(tpl.defaultFiles)),
      summary: tpl.description,
    };
    setRevisions((prev) => [newRev, ...prev]);

    const assistantMsg: WebChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'assistant',
      content: `✨ **Template activé : ${tpl.title}** (${tpl.badge})\n\n${tpl.description}\n\n👉 Le site est affiché dans la fenêtre de droite. Que souhaitez-vous modifier ou ajouter ?`,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, assistantMsg]);
  };

  // Omni-Bar Submit handler
  const handleOmniSubmit = () => {
    const trimmed = omniInput.trim();
    if (!trimmed || isProcessing) return;

    if (isUrlInput) {
      const formattedUrl = trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
      handleDirectClone(formattedUrl);
    } else {
      handleSendMessage(trimmed);
    }
    setOmniInput('');
  };

  // Handle send message with Multi-Agent MOA execution
  const handleSendMessage = async (promptToSend?: string) => {
    const text = (promptToSend || inputPrompt).trim();
    if (!text || isProcessing) return;

    setInputPrompt('');

    // Check if the prompt is or contains an URL
    const urlMatch = text.match(/(https?:\/\/[^\s]+)/i);
    const domainMatch = !urlMatch && text.match(/^([a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/[^\s]*)?)$/i);

    if (urlMatch) {
      const url = urlMatch[1];
      const remainder = text.replace(urlMatch[0], '').replace(/^cloner?\s*/i, '').trim();
      await handleDirectClone(url, remainder || undefined);
      return;
    } else if (domainMatch) {
      await handleDirectClone(`https://${domainMatch[1]}`);
      return;
    }

    const currentTargetSelection = activeVisualSelection;

    const userMsg: WebChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      role: 'user',
      content: currentTargetSelection
        ? `🎯 [Cible : <${currentTargetSelection.tagName}>] ${text}`
        : text,
      timestamp: Date.now(),
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setIsProcessing(true);
    setLiveAgentSteps([]);
    setCurrentAiStatus(
      currentTargetSelection
        ? `🎯 MOA : Cadrage de l'édition ciblée sur <${currentTargetSelection.tagName}>...`
        : '👑 Initialisation du MOA et cadrage du projet...'
    );

    try {
      const result = await executeMultiAgentWebWorkflow({
        userInstruction: text,
        currentFiles: files,
        selectedModel,
        apiKeys,
        activeRoleMode,
        targetSelection: currentTargetSelection,
        onStepUpdate: (steps, statusMsg) => {
          setLiveAgentSteps(steps);
          setCurrentAiStatus(statusMsg);
        },
      });

      // Update project files
      onFilesChange(result.updatedFiles);

      // Reset selection after successful edit
      setActiveVisualSelection(null);

      // Save revision
      const newRev: WebProjectRevision = {
        id: Math.random().toString(36).substring(2, 9),
        timestamp: Date.now(),
        prompt: currentTargetSelection
          ? `🎯 [<${currentTargetSelection.tagName}>] ${text}`
          : text,
        model: result.modelUsed,
        files: JSON.parse(JSON.stringify(result.updatedFiles)),
        summary: result.summary,
        tokensUsed: result.tokensUsed,
      };
      setRevisions((prev) => [newRev, ...prev]);

      // Add assistant response
      const assistantMsg: WebChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'assistant',
        content: result.summary,
        timestamp: Date.now(),
        modelUsed: result.modelUsed,
        modifiedFiles: result.modifiedFilePaths,
        tokens: result.tokensUsed,
        agentSteps: result.steps,
        moaPlan: result.moaPlan,
      };

      setChatMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      console.error('Erreur multi-agents:', err);
      const errorMsg: WebChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'assistant',
        content: `❌ **Erreur d'orchestration :** ${err?.message || 'Une erreur est survenue lors de l\'exécution des agents.'}`,
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsProcessing(false);
      setLiveAgentSteps([]);
      setCurrentAiStatus('');
    }
  };

  // Restore revision
  const handleRestoreRevision = (rev: WebProjectRevision) => {
    if (confirm(`Restaurer le projet à l'état "${rev.prompt}" ?`)) {
      onFilesChange(rev.files);
      const restoreMsg: WebChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        role: 'assistant',
        content: `🔄 **Restauration effectuée** : Le projet a été rétabli à la révision du ${new Date(rev.timestamp).toLocaleTimeString()} ("${rev.prompt}").`,
        timestamp: Date.now(),
      };
      setChatMessages((prev) => [...prev, restoreMsg]);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#080a14] overflow-hidden">
      {/* Top Universal Toolbar */}
      <div className="flex flex-wrap items-center justify-between px-4 py-2.5 bg-[#0d101c] border-b border-white/10 shrink-0 gap-3">
        {/* Left: Project Info & Mode Selector */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white text-sm truncate max-w-xs sm:max-w-md">
              {projectName}
            </span>
            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              {files.length} fichiers
            </span>
          </div>

          {/* MOA Role Mode Toggle */}
          <div className="hidden lg:flex items-center gap-1.5 pl-3 border-l border-white/10">
            <span className="text-[11px] text-zinc-500 font-semibold">Mode d'action :</span>
            <select
              value={activeRoleMode}
              onChange={(e) => setActiveRoleMode(e.target.value as any)}
              className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-xs text-amber-200 focus:outline-none focus:border-amber-500/50"
            >
              <option value="moa_full">👑 Équipe Multi-Agents MOA (Complet)</option>
              <option value="ui_designer">🎨 Agent UI/UX & Tailwind</option>
              <option value="frontend_dev">⚡ Agent Frontend & JS/React</option>
              <option value="backend_security">🛡️ Agent Backend & Sécurité / Python</option>
              <option value="qa_auditor">🧪 Agent QA & Audit SEO</option>
            </select>
          </div>
        </div>

        {/* Center/Right: View Switcher Tabs (Preview / Code / History) */}
        <div className="flex items-center gap-2">
          {/* Chat Toggle Button for Maximized Preview */}
          <button
            onClick={() => setIsChatCollapsed(!isChatCollapsed)}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              isChatCollapsed
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 hover:bg-amber-500/30 shadow-md shadow-amber-500/10'
                : 'bg-white/5 border-white/10 text-zinc-300 hover:text-white hover:bg-white/10'
            }`}
            title={isChatCollapsed ? "Afficher le panneau Chat & MOA" : "Agrandir l'Aperçu (Masquer le Chat)"}
          >
            {isChatCollapsed ? <PanelLeft className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">{isChatCollapsed ? 'Afficher Chat MOA' : 'Agrandir Aperçu'}</span>
          </button>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 overflow-x-auto scrollbar-none">
            <button
              onClick={() => setActiveTab('split')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'split'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-md font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Affichage partagé côte à côte (Chat + Rendu)"
            >
              <Columns className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Côte à côte (Split)</span>
              <span className="sm:hidden">Split</span>
            </button>

            <button
              onClick={() => setActiveTab('preview')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'preview'
                  ? 'bg-amber-500 text-black shadow-md font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Aperçu interactif plein écran"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Aperçu Live</span>
              <span className="sm:hidden">Aperçu</span>
            </button>

            <button
              onClick={() => setActiveTab('code')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'code'
                  ? 'bg-amber-500 text-black shadow-md font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Éditeur de code source avec coloration syntaxique"
            >
              <Code className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Éditeur de Code</span>
              <span className="sm:hidden">Code</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'history'
                  ? 'bg-amber-500 text-black shadow-md font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Historique des révisions et retour arrière (Undo)"
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Historique ({revisions.length})</span>
              <span className="sm:hidden">Hist. ({revisions.length})</span>
            </button>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              onClick={() => setIsZipImportModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/40 text-blue-300 hover:bg-blue-500/25 text-xs font-bold transition-all shadow-md cursor-pointer whitespace-nowrap"
              title="Importer un fichier ZIP (WordPress, Node.js, Hostinger, HTML) pour l'analyser, le reproduire et le modifier"
            >
              <FileArchive className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Importer / Analyser ZIP</span>
              <span className="md:hidden">Import ZIP</span>
            </button>

            <button
              onClick={() => setIsExportModalOpen(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black text-xs font-bold hover:scale-105 transition-all shadow-md shadow-amber-500/20 cursor-pointer whitespace-nowrap"
              title="Exporter le projet en ZIP compatible Hostinger, Thème WordPress, Serveur Node.js, Single-HTML..."
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden md:inline">Exporter Multi-Formats</span>
              <span className="md:hidden">Exporter</span>
            </button>
          </div>
        </div>
      </div>

      {/* Omni-Bar Studio Build: Prompt IA ou Clonage Réel de Site */}
      <div className="bg-[#0b0e1a] border-b border-white/10 px-4 py-2.5 shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col gap-2">
          {/* Main Input Row */}
          <div className="flex items-center gap-2 bg-[#121626] border border-white/15 focus-within:border-amber-400/80 rounded-2xl p-1.5 shadow-lg shadow-black/40 transition-all">
            <div className="pl-2.5 flex items-center gap-1.5 shrink-0">
              {isUrlInput ? (
                <Globe className="h-4 w-4 text-cyan-400 animate-pulse" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-400" />
              )}
            </div>

            <input
              type="text"
              value={omniInput}
              onChange={(e) => setOmniInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleOmniSubmit();
                }
              }}
              placeholder="Collez une URL à cloner (ex: https://stripe.com) OU décrivez le site à créer..."
              className="flex-1 bg-transparent border-none text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none px-2"
              disabled={isProcessing}
            />

            {omniInput.trim() && (
              <button
                onClick={() => setOmniInput('')}
                className="text-zinc-500 hover:text-white text-xs px-2 cursor-pointer"
                title="Effacer"
              >
                &times;
              </button>
            )}

            <button
              onClick={handleOmniSubmit}
              disabled={!omniInput.trim() || isProcessing}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                isUrlInput
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-black hover:scale-105 shadow-cyan-500/25'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 text-black hover:scale-105 shadow-amber-500/25'
              }`}
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>En cours...</span>
                </>
              ) : isUrlInput ? (
                <>
                  <Globe className="h-3.5 w-3.5" />
                  <span>Cloner &amp; Afficher</span>
                </>
              ) : (
                <>
                  <Zap className="h-3.5 w-3.5" />
                  <span>Construire &amp; Afficher</span>
                </>
              )}
            </button>
          </div>

          {/* Quick 1-Click Templates & Suggestions */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-zinc-400 font-semibold">⚡ Templates &amp; Modules :</span>
              {onOpenPremiumGenerator && (
                <button
                  onClick={onOpenPremiumGenerator}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 border border-amber-500/40 text-amber-300 hover:text-white transition-all flex items-center gap-1 cursor-pointer font-bold shadow-sm"
                  title="Générateur de Site Web Premium (React/Tailwind avec Stripe, Calendly & Contact)"
                >
                  <Sparkles className="h-3 w-3 text-amber-400" />
                  <span>✨ Site Premium React</span>
                </button>
              )}
              <button
                onClick={() => handleLoadTemplate('minimal_studio')}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-amber-200 hover:text-white transition-all flex items-center gap-1 cursor-pointer"
                title="Design suisse minimaliste, haute typographie, espaces épurés"
              >
                <span>🌿 Simple &amp; Épuré</span>
              </button>
              <button
                onClick={() => handleLoadTemplate('kinetic_interactive')}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-cyan-200 hover:text-white transition-all flex items-center gap-1 cursor-pointer"
                title="Boutons magnétiques, halos spotlight et effets 3D au passage de la souris"
              >
                <span>⚡ Effets Souris &amp; Spotlight</span>
              </button>
              <button
                onClick={() => handleLoadTemplate('cyber_webgl')}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-purple-200 hover:text-white transition-all flex items-center gap-1 cursor-pointer"
                title="Three.js 3D WebGL, shaders temps réel et interface futuriste"
              >
                <span>🔮 3D WebGL Futuriste</span>
              </button>
            </div>

            <div className="hidden lg:flex items-center gap-1.5 text-zinc-500">
              <span className="text-zinc-400">Liens de test :</span>
              <button
                onClick={() => {
                  setOmniInput('https://stripe.com');
                  handleDirectClone('https://stripe.com');
                }}
                className="hover:text-amber-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                Stripe
              </button>
              <span>•</span>
              <button
                onClick={() => {
                  setOmniInput('https://linear.app');
                  handleDirectClone('https://linear.app');
                }}
                className="hover:text-amber-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                Linear
              </button>
              <span>•</span>
              <button
                onClick={() => {
                  setOmniInput('https://ambroisie-paris.com');
                  handleDirectClone('https://ambroisie-paris.com');
                }}
                className="hover:text-amber-300 underline underline-offset-2 transition-colors cursor-pointer"
              >
                L'Ambroisie
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Layout: Left Chat + Right Studio Canvas */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden relative">
        {/* Left Pane: Collapsed Dock OR Full Interactive MOA Chat */}
        {isChatCollapsed ? (
          <div className="hidden md:flex flex-col items-center py-3 px-1.5 bg-[#0b0e18] border-r border-white/10 shrink-0 gap-3 w-12 z-20">
            <button
              onClick={() => setIsChatCollapsed(false)}
              className="h-8 w-8 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 flex items-center justify-center text-amber-300 transition-all shadow-md hover:scale-110 cursor-pointer"
              title="Déplier le Chat MOA"
            >
              👑
            </button>
            <div className="flex-1 flex flex-col items-center justify-center">
              <span
                onClick={() => setIsChatCollapsed(false)}
                className="text-[11px] font-bold text-zinc-400 [writing-mode:vertical-lr] rotate-180 cursor-pointer hover:text-amber-300 transition-colors tracking-widest uppercase py-2"
              >
                Chat MOA &amp; Agents
              </span>
            </div>
            <button
              onClick={() => setIsChatCollapsed(false)}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Ouvrir le Chat"
            >
              <PanelLeft className="h-4 w-4 text-amber-400" />
            </button>
          </div>
        ) : (
          <div className="w-full md:w-[350px] lg:w-[390px] xl:w-[430px] border-r border-white/10 flex flex-col bg-[#0b0e18] shrink-0">
            {/* Chat Header */}
            <div className="p-3 border-b border-white/10 flex items-center justify-between bg-[#0e111d]">
              <div className="flex items-center gap-2">
                <div className="h-6 w-6 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 text-xs font-black">
                  👑
                </div>
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  MOA &amp; Équipe d'Agents IA
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="bg-white/5 border border-white/10 rounded-lg px-2 py-0.5 text-[11px] text-zinc-300 focus:outline-none"
                >
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash</option>
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
                  <option value="openrouter/qwen/qwen3.8-27b:free">Qwen 3.8 (Gratuit)</option>
                  <option value="openrouter/deepseek/deepseek-chat:free">DeepSeek Chat (Gratuit)</option>
                </select>

                <button
                  onClick={() => setIsChatCollapsed(true)}
                  className="hidden md:flex p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                  title="Masquer le panneau Chat pour agrandir l'Aperçu"
                >
                  <PanelLeftClose className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

          {/* Chat Messages List */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black font-medium shadow-md'
                      : 'bg-[#141726] border border-white/10 text-zinc-200 shadow-sm'
                  }`}
                >
                  {/* MOA Plan Card if present */}
                  {msg.moaPlan && (
                    <div className="mb-3 p-2.5 rounded-xl bg-black/40 border border-amber-500/30 text-[11px] space-y-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-amber-300">
                        <span>👑 Plan Stratégique du MOA</span>
                      </div>
                      <p className="text-zinc-300">{msg.moaPlan.goal}</p>
                      <div className="pt-1.5 border-t border-white/10 space-y-1">
                        {msg.moaPlan.tasks.map((t, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 text-zinc-400">
                            <span className="text-amber-400">⚡ {t.agent} :</span>
                            <span>{t.action}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Message Content */}
                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {/* Modified files pills */}
                  {msg.modifiedFiles && msg.modifiedFiles.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-zinc-400 font-semibold">Fichiers modifiés :</span>
                      {msg.modifiedFiles.map((file) => (
                        <span
                          key={file}
                          className="rounded bg-black/50 border border-white/10 px-1.5 py-0.2 text-[10px] font-mono text-amber-300"
                        >
                          {file}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-1 text-[9px] opacity-60 text-right">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}

            {/* Live Real-time Multi-Agent Progress Box */}
            {isProcessing && (
              <div className="p-3.5 rounded-2xl bg-[#141726] border border-amber-500/40 shadow-lg space-y-2.5 animate-in fade-in">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
                  <span>{currentAiStatus || 'Orchestration Multi-Agents en cours...'}</span>
                </div>

                {liveAgentSteps.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/10">
                    {liveAgentSteps.map((step) => (
                      <div
                        key={step.id}
                        className={`flex items-center justify-between p-2 rounded-lg text-xs ${
                          step.status === 'active'
                            ? 'bg-amber-500/15 border border-amber-500/30 text-amber-200'
                            : step.status === 'completed'
                            ? 'bg-emerald-500/10 text-emerald-300'
                            : 'text-zinc-500 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span>{step.agentEmoji}</span>
                          <span className="font-semibold">{step.taskTitle}</span>
                        </div>
                        {step.status === 'completed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : step.status === 'active' ? (
                          <span className="text-[10px] font-mono text-amber-300 animate-pulse">En cours...</span>
                        ) : (
                          <span className="text-[10px] font-mono">En attente</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* All-in-One Studio Tools Bar */}
          <div className="p-2 border-t border-white/10 bg-[#0a0d18] overflow-x-auto flex items-center gap-1.5 shrink-0 scrollbar-none">
            <span className="text-[10px] font-extrabold uppercase text-amber-400/90 tracking-wider flex items-center gap-1 pl-1 pr-1.5 shrink-0">
              <Sparkles className="h-3 w-3" />
              <span>Outils Studio :</span>
            </span>

            <button
              onClick={() => onOpenPremiumGenerator ? onOpenPremiumGenerator() : handleSendMessage('Génère un squelette de site web premium complet React 19 et Tailwind CSS.')}
              disabled={isProcessing}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500/20 to-orange-500/20 border border-amber-500/40 text-[11px] font-bold text-amber-300 hover:text-white hover:bg-amber-500/30 transition-all disabled:opacity-40 cursor-pointer shadow-sm"
              title="Générateur de site web React 19 & Tailwind avec modules Stripe, Calendly, Contact"
            >
              <Zap className="h-3 w-3 text-amber-400" />
              <span>⚡ Site React 19</span>
            </button>

            <button
              onClick={handleRunAuditInChat}
              disabled={isProcessing}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold text-emerald-300 hover:text-white hover:bg-emerald-500/25 transition-all disabled:opacity-40 cursor-pointer shadow-sm"
              title="Analyser la sécurité, SEO, RGAA et la syntaxe du projet"
            >
              <Shield className="h-3 w-3 text-emerald-400" />
              <span>🛡️ Auditer &amp; Corriger</span>
            </button>

            <button
              onClick={() => handleSendMessage('Ajoute un module de paiement Stripe Checkout avec formulaire de carte bancaire sécurisé, aperçu du total et simulation de paiement réussi.')}
              disabled={isProcessing}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-[11px] font-semibold text-indigo-300 hover:text-white hover:bg-indigo-500/25 transition-all disabled:opacity-40 cursor-pointer"
            >
              <span>💳 + Stripe</span>
            </button>

            <button
              onClick={() => handleSendMessage('Intègre un module de prise de rendez-vous type Calendly avec sélection interactive des créneaux horaires, formulaire et confirmation.')}
              disabled={isProcessing}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-semibold text-cyan-300 hover:text-white hover:bg-cyan-500/25 transition-all disabled:opacity-40 cursor-pointer"
            >
              <span>📅 + Calendly</span>
            </button>

            <button
              onClick={() => handleSendMessage('Ajoute un formulaire de contact élégant avec validation des champs (nom, email, message), protection anti-spam et notification toast de succès.')}
              disabled={isProcessing}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 text-[11px] font-semibold text-purple-300 hover:text-white hover:bg-purple-500/25 transition-all disabled:opacity-40 cursor-pointer"
            >
              <span>✉️ + Contact</span>
            </button>

            <button
              onClick={() => setIsZipImportModalOpen(true)}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-[11px] font-semibold text-blue-300 hover:text-white hover:bg-blue-500/25 transition-all cursor-pointer"
            >
              <FileArchive className="h-3 w-3" />
              <span>📦 ZIP</span>
            </button>

            <button
              onClick={() => setIsExportModalOpen(true)}
              className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1 rounded-lg bg-zinc-800 border border-white/10 text-[11px] font-semibold text-zinc-300 hover:text-white hover:bg-zinc-700 transition-all cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <span>💾 Exporter</span>
            </button>
          </div>

          {/* Quick Prompt Pills Bar */}
          <div className="p-2 border-t border-white/5 bg-[#080a14] overflow-x-auto flex gap-1.5 shrink-0 scrollbar-none">
            {QUICK_PROMPT_PILLS.map((pill, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(pill.prompt)}
                disabled={isProcessing}
                className="whitespace-nowrap px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-zinc-300 hover:text-white transition-all disabled:opacity-40"
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Chat Input Bar */}
          <div className="p-3 border-t border-white/10 bg-[#0e111d]">
            {/* Targeted Visual Selection Target Card */}
            {activeVisualSelection && (
              <div className="mb-2.5 p-2.5 rounded-xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent border border-amber-500/40 shadow-lg flex flex-col gap-2 ring-1 ring-amber-500/20 animate-in fade-in slide-in-from-bottom-2">
                <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-1.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-black text-[10px] font-black uppercase shrink-0">
                      <Crosshair className="h-3 w-3 animate-pulse" />
                      <span>&lt;{activeVisualSelection.tagName}&gt;</span>
                    </span>
                    <span
                      className="text-xs font-bold text-white truncate"
                      title={activeVisualSelection.text ? activeVisualSelection.text : activeVisualSelection.selector}
                    >
                      {activeVisualSelection.text ? `"${activeVisualSelection.text}"` : activeVisualSelection.selector}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveVisualSelection(null)}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 hover:text-white text-[10px] font-semibold transition-all cursor-pointer shrink-0"
                    title="Annuler le ciblage de cet élément"
                  >
                    <X className="h-3 w-3" />
                    <span>Retirer</span>
                  </button>
                </div>

                {/* Source info & Quick action suggestion pills */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]">
                  <div className="flex items-center gap-1.5 text-zinc-400 min-w-0 flex-1">
                    <span className="text-amber-400 font-semibold shrink-0">Fichier résolu :</span>
                    {activeVisualSelection.source ? (
                      <span
                        className="font-mono text-zinc-200 truncate"
                        title={`${activeVisualSelection.source.file} (Ligne ${activeVisualSelection.source.line})`}
                      >
                        {activeVisualSelection.source.file} (Ligne {activeVisualSelection.source.line})
                      </span>
                    ) : (
                      <span className="italic text-zinc-500 truncate">Source non résolue (DOM pur)</span>
                    )}
                  </div>

                  {/* Quick action chips */}
                  <div className="flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setInputPrompt('Descends cet élément légèrement et réduis sa taille uniquement sur mobile.');
                        textareaRef.current?.focus();
                      }}
                      className="px-2 py-0.5 rounded bg-black/40 hover:bg-black/60 border border-white/10 text-[10px] text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      📱 Réduire sur mobile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInputPrompt('Change la couleur et le style de cet élément avec un dégradé doré moderne et contrasté.');
                        textareaRef.current?.focus();
                      }}
                      className="px-2 py-0.5 rounded bg-black/40 hover:bg-black/60 border border-white/10 text-[10px] text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      🎨 Dégradé doré
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="relative flex items-end gap-2"
            >
              <textarea
                ref={textareaRef}
                rows={2}
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                disabled={isProcessing}
                placeholder="Décrivez votre modification au MOA (ex: Ajoute une bannière promotionnelle)..."
                className="w-full rounded-xl bg-black/40 border border-white/15 p-2.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 resize-none leading-relaxed"
              />

              <button
                type="submit"
                disabled={!inputPrompt.trim() || isProcessing}
                className="h-10 w-10 shrink-0 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-black font-bold hover:scale-105 transition-all shadow-md shadow-amber-500/20 disabled:opacity-40"
              >
                {isProcessing ? (
                  <RefreshCw className="h-4 w-4 animate-spin text-black" />
                ) : (
                  <Send className="h-4 w-4 text-black" />
                )}
              </button>
            </form>
          </div>
        </div>
      )}

        {/* Right Pane: Google Studio Canvas (Live Preview / Code Editor / History / Split) */}
        <div
          className={`flex-1 min-w-0 flex flex-col ${
            activeTab === 'preview' ? 'p-0' : 'p-2 sm:p-3'
          } overflow-hidden bg-[#070912]`}
        >
          {activeTab === 'split' && (
            <div className="flex-1 min-h-0 flex flex-col xl:flex-row overflow-hidden gap-2.5 h-full p-2">
              {/* Left Side: Code Editor with Syntax Highlighting */}
              <div className="w-full xl:w-1/2 h-1/2 xl:h-full min-h-0 flex flex-col rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
                <SyntaxCodeEditor
                  files={files}
                  onFilesChange={onFilesChange}
                  selectedFilePath={selectedFilePath}
                  onSelectFilePath={setSelectedFilePath}
                  hideSidebar={false}
                />
              </div>

              {/* Right Side: Real-Time Live Visualizer */}
              <div className="w-full xl:w-1/2 h-1/2 xl:h-full min-h-0 flex flex-col rounded-2xl overflow-hidden border border-white/10 shadow-2xl bg-[#080a12]">
                <GoogleStudioLivePreview
                  files={files}
                  projectName={projectName}
                  isInspectorActive={isInspectorActive}
                  onToggleInspector={setIsInspectorActive}
                  selectedElement={activeVisualSelection}
                  onSelectElement={setActiveVisualSelection}
                  onRequestEditInChat={(prompt) => {
                    setInputPrompt(prompt);
                    textareaRef.current?.focus();
                  }}
                  onRefresh={() => {}}
                />
              </div>
            </div>
          )}

          {activeTab === 'preview' && (
            <GoogleStudioLivePreview
              files={files}
              projectName={projectName}
              isInspectorActive={isInspectorActive}
              onToggleInspector={setIsInspectorActive}
              selectedElement={activeVisualSelection}
              onSelectElement={setActiveVisualSelection}
              onRequestEditInChat={(prompt) => {
                setInputPrompt(prompt);
                textareaRef.current?.focus();
              }}
              onRefresh={() => {}}
            />
          )}

          {activeTab === 'code' && (
            <WebProjectCodeEditor
              files={files}
              onFilesChange={onFilesChange}
              selectedFilePath={selectedFilePath}
              onSelectFilePath={setSelectedFilePath}
            />
          )}

          {activeTab === 'history' && (
            <div className="flex-1 bg-[#0d101c] border border-white/10 rounded-2xl p-4 overflow-y-auto space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-amber-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Historique des Versions &amp; Points de Restauration
                  </h3>
                </div>
                <span className="text-[11px] text-zinc-400">
                  {revisions.length} révisions enregistrées
                </span>
              </div>

              {revisions.map((rev, index) => (
                <div
                  key={rev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-white/10 bg-[#141726]/60 hover:bg-[#141726] transition-all"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-xs">
                        #{revisions.length - index} : {rev.prompt}
                      </span>
                      <span className="rounded bg-white/5 border border-white/10 px-2 py-0.2 text-[10px] font-mono text-zinc-400">
                        {rev.model}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">{rev.summary}</p>
                    <span className="text-[10px] text-zinc-500">
                      {new Date(rev.timestamp).toLocaleString('fr-FR')} • {rev.files.length} fichiers
                    </span>
                  </div>

                  <button
                    onClick={() => handleRestoreRevision(rev)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold self-start sm:self-center transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restaurer</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Universal Multi-Format Export Modal */}
      <WebUniversalExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        files={files}
        projectName={projectName}
      />

      {/* Universal ZIP Import & Analyzer Modal */}
      <WebZipImportModal
        isOpen={isZipImportModalOpen}
        onClose={() => setIsZipImportModalOpen(false)}
        onProjectLoaded={handleZipProjectLoaded}
        onOpenExporter={() => setIsExportModalOpen(true)}
      />
    </div>
  );
};
