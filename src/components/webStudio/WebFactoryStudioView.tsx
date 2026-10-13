import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  Layers,
  Globe,
  ShieldCheck,
  Zap,
  Code,
  Eye,
  MessageSquare,
  ArrowRight,
  RefreshCw,
  FolderSync,
  FileArchive,
  Download,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, WebFactoryMode } from './webStudioTypes';
import { WebLiveSandboxChat } from './WebLiveSandboxChat';
import { WebBuilderTab } from './WebBuilderTab';
import { WebClonerTab } from './WebClonerTab';
import { WebAuditorTab } from './WebAuditorTab';
import { WebPremiumReactGeneratorTab } from './WebPremiumReactGeneratorTab';
import { WebZipImportModal } from './WebZipImportModal';
import { WebUniversalExportModal } from './WebUniversalExportModal';

interface WebFactoryStudioViewProps {
  apiKeys?: ApiKeyRecord[];
  initialMode?: WebFactoryMode;
}

// Initial Starter Project
const DEFAULT_STARTER_FILES: WebProjectFile[] = [
  {
    path: 'index.html',
    content: `<!DOCTYPE html>
<html lang="fr" class="dark scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Studio Web 360° — Usine de Création IA</title>
  <meta name="description" content="Créez, clonez, auditez et modifiez vos sites web en direct avec l'IA.">
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#090b14] text-slate-100 font-['Plus_Jakarta_Sans'] antialiased min-h-screen selection:bg-amber-500 selection:text-black">
  <!-- Navigation Sticky -->
  <header class="sticky top-0 z-50 backdrop-blur-xl bg-[#090b14]/80 border-b border-white/[0.08]">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="h-9 w-9 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-black font-black text-lg shadow-lg shadow-amber-500/20">
          ⚡
        </div>
        <span class="font-extrabold text-lg text-white tracking-tight">Usine<span class="text-amber-400">Web</span></span>
      </div>
      <nav class="hidden md:flex items-center gap-8 text-sm font-medium text-slate-300">
        <a href="#features" class="hover:text-amber-400 transition-colors">Fonctionnalités</a>
        <a href="#pricing" class="hover:text-amber-400 transition-colors">Tarifs</a>
        <a href="#contact" class="hover:text-amber-400 transition-colors">Contact</a>
      </nav>
      <div class="flex items-center gap-3">
        <a href="#pricing" class="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold text-xs sm:text-sm hover:scale-105 active:scale-95 transition-all shadow-lg shadow-amber-500/20">
          Explorer la Démo
        </a>
      </div>
    </div>
  </header>

  <!-- Hero Section -->
  <section class="relative pt-20 pb-20 px-4 sm:px-6 max-w-5xl mx-auto text-center">
    <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-6">
      <span class="h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
      Prêt pour la personnalisation par le Chat IA
    </div>
    <h1 class="text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-6 leading-tight">
      Votre Site Web Moderne <br>
      <span class="bg-gradient-to-r from-amber-400 via-orange-400 to-amber-200 bg-clip-text text-transparent">Généré et Modifiable en Direct</span>
    </h1>
    <p class="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto mb-8 leading-relaxed">
      Utilisez le panneau de discussion IA à droite pour demander n'importe quelle modification visuelle ou fonctionnelle en langage naturel.
    </p>
    <div class="flex items-center justify-center gap-4">
      <a href="#features" class="px-6 py-3 rounded-xl bg-amber-500 text-black font-bold text-xs sm:text-sm hover:scale-105 transition-all shadow-lg">
        Découvrir les fonctionnalités &rarr;
      </a>
    </div>
  </section>

  <!-- Features Grid -->
  <section id="features" class="py-16 px-4 sm:px-6 max-w-5xl mx-auto">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="p-6 rounded-2xl bg-[#111422] border border-white/[0.08] hover:border-amber-500/40 transition-all">
        <div class="text-2xl mb-3">🎨</div>
        <h3 class="text-base font-bold text-white mb-2">Design Tailwind CSS</h3>
        <p class="text-xs text-slate-400">Structure responsive moderne avec palette soignée et typographie fluide.</p>
      </div>
      <div class="p-6 rounded-2xl bg-[#111422] border border-white/[0.08] hover:border-amber-500/40 transition-all">
        <div class="text-2xl mb-3">💬</div>
        <h3 class="text-base font-bold text-white mb-2">Chat IA en Direct</h3>
        <p class="text-xs text-slate-400">Demandez des ajustements de couleurs, sections, formulaires et animations.</p>
      </div>
      <div class="p-6 rounded-2xl bg-[#111422] border border-white/[0.08] hover:border-amber-500/40 transition-all">
        <div class="text-2xl mb-3">📦</div>
        <h3 class="text-base font-bold text-white mb-2">Export ZIP Clé en Main</h3>
        <p class="text-xs text-slate-400">Téléchargez le projet propre prêt à être hébergé sur n'importe quel serveur.</p>
      </div>
    </div>
  </section>

  <footer class="border-t border-white/[0.08] py-8 text-center text-xs text-slate-500">
    &copy; 2026 Usine Web Studio. Tous droits réservés.
  </footer>
  <script src="script.js"></script>
</body>
</html>`,
  },
  {
    path: 'style.css',
    content: `/* Custom Polish */
html {
  color-scheme: dark;
}`,
  },
  {
    path: 'script.js',
    content: `// Client interactions
console.log("Usine Web ready!");`,
  },
];

