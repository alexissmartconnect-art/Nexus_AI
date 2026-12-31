import { SiteTemplatePreset } from './webStudioTypes';
import { buildLocalProSite } from './localProSite';
import { IMMERSIVE_3D_TEMPLATES } from './immersive3d';
import { PREMIUM_WEBGL_TEMPLATE } from './premiumWebglTemplate';
import { TINY_TRAILS_TEMPLATE } from './tinyTrailsTemplate';

export const TEMPLATE_PRESETS: SiteTemplatePreset[] = [
  PREMIUM_WEBGL_TEMPLATE,
  TINY_TRAILS_TEMPLATE,
  ...IMMERSIVE_3D_TEMPLATES,
  // ==========================================
  // TEMPLATE 1: SIMPLE MAIS DESIGN (Épuré, Minimaliste & Typographie d'Art)
  // ==========================================
  {
    id: 'minimal_studio',
    title: 'Atelier Minimal — Épuré & Design Sculpté',
    category: 'portfolio',
    description: 'Design suisse minimaliste de haute précision. Typographie soignée, généreux espaces négatifs, grille harmonieuse, galerie de réalisations épurée et mode sombre / clair fluide.',
    badge: '🌿 Simple & Design',
    gradient: 'from-zinc-500/20 via-stone-500/10 to-amber-500/10',
    icon: 'Layout',
    tags: ['Minimaliste', 'Swiss Design', 'Typographie', 'Épuré', 'Luxe'],
    theme: 'dark',
    prompt: 'Site vitrine minimaliste haut de gamme pour architecte et designer d’espace',
    defaultFiles: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="fr" class="dark scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ATELIER V — Architecture & Design Minimal</title>
  <meta name="description" content="Studio d'architecture et de design minimaliste. Concevoir l'essentiel avec rigueur et poésie spatiale.">
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#0b0c10] text-[#e0e2ec] font-['Plus_Jakarta_Sans'] antialiased min-h-screen selection:bg-amber-400 selection:text-black">
  
  <!-- Minimalist Navigation -->
  <header class="sticky top-0 z-40 bg-[#0b0c10]/90 backdrop-blur-md border-b border-white/[0.06] transition-all">
    <div class="max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
      <a href="#" class="flex items-center gap-2 group">
        <span class="font-['Playfair_Display'] italic text-2xl font-bold text-white tracking-wider group-hover:text-amber-400 transition-colors">Atelier V.</span>
      </a>
      
      <nav class="hidden md:flex items-center gap-10 text-xs uppercase tracking-widest text-zinc-400 font-medium">
        <a href="#philosophie" class="hover:text-white transition-colors">Philosophie</a>
        <a href="#projets" class="hover:text-white transition-colors">Réalisations</a>
        <a href="#distinctions" class="hover:text-white transition-colors">Distinctions</a>
        <a href="#contact" class="hover:text-white transition-colors">Contact</a>
      </nav>

      <div class="flex items-center gap-4">
        <button id="themeToggle" class="p-2 rounded-full border border-white/10 hover:border-white/30 text-zinc-400 hover:text-white transition-all text-xs" title="Changer l'ambiance">
          <span id="themeIcon">☀️</span>
        </button>
        <a href="#contact" class="px-5 py-2.5 rounded-full border border-white/20 hover:border-amber-400 hover:text-amber-400 text-xs font-semibold uppercase tracking-wider transition-all">
          Prendre Contact
        </a>
      </div>
    </div>
  </header>

  <!-- Hero Section -->
  <section class="max-w-6xl mx-auto px-6 pt-24 pb-20 sm:pt-32 sm:pb-28">
    <div class="max-w-3xl space-y-6">
      <div class="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.25em] text-amber-400/90 font-semibold">
        <span class="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
        Studio d'Architecture &amp; Mobilier d'Art
      </div>
      
      <h1 class="text-4xl sm:text-6xl lg:text-7xl font-light text-white leading-[1.1] tracking-tight">
        L'élégance du <br>
        <span class="font-['Playfair_Display'] italic font-normal text-amber-200">vide habité</span> et de la lumière.
      </h1>

      <p class="text-base sm:text-lg text-zinc-400 font-light leading-relaxed max-w-2xl pt-2">
        Nous façonnons des espaces durables et apaisants où chaque ligne a une raison d'être, débarrassée de tout artifice.
      </p>

      <div class="pt-6 flex flex-wrap items-center gap-6">
        <a href="#projets" class="px-8 py-3.5 rounded-full bg-white text-black font-semibold text-xs uppercase tracking-wider hover:bg-amber-400 transition-all shadow-lg">
          Explorer les Projets
        </a>
        <a href="#philosophie" class="text-xs uppercase tracking-widest text-zinc-400 hover:text-white transition-colors flex items-center gap-2">
          <span>Notre Manifeste</span>
          <span>&darr;</span>
        </a>
      </div>
    </div>
  </section>

  <!-- Metrics / Minimal Divider -->
  <section class="border-y border-white/[0.06] bg-[#0e1017]">
    <div class="max-w-6xl mx-auto px-6 py-12 grid grid-cols-2 md:grid-cols-4 gap-8">
      <div>
        <div class="font-['Playfair_Display'] text-3xl sm:text-4xl font-normal text-white">48+</div>
        <div class="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">Édifices Livrés</div>
      </div>
      <div>
        <div class="font-['Playfair_Display'] text-3xl sm:text-4xl font-normal text-amber-300">100%</div>
        <div class="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">Matériaux Biosourcés</div>
      </div>
      <div>
        <div class="font-['Playfair_Display'] text-3xl sm:text-4xl font-normal text-white">14</div>
        <div class="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">Prix Internationaux</div>
      </div>
      <div>
        <div class="font-['Playfair_Display'] text-3xl sm:text-4xl font-normal text-white">2014</div>
        <div class="text-[11px] uppercase tracking-widest text-zinc-500 mt-1">Année de Fondation</div>
      </div>
    </div>
  </section>

  <!-- Gallery Projects -->
  <section id="projets" class="max-w-6xl mx-auto px-6 py-24">
    <div class="flex flex-col md:flex-row md:items-end justify-between mb-16 gap-4">
      <div>
        <span class="text-[11px] uppercase tracking-[0.2em] text-zinc-500 font-semibold">Sélection Récente</span>
        <h2 class="text-3xl sm:text-4xl font-light text-white mt-2">Réalisations architecturales</h2>
      </div>
      <div class="flex items-center gap-2" id="filterContainer">
        <button class="filter-btn active px-4 py-1.5 rounded-full text-xs font-medium border border-white/20 bg-white text-black" data-filter="all">Tous</button>
        <button class="filter-btn px-4 py-1.5 rounded-full text-xs font-medium border border-white/10 text-zinc-400 hover:text-white" data-filter="residentiel">Résidentiel</button>
        <button class="filter-btn px-4 py-1.5 rounded-full text-xs font-medium border border-white/10 text-zinc-400 hover:text-white" data-filter="culturel">Culturel</button>
      </div>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-10" id="projectsGrid">
      <!-- Project 1 -->
      <div class="project-item group cursor-pointer" data-category="residentiel">
        <div class="aspect-[16/11] rounded-2xl bg-zinc-900 border border-white/10 overflow-hidden relative mb-4">
          <div class="w-full h-full bg-gradient-to-tr from-zinc-900 via-stone-800 to-zinc-700 group-hover:scale-105 transition-transform duration-700 flex items-center justify-center p-8">
            <div class="text-center space-y-2">
              <span class="text-xs uppercase tracking-widest text-amber-300/80 font-mono">Kyoto, Japon</span>
              <div class="font-['Playfair_Display'] text-2xl text-white">Résidence Komorebi</div>
            </div>
          </div>
        </div>
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-lg font-medium text-white group-hover:text-amber-300 transition-colors">Maison Komorebi</h3>
            <p class="text-xs text-zinc-500">Structure bois brûlé Shou Sugi Ban &amp; béton brut</p>
          </div>
          <span class="text-xs font-mono text-zinc-400">2025</span>
        </div>
      </div>

      <!-- Project 2 -->
      <div class="project-item group cursor-pointer" data-category="culturel">
        <div class="aspect-[16/11] rounded-2xl bg-zinc-900 border border-white/10 overflow-hidden relative mb-4">
          <div class="w-full h-full bg-gradient-to-tr from-stone-900 via-zinc-800 to-slate-700 group-hover:scale-105 transition-transform duration-700 flex items-center justify-center p-8">
            <div class="text-center space-y-2">
              <span class="text-xs uppercase tracking-widest text-amber-300/80 font-mono">Lausanne, Suisse</span>
              <div class="font-['Playfair_Display'] text-2xl text-white">Pavillon du Léman</div>
            </div>
          </div>
        </div>
        <div class="flex items-center justify-between">
          <div>
            <h3 class="text-lg font-medium text-white group-hover:text-amber-300 transition-colors">Galerie &amp; Belvédère</h3>
            <p class="text-xs text-zinc-500">Verre architectural et pierre calcaire locale</p>
          </div>
          <span class="text-xs font-mono text-zinc-400">2024</span>
        </div>
      </div>
    </div>
  </section>

  <!-- Quote Section -->
  <section id="philosophie" class="py-24 bg-[#0e1017] border-t border-white/[0.06]">
    <div class="max-w-4xl mx-auto px-6 text-center space-y-8">
      <span class="text-4xl text-amber-400/40 font-['Playfair_Display'] italic">“</span>
      <blockquote class="font-['Playfair_Display'] text-2xl sm:text-4xl font-light text-zinc-100 italic leading-snug">
        La perfection n'est pas atteinte lorsqu'il n'y a plus rien à ajouter, mais lorsqu'il n'y a plus rien à retrancher.
      </blockquote>
      <p class="text-xs uppercase tracking-widest text-zinc-500 font-semibold">— Antoine de Saint-Exupéry</p>
    </div>
  </section>

  <!-- Contact Form Minimal -->
  <section id="contact" class="max-w-3xl mx-auto px-6 py-24">
    <div class="text-center mb-12">
      <span class="text-[11px] uppercase tracking-[0.2em] text-amber-400 font-semibold">Collaboration</span>
      <h2 class="text-3xl font-light text-white mt-2">Démarrer un projet</h2>
    </div>

    <form id="contactForm" class="space-y-6">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label class="block text-xs uppercase tracking-widest text-zinc-400 mb-2">Votre Nom</label>
          <input type="text" required placeholder="Jean Dupont" class="w-full bg-[#12141d] border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-amber-400 transition-colors">
        </div>
        <div>
          <label class="block text-xs uppercase tracking-widest text-zinc-400 mb-2">Adresse Email</label>
          <input type="email" required placeholder="jean@exemple.com" class="w-full bg-[#12141d] border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-amber-400 transition-colors">
        </div>
      </div>
      <div>
        <label class="block text-xs uppercase tracking-widest text-zinc-400 mb-2">Votre Message &amp; Vision</label>
        <textarea rows="4" required placeholder="Parlez-nous de votre lieu, vos souhaits..." class="w-full bg-[#12141d] border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-amber-400 transition-colors"></textarea>
      </div>
      <button type="submit" class="w-full py-4 rounded-xl bg-white hover:bg-amber-400 text-black font-semibold text-xs uppercase tracking-widest transition-all">
        Envoyer la Demande
      </button>
      <div id="formFeedback" class="hidden p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs text-center">
        Message transmis avec succès. Notre équipe vous répondra sous 24h.
      </div>
    </form>
  </section>

  <!-- Minimal Footer -->
  <footer class="border-t border-white/[0.06] py-12 px-6 text-center text-xs text-zinc-600 font-light">
    <p>&copy; 2026 Atelier V Architecture. Tous droits réservés.</p>
  </footer>

  <script src="script.js"></script>
</body>
</html>`,
      },
      {
        path: 'style.css',
        content: `/* Custom Minimalist Refinements */
html.light {
  background-color: #fafafa !important;
  color: #18181b !important;
}
html.light header {
  background-color: rgba(250, 250, 250, 0.9) !important;
  border-color: rgba(0, 0, 0, 0.08) !important;
}
html.light .bg-\\[\\#0b0c10\\] {
  background-color: #fafafa !important;
}
html.light .bg-\\[\\#0e1017\\] {
  background-color: #f4f4f5 !important;
}
html.light .bg-\\[\\#12141d\\] {
  background-color: #ffffff !important;
}
html.light .text-white {
  color: #18181b !important;
}
html.light .text-zinc-400 {
  color: #71717a !important;
}
html.light .border-white\\/\\[0\\.06\\] {
  border-color: rgba(0, 0, 0, 0.08) !important;
}`,
      },
      {
        path: 'script.js',
        content: `// Minimal Studio Interactions
document.addEventListener('DOMContentLoaded', () => {
  // Theme Toggle
  const themeToggle = document.getElementById('themeToggle');
  const themeIcon = document.getElementById('themeIcon');
  let isLight = false;

  themeToggle?.addEventListener('click', () => {
    isLight = !isLight;
    document.documentElement.classList.toggle('light', isLight);
    document.documentElement.classList.toggle('dark', !isLight);
    if (themeIcon) themeIcon.textContent = isLight ? '🌙' : '☀️';
  });

  // Filter Projects
  const filterBtns = document.querySelectorAll('.filter-btn');
  const projectItems = document.querySelectorAll('.project-item');

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => {
        b.className = 'filter-btn px-4 py-1.5 rounded-full text-xs font-medium border border-white/10 text-zinc-400 hover:text-white';
      });
      btn.className = 'filter-btn active px-4 py-1.5 rounded-full text-xs font-medium border border-white/20 bg-white text-black';
      
      const filter = btn.getAttribute('data-filter');
      projectItems.forEach(item => {
        if (filter === 'all' || item.getAttribute('data-category') === filter) {
          item.style.display = 'block';
        } else {
          item.style.display = 'none';
        }
      });
    });
  });

  // Form Submit
  const contactForm = document.getElementById('contactForm');
  const feedback = document.getElementById('formFeedback');
  contactForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (feedback) feedback.classList.remove('hidden');
    contactForm.reset();
  });
});`,
      },
    ],
  },

  // ==========================================
  // TEMPLATE 2: INTERACTIF AVEC EFFET GRAPHIQUE AU SURVOL (Mouse Tracking & 3D Tilt)
  // ==========================================
  {
    id: 'interactive_spotlight_tilt',
    title: 'Neo-Spotlight & Bento 3D — Effets Souris Dynamiques',
    category: 'saas',
    description: 'Interface interactive haute précision avec halo lumineux qui suit le curseur (Spotlight Border), cartes à inclinaison 3D au survol (Tilt Effect), boutons magnétiques et micro-animations.',
    badge: '🖱️ Effets Souris & 3D',
    gradient: 'from-cyan-500/20 via-blue-500/10 to-indigo-500/20',
    icon: 'Sparkles',
    tags: ['Mouse Tracking', 'Spotlight Glow', '3D Tilt', 'Bento Grid', 'Interactivité'],
    theme: 'cyber',
    prompt: 'Plateforme technologique avec cartes 3D tilt et bordures lumineuses réactives à la souris',
    defaultFiles: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="fr" class="dark scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>LUMEN 3D — Expérience Interactive & Spotlight</title>
  <meta name="description" content="Interface nouvelle génération avec interactions au survol de la souris, cartes 3D et halos spotlight.">
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#06080f] text-slate-100 font-['Plus_Jakarta_Sans'] antialiased min-h-screen overflow-x-hidden selection:bg-cyan-500 selection:text-black">

  <!-- Custom Cursor Spotlight Glow -->
  <div id="cursorGlow" class="pointer-events-none fixed -top-40 -left-40 w-80 h-80 rounded-full bg-cyan-500/15 blur-[100px] z-50 transition-transform duration-75 ease-out"></div>

  <!-- Header -->
  <header class="sticky top-0 z-40 backdrop-blur-xl bg-[#06080f]/80 border-b border-white/[0.08]">
    <div class="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="h-9 w-9 rounded-xl bg-gradient-to-tr from-cyan-400 to-blue-600 flex items-center justify-center text-black font-extrabold shadow-lg shadow-cyan-500/20">
          ⚡
        </div>
        <span class="font-extrabold text-lg text-white tracking-tight">LUMEN<span class="text-cyan-400">.3D</span></span>
      </div>

      <nav class="hidden md:flex items-center gap-8 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <a href="#interactive-cards" class="hover:text-cyan-400 transition-colors">Effets 3D Tilt</a>
        <a href="#bento-grid" class="hover:text-cyan-400 transition-colors">Bento Spotlight</a>
        <a href="#demo" class="hover:text-cyan-400 transition-colors">Démo Interactive</a>
      </nav>

      <div class="flex items-center gap-3">
        <button id="glowToggle" class="px-3.5 py-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 text-xs font-bold hover:bg-cyan-500/20 transition-all">
          Lumière : ON
        </button>
      </div>
    </div>
  </header>

  <!-- Hero Section with Magnetic Buttons -->
  <section class="max-w-6xl mx-auto px-6 pt-20 pb-20 text-center relative">
    <div class="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-bold mb-6">
      <span class="h-2 w-2 rounded-full bg-cyan-400 animate-ping"></span>
      Déplacez votre souris pour explorer les effets en direct
    </div>

    <h1 class="text-4xl sm:text-6xl lg:text-7xl font-extrabold text-white tracking-tight mb-6">
      Interactivité réactive <br>
      <span class="bg-gradient-to-r from-cyan-400 via-teal-300 to-blue-500 bg-clip-text text-transparent">au mouvement de la souris</span>
    </h1>

    <p class="text-base sm:text-lg text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed font-light">
      Survolez les cartes pour déclencher l'inclinaison 3D gyroscope, le calcul dynamique des reflets lumineux et les bordures spotlight intelligentes.
    </p>

    <div class="flex flex-wrap items-center justify-center gap-4">
      <button class="magnetic-btn px-8 py-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-600 text-black font-extrabold text-sm shadow-xl shadow-cyan-500/25 transition-all">
        Tester le Bouton Magnétique &rarr;
      </button>
      <button class="magnetic-btn px-8 py-4 rounded-2xl bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.1] text-white font-semibold text-sm transition-all">
        Activer le Mode Plein Écran
      </button>
    </div>
  </section>

  <!-- SECTION 1: 3D Tilt Cards Grid with Mouse Coordinates -->
  <section id="interactive-cards" class="max-w-6xl mx-auto px-6 py-16">
    <div class="text-center mb-12">
      <h2 class="text-2xl sm:text-3xl font-bold text-white mb-2">Cartes avec Inclinaison 3D (Tilt) &amp; Reflet</h2>
      <p class="text-xs text-slate-400">Passez le curseur sur chaque carte pour voir l'effet de profondeur et la brillance.</p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
      <!-- Tilt Card 1 -->
      <div class="tilt-card relative p-8 rounded-3xl bg-[#0e1222] border border-white/[0.08] overflow-hidden group">
        <div class="glare-effect"></div>
        <div class="relative z-10 space-y-4">
          <div class="h-14 w-14 rounded-2xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center text-2xl font-bold shadow-inner">
            💎
          </div>
          <h3 class="text-xl font-bold text-white group-hover:text-cyan-300 transition-colors">Prisme &amp; Perspective 3D</h3>
          <p class="text-xs text-slate-400 leading-relaxed">
            Calcul trigonométrique en temps réel de l'angle d'incidence de la souris avec rotation X/Y fluide.
          </p>
          <div class="pt-4 flex items-center justify-between border-t border-white/[0.06] text-xs font-mono text-cyan-400">
            <span>Rot X: <span class="rot-x font-bold">0°</span></span>
            <span>Rot Y: <span class="rot-y font-bold">0°</span></span>
          </div>
        </div>
      </div>

      <!-- Tilt Card 2 -->
      <div class="tilt-card relative p-8 rounded-3xl bg-[#0e1222] border border-white/[0.08] overflow-hidden group">
        <div class="glare-effect"></div>
        <div class="relative z-10 space-y-4">
          <div class="h-14 w-14 rounded-2xl bg-purple-500/20 text-purple-400 flex items-center justify-center text-2xl font-bold shadow-inner">
            🔮
          </div>
          <h3 class="text-xl font-bold text-white group-hover:text-purple-300 transition-colors">Reflet Dynamique Glare</h3>
          <p class="text-xs text-slate-400 leading-relaxed">
            Simulation physique d'un vernis sélectif brillant avec calque spéculaire dégradé interactif.
          </p>
          <div class="pt-4 flex items-center justify-between border-t border-white/[0.06] text-xs font-mono text-purple-400">
            <span>Intensité: <span class="glare-val font-bold">100%</span></span>
            <span>FPS: <span class="font-bold">60.0</span></span>
          </div>
        </div>
      </div>

      <!-- Tilt Card 3 -->
      <div class="tilt-card relative p-8 rounded-3xl bg-[#0e1222] border border-white/[0.08] overflow-hidden group">
        <div class="glare-effect"></div>
        <div class="relative z-10 space-y-4">
          <div class="h-14 w-14 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-2xl font-bold shadow-inner">
            ⚡
          </div>
          <h3 class="text-xl font-bold text-white group-hover:text-emerald-300 transition-colors">Inertie &amp; Retour Zéro</h3>
          <p class="text-xs text-slate-400 leading-relaxed">
            Amortissement harmonique automatique au départ de la souris pour une transition organique.
          </p>
          <div class="pt-4 flex items-center justify-between border-t border-white/[0.06] text-xs font-mono text-emerald-400">
            <span>Damping: <span class="font-bold">0.15</span></span>
            <span>Scale: <span class="font-bold">1.04</span></span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- SECTION 2: Bento Grid with Global Mouse Spotlight Border -->
  <section id="bento-grid" class="max-w-6xl mx-auto px-6 py-16">
    <div class="text-center mb-12">
      <h2 class="text-2xl sm:text-3xl font-bold text-white mb-2">Bento Grid avec Bordures Spotlight Connectées</h2>
      <p class="text-xs text-slate-400">Le faisceau lumineux illumine les contours des blocs voisins lors du passage de la souris.</p>
    </div>

    <!-- Spotlight Cards Container -->
    <div class="spotlight-group grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="spotlight-card p-8 rounded-3xl bg-[#0b0e1a] relative overflow-hidden md:col-span-2">
        <div class="spotlight-border"></div>
        <div class="relative z-10">
          <span class="text-[10px] font-mono text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20 uppercase font-bold">Processeur Visuel</span>
          <h3 class="text-2xl font-bold text-white mt-3 mb-2">Rendu Shader Côté Client Sans Latence</h3>
          <p class="text-xs text-slate-400 max-w-lg leading-relaxed">
            Toutes les coordonnées sont calculées directement via RequestAnimationFrame sans surcharger le DOM.
          </p>
        </div>
      </div>

      <div class="spotlight-card p-8 rounded-3xl bg-[#0b0e1a] relative overflow-hidden">
        <div class="spotlight-border"></div>
        <div class="relative z-10">
          <span class="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 uppercase font-bold">Télémétrie</span>
          <h3 class="text-xl font-bold text-white mt-3 mb-2">Coords Curseur</h3>
          <div class="font-mono text-xs text-slate-300 space-y-1 bg-black/40 p-3 rounded-xl border border-white/5">
            <div>X: <span id="rawX" class="text-cyan-400">0</span> px</div>
            <div>Y: <span id="rawY" class="text-cyan-400">0</span> px</div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Footer -->
  <footer class="border-t border-white/[0.08] py-12 px-6 text-center text-xs text-slate-500">
    <p>&copy; 2026 Lumen 3D Experience. Tous droits réservés.</p>
  </footer>

  <script src="script.js"></script>
</body>
</html>`,
      },
      {
        path: 'style.css',
        content: `/* 3D Tilt & Spotlight CSS */
.tilt-card {
  transform-style: preserve-3d;
  perspective: 1000px;
  transition: transform 0.15s ease-out, border-color 0.2s;
  box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.7);
}

.glare-effect {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: radial-gradient(circle at 50% 50%, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0) 70%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s;
}

.tilt-card:hover .glare-effect {
  opacity: 1;
}

/* Spotlight Border Effect */
.spotlight-card {
  border: 1px solid rgba(255, 255, 255, 0.08);
  position: relative;
}

.spotlight-card::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  border-radius: 1.5rem;
  padding: 1px;
  background: radial-gradient(400px circle at var(--mouse-x, -500px) var(--mouse-y, -500px), rgba(6, 182, 212, 0.6), transparent 40%);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}`,
      },
      {
        path: 'script.js',
        content: `// Interactive Mouse Tracking & 3D Tilt Engine
document.addEventListener('DOMContentLoaded', () => {
  const cursorGlow = document.getElementById('cursorGlow');
  const rawX = document.getElementById('rawX');
  const rawY = document.getElementById('rawY');
  const glowToggle = document.getElementById('glowToggle');
  let glowEnabled = true;

  // Global mouse follower & spotlight coords
  window.addEventListener('mousemove', (e) => {
    if (cursorGlow && glowEnabled) {
      cursorGlow.style.transform = \`translate(\${e.clientX}px, \${e.clientY}px)\`;
    }
    if (rawX) rawX.textContent = e.clientX.toString();
    if (rawY) rawY.textContent = e.clientY.toString();

    // Update Bento spotlight cards
    const cards = document.querySelectorAll('.spotlight-card');
    cards.forEach(card => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      card.style.setProperty('--mouse-x', \`\${x}px\`);
      card.style.setProperty('--mouse-y', \`\${y}px\`);
    });
  });

  // 3D Tilt Cards Logic
  const tiltCards = document.querySelectorAll('.tilt-card');
  tiltCards.forEach(card => {
    const htmlCard = card;
    const glare = htmlCard.querySelector('.glare-effect');
    const rotXSpan = htmlCard.querySelector('.rot-x');
    const rotYSpan = htmlCard.querySelector('.rot-y');

    htmlCard.addEventListener('mousemove', (e) => {
      const rect = htmlCard.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      
      const rotateX = ((y - centerY) / centerY) * -14;
      const rotateY = ((x - centerX) / centerX) * 14;

      htmlCard.style.transform = \`perspective(1000px) rotateX(\${rotateX.toFixed(2)}deg) rotateY(\${rotateY.toFixed(2)}deg) scale3d(1.04, 1.04, 1.04)\`;

      if (glare) {
        glare.style.background = \`radial-gradient(circle at \${x}px \${y}px, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 70%)\`;
      }

      if (rotXSpan) rotXSpan.textContent = \`\${rotateX.toFixed(1)}°\`;
      if (rotYSpan) rotYSpan.textContent = \`\${rotateY.toFixed(1)}°\`;
    });

    htmlCard.addEventListener('mouseleave', () => {
      htmlCard.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
      if (rotXSpan) rotXSpan.textContent = '0°';
      if (rotYSpan) rotYSpan.textContent = '0°';
    });
  });

  // Magnetic Button Effect
  const magneticBtns = document.querySelectorAll('.magnetic-btn');
  magneticBtns.forEach(btn => {
    const htmlBtn = btn;
    htmlBtn.addEventListener('mousemove', (e) => {
      const rect = htmlBtn.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      htmlBtn.style.transform = \`translate(\${x * 0.25}px, \${y * 0.25}px)\`;
    });
    htmlBtn.addEventListener('mouseleave', () => {
      htmlBtn.style.transform = 'translate(0px, 0px)';
    });
  });

  // Toggle Glow
  glowToggle?.addEventListener('click', () => {
    glowEnabled = !glowEnabled;
    if (cursorGlow) cursorGlow.style.display = glowEnabled ? 'block' : 'none';
    glowToggle.textContent = glowEnabled ? 'Lumière : ON' : 'Lumière : OFF';
  });
});`,
      },
    ],
  },

  // ==========================================
  // TEMPLATE 3: FULL TECHNOLOGIE VISUEL INCROYABLE (Canvas Particules, Ondes Audio & Cyber HUD)
  // ==========================================
  {
    id: 'cyber_visual_master',
    title: 'Cyber-Vortex — Full Technologie & Particules 3D Interactives',
    category: 'agency',
    description: 'Une démonstration visuelle spectaculaire à 60 FPS : moteur de particules physiques interconnectées en HTML5 Canvas réagissant à la souris, ondes sonores génératives, synthétiseur audio Web Audio API et HUD holographique.',
    badge: '🚀 Full Technologie Visuelle',
    gradient: 'from-fuchsia-500/20 via-purple-500/10 to-cyan-500/20',
    icon: 'Flame',
    tags: ['Canvas 60fps', 'Particules 3D', 'Web Audio API', 'Cyber HUD', 'Spectaculaire'],
    theme: 'cyber',
    prompt: 'Expérience web ultra-technologique avec constellation de particules interactives et interface cybernétique',
    defaultFiles: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="fr" class="dark scroll-smooth">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CYBER-VORTEX — Expérience Visuelle & Moteur Particules 60FPS</title>
  <meta name="description" content="Démonstrateur technologique avec particules interactives HTML5 Canvas, synthétiseur Web Audio et télémétrie en direct.">
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;800&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
</head>
<body class="bg-[#030409] text-white font-['Plus_Jakarta_Sans'] antialiased min-h-screen overflow-x-hidden selection:bg-fuchsia-500 selection:text-black">

  <!-- Interactive Fullscreen HTML5 Particle Canvas -->
  <canvas id="particleCanvas" class="fixed inset-0 pointer-events-auto z-0"></canvas>

  <!-- Cyber Scanline Overlay -->
  <div class="fixed inset-0 pointer-events-none z-10 scanline-bg opacity-30"></div>

  <!-- HUD Top Bar -->
  <header class="relative z-20 backdrop-blur-md bg-[#030409]/70 border-b border-fuchsia-500/20">
    <div class="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="h-8 w-8 rounded-lg bg-gradient-to-tr from-fuchsia-500 via-purple-600 to-cyan-400 flex items-center justify-center font-mono font-black text-black shadow-lg shadow-fuchsia-500/30">
          V
        </div>
        <span class="font-extrabold text-sm tracking-wider font-mono text-white">VORTEX<span class="text-fuchsia-400">.ENGINE</span></span>
      </div>

      <!-- Live Telemetry Badge -->
      <div class="hidden sm:flex items-center gap-6 text-xs font-mono text-zinc-400">
        <div class="flex items-center gap-2">
          <span class="h-2 w-2 rounded-full bg-emerald-400 animate-ping"></span>
          <span>FPS: <strong id="fpsCounter" class="text-emerald-300">60</strong></span>
        </div>
        <div>PARTICULES: <strong id="particleCount" class="text-fuchsia-300">120</strong></div>
        <div>AUDIO: <strong id="audioStatus" class="text-cyan-300">PRÊT</strong></div>
      </div>

      <div class="flex items-center gap-3">
        <button id="audioTriggerBtn" class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-300 hover:bg-fuchsia-500/20 text-xs font-mono font-bold transition-all">
          <span>🔊</span>
          <span class="hidden sm:inline">Synth Audio</span>
        </button>
      </div>
    </div>
  </header>

  <!-- Hero Immersive Section -->
  <main class="relative z-20 max-w-5xl mx-auto px-6 pt-20 pb-16 text-center">
    <div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-fuchsia-500/10 border border-fuchsia-500/30 text-fuchsia-300 text-xs font-mono mb-6 backdrop-blur-sm">
      <span>⚡ Moteur Canvas 2D + Physique Gravitationnelle</span>
    </div>

    <h1 class="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight mb-6 leading-tight">
      Démonstration Visuelle <br>
      <span class="bg-gradient-to-r from-fuchsia-400 via-purple-300 to-cyan-400 bg-clip-text text-transparent">Ultra-Haute Fréquence</span>
    </h1>

    <p class="text-base sm:text-lg text-zinc-300 max-w-2xl mx-auto mb-10 leading-relaxed font-light">
      Bougez votre souris pour repousser la toile de particules quantiques, cliquez pour déclencher une impulsion de graviton et activer les synthétiseurs audio.
    </p>

    <!-- Interactive Controls Bar -->
    <div class="flex flex-wrap items-center justify-center gap-3 mb-12">
      <button id="pulseBtn" class="px-6 py-3 rounded-xl bg-gradient-to-r from-fuchsia-500 via-purple-600 to-cyan-500 text-black font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-fuchsia-500/30 hover:scale-105 active:scale-95 transition-all">
        💥 Impulsion Gravitationnelle
      </button>
      <button id="colorModeBtn" class="px-5 py-3 rounded-xl bg-black/60 border border-white/20 hover:border-fuchsia-400 text-white font-mono text-xs transition-all backdrop-blur-sm">
        Palette : Néon Synthwave
      </button>
      <button id="speedToggleBtn" class="px-5 py-3 rounded-xl bg-black/60 border border-white/20 hover:border-cyan-400 text-white font-mono text-xs transition-all backdrop-blur-sm">
        Vitesse : Turbo (2x)
      </button>
    </div>

    <!-- Live Cyber Bento HUD -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6 text-left">
      <!-- Card 1 -->
      <div class="p-6 rounded-2xl bg-[#090b16]/80 border border-fuchsia-500/30 backdrop-blur-md relative overflow-hidden group">
        <div class="flex items-center justify-between mb-3">
          <span class="text-xs font-mono text-fuchsia-400 font-bold uppercase">Physics Vector</span>
          <span class="h-2 w-2 rounded-full bg-fuchsia-400 animate-pulse"></span>
        </div>
        <h3 class="text-lg font-bold text-white mb-1">Toile Stellaire Répulsive</h3>
        <p class="text-xs text-zinc-400 leading-relaxed mb-4">
          Algorithme de proximité avec calcul des lignes de force interconnectées jusqu'à 150px de distance.
        </p>
        <div class="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
          <div class="h-full bg-gradient-to-r from-fuchsia-500 to-cyan-400 w-4/5 animate-pulse"></div>
        </div>
      </div>

      <!-- Card 2 -->
      <div class="p-6 rounded-2xl bg-[#090b16]/80 border border-cyan-500/30 backdrop-blur-md relative overflow-hidden group">
        <div class="flex items-center justify-between mb-3">
          <span class="text-xs font-mono text-cyan-400 font-bold uppercase">Audio Synth</span>
          <span class="h-2 w-2 rounded-full bg-cyan-400 animate-pulse"></span>
        </div>
        <h3 class="text-lg font-bold text-white mb-1">Oscillateur Sine 440Hz</h3>
        <p class="text-xs text-zinc-400 leading-relaxed mb-4">
          Génération de fréquences harmoniques en temps réel via l'API Web Audio native du navigateur.
        </p>
        <div class="flex items-center gap-1 h-5">
          <span class="w-1.5 bg-cyan-400 rounded-full animate-bounce h-5"></span>
          <span class="w-1.5 bg-cyan-400 rounded-full animate-bounce h-3" style="animation-delay: 0.1s"></span>
          <span class="w-1.5 bg-cyan-400 rounded-full animate-bounce h-4" style="animation-delay: 0.2s"></span>
          <span class="w-1.5 bg-cyan-400 rounded-full animate-bounce h-2" style="animation-delay: 0.3s"></span>
          <span class="w-1.5 bg-cyan-400 rounded-full animate-bounce h-5" style="animation-delay: 0.15s"></span>
        </div>
      </div>

      <!-- Card 3 -->
      <div class="p-6 rounded-2xl bg-[#090b16]/80 border border-purple-500/30 backdrop-blur-md relative overflow-hidden group">
        <div class="flex items-center justify-between mb-3">
          <span class="text-xs font-mono text-purple-400 font-bold uppercase">Quantum HUD</span>
          <span class="h-2 w-2 rounded-full bg-purple-400 animate-pulse"></span>
        </div>
        <h3 class="text-lg font-bold text-white mb-1">Zéro Dépendance</h3>
        <p class="text-xs text-zinc-400 leading-relaxed mb-4">
          100% de code natif TypeScript/JavaScript pur, sans bibliothèque lourde, instantanément fluide sur tous supports.
        </p>
        <span class="text-[10px] font-mono text-purple-300 bg-purple-500/20 px-2 py-0.5 rounded border border-purple-500/40">
          60 FPS Constant
        </span>
      </div>
    </div>
  </main>

  <script src="script.js"></script>
</body>
</html>`,
      },
      {
        path: 'style.css',
        content: `/* Cyber Scanlines & Visual Polish */
.scanline-bg {
  background: linear-gradient(rgba(18, 16, 26, 0) 50%, rgba(0, 0, 0, 0.4) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.03), rgba(0, 255, 0, 0.01), rgba(0, 0, 255, 0.03));
  background-size: 100% 4px, 6px 100%;
}`,
      },
      {
        path: 'script.js',
        content: `// Cyber-Vortex 60FPS Particle Engine & Web Audio Synth
