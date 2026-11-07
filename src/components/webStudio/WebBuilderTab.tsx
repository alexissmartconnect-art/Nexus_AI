import { ProgressBar } from '../ProgressBar';
import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  Layers,
  Zap,
  ArrowRight,
  Palette,
  Check,
  Layout,
  Smartphone,
  ShieldCheck,
  Store,
  Briefcase,
  User,
  Coffee,
  Globe,
  Flame,
  FileCode,
  Sliders,
  CreditCard,
  Calendar,
  Mail,
  Bot,
  ShoppingCart,
  Languages,
  Lock,
} from 'lucide-react';
import { ApiKeyRecord } from '../../types';
import { SiteTemplatePreset, WebProjectFile } from './webStudioTypes';
import { generateWebsiteFromPrompt } from './webStudioAiService';
import { TEMPLATE_PRESETS } from './webTemplatesData';
import { WEB_MODEL_OPTIONS } from '../../lib/webStudioFree';

interface WebBuilderTabProps {
  onProjectCreated: (files: WebProjectFile[], name: string) => void;
  apiKeys?: ApiKeyRecord[];
}

const COMPONENT_OPTIONS = [
  { id: 'hero', label: '🚀 Hero Immersif & CTA d’Impact' },
  { id: 'features', label: '⚡ Grille Fonctionnalités & Bento Box' },
  { id: 'payment', label: '💳 Module Paiement Stripe & Checkout' },
  { id: 'agenda', label: '📅 Module Agenda & Réservations' },
  { id: 'mail', label: '✉️ Module Contact & Envoi Mail' },
  { id: 'chatbot', label: '🤖 Assistant IA Live & Support' },
  { id: 'cart', label: '🛍️ Panier E-Commerce & Slide-Over' },
  { id: 'pricing', label: '📊 Grille Tarifs & Toggle Mensuel/Annuel' },
  { id: 'testimonials', label: '⭐ Témoignages & Preuve Sociale' },
  { id: 'faq', label: '❓ FAQ Accordéons Interactifs' },
  { id: 'dark_mode', label: '🌙 Sélecteur Dark / Light Mode' },
  { id: 'multilingual', label: '🌐 Sélecteur Multilingue (FR/EN)' },
  { id: 'gdpr', label: '🔒 Bannière Cookies & RGPD' },
  { id: 'gallery', label: '🖼️ Galerie / Portfolio Filtrable' },
];

