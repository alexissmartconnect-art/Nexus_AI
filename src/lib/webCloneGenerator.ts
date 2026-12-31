import { WebCloneInspectionResult, TargetStack, TargetTheme } from '../types/webClone';

export interface GeneratedProjectBundle {
  files: { [filename: string]: string };
  primaryFile: string;
  previewHtml: string;
  summary: {
    stack: string;
    totalFiles: number;
    linesOfCode: number;
    featuresIncluded: string[];
  };
}

export function generateCompleteProjectFiles(
  result: WebCloneInspectionResult,
  options: {
    targetStack: TargetStack;
    targetTheme: TargetTheme;
    includeSections: {
      navbar: boolean;
      hero: boolean;
      bentoFeatures: boolean;
      pricing: boolean;
      testimonials: boolean;
      faq: boolean;
      footer: boolean;
      interactiveCart?: boolean;
    };
    enableAnimations: boolean;
    dmcaSafeContent: boolean;
    customPrompt?: string;
  }
): GeneratedProjectBundle {
  const { targetStack, targetTheme, includeSections, enableAnimations, dmcaSafeContent } = options;
  const files: { [filename: string]: string } = {};

  const siteTitle = result.title || 'Studio App';
  const siteDesc = result.description || 'Application web de nouvelle génération alliant performance, ergonomie et design épuré.';
  const primaryFont = result.designSystem?.typography?.primaryFont || 'Plus Jakarta Sans';

  // Determine Palette
  const isDark =
    targetTheme === 'dark_oled' ||
    targetTheme === 'cyber_glow' ||
    (targetTheme === 'auto' && result.designSystem?.hasDarkMode) ||
    targetTheme === 'glassmorphism';

  let bgHex = isDark ? '#090a0f' : '#f8fafc';
  let cardBg = isDark ? '#11131f' : '#ffffff';
  let cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)';
  let textHex = isDark ? '#f8fafc' : '#0f172a';
  let subtleText = isDark ? '#94a3b8' : '#64748b';
  let primaryHex = result.designSystem?.palette?.find((p) => p.role === 'primary')?.hex || '#6366f1';
  let accentHex = result.designSystem?.palette?.find((p) => p.role === 'accent')?.hex || '#ec4899';

  if (targetTheme === 'dark_oled') {
    bgHex = '#000000';
    cardBg = '#0a0a0c';
    cardBorder = 'rgba(255, 255, 255, 0.12)';
  } else if (targetTheme === 'light_clean') {
    bgHex = '#ffffff';
    cardBg = '#f9fafb';
    cardBorder = '#e5e7eb';
    textHex = '#111827';
    subtleText = '#4b5563';
    primaryHex = '#2563eb';
    accentHex = '#059669';
  } else if (targetTheme === 'cyber_glow') {
    bgHex = '#050508';
    cardBg = '#0b0c14';
    cardBorder = 'rgba(168, 85, 247, 0.25)';
    primaryHex = '#a855f7';
    accentHex = '#06b6d4';
  } else if (targetTheme === 'glassmorphism') {
    bgHex = '#090d16';
    cardBg = 'rgba(255, 255, 255, 0.04)';
    cardBorder = 'rgba(255, 255, 255, 0.1)';
    primaryHex = '#38bdf8';
    accentHex = '#818cf8';
  }

  // Fallback / Content extraction
  const extracted = result.extractedContent;
  const archetype = extracted?.archetype || 'saas';
  const heroBadge = extracted?.heroBadge || (archetype === 'ecommerce' ? '🛍️ Boutique & Collection' : archetype === 'restaurant' ? '🍷 Table & Gastronomie' : archetype === 'portfolio' ? '✨ Portfolio Créatif' : archetype === 'agency' ? '💼 Agence & Conseil' : `Nouveau • Version 2.0 active`);
  const heroHeadline = extracted?.heroHeadline || (archetype === 'restaurant' ? `Bienvenue au restaurant ${siteTitle}` : archetype === 'ecommerce' ? `La boutique officielle ${siteTitle}` : `Concevez des applications d'élite avec ${siteTitle}`);
  const heroSub = extracted?.heroSubheadline || siteDesc;
  const ctaMain = extracted?.ctaText || (archetype === 'ecommerce' ? 'Découvrir la collection' : archetype === 'restaurant' ? 'Réserver une table' : archetype === 'portfolio' ? 'Voir les projets' : `Démarrer gratuitement`);

  const featuresList = extracted?.features?.length
    ? extracted.features
    : archetype === 'restaurant'
    ? [
        { title: 'Produits Frais du Terroir', desc: 'Sélection rigoureuse auprès de producteurs locaux passionnés et respectueux des saisons.', badge: 'Bio & Local' },
        { title: 'Cuisine Créative & Raffinée', desc: 'Un voyage gustatif entre tradition bistronomique et techniques culinaires modernes.', badge: 'Fait Maison' },
        { title: 'Sélection de Vins d’Auteurs', desc: 'Une cave vivante avec des références de vignerons indépendants et accords mets-vins.', badge: 'Cave Élite' },
        { title: 'Ambiance Feutrée & Privatisations', desc: 'Espace chaleureux avec terrasse estivale et salon privatif pour vos événements.', badge: 'Confort' },
      ]
    : archetype === 'ecommerce'
    ? [
        { title: 'Qualité Supérieure & Finitions', desc: 'Matières premières d’exception certifiées pour une durabilité maximale.', badge: 'Artisanal' },
        { title: 'Livraison Rapide & Suivie', desc: 'Expédition sous 24h ouvrées avec emballage éco-responsable et suivi GPS.', badge: 'Express' },
        { title: 'Paiement 100% Sécurisé', desc: 'Chiffrement bancaire SSL 256-bit, Apple Pay, CB et paiement en 3x sans frais.', badge: 'Sécurité' },
        { title: 'Garantie Satisfaction 30 Jours', desc: 'Retours faciles et gratuits sans condition pendant 30 jours calendaires.', badge: 'Sérénité' },
      ]
    : archetype === 'portfolio'
    ? [
        { title: 'Direction Artistique & UI/UX', desc: 'Conception d’expériences numériques immersives récompensées par l’industrie.', badge: 'Awwwards' },
        { title: 'Identité Visuelle & Typographie', desc: 'Création de chartes graphiques fortes, mémorables et intemporelles.', badge: 'Branding' },
        { title: 'Développement Frontend Haute Voltige', desc: 'Intégration WebGL, micro-interactions 60 FPS et accessibilité inclusive.', badge: 'Code Pro' },
        { title: 'Stratégie de Marque Globale', desc: 'Accompagnement de startups et marques de luxe dans leur positionnement digital.', badge: 'Conseil' },
      ]
    : [
        {
          title: 'Architecture Haute Performance',
          desc: 'Chargement instantané, hydratation sélective et score Core Web Vitals de 100/100.',
          badge: 'Ultra-rapide',
        },
        {
          title: 'Design System Bento Grid',
          desc: 'Structure modulaire inspirée des meilleurs outils SaaS modernes avec contrastes calibrés.',
          badge: 'Épuré',
        },
        {
          title: 'Sécurité Zero-Trust & API',
          desc: 'Protection des endpoints, gestion fluide des sessions et validation stricte des données entrantes.',
          badge: 'Sécurisé',
        },
        {
          title: 'Micro-interactions Fluides',
          desc: 'Animations réactives au survol, retours tactiles immédiats et transitions ultra-douces.',
          badge: 'Interactif',
        },
      ];

  const pricingPlans = extracted?.pricingPlans?.length
    ? extracted.pricingPlans
    : [
        {
          name: 'Starter',
          monthlyPrice: '0€',
          annualPrice: '0€',
          description: 'Pour explorer les fonctionnalités et prototyper vos premières applications.',
          features: ['Accès aux composants de base', 'Export de code propre', 'Support communautaire', '1 projet actif'],
          popular: false,
          ctaText: 'Commencer',
        },
        {
          name: 'Pro Visionary',
          monthlyPrice: '29€',
          annualPrice: '24€',
          description: 'Pour les créateurs, designers et développeurs exigeants en quête de vitesse.',
          features: ['Tous les composants & Bento Grids', 'Export Fullstack multi-langages', 'Génération IA illimitée', 'Support prioritaire 24/7', 'Mises à jour à vie'],
          popular: true,
          ctaText: 'Passer à Pro',
        },
        {
          name: 'Enterprise',
          monthlyPrice: '99€',
          annualPrice: '79€',
          description: 'Pour les équipes et agences nécessitant une gouvernance et scalabilité totales.',
          features: ['Infrastructure dédiée', 'SSO & SLA 99.99%', 'Audit de sécurité & conformité', 'Accompagnement sur-mesure'],
          popular: false,
          ctaText: 'Contacter l\'équipe',
        },
      ];

  const faqs = extracted?.faqs?.length
    ? extracted.faqs
    : [
        {
          question: 'Comment déployer ce code sur mon hébergement ?',
          answer: 'Il vous suffit de téléverser les fichiers générés (index.html ou build dist/) sur votre serveur Hostinger, Apache, Vercel ou VPS. Tout est 100% autonome et optimisé.',
        },
        {
          question: 'Le code respecte-t-il les règles de propriété intellectuelle ?',
          answer: 'Absolument. La reproduction extrait l\'essence ergonomique et les design tokens tout en générant un code original exempt de tout actif propriétaire sous copyright (DMCA-Safe).',
        },
        {
          question: 'Puis-je modifier et enrichir l\'application ?',
          answer: 'Oui, le code est modulaire, propre et documenté. Vous pouvez le charger dans la Sandbox intégrée, l\'éditer en direct ou l\'envoyer à l\'Orchestrateur IA.',
        },
      ];

  // Dynamic Nav Links by Archetype
  const navLinksList =
    archetype === 'restaurant'
      ? [
          { label: 'La Carte & Menus', href: '#menu' },
          { label: 'Plats Signatures', href: '#menu' },
          { label: 'Philosophie', href: '#features' },
          { label: 'Réservation', href: '#reservation' },
        ]
      : archetype === 'ecommerce'
      ? [
          { label: 'Catalogue', href: '#catalog' },
          { label: 'Bestsellers', href: '#catalog' },
          { label: 'Avantages', href: '#features' },
          { label: 'Avis Clients', href: '#stats' },
        ]
      : archetype === 'portfolio'
      ? [
          { label: 'Réalisations', href: '#projets' },
          { label: 'Expertises', href: '#features' },
          { label: 'Distinctions', href: '#stats' },
          { label: 'Contact', href: '#contact' },
        ]
      : archetype === 'agency'
      ? [
          { label: 'Études de Cas', href: '#cases' },
          { label: 'Expertises', href: '#features' },
          { label: 'Impact & ROI', href: '#stats' },
          { label: 'Audit Offert', href: '#cases' },
        ]
      : [
          { label: 'Fonctionnalités', href: '#features' },
          { label: 'Métriques', href: '#stats' },
          { label: 'Tarifs', href: '#pricing' },
          { label: 'FAQ', href: '#faq' },
        ];

  // Dynamic Hero Mockup Card by Archetype
  const heroMockupHtml =
    archetype === 'restaurant'
      ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-amber-400">Menu Dégustation</span>
            <div class="text-2xl font-extrabold text-white">5 Services</div>
            <p class="text-[11px] text-amber-300 font-medium">🍷 Accords mets &amp; vins du sommelier</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-amber-400">Origine &amp; Terroir</span>
            <div class="text-2xl font-extrabold text-white">100% Frais</div>
            <p class="text-[11px] text-emerald-400 font-medium">🌿 Circuit court &amp; arrivages du jour</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-amber-400">Salle &amp; Terrasse</span>
            <div class="text-2xl font-extrabold text-amber-300">Table Étoilée</div>
            <p class="text-[11px] text-zinc-400 font-medium">Salon privé &amp; service d'exception</p>
          </div>
        </div>`
      : archetype === 'ecommerce'
      ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-indigo-400">Expédition Rapide</span>
            <div class="text-2xl font-extrabold text-white">24h / 48h</div>
            <p class="text-[11px] text-emerald-400 font-medium">📦 Emballage éco &amp; suivi en direct</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-indigo-400">Garantie &amp; Retour</span>
            <div class="text-2xl font-extrabold text-white">30 Jours</div>
            <p class="text-[11px] text-indigo-400 font-medium">✓ Satisfait ou 100% remboursé</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-indigo-400">Paiement Sécurisé</span>
            <div class="text-2xl font-extrabold text-emerald-400">SSL 256-bit</div>
            <p class="text-[11px] text-zinc-400 font-medium">CB, Apple Pay &amp; 3x sans frais</p>
          </div>
        </div>`
      : archetype === 'portfolio'
      ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-purple-400">Direction Créative</span>
            <div class="text-2xl font-extrabold text-white">Art &amp; UI</div>
            <p class="text-[11px] text-purple-300 font-medium">✨ Typographie &amp; espaces sculptés</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-purple-400">Projets Primés</span>
            <div class="text-2xl font-extrabold text-white">12 Awards</div>
            <p class="text-[11px] text-indigo-400 font-medium">🏆 Awwwards &amp; FWA Site of the Day</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-purple-400">Clientèle Globale</span>
            <div class="text-2xl font-extrabold text-emerald-400">Paris &amp; NYC</div>
            <p class="text-[11px] text-zinc-400 font-medium">Grandes maisons &amp; studios de luxe</p>
          </div>
        </div>`
      : archetype === 'agency'
      ? `<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-blue-400">Impact Croissance</span>
            <div class="text-2xl font-extrabold text-white">+340%</div>
            <p class="text-[11px] text-emerald-400 font-medium">🚀 Moyenne sur 12 mois d'accompagnement</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-blue-400">Volume Généré</span>
            <div class="text-2xl font-extrabold text-white">18M €</div>
            <p class="text-[11px] text-indigo-400 font-medium">✓ Pipeline &amp; ventes qualifiées</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-blue-400">Audit Initial</span>
            <div class="text-2xl font-extrabold text-emerald-400">Offert</div>
            <p class="text-[11px] text-zinc-400 font-medium">Analyse complète en 48h</p>
          </div>
        </div>`
      : `<div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-zinc-400">Temps de Réponse</span>
            <div class="text-2xl font-extrabold text-white">12 ms</div>
            <p class="text-[11px] text-emerald-400 font-medium">⚡ 4x plus rapide que la moyenne</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-zinc-400">Score de Précision</span>
            <div class="text-2xl font-extrabold text-white">99.8%</div>
            <p class="text-[11px] text-indigo-400 font-medium">✓ Rendu sans artefact</p>
          </div>
          <div class="p-4 rounded-xl bg-black/40 border border-white/5 space-y-2">
            <span class="text-[10px] uppercase font-bold tracking-wider text-zinc-400">Conformité RGPD &amp; DMCA</span>
            <div class="text-2xl font-extrabold text-emerald-400">100%</div>
            <p class="text-[11px] text-zinc-400 font-medium">Bouclier juridique actif</p>
          </div>
        </div>`;

  // Dynamic Live Stats by Archetype
  const liveStatsHtml =
    archetype === 'restaurant'
      ? `<div class="rounded-2xl glass-card p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center border border-amber-500/20">
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-amber-300 font-mono">100%</div>
            <div class="text-xs text-zinc-400 font-medium">Produits Frais &amp; de Terroir</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-mono">3 Étoiles</div>
            <div class="text-xs text-zinc-400 font-medium">Coup de Cœur Gastronomique</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-amber-200 font-mono">250+</div>
            <div class="text-xs text-zinc-400 font-medium">Grands Crus &amp; Vins d'Auteurs</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-pink-400 font-mono">4.9/5</div>
            <div class="text-xs text-zinc-400 font-medium">Avis Clients Gourmets</div>
          </div>
        </div>`
      : archetype === 'ecommerce'
      ? `<div class="rounded-2xl glass-card p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center border border-indigo-500/20">
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-white font-mono">25 000+</div>
            <div class="text-xs text-zinc-400 font-medium">Commandes Expédiées</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-mono">24h</div>
            <div class="text-xs text-zinc-400 font-medium">Préparation en Atelier</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-indigo-400 font-mono">99.2%</div>
            <div class="text-xs text-zinc-400 font-medium">Avis Positifs Vérifiés</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-pink-400 font-mono">4.9/5</div>
            <div class="text-xs text-zinc-400 font-medium">Note Trustpilot Globale</div>
          </div>
        </div>`
      : archetype === 'portfolio'
      ? `<div class="rounded-2xl glass-card p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center border border-purple-500/20">
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-white font-mono">60+</div>
            <div class="text-xs text-zinc-400 font-medium">Projets &amp; Campagnes Livrés</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-purple-400 font-mono">12</div>
            <div class="text-xs text-zinc-400 font-medium">Prix Internationaux (Awwwards)</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-indigo-400 font-mono">14 Pays</div>
            <div class="text-xs text-zinc-400 font-medium">Marques &amp; Studios Partenaires</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-amber-300 font-mono">100%</div>
            <div class="text-xs text-zinc-400 font-medium">Direction Artistique Sur-Mesure</div>
          </div>
        </div>`
      : archetype === 'agency'
      ? `<div class="rounded-2xl glass-card p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center border border-blue-500/20">
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-white font-mono">+320%</div>
            <div class="text-xs text-zinc-400 font-medium">Croissance Moyenne Mesurée</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-mono">85+</div>
            <div class="text-xs text-zinc-400 font-medium">Entreprises Accompagnées</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-blue-400 font-mono">18M €</div>
            <div class="text-xs text-zinc-400 font-medium">Chiffre d'Affaires Généré</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-pink-400 font-mono">98%</div>
            <div class="text-xs text-zinc-400 font-medium">Taux de Rétention Annuel</div>
          </div>
        </div>`
      : `<div class="rounded-2xl glass-card p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center border border-white/10">
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-white font-mono">100k+</div>
            <div class="text-xs text-zinc-400 font-medium">Requêtes traitées / jour</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-mono">99.99%</div>
            <div class="text-xs text-zinc-400 font-medium">Disponibilité SLA</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-indigo-400 font-mono">&lt; 15ms</div>
            <div class="text-xs text-zinc-400 font-medium">Latence moyenne</div>
          </div>
          <div class="space-y-1">
            <div class="text-3xl sm:text-4xl font-extrabold text-pink-400 font-mono">4.9/5</div>
            <div class="text-xs text-zinc-400 font-medium">Satisfaction client</div>
          </div>
        </div>`;

  // =========================================================================
  // 1. GENERATE HTML5 + TAILWIND (STANDALONE SINGLE FILE)
  // =========================================================================
  const htmlDoc = `<!DOCTYPE html>
