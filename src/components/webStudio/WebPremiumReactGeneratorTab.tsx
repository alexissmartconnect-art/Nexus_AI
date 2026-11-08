import { isExportableReactProject } from '../../lib/creationValidation';
import { accountCreation, useCreationDraft } from '../../hooks/useCreationDraft';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sparkles,
  CreditCard,
  Calendar,
  Mail,
  Layers,
  Code2,
  Eye,
  Download,
  Check,
  Copy,
  FolderOpen,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Smartphone,
  Tablet,
  Monitor,
  Zap,
  Sliders,
  FileCode,
  FileArchive,
  Info,
  Rocket,
  CheckCircle2,
  Terminal,
} from 'lucide-react';
import JSZip from 'jszip';
import { ApiKeyRecord } from '../../types';
import { WebProjectFile, PremiumSiteConfig } from './webStudioTypes';
import { generatePremiumReactProject, buildReactLivePreviewHtml } from './webStudioAiService';
import { generateHostingerNextPhpBundle } from './hostingerNextPhpGenerator';
import { WEB_MODEL_OPTIONS } from '../../lib/webStudioFree';
import { PREVIEW_SANDBOX_STUDIO, withPreviewStorageShim } from '../../lib/previewSandbox';

interface WebPremiumReactGeneratorTabProps {
  apiKeys?: ApiKeyRecord[];
  onOpenLiveStudioWithFiles?: (files: WebProjectFile[], projectName: string) => void;
}

// Preset definitions for quick 1-click configuration
const QUICK_PRESETS: {
  id: string;
  label: string;
  icon: string;
  tagline: string;
  sector: PremiumSiteConfig['sector'];
  theme: PremiumSiteConfig['theme'];
  description: string;
}[] = [
  {
    id: 'saas_b2b',
    label: 'SaaS Tech & IA',
    icon: '⚡',
    tagline: 'La plateforme intelligente qui automatise vos flux de travail',
    sector: 'saas',
    theme: 'dark_luxury',
    description: 'Paiement Stripe récurrent, Démo Calendly, Formulaire et Tarifs.',
  },
  {
    id: 'consulting_firm',
    label: 'Cabinet & Conseil',
    icon: '⚖️',
    tagline: 'Expertise stratégique et juridique au service de votre réussite',
    sector: 'consulting',
    theme: 'modern_light',
    description: 'Réservation Calendly prioritaire, Devis sur-mesure et Contact.',
  },
  {
    id: 'health_clinic',
    label: 'Santé & Clinique',
    icon: '🩺',
    tagline: 'Soins d’excellence et prise de rendez-vous en ligne simplifiée',
    sector: 'clinic',
    theme: 'modern_light',
    description: 'Agenda Calendly direct, Acompte Stripe et Formulaire médical.',
  },
  {
    id: 'agency_luxury',
    label: 'Agence & Créatif',
    icon: '💎',
    tagline: 'Design d’exception et expériences numériques mémorables',
    sector: 'agency',
    theme: 'dark_luxury',
    description: 'Hero immersif, Grille de forfaits Stripe, FAQ et Calendly.',
  },
];