export const WebBuilderTab: React.FC<WebBuilderTabProps> = ({
  onProjectCreated,
  apiKeys = [],
}) => {
  const [customPrompt, setCustomPrompt] = useState('');
  const [selectedTheme, setSelectedTheme] = useState<'dark' | 'light' | 'cyber' | 'glass'>('dark');
  const [selectedCategory, setSelectedCategory] = useState('saas');
  const [selectedComponents, setSelectedComponents] = useState<string[]>([
    'hero',
    'features',
    'payment',
    'agenda',
    'mail',
    'pricing',
    'testimonials',
    'faq',
    'dark_mode',
    'chatbot',
  ]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState('');
  const [selectedModel, setSelectedModel] = useState('auto');

  const toggleComponent = (id: string) => {
    setSelectedComponents((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  // Launch template directly
  const handleSelectTemplate = (tpl: SiteTemplatePreset) => {
    if (tpl.defaultFiles && tpl.defaultFiles.length > 0) {
      onProjectCreated(tpl.defaultFiles, tpl.title);
    } else {
      handleGenerateCustom(tpl.prompt, tpl.category, tpl.theme, tpl.title);
    }
  };

  // Generate site with AI from user prompt
  const handleGenerateCustom = async (
    promptToUse?: string,
    catToUse?: string,
    themeToUse?: 'dark' | 'light' | 'cyber' | 'glass',
    customTitle?: string
  ) => {
    const p = (promptToUse || customPrompt).trim();
    if (!p || isGenerating) return;

    setIsGenerating(true);
    setGenerationProgress('🎨 Architecture du design system et des modules interactifs...');

    try {
      const result = await generateWebsiteFromPrompt({
        prompt: p,
        category: catToUse || selectedCategory,
        theme: themeToUse || selectedTheme,
        includeComponents: selectedComponents,
        model: selectedModel,
        apiKeys,
        onProgress: (status) => setGenerationProgress(status),
      });

      onProjectCreated(result.updatedFiles, customTitle || p.slice(0, 30));
    } catch (err: any) {
      alert(`Erreur de génération : ${err?.message || 'Erreur inconnue'}`);
    } finally {
      setIsGenerating(false);
      setGenerationProgress('');
    }
  };

  const [templateFilter, setTemplateFilter] = useState<'all' | 'minimal' | 'interactive' | 'cyber' | '3d'>('all');

  const filteredTemplates = TEMPLATE_PRESETS.filter((tpl) => {
    if (templateFilter === 'all') return true;
    if (templateFilter === '3d') return tpl.id.startsWith('3d_');
    if (templateFilter === 'minimal') return tpl.id.includes('minimal');
    if (templateFilter === 'interactive') return tpl.id.includes('interactive') || tpl.id.includes('spotlight');
    if (templateFilter === 'cyber') return tpl.id.includes('cyber');
    return true;
  });

  return (
    <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-10 overflow-y-auto">
      {/* Hero Welcome Banner */}
      <div className="relative rounded-3xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-[#121626] to-purple-500/10 p-6 sm:p-8 shadow-2xl overflow-hidden">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold">
            <Sparkles className="h-3.5 w-3.5" />
            Usine de Création Web Haute Fidélité (Norme Studio Pro)
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Générez des sites web d'exception <br />
            <span className="bg-gradient-to-r from-amber-400 via-orange-400 to-amber-200 bg-clip-text text-transparent">
              avec modules Mail, Paiement &amp; Agenda
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Créez des applications web complètes au design Awwwards / Apple / Stripe, équipées de composants interactifs opérationnels : validation de paiement sécurisé, réservation en ligne, chatbot IA et formulaires vérifiés.
          </p>
        </div>
      </div>

      {/* SECTION 1: Ready-to-use Template Presets Grid */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
              <span>🚀</span>
              <span>Architectures Prêtes à l'Emploi</span>
            </h2>
            <p className="text-xs text-zinc-400">Sélectionnez un modèle ou ouvrez-le directement dans le Studio Live</p>
          </div>

          {/* Template Style Filters */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setTemplateFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                templateFilter === 'all'
                  ? 'bg-amber-500 text-black border-amber-500'
                  : 'bg-[#10131e] text-zinc-400 border-white/[0.08] hover:text-white'
              }`}
            >
              Tous les Templates
            </button>
            <button onClick={() => setTemplateFilter('3d')} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${templateFilter === '3d' ? 'bg-amber-500 text-black border-amber-500' : 'bg-[#10131e] text-zinc-400 border-white/[0.08] hover:text-white'}`}>
              3D interactive
            </button>
            <button
              onClick={() => setTemplateFilter('minimal')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                templateFilter === 'minimal'
                  ? 'bg-amber-500 text-black border-amber-500'
                  : 'bg-[#10131e] text-zinc-400 border-white/[0.08] hover:text-white'
              }`}
            >
              🌿 Simple &amp; Design
            </button>
            <button
              onClick={() => setTemplateFilter('interactive')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                templateFilter === 'interactive'
                  ? 'bg-amber-500 text-black border-amber-500'
                  : 'bg-[#10131e] text-zinc-400 border-white/[0.08] hover:text-white'
              }`}
            >
              ✨ Haute Interactivité
            </button>
            <button
              onClick={() => setTemplateFilter('cyber')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                templateFilter === 'cyber'
                  ? 'bg-amber-500 text-black border-amber-500'
                  : 'bg-[#10131e] text-zinc-400 border-white/[0.08] hover:text-white'
              }`}
            >
              ⚡ Cyber Neon
            </button>
          </div>
        </div>

        {/* Template Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTemplates.map((tpl) => (
            <motion.div
              key={tpl.id}
              whileHover={{ y: -4, scale: 1.01 }}
              transition={{ duration: 0.2 }}
              className="group relative flex flex-col justify-between rounded-3xl border border-white/[0.08] bg-[#10131f] hover:border-amber-400/40 p-6 shadow-xl transition-all overflow-hidden"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-bold">
                    {tpl.badge}
                  </span>
                  <span className="text-xs uppercase tracking-wider text-zinc-500 font-semibold">{tpl.category}</span>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors">
                    {tpl.title}
                  </h3>
                  <p className="mt-2 text-xs text-zinc-400 leading-relaxed line-clamp-3">
                    {tpl.description}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2">
                  {tpl.tags.slice(0, 4).map((tag, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-md bg-white/[0.04] text-[10px] text-zinc-300">
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-6 mt-4 border-t border-white/[0.06] flex items-center justify-between">
                <span className="text-[11px] text-zinc-400 font-medium">Prêt pour Studio Live</span>
                <button
                  onClick={() => handleSelectTemplate(tpl)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 active:scale-95 transition-all shadow-md shadow-amber-500/20"
                >
                  <span>Lancer</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* SECTION 2: High-End Custom AI Generator Box */}
      <div className="p-6 sm:p-8 rounded-3xl bg-[#10131f] border border-amber-500/30 shadow-2xl space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400 font-bold text-base shadow-inner">
              ✨
            </span>
            <div>
              <h2 className="text-lg font-bold text-white">Générateur Haute Fidélité sur-mesure</h2>
              <p className="text-xs text-zinc-400">Normes Awwwards, Stripe &amp; Apple — Code multi-fichiers complet sans troncature</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-1">
              <Check className="h-3 w-3" /> Modules 100% Fonctionnels
            </span>
          </div>
        </div>

        {/* Input prompt */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-zinc-300 flex items-center justify-between">
            <span>Décrivez votre projet, vos prestations ou l'identité de marque :</span>
            <span className="text-zinc-500 text-[11px]">Prompt enrichi automatiquement</span>
          </label>
          <textarea
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Ex: Site haut de gamme pour une clinique esthétique privée à Genève avec agenda de réservation de consultation, paiement d'acompte Stripe, présentation des médecins et formulaire de contact sécurisé..."
            rows={3}
            className="w-full bg-[#080a12] border border-white/[0.12] rounded-2xl p-4 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 transition-all leading-relaxed"
          />
        </div>

        {/* Quick Inspiration Chips */}
        <div className="space-y-2">
          <label className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">Inspirations rapides en 1 clic :</label>
          <div className="flex flex-wrap gap-2">
            {[
              {
                label: '⚖️ Cabinet d’Avocats & Consultation',
                prompt: 'Cabinet d’avocats d’affaires international avec prise de rendez-vous en ligne, paiement de consultation par carte bancaire, profils des associés et formulaire sécurisé',
                cat: 'agency',
              },
              {
                label: '🍽️ Restaurant Étoilé & Réservations',
                prompt: 'Restaurant gastronomique étoilé avec menu dégustation interactif, système complet de réservation de table en direct et privatisation',
                cat: 'restaurant',
              },
              {
                label: '🚀 SaaS IA & Checkout Stripe',
                prompt: 'Plateforme SaaS IA pour développeurs avec démonstrateur interactif, grille tarifaire dynamique et paiement Stripe intégré avec code promo',
                cat: 'saas',
              },
              {
                label: '💎 E-Commerce Luxe & Panier',
                prompt: 'Boutique en ligne de haute maroquinerie avec catalogue haute définition, tiroir panier d’achat interactif et paiement sécurisé',
                cat: 'ecommerce',
              },
            ].map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setCustomPrompt(chip.prompt);
                  setSelectedCategory(chip.cat);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-amber-500/10 hover:border-amber-500/40 border border-white/[0.08] text-zinc-300 text-xs transition-all text-left"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Theme & Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
          {/* Ambiance theme */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-amber-400" />
              Direction Artistique &amp; Thème
            </label>
            <select
              value={selectedTheme}
              onChange={(e) => setSelectedTheme(e.target.value as any)}
              className="w-full bg-[#080a12] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              <option value="dark">🌙 Sombre OLED &amp; Dégradés Modernes (Recommandé)</option>
              <option value="light">☀️ Lumineux Épuré &amp; Blanc Pur</option>
              <option value="cyber">⚡ Cyber Neon &amp; High-Tech</option>
              <option value="glass">✨ Glassmorphism &amp; Flou Moderne</option>
            </select>
          </div>

          {/* Model selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              Moteur IA d'Orchestration
            </label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full bg-[#080a12] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-amber-300 focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {WEB_MODEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Category */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
              <Layout className="h-3.5 w-3.5 text-blue-400" />
              Secteur d'Activité
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-[#080a12] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              <option value="saas">SaaS &amp; Plateforme Logicielle</option>
              <option value="agency">Cabinet Conseil, Avocats &amp; Agence</option>
              <option value="ecommerce">Boutique &amp; E-Commerce de Luxe</option>
              <option value="portfolio">Portfolio &amp; Studio Créatif</option>
              <option value="restaurant">Restaurant Gastronomique &amp; Hôtellerie</option>
              <option value="clinic">Clinique, Santé &amp; Bien-être</option>
              <option value="landing">Landing Page Produit d'Impact</option>
            </select>
          </div>
        </div>

        {/* High-Tech Component toggles */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-300">Modules technologiques &amp; composants à intégrer :</label>
            <span className="text-[11px] text-amber-400 font-semibold">{selectedComponents.length} modules actifs</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {COMPONENT_OPTIONS.map((c) => {
              const active = selectedComponents.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleComponent(c.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                    active
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm'
                      : 'bg-[#080a12] text-zinc-400 border-white/[0.08] hover:text-white hover:border-white/20'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Generate Button */}
        <div className="pt-4 flex items-center justify-between flex-wrap gap-4 border-t border-white/[0.08]">
          <div className="text-xs text-zinc-400">
            Export universel compatible <strong>Hostinger cPanel, WordPress, ZIP &amp; Vercel</strong>.
          </div>
          <button
            onClick={() => handleGenerateCustom()}
            disabled={!customPrompt.trim() || isGenerating}
            className="flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400 text-black font-extrabold text-sm shadow-xl shadow-amber-500/25 hover:scale-105 active:scale-95 transition-all disabled:opacity-40 cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Sparkles className="h-4 w-4 animate-spin" />
                <span>{generationProgress || 'Génération du site d’exception...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Générer le Site Haute Fidélité &rarr;</span>
              </>
            )}
          </button>
        </div>
        <ProgressBar
          id="webBuilderProgress"
          active={isGenerating}
          label={generationProgress || 'Génération du site…'}
        />
      </div>
    </div>
  );
};