<html lang="fr" class="${isDark ? 'dark' : ''} scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${siteTitle} — Application Web Élite</title>
  <meta name="description" content="${siteDesc.replace(/"/g, '&quot;')}">
  
  <!-- Tailwind CSS v4 (navigateur) : theme en CSS @theme, plus de variable tailwind.config -->
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <style type="text/tailwindcss">
    @custom-variant dark (&:where(.dark, .dark *));
    @theme {
      --color-brand-50: #f5f3ff;
      --color-brand-100: #ede9fe;
      --color-brand-500: ${primaryHex};
      --color-brand-600: ${primaryHex};
      --color-brand-700: #4338ca;
      --color-accent: ${accentHex};
      --font-sans: "${primaryFont}", Inter, system-ui, sans-serif;
    }
  </style>

  <!-- Google Fonts -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">

  <style>
    body {
      font-family: '${primaryFont}', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      background-color: ${bgHex};
      color: ${textHex};
    }
    .glass-nav {
      background: ${isDark ? 'rgba(9, 10, 15, 0.8)' : 'rgba(255, 255, 255, 0.85)'};
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      border-bottom: 1px solid ${cardBorder};
    }
    .glass-card {
      background: ${cardBg};
      border: 1px solid ${cardBorder};
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .glass-card:hover {
      border-color: ${primaryHex}80;
      box-shadow: 0 12px 32px -10px ${primaryHex}25;
      transform: translateY(-2px);
    }
    .gradient-glow {
      background: radial-gradient(circle at 50% 0%, ${primaryHex}20 0%, transparent 70%);
    }
    .badge-shimmer {
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.1), transparent);
      background-size: 200% 100%;
      animation: shimmer 3s infinite;
    }
    @keyframes shimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
    }
  </style>