const WebPremiumReactGeneratorTabInner: React.FC<WebPremiumReactGeneratorTabProps> = ({
  apiKeys = [],
  onOpenLiveStudioWithFiles,
}) => {
  // Main Configuration State
  const [config, setConfig, configStorageError, configReady] = useCreationDraft<PremiumSiteConfig>('premium-config', {
    projectName: 'Apex Studio AI',
    tagline: 'Solutions logicielles de nouvelle génération propulsées par l’IA',
    sector: 'saas',
    theme: 'dark_luxury',
    selectedModel: 'auto',
    modules: {
      contactForm: {
        enabled: true,
        service: 'web3forms',
        fields: ['name', 'email', 'phone', 'service_type', 'message'],
        includeToastNotification: true,
      },
      agendaCalendly: {
        enabled: true,
        integrationType: 'embed_inline',
        calendlyUrl: 'https://calendly.com/consultation-demo/30min',
        customFallbackEnabled: true,
      },
      stripeCheckout: {
        enabled: true,
        mode: 'interactive_card_modal',
        pricingType: 'recurring_monthly_yearly',
        samplePrice: '69',
        currency: 'EUR',
        allowPromoCode: true,
      },
      navbar: {
        enabled: true,
        sticky: true,
        includeThemeToggle: true,
        ctaText: 'Prendre RDV',
      },
      hero: {
        enabled: true,
        layout: 'split_with_mockup',
        includeInteractiveDemo: true,
      },
      pricingTable: {
        enabled: true,
        plansCount: 3,
        includeToggleMonthlyYearly: true,
      },
      faqAccordion: {
        enabled: true,
        count: 4,
      },
      testimonials: {
        enabled: true,
        ratings: true,
      },
      footer: {
        enabled: true,
        newsletter: true,
        socialLinks: true,
      },
    },
    additionalInstructions: '',
  });

  // Generation state
  const generationAbort = useRef<AbortController | null>(null);
  const [generationError, setGenerationError] = useState('');
  useEffect(() => () => generationAbort.current?.abort(), []);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string>('');
  const [generationLogs, setGenerationLogs] = useState<string[]>([]);
  const [generatedFiles, setGeneratedFiles, filesStorageError, filesReady] = useCreationDraft<WebProjectFile[]>('premium-files', []);
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('src/App.tsx');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [copiedFile, setCopiedFile] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);

  // Apply a quick preset
  const handleApplyPreset = (preset: (typeof QUICK_PRESETS)[0]) => {
    setConfig((prev) => ({
      ...prev,
      projectName: preset.label === 'SaaS Tech & IA' ? 'NovaFlow AI' : preset.label === 'Cabinet & Conseil' ? 'JurisLex Conseil' : preset.label === 'Santé & Clinique' ? 'Clinique NovaSanté' : 'Lumina Studio Créatif',
      tagline: preset.tagline,
      sector: preset.sector,
      theme: preset.theme,
    }));
  };

  // Launch Generation
  const handleStartGeneration = async () => {
    if (generationAbort.current || !configReady || !filesReady) return;
    const controller = new AbortController();
    generationAbort.current = controller;
    const timer = setTimeout(() => controller.abort(new Error('Délai de génération dépassé (90 s).')), 90000);
    setGenerationError('');
    setIsGenerating(true);
    setGenerationLogs(['Initialisation de l’architecte React / Tailwind...', 'Configuration des modules Stripe, Calendly & Contact...']);
    setGenerationProgress('Analyse architecturale du projet...');

    try {
      const result = await generatePremiumReactProject({
        config,
        apiKeys,
        signal: controller.signal,
        onProgress: (status) => {
          setGenerationProgress(status);
          setGenerationLogs((prev) => [...prev.slice(-6), status]);
        },
      });

      if (controller.signal.aborted) throw controller.signal.reason;
      if (!isExportableReactProject(result.updatedFiles)) throw new Error('Projet React incomplet : export désactivé.');
      setGeneratedFiles(result.updatedFiles);
      if (result.updatedFiles.length > 0) {
        const entry =
          result.updatedFiles.find((f) => /(^|\/)App\.(tsx|jsx|ts|js)$/.test(f.path)) ||
          result.updatedFiles.find((f) => /(^|\/)main\.(tsx|jsx|ts|js)$/.test(f.path)) ||
          result.updatedFiles[0];
        setSelectedFilePath(entry.path);
      }
      setGenerationLogs((prev) => [...prev, '✅ Squelette de site web premium généré avec succès !']);
    } catch (err: any) {
      setGenerationError(controller.signal.aborted ? 'Génération arrêtée ou délai dépassé. Tu peux réessayer.' : err?.message || 'Échec de génération');
      setGenerationLogs((prev) => [...prev, `❌ Erreur : ${err?.message || 'Échec de génération'}`]);
    } finally {
      clearTimeout(timer);
      generationAbort.current = null;
      setIsGenerating(false);
    }
  };

  // Compute live preview HTML
  const livePreviewHtml = useMemo(() => {
    if (generatedFiles.length === 0) return '';
    return buildReactLivePreviewHtml(generatedFiles, config.projectName);
  }, [generatedFiles, config.projectName]);

  // Selected file content
  const selectedFile = useMemo(() => {
    return generatedFiles.find((f) => f.path === selectedFilePath) || generatedFiles[0];
  }, [generatedFiles, selectedFilePath]);

  // Copy code to clipboard
  const handleCopyCode = () => {
    if (!selectedFile) return;
    navigator.clipboard.writeText(selectedFile.content);
    setCopiedFile(true);
    setTimeout(() => setCopiedFile(false), 2000);
  };

  // Download complete ZIP package
  const handleDownloadZip = async () => {
    if (!isExportableReactProject(generatedFiles) || isGenerating) return;
    setIsDownloadingZip(true);
    try {
      const zip = new JSZip();
      for (const file of generatedFiles) {
        zip.file(file.path, file.content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-react-tailwind.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('ZIP download error:', err);
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const [isDownloadingHostingerZip, setIsDownloadingHostingerZip] = useState(false);

  // Download production-ready Next.js 16 + PHP 8 bundle for Hostinger
  const handleDownloadHostingerZip = async () => {
    if (!isExportableReactProject(generatedFiles) || isGenerating) return;
    setIsDownloadingHostingerZip(true);
    try {
      const hostingerFiles = generateHostingerNextPhpBundle(
        generatedFiles.length > 0 ? generatedFiles : [],
        config.projectName
      );
      const zip = new JSZip();
      for (const file of hostingerFiles) {
        zip.file(file.path, file.content);
      }
      const blob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${config.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-nextjs16-hostinger-php.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Hostinger ZIP export error:', err);
    } finally {
      setIsDownloadingHostingerZip(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#07090e] text-slate-100 overflow-hidden">
      {/* Sub-header Banner */}
      <div className="px-4 sm:px-6 py-3 bg-[#0d101c] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-300 flex items-center justify-center text-black font-black text-sm shadow-md shadow-amber-500/20">
            ✨
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-white tracking-tight">
                Génération de Site Web Premium (React &amp; Tailwind)
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-extrabold uppercase">
                React 19 + Tailwind
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">
              Générez un squelette modulaire complet avec Stripe, Calendly, Formulaire de Contact et export ZIP local. Modules externes à configurer avant utilisation réelle.
            </p>
          </div>
        </div>

        {/* Quick Presets Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
          <span className="text-[11px] text-zinc-500 font-semibold shrink-0 hidden lg:inline">Inspirations :</span>
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => handleApplyPreset(p)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-amber-500/15 hover:border-amber-500/40 border border-white/[0.08] text-[11px] font-medium text-slate-300 hover:text-white transition-all shrink-0 cursor-pointer"
              title={p.description}
            >
              <span>{p.icon}</span>
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace: Left Config Panel + Right Preview & Code Panel */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT COLUMN: MODULAR CONFIGURATION PANEL */}
        <div className="w-full lg:w-[420px] xl:w-[460px] flex flex-col border-r border-white/[0.08] bg-[#090b14] overflow-y-auto shrink-0">
          <div className="p-4 sm:p-5 space-y-6">
            {/* Project Identity */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                <Sliders className="h-3.5 w-3.5" />
                <span>1. Identité &amp; Positionnement</span>
              </div>

              <div className="space-y-3 p-3.5 rounded-2xl bg-[#0f1220] border border-white/[0.06]">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Nom du Site / Marque</label>
                  <input
                    type="text"
                    value={config.projectName}
                    onChange={(e) => setConfig({ ...config, projectName: e.target.value })}
                    placeholder="Ex: Apex Studio AI"
                    className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Slogan / Proposition de valeur</label>
                  <input
                    type="text"
                    value={config.tagline}
                    onChange={(e) => setConfig({ ...config, tagline: e.target.value })}
                    placeholder="Ex: L'intelligence artificielle au service de votre croissance"
                    className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Secteur d'Activité</label>
                    <select
                      value={config.sector}
                      onChange={(e) => setConfig({ ...config, sector: e.target.value as any })}
                      className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value="saas">SaaS / High-Tech</option>
                      <option value="consulting">Conseil &amp; Juridique</option>
                      <option value="clinic">Santé &amp; Clinique</option>
                      <option value="agency">Agence Créative</option>
                      <option value="ecommerce">E-Commerce &amp; Luxe</option>
                      <option value="restaurant">Gastronomie</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400">Thème Visuel</label>
                    <select
                      value={config.theme}
                      onChange={(e) => setConfig({ ...config, theme: e.target.value as any })}
                      className="w-full bg-[#07090e] border border-white/[0.1] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value="dark_luxury">Sombre Luxe (OLED)</option>
                      <option value="modern_light">Épuré Lumineux</option>
                      <option value="cyber_neon">Cyber High-Tech</option>
                      <option value="glass_morphism">Glassmorphism</option>
                      <option value="minimalist">Minimaliste Zen</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Modular Components Configuration */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                  <Layers className="h-3.5 w-3.5" />
                  <span>2. Composants Modulaires</span>
                </div>
                <span className="text-[10px] text-zinc-500 font-semibold">Tous configurables</span>
              </div>

              {/* MODULE 1: CONTACT FORM */}
              <div className="p-3.5 rounded-2xl bg-[#0f1220] border border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center text-xs">
                      ✉️
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">Contact — service à configurer</h4>
                      <p className="text-[10px] text-slate-400">Validation temps réel, regex et notifications toast</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.contactForm.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: {
                            ...config.modules,
                            contactForm: { ...config.modules.contactForm, enabled: e.target.checked },
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {config.modules.contactForm.enabled && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">Fournisseur d'envoi</span>
                      <select
                        value={config.modules.contactForm.service}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            modules: {
                              ...config.modules,
                              contactForm: { ...config.modules.contactForm, service: e.target.value as any },
                            },
                          })
                        }
                        className="bg-[#07090e] border border-white/[0.1] rounded-lg px-2 py-1 text-[11px] text-slate-300"
                      >
                        <option value="web3forms">Web3Forms (Clé en main)</option>
                        <option value="formspree">Formspree</option>
                        <option value="emailjs">EmailJS</option>
                        <option value="custom_api">API Interne / Express</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Toast notification au succès</span>
                      <span className="text-emerald-400 font-semibold">Inclus</span>
                    </div>
                  </div>
                )}
              </div>

              {/* MODULE 2: AGENDA CALENDLY */}
              <div className="p-3.5 rounded-2xl bg-[#0f1220] border border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center text-xs">
                      📅
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">Agenda Calendly — URL à configurer</h4>
                      <p className="text-[10px] text-slate-400">Synchronisation calendrier &amp; planning dynamique</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.agendaCalendly.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: {
                            ...config.modules,
                            agendaCalendly: { ...config.modules.agendaCalendly, enabled: e.target.checked },
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-500"></div>
                  </label>
                </div>

                {config.modules.agendaCalendly.enabled && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-2 text-xs">
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">Lien de l'événement Calendly</label>
                      <input
                        type="text"
                        value={config.modules.agendaCalendly.calendlyUrl}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            modules: {
                              ...config.modules,
                              agendaCalendly: { ...config.modules.agendaCalendly, calendlyUrl: e.target.value },
                            },
                          })
                        }
                        placeholder="https://calendly.com/votre-compte/30min"
                        className="w-full bg-[#07090e] border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-blue-400"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Module de réservation autonome de secours</span>
                      <span className="text-blue-400 font-semibold">Activé</span>
                    </div>
                  </div>
                )}
              </div>

              {/* MODULE 3: STRIPE PAYMENT */}
              <div className="p-3.5 rounded-2xl bg-[#0f1220] border border-white/[0.06] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center text-xs">
                      💳
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white">Boutons &amp; Paiement (Stripe) — à configurer</h4>
                      <p className="text-[10px] text-slate-400">Carte bancaire, code promo &amp; reçu certifié</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.stripeCheckout.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: {
                            ...config.modules,
                            stripeCheckout: { ...config.modules.stripeCheckout, enabled: e.target.checked },
                          },
                        })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                {config.modules.stripeCheckout.enabled && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 text-[11px]">Type de facturation</span>
                      <select
                        value={config.modules.stripeCheckout.pricingType}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            modules: {
                              ...config.modules,
                              stripeCheckout: { ...config.modules.stripeCheckout, pricingType: e.target.value as any },
                            },
                          })
                        }
                        className="bg-[#07090e] border border-white/[0.1] rounded-lg px-2 py-1 text-[11px] text-slate-300"
                      >
                        <option value="recurring_monthly_yearly">Abonnement Mensuel / Annuel</option>
                        <option value="fixed_deposit">Acompte / Paiement Unique</option>
                        <option value="custom_quote">Paiement sur Devis</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Code promotionnel interactif ('STUDIO2026')</span>
                      <span className="text-amber-400 font-semibold">-20% Inclus</span>
                    </div>
                  </div>
                )}
              </div>

              {/* MODULES 4-8: STRUCTURAL SECTIONS */}
              <div className="p-3.5 rounded-2xl bg-[#0f1220] border border-white/[0.06] space-y-2 text-xs">
                <span className="text-[11px] font-bold text-slate-300 block mb-1">Sections Structurelles</span>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-2 rounded-xl bg-[#07090e] border border-white/[0.04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.navbar.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: { ...config.modules, navbar: { ...config.modules.navbar, enabled: e.target.checked } },
                        })
                      }
                      className="rounded text-amber-500"
                    />
                    <span className="text-[11px] text-slate-300">Navbar Sticky</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-[#07090e] border border-white/[0.04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.hero.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: { ...config.modules, hero: { ...config.modules.hero, enabled: e.target.checked } },
                        })
                      }
                      className="rounded text-amber-500"
                    />
                    <span className="text-[11px] text-slate-300">Hero Section</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-[#07090e] border border-white/[0.04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.pricingTable.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: { ...config.modules, pricingTable: { ...config.modules.pricingTable, enabled: e.target.checked } },
                        })
                      }
                      className="rounded text-amber-500"
                    />
                    <span className="text-[11px] text-slate-300">Grille Tarifs</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-xl bg-[#07090e] border border-white/[0.04] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.modules.faqAccordion.enabled}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          modules: { ...config.modules, faqAccordion: { ...config.modules.faqAccordion, enabled: e.target.checked } },
                        })
                      }
                      className="rounded text-amber-500"
                    />
                    <span className="text-[11px] text-slate-300">FAQ Accordéon</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Model Selection & Trigger Button */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-400">Modèle IA Spécialiste</span>
                <select
                  value={config.selectedModel}
                  onChange={(e) => setConfig({ ...config, selectedModel: e.target.value })}
                  className="bg-[#0f1220] border border-white/[0.1] rounded-xl px-2.5 py-1 text-xs text-amber-300 font-semibold"
                >
                  {WEB_MODEL_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleStartGeneration}
                disabled={isGenerating || !configReady || !filesReady}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400 text-black font-black text-xs sm:text-sm shadow-xl shadow-amber-500/20 hover:scale-[1.01] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-black" />
                    <span>Génération de l’application React en cours...</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4 fill-black" />
                    <span>Générer le Site Web Premium (React/Tailwind)</span>
                  </>
                )}
              </button>

              {/* Live Progress Logs */}
              {isGenerating && (
                <div className="p-3 rounded-xl bg-[#0e1222] border border-amber-500/30 space-y-1.5 animate-in fade-in">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                    <span>{generationProgress || 'Synthèse en cours...'}</span>
                  </div>
                  <div className="space-y-0.5 text-[10px] text-slate-400 font-mono">
                    {generationLogs.slice(-3).map((log, idx) => (
                      <div key={idx} className="truncate">
                        &gt; {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: PREVIEW & CODE INSPECTOR */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#07090e]">
          {/* Top Bar for Right Area */}
          <div className="px-4 py-2.5 bg-[#0a0d18] border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            {/* Tab switch between Live Preview & Code Explorer */}
            <div className="flex items-center gap-1 bg-[#07090e] p-1 rounded-xl border border-white/[0.08]">
              <button
                onClick={() => setActiveTab('preview')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'preview'
                    ? 'bg-amber-500 text-black shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Aperçu Live Interactif</span>
              </button>
              <button
                onClick={() => setActiveTab('code')}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'code'
                    ? 'bg-amber-500 text-black shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Code Source Structuré ({generatedFiles.length})</span>
              </button>
            </div>

            {/* Viewport controls for preview */}
            {activeTab === 'preview' && (
              <div className="hidden sm:flex items-center gap-1 bg-[#07090e] p-1 rounded-xl border border-white/[0.08]">
                <button
                  onClick={() => setViewportMode('desktop')}
                  className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    viewportMode === 'desktop' ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-white'
                  }`}
                  title="Écran PC / Ordinateur"
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewportMode('tablet')}
                  className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    viewportMode === 'tablet' ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-white'
                  }`}
                  title="Tablette"
                >
                  <Tablet className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setViewportMode('mobile')}
                  className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    viewportMode === 'mobile' ? 'bg-white/10 text-white' : 'text-zinc-500 hover:text-white'
                  }`}
                  title="Mobile"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Action buttons: ZIP Export & Inject into Live Studio */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadHostingerZip}
                disabled={isDownloadingHostingerZip || !isExportableReactProject(generatedFiles) || isGenerating}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30 text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-40"
                title="Générer l'archive complète Next.js 16 + PHP 8 + scripts/assemble.mjs + Tailwind 4 pour Hostinger Apache/LiteSpeed"
              >
                <Rocket className="h-3.5 w-3.5 text-emerald-400" />
                <span className="hidden sm:inline">
                  {isDownloadingHostingerZip ? 'Génération...' : 'Pack Hostinger Next.js 16 + PHP 8'}
                </span>
                <span className="sm:hidden">Hostinger</span>
              </button>

              <button
                onClick={handleDownloadZip}
                disabled={isDownloadingZip || !isExportableReactProject(generatedFiles) || isGenerating}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/35 text-blue-300 hover:bg-blue-500/25 text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-40"
                title="Télécharger l'arborescence complète React & Tailwind (package.json, README, components)"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{isDownloadingZip ? 'Archivage...' : 'ZIP React'}</span>
              </button>

              {onOpenLiveStudioWithFiles && (
                <button
                  onClick={() => onOpenLiveStudioWithFiles(generatedFiles, config.projectName)}
                  disabled={!isExportableReactProject(generatedFiles) || isGenerating}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-extrabold text-xs shadow-md shadow-amber-500/20 hover:scale-105 transition-all cursor-pointer disabled:opacity-40"
                  title="Ouvrir ce projet dans le Studio Live pour dialoguer avec l'agent MOA et affiner le design"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Ouvrir dans Studio Live</span>
                </button>
              )}
            </div>
          </div>

          {/* MAIN CONTENT VIEW: PREVIEW OR CODE EXPLORER */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {(generationError || configStorageError || filesStorageError) && <div role="alert" className="p-3 text-sm text-red-300">{generationError || configStorageError || filesStorageError}</div>}
            {isGenerating && <button className="p-2 text-amber-300" onClick={() => generationAbort.current?.abort()}>Annuler la génération</button>}
            {activeTab === 'preview' ? (
              /* LIVE PREVIEW IFRAME */
              <div className="flex-1 bg-[#030408] flex items-center justify-center p-2 sm:p-4 overflow-hidden">
                <div
                  className={`h-full bg-black rounded-2xl border border-white/[0.1] shadow-2xl overflow-hidden transition-all duration-300 flex flex-col ${
                    viewportMode === 'mobile'
                      ? 'w-[375px]'
                      : viewportMode === 'tablet'
                      ? 'w-[768px]'
                      : 'w-full'
                  }`}
                >
                  {livePreviewHtml ? (
                    <iframe
                      title="React Live Preview"
                      srcDoc={withPreviewStorageShim(livePreviewHtml)}
                      sandbox={PREVIEW_SANDBOX_STUDIO}
                      className="w-full h-full border-0 bg-[#07090e]"
                    />
                  ) : isGenerating ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                      <RefreshCw className="h-8 w-8 animate-spin text-amber-500 mb-3" />
                      <p className="text-xs">Génération du projet en cours...</p>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                      <Sparkles className="h-8 w-8 text-amber-500 mb-3" />
                      <p className="text-xs mb-1 font-semibold text-slate-300">Aucun projet généré pour l’instant</p>
                      <p className="text-[11px] mb-4 max-w-sm">
                        Configurez votre site ci-dessus puis lancez la génération. En cas d’échec,
                        le journal affiche l’erreur réelle — aucun contenu de remplacement n’est fabriqué.
                      </p>
                      <button
                        onClick={handleStartGeneration}
                        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold text-xs shadow-lg hover:scale-105 transition-all cursor-pointer"
                      >
                        <Rocket className="h-4 w-4" />
                        Générer mon site React
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* STRUCTURED CODE EXPLORER */
              <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
                {/* File Tree List */}
                <div className="w-full md:w-64 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#090c16] flex flex-col shrink-0 overflow-y-auto">
                  <div className="p-3 border-b border-white/[0.08] text-[11px] font-bold text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                    <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                    <span>Arborescence React ({generatedFiles.length})</span>
                  </div>
                  <div className="p-2 space-y-1">
                    {generatedFiles.map((file) => (
                      <button
                        key={file.path}
                        onClick={() => setSelectedFilePath(file.path)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs flex items-center justify-between transition-all cursor-pointer ${
                          selectedFilePath === file.path
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold'
                            : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <FileCode className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          <span className="truncate">{file.path}</span>
                        </div>
                        <span className="text-[10px] text-zinc-500 shrink-0">
                          {Math.round((file.content.length / 1024) * 10) / 10}k
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* File Code Viewer */}
                <div className="flex-1 flex flex-col min-h-0 bg-[#07090e] overflow-hidden">
                  <div className="px-4 py-2 border-b border-white/[0.08] bg-[#0c0f1c] flex items-center justify-between text-xs">
                    <span className="font-mono text-amber-300 font-semibold">{selectedFile?.path}</span>
                    <button
                      onClick={handleCopyCode}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-slate-300 hover:text-white transition-all cursor-pointer"
                    >
                      {copiedFile ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedFile ? 'Copié !' : 'Copier le code'}</span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-auto p-4 font-mono text-xs text-slate-300 leading-relaxed bg-[#05060b]">
                    <pre>
                      <code>{selectedFile?.content}</code>
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const WebPremiumReactGeneratorTab = accountCreation(WebPremiumReactGeneratorTabInner);