export const WebFactoryStudioView: React.FC<WebFactoryStudioViewProps> = ({
  apiKeys = [],
  initialMode = 'chat_sandbox',
}) => {
  const [currentMode, setCurrentMode] = useState<WebFactoryMode>(initialMode);
  const [projectFiles, setProjectFiles] = useState<WebProjectFile[]>(DEFAULT_STARTER_FILES);
  const [projectName, setProjectName] = useState<string>('Studio Web Project');
  const [isZipModalOpen, setIsZipModalOpen] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);

  // Callback when a project is generated or loaded
  const handleLoadProject = (newFiles: WebProjectFile[], name: string) => {
    setProjectFiles(newFiles);
    setProjectName(name);
    setCurrentMode('chat_sandbox');
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#080a12] text-white overflow-hidden">
      {/* Universal Web Factory Navigation Header */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-[#0d101c] border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-400 flex items-center justify-center text-black font-black text-sm shadow-md shadow-amber-500/20">
            🏗️
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                Usine Web 360° &amp; Studio IA
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold uppercase tracking-wide">
                Unified Suite
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 hidden sm:block">
              Constructeur, Cloneur d'URL, Auditeur &amp; Éditeur Chat en direct
            </p>
          </div>
        </div>

        {/* Action and Mode Switcher */}
        <div className="flex items-center gap-2">
          {/* ZIP Importer Button */}
          <button
            onClick={() => setIsZipModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/35 text-blue-300 hover:bg-blue-500/25 text-xs font-bold transition-all shadow-sm cursor-pointer"
            title="Importer une archive ZIP (WordPress, Node.js, Hostinger, HTML) pour l'analyser et la reproduire"
          >
            <FileArchive className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Importer ZIP</span>
          </button>

          {/* Universal Multi-Format Export Button (Next.js 16 + PHP 8 Hostinger, etc.) */}
          <button
            onClick={() => setIsExportModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold transition-all shadow-sm cursor-pointer"
            title="Exporter le site : Next.js 16 + PHP 8 Hostinger, ZIP Statique, Thème WordPress, etc."
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Exporter (Next.js &amp; Hostinger)</span>
            <span className="sm:hidden">Export</span>
          </button>

          {/* 5-Pillar Mode Switcher Tabs */}
          <div className="flex items-center bg-[#07090e] p-1 rounded-2xl border border-white/[0.08] shadow-inner">
          <button
            onClick={() => setCurrentMode('chat_sandbox')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              currentMode === 'chat_sandbox'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-md shadow-amber-500/20'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Google Studio &amp; MOA</span>
            <span className="sm:hidden">Studio</span>
          </button>

          <button
            onClick={() => setCurrentMode('builder')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              currentMode === 'builder'
                ? 'bg-gradient-to-r from-blue-500 to-cyan-500 text-black shadow-md shadow-blue-500/20'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Prototype HTML Rapide</span>
            <span className="sm:hidden">HTML</span>
          </button>

          <button
            onClick={() => setCurrentMode('cloner')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              currentMode === 'cloner'
                ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-black shadow-md shadow-purple-500/20'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cloneur d'URL &amp; IA</span>
            <span className="sm:hidden">Cloner</span>
          </button>

          <button
            onClick={() => setCurrentMode('auditor')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              currentMode === 'auditor'
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-black shadow-md shadow-emerald-500/20'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Analyseur &amp; Correcteur</span>
            <span className="sm:hidden">Audit</span>
          </button>

          <button
            onClick={() => setCurrentMode('premium_generator')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              currentMode === 'premium_generator'
                ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-300 text-black shadow-md shadow-amber-500/20'
                : 'text-amber-400/90 hover:text-amber-300 hover:bg-white/[0.04]'
            }`}
          >
            <Zap className="h-3.5 w-3.5 fill-amber-400" />
            <span className="hidden sm:inline">Usine React 19 &amp; Modules</span>
            <span className="sm:hidden">React 19</span>
          </button>
        </div>
      </div>
    </div>

      {/* Main Container Render based on Mode */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {currentMode === 'chat_sandbox' && (
          <WebLiveSandboxChat
            files={projectFiles}
            onFilesChange={(newFiles) => setProjectFiles(newFiles)}
            projectName={projectName}
            onProjectNameChange={setProjectName}
            apiKeys={apiKeys}
            onOpenBuilder={() => setCurrentMode('builder')}
            onOpenCloner={() => setCurrentMode('cloner')}
            onOpenAuditor={() => setCurrentMode('auditor')}
            onOpenPremiumGenerator={() => setCurrentMode('premium_generator')}
          />
        )}

        {currentMode === 'builder' && (
          <WebBuilderTab
            onProjectCreated={handleLoadProject}
            apiKeys={apiKeys}
          />
        )}

        {currentMode === 'cloner' && (
          <WebClonerTab
            onProjectCreated={handleLoadProject}
            apiKeys={apiKeys}
          />
        )}

        {currentMode === 'auditor' && (
          <WebAuditorTab
            onOpenLiveStudioWithFiles={handleLoadProject}
            apiKeys={apiKeys}
            onOpenPremiumGenerator={() => setCurrentMode('premium_generator')}
          />
        )}

        {currentMode === 'premium_generator' && (
          <WebPremiumReactGeneratorTab
            onOpenLiveStudioWithFiles={handleLoadProject}
            apiKeys={apiKeys}
          />
        )}
      </div>

      {/* Universal ZIP Import & Analysis Modal */}
      <WebZipImportModal
        isOpen={isZipModalOpen}
        onClose={() => setIsZipModalOpen(false)}
        onProjectLoaded={(files, name) => handleLoadProject(files, name)}
      />

      {/* Universal Export Modal (Next.js 16 + PHP 8 Hostinger, etc.) */}
      <WebUniversalExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        files={projectFiles}
        projectName={projectName}
      />
    </div>
  );
};
