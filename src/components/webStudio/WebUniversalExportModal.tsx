import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  FileCode,
  FolderArchive,
  Globe,
  Smartphone,
  Server,
  Layers,
  FileText,
  Sparkles,
  CheckCircle2,
  ExternalLink,
  Code,
  X,
  Package,
} from 'lucide-react';
import { WebProjectFile, ExportFormatId, ExportFormatDef } from './webStudioTypes';
import { createExportZipBlob } from './webStudioExportEngine';

interface WebUniversalExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: WebProjectFile[];
  projectName?: string;
}

const EXPORT_FORMATS: ExportFormatDef[] = [
  {
    id: 'hostinger_next_php',
    title: 'Next.js 16 + PHP 8 Hostinger (Norme 2026 Éprouvée)',
    subtitle: 'Next 16 export statique + API PHP 8 + scripts/assemble.mjs + Tailwind 4',
    badge: 'Hostinger & Apache Pro',
    icon: '🚀',
    description:
      'Stack complète éprouvée pour hébergement mutualisé Hostinger (Apache/LiteSpeed sans Node.js) : Next.js 16 (App Router), React 19, Tailwind CSS 4, Motion 14, Lenis 1.3, script assemble.mjs sécurisé, .htaccess avec cache 1 an, contact.php avec mail() SPF et Assistant IA OpenRouter SSE streaming.',
    tags: ['Next.js 16', 'PHP 8 Hostinger', 'assemble.mjs', 'Tailwind 4', 'Motion 14', 'OpenRouter SSE'],
  },
  {
    id: 'hostinger_cpanel',
    title: 'Hébergement Hostinger & cPanel (Statique Simple)',
    subtitle: 'public_html avec .htaccess GZIP, Cache, HTTPS & SEO',
    badge: 'Hostinger & cPanel',
    icon: '🌐',
    description:
      'Structure prête à déposer sur Hostinger (File Manager / FTP), o2switch, OVH ou cPanel avec compression GZIP, redirection HTTPS automatique, Clean URLs et page 404.',
    tags: ['Hostinger', 'cPanel', '.htaccess', 'GZIP', 'Cache SSL'],
  },
  {
    id: 'wordpress_theme',
    title: 'Thème WordPress 6+ Installable (ZIP)',
    subtitle: 'Apparence > Thèmes > Téléverser un thème',
    badge: 'WordPress CMS',
    icon: '🔷',
    description:
      'Archive ZIP de thème WordPress 100% conforme (style.css, index.php, header.php, footer.php, functions.php) prête à installer directement dans l\'admin WordPress.',
    tags: ['WordPress 6+', 'PHP Theme', 'functions.php', 'Full Site'],
  },
  {
    id: 'nodejs_express',
    title: 'Serveur Node.js & Express (Full-Stack)',
    subtitle: 'server.js, package.json, compression & helmet',
    badge: 'Node.js Prod',
    icon: '🟢',
    description:
      'Serveur Express sécurisé et compressé, prêt pour VPS Hostinger, Heroku, Railway, Render ou conteneur Node avec Procfile et scripts de production.',
    tags: ['Node.js', 'Express', 'Helmet', 'Procfile', 'VPS'],
  },
  {
    id: 'zip_production',
    title: 'Archive ZIP Statique Universelle',
    subtitle: 'Fichiers statiques complets (HTML, CSS, JS, Assets)',
    badge: 'Multi-Hébergeurs',
    icon: '📦',
    description:
      'Structure propre et optimisée prête à être uploadée sur n’importe quel hébergeur (Apache, Nginx, Hostinger, cPanel, Firebase Hosting).',
    tags: ['HTML5', 'CSS3', 'JS ES6', 'Zéro dépendance'],
  },
  {
    id: 'single_html',
    title: 'Fichier Unique Autonome (All-in-One)',
    subtitle: '1 seul fichier HTML avec CSS et JS inlinés',
    badge: 'Zéro Serveur',
    icon: '📄',
    description:
      'Idéal pour envoyer un site par email, le stocker en local ou l’ouvrir directement par double-clic sans aucun serveur web.',
    tags: ['Inlined CSS', 'Inlined JS', 'Hors-Ligne Direct'],
  },
  {
    id: 'github_repo',
    title: 'Dépôt GitHub Prêt à Déployer',
    subtitle: 'Avec README.md, .gitignore & CI/CD GitHub Actions',
    badge: 'DevOps',
    icon: '🐙',
    description:
      'Arborescence Git complète avec workflow GitHub Actions pour publier automatiquement votre site sur GitHub Pages à chaque commit.',
    tags: ['GitHub Actions', 'CI/CD', 'README.md', 'Pages'],
  },
  {
    id: 'react_vite',
    title: 'Scaffold React 19 + Vite + TypeScript',
    subtitle: 'Architecture SPA modulaire moderne',
    badge: 'Pro Stack',
    icon: '⚛️',
    description:
      'Structure complète avec package.json, vite.config.ts, tsconfig.json, App.tsx et Tailwind CSS pour les développeurs React.',
    tags: ['React 19', 'Vite 6', 'TypeScript', 'Tailwind'],
  },
  {
    id: 'pwa_bundle',
    title: 'Progressive Web App (PWA) Hors-Ligne',
    subtitle: 'Avec manifest.webmanifest et Service Worker',
    badge: 'Installable Mobile',
    icon: '📱',
    description:
      'Transforme votre site en application mobile installable sur iPhone et Android avec mise en cache automatique et fonctionnement hors-ligne.',
    tags: ['Service Worker', 'Manifest', 'Installable', 'Offline'],
  },
  {
    id: 'docker_cloud',
    title: 'Conteneur Docker & Cloud Run / VPS',
    subtitle: 'Dockerfile NGINX Alpine & docker-compose.yml',
    badge: 'Cloud Native',
    icon: '🐳',
    description:
      'Image Docker ultra-sécurisée et légère avec NGINX Alpine, compression GZIP et en-têtes de sécurité prête pour GCP Cloud Run ou VPS.',
    tags: ['Docker', 'NGINX', 'Cloud Run', 'GZIP'],
  },
  {
    id: 'vercel_netlify',
    title: 'Configuration Vercel & Netlify (1-Click)',
    subtitle: 'Avec vercel.json et netlify.toml',
    badge: 'Fast Deploy',
    icon: '🚀',
    description:
      'Fichiers de configuration de routage SPA et d’en-têtes HTTP pour un déploiement instantané sur Vercel, Netlify ou Cloudflare Pages.',
    tags: ['Vercel', 'Netlify', 'Cloudflare Pages'],
  },
  {
    id: 'markdown_doc',
    title: 'Documentation Complète & Code Source (Markdown)',
    subtitle: 'Fiche technique et prompt de reproduction',
    badge: 'Documentation',
    icon: '📋',
    description:
      'Exportation sous forme de document Markdown structuré regroupant l’arborescence, les snippets de code et le prompt initial.',
    tags: ['Markdown', 'Prompt', 'Archive'],
  },
];

