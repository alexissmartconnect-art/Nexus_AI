import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Eye,
  Code,
  Layers,
  Sparkles,
  Download,
  RotateCcw,
  Maximize2,
  Minimize2,
  Terminal,
  ExternalLink,
  Copy,
  Check,
  Plus,
  Trash2,
  X,
  Play,
  Monitor,
  Laptop,
  Tablet,
  Smartphone,
  ZoomIn,
  ZoomOut,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Info,
  Palette,
  Shield,
  Search,
  ShoppingCart,
  Moon,
  Sun,
  Layout,
  FileCode,
  ArrowRight,
  Share2,
  Globe,
  Sliders,
  Wand2,
} from 'lucide-react';
import { WebProjectFile, ConsoleLogEntry } from './webStudioTypes';
import { GoogleStudioLivePreview } from './GoogleStudioLivePreview';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';
import { BANANA_STORE_PROJECT_FILES } from '../../lib/webArtifactExtractor';
import JSZip from 'jszip';

interface ProWebBuilderStudioProps {
  files: WebProjectFile[];
  onFilesChange: (files: WebProjectFile[]) => void;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  onInjectPromptToChat?: (prompt: string) => void;
  onTriggerVisualSelfCorrection?: (
    prompt: string,
    attachment: { name: string; type: string; size: number; dataUrl: string }
  ) => void;
  onClose?: () => void;
  isGenerating?: boolean;
}

// Visual Components Library with ready-to-use snippets & prompts
interface ComponentPreset {
  id: string;
  category: 'hero' | 'nav' | 'shop' | 'pricing' | 'testimonials' | 'faq' | 'forms' | 'footer' | 'stats';
  title: string;
  description: string;
  badge: string;
  prompt: string;
}

