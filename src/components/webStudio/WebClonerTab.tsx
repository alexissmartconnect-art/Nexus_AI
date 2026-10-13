import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Globe,
  Search,
  Sparkles,
  Layers,
  ArrowRight,
  ExternalLink,
  Shield,
  Palette,
  CheckCircle2,
  Code,
  Zap,
  Terminal,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { WebCloneInspectionResult, TargetStack, TargetTheme } from '../../types/webClone';
import { generateCompleteProjectFiles } from '../../lib/webCloneGenerator';
import { WebProjectFile } from './webStudioTypes';

interface WebClonerTabProps {
  onProjectCreated: (files: WebProjectFile[], name: string) => void;
  apiKeys?: ApiKeyRecord[];
}

const DEMO_URLS = [
  { label: 'Stripe (Fintech SaaS)', url: 'https://stripe.com', archetype: 'saas' },
  { label: 'L\'Ambroisie (Haute Gastronomie & Carte)', url: 'https://ambroisie-paris.com', archetype: 'restaurant' },
  { label: 'Aesop (E-Commerce Soins & Panier)', url: 'https://aesop.com', archetype: 'ecommerce' },
  { label: 'Studio Thomas (Portfolio & Galerie)', url: 'https://studio-thomas.com', archetype: 'portfolio' },
  { label: 'Linear App (SaaS Dark & Organisation)', url: 'https://linear.app', archetype: 'saas' },
];