</head>
<body class="min-h-screen flex flex-col antialiased selection:bg-indigo-500 selection:text-white">

  <!-- Glow Background Effect -->
  <div class="fixed inset-0 pointer-events-none gradient-glow z-0"></div>

  <!-- Toast Notification Container -->
  <div id="toast" class="fixed bottom-5 right-5 z-50 transform translate-y-20 opacity-0 transition-all duration-300 pointer-events-none">
    <div class="flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-900 text-white border border-zinc-700 shadow-2xl">
      <div class="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-bold">✓</div>
      <span id="toast-message" class="text-xs font-semibold">Action effectuée avec succès !</span>
    </div>
  </div>

  ${
    includeSections.navbar
      ? `<!-- Header / Navbar -->
  <nav class="sticky top-0 z-40 glass-nav px-4 sm:px-8 py-3.5 transition-all">
    <div class="max-w-7xl mx-auto flex items-center justify-between">
      <!-- Logo -->
      <a href="#" class="flex items-center gap-2.5 group">
        <div class="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold shadow-lg transition-transform group-hover:scale-105" style="background: linear-gradient(135deg, ${primaryHex}, ${accentHex});">
          ✦
        </div>
        <div class="flex flex-col">
          <span class="font-extrabold text-base tracking-tight" style="color: ${textHex}">${siteTitle}</span>
          <span class="text-[10px] tracking-wider uppercase opacity-60 font-semibold" style="color: ${subtleText}">Studio Pro</span>
        </div>
      </a>

      <!-- Desktop Nav Links -->
      <div class="hidden md:flex items-center gap-8 text-xs font-semibold" style="color: ${subtleText}">
        ${navLinksList.map((link) => `<a href="${link.href}" class="hover:text-white transition-colors">${link.label}</a>`).join('\n        ')}
      </div>

      <!-- Action Buttons -->
      <div class="flex items-center gap-3">
        <button onclick="showToast('Connexion à votre espace sécurisé...')" class="hidden sm:inline-flex px-3.5 py-2 text-xs font-semibold rounded-xl border border-white/10 hover:bg-white/5 transition-all" style="color: ${textHex}">
          Se connecter
        </button>
        <button onclick="showToast('Inscription au service activée !')" class="px-4 py-2 text-xs font-bold text-white rounded-xl shadow-lg hover:opacity-90 hover:scale-[1.02] active:scale-[0.98] transition-all" style="background: ${primaryHex};">
          ${ctaMain}
        </button>

        <!-- Mobile Menu Toggle -->
        <button id="mobile-toggle" onclick="toggleMobileMenu()" class="md:hidden p-2 rounded-xl border border-white/10 text-zinc-300 hover:bg-white/5" aria-label="Menu">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
        </button>
      </div>
    </div>

    <!-- Mobile Drawer -->
    <div id="mobile-menu" class="hidden md:hidden pt-4 pb-2 px-2 flex flex-col gap-3 border-t border-white/5 mt-3 text-xs font-medium">
      ${navLinksList.map((link) => `<a href="${link.href}" onclick="toggleMobileMenu()" class="px-3 py-2 rounded-lg hover:bg-white/5">${link.label}</a>`).join('\n      ')}
    </div>
  </nav>`
      : ''
  }

  <main class="flex-1 z-10">
    ${
      includeSections.hero
        ? `<!-- Hero Section -->
    <section class="max-w-6xl mx-auto px-4 sm:px-6 pt-16 sm:pt-24 pb-16 text-center space-y-8">
      <!-- Badge -->
      <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold glass-card border border-white/10 shadow-sm badge-shimmer">
        <span class="w-2 h-2 rounded-full animate-pulse" style="background: ${accentHex}"></span>
        <span style="color: ${subtleText}">${heroBadge}</span>
      </div>

      <!-- Main Headline -->
      <h1 class="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.1] max-w-4xl mx-auto" style="color: ${textHex}">
        ${heroHeadline}
      </h1>

      <!-- Subheadline -->
      <p class="text-base sm:text-lg max-w-2xl mx-auto leading-relaxed" style="color: ${subtleText}">
        ${heroSub}
      </p>

      <!-- CTA Buttons -->
      <div class="flex flex-wrap items-center justify-center gap-4 pt-2">
        <button onclick="showToast('Bienvenue ! Initialisation de votre espace...')" class="px-6 py-3.5 rounded-xl text-sm font-bold text-white shadow-xl shadow-indigo-500/20 hover:scale-105 active:scale-95 transition-all flex items-center gap-2" style="background: ${primaryHex};">
          <span>${ctaMain}</span>
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path></svg>
        </button>
        <a href="#features" class="px-6 py-3.5 rounded-xl text-sm font-semibold glass-card hover:bg-white/5 transition-all" style="color: ${textHex}">
          Explorer les capacités
        </a>
      </div>

      <!-- Interactive Mockup Preview Card -->
      <div class="pt-10 max-w-5xl mx-auto">
        <div class="rounded-2xl glass-card p-3 sm:p-5 shadow-2xl border border-white/10 text-left space-y-4">
          <div class="flex items-center justify-between border-b border-white/5 pb-3">
            <div class="flex items-center gap-2">
              <span class="w-3 h-3 rounded-full bg-rose-500/80"></span>
              <span class="w-3 h-3 rounded-full bg-amber-500/80"></span>
              <span class="w-3 h-3 rounded-full bg-emerald-500/80"></span>
              <span class="text-[11px] font-mono text-zinc-400 ml-2">${siteTitle.toLowerCase().replace(/\s+/g, '-')}-app-core.v2</span>
            </div>
            <span class="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 font-mono font-semibold">
              ● Live Sync 99.9%
            </span>
          </div>

          <!-- Internal Cockpit Mock Grid (Archetype-Aware) -->
          ${heroMockupHtml}
        </div>
      </div>
    </section>`
        : ''
    }

    ${
      includeSections.bentoFeatures
        ? `<!-- Bento Features Grid -->
    <section id="features" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-indigo-400">Architecture & Modules</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Une suite d'outils conçue pour l'excellence
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        ${featuresList
          .map(
            (feat, i) => `
        <div class="glass-card rounded-2xl p-6 sm:p-8 space-y-4 relative group ${i === 0 ? 'md:col-span-2' : ''}">
          <div class="flex items-center justify-between">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center text-lg font-bold shadow-md" style="background: ${primaryHex}15; color: ${primaryHex}">
              0${i + 1}
            </div>
            ${feat.badge ? `<span class="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full border border-white/10 bg-white/5 text-zinc-400">${feat.badge}</span>` : ''}
          </div>
          <h3 class="text-xl font-bold tracking-tight" style="color: ${textHex}">${feat.title}</h3>
          <p class="text-sm leading-relaxed" style="color: ${subtleText}">${feat.desc}</p>
        </div>`
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    <!-- Live Stats -->
    <section id="stats" class="max-w-6xl mx-auto px-4 sm:px-6 py-12">
      ${liveStatsHtml}
    </section>

    ${
      archetype === 'ecommerce'
        ? `<!-- E-Commerce Product Showcase -->
    <section id="catalog" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-emerald-400">Catalogue & Sélections</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Nos Produits Phares
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
        <div class="glass-card rounded-2xl p-6 flex flex-col justify-between space-y-4 relative group">
          <div class="h-44 rounded-xl bg-gradient-to-br from-indigo-500/20 via-purple-500/10 to-transparent flex items-center justify-center text-4xl shadow-inner">
            🛍️
          </div>
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Bestseller</span>
              <span class="text-lg font-bold font-mono text-white">89.00 €</span>
            </div>
            <h3 class="text-base font-bold text-white">Édition Signature V2</h3>
            <p class="text-xs text-zinc-400">Finition premium, conception éco-responsable et garantie 2 ans.</p>
          </div>
          <button onclick="addToCart('Édition Signature V2', 89)" class="w-full py-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg transition-all flex items-center justify-center gap-2">
            <span>Ajouter au panier</span>
            <span>+</span>
          </button>
        </div>

        <div class="glass-card rounded-2xl p-6 flex flex-col justify-between space-y-4 relative group border-indigo-500/40 shadow-xl shadow-indigo-500/10">
          <div class="h-44 rounded-xl bg-gradient-to-br from-purple-500/20 via-pink-500/10 to-transparent flex items-center justify-center text-4xl shadow-inner">
            ✨
          </div>
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">Nouveauté</span>
              <span class="text-lg font-bold font-mono text-white">149.00 €</span>
            </div>
            <h3 class="text-base font-bold text-white">Pack Pro Performance</h3>
            <p class="text-xs text-zinc-400">L'ensemble complet avec accessoires et support exclusif.</p>
          </div>
          <button onclick="addToCart('Pack Pro Performance', 149)" class="w-full py-3 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-500 to-pink-500 hover:opacity-90 text-white shadow-lg transition-all flex items-center justify-center gap-2">
            <span>Ajouter au panier</span>
            <span>+</span>
          </button>
        </div>

        <div class="glass-card rounded-2xl p-6 flex flex-col justify-between space-y-4 relative group">
          <div class="h-44 rounded-xl bg-gradient-to-br from-amber-500/20 via-orange-500/10 to-transparent flex items-center justify-center text-4xl shadow-inner">
            📦
          </div>
          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">Essentiel</span>
              <span class="text-lg font-bold font-mono text-white">49.00 €</span>
            </div>
            <h3 class="text-base font-bold text-white">Module Initial</h3>
            <p class="text-xs text-zinc-400">Idéal pour débuter avec une efficacité immédiate.</p>
          </div>
          <button onclick="addToCart('Module Initial', 49)" class="w-full py-3 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg transition-all flex items-center justify-center gap-2">
            <span>Ajouter au panier</span>
            <span>+</span>
          </button>
        </div>
      </div>
    </section>`
        : archetype === 'restaurant'
        ? `<!-- Restaurant Menu & Table Booking -->
    <section id="menu" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-amber-400">La Carte & Les Menus</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Une Expérience Gastronomique
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div class="glass-card rounded-2xl p-6 space-y-4 border border-amber-500/20">
          <div class="flex items-center justify-between border-b border-white/5 pb-2">
            <h3 class="text-base font-bold text-amber-300">Entrées de Saison</h3>
            <span class="text-xs text-zinc-400">Fait maison</span>
          </div>
          <div class="space-y-3 text-xs">
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Velouté de potimarron rôti</p>
                <p class="text-zinc-400">Éclats de châtaignes et huile de truffe</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">14 €</span>
            </div>
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Carpaccio de Saint-Jacques</p>
                <p class="text-zinc-400">Agrumes du sud et baies roses</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">18 €</span>
            </div>
          </div>
        </div>

        <div class="glass-card rounded-2xl p-6 space-y-4 border border-amber-500/20">
          <div class="flex items-center justify-between border-b border-white/5 pb-2">
            <h3 class="text-base font-bold text-amber-300">Plats Signatures</h3>
            <span class="text-xs text-zinc-400">Spécialités</span>
          </div>
          <div class="space-y-3 text-xs">
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Filet de bar snacké</p>
                <p class="text-zinc-400">Mousseline de panais et émulsion iodée</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">28 €</span>
            </div>
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Pièce de bœuf maturé</p>
                <p class="text-zinc-400">Jus corsé au romarin, grenailles confites</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">32 €</span>
            </div>
          </div>
        </div>

        <div class="glass-card rounded-2xl p-6 space-y-4 border border-amber-500/20">
          <div class="flex items-center justify-between border-b border-white/5 pb-2">
            <h3 class="text-base font-bold text-amber-300">Douceurs & Desserts</h3>
            <span class="text-xs text-zinc-400">Pâtisserie</span>
          </div>
          <div class="space-y-3 text-xs">
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Soufflé chaud au chocolat grand cru</p>
                <p class="text-zinc-400">Glace vanille de Madagascar</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">13 €</span>
            </div>
            <div class="flex justify-between items-start">
              <div>
                <p class="font-bold text-white">Tartelette fine aux poires pochées</p>
                <p class="text-zinc-400">Crème d’amande et caramel beurre salé</p>
              </div>
              <span class="font-mono text-amber-300 font-bold ml-2">12 €</span>
            </div>
          </div>
        </div>
      </div>

      <div class="text-center pt-4">
        <button onclick="showToast('Réservation de table : formulaire ouvert !')" class="px-8 py-4 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-400 to-amber-200 shadow-xl shadow-amber-500/20 hover:scale-105 active:scale-95 transition-all">
          🍷 Réserver une table en ligne
        </button>
      </div>
    </section>`
        : archetype === 'portfolio'
        ? `<!-- Curated Portfolio Showcase -->
    <section id="projets" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-purple-400">Sélection &amp; Réalisations</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Projets Récompensés &amp; Directions Artistiques
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div class="glass-card rounded-2xl overflow-hidden group border border-white/10 hover:border-purple-500/40 transition-all">
          <div class="h-60 bg-gradient-to-tr from-purple-900/40 via-indigo-900/20 to-black/60 flex items-center justify-center relative p-6">
            <span class="text-5xl group-hover:scale-110 transition-transform">🏛️</span>
            <span class="absolute top-4 right-4 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">Site of the Day</span>
          </div>
          <div class="p-6 space-y-3">
            <div class="flex items-center justify-between text-xs text-zinc-400">
              <span>Architecture &amp; Mobilier</span>
              <span class="font-mono">2025</span>
            </div>
            <h3 class="text-xl font-bold text-white group-hover:text-purple-300 transition-colors">Atelier V. — Identité Spatiale</h3>
            <p class="text-xs text-zinc-400 leading-relaxed">Conception d'un univers éditorial et d'une plateforme web immersive avec typographies sculptées et transitions fluides.</p>
          </div>
        </div>

        <div class="glass-card rounded-2xl overflow-hidden group border border-white/10 hover:border-pink-500/40 transition-all">
          <div class="h-60 bg-gradient-to-tr from-pink-900/40 via-rose-900/20 to-black/60 flex items-center justify-center relative p-6">
            <span class="text-5xl group-hover:scale-110 transition-transform">💎</span>
            <span class="absolute top-4 right-4 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30">Awwwards Nominee</span>
          </div>
          <div class="p-6 space-y-3">
            <div class="flex items-center justify-between text-xs text-zinc-400">
              <span>Haute Joaillerie</span>
              <span class="font-mono">2025</span>
            </div>
            <h3 class="text-xl font-bold text-white group-hover:text-pink-300 transition-colors">Maison Chronos — Écrin Digital</h3>
            <p class="text-xs text-zinc-400 leading-relaxed">Expérience 3D temps réel et rendu WebGL haute joaillerie pour le lancement d'une collection limitée mondiale.</p>
          </div>
        </div>

        <div class="glass-card rounded-2xl overflow-hidden group border border-white/10 hover:border-amber-500/40 transition-all">
          <div class="h-60 bg-gradient-to-tr from-amber-900/40 via-orange-900/20 to-black/60 flex items-center justify-center relative p-6">
            <span class="text-5xl group-hover:scale-110 transition-transform">🌿</span>
            <span class="absolute top-4 right-4 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">FWA Winner</span>
          </div>
          <div class="p-6 space-y-3">
            <div class="flex items-center justify-between text-xs text-zinc-400">
              <span>Parfumerie Rare</span>
              <span class="font-mono">2024</span>
            </div>
            <h3 class="text-xl font-bold text-white group-hover:text-amber-300 transition-colors">Botanica Éther — Expérience Olfactive</h3>
            <p class="text-xs text-zinc-400 leading-relaxed">Plateforme sensorielle interactive guidant l'utilisateur vers sa signature olfactive sur-mesure.</p>
          </div>
        </div>

        <div class="glass-card rounded-2xl overflow-hidden group border border-white/10 hover:border-emerald-500/40 transition-all">
          <div class="h-60 bg-gradient-to-tr from-emerald-900/40 via-teal-900/20 to-black/60 flex items-center justify-center relative p-6">
            <span class="text-5xl group-hover:scale-110 transition-transform">⚡</span>
            <span class="absolute top-4 right-4 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">Special Kudos</span>
          </div>
          <div class="p-6 space-y-3">
            <div class="flex items-center justify-between text-xs text-zinc-400">
              <span>SaaS &amp; Fintech</span>
              <span class="font-mono">2024</span>
            </div>
            <h3 class="text-xl font-bold text-white group-hover:text-emerald-300 transition-colors">Kinetix OS — Système Design</h3>
            <p class="text-xs text-zinc-400 leading-relaxed">Refonte complète du design system et de l'interface produit avec une adoption utilisateur de 99.4%.</p>
          </div>
        </div>
      </div>

      <div class="text-center pt-6">
        <button onclick="showToast('Dossier de candidature / Brief projet ouvert !')" class="px-8 py-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-90 shadow-xl shadow-purple-500/20 hover:scale-105 active:scale-95 transition-all">
          ✦ Discuter d'un nouveau projet sur-mesure
        </button>
      </div>
    </section>`
        : archetype === 'agency'
        ? `<!-- Agency Client Cases & Strategy -->
    <section id="cases" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-blue-400">Impact &amp; Études de Cas</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Des résultats mesurables pour des leaders ambitieux
        </p>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div class="glass-card rounded-2xl p-6 sm:p-8 space-y-4 border border-blue-500/20">
          <span class="text-xs font-bold uppercase px-2.5 py-1 rounded bg-blue-500/20 text-blue-300">Fintech Scale-Up</span>
          <div class="text-3xl font-extrabold text-white font-mono">+380%</div>
          <h3 class="text-base font-bold text-white">Acquisition &amp; Pipeline B2B</h3>
          <p class="text-xs text-zinc-400 leading-relaxed">Refonte de l'entonnoir d'acquisition et qualification automatisée par scoring prédictif.</p>
        </div>

        <div class="glass-card rounded-2xl p-6 sm:p-8 space-y-4 border border-indigo-500/20">
          <span class="text-xs font-bold uppercase px-2.5 py-1 rounded bg-indigo-500/20 text-indigo-300">E-Commerce D2C</span>
          <div class="text-3xl font-extrabold text-white font-mono">4.8M €</div>
          <h3 class="text-base font-bold text-white">Chiffre d'Affaires Additionnel</h3>
          <p class="text-xs text-zinc-400 leading-relaxed">Optimisation du taux de conversion (CRO), vitesse de chargement et relances personnalisées.</p>
        </div>

        <div class="glass-card rounded-2xl p-6 sm:p-8 space-y-4 border border-emerald-500/20">
          <span class="text-xs font-bold uppercase px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300">SaaS Entreprise</span>
          <div class="text-3xl font-extrabold text-white font-mono">-42%</div>
          <h3 class="text-base font-bold text-white">Coût d'Acquisition Client (CAC)</h3>
          <p class="text-xs text-zinc-400 leading-relaxed">Stratégie de contenu d'autorité, SEO sémantique et campagnes ciblées haute rentabilité.</p>
        </div>
      </div>

      <div class="text-center pt-4">
        <button onclick="showToast('Réservation de votre audit stratégique de 30 min !')" class="px-8 py-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 shadow-xl shadow-blue-500/20 hover:scale-105 active:scale-95 transition-all">
          🚀 Réserver un audit stratégique offert (30 min)
        </button>
      </div>
    </section>`
        : includeSections.pricing
        ? `<!-- Interactive Pricing Section -->
    <section id="pricing" class="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-indigo-400">Tarifs Clairs & Transparents</h2>
        <p class="text-3xl sm:text-4xl font-extrabold tracking-tight" style="color: ${textHex}">
          Investissez dans votre productivité
        </p>

        <!-- Billing Switcher -->
        <div class="inline-flex items-center gap-3 bg-black/40 p-1.5 rounded-2xl border border-white/10 mt-4">
          <button id="monthly-btn" onclick="setBilling('monthly')" class="px-4 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-md transition-all">
            Mensuel
          </button>
          <button id="annual-btn" onclick="setBilling('annual')" class="px-4 py-1.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition-all flex items-center gap-1.5">
            <span>Annuel</span>
            <span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-extrabold">-20%</span>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
        ${pricingPlans
          .map(
            (plan, idx) => `
        <div class="glass-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6 relative ${plan.popular ? 'border-indigo-500 shadow-2xl shadow-indigo-500/10' : ''}">
          ${plan.popular ? `<div class="absolute -top-3.5 left-1/2 transform -translate-x-1/2 px-3 py-1 rounded-full bg-gradient-to-r from-indigo-500 to-pink-500 text-white text-[10px] font-extrabold uppercase tracking-wider shadow-md">Recommandé</div>` : ''}
          
          <div class="space-y-4">
            <div>
              <h3 class="text-lg font-bold" style="color: ${textHex}">${plan.name}</h3>
              <p class="text-xs mt-1" style="color: ${subtleText}">${plan.description}</p>
            </div>

            <div class="flex items-baseline gap-1">
              <span class="text-4xl font-extrabold font-mono text-white plan-price" data-monthly="${plan.monthlyPrice}" data-annual="${plan.annualPrice}">
                ${plan.monthlyPrice}
              </span>
              <span class="text-xs text-zinc-400 font-medium">/ mois</span>
            </div>

            <ul class="space-y-2.5 text-xs text-zinc-300 pt-4 border-t border-white/5">
              ${plan.features.map((f) => `<li class="flex items-center gap-2"><span class="text-emerald-400 font-bold">✓</span><span>${f}</span></li>`).join('')}
            </ul>
          </div>

          <button onclick="showToast('Plan ${plan.name} sélectionné !')" class="w-full py-3 rounded-xl text-xs font-bold transition-all ${plan.popular ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg' : 'bg-white/10 hover:bg-white/15 text-zinc-200'}">
            ${plan.ctaText}
          </button>
        </div>`
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      includeSections.faq
        ? `<!-- Accordion FAQ -->
    <section id="faq" class="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
      <div class="text-center space-y-3">
        <h2 class="text-xs font-bold uppercase tracking-widest text-indigo-400">Questions Fréquentes</h2>
        <p class="text-3xl font-extrabold tracking-tight" style="color: ${textHex}">
          Tout ce que vous devez savoir
        </p>
      </div>

      <div class="space-y-3">
        ${faqs
          .map(
            (faq, i) => `
        <div class="glass-card rounded-xl border border-white/10 overflow-hidden">
          <button onclick="toggleFaq(${i})" class="w-full px-5 py-4 text-left flex items-center justify-between text-sm font-bold text-zinc-200 hover:text-white transition-colors">
            <span>${faq.question}</span>
            <span id="faq-icon-${i}" class="text-zinc-400 transform transition-transform duration-200">↓</span>
          </button>
          <div id="faq-content-${i}" class="hidden px-5 pb-4 text-xs text-zinc-400 leading-relaxed border-t border-white/5 pt-3">
            ${faq.answer}
          </div>
        </div>`
          )
          .join('')}
      </div>
    </section>`
        : ''
    }
  </main>

  ${
    includeSections.footer
      ? `<!-- Footer -->
  <footer class="border-t border-white/10 bg-black/40 py-12 px-4 sm:px-8 mt-16 text-xs text-zinc-500">
    <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
      <div class="flex items-center gap-2">
        <div class="w-6 h-6 rounded-lg bg-indigo-600 flex items-center justify-center text-white text-[10px] font-bold">✦</div>
        <span class="font-bold text-zinc-300">${siteTitle}</span>
        <span>• Application Générée en Haute Fidélité</span>
      </div>

      <div class="flex items-center gap-6 text-zinc-400">
        <a href="#features" class="hover:text-white transition-colors">Fonctionnalités</a>
        <a href="#pricing" class="hover:text-white transition-colors">Tarifs</a>
        <a href="#faq" class="hover:text-white transition-colors">FAQ</a>
      </div>

      <div class="text-[11px] text-zinc-500">
        © ${new Date().getFullYear()} ${siteTitle}. Tous droits réservés.
      </div>
    </div>
  </footer>`
      : ''
  }

  <!-- Interactive Scripts -->
  <script>
    // Toast Helper
    function showToast(msg) {
      const toast = document.getElementById('toast');
      const msgEl = document.getElementById('toast-message');
      if (!toast || !msgEl) return;
      msgEl.innerText = msg;
      toast.classList.remove('translate-y-20', 'opacity-0');
      setTimeout(() => {
        toast.classList.add('translate-y-20', 'opacity-0');
      }, 3000);
    }

    // Mobile Menu Toggle
    function toggleMobileMenu() {
      const menu = document.getElementById('mobile-menu');
      if (menu) menu.classList.toggle('hidden');
    }

    // Shopping Cart Helper
    let cartCount = 0;
    let cartTotal = 0;
    function addToCart(title, price) {
      cartCount++;
      cartTotal += price;
      showToast('✓ ' + title + ' ajouté au panier (' + cartTotal + ' €)');
    }

    // Billing Switcher (Monthly / Annual)
    function setBilling(mode) {
      const monthlyBtn = document.getElementById('monthly-btn');
      const annualBtn = document.getElementById('annual-btn');
      const prices = document.querySelectorAll('.plan-price');

      if (mode === 'monthly') {
        monthlyBtn.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-md transition-all';
        annualBtn.className = 'px-4 py-1.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition-all flex items-center gap-1.5';
        prices.forEach(el => {
          el.innerText = el.getAttribute('data-monthly');
        });
      } else {
        annualBtn.className = 'px-4 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 text-white shadow-md transition-all flex items-center gap-1.5';
        monthlyBtn.className = 'px-4 py-1.5 rounded-xl text-xs font-bold text-zinc-400 hover:text-white transition-all';
        prices.forEach(el => {
          el.innerText = el.getAttribute('data-annual');
        });
      }
    }

    // FAQ Accordion Toggle
    function toggleFaq(index) {
      const content = document.getElementById('faq-content-' + index);
      const icon = document.getElementById('faq-icon-' + index);
      if (!content || !icon) return;
      const isHidden = content.classList.contains('hidden');
      if (isHidden) {
        content.classList.remove('hidden');
        icon.style.transform = 'rotate(180deg)';
      } else {
        content.classList.add('hidden');
        icon.style.transform = 'rotate(0deg)';
      }
    }
  </script>
</body>
</html>`;

  // Base configurations for exports
  const htaccess = `# Configuration Hostinger / Apache pour SPA et Landing
RewriteEngine On
RewriteBase /
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule ^(.*)$ index.html [L,QSA]

# Forcer HTTPS
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# Optimisation du cache statique
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresDefault "access plus 1 month"
  ExpiresByType text/html "access plus 0 seconds"
</IfModule>`;

  const readme = `# ${siteTitle} — Application Web Reproduite

Projet généré avec précision par le **Cloneur de Site & App Studio Cockpit Multi-IA** (Mode Energent.ai).

## 🚀 Caractéristiques & Stack
- **Stack Cible** : ${targetStack}
- **Ambiance** : ${targetTheme}
- **Design System** : Typographie \`${primaryFont}\`, composants Bento Grid, micro-interactions, responsive 100%.
- **Conformité** : Code original DMCA-Safe sans aucun actif sous copyright.

## 📦 Déploiement

### Option A : Déploiement Hostinger / Serveur Web Classique
1. Téléversez le contenu de ce dossier dans \`public_html/\`.
2. Le fichier \`.htaccess\` configurera automatiquement les redirections et le SSL.

### Option B : Déploiement Node.js / Vercel / Cloud Run
\`\`\`bash
npm install
npm run build
npm start
\`\`\`
`;

  // =========================================================================
  // BUILD MULTI-STACK FILESETS
  // =========================================================================
  if (targetStack === 'html_tailwind') {
    files['index.html'] = htmlDoc;
    files['.htaccess'] = htaccess;
    files['README.md'] = readme;
  } else if (targetStack === 'react_vite') {
    const reactAppTsx = `import React, { useState } from 'react';
import { Sparkles, Check, ChevronDown, ArrowRight, ShieldCheck, Zap, Activity, Star } from 'lucide-react';

export default function App() {
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>('monthly');
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const features = ${JSON.stringify(featuresList, null, 2)};
  const pricing = ${JSON.stringify(pricingPlans, null, 2)};
  const faqs = ${JSON.stringify(faqs, null, 2)};

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 antialiased selection:bg-indigo-500 selection:text-white font-sans">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl bg-zinc-900 border border-zinc-700 shadow-2xl text-xs font-semibold">
          <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">✓</div>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Navbar */}
      <nav className="sticky top-0 z-40 bg-zinc-950/80 backdrop-blur-md border-b border-white/10 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-pink-500 flex items-center justify-center text-white font-bold shadow-md">
              ✦
            </div>
            <span className="font-extrabold text-lg tracking-tight">${siteTitle}</span>
          </div>

          <div className="hidden md:flex items-center gap-8 text-xs font-semibold text-zinc-400">
            <a href="#features" className="hover:text-white transition-colors">Fonctionnalités</a>
            <a href="#pricing" className="hover:text-white transition-colors">Tarifs</a>
            <a href="#faq" className="hover:text-white transition-colors">FAQ</a>
          </div>

          <button
            onClick={() => showToast('Initialisation du compte en cours...')}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition-all shadow-md"
          >
            ${ctaMain}
          </button>
        </div>
      </nav>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-20 pb-16 text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-white/5 border border-white/10 text-zinc-400">
          <Sparkles className="w-3.5 h-3.5 text-pink-400" />
          <span>${heroBadge}</span>
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight max-w-4xl mx-auto leading-tight">
          ${heroHeadline}
        </h1>

        <p className="text-base sm:text-lg text-zinc-400 max-w-2xl mx-auto">
          ${heroSub}
        </p>

        <div className="flex items-center justify-center gap-4 pt-4">
          <button
            onClick={() => showToast('Bienvenue à bord !')}
            className="px-6 py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-xl flex items-center gap-2"
          >
            <span>${ctaMain}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Bento Features */}
      <section id="features" className="max-w-6xl mx-auto px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-indigo-400">Architecture Modulaire</h2>
          <p className="text-3xl font-extrabold">Performances & Ergonomie Élite</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feat, i) => (
            <div key={i} className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3 hover:border-indigo-500/50 transition-all">
              <span className="text-xs font-mono font-bold text-indigo-400">0{i + 1}</span>
              <h3 className="text-lg font-bold text-white">{feat.title}</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">{feat.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="max-w-6xl mx-auto px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-indigo-400">Tarifs</h2>
          <p className="text-3xl font-extrabold">Prêt pour chaque échelle</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {pricing.map((plan, i) => (
            <div key={i} className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <h3 className="text-lg font-bold">{plan.name}</h3>
                <div className="text-3xl font-extrabold font-mono text-white">
                  {billingPeriod === 'monthly' ? plan.monthlyPrice : plan.annualPrice}
                </div>
                <p className="text-xs text-zinc-400">{plan.description}</p>
                <ul className="space-y-2 text-xs text-zinc-300 pt-3">
                  {plan.features.map((f, fi) => (
                    <li key={fi} className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={() => showToast(\`Sélection du plan \${plan.name}\`)}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-xs"
              >
                {plan.ctaText}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 py-8 px-6 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} ${siteTitle} • Conçu avec Cockpit Multi-IA
      </footer>
    </div>
  );
}
`;

    files['src/App.tsx'] = reactAppTsx;
    files['src/main.tsx'] = `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`;
    files['src/index.css'] = `@import "tailwindcss";\n\nbody { background-color: #090a0f; color: #f8fafc; }`;
    files['package.json'] = JSON.stringify(
      {
        name: 'cloned-react-studio-app',
        private: true,
        version: '1.0.0',
        type: 'module',
        scripts: {
          dev: 'vite',
          build: 'vite build',
          preview: 'vite preview',
        },
        dependencies: {
          react: '^19.3.1',
          'react-dom': '^19.3.1',
          'lucide-react': '^1.98.0',
        },
        devDependencies: {
          '@tailwindcss/vite': '^4.3.5',
          '@vitejs/plugin-react': '^5.2.0',
          tailwindcss: '^4.3.5',
          typescript: '~5.9.3',
          vite: '^7.3.8',
        },
      },
      null,
      2
    );
    files['vite.config.ts'] = `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\n\nexport default defineConfig({ plugins: [react(), tailwindcss()] });`;
    files['index.html'] = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${siteTitle}</title>
</head>
<body>
  <div id="root"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>
</html>`;
    files['README.md'] = readme;
  } else if (targetStack === 'nodejs_fullstack') {
    const serverCode = `import express from 'express';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(process.cwd(), 'public')));

// REST API Health & Status
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    app: '${siteTitle}',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// REST API Mock Data Endpoint
app.get('/api/features', (req, res) => {
  res.json(${JSON.stringify(featuresList, null, 2)});
});

app.get('/api/pricing', (req, res) => {
  res.json(${JSON.stringify(pricingPlans, null, 2)});
});

// SPA Fallback
app.get('/*splat', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(\`[${siteTitle}] Serveur démarré avec succès sur http://0.0.0.0:\${PORT}\`);
});
`;

    files['server.ts'] = serverCode;
    files['public/index.html'] = htmlDoc;
    files['package.json'] = JSON.stringify(
      {
        name: 'cloned-nodejs-fullstack-app',
        version: '1.0.0',
        scripts: {
          start: 'node build/server.cjs',
          dev: 'tsx server.ts',
          build: 'esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap=external --outfile=build/server.cjs',
        },
        dependencies: {
          express: '^5.3.0',
          dotenv: '^18.0.10',
        },
        devDependencies: {
          '@types/express': '^5.0.6',
          '@types/node': '^22.20.8',
          esbuild: '^0.28.2',
          tsx: '^4.23.18',
          typescript: '~5.9.3',
        },
      },
      null,
      2
    );
    files['ecosystem.config.js'] = `module.exports = {
  apps: [{
    name: '${siteTitle.toLowerCase().replace(/\\s+/g, '-')}-server',
    script: 'build/server.cjs',
    instances: 'max',
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};`;
    files['.env.example'] = `PORT=3000\nNODE_ENV=production\n`;
    files['README.md'] = readme;
  } else if (targetStack === 'python_flask') {
    files['app.py'] = `from flask import Flask, render_template, jsonify
import os

app = Flask(__name__)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/health')
def health():
    return jsonify({
        "status": "healthy",
        "service": "${siteTitle}",
        "version": "1.0.0"
    })

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
`;
    files['templates/index.html'] = htmlDoc;
    files['requirements.txt'] = `Flask>=3.0.0\ngunicorn>=21.2.0\npython-dotenv>=1.0.0`;
    files['Procfile'] = `web: gunicorn app:app`;
    files['README.md'] = readme;
  }

  const primaryFile = Object.keys(files)[0] || 'index.html';
  const totalLines = Object.values(files).reduce((acc, code) => acc + code.split('\n').length, 0);

  return {
    files,
    primaryFile,
    previewHtml: htmlDoc,
    summary: {
      stack: targetStack,
      totalFiles: Object.keys(files).length,
      linesOfCode: totalLines,
      featuresIncluded: Object.entries(includeSections)
        .filter(([_, v]) => v)
        .map(([k]) => k),
    },
  };
}