const COMPONENT_PRESETS: ComponentPreset[] = [
  // 1. Hero
  {
    id: 'hero-saas-glow',
    category: 'hero',
    title: 'Hero SaaS avec Dégradé Lumineux & CTA',
    description: 'Titre percutant, sous-titre soigné, boutons d\'action stylisés avec effet de lueur et aperçu d\'application.',
    badge: 'SaaS Pro',
    prompt: 'Ajoute une section Hero moderne style SaaS premium avec un titre accrocheur, un badge de nouveauté, deux boutons d\'action principaux (CTA) et une carte visuelle en verre (glassmorphism).',
  },
  {
    id: 'hero-ecommerce-banner',
    category: 'hero',
    title: 'Hero E-Commerce avec Slider Promo',
    description: 'Bannière promotionnelle percutante avec réduction, photo produit mise en avant et bouton "Acheter maintenant".',
    badge: 'Shop',
    prompt: 'Ajoute une section Hero e-commerce attrayante avec un bandeau promo "-30% cette semaine", une mise en valeur de produit vedette et un bouton d\'achat rapide.',
  },

  // 2. Navigation
  {
    id: 'nav-sticky-glass',
    category: 'nav',
    title: 'Navbar Sticky Glassmorphism + Mobile Burger',
    description: 'Barre de navigation fixe avec effet de flou, logo, liens de navigation, bouton d\'action et menu burger animé.',
    badge: 'Mobile-First',
    prompt: 'Intègre une barre de navigation sticky avec fond flouté (backdrop-blur), logo, liens interactifs, bouton de connexion/action et un menu burger mobile entièrement fonctionnel en JavaScript.',
  },
  {
    id: 'nav-ecommerce-cart',
    category: 'nav',
    title: 'Header E-Commerce avec Panier & Recherche',
    description: 'Header complet avec logo, barre de recherche en direct, compte utilisateur et tiroir panier avec compteur dynamique.',
    badge: 'E-Commerce',
    prompt: 'Ajoute un header e-commerce complet avec champ de recherche en direct, icône compte client et bouton panier avec badge numérique interactif qui ouvre un tiroir latéral (Cart Drawer).',
  },

  // 3. Shop & E-Commerce
  {
    id: 'shop-product-grid',
    category: 'shop',
    title: 'Catalogue Produits & Filtres par Catégorie',
    description: 'Grille de cartes produits avec images, prix, badges promotionnels, filtres de catégories et bouton d\'ajout au panier.',
    badge: 'Interactif',
    prompt: 'Ajoute une grille de produits moderne avec filtres interactifs par catégorie, boutons "Ajouter au panier" connectés à un état JavaScript en direct, et notifications toast.',
  },
  {
    id: 'shop-cart-drawer',
    category: 'shop',
    title: 'Tiroir Panier Latéral (Cart Drawer) + Checkout',
    description: 'Panier glissant depuis la droite avec gestion des quantités (+/-), suppression d\'articles, calcul du total et modale de commande.',
    badge: 'Complet JS',
    prompt: 'Ajoute un panier d\'achat latéral coulissant (Cart Drawer) complet en JavaScript pur avec gestion des quantités, suppression, calcul dynamique de la TVA/total et modale de paiement/checkout.',
  },

  // 4. Pricing
  {
    id: 'pricing-3-tiers',
    category: 'pricing',
    title: 'Grille de Tarifs 3 Paliers avec Toggle Mensuel / Annuel',
    description: 'Offres Starter, Pro (mise en avant) et Entreprise, avec toggle de facturation et calcul dynamique des remises.',
    badge: 'Conversion',
    prompt: 'Ajoute une section Tarifs moderne avec 3 cartes (Starter, Pro le plus populaire en surbrillance, Entreprise), liste des fonctionnalités avec coches vertes et un switch interactif Mensuel (-0%) / Annuel (-20%).',
  },

  // 5. Social Proof & Testimonials
  {
    id: 'testimonials-grid',
    category: 'testimonials',
    title: 'Grille de Témoignages & Évaluations 5 Étoiles',
    description: 'Cartes d\'avis clients avec photos avatars, noms, rôles en entreprise et étoiles dorées.',
    badge: 'Confiance',
    prompt: 'Ajoute une section Témoignages clients élégante avec une grille d\'avis 5 étoiles, photos de profil réelles Unsplash, noms, entreprises et citations percutantes.',
  },
  {
    id: 'stats-counter',
    category: 'stats',
    title: 'Bandeau Chiffres Clés & Statistiques KPI',
    description: '4 indicateurs clés (utilisateurs actifs, taux de satisfaction, disponibilité 99.9%, transactions).',
    badge: 'KPIs',
    prompt: 'Ajoute une section de statistiques avec 4 chiffres clés en grand (+99.8% satisfaction, 50k+ clients, 24/7 support, 0% frais) avec icônes modernes et dégradés subtils.',
  },

  // 6. FAQ
  {
    id: 'faq-accordion',
    category: 'faq',
    title: 'FAQ Accordéon Dépliable Interactif',
    description: 'Questions fréquentes avec accordéons animés en JavaScript (ouverture/fermeture fluide avec rotation d\'icône).',
    badge: 'Accordéon JS',
    prompt: 'Ajoute une section FAQ interactive avec accordéons dépliables fluides en JavaScript, icônes chevron animées et réponses complètes et soignées.',
  },

  // 7. Forms
  {
    id: 'contact-form-toast',
    category: 'forms',
    title: 'Formulaire de Contact avec Validation & Notification Toast',
    description: 'Champs nom, email, objet et message avec validation regex en direct, indicateur de chargement et toast de succès.',
    badge: 'Validation JS',
    prompt: 'Ajoute un formulaire de contact professionnel avec validation des champs en direct (email valide, longueur requise), message d\'erreur dynamique et notification toast de confirmation à l\'envoi.',
  },
  {
    id: 'newsletter-box',
    category: 'forms',
    title: 'Bloc Inscription Newsletter & Lead Capture',
    description: 'Bandeau d\'inscription à la newsletter avec champ email moderne et bouton d\'envoi avec confirmation immédiate.',
    badge: 'Lead Gen',
    prompt: 'Ajoute un bloc d\'inscription à la newsletter moderne avec fond sombre dégradé, champ email sécurisé et message de bienvenue instantané.',
  },

  // 8. Footer
  {
    id: 'footer-multi-col',
    category: 'footer',
    title: 'Footer Professionnel 4 Colonnes + Réseaux Sociaux',
    description: 'Pied de page complet avec logo, description, colonnes Produit, Entreprise, Ressources, Liens Légaux et copyright.',
    badge: 'Footer Pro',
    prompt: 'Ajoute un footer complet et soigné à 4 colonnes (Produit, Solutions, Entreprise, Légal/CGU/Confidentialité) avec copyright dynamique de l\'année en cours et liens réseaux sociaux.',
  },
];

