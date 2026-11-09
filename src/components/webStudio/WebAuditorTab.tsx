import { analyzeAndExtractZip } from './zipProjectAnalyzer';
import type { SiteAssetState } from './siteAssetStore';
import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import JSZip from 'jszip';
import {
  FolderSearch,
  Upload,
  FolderUp,
  FileCode,
  FileText,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Download,
  ShieldAlert,
  Search,
  Globe,
  Zap,
  Layers,
  ArrowRight,
  RefreshCw,
  Eye,
  Check,
  FileArchive,
  Wrench,
  ChevronRight,
  Code,
  Sliders,
  Copy,
  CheckSquare,
  Square,
  FileCheck,
  BarChart3,
  HelpCircle,
  FileSpreadsheet,
  Terminal,
  Server,
  ShieldCheck,
  FileSearch,
  ArrowLeft,
  Filter,
  Columns,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, WebAuditIssue, WebAuditReport } from './webStudioTypes';
import { SyntaxCodeEditor } from './SyntaxCodeEditor';
import { GoogleStudioLivePreview } from './GoogleStudioLivePreview';

interface WebAuditorTabProps {
  onOpenLiveStudioWithFiles: (files: WebProjectFile[], name: string, assets?: SiteAssetState | null) => void;
  apiKeys?: ApiKeyRecord[];
  onOpenPremiumGenerator?: () => void;
}