export const WebUniversalExportModal: React.FC<WebUniversalExportModalProps> = ({
  isOpen,
  onClose,
  files,
  projectName = 'Studio Web Project',
}) => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormatId>('zip_production');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleExport = async (formatId: ExportFormatId) => {
    setIsExporting(true);
    setExportSuccess(false);

    try {
      const { blob, filename } = await createExportZipBlob({
        files,
        format: formatId,
        projectName,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (err) {
      console.error('Erreur lors de l\'exportation:', err);
      alert('Une erreur est survenue lors de la création du fichier d\'exportation.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl border border-white/15 bg-[#0f111d] p-6 shadow-2xl flex flex-col overflow-hidden space-y-5">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xl shadow-lg shadow-amber-500/10">
              ⚡
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Exportateur Universel Multi-Formats
                </h2>
                <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Google Studio Grade
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Exportez votre application ({files.length} fichiers) vers n'importe quel écosystème en 1 clic.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Success Banner */}
        {exportSuccess && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Téléchargement initié avec succès ! Votre archive est prête.</span>
          </div>
        )}

        {/* Formats Grid */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3.5 pr-1">
          {EXPORT_FORMATS.map((fmt) => {
            const isSelected = selectedFormat === fmt.id;
            return (
              <div
                key={fmt.id}
                onClick={() => setSelectedFormat(fmt.id)}
                className={`flex flex-col justify-between p-4 rounded-2xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/10 border-amber-500/50 shadow-lg shadow-amber-500/5 ring-1 ring-amber-500/30'
                    : 'bg-[#141726]/60 border-white/5 hover:border-white/20 hover:bg-[#141726]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl">{fmt.icon}</span>
                      <div>
                        <h3 className="text-xs font-bold text-white">{fmt.title}</h3>
                        <p className="text-[11px] text-zinc-400">{fmt.subtitle}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-white/5 border border-white/10 px-2 py-0.5 text-[9px] font-semibold text-amber-300">
                      {fmt.badge}
                    </span>
                  </div>

                  <p className="text-[11px] text-zinc-400 leading-relaxed mb-3">
                    {fmt.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-white/5">
                  <div className="flex flex-wrap gap-1">
                    {fmt.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-black/40 px-1.5 py-0.5 text-[9px] font-mono text-zinc-400 border border-white/5"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleExport(fmt.id);
                    }}
                    disabled={isExporting}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Exporter</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal Bottom Actions */}
        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <div className="text-xs text-zinc-500">
            Tous les exports sont 100% sans télémétrie et prêts pour la production.
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-white/10 bg-white/5 text-xs text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              Fermer
            </button>
            <button
              onClick={() => handleExport(selectedFormat)}
              disabled={isExporting}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black text-xs font-bold hover:scale-105 transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>
                {isExporting ? 'Génération de l\'archive...' : `Télécharger le format sélectionné`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