// Quick 1-Click AI Optimizers
const QUICK_OPTIMIZERS = [
  {
    id: 'dark-light-mode',
    icon: '🌙',
    title: 'Toggle Mode Sombre / Clair Persistant',
    desc: 'Bouton de bascule fluide Dark/Light avec sauvegarde localStorage.',
    prompt: 'Ajoute un sélecteur moderne Dark / Light mode avec icônes Lune/Soleil, transition CSS fluide de toutes les couleurs et persistance dans le localStorage.',
  },
  {
    id: 'responsive-mobile',
    icon: '📱',
    title: 'Optimisation Responsive Mobile & Tactile',
    desc: 'Menu burger, tailles de boutons adaptées (≥44px) et typographie fluide.',
    prompt: 'Optimise l\'ensemble du site pour mobile : menu burger accessible, espacements tactiles confortables, typographie fluide et grille adaptative.',
  },
  {
    id: 'seo-opengraph',
    icon: '🔍',
    title: 'Pack SEO, OpenGraph & Balises Meta',
    desc: 'Meta description, OpenGraph Facebook/LinkedIn, Twitter Card et Schema.org.',
    prompt: 'Optimise toutes les balises SEO de la page : balises meta titre, meta description percutante, OpenGraph, Twitter Cards et données structurées Schema.org JSON-LD.',
  },
  {
    id: 'theme-luxe',
    icon: '👑',
    title: 'Palette Luxe Sombre & Or / Ambre',
    desc: 'Fond noir carbone, accents or/ambre et typographie d\'exception.',
    prompt: 'Applique une direction artistique Luxe & Premium : fond noir profond (#0a0c14), typographie soignée Outfit/Plus Jakarta Sans, touches dorées/ambres et lueurs subtiles.',
  },
  {
    id: 'theme-cyberpunk',
    icon: '⚡',
    title: 'Palette Cyberpunk & Néon Futuriste',
    desc: 'Accents cyan/violet néon, bordures lumineuses et glassmorphism.',
    prompt: 'Transforme le design en style Cyberpunk Futuriste avec des bordures lumineuses cyan/violet (#06b6d4, #8b5cf6), des effets de glassmorphism et des cartes en surbrillance.',
  },
  {
    id: 'perf-accessibility',
    icon: '🚀',
    title: 'Accessibilité WCAG AA & Performance',
    desc: 'Contrastes conformes, balises ARIA et chargement optimisé.',
    prompt: 'Améliore l\'accessibilité WCAG AA (contrastes de couleurs, attributs aria-label, focus visible) et la fluidité des interactions JavaScript.',
  },
];