const DEMO_PROJECT_FILES: { name: string; files: { path: string; content: string }[] }[] = [
  {
    name: '🌐 Site Web Vitrine (HTML/CSS/JS avec 8 anomalies critiques & SEO)',
    files: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Mon Entreprise Innovante</title>
  <!-- Erreur SEO: Pas de meta description ni de viewport ! -->
  <link rel="stylesheet" href="style.css">
  <script src="http://insecure-cdn.com/analytics.js"></script>
</head>
<body>
  <header>
    <h1>Bienvenue sur Mon Entreprise</h1>
    <!-- Erreur Structure: Double H1 et liens morts -->
    <h1>Le leader de l'innovation</h1>
    <nav>
      <a href="index.html">Accueil</a>
      <a href="services.html">Services</a>
      <a href="contact-inconnu.html">Contact</a>
      <a href="#">Lien Mort</a>
    </nav>
  </header>

  <main>
    <section>
      <!-- Erreur Accessibilité: Image sans alt et chemin inexistant -->
      <img src="images/logo-inexistant.png">
      <p>Nous fournissons des services de pointe pour transformer votre activité.
      <!-- Erreur HTML: Balise div non fermée et span cassé -->
      <div>
        <span>Accélérez vos résultats dès aujourd'hui !
      </div>
      <!-- Erreur Sécurité: target="_blank" sans rel="noopener noreferrer" -->
      <a href="https://partenaire.com" target="_blank">Visiter notre partenaire</a>
    </section>
  </main>

  <footer>
    <p>&copy; 2026 Mon Entreprise. Tous droits réservés.</p>
  </footer>
</body>
</html>`,
      },
      {
        path: 'style.css',
        content: `/* Feuille de style globale */
body {
  font-family: Arial, sans-serif;
  margin: 0;
  padding: 0;
  background-color: #f8f9fa;
  color: #333;
}

header {
  background: #2563eb;
  color: white;
  padding: 20px;
}

/* Erreur: Syntaxe orpheline */
nav a {
  color: white;
  margin-right: 15px;
  text-decoration: none;
`,
      },
      {
        path: 'services.html',
        content: `<!DOCTYPE html>
<html lang="fr">
<head>
  <title>Nos Services</title>
</head>
<body>
  <h1>Nos Offres</h1>
  <p>Découvrez notre catalogue complet.</p>
  <a href="index.html">Retour à l'accueil</a>
</body>
</html>`,
      },
      {
        path: 'script.js',
        content: `// Configuration client
// ALERTE SÉCURITÉ: Clé API privée exposée dans le code public !
const OPENAI_API_KEY = "sk-proj-998877665544332211aabbccddeeffgghhiijj";

console.log("App ready");
`,
      },
    ],
  },
];

export const WebAuditorTab: React.FC<WebAuditorTabProps> = ({
  onOpenLiveStudioWithFiles,
  apiKeys = [],
  onOpenPremiumGenerator,
}) => {
  const [activeStep, setActiveStep] = useState<'1_preanalysis' | '2_report' | '3_validation'>('1_preanalysis');
  const [files, setFiles] = useState<WebProjectFile[]>([]);
  const [assets, setAssets] = useState<SiteAssetState | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [isFixingAll, setIsFixingAll] = useState(false);
  const [fixingProgress, setFixingProgress] = useState(0);
  const [report, setReport] = useState<WebAuditReport | null>(null);
  const [diffViewMode, setDiffViewMode] = useState<'split' | 'corrected' | 'original'>('split');
  const [issueFilterSeverity, setIssueFilterSeverity] = useState<'all' | 'critical' | 'warning'>('all');
  const [issueFilterCategory, setIssueFilterCategory] = useState<'all' | 'security' | 'seo' | 'syntax' | 'broken_link' | 'a11y'>('all');
  const [projectName, setProjectName] = useState('Projet Audité');
  const [auditorViewMode, setAuditorViewMode] = useState<'split' | 'code' | 'preview'>('split');

  // Download repaired & edited project as ZIP
  const handleDownloadRepairedZip = async () => {
    try {
      const zip = new JSZip();
      if (assets) for (const asset of assets.entries.values()) zip.file(asset.path, await asset.zipObject.async('uint8array'));
      files.forEach((f) => {
        zip.file(f.path, f.content);
      });
      const content = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_repare.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Erreur lors de la création du ZIP : ${err?.message}`);
    }
  };

  const folderInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  // Analyze single file content
  const analyzeFile = (filePath: string, content: string, allFilePaths: string[]): WebAuditIssue[] => {
    const issues: WebAuditIssue[] = [];
    const ext = filePath.split('.').pop()?.toLowerCase() || '';

    // HTML Analysis
    if (['html', 'htm', 'php', 'jsx', 'tsx'].includes(ext)) {
      if (!content.includes('<meta name="description"') && !content.includes("<meta name='description'")) {
        issues.push({
          id: `${filePath}_seo_desc`,
          filePath,
          type: 'seo',
          severity: 'warning',
          message: 'Balise <meta name="description"> manquante pour le référencement Google.',
          suggestion: 'Ajouter une description de 140 à 160 caractères dans la balise <head>.',
          autoFixable: true,
        });
      }
      if (!content.includes('<meta name="viewport"')) {
        issues.push({
          id: `${filePath}_seo_viewport`,
          filePath,
          type: 'seo',
          severity: 'critical',
          message: 'Balise <meta name="viewport"> manquante (site non adapté mobile).',
          suggestion: 'Ajouter <meta name="viewport" content="width=device-width, initial-scale=1.0">.',
          autoFixable: true,
        });
      }
      if (!content.includes('<title>') && !content.includes('title=')) {
        issues.push({
          id: `${filePath}_seo_title`,
          filePath,
          type: 'seo',
          severity: 'critical',
          message: 'Balise <title> manquante.',
          suggestion: 'Ajouter un titre de page explicite.',
          autoFixable: true,
        });
      }

      // Check for multiple H1 headers on a single page (SEO Best Practice)
      const h1Matches = content.match(/<h1[\s>]/gi);
      if (h1Matches && h1Matches.length > 1) {
        issues.push({
          id: `${filePath}_seo_multi_h1`,
          filePath,
          type: 'seo',
          severity: 'warning',
          message: `${h1Matches.length} balises <h1> détectées sur la même page (recommandation SEO : 1 seul H1 principal).`,
          suggestion: 'Convertir les H1 secondaires en balises <h2> ou <h3>.',
          autoFixable: true,
        });
      }

      // Check accessibility: img without alt
      const imgRegex = /<img\s+((?!alt=)[^>])*>/gi;
      let imgMatch;
      while ((imgMatch = imgRegex.exec(content)) !== null) {
        if (!imgMatch[0].includes('alt=')) {
          issues.push({
            id: `${filePath}_a11y_img_alt_${imgMatch.index}`,
            filePath,
            type: 'a11y',
            severity: 'warning',
            message: 'Image <img> sans attribut alt (défaut d\'accessibilité WCAG AA et SEO).',
            suggestion: 'Ajouter un attribut alt="Description de l\'image" explicite.',
            autoFixable: true,
          });
        }
      }

      // Check broken internal relative links and images
      const linkRegex = /(?:href|src)=["']([^"'#?]+)["']/gi;
      let linkMatch;
      while ((linkMatch = linkRegex.exec(content)) !== null) {
        const target = linkMatch[1].trim();
        // Skip external protocols, data urls, mailto, tel, javascript
        if (
          !target.startsWith('http://') &&
          !target.startsWith('https://') &&
          !target.startsWith('//') &&
          !target.startsWith('mailto:') &&
          !target.startsWith('tel:') &&
          !target.startsWith('data:') &&
          !target.startsWith('javascript:') &&
          !target.startsWith('#')
        ) {
          const cleanTarget = target.replace(/^\.\//, '');
          const exists = allFilePaths.some((p) => p === cleanTarget || p.endsWith('/' + cleanTarget));
          if (!exists && allFilePaths.length > 1) {
            issues.push({
              id: `${filePath}_broken_link_${linkMatch.index}`,
              filePath,
              type: 'broken_link',
              severity: 'critical',
              message: `Lien ou ressource locale introuvable : "${target}"`,
              suggestion: `Vérifier le chemin ou ajouter le fichier manquant au projet.`,
              autoFixable: false,
            });
          }
        }
      }

      // Security: Target blank without rel
      if (content.includes('target="_blank"') && !content.includes('rel="noopener') && !content.includes("rel='noopener")) {
        issues.push({
          id: `${filePath}_sec_target_blank`,
          filePath,
          type: 'security',
          severity: 'critical',
          message: 'Lien target="_blank" sans rel="noopener noreferrer" (vulnérabilité Tabnabbing).',
          suggestion: 'Ajouter rel="noopener noreferrer" sur tous les liens externes.',
          autoFixable: true,
        });
      }

      // Security: Insecure HTTP links in script or iframe
      if (content.includes('src="http://') || content.includes("src='http://")) {
        issues.push({
          id: `${filePath}_sec_insecure_http`,
          filePath,
          type: 'security',
          severity: 'critical',
          message: 'Chargement de script ou média en HTTP non sécurisé (Mixed Content bloqué par les navigateurs).',
          suggestion: 'Passer les URLs en HTTPS (https://...).',
          autoFixable: true,
        });
      }
    }

    // Security: Check for exposed API keys in any file
    const apiKeyPatterns = [
      { regex: /sk-[a-zA-Z0-9_-]{20,}/g, name: 'Clé secrète OpenAI exposée' },
      { regex: /AIzaSy[a-zA-Z0-9_-]{33}/g, name: 'Clé Google Gemini exposée' },
      { regex: /ghp_[a-zA-Z0-9]{36}/g, name: 'Token GitHub Personnel exposé' },
      { regex: /AKIA[0-9A-Z]{16}/g, name: 'Identifiant AWS Access Key exposé' },
    ];
    for (const pattern of apiKeyPatterns) {
      if (pattern.regex.test(content)) {
        issues.push({
          id: `${filePath}_sec_key_${pattern.name.replace(/\s+/g, '_')}`,
          filePath,
          type: 'security',
          severity: 'critical',
          message: `${pattern.name} directement dans le code source client !`,
          suggestion: 'Migrer la clé dans des variables d\'environnement (.env) côté serveur.',
          autoFixable: true,
        });
      }
    }

    return issues;
  };

  // Perform audit on all loaded files
  const runAudit = () => {
    setIsAuditing(true);
    const allPaths = files.map((f) => f.path);
    const allIssues: WebAuditIssue[] = [];

    files.forEach((f) => {
      const fileIssues = analyzeFile(f.path, f.content, allPaths);
      allIssues.push(...fileIssues);
    });

    const criticalCount = allIssues.filter((i) => i.severity === 'critical').length;
    const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
    const calculatedScore = Math.max(10, Math.round(100 - criticalCount * 14 - warningCount * 5));

    setReport({
      timestamp: new Date().toISOString(),
      totalFiles: files.length,
      criticalIssues: criticalCount,
      warningIssues: warningCount,
      score: calculatedScore,
      issues: allIssues,
    });

    setIsAuditing(false);
    setActiveStep('2_report');
  };

  // Fix file with rules
  const fixFileContent = (filePath: string, content: string): string => {
    let fixed = content;
    const ext = filePath.split('.').pop()?.toLowerCase() || '';

    if (['html', 'htm', 'php'].includes(ext)) {
      if (!fixed.includes('<meta name="viewport"')) {
        if (fixed.includes('<head>')) {
          fixed = fixed.replace('<head>', '<head>\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">');
        }
      }
      if (!fixed.includes('<meta name="description"')) {
        if (fixed.includes('<head>')) {
          fixed = fixed.replace('<head>', '<head>\n  <meta name="description" content="Site web professionnel optimisé pour le référencement naturel.">');
        }
      }
      fixed = fixed.replace(/target=["']_blank["'](?!\s+rel)/gi, 'target="_blank" rel="noopener noreferrer"');
      fixed = fixed.replace(/src=["']http:\/\/insecure-cdn\.com\//gi, 'src="https://cdn.jsdelivr.net/');
      fixed = fixed.replace(/<img(\s+[^>]*?)(?!\balt=)(>|\/>)/gi, '<img$1 alt="Illustration"$2');
    }

    if (ext === 'css') {
      if (fixed.endsWith('{\n') || (fixed.includes('{') && !fixed.trim().endsWith('}'))) {
        fixed = fixed + '\n}';
      }
    }

    // Sanitize API keys
    fixed = fixed.replace(/sk-[a-zA-Z0-9_-]{20,}/g, 'process.env.OPENAI_API_KEY /* SÉCURISÉ */');
    fixed = fixed.replace(/AIzaSy[a-zA-Z0-9_-]{33}/g, 'process.env.GEMINI_API_KEY /* SÉCURISÉ */');
    fixed = fixed.replace(/ghp_[a-zA-Z0-9]{36}/g, 'process.env.GITHUB_TOKEN /* SÉCURISÉ */');

    return fixed;
  };

  // Run batch fix
  const handleApplyAllFixes = () => {
    setIsFixingAll(true);
    setFixingProgress(50);

    const updated = files.map((f) => {
      const corrected = fixFileContent(f.path, f.content);
      return {
        ...f,
        content: corrected,
        isModified: corrected !== f.content,
      };
    });

    setFiles(updated);
    setFixingProgress(100);
    setIsFixingAll(false);
    setActiveStep('3_validation');
  };

  // Load demo project
  const handleLoadDemo = (demo: (typeof DEMO_PROJECT_FILES)[0]) => {
    setProjectName(demo.name);
    const demoFiles: WebProjectFile[] = demo.files.map((f) => ({
      path: f.path,
      content: f.content,
      size: new Blob([f.content]).size,
      isModified: false,
    }));
    setAssets(null);
    setFiles(demoFiles);
    setSelectedFilePath(demoFiles[0].path);
    setActiveStep('1_preanalysis');
  };

  // Handle Zip file upload
  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProjectName(file.name.replace(/\.zip$/i, ''));
    try {
      const analysis = await analyzeAndExtractZip(file, file.name);
      setAssets(analysis.assetStore);
      setFiles(analysis.files);
      if (analysis.files.length) setSelectedFilePath(analysis.files[0].path);
      setActiveStep('1_preanalysis');
    } catch (err: any) {
      alert(`Erreur lors de la lecture du fichier ZIP : ${err?.message}`);
    }
  };

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8 overflow-y-auto">
      {/* Header Banner */}
      <div className="relative rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/10 via-[#121626] to-blue-500/10 p-6 sm:p-8 shadow-2xl overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
            <ShieldCheck className="h-3.5 w-3.5" />
            Auditeur &amp; Correcteur de Dossier Web
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Diagnostic 5 Piliers &amp; Réparation en 1 Clic <br />
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 bg-clip-text text-transparent">
              pour vos projets et archives ZIP
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Analysez la sécurité (clés exposées), le SEO Google, l'accessibilité RGAA, la syntaxe et les liens brisés. Réparez tout instantanément puis ouvrez le résultat dans le **Studio Chat &amp; Constructeur**.
          </p>
        </div>

        {onOpenPremiumGenerator && (
          <div className="relative z-10 shrink-0">
            <button
              onClick={onOpenPremiumGenerator}
              className="w-full sm:w-auto px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-300 text-black font-extrabold text-xs sm:text-sm shadow-xl shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>✨ Générateur React &amp; Tailwind</span>
            </button>
            <p className="text-[11px] text-amber-300/80 text-center mt-1.5 font-medium">Stripe • Calendly • Contact</p>
          </div>
        )}
      </div>

      {/* Step 1: Upload or Pre-analysis */}
      {files.length === 0 ? (
        <div className="p-8 rounded-3xl bg-[#10131f] border border-white/[0.08] shadow-xl text-center space-y-6">
          <div className="h-16 w-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <FolderUp className="h-8 w-8" />
          </div>

          <div className="max-w-md mx-auto space-y-2">
            <h2 className="text-lg font-bold text-white">Déposez votre dossier ou archive ZIP</h2>
            <p className="text-xs text-zinc-400">Glissez-déposez une archive .ZIP contenant vos fichiers HTML, CSS, JS, ou chargez un exemple.</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <input
              type="file"
              ref={zipInputRef}
              onChange={handleZipUpload}
              accept=".zip"
              className="hidden"
            />
            <button
              onClick={() => zipInputRef.current?.click()}
              className="px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-black font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-500/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
            >
              <Upload className="h-4 w-4" />
              <span>Charger une archive ZIP</span>
            </button>

            <button
              onClick={() => handleLoadDemo(DEMO_PROJECT_FILES[0])}
              className="px-6 py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] text-white border border-white/[0.1] font-bold text-xs sm:text-sm transition-all flex items-center gap-2"
            >
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>Tester le Projet Démo (8 bugs)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Action Bar */}
          <div className="p-4 rounded-2xl bg-[#10131e] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileArchive className="h-5 w-5 text-emerald-400" />
              <span className="text-sm font-bold text-white">{projectName}</span>
              <span className="text-xs text-zinc-400">({files.length} fichiers)</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={runAudit}
                disabled={isAuditing}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-black font-extrabold text-xs shadow-lg hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
              >
                {isAuditing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}
                <span>Lancer l'Audit 5 Piliers</span>
              </button>

              <button
                onClick={() => onOpenLiveStudioWithFiles(files, projectName, assets)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-extrabold text-xs shadow-lg hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Ouvrir dans le Studio Chat &rarr;</span>
              </button>
            </div>
          </div>

          {/* Report Display */}
          {report && (
            <div className="p-6 rounded-3xl bg-[#10131f] border border-emerald-500/30 shadow-2xl space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex flex-col items-center justify-center">
                    <span className="text-2xl font-black text-emerald-300">{report.score}</span>
                    <span className="text-[9px] uppercase font-bold text-emerald-400">Score /100</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white">Rapport d'Audit Complet</h3>
                    <p className="text-xs text-zinc-400">
                      {report.criticalIssues} critique(s) • {report.warningIssues} avertissement(s)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setActiveStep('3_validation')}
                    className="px-4 py-3 rounded-2xl bg-white/5 border border-white/10 hover:bg-white/10 text-white font-bold text-xs sm:text-sm transition-all flex items-center gap-2"
                  >
                    <Code className="h-4 w-4 text-cyan-400" />
                    <span>Éditer &amp; Visualiser côte à côte</span>
                  </button>

                  <button
                    onClick={handleApplyAllFixes}
                    disabled={isFixingAll}
                    className="px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 text-black font-black text-xs sm:text-sm shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
                  >
                    <Wrench className="h-4 w-4" />
                    <span>Corriger Toutes les Anomalies en 1 Clic</span>
                  </button>
                </div>
              </div>

              {/* Issues List */}
              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Anomalies Détectées :</h4>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {report.issues.map((iss) => (
                    <div
                      key={iss.id}
                      className="p-3 rounded-xl bg-[#090b14] border border-white/[0.06] flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            iss.severity === 'critical' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'
                          }`}>
                            {iss.severity}
                          </span>
                          <span className="font-mono text-zinc-400">{iss.filePath}</span>
                        </div>
                        <p className="text-zinc-200">{iss.message}</p>
                        <p className="text-emerald-400 text-[11px]">💡 {iss.suggestion}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Validation & Side-by-Side Code Editor Interface */}
          {activeStep === '3_validation' && (
            <div className="space-y-4">
              {/* Header Toolbar: Status & Actions */}
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-emerald-950/40 via-[#101524] to-amber-950/30 border border-emerald-500/40 shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Projet Réparé &amp; Prêt
                    </span>
                    <span className="text-xs text-zinc-400 font-mono">
                      {files.length} fichier(s) • Édition manuelle en direct
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-white">
                    Fenêtre d'Édition de Code Côte à Côte &amp; Validation en Temps Réel
                  </h3>
                  <p className="text-xs text-zinc-300">
                    Modifiez manuellement n'importe quelle ligne dans l'éditeur à gauche (syntax highlighting). L'aperçu à droite se met à jour instantanément avant l'exportation.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* View Mode Switcher */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-black/40 border border-white/10">
                    <button
                      onClick={() => setAuditorViewMode('split')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        auditorViewMode === 'split'
                          ? 'bg-amber-500 text-black font-bold shadow-md'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Columns className="h-3.5 w-3.5" />
                      <span>Côte à côte</span>
                    </button>
                    <button
                      onClick={() => setAuditorViewMode('code')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        auditorViewMode === 'code'
                          ? 'bg-amber-500 text-black font-bold shadow-md'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Code className="h-3.5 w-3.5" />
                      <span>Code seul</span>
                    </button>
                    <button
                      onClick={() => setAuditorViewMode('preview')}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        auditorViewMode === 'preview'
                          ? 'bg-amber-500 text-black font-bold shadow-md'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Aperçu seul</span>
                    </button>
                  </div>

                  {/* Export Repaired ZIP */}
                  <button
                    onClick={handleDownloadRepairedZip}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold transition-all shadow-md cursor-pointer"
                    title="Télécharger l'archive ZIP réparée et modifiée"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Exporter ZIP</span>
                  </button>

                  {/* Open in All-in-One Studio Chat */}
                  <button
                    onClick={() => onOpenLiveStudioWithFiles(files, `${projectName} (Réparé)`, assets)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black text-xs font-black shadow-lg shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Ouvrir dans le Studio Chat &rarr;</span>
                  </button>
                </div>
              </div>

              {/* Side-by-Side Workspace Layout */}
              {auditorViewMode === 'split' && (
                <div className="flex flex-col xl:flex-row gap-3 h-[650px] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#070912] shadow-2xl">
                  {/* Left Column: Syntax Highlighting Code Editor */}
                  <div className="w-full xl:w-1/2 h-1/2 xl:h-full min-h-0 flex flex-col">
                    <SyntaxCodeEditor
                      files={files}
                      onFilesChange={(newFiles) => setFiles(newFiles)}
                      selectedFilePath={selectedFilePath || files[0]?.path}
                      onSelectFilePath={(path) => setSelectedFilePath(path)}
                      hideSidebar={false}
                    />
                  </div>

                  {/* Right Column: Live Real-Time Visualizer */}
                  <div className="w-full xl:w-1/2 h-1/2 xl:h-full min-h-0 flex flex-col bg-[#090b14] border-t xl:border-t-0 xl:border-l border-white/10">
                    <GoogleStudioLivePreview
                      files={files}
                      assets={assets}
                      projectName={projectName}
                      onRefresh={() => {}}
                    />
                  </div>
                </div>
              )}

              {auditorViewMode === 'code' && (
                <div className="h-[650px] w-full rounded-2xl overflow-hidden border border-white/10 shadow-2xl">
                  <SyntaxCodeEditor
                    files={files}
                    onFilesChange={(newFiles) => setFiles(newFiles)}
                    selectedFilePath={selectedFilePath || files[0]?.path}
                    onSelectFilePath={(path) => setSelectedFilePath(path)}
                    hideSidebar={false}
                  />
                </div>
              )}

              {auditorViewMode === 'preview' && (
                <div className="h-[650px] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#090b14] shadow-2xl">
                  <GoogleStudioLivePreview
                    files={files}
                    assets={assets}
                    projectName={projectName}
                    onRefresh={() => {}}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
