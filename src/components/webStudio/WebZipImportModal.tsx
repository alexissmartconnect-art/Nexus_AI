import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload,
  FileArchive,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowRight,
  X,
  Code,
  Globe,
  Download,
  FolderOpen,
  Layers,
  Cpu,
  RefreshCw,
} from 'lucide-react';
import { WebProjectFile } from './webStudioTypes';
import {
  analyzeAndExtractZip,
  ZipImportError,
  createDemoZipBlob,
  ZipAnalysisResult,
  DetectedProjectType,
} from './zipProjectAnalyzer';

interface WebZipImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProjectLoaded: (files: WebProjectFile[], projectName: string, analysis: ZipAnalysisResult) => void;
  onOpenExporter?: () => void;
}

export const WebZipImportModal: React.FC<WebZipImportModalProps> = ({
  isOpen,
  onClose,
  onProjectLoaded,
  onOpenExporter,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<ZipAnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDownloadingDemo, setIsDownloadingDemo] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Process a zip file
  const processZipFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setErrorMessage("Veuillez sélectionner un fichier d'archive valide se terminant par .zip.");
      return;
    }

    setErrorMessage(null);
    setIsAnalyzing(true);
    setAnalysisStep("Lecture de l'archive ZIP & décompression...");

    try {
      await new Promise((r) => setTimeout(r, 200));
      setAnalysisStep("Analyse de l'architecture (WordPress, Node.js, Hostinger, HTML)...");
      const result = await analyzeAndExtractZip(file, file.name);

      await new Promise((r) => setTimeout(r, 250));
      setAnalysisStep("Transpilation & reconstitution pour le Live Sandbox...");

      await new Promise((r) => setTimeout(r, 200));
      setAnalysisResult(result);
    } catch (err: any) {
      console.error('Erreur analyse ZIP:', err);
      setErrorMessage(
        err instanceof ZipImportError
          ? err.message
          : `Impossible d'analyser cette archive ZIP : ${err?.message || 'format corrompu ou non supporté'}.`,
      );
    } finally {
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processZipFile(e.dataTransfer.files[0]);
    }
  };

  // Load preset demo directly
  const handleLoadDemo = async (type: 'wordpress' | 'nodejs' | 'hostinger') => {
    setErrorMessage(null);
    setIsAnalyzing(true);
    setAnalysisStep(`Génération & extraction du projet démo (${type})...`);

    try {
      const { blob, filename } = await createDemoZipBlob(type);
      setAnalysisStep("Analyse et adaptation pour le studio...");
      const result = await analyzeAndExtractZip(blob, filename);
      setAnalysisResult(result);
    } catch (err: any) {
      console.error('Erreur démo ZIP:', err);
      setErrorMessage("Erreur lors de la préparation de la démo.");
    } finally {
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  // Download a demo zip to local disk
  const handleDownloadDemoZip = async (type: 'wordpress' | 'nodejs' | 'hostinger', e: React.MouseEvent) => {
    e.stopPropagation();
    setIsDownloadingDemo(type);
    try {
      const { blob, filename } = await createDemoZipBlob(type);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Erreur téléchargement démo:', err);
    } finally {
      setIsDownloadingDemo(null);
    }
  };

  // Confirm loading into studio
  const handleApplyToStudio = () => {
    if (!analysisResult) return;
    onProjectLoaded(analysisResult.files, analysisResult.projectName, analysisResult);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md animate-in fade-in">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl border border-white/15 bg-[#0f111d] p-5 sm:p-6 shadow-2xl flex flex-col overflow-hidden space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 text-xl shadow-lg shadow-amber-500/10">
              📦
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Importateur &amp; Reconstructeur de ZIP Universel
                </h2>
                <span className="hidden sm:inline-block rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Tous Hébergeurs
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Compatible Thèmes WordPress (PHP), Projets Node.js/React, Hébergement Hostinger/cPanel (.htaccess) &amp; HTML5.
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

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {errorMessage && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* If analyzing */}
          {isAnalyzing && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-4 rounded-3xl bg-[#141726]/70 border border-white/10">
              <div className="relative">
                <div className="h-16 w-16 rounded-full border-4 border-amber-500/20 border-t-amber-400 animate-spin flex items-center justify-center"></div>
                <span className="absolute inset-0 flex items-center justify-center text-xl">⚡</span>
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white tracking-wide">Analyse &amp; Reconstitution en cours...</h3>
                <p className="text-xs text-amber-300 font-mono animate-pulse">{analysisStep}</p>
              </div>
            </div>
          )}

          {/* If analysis result is ready */}
          {!isAnalyzing && analysisResult && (
            <div className="space-y-4 animate-in fade-in">
              {/* Project Card */}
              <div className="p-4 rounded-2xl bg-[#141726] border border-amber-500/40 shadow-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">{analysisResult.icon}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-extrabold text-white">{analysisResult.projectName}</h3>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${analysisResult.badgeColor}`}>
                          {analysisResult.typeLabel}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {analysisResult.stats.totalFiles} fichiers de code ({(analysisResult.stats.totalSize / 1024).toFixed(1)} Ko)
                        {analysisResult.site.assetCount > 0 && (
                          <> • {analysisResult.site.assetCount} ressources ({(analysisResult.site.assetBytes / 1048576).toFixed(1)} Mo, dont {analysisResult.site.mediaCount} audio/vidéo)</>
                        )}
                        {analysisResult.site.entryPath && <> • accueil : {analysisResult.site.entryPath}</>}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setAnalysisResult(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 text-xs text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Changer de ZIP</span>
                  </button>
                </div>

                {/* Reproduction Note */}
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs leading-relaxed flex items-start gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-amber-300">Reconstitution Sandbox Active :</strong> {analysisResult.reproductionNotes}
                  </div>
                </div>

                {analysisResult.site.warnings.length > 0 && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs leading-relaxed space-y-1" role="alert">
                    {analysisResult.site.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Analysis Insights */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Diagnostic d'architecture :</div>
                  <ul className="space-y-1">
                    {analysisResult.details.map((detail, idx) => (
                      <li key={idx} className="text-xs text-zinc-300 flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* File list preview */}
                <div className="pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Arborescence des fichiers ({analysisResult.files.length}) :
                    </span>
                    <span className="text-[10px] text-zinc-500">Prêts pour édition live &amp; Chat MOA</span>
                  </div>
                  <div className="max-h-36 overflow-y-auto rounded-xl bg-black/40 border border-white/5 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
                    {analysisResult.files.map((f, i) => (
                      <div key={i} className="flex items-center justify-between px-2 py-1 rounded bg-white/[0.02] text-zinc-300">
                        <span className="truncate">{f.path}</span>
                        <span className="text-zinc-500 text-[10px] shrink-0 ml-2">{(f.content.length / 1024).toFixed(1)}k</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Ready to Edit CTA */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-yellow-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="space-y-0.5 text-center sm:text-left">
                  <div className="text-sm font-bold text-white">Prêt pour modification en direct dans le Studio</div>
                  <div className="text-xs text-zinc-400">
                    Vous pourrez modifier le design via le Chat MOA, éditer le code, et réexporter vers Hostinger ou WordPress en 1 clic.
                  </div>
                </div>
                <button
                  onClick={handleApplyToStudio}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black text-xs sm:text-sm font-black hover:scale-105 transition-all shadow-lg shadow-amber-500/20 shrink-0"
                >
                  <span>🚀 Charger &amp; Modifier dans le Studio</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Upload Dropzone & Demo Presets if no result yet */}
          {!isAnalyzing && !analysisResult && (
            <div className="space-y-4">
              {/* Drag and Drop Zone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center space-y-3 ${
                  isDragging
                    ? 'border-amber-400 bg-amber-500/10 scale-[0.99]'
                    : 'border-white/15 bg-[#141726]/60 hover:border-amber-500/40 hover:bg-[#141726]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      processZipFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                />
                <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 text-2xl shadow-lg shadow-amber-500/10">
                  <Upload className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-white">
                    Glissez-déposez votre archive ZIP ici
                  </h3>
                  <p className="text-xs text-zinc-400">
                    ou cliquez pour parcourir vos fichiers (.zip)
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <span className="px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[10px] font-bold">
                    🔷 Thème WordPress (style.css, index.php)
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                    🟢 Projet Node.js / React (package.json, src/)
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                    🌐 Site Statique Hostinger &amp; cPanel (.htaccess)
                  </span>
                </div>
              </div>

              {/* 1-Click Demo ZIP Presets */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Tester immédiatement avec un projet Démo en 1 clic :
                  </span>
                  <span className="text-[10px] text-zinc-500">Pas besoin d'avoir un fichier ZIP sous la main</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Demo 1: WordPress Theme */}
                  <div
                    onClick={() => handleLoadDemo('wordpress')}
                    className="p-3.5 rounded-2xl bg-[#141726] border border-white/10 hover:border-blue-500/50 hover:bg-blue-500/5 transition-all cursor-pointer flex flex-col justify-between space-y-2 group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xl">🏨</span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 text-[9px] font-bold border border-blue-500/30">
                          Thème WordPress
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white group-hover:text-blue-300 transition-colors">
                        Lumina Palace Hotel
                      </h4>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                        Thème WP complet (style.css, header.php, front-page.php, functions.php).
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                      <span className="text-[10px] font-bold text-blue-400 group-hover:underline">
                        Tester ce thème &rarr;
                      </span>
                      <button
                        onClick={(e) => handleDownloadDemoZip('wordpress', e)}
                        title="Télécharger l'archive ZIP sur mon ordinateur"
                        className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-[10px] flex items-center gap-1"
                      >
                        <Download className="h-3 w-3" />
                        <span>{isDownloadingDemo === 'wordpress' ? '...' : 'ZIP'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Demo 2: Node.js & React */}
                  <div
                    onClick={() => handleLoadDemo('nodejs')}
                    className="p-3.5 rounded-2xl bg-[#141726] border border-white/10 hover:border-emerald-500/50 hover:bg-emerald-500/5 transition-all cursor-pointer flex flex-col justify-between space-y-2 group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xl">⚡</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-bold border border-emerald-500/30">
                          Node.js &amp; React
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors">
                        Cloud Analytics SaaS
                      </h4>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                        Dashboard moderne avec package.json, App.tsx, composants et métriques.
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                      <span className="text-[10px] font-bold text-emerald-400 group-hover:underline">
                        Tester ce projet &rarr;
                      </span>
                      <button
                        onClick={(e) => handleDownloadDemoZip('nodejs', e)}
                        title="Télécharger l'archive ZIP sur mon ordinateur"
                        className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-[10px] flex items-center gap-1"
                      >
                        <Download className="h-3 w-3" />
                        <span>{isDownloadingDemo === 'nodejs' ? '...' : 'ZIP'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Demo 3: Hostinger Static */}
                  <div
                    onClick={() => handleLoadDemo('hostinger')}
                    className="p-3.5 rounded-2xl bg-[#141726] border border-white/10 hover:border-amber-500/50 hover:bg-amber-500/5 transition-all cursor-pointer flex flex-col justify-between space-y-2 group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xl">🌐</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[9px] font-bold border border-amber-500/30">
                          Hostinger &amp; cPanel
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white group-hover:text-amber-300 transition-colors">
                        Nexus Digital Agency
                      </h4>
                      <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                        Site vitrine avec index.html, style.css et .htaccess haute performance.
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/5">
                      <span className="text-[10px] font-bold text-amber-400 group-hover:underline">
                        Tester ce site &rarr;
                      </span>
                      <button
                        onClick={(e) => handleDownloadDemoZip('hostinger', e)}
                        title="Télécharger l'archive ZIP sur mon ordinateur"
                        className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white text-[10px] flex items-center gap-1"
                      >
                        <Download className="h-3 w-3" />
                        <span>{isDownloadingDemo === 'hostinger' ? '...' : 'ZIP'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs">
          <span className="text-zinc-500 text-[11px]">
            Décompression &amp; analyse 100% locale et sécurisée dans votre navigateur.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