document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('particleCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  // Particle System
  const particleCount = 120;
  const particles = [];

  const colorPalettes = [
    ['#e879f9', '#c084fc', '#38bdf8', '#818cf8'],
    ['#f43f5e', '#fb923c', '#facc15', '#4ade80'],
    ['#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'],
  ];
  let currentPaletteIndex = 0;

  for (let i = 0; i < particleCount; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 1.5,
      vy: (Math.random() - 0.5) * 1.5,
      radius: Math.random() * 2.5 + 1.2,
      color: colorPalettes[0][Math.floor(Math.random() * 4)],
    });
  }

  let mouseX = -1000;
  let mouseY = -1000;
  let speedMultiplier = 1.0;

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
  });

  // Canvas Animation Loop
  let lastTime = performance.now();
  let frameCount = 0;
  const fpsCounter = document.getElementById('fpsCounter');

  function render() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    // Calculate FPS
    const now = performance.now();
    frameCount++;
    if (now - lastTime >= 1000) {
      if (fpsCounter) fpsCounter.textContent = frameCount.toString();
      frameCount = 0;
      lastTime = now;
    }

    // Update & draw particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx * speedMultiplier;
      p.y += p.vy * speedMultiplier;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;

      // Mouse repulsion
      const dx = p.x - mouseX;
      const dy = p.y - mouseY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 140) {
        const force = (140 - dist) / 140;
        p.x += (dx / dist) * force * 5;
        p.y += (dy / dist) * force * 5;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 8;
      ctx.shadowColor = p.color;
      ctx.fill();

      // Connect lines
      for (let j = i + 1; j < particles.length; j++) {
        const p2 = particles[j];
        const d2 = Math.sqrt((p.x - p2.x) ** 2 + (p.y - p2.y) ** 2);
        if (d2 < 120) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = \`rgba(192, 132, 252, \${(1 - d2 / 120) * 0.25})\`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    requestAnimationFrame(render);
  }
  render();

  // Web Audio Synthesizer
  let audioCtx = null;
  const playSynthesizerNote = (freq = 440, type = 'sine') => {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.5);
    } catch (e) {}
  };

  // Pulse Button
  const pulseBtn = document.getElementById('pulseBtn');
  pulseBtn?.addEventListener('click', () => {
    playSynthesizerNote(520, 'triangle');
    particles.forEach(p => {
      p.vx = (Math.random() - 0.5) * 12;
      p.vy = (Math.random() - 0.5) * 12;
    });
    setTimeout(() => {
      particles.forEach(p => {
        p.vx = (Math.random() - 0.5) * 1.5;
        p.vy = (Math.random() - 0.5) * 1.5;
      });
    }, 800);
  });

  // Audio Trigger
  const audioTriggerBtn = document.getElementById('audioTriggerBtn');
  audioTriggerBtn?.addEventListener('click', () => {
    playSynthesizerNote(660, 'sawtooth');
  });

  // Color Palette toggle
  const colorModeBtn = document.getElementById('colorModeBtn');
  colorModeBtn?.addEventListener('click', () => {
    currentPaletteIndex = (currentPaletteIndex + 1) % colorPalettes.length;
    const palette = colorPalettes[currentPaletteIndex];
    particles.forEach(p => {
      p.color = palette[Math.floor(Math.random() * palette.length)];
    });
    if (colorModeBtn) colorModeBtn.textContent = \`Palette : Mode \${currentPaletteIndex + 1}\`;
    playSynthesizerNote(380, 'sine');
  });

  // Speed Toggle
  const speedToggleBtn = document.getElementById('speedToggleBtn');
  speedToggleBtn?.addEventListener('click', () => {
    speedMultiplier = speedMultiplier === 1.0 ? 2.5 : 1.0;
    if (speedToggleBtn) speedToggleBtn.textContent = speedMultiplier > 1 ? 'Vitesse : Hyper (2.5x)' : 'Vitesse : Normale (1x)';
    playSynthesizerNote(880, 'sine');
  });
});`,
      },
    ],
  },
  {
    id: 'local_service_pro',
    title: 'Service local pro — Artisan, dépanneur, cabinet',
    category: 'landing',
    description: 'Site multi-pages professionnel pour entreprise locale : hero, services, méthode, tarifs, avis, FAQ, contact (formulaire PHP Hostinger), mentions légales, CGU, confidentialité, schema.org LocalBusiness, SEO et thème clair/sombre.',
    badge: '⭐ Premium local',
    gradient: 'from-orange-500/20 via-rose-500/10 to-zinc-500/10',
    icon: 'Briefcase',
    tags: ['Multi-pages', 'SEO local', 'Formulaire', 'RGPD', 'Clair/Sombre'],
    theme: 'dark',
    prompt: 'Site professionnel pour un dépanneur informatique à domicile à Lyon',
    defaultFiles: buildLocalProSite({}),
  },
];