export const WebClonerTab: React.FC<WebClonerTabProps> = ({
  onProjectCreated,
  apiKeys = [],
}) => {
  const [targetUrl, setTargetUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [progressStatus, setProgressStatus] = useState('');
  const [cloneResult, setCloneResult] = useState<WebCloneInspectionResult | null>(null);
  const [targetStack, setTargetStack] = useState<TargetStack>('html_tailwind');
  const [targetTheme, setTargetTheme] = useState<TargetTheme>('auto');

  // Trigger web clone inspection
  const handleInspect = async (urlToInspect?: string) => {
    const finalUrl = (urlToInspect || targetUrl).trim();
    if (!finalUrl || isLoading) return;

    setIsLoading(true);
    setProgressStatus('🌐 Connexion à l’URL et extraction du code source...');

    try {
      const res = await fetch('/api/web-clone/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: finalUrl }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Erreur d’accès à l'URL (${res.status})`);
      }

      setProgressStatus('🧠 Rétro-ingénierie du Design System et détection des technologies...');
      const data: WebCloneInspectionResult = await res.json();
      setCloneResult(data);
    } catch (err: any) {
      alert(`Erreur de clonage : ${err?.message || 'Impossible de cloner cette URL'}`);
    } finally {
      setIsLoading(false);
      setProgressStatus('');
    }
  };

  // Direct 1-Click Clone & Open in Live Studio
  const handleDirectCloneAndOpen = async (overrideUrl?: string) => {
    const raw = (overrideUrl || targetUrl).trim();
    if (!raw) return;

    const finalUrl = raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
    setIsLoading(true);
    setProgressStatus(`🌐 Connexion à ${finalUrl} & Extraction...`);

    try {
      const res = await fetch('/api/web-clone/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: finalUrl }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Erreur d’accès à l'URL (${res.status})`);
      }

      setProgressStatus('⚡ Rétro-ingénierie & Génération du code source en direct...');
      const data: WebCloneInspectionResult = await res.json();
      setCloneResult(data);

      const detectedArch = data.extractedContent?.archetype || 'saas';
      const generated = generateCompleteProjectFiles(data, {
        targetStack,
        targetTheme,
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
      });

      const finalProjectFiles: WebProjectFile[] = Object.entries(generated.files).map(([path, content]) => ({
        path,
        content,
        size: new Blob([content]).size,
        isModified: true,
      }));

      const titleStr = typeof data.title === 'string' && data.title.trim() ? data.title : 'Site Web';
      onProjectCreated(finalProjectFiles, `Clone ${titleStr}`);
    } catch (err: any) {
      alert(`Erreur de clonage : ${err?.message || 'Impossible de cloner cette URL'}`);
    } finally {
      setIsLoading(false);
      setProgressStatus('');
    }
  };

  // Convert clone result to project files and open in live studio
  const handleOpenInLiveStudio = () => {
    if (!cloneResult) return;

    const detectedArch = cloneResult.extractedContent?.archetype || 'saas';

    const generated = generateCompleteProjectFiles(cloneResult, {
      targetStack,
      targetTheme,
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
    });

    const finalProjectFiles: WebProjectFile[] = Object.entries(generated.files).map(([path, content]) => ({
      path,
      content,
      size: new Blob([content]).size,
      isModified: true,
    }));

    const titleStr = typeof cloneResult.title === 'string' ? cloneResult.title : 'Site Web';
    onProjectCreated(finalProjectFiles, `Clone ${titleStr}`);
  };

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8 overflow-y-auto">
      {/* Header */}
      <div className="relative rounded-3xl border border-purple-500/30 bg-gradient-to-r from-purple-500/10 via-[#121626] to-blue-500/10 p-6 sm:p-8 shadow-2xl overflow-hidden">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 text-xs font-bold">
            <Globe className="h-3.5 w-3.5" />
            Cloneur &amp; Rétro-Ingénieur d'URL Web
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Inspectez, clonez et réinventez <br />
            <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-amber-300 bg-clip-text text-transparent">
              n'importe quel site web en 1 clic
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Entrez une adresse web pour analyser son architecture, extraire sa palette graphique et générer une version propre prête à être modifiée dans l'**Éditeur Chat en direct**.
          </p>
        </div>
      </div>

      {/* URL Input Box */}
      <div className="p-6 rounded-3xl bg-[#10131f] border border-white/[0.08] shadow-xl space-y-4">
        <label className="text-xs font-semibold text-zinc-300">
          URL du site web à cloner &amp; inspecter :
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <input
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleInspect()}
              placeholder="https://exemple.com"
              className="w-full bg-[#080a12] border border-white/[0.12] rounded-xl pl-10 pr-4 py-3 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-purple-400 transition-all"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleDirectCloneAndOpen()}
              disabled={!targetUrl.trim() || isLoading}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-extrabold text-xs sm:text-sm shadow-lg shadow-amber-500/25 hover:scale-105 active:scale-95 transition-all disabled:opacity-40 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              title="Cloner le site et l'ouvrir instantanément dans le visualisateur en direct"
            >
              <Zap className="h-4 w-4 fill-black" />
              <span>Cloner &amp; Lancer en Direct</span>
            </button>

            <button
              onClick={() => handleInspect()}
              disabled={!targetUrl.trim() || isLoading}
              className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs sm:text-sm border border-white/10 hover:border-white/20 transition-all disabled:opacity-40 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
              title="Inspecter le code source et le design system avant de générer"
            >
              {isLoading ? (
                <>
                  <Sparkles className="h-4 w-4 animate-spin text-amber-400" />
                  <span>{progressStatus || 'Inspection...'}</span>
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  <span className="hidden sm:inline">Inspecter d'abord</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick Demo URLs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-zinc-500">Exemples rapides :</span>
          {DEMO_URLS.map((demo, idx) => (
            <button
              key={idx}
              onClick={() => {
                setTargetUrl(demo.url);
                handleDirectCloneAndOpen(demo.url);
              }}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 hover:text-amber-300 border border-white/[0.06] transition-all cursor-pointer flex items-center gap-1"
              title={`Cloner directement ${demo.label}`}
            >
              <span>{demo.label}</span>
              <span className="text-[10px] text-zinc-500">({demo.archetype})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Clone Result Card & Action */}
      {cloneResult && (
        <div className="p-6 rounded-3xl bg-[#10131f] border border-purple-500/30 shadow-2xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold mb-1">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Inspection Réussie
              </div>
              <h2 className="text-xl font-bold text-white">{cloneResult.title || cloneResult.url}</h2>
              <p className="text-xs text-zinc-400">{cloneResult.description || cloneResult.url}</p>
            </div>

            <button
              onClick={handleOpenInLiveStudio}
              className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-black text-sm shadow-xl shadow-amber-500/30 hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
            >
              <Sparkles className="h-4 w-4" />
              <span>Ouvrir dans le Studio Chat &amp; Modifier &rarr;</span>
            </button>
          </div>

          {/* Tech Stack & Design DNA Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            {/* Techs */}
            <div className="p-4 rounded-2xl bg-[#090b12] border border-white/[0.06] space-y-2">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                <Code className="h-3.5 w-3.5 text-purple-400" />
                Technologies Détectées ({cloneResult.technologies?.length || 0})
              </h3>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {cloneResult.technologies?.slice(0, 8).map((t, idx) => (
                  <span key={idx} className="px-2 py-1 rounded bg-white/[0.06] text-xs text-zinc-300">
                    {t.name}
                  </span>
                ))}
              </div>
            </div>

            {/* Design System & Colors */}
            <div className="p-4 rounded-2xl bg-[#090b12] border border-white/[0.06] space-y-2">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                <Palette className="h-3.5 w-3.5 text-pink-400" />
                Palette &amp; Couleurs
              </h3>
              <div className="flex items-center gap-2 pt-1">
                {cloneResult.designSystem?.palette?.slice(0, 5).map((col, idx) => (
                  <div
                    key={idx}
                    style={{ backgroundColor: col.hex }}
                    className="h-7 w-7 rounded-lg border border-white/20 shadow-sm"
                    title={col.hex}
                  />
                ))}
              </div>
            </div>

            {/* Stack Target */}
            <div className="p-4 rounded-2xl bg-[#090b12] border border-white/[0.06] space-y-2">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                Format de Sortie
              </h3>
              <select
                value={targetStack}
                onChange={(e) => setTargetStack(e.target.value as any)}
                className="w-full bg-[#121524] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="html_tailwind">HTML5 Sémantique &amp; Tailwind CSS</option>
                <option value="react_vite">React 19 &amp; Vite Component</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