export const ProWebBuilderStudio: React.FC<ProWebBuilderStudioProps> = ({
  files,
  onFilesChange,
  projectName = 'Mon Projet Web',
  onProjectNameChange,
  onInjectPromptToChat,
  onTriggerVisualSelfCorrection,
  onClose,
  isGenerating = false,
}) => {
  const [activeTab, setActiveTab] = useState<'preview' | 'code' | 'components' | 'optimizers' | 'console' | 'export'>('preview');
  const [selectedFilePath, setSelectedFilePath] = useState<string>(() => files[0]?.path || 'index.html');
  const [copiedCode, setCopiedCode] = useState(false);
  const [componentCategoryFilter, setComponentCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Sync selected file if list changes
  useEffect(() => {
    if (files.length > 0 && !files.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(files[0].path);
    }
  }, [files, selectedFilePath]);

  // Listen for console logs posted from preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'STUDIO_CONSOLE_LOG') {
        const newEntry: ConsoleLogEntry = {
          id: Math.random().toString(36).substring(2, 9),
          type: event.data.logType || 'log',
          message: event.data.message || '',
          timestamp: Date.now(),
        };
        setConsoleLogs((prev) => [newEntry, ...prev].slice(0, 50));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const effectiveFiles = files.length > 0 ? files : BANANA_STORE_PROJECT_FILES;
  const currentFile = effectiveFiles.find((f) => f.path === selectedFilePath) || effectiveFiles[0];

  // Filtered components
  const filteredComponents = COMPONENT_PRESETS.filter((c) => {
    const matchesCategory = componentCategoryFilter === 'all' || c.category === componentCategoryFilter;
    const matchesSearch =
      searchQuery === '' ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.badge.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  // Action: Copy complete HTML code
  const handleCopyCode = async () => {
    const htmlFile = effectiveFiles.find((f) => f.path === 'index.html') || effectiveFiles[0];
    if (!htmlFile) return;
    try {
      await navigator.clipboard.writeText(htmlFile.content);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {}
  };

  // Action: Download Single HTML File
  const handleDownloadSingleHtml = () => {
    const htmlFile = effectiveFiles.find((f) => f.path === 'index.html') || effectiveFiles[0];
    if (!htmlFile) return;
    const blob = new Blob([htmlFile.content], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]/g, '-') || 'site-web'}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Action: Download Complete ZIP package ready for Hostinger public_html/
  const handleDownloadZipPackage = async () => {
    try {
      const zip = new JSZip();

      // Add all project files
      effectiveFiles.forEach((f) => {
        zip.file(f.path, f.content);
      });

      // Add .htaccess for Hostinger / Apache security and fast compression
      const htaccessContent = `# Hostinger Web Protection & Performance Configuration
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule ^ index.html [L]
</IfModule>

# Security Headers (Zero Exposure Protection)
<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set X-XSS-Protection "1; mode=block"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
</IfModule>

# Enable Gzip Compression
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript application/javascript application/json
</IfModule>
`;
      zip.file('.htaccess', htaccessContent);

      // Add deployment README
      const readmeContent = `# Déploiement Hostinger & Production Web — ${projectName}

Ce dossier contient votre site web optimisé et prêt à être mis en ligne sur **Hostinger** :

## 🌐 Déploiement en 3 étapes simples :
1. Connectez-vous à votre **hPanel Hostinger**.
2. Ouvrez le **Gestionnaire de fichiers (File Manager)** > dossier **public_html/**.
3. Uploadez et extrayez le contenu de cette archive directement dans **public_html/**.

🎉 **Votre site est instantanément en ligne, ultra-sécurisé et responsive !**
`;
      zip.file('README_HOSTINGER.txt', readmeContent);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]/g, '-') || 'site-hostinger'}-complet.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      console.error('Erreur génération ZIP:', err);
    }
  };

  // Action: Inject Component / Tool Prompt into Chat
  const handleTriggerPrompt = (promptText: string) => {
    if (onInjectPromptToChat) {
      onInjectPromptToChat(promptText);
    }
  };

  // Action: Auto-Fix Error with AI
  const handleAutoFixError = (errorMsg: string) => {
    const fixPrompt = `🔧 **Correction automatique de bug dans le Bac à Sable Web** :
Une erreur JavaScript s'est produite lors de l'exécution du code :
\`\`\`
${errorMsg}
\`\`\`
Analyse le code source du projet, identifie la cause exacte de l'erreur et génère la version corrigée et complète sans bug.`;
    handleTriggerPrompt(fixPrompt);
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#090b14] text-slate-100 overflow-hidden select-none border-l border-white/10">
      {/* 1. STUDIO MASTER TOPBAR */}
      <div className="h-12 px-3 border-b border-white/10 bg-[#0c0e1a] flex items-center justify-between shrink-0 gap-2">
        {/* Left: Project title & status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-tr from-amber-500/30 via-orange-500/20 to-amber-400/30 border border-amber-500/40 text-amber-300 shrink-0">
            <Layout className="h-3.5 w-3.5" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white truncate max-w-[140px] sm:max-w-[200px]">
                {projectName}
              </span>
              <span className="flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>LIVE</span>
              </span>
            </div>
          </div>
        </div>

        {/* Center: Main View Tabs */}
        <div className="flex items-center p-0.5 bg-black/40 border border-white/10 rounded-lg overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('preview')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'preview'
                ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Aperçu</span>
          </button>

          <button
            onClick={() => setActiveTab('code')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'code'
                ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Code className="h-3.5 w-3.5" />
            <span>Code</span>
          </button>

          <button
            onClick={() => setActiveTab('components')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'components'
                ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Composants</span>
            <span className="sm:hidden">Blocs</span>
          </button>

          <button
            onClick={() => setActiveTab('optimizers')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'optimizers'
                ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Outils IA</span>
            <span className="sm:hidden">IA</span>
          </button>

          <button
            onClick={() => setActiveTab('console')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer relative ${
              activeTab === 'console'
                ? 'bg-amber-500 text-black shadow-sm shadow-amber-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Console</span>
            {consoleLogs.filter((l) => l.type === 'error').length > 0 && (
              <span className="flex h-2 w-2 rounded-full bg-red-500" />
            )}
          </button>
        </div>

        {/* Right: Quick actions (Export, Refresh, Close) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleDownloadZipPackage}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold transition-all cursor-pointer"
            title="Télécharger l'archive ZIP complète pour Hostinger"
          >
            <Download className="h-3 w-3" />
            <span className="hidden md:inline">Export ZIP</span>
          </button>

          <button
            onClick={() => setRefreshKey((k) => k + 1)}
            className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer"
            title="Recharger le bac à sable"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fermer l'aperçu et agrandir le chat"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. TAB CONTENTS */}
      <div className="flex-1 min-h-0 w-full overflow-hidden relative">
        {/* TAB 1: LIVE INTERACTIVE PREVIEW */}
        {activeTab === 'preview' && (
          <div className="h-full w-full">
            <GoogleStudioLivePreview
              key={refreshKey}
              files={effectiveFiles}
              projectName={projectName}
              onRequestEditInChat={(desc) => handleTriggerPrompt(`Modifier l'élément du site : ${desc}`)}
              onTriggerSelfCorrection={onTriggerVisualSelfCorrection}
            />
          </div>
        )}

        {/* TAB 2: PRO CODE EDITOR & MULTI-FILE TREE */}
        {activeTab === 'code' && (
          <div className="h-full w-full">
            <SyntaxCodeEditor
              files={effectiveFiles}
              onFilesChange={onFilesChange}
              selectedFilePath={selectedFilePath}
              onSelectFilePath={setSelectedFilePath}
            />
          </div>
        )}

        {/* TAB 3: VISUAL COMPONENTS & SECTION INSERTER */}
        {activeTab === 'components' && (
          <div className="h-full w-full overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#090b14]">
            {/* Header & Filter Bar */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Layers className="h-4 w-4 text-amber-400" />
                    <span>Constructeur Visuel &amp; Palette de Sections</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Sélectionnez un composant professionnel pour l'insérer ou demander à l'IA de l'intégrer au projet.
                  </p>
                </div>

                {/* Search Bar */}
                <div className="relative w-full sm:w-60">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un composant..."
                    className="w-full pl-8 pr-3 py-1.5 bg-black/40 border border-white/10 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500/50"
                  />
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {[
                  { id: 'all', label: 'Tous les Blocs' },
                  { id: 'hero', label: '🌟 Hero Banners' },
                  { id: 'nav', label: '🧭 Navigation & Header' },
                  { id: 'shop', label: '🛒 Boutique & Panier' },
                  { id: 'pricing', label: '💳 Tarifs 3 Paliers' },
                  { id: 'testimonials', label: '⭐ Témoignages' },
                  { id: 'faq', label: '❓ FAQ Accordéon' },
                  { id: 'forms', label: '✉️ Formulaires & Toast' },
                  { id: 'stats', label: '📊 Statistiques' },
                  { id: 'footer', label: '🦶 Footers Pro' },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setComponentCategoryFilter(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      componentCategoryFilter === cat.id
                        ? 'bg-amber-500 text-black shadow-sm'
                        : 'bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Components Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredComponents.map((comp) => (
                <div
                  key={comp.id}
                  className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-black/30 p-4 space-y-3 hover:border-amber-500/40 transition-all group flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors">
                        {comp.title}
                      </span>
                      <span className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300 shrink-0">
                        {comp.badge}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {comp.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      onClick={() => handleTriggerPrompt(comp.prompt)}
                      disabled={isGenerating}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs shadow-md shadow-amber-500/20 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Intégrer avec l'IA</span>
                    </button>

                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(comp.prompt);
                      }}
                      className="p-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      title="Copier le prompt du composant"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: 1-CLICK AI OPTIMIZERS & ENHANCERS */}
        {activeTab === 'optimizers' && (
          <div className="h-full w-full overflow-y-auto p-4 sm:p-6 space-y-5 bg-[#090b14]">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>Boîte à Outils d'Action Rapide IA</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Appliquez instantanément des optimisations de classe mondiale (SEO, Thèmes, Accessibilité, Panier) en 1 clic.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {QUICK_OPTIMIZERS.map((opt) => (
                <div
                  key={opt.id}
                  className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-black/30 p-4 space-y-3 hover:border-cyan-500/40 transition-all flex flex-col justify-between"
                >
                  <div className="flex items-start gap-3">
                    <span className="text-2xl shrink-0 p-2 rounded-xl bg-white/5 border border-white/10">
                      {opt.icon}
                    </span>
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-white">{opt.title}</h4>
                      <p className="text-xs text-zinc-400 leading-relaxed">{opt.desc}</p>
                    </div>
                  </div>

                  <button
                    onClick={() => handleTriggerPrompt(opt.prompt)}
                    disabled={isGenerating}
                    className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-200 font-bold text-xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Appliquer cette optimisation</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Direct Hostinger Security Note */}
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 flex items-start gap-3">
              <Shield className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-xs font-bold text-emerald-300">Garantie Sécurité Hostinger (Zero Exposure)</h4>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  Le code généré est 100% exécutable dans n'importe quel navigateur et sur n'est jamais exposé à des fuites de clés secrètes. Toutes les interactions d'IA transitent par le proxy serveur sécurisé.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: CONSOLE & ERROR DIAGNOSTICS */}
        {activeTab === 'console' && (
          <div className="h-full w-full flex flex-col bg-[#07080e]">
            {/* Console Toolbar */}
            <div className="p-3 border-b border-white/10 bg-[#0c0e1a] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-bold text-white">Journal d'Exécution &amp; Erreurs Sandbox</span>
                <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                  {consoleLogs.length} entrées
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setConsoleLogs([])}
                  className="px-2 py-1 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Effacer
                </button>
              </div>
            </div>

            {/* Logs List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-xs">
              {consoleLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-zinc-500 space-y-2 py-12">
                  <CheckCircle2 className="h-8 w-8 text-emerald-500/50" />
                  <p className="text-xs">Aucune erreur détectée. Le bac à sable fonctionne parfaitement.</p>
                </div>
              ) : (
                consoleLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      log.type === 'error'
                        ? 'bg-red-950/30 border-red-500/40 text-red-200'
                        : log.type === 'warn'
                        ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                        : 'bg-white/[0.03] border-white/10 text-zinc-300'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="text-[10px] text-zinc-500 shrink-0">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                      <span className="font-bold shrink-0 uppercase text-[10px] px-1 rounded bg-black/40">
                        {log.type}
                      </span>
                      <span className="break-all">{log.message}</span>
                    </div>

                    {log.type === 'error' && (
                      <button
                        onClick={() => handleAutoFixError(log.message)}
                        className="self-end sm:self-auto flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Corriger avec l'IA</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. STUDIO FOOTER ACTIONS */}
      <div className="h-10 px-3 border-t border-white/10 bg-[#0c0e1a] flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
        <div className="flex items-center gap-3">
          <span>{effectiveFiles.length} fichier(s)</span>
          <span>·</span>
          <span>Prêt pour Hostinger &amp; Web</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleCopyCode}
            className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
          >
            {copiedCode ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>{copiedCode ? 'Code copié !' : 'Copier HTML'}</span>
          </button>

          <button
            onClick={handleDownloadSingleHtml}
            className="flex items-center gap-1 hover:text-amber-400 transition-colors cursor-pointer"
          >
            <FileCode className="h-3 w-3 text-amber-400" />
            <span>Fichier .html</span>
          </button>
        </div>
      </div>
    </div>
  );
};
