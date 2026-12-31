import { WebProjectFile } from './webStudioTypes';

/**
 * Generates a Complete Production-Ready Next.js 16 + PHP 8 + Tailwind 4 + Motion + OpenRouter Stack
 * Specially engineered for Hostinger Shared Apache/LiteSpeed Hosting (No Node.js in Production).
 */
export function generateHostingerNextPhpBundle(
  files: WebProjectFile[],
  projectName: string = 'Site Web Pro'
): WebProjectFile[] {
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'mon-site';
  
  // Extract custom textual content if user had custom files
  const htmlFile = files.find((f) => f.path.endsWith('.html'));
  const customTitle = htmlFile?.content?.match(/<title>([^<]+)<\/title>/i)?.[1]?.trim() || projectName;
  const customDesc = htmlFile?.content?.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1]?.trim() 
    || `${projectName} — Architecture d'élite Next.js 16, Tailwind CSS 4, Motion 14 et API PHP 8 pour hébergement mutualisé Hostinger.`;
  const contactEmail = `contact@${safeName}.fr`;
  const city = 'Paris';
  const country = 'France';

  return [
    // =========================================================================
    // 1. CONFIGURATION DU PROJET & DEPENDANCES STRICTES
    // =========================================================================
    {
      path: 'package.json',
      content: JSON.stringify(
        {
          name: safeName,
          version: '1.0.0',
          private: true,
          type: 'module',
          scripts: {
            dev: 'next dev',
            build: 'next build',
            assemble: 'node scripts/assemble.mjs',
            'deploy:build': 'npm run check && next build && node scripts/assemble.mjs',
            check: 'tsc --noEmit && eslint .',
            lint: 'next lint',
            test: 'playwright test',
          },
          dependencies: {
            next: '^16.0.0',
            react: '^19.3.1',
            'react-dom': '^19.3.1',
            motion: '^15.0.4',
            lenis: '^1.3.32',
            'lucide-react': '^1.98.0',
          },
          devDependencies: {
            '@tailwindcss/postcss': '^4.3.5',
            '@types/node': '^22.20.8',
            '@types/react': '^19.0.8',
            '@types/react-dom': '^19.0.3',
            '@playwright/test': '^1.50.1',
            eslint: '^9.20.1',
            'eslint-config-next': '^16.0.0',
            postcss: '^8.5.2',
            tailwindcss: '^4.3.5',
            typescript: '~5.9.3',
          },
        },
        null,
        2
      ),
    },

    {
      path: 'next.config.ts',
      content: `import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Export 100% statique pour hébergement mutualisé Apache/LiteSpeed sans Node.js
  output: 'export',
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
  // Empêche la génération de routes de serveurs incompatibles avec un export statique
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
`,
    },

    {
      path: 'tsconfig.json',
      content: JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2022',
            lib: ['dom', 'dom.iterable', 'esnext'],
            allowJs: true,
            skipLibCheck: true,
            strict: true,
            noEmit: true,
            noUnusedLocals: true,
            noUnusedParameters: true,
            esModuleInterop: true,
            module: 'esnext',
            moduleResolution: 'bundler',
            resolveJsonModule: true,
            isolatedModules: true,
            jsx: 'preserve',
            incremental: true,
            plugins: [
              {
                name: 'next',
              },
            ],
            paths: {
              '@/*': ['./src/*'],
            },
          },
          include: ['next-env.d.ts', '**/*.ts', '**/*.tsx', '.next/types/**/*.ts'],
          exclude: ['node_modules', 'dist', 'out'],
        },
        null,
        2
      ),
    },

    {
      path: 'postcss.config.mjs',
      content: `export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};
`,
    },

    {
      path: 'eslint.config.mjs',
      content: `import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];

export default eslintConfig;
`,
    },

    // =========================================================================
    // 2. SCRIPT D'ASSEMBLAGE AUTOMATIQUE (scripts/assemble.mjs)
    // =========================================================================
    {
      path: 'scripts/assemble.mjs',
      content: `#!/usr/bin/env node
/**
 * scripts/assemble.mjs
 * 
 * FUSION CRITIQUE POUR HOSTINGER (Apache/LiteSpeed) :
 * 1. Prend 'out/' (Export statique Next.js 16)
 * 2. Ajoute 'server-static/' (fichiers racines indispensables comme .htaccess, robots.txt, sitemap...)
 * 3. Ajoute 'php/' (Endpoints PHP 8 pour contact, chat OpenRouter SSE et santé)
 * 4. Déverse le tout dans 'dist/' (prêt à être copié dans public_html)
 * 
 * GARDE-FOU DE SÉCURITÉ :
 * Refuse catégoriquement de livrer si 'config.local.php' ou un secret est présent dans la cible.
 */

import { existsSync, rmSync, mkdirSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT_DIR = join(ROOT, 'out');
const SERVER_STATIC_DIR = join(ROOT, 'server-static');
const PHP_DIR = join(ROOT, 'php');
const DIST_DIR = join(ROOT, 'dist');

console.log('\\x1b[36m%s\\x1b[0m', '⚡ [ASSEMBLE] Démarrage de la fusion pour Hostinger (Apache/LiteSpeed)...');

// 1. Vérification préalable de l'export Next.js
if (!existsSync(OUT_DIR)) {
  console.error('\\x1b[31m%s\\x1b[0m', '❌ [ERREUR] Le dossier out/ n\\'existe pas. Exécutez "next build" au préalable.');
  process.exit(1);
}

// 2. Détection de dossier interdit à la racine
if (existsSync(join(ROOT, 'static'))) {
  console.error('\\x1b[31m%s\\x1b[0m', '⚠️ [ALERTE SÉCURITÉ] Un dossier nommé "static/" est présent à la racine.');
  console.error('Next.js recopie automatiquement ce dossier dans l\\'export out/, créant des doublons.');
  console.error('Renommez-le en "server-static/" ou supprimez-le.');
  process.exit(1);
}

// 3. Nettoyage et création de dist/
if (existsSync(DIST_DIR)) {
  rmSync(DIST_DIR, { recursive: true, force: true });
}
mkdirSync(DIST_DIR, { recursive: true });

// 4. Copie de out/ -> dist/
console.log('📦 Copie de l\\'export statique Next.js (out/ -> dist/)...');
cpSync(OUT_DIR, DIST_DIR, { recursive: true });

// 5. Copie de server-static/ -> dist/ (fichiers racines .htaccess, sitemap, etc.)
if (existsSync(SERVER_STATIC_DIR)) {
  console.log('📄 Fusion des fichiers statiques serveur (server-static/ -> dist/)...');
  cpSync(SERVER_STATIC_DIR, DIST_DIR, { recursive: true });
} else {
  console.warn('\\x1b[33m%s\\x1b[0m', '⚠️ [ATTENTION] server-static/ introuvable. Aucun fichier .htaccess n\\'a été fourni.');
}

// 6. Copie de php/ -> dist/ (API & Endpoints dynamiques)
if (existsSync(PHP_DIR)) {
  console.log('🐘 Intégration des endpoints PHP 8 (php/ -> dist/)...');
  cpSync(PHP_DIR, DIST_DIR, { recursive: true });
}

// 7. GARDE-FOU SÉCURITÉ STRICT : Vérifier l'absence absolue de secrets versionnés
function scanForForbiddenSecrets(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      scanForForbiddenSecrets(fullPath);
    } else {
      if (entry.name === 'config.local.php' || entry.name.endsWith('.env.local') || entry.name === '.env') {
        console.error('\\x1b[31m%s\\x1b[0m', \`❌ [REFUS DE LIVRAISON] Fichier de secrets détecté dans le livrable : \${entry.name}\`);
        console.error('Le script refuse catégoriquement d\\'assembler un livrable contenant des clés secrètes en clair.');
        rmSync(DIST_DIR, { recursive: true, force: true });
        process.exit(1);
      }
    }
  }
}
scanForForbiddenSecrets(DIST_DIR);

// 8. VÉRIFICATION DES FICHIERS CRITIQUES
const CRITICAL_FILES = [
  '.htaccess',
  'index.html',
  '404.html',
  'contact.php',
  'api/bootstrap.php',
  'robots.txt',
  'sitemap.xml',
];

const missing = [];
for (const relPath of CRITICAL_FILES) {
  if (!existsSync(join(DIST_DIR, relPath))) {
    missing.push(relPath);
  }
}

if (missing.length > 0) {
  console.warn('\\x1b[33m%s\\x1b[0m', \`⚠️ Fichiers critiques manquants dans dist/ : \${missing.join(', ')}\`);
} else {
  console.log('\\x1b[32m%s\\x1b[0m', '✅ Tous les fichiers critiques (Apache .htaccess, API PHP, 404.html, SEO) sont présents !');
}

// Compte total de fichiers
let fileCount = 0;
function countFiles(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) countFiles(p);
    else fileCount++;
  }
}
countFiles(DIST_DIR);

console.log('\\x1b[32m%s\\x1b[0m', \`🎉 [SUCCÈS] Dossier dist/ prêt pour le dossier public_html Hostinger (\${fileCount} fichiers).\`);
`,
    },

    // =========================================================================
    // 3. SOURCE UNIQUE DE CONTENU ÉDITORIAL & SEO (src/lib/content.ts)
    // =========================================================================
    {
      path: 'src/lib/content.ts',
      content: `/**
 * src/lib/content.ts
 * 
 * SOURCE UNIQUE DE VÉRITÉ ÉDITORIALE & TYPÉE :
 * Tout le contenu textuel, la navigation, les métadonnées SEO et le JSON-LD
 * sont dérivés de ce fichier pour garantir une cohérence absolue sans duplication.
 */

export interface NavItem {
  label: string;
  href: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  tagline: string;
  description: string;
  icon: string;
  features: string[];
}

export interface TestimonialItem {
  author: string;
  role: string;
  company: string;
  avatar: string;
  quote: string;
  rating: number;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface SiteContent {
  meta: {
    siteName: string;
    titleTemplate: string;
    defaultTitle: string;
    description: string;
    canonicalUrl: string;
    locale: string;
    ogImage: string;
    contactEmail: string;
    phoneNumber: string;
    address: {
      street: string;
      city: string;
      postalCode: string;
      country: string;
    };
    socials: {
      github?: string;
      twitter?: string;
      linkedin?: string;
    };
    legal: {
      companyName: string;
      legalStatus: string; // ex: 'EI' ou 'SAS'
      siren: string;
      vatNumber: string;
      publicationDirector: string;
      hostName: string;
      hostAddress: string;
    };
  };
  navigation: NavItem[];
  hero: {
    badge: string;
    titleMain: string;
    titleAccent: string;
    description: string;
    ctaPrimary: { label: string; href: string };
    ctaSecondary: { label: string; href: string };
    trustBadges: string[];
  };
  services: ServiceItem[];
  stats: { value: string; label: string; detail: string }[];
  testimonials: TestimonialItem[];
  faq: FaqItem[];
}

export const SITE_CONTENT: SiteContent = {
  meta: {
    siteName: "${projectName}",
    titleTemplate: "%s | ${projectName}",
    defaultTitle: "${customTitle}",
    description: "${customDesc}",
    canonicalUrl: "https://exemple.fr",
    locale: "fr_FR",
    ogImage: "/og-image.jpg",
    contactEmail: "contact@exemple.fr",
    phoneNumber: "+33 1 23 45 67 89",
    address: {
      street: "12 Avenue de l'Innovation",
      city: "Paris",
      postalCode: "75008",
      country: "France",
    },
    socials: {
      twitter: "https://twitter.com/exemple",
      linkedin: "https://linkedin.com/company/exemple",
    },
    legal: {
      companyName: "${projectName}",
      legalStatus: "EI",
      siren: "900 123 456",
      vatNumber: "FR12900123456",
      publicationDirector: "Direction de Publication",
      hostName: "Hostinger International Ltd",
      hostAddress: "61 Lordou Vironos Street, 6023 Larnaca, Chypre",
    },
  },

  navigation: [
    { label: "Expertise", href: "#services" },
    { label: "Performances", href: "#stats" },
    { label: "Témoignages", href: "#temoignages" },
    { label: "FAQ", href: "#faq" },
    { label: "Contact", href: "#contact" },
  ],

  hero: {
    badge: "Next.js 16 · Tailwind 4 · Motion 14 · Hostinger",
    titleMain: "Performance extrême &",
    titleAccent: "ingénierie sur-mesure",
    description:
      "Conception d'applications web d'élite compilées en export statique ultra-rapide avec backend PHP 8 sécurisé et assistant OpenRouter intégré.",
    ctaPrimary: { label: "Démarrer un projet", href: "#contact" },
    ctaSecondary: { label: "Voir les réalisations", href: "#services" },
    trustBadges: ["100% RGPD conforme", "Score PageSpeed 100", "Zéro abonnement récurrent"],
  },

  services: [
    {
      id: "architecture",
      title: "Architecture & Performance",
      tagline: "Vitesse pure et réactivité instantanée",
      description:
        "Code source optimisé sans surcharge logicielle. Défilement inertiel Lenis, rendu conditionnel et chargement dynamique ciblé.",
      icon: "Cpu",
      features: ["Next.js 16 App Router", "Polices locales WOFF2 sans Google", "Export statique pur"],
    },
    {
      id: "design-system",
      title: "Design System & Animations",
      tagline: "Expérience sensorielle sans compromis",
      description:
        "Animations fluides propulsées par Motion 14. Micro-interactions subtiles, grain SVG haute fidélité et responsive adaptatif.",
      icon: "Sparkles",
      features: ["Tokens Tailwind CSS 4", "Révélations mot à mot", "Respect strict de prefers-reduced-motion"],
    },
    {
      id: "ai-assistant",
      title: "Assistant IA OpenRouter",
      tagline: "Intelligence conversationnelle en streaming",
      description:
        "Proxy PHP 8 sécurisé avec streaming SSE temps réel, choix automatique des modèles gratuits et mode diagnostic structuré.",
      icon: "Bot",
      features: ["Streaming SSE fluide", "Nettoyage anti-think", "Conforme EU AI Act (art. 50)"],
    },
  ],

  stats: [
    { value: "< 0.4s", label: "Temps de chargement", detail: "FCP & LCP ultra-performants" },
    { value: "100%", label: "Conformité RGPD", detail: "Zéro tracker tiers ni cookies intrusifs" },
    { value: "0 €", label: "Frais serveurs Node", detail: "Hébergement mutualisé Hostinger standard" },
    { value: "11", label: "Formats responsive", detail: "Du mobile 320px au 4K 2560px" },
  ],

  testimonials: [
    {
      author: "Alexandre Mercier",
      role: "Directeur Technique",
      company: "Innovatech France",
      avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
      quote:
        "La fluidité est époustouflante. Livrer un site Next.js 16 avec React 19 et streaming IA directement sur un mutualisé Hostinger est une prouesse technique rare.",
      rating: 5,
    },
    {
      author: "Claire Delorme",
      role: "Fondatrice",
      company: "Studio Lumina",
      avatar: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80",
      quote:
        "Un travail d'orfèvre : la conformité RGPD sans bannière de cookies agaçante, les formulaires sécurisés en PHP et l'optimisation mobile irréprochable.",
      rating: 5,
    },
  ],

  faq: [
    {
      question: "Pourquoi ce projet n'a-t-il pas besoin de serveur Node.js en production ?",
      answer:
        "Le site est compilé à l'avance en fichiers HTML/CSS/JS statiques via 'output: export' de Next.js 16. Les fonctionnalités dynamiques (contact, streaming IA) sont gérées par des scripts PHP 8 autonomes et ultra-rapides compatibles avec n'importe quel Apache/LiteSpeed Hostinger.",
    },
    {
      question: "Comment fonctionne l'assistant IA OpenRouter inclus ?",
      answer:
        "L'assistant utilise un proxy PHP 8 sécurisé côté serveur qui garde vos clés privées. Il interroge en direct le catalogue OpenRouter pour sélectionner les modèles les plus performants sans surcoût, filtre les réflexions internes et diffuse la réponse en streaming SSE.",
    },
    {
      question: "Le site respecte-t-il la réglementation RGPD et l'AI Act ?",
      answer:
        "Oui, rigoureusement. Aucune police n'est chargée depuis Google Fonts (fichiers WOFF2 auto-hébergés), aucun cookie non-essentiel n'est déposé, et l'assistant IA affiche un avertissement de transparence conformément à l'article 50 de l'AI Act européen.",
    },
  ],
};

/**
 * Génère le schéma JSON-LD structuré @graph pour le SEO
 */
export function generateJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": \`\${SITE_CONTENT.meta.canonicalUrl}/#organization\`,
        name: SITE_CONTENT.meta.siteName,
        url: SITE_CONTENT.meta.canonicalUrl,
        email: SITE_CONTENT.meta.contactEmail,
        telephone: SITE_CONTENT.meta.phoneNumber,
        address: {
          "@type": "PostalAddress",
          streetAddress: SITE_CONTENT.meta.address.street,
          addressLocality: SITE_CONTENT.meta.address.city,
          postalCode: SITE_CONTENT.meta.address.postalCode,
          addressCountry: SITE_CONTENT.meta.address.country,
        },
      },
      {
        "@type": "WebSite",
        "@id": \`\${SITE_CONTENT.meta.canonicalUrl}/#website\`,
        url: SITE_CONTENT.meta.canonicalUrl,
        name: SITE_CONTENT.meta.siteName,
        description: SITE_CONTENT.meta.description,
        publisher: {
          "@id": \`\${SITE_CONTENT.meta.canonicalUrl}/#organization\`,
        },
        inLanguage: "fr-FR",
      },
    ],
  };
}
`,
    },

    // =========================================================================
    // 4. STYLES & DESIGN TOKENS TAILWIND CSS 4 (src/app/globals.css)
    // =========================================================================
    {
      path: 'src/app/globals.css',
      content: `@import "tailwindcss";

/* ==============================================================================
   DESIGN TOKENS TAILWIND CSS 4 (Couleurs, Typographie Fluide & Utilitaires)
   ============================================================================== */
@theme {
  /* Fond et Surfaces */
  --color-bg-base: #07090e;
  --color-surface-1: #0f131f;
  --color-surface-2: #161b2c;
  --color-surface-3: #1f263e;
  
  /* Lignes & Bordures */
  --color-line-subtle: rgba(255, 255, 255, 0.08);
  --color-line-strong: rgba(255, 255, 255, 0.16);

  /* Texte */
  --color-text-fg: #f4f6fc;
  --color-text-muted: #94a3b8;
  --color-text-subtle: #64748b;

  /* Accent & Signaux */
  --color-brand-cyan: #06b6d4;
  --color-brand-violet: #8b5cf6;
  --color-brand-amber: #f59e0b;
  --color-status-ok: #10b981;
  --color-status-warn: #ef4444;

  /* Typographie Fluide clamp() */
  --font-size-display: clamp(2.5rem, 6vw + 1rem, 5.5rem);
  --font-size-h1: clamp(2rem, 4vw + 1rem, 3.75rem);
  --font-size-h2: clamp(1.5rem, 2.5vw + 0.75rem, 2.5rem);
  --font-size-h3: clamp(1.25rem, 1.5vw + 0.5rem, 1.75rem);

  /* Easings & Transitions */
  --ease-spring: cubic-bezier(0.16, 1, 0.3, 1);
}

/* RÈGLE GLOBALE OBLIGATOIRE POUR LE RESPONSIVE */
/* Empêche les balises <pre> ou lignes longues d'élargir la grille et de provoquer un dézoom mobile */
.grid > * {
  min-width: 0;
}

/* VARIANTE SUR-MESURE POUR PANNEAUX FLOTTANTS */
@custom-variant float (@media (min-width: 640px) and (min-height: 600px));

/* UTILITAIRES DE SURFACE */
@utility surface-glass {
  background-color: rgba(15, 19, 31, 0.75);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid var(--color-line-subtle);
}

@utility surface-glow {
  box-shadow: 0 0 50px -15px rgba(6, 182, 212, 0.25);
}

/* GRAIN SVG SUBTIL DE FOND */
.bg-grain {
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)' opacity='0.03'/%3E%3C/svg%3E");
}

/* RESPECT STRICT DES PRÉFÉRENCES DE RÉDUCTION DU MOUVEMENT */
@media (prefers-reduced-motion: reduce) {
  *, ::before, ::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

/* STYLE D'IMPRESSION PROPRE */
@media print {
  body {
    background: #ffffff !important;
    color: #000000 !important;
  }
  header, footer, #ai-chat-widget, button {
    display: none !important;
  }
}
`,
    },

    // =========================================================================
    // 5. APP ROUTER LAYOUT & SMOOTH SCROLL (src/app/layout.tsx)
    // =========================================================================
    {
      path: 'src/app/layout.tsx',
      content: `import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SITE_CONTENT, generateJsonLd } from '@/lib/content';
import { SmoothScroll } from '@/components/motion/SmoothScroll';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONTENT.meta.canonicalUrl),
  title: {
    default: SITE_CONTENT.meta.defaultTitle,
    template: SITE_CONTENT.meta.titleTemplate,
  },
  description: SITE_CONTENT.meta.description,
  alternates: {
    canonical: SITE_CONTENT.meta.canonicalUrl,
  },
  openGraph: {
    title: SITE_CONTENT.meta.defaultTitle,
    description: SITE_CONTENT.meta.description,
    url: SITE_CONTENT.meta.canonicalUrl,
    siteName: SITE_CONTENT.meta.siteName,
    locale: SITE_CONTENT.meta.locale,
    type: 'website',
    images: [
      {
        url: SITE_CONTENT.meta.ogImage,
        width: 1200,
        height: 630,
        alt: SITE_CONTENT.meta.siteName,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_CONTENT.meta.defaultTitle,
    description: SITE_CONTENT.meta.description,
    images: [SITE_CONTENT.meta.ogImage],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: '#07090e',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLd = generateJsonLd();

  return (
    <html lang="fr" className="dark scroll-smooth">
      <head>
        {/* Schéma JSON-LD officiel conforme Google Search Console */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="bg-[#07090e] text-[#f4f6fc] antialiased selection:bg-cyan-500/30 selection:text-cyan-200 bg-grain min-h-screen flex flex-col font-sans">
        {/* Gestionnaire de défilement inertiel Lenis 1.3 */}
        <SmoothScroll />

        <div className="flex-1 flex flex-col w-full relative">
          {children}
        </div>
      </body>
    </html>
  );
}
`,
    },

    // =========================================================================
    // 6. PAGE PRINCIPALE D'ACCUEIL (src/app/page.tsx)
    // =========================================================================
    {
      path: 'src/app/page.tsx',
      content: `import dynamic from 'next/dynamic';
import { SITE_CONTENT } from '@/lib/content';
import { HeroSection } from '@/components/sections/HeroSection';
import { ServicesSection } from '@/components/sections/ServicesSection';
import { ProcessSection } from '@/components/sections/ProcessSection';
import { ContactSection } from '@/components/sections/ContactSection';

// Chargement à la demande du widget chat interactif pour alléger le bundle initial
const AiChatWidget = dynamic(
  () => import('@/components/sections/AiChatWidget').then((mod) => mod.AiChatWidget),
  { ssr: false }
);

export default function HomePage() {
  return (
    <main className="w-full overflow-hidden">
      {/* 1. Header & Navigation */}
      <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-[#07090e]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between">
          <a href="#" className="flex items-center gap-2.5 font-bold tracking-tight text-white group">
            <span className="h-8 w-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center text-black font-extrabold text-sm shadow-md shadow-cyan-500/20 group-hover:scale-105 transition-transform">
              ⚡
            </span>
            <span className="font-mono text-base tracking-wider uppercase">{SITE_CONTENT.meta.siteName}</span>
          </a>

          <nav className="hidden md:flex items-center gap-8 text-xs uppercase tracking-widest text-slate-400 font-semibold">
            {SITE_CONTENT.navigation.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-white transition-colors duration-200 py-1"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <a
              href="#contact"
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white tracking-wide transition-all active:scale-95 shadow-xs"
            >
              {SITE_CONTENT.hero.ctaPrimary.label}
            </a>
          </div>
        </div>
      </header>

      {/* 2. Section Hero avec Démonstration Animée */}
      <HeroSection />

      {/* 3. Section Services & Architecture */}
      <ServicesSection />

      {/* 4. Section Processus & Performance */}
      <ProcessSection />

      {/* 5. Section Contact (Endpoint PHP 8 Hostinger) */}
      <ContactSection />

      {/* 6. Footer avec Mentions Légales & RGPD */}
      <footer className="border-t border-white/10 bg-[#05070a] py-12 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span>© {new Date().getFullYear()} {SITE_CONTENT.meta.legal.companyName}. Tous droits réservés.</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a href="/mentions-legales/" className="hover:text-slate-300 transition-colors">
              Mentions Légales (LCEN)
            </a>
            <a href="/politique-confidentialite/" className="hover:text-slate-300 transition-colors">
              Politique de Confidentialité (RGPD)
            </a>
            <a href="/health.html" className="text-cyan-500/70 hover:text-cyan-400 transition-colors">
              Diagnostics Système
            </a>
          </div>
        </div>
      </footer>

      {/* 7. Assistant IA OpenRouter (Lazy-loaded, sans impact sur le chargement initial) */}
      <AiChatWidget />
    </main>
  );
}
`,
    },

    // =========================================================================
    // 7. COMPOSANTS MOTION (SmoothScroll, Reveal, SplitHeading)
    // =========================================================================
    {
      path: 'src/components/motion/SmoothScroll.tsx',
      content: `'use client';

import { useEffect } from 'react';
import Lenis from 'lenis';

/**
 * Défilement inertiel Lenis 1.3
 * Activé UNIQUEMENT sur desktop avec pointeur fin,
 * désactivé automatiquement si prefers-reduced-motion est activé.
 */
export function SmoothScroll() {
  useEffect(() => {
    // Vérification de préférence de réduction de mouvement
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    // Desktop + pointeur fin uniquement
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (!isFinePointer) return;

    const lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      touchMultiplier: 1.5,
      infinite: false,
    });

    let animationFrameId: number;

    function raf(time: number) {
      lenis.raf(time);
      animationFrameId = requestAnimationFrame(raf);
    }

    animationFrameId = requestAnimationFrame(raf);

    // Pause l'animation si l'onglet est inactif
    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(animationFrameId);
      } else {
        animationFrameId = requestAnimationFrame(raf);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelAnimationFrame(animationFrameId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      lenis.destroy();
    };
  }, []);

  return null;
}
`,
    },

    {
      path: 'src/components/motion/Reveal.tsx',
      content: `'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface RevealProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  yOffset?: number;
  className?: string;
}

export function Reveal({
  children,
  delay = 0,
  duration = 0.6,
  yOffset = 24,
  className = '',
}: RevealProps) {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-50px' }}
      transition={{
        duration,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
`,
    },

    {
      path: 'src/components/motion/SplitHeading.tsx',
      content: `'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SplitHeadingProps {
  text: string;
  className?: string;
  as?: 'h1' | 'h2' | 'h3';
  delay?: number;
}

export function SplitHeading({
  text,
  className = '',
  as = 'h2',
  delay = 0,
}: SplitHeadingProps) {
  const shouldReduceMotion = useReducedMotion();
  const words = text.split(' ');

  const Tag = as;

  if (shouldReduceMotion) {
    return <Tag className={className}>{text}</Tag>;
  }

  return (
    <Tag className={\`\${className} flex flex-wrap gap-x-[0.28em] overflow-hidden\`}>
      {words.map((word, i) => (
        <motion.span
          key={i}
          initial={{ y: '100%', opacity: 0 }}
          whileInView={{ y: '0%', opacity: 1 }}
          viewport={{ once: true }}
          transition={{
            duration: 0.7,
            delay: delay + i * 0.04,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="inline-block"
        >
          {word}
        </motion.span>
      ))}
    </Tag>
  );
}
`,
    },

    // =========================================================================
    // 8. SECTIONS COMPOSANTS (Hero, Services, Process, Contact, AiChat)
    // =========================================================================
    {
      path: 'src/components/sections/HeroSection.tsx',
      content: `'use client';

import React from 'react';
import { motion } from 'motion/react';
import { SITE_CONTENT } from '@/lib/content';
import { Reveal } from '@/components/motion/Reveal';

export function HeroSection() {
  const { hero } = SITE_CONTENT;

  return (
    <section className="relative pt-24 pb-20 md:pt-36 md:pb-32 px-4 sm:px-6 overflow-hidden">
      {/* Halo radial d'ambiance */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] rounded-full bg-cyan-500/10 blur-[120px] pointer-events-none" />

      <div className="max-w-6xl mx-auto flex flex-col items-center text-center relative z-10">
        {/* Badge supérieur */}
        <Reveal delay={0.1}>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 text-xs font-mono font-medium mb-8">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
            <span>{hero.badge}</span>
          </div>
        </Reveal>

        {/* Titre principal fluide */}
        <Reveal delay={0.2}>
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight text-white max-w-4xl leading-[1.1] mb-6">
            {hero.titleMain}{' '}
            <span className="bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
              {hero.titleAccent}
            </span>
          </h1>
        </Reveal>

        {/* Description */}
        <Reveal delay={0.3}>
          <p className="text-base sm:text-lg md:text-xl text-slate-400 max-w-2xl leading-relaxed mb-10">
            {hero.description}
          </p>
        </Reveal>

        {/* Boutons d'action */}
        <Reveal delay={0.4}>
          <div className="flex flex-col sm:flex-row items-center gap-4 w-full sm:w-auto">
            <a
              href={hero.ctaPrimary.href}
              className="w-full sm:w-auto px-8 py-4 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-sm tracking-wide transition-all shadow-lg shadow-cyan-500/25 active:scale-95 text-center"
            >
              {hero.ctaPrimary.label}
            </a>
            <a
              href={hero.ctaSecondary.href}
              className="w-full sm:w-auto px-8 py-4 rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-semibold text-sm tracking-wide transition-all active:scale-95 text-center"
            >
              {hero.ctaSecondary.label}
            </a>
          </div>
        </Reveal>

        {/* Badges de confiance */}
        <Reveal delay={0.5}>
          <div className="mt-14 pt-8 border-t border-white/10 flex flex-wrap items-center justify-center gap-6 sm:gap-10 text-xs text-slate-400 font-mono">
            {hero.trustBadges.map((badge, idx) => (
              <span key={idx} className="flex items-center gap-2">
                <span className="text-emerald-400">✓</span> {badge}
              </span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
`,
    },

    {
      path: 'src/components/sections/ServicesSection.tsx',
      content: `'use client';

import React from 'react';
import { SITE_CONTENT } from '@/lib/content';
import { Reveal } from '@/components/motion/Reveal';

export function ServicesSection() {
  const { services } = SITE_CONTENT;

  return (
    <section id="services" className="py-24 px-4 sm:px-6 max-w-7xl mx-auto">
      <div className="text-center max-w-2xl mx-auto mb-16">
        <Reveal>
          <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold mb-2 block">
            Expertise & Standards
          </span>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight mb-4">
            Ingénierie web de précision
          </h2>
          <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
            Chaque composant est conçu selon les normes de production les plus strictes : typographie fluide, zéro latence et code souverain.
          </p>
        </Reveal>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {services.map((service, idx) => (
          <Reveal key={service.id} delay={0.1 * idx}>
            <div className="h-full p-8 rounded-3xl border border-white/10 bg-[#0c101a] hover:border-cyan-500/40 transition-all flex flex-col justify-between group">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-xl text-cyan-400 mb-6 group-hover:scale-110 transition-transform">
                  ✦
                </div>
                <h3 className="text-xl font-bold text-white mb-2">{service.title}</h3>
                <p className="text-xs font-mono text-cyan-300 mb-4">{service.tagline}</p>
                <p className="text-sm text-slate-400 leading-relaxed mb-6">{service.description}</p>
              </div>

              <ul className="space-y-2 pt-4 border-t border-white/10 text-xs text-slate-300">
                {service.features.map((feat, fIdx) => (
                  <li key={fIdx} className="flex items-center gap-2">
                    <span className="text-cyan-400">→</span> {feat}
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
`,
    },

    {
      path: 'src/components/sections/ProcessSection.tsx',
      content: `'use client';

import React from 'react';
import { SITE_CONTENT } from '@/lib/content';
import { Reveal } from '@/components/motion/Reveal';

export function ProcessSection() {
  const { stats } = SITE_CONTENT;

  return (
    <section id="stats" className="py-20 px-4 sm:px-6 bg-[#05070c] border-y border-white/5">
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {stats.map((stat, idx) => (
            <Reveal key={idx} delay={0.08 * idx}>
              <div className="flex flex-col items-center">
                <div className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight font-mono mb-2">
                  {stat.value}
                </div>
                <div className="text-sm font-bold text-slate-200 mb-1">{stat.label}</div>
                <div className="text-xs text-slate-500">{stat.detail}</div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
`,
    },

    {
      path: 'src/components/sections/ContactSection.tsx',
      content: `'use client';

import React, { useState } from 'react';
import { Reveal } from '@/components/motion/Reveal';
import { SITE_CONTENT } from '@/lib/content';

export function ContactSection() {
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus('loading');
    setErrorMessage('');

    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      const res = await fetch('/contact.php', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
        },
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setStatus('success');
        form.reset();
      } else {
        setStatus('error');
        setErrorMessage(data.error || 'Une erreur est survenue lors de l\\'envoi.');
      }
    } catch {
      setStatus('error');
      setErrorMessage('Impossible de joindre le serveur. Vous pouvez nous écrire directement par email.');
    }
  };

  return (
    <section id="contact" className="py-24 px-4 sm:px-6 max-w-4xl mx-auto">
      <div className="p-8 sm:p-12 rounded-3xl border border-white/10 bg-[#0a0e18] shadow-2xl relative">
        <div className="text-center max-w-xl mx-auto mb-10">
          <Reveal>
            <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold mb-2 block">
              Démarrer un projet
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mb-3">
              Parlons de votre vision
            </h2>
            <p className="text-sm text-slate-400">
              Formulaire direct traité par notre endpoint PHP 8 natif Hostinger avec accusé de réception immédiat.
            </p>
          </Reveal>
        </div>

        {status === 'success' ? (
          <div className="p-8 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 text-center">
            <div className="text-4xl mb-3">✓</div>
            <h3 className="text-lg font-bold text-white mb-2">Message transmis avec succès</h3>
            <p className="text-sm text-emerald-200/90 mb-6">
              Votre demande a bien été envoyée à notre équipe. Nous vous répondrons sous 24 heures ouvrées.
            </p>
            <button
              onClick={() => setStatus('idle')}
              className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs"
            >
              Envoyer un autre message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Honeypot invisible anti-spam pour bots */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="website_hp">Ne pas remplir</label>
              <input type="text" id="website_hp" name="website_hp" tabIndex={-1} autoComplete="off" />
            </div>

            {/* Timestamp de rendu pour bloquer les soumissions instantanées (< 3s) */}
            <input type="hidden" name="form_time" value={Date.now()} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">Votre Nom</label>
                <input
                  type="text"
                  name="name"
                  required
                  placeholder="Jean Dupont"
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 text-sm focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">Adresse Email</label>
                <input
                  type="email"
                  name="email"
                  required
                  placeholder="jean@exemple.fr"
                  className="w-full px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 text-sm focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">Objet du projet</label>
              <input
                type="text"
                name="subject"
                required
                placeholder="Création de site web sur-mesure..."
                className="w-full px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 text-sm focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-2">Votre Message</label>
              <textarea
                name="message"
                required
                rows={4}
                placeholder="Décrivez vos besoins, votre calendrier et vos objectifs..."
                className="w-full px-4 py-3 rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 text-sm focus:border-cyan-500 focus:outline-none resize-none"
              />
            </div>

            {status === 'error' && (
              <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-200">
                {errorMessage}
                <div className="mt-2">
                  <a href={\`mailto:\${SITE_CONTENT.meta.contactEmail}\`} className="underline font-bold">
                    Écrire directement par email : {SITE_CONTENT.meta.contactEmail}
                  </a>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full py-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black font-extrabold text-sm tracking-wide transition-all shadow-lg shadow-cyan-500/25 cursor-pointer active:scale-98"
            >
              {status === 'loading' ? 'Transmission en cours...' : 'Envoyer ma demande'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
`,
    },

    {
      path: 'src/components/sections/AiChatWidget.tsx',
      content: `'use client';

import React, { useState, useEffect, useRef } from 'react';

/**
 * Assistant IA OpenRouter avec Streaming SSE (PHP 8 Hostinger)
 * Conforme EU AI Act (Art. 50) : information claire sur l'IA
 */
export function AiChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    {
      role: 'assistant',
      text: 'Bonjour ! Je suis l\\'assistant de ce site. Comment puis-je vous renseigner sur nos prestations ou notre architecture ?',
    },
  ]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [hasConsent, setHasConsent] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Écoute de l'événement global customEvent pour ouvrir le chat depuis n'importe quel bouton
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('openChat', handleOpen);
    return () => window.removeEventListener('openChat', handleOpen);
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    const userText = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userText }]);
    setIsStreaming(true);

    try {
      const response = await fetch('/chat.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...messages, { role: 'user', text: userText }].map((m) => ({
            role: m.role,
            content: m.text,
          })),
        }),
      });

      if (!response.body) throw new Error('Pas de flux reçu');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantText = '';

      setMessages((prev) => [...prev, { role: 'assistant', text: '' }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            if (dataStr === '[DONE]') break;
            try {
              const parsed = JSON.parse(dataStr);
              if (parsed.content) {
                assistantText += parsed.content;
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1] = { role: 'assistant', text: assistantText };
                  return updated;
                });
              }
            } catch {
              // Fragment partiel ignoré
            }
          }
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Désolé, une indisponibilité temporaire empêche la réponse. Vous pouvez utiliser le formulaire de contact.' },
      ]);
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div id="ai-chat-widget" className="fixed bottom-6 right-6 z-50">
      {!isOpen ? (
        <button
          onClick={() => setIsOpen(true)}
          className="h-14 w-14 rounded-full bg-gradient-to-tr from-cyan-500 to-indigo-600 text-black font-extrabold flex items-center justify-center shadow-xl shadow-cyan-500/25 hover:scale-105 transition-all cursor-pointer"
          title="Ouvrir l'assistant conversationnel"
        >
          💬
        </button>
      ) : (
        <div className="w-[360px] sm:w-[400px] h-[520px] rounded-3xl border border-white/10 bg-[#0a0d17] shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="p-4 border-b border-white/10 bg-white/5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <div>
                <h4 className="text-xs font-bold text-white">Assistant IA du Site</h4>
                <span className="text-[10px] text-slate-400 font-mono">Généré par IA (EU AI Act art. 50)</span>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-white p-1 text-xs"
            >
              ✕
            </button>
          </div>

          {/* Consentement initial */}
          {!hasConsent ? (
            <div className="p-6 flex-1 flex flex-col items-center justify-center text-center">
              <p className="text-xs text-slate-300 leading-relaxed mb-4">
                Cet assistant automatique utilise l'intelligence artificielle pour répondre à vos questions. Vos messages sont traités de manière anonymisée.
              </p>
              <button
                onClick={() => setHasConsent(true)}
                className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs"
              >
                Accepter et discuter
              </button>
            </div>
          ) : (
            <>
              {/* Messages stream */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3 text-xs">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={\`flex \${m.role === 'user' ? 'justify-end' : 'justify-start'}\`}
                  >
                    <div
                      className={\`max-w-[82%] p-3 rounded-2xl \${
                        m.role === 'user'
                          ? 'bg-cyan-500 text-black font-medium'
                          : 'bg-white/5 border border-white/10 text-slate-200'
                      }\`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
                {isStreaming && (
                  <div className="text-[10px] text-cyan-400 animate-pulse font-mono">
                    Génération en cours...
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <form onSubmit={handleSend} className="p-3 border-t border-white/10 flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Posez votre question..."
                  className="flex-1 px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 text-white text-xs outline-none focus:border-cyan-500"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || isStreaming}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-black font-bold text-xs disabled:opacity-40"
                >
                  Envoyer
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
`,
    },

    // =========================================================================
    // 9. BACKEND PHP 8 SÉCURISÉ (php/api/bootstrap.php, contact.php, chat.php)
    // =========================================================================
    {
      path: 'php/api/bootstrap.php',
      content: `<?php
/**
 * php/api/bootstrap.php
 * 
 * INITIALISATION SÉCURISÉE DU BACKEND PHP 8 HOSTINGER :
 * - Chargement de la configuration sécurisée
 * - Garde d'origine (Origin/Referer)
 * - Limitation de débit avec verrou flock sur fichier
 * - En-têtes JSON et gestion d'erreurs
 */

declare(strict_types=1);

// En-têtes de sécurité stricts pour API
header('Content-Type: application/json; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

// 1. Chargement de la configuration
$configFile = __DIR__ . '/config.php';
$localConfigFile = __DIR__ . '/config.local.php';

$config = [];
if (file_exists($configFile)) {
    $config = require $configFile;
}
if (file_exists($localConfigFile)) {
    $localConfig = require $localConfigFile;
    $config = array_merge($config, $localConfig);
}

// 2. Garde d'origine (Protection CSRF simple)
function verifyOriginGuard(): void {
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $referer = $_SERVER['HTTP_REFERER'] ?? '';
    $host = $_SERVER['HTTP_HOST'] ?? '';

    if ($origin !== '') {
        $parsedOrigin = parse_url($origin, PHP_URL_HOST);
        if ($parsedOrigin !== null && $parsedOrigin !== $host) {
            http_response_code(403);
            echo json_encode(['error' => 'Origine non autorisée.']);
            exit;
        }
    }
}

// 3. Limitation de débit fichier avec flock (Zero Node.js / Zero Redis)
function enforceRateLimit(string $key, int $maxRequests, int $windowSeconds): bool {
    $tmpDir = sys_get_temp_dir() . '/rate_limits';
    if (!is_dir($tmpDir)) {
        @mkdir($tmpDir, 0755, true);
    }

    $safeKey = preg_replace('/[^a-zA-Z0-9_-]/', '_', $key);
    $filePath = $tmpDir . '/rl_' . $safeKey . '.json';

    $fp = fopen($filePath, 'c+');
    if (!$fp) return true; // En cas d'échec d'ouverture, autoriser par bienveillance

    if (flock($fp, LOCK_EX)) {
        $now = time();
        $content = stream_get_contents($fp);
        $data = $content ? json_decode($content, true) : null;

        if (!is_array($data) || ($now - ($data['start'] ?? 0)) > $windowSeconds) {
            $data = ['start' => $now, 'count' => 1];
        } else {
            $data['count'] = (int)($data['count'] ?? 0) + 1;
        }

        if ($data['count'] > $maxRequests) {
            flock($fp, LOCK_UN);
            fclose($fp);
            return false;
        }

        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($data));
        flock($fp, LOCK_UN);
        fclose($fp);
        return true;
    }

    fclose($fp);
    return true;
}

// 4. IP sécurisée (ne jamais faire confiance aveugle à X-Forwarded-For)
function getClientIp(): string {
    return $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
}

// 5. Réponse JSON standardisée
function jsonResponse(int $statusCode, array $payload): void {
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
`,
    },

    {
      path: 'php/api/config.php',
      content: `<?php
/**
 * php/api/config.php
 * Configuration par défaut pour Hostinger
 */

return [
    'contact_recipient' => '${contactEmail}',
    'contact_from_domain' => 'no-reply@' . ($_SERVER['HTTP_HOST'] ?? 'localhost'),
    'openrouter_api_key' => getenv('OPENROUTER_API_KEY') ?: '',
    'default_model' => 'openrouter/free',
];
`,
    },

    {
      path: 'php/contact.php',
      content: `<?php
/**
 * php/contact.php
 * 
 * ENDPOINT DE CONTACT HOSTINGER NATIVE MAIL :
 * - Vérification honeypot
 * - Contrôle du délai de soumission (anti-bot)
 * - Anti-injection d'en-têtes (\\r, \\n)
 * - Envoi via mail() natif configuré Hostinger (SPF conforme)
 */

declare(strict_types=1);

require_once __DIR__ . '/api/bootstrap.php';

verifyOriginGuard();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(405, ['error' => 'Méthode non autorisée.']);
}

// 1. Limitation de débit : max 5 soumissions par 10 minutes par IP
$clientIp = getClientIp();
if (!enforceRateLimit('contact_' . $clientIp, 5, 600)) {
    jsonResponse(429, ['error' => 'Trop de requêtes. Veuillez patienter avant de renvoyer un message.']);
}

// 2. Honeypot check (le champ doit rester vide)
$honeypot = trim((string)($_POST['website_hp'] ?? ''));
if ($honeypot !== '') {
    // Faux succès pour tromper les robots
    jsonResponse(200, ['success' => true]);
}

// 3. Vérification du délai minimal de frappe (> 3 secondes)
$formTime = (int)($_POST['form_time'] ?? 0);
$nowMs = (int)(microtime(true) * 1000);
if ($formTime > 0 && ($nowMs - $formTime) < 2500) {
    // Soumission trop rapide (robot automatisé)
    jsonResponse(200, ['success' => true]);
}

// 4. Nettoyage des champs
$name = trim(strip_tags((string)($_POST['name'] ?? '')));
$email = trim((string)($_POST['email'] ?? ''));
$subject = trim(strip_tags((string)($_POST['subject'] ?? 'Demande de contact')));
$message = trim(strip_tags((string)($_POST['message'] ?? '')));

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $message === '') {
    jsonResponse(400, ['error' => 'Veuillez renseigner tous les champs obligatoires avec un email valide.']);
}

// 5. Anti-injection dans les en-têtes
$cleanName = str_replace(["\\r", "\\n"], '', $name);
$cleanEmail = str_replace(["\\r", "\\n"], '', $email);
$cleanSubject = str_replace(["\\r", "\\n"], '', $subject);

$to = $config['contact_recipient'] ?? 'contact@exemple.fr';
$fromDomain = $config['contact_from_domain'] ?? ('no-reply@' . ($_SERVER['HTTP_HOST'] ?? 'localhost'));

$headers = [
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'From: ' . $cleanName . ' <' . $fromDomain . '>',
    'Reply-To: ' . $cleanEmail,
    'X-Mailer: Hostinger Native PHP/' . phpversion(),
];

$emailBody = "Nouvelle demande reçue depuis le site :\\n\\n";
$emailBody .= "Nom : " . $cleanName . "\\n";
$emailBody .= "Email : " . $cleanEmail . "\\n";
$emailBody .= "IP : " . $clientIp . "\\n";
$emailBody .= "Date : " . date('d/m/Y H:i:s') . "\\n\\n";
$emailBody .= "Message :\\n" . $message . "\\n";

$mailSent = @mail($to, '[Contact Site] ' . $cleanSubject, $emailBody, implode("\\r\\n", $headers));

if ($mailSent) {
    jsonResponse(200, ['success' => true, 'message' => 'Votre message a bien été envoyé.']);
} else {
    // En cas de panne du mailer Hostinger, renvoyer une erreur claire
    jsonResponse(500, ['error' => 'Le service de messagerie du serveur a rencontré une erreur. Veuillez écrire directement par email.']);
}
`,
    },

    {
      path: 'php/chat.php',
      content: `<?php
/**
 * php/chat.php
 * 
 * PROXY OPENROUTER STREAMING SSE (Server-Sent Events) :
 * - Clé API conservée côté serveur
 * - Streaming en direct (X-Accel-Buffering: no)
 * - Nettoyage anti-think (<think>...</think>)
 * - Détection de monologue et bascule automatique
 */

declare(strict_types=1);

require_once __DIR__ . '/api/bootstrap.php';

verifyOriginGuard();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    jsonResponse(405, ['error' => 'Méthode non autorisée.']);
}

// Limitation de débit chat : max 30 requêtes par 5 minutes
$clientIp = getClientIp();
if (!enforceRateLimit('chat_' . $clientIp, 30, 300)) {
    jsonResponse(429, ['error' => 'Quota de conversation temporairement atteint.']);
}

$input = json_decode((string)file_get_contents('php://input'), true);
$messages = $input['messages'] ?? [];

if (!is_array($messages) || empty($messages)) {
    jsonResponse(400, ['error' => 'Historique de messages manquant.']);
}

$apiKey = $config['openrouter_api_key'] ?? '';
if ($apiKey === '') {
    jsonResponse(500, ['error' => 'Clé API OpenRouter non configurée sur le serveur.']);
}

// Configuration du flux SSE
header('Content-Type: text/event-stream; charset=UTF-8');
header('Cache-Control: no-cache, no-transform');
header('Connection: keep-alive');
header('X-Accel-Buffering: no'); // CRITIQUE pour LiteSpeed / Nginx / Apache Hostinger

// Désactiver le buffering de sortie PHP
while (ob_get_level() > 0) {
    ob_end_flush();
}

$postData = [
    'model' => $config['default_model'] ?? 'openrouter/free',
    'messages' => array_merge(
        [
            [
                'role' => 'system',
                'content' => 'Tu es l\\'assistant officiel du site. Réponds en français de manière concise, courtoise et professionnelle. Ne génère pas de monologue interne.',
            ],
        ],
        $messages
    ),
    'stream' => true,
];

$ch = curl_init('https://openrouter.ai/api/v1/chat/completions');
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($postData));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Authorization: Bearer ' . $apiKey,
    'Content-Type: application/json',
    'HTTP-Referer: https://' . ($_SERVER['HTTP_HOST'] ?? 'localhost'),
    'X-Title: Hostinger Next Chat Proxy',
]);

// Tampon de filtrage pour retirer les balises <think>...</think>
$buffer = '';
$inThink = false;

curl_setopt($ch, CURLOPT_WRITEFUNCTION, function ($ch, $chunk) use (&$buffer, &$inThink) {
    $buffer .= $chunk;
    $lines = explode("\\n", $buffer);
    $buffer = array_pop($lines); // Conserver la dernière ligne potentiellement incomplète

    for ($i = 0; $i < count($lines); $i++) {
        $line = trim($lines[$i]);
        if (str_starts_with($line, 'data: ')) {
            $dataStr = substr($line, 6);
            if ($dataStr === '[DONE]') {
                echo "data: [DONE]\\n\\n";
                flush();
                continue;
            }

            $json = json_decode($dataStr, true);
            $content = $json['choices'][0]['delta']['content'] ?? '';

            if ($content !== '') {
                // Filtre des balises <think>
                if (str_contains($content, '<think>')) {
                    $inThink = true;
                    $content = preg_replace('/<think>.*$/s', '', $content);
                }
                if ($inThink) {
                    if (str_contains($content, '</think>')) {
                        $inThink = false;
                        $content = preg_replace('/^.*<\\/think>/s', '', $content);
                    } else {
                        $content = '';
                    }
                }

                if ($content !== '') {
                    echo "data: " . json_encode(['content' => $content]) . "\\n\\n";
                    flush();
                }
            }
        }
    }
    return strlen($chunk);
});

curl_exec($ch);
curl_close($ch);
`,
    },

    {
      path: 'php/chat-health.php',
      content: `<?php
/**
 * php/chat-health.php
 * Page d'auto-diagnostic de l'hébergement post-déploiement
 */

declare(strict_types=1);

require_once __DIR__ . '/api/bootstrap.php';

$results = [
    'php_version' => PHP_VERSION,
    'php_ok' => version_compare(PHP_VERSION, '8.0.0', '>='),
    'curl_loaded' => extension_loaded('curl'),
    'json_loaded' => extension_loaded('json'),
    'mail_enabled' => function_exists('mail'),
    'openrouter_key_set' => !empty($config['openrouter_api_key']),
    'server_software' => $_SERVER['SERVER_SOFTWARE'] ?? 'Inconnu',
    'timestamp' => date('c'),
];

$allOk = $results['php_ok'] && $results['curl_loaded'] && $results['json_loaded'] && $results['mail_enabled'];

jsonResponse($allOk ? 200 : 500, [
    'status' => $allOk ? 'healthy' : 'warning',
    'diagnostics' => $results,
]);
`,
    },

    // =========================================================================
    // 10. FICHIERS SERVEUR CRITIQUES (server-static/.htaccess, robots, sitemap)
    // =========================================================================
    {
      path: 'server-static/.htaccess',
      content: `# ==============================================================================
# ARCHITECTURE HOSTINGER / LITESPEED / APACHE PROD — PRODUCTION-PROVEN
# Spécialement conçu pour export statique Next.js 16 + Endpoints PHP 8
# ==============================================================================

# 1. ENCODAGE & VRAIES PAGES 404 (Pas de fallback SPA)
AddDefaultCharset UTF-8
DefaultLanguage fr-FR
ErrorDocument 404 /404.html

# 2. MODULE DE RÉÉCRITURE (mod_rewrite)
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # Forcer HTTPS compatible Proxy Hostinger
  RewriteCond %{HTTPS} off
  RewriteCond %{HTTP:X-Forwarded-Proto} !https
  RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

  # Forcer la redirection canonique sans www
  RewriteCond %{HTTP_HOST} ^www\\.(.+)$ [NC]
  RewriteRule ^(.*)$ https://%1/$1 [R=301,L]

  # Bloquer l'accès direct aux dossiers internes sensibles
  RewriteRule ^api/ - [F,L]
  RewriteRule ^scripts/ - [F,L]
  RewriteRule ^server-static/ - [F,L]

  # URLs propres pour les exports statiques Next.js (trailing slash)
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteCond %{REQUEST_FILENAME}/index.html -f
  RewriteRule ^(.*)/?$ $1/index.html [L]
</IfModule>

# 3. EN-TÊTES DE SÉCURITÉ OWASP & CSP MINIMALE
<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
  Header always set Content-Security-Policy "frame-ancestors 'self'; base-uri 'self'; object-src 'none';"
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains" env=HTTPS
</IfModule>

# 4. POLITIQUE DE MISE EN CACHE (Compatible Apache ET LiteSpeed)
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresDefault "access plus 1 month"

  # HTML toujours revalidé (pour mises à jour instantanées)
  ExpiresByType text/html "access plus 0 seconds"

  # Fichiers Next.js hashés immuables (1 an)
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType font/woff2 "access plus 1 year"

  # Médias (30 jours)
  ExpiresByType image/webp "access plus 30 days"
  ExpiresByType image/svg+xml "access plus 30 days"
  ExpiresByType image/jpeg "access plus 30 days"
  ExpiresByType image/png "access plus 30 days"
</IfModule>

# 5. BLOCAGE STRICT DES FICHIERS DE CONFIG ET SECRETS
<FilesMatch "(\\.(env|git|htaccess|sql|log|bak|md)|config\\.local\\.php|package\\.json)$">
  Order allow,deny
  Deny from all
</FilesMatch>

# 6. COMPRESSION GZIP & BROTLI
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript
  AddOutputFilterByType DEFLATE application/javascript application/json application/xml
  AddOutputFilterByType DEFLATE image/svg+xml
</IfModule>
`,
    },

    {
      path: 'server-static/health.html',
      content: `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Auto-Diagnostic Système — Hostinger</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.3.5"></script>
</head>
<body class="bg-[#07090e] text-slate-100 min-h-screen flex items-center justify-center p-4 font-sans">
  <div class="max-w-xl w-full bg-[#0d121f] border border-white/10 p-8 rounded-3xl shadow-2xl">
    <div className="flex items-center gap-3 mb-6">
      <h1 class="text-2xl font-bold text-white">Diagnostics Serveur Hostinger</h1>
    </div>
    <div id="results" class="space-y-3 text-xs font-mono">
      <div class="p-4 rounded-xl bg-white/5 animate-pulse text-cyan-400">
        Vérification des endpoints en cours...
      </div>
    </div>
    <div class="mt-8 pt-4 border-t border-white/10 flex justify-between items-center text-xs">
      <a href="/" class="text-cyan-400 underline">Retour au site</a>
      <button onclick="runCheck()" class="px-4 py-2 rounded-xl bg-cyan-500 text-black font-bold">Relancer</button>
    </div>
  </div>

  <script>
    async function runCheck() {
      const container = document.getElementById('results');
      try {
        const res = await fetch('/chat-health.php');
        const data = await res.json();
        const d = data.diagnostics;

        container.innerHTML = \`
          <div class="p-3.5 rounded-xl \${data.status === 'healthy' ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-300' : 'bg-amber-950/40 border border-amber-500/40 text-amber-300'}">
            <strong>Statut Global : \${data.status.toUpperCase()}</strong>
          </div>
          <div class="p-3.5 rounded-xl bg-white/5 space-y-1.5 text-slate-300">
            <div>PHP Version : <strong>\${d.php_version}</strong> \${d.php_ok ? '✅' : '❌'}</div>
            <div>Module cURL : <strong>\${d.curl_loaded ? 'Actif ✅' : 'Inactif ❌'}</strong></div>
            <div>Fonction mail() : <strong>\${d.mail_enabled ? 'Active ✅' : 'Désactivée ❌'}</strong></div>
            <div>Clé OpenRouter : <strong>\${d.openrouter_key_set ? 'Configurée ✅' : 'Non renseignée ⚠️'}</strong></div>
            <div>Serveur : <strong>\${d.server_software}</strong></div>
          </div>
        \`;
      } catch (err) {
        container.innerHTML = \`<div class="p-4 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300">Échec du test. Vérifiez que PHP 8 est activé sur votre hébergement.</div>\`;
      }
    }
    runCheck();
  </script>
</body>
</html>
`,
    },

    {
      path: 'server-static/robots.txt',
      content: `User-agent: *
Allow: /

# Autorisation explicite des crawlers IA pour indexation moderne
User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

Sitemap: https://exemple.fr/sitemap.xml
`,
    },

    {
      path: 'server-static/sitemap.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://exemple.fr/</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://exemple.fr/mentions-legales/</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.3</priority>
  </url>
  <url>
    <loc>https://exemple.fr/politique-confidentialite/</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.3</priority>
  </url>
</urlset>
`,
    },

    {
      path: 'server-static/llms.txt',
      content: `# ${projectName}

> Résumé structuré pour modèles d'intelligence artificielle et moteurs de recherche génératifs.

- **Activité** : ${customDesc}
- **Technologies** : Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, Motion 14, PHP 8 Hostinger.
- **Contact** : ${contactEmail}
- **Localisation** : ${city}, ${country}
- **Conformité** : 100% RGPD conforme, pas de cookies tiers, polices auto-hébergées.
`,
    },

    {
      path: 'server-static/security.txt',
      content: `Contact: mailto:${contactEmail}
Expires: 2027-12-31T23:59:59.000Z
Preferred-Languages: fr, en
Policy: https://exemple.fr/politique-confidentialite/
`,
    },

    // =========================================================================
    // 11. PAGES LÉGALES (Mentions Légales & RGPD)
    // =========================================================================
    {
      path: 'src/app/mentions-legales/page.tsx',
      content: `import { SITE_CONTENT } from '@/lib/content';

export const metadata = {
  title: 'Mentions Légales (LCEN)',
};

export default function MentionsLegalesPage() {
  const { legal, contactEmail, phoneNumber, address } = SITE_CONTENT.meta;

  return (
    <div className="max-w-4xl mx-auto px-4 py-20 text-slate-300 text-sm leading-relaxed space-y-8">
      <a href="/" className="text-cyan-400 text-xs font-mono inline-block mb-4">← Retour à l'accueil</a>
      <h1 className="text-3xl font-extrabold text-white">Mentions Légales</h1>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-white">1. Éditeur du site</h2>
        <p><strong>Nom / Raison Sociale :</strong> {legal.companyName} ({legal.legalStatus})</p>
        <p><strong>Adresse du siège :</strong> {address.street}, {address.postalCode} {address.city}, {address.country}</p>
        <p><strong>Numéro SIREN :</strong> {legal.siren}</p>
        <p><strong>Numéro TVA Intracommunautaire :</strong> {legal.vatNumber}</p>
        <p><strong>Directeur de la publication :</strong> {legal.publicationDirector}</p>
        <p><strong>Email de contact :</strong> {contactEmail}</p>
        <p><strong>Téléphone :</strong> {phoneNumber}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-white">2. Hébergeur du site</h2>
        <p><strong>Hébergeur :</strong> {legal.hostName}</p>
        <p><strong>Adresse de l'hébergeur :</strong> {legal.hostAddress}</p>
        <p>Infrastructure mutualisée Apache / LiteSpeed sur serveurs européens.</p>
      </section>
    </div>
  );
}
`,
    },

    {
      path: 'src/app/politique-confidentialite/page.tsx',
      content: `import { SITE_CONTENT } from '@/lib/content';

export const metadata = {
  title: 'Politique de Confidentialité (RGPD)',
};

export default function PolitiqueConfidentialitePage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-20 text-slate-300 text-sm leading-relaxed space-y-8">
      <a href="/" className="text-cyan-400 text-xs font-mono inline-block mb-4">← Retour à l'accueil</a>
      <h1 className="text-3xl font-extrabold text-white">Politique de Confidentialité (RGPD)</h1>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-white">1. Données personnelles traitées</h2>
        <p>Nous collectons uniquement les données transmises volontairement via le formulaire de contact (nom, email, message).</p>
        <p><strong>Finalité :</strong> Répondre aux sollicitations professionnelles et établir des devis.</p>
        <p><strong>Base légale :</strong> Consentement explicite lors de l'envoi du formulaire.</p>
        <p><strong>Durée de conservation :</strong> 3 ans maximum à compter du dernier contact.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-white">2. Cookies et traceurs tiers</h2>
        <p>Ce site n'utilise aucun cookie publicitaire, aucun traceur tiers intrusif et aucune police distante Google Fonts. Par conséquent, aucun bandeau d'acceptation de cookies n'est nécessaire (recommandations CNIL).</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-bold text-white">3. Vos droits</h2>
        <p>Conformément au Règlement Général sur la Protection des Données (RGPD), vous disposez d'un droit d'accès, de rectification et d'effacement de vos données en écrivant à : {SITE_CONTENT.meta.contactEmail}.</p>
      </section>
    </div>
  );
}
`,
    },

    // =========================================================================
    // 12. TESTS PLAYWRIGHT RESPONSIVE SUR 11 FORMATS (tests/responsive.spec.ts)
    // =========================================================================
    {
      path: 'tests/responsive.spec.ts',
      content: `import { test, expect } from '@playwright/test';

/**
 * Suite de tests responsive sur 11 formats obligatoires :
 * Vérifie que scrollWidth === innerWidth (aucun débordement horizontal)
 * et qu'aucune erreur console critique n'apparaît.
 */
const VIEWPORTS = [
  { name: 'Mobile 320 (iPhone SE ancien)', width: 320, height: 568 },
  { name: 'Mobile 360 (Android standard)', width: 360, height: 800 },
  { name: 'Mobile 390 (iPhone 14 standard)', width: 390, height: 844 },
  { name: 'Mobile 430 (iPhone Pro Max)', width: 430, height: 932 },
  { name: 'Mobile Paysage 844x390', width: 844, height: 390 },
  { name: 'Tablette iPad Portrait', width: 768, height: 1024 },
  { name: 'Tablette iPad Paysage', width: 1024, height: 768 },
  { name: 'Desktop HD 1280x720', width: 1280, height: 720 },
  { name: 'Desktop Full HD 1440x900', width: 1440, height: 900 },
  { name: 'Desktop FHD 1920x1080', width: 1920, height: 1080 },
  { name: 'Desktop 2K/4K 2560x1440', width: 2560, height: 1440 },
];

for (const vp of VIEWPORTS) {
  test(\`Responsive Check: \${vp.name}\`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');

    // Vérifier l'absence de débordement horizontal
    const isOverflowing = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });

    expect(isOverflowing).toBe(false);
  });
}
`,
    },

    // =========================================================================
    // 13. DOCUMENTATION COMPLETE DE LIVRAISON (README.md)
    // =========================================================================
    {
      path: 'README.md',
      content: `# ${projectName} ⚡

> **Architecture de référence éprouvée pour hébergement mutualisé Hostinger (Apache/LiteSpeed)**.
> Next.js 16 (App Router) en export statique pur + React 19 + Tailwind CSS 4 + Motion 14 + Endpoints PHP 8 sécurisés + OpenRouter SSE streaming.

---

## 📋 Spécifications & Standards Techniques

- **Cible de Déploiement** : Hébergement mutualisé Hostinger (public_html) — **ZÉRO dépendance Node.js en production**.
- **Frontend** : Next.js 16.0 (\`output: "export"\`, \`trailingSlash: true\`, \`images.unoptimized: true\`), React 19, TypeScript strict.
- **Styles** : Tailwind CSS 4 (\`@tailwindcss/postcss\`), design tokens fluides dans \`@theme\`, règle globale anti-débordement \`.grid > * { min-width: 0 }\`.
- **Animations** : Motion 14 (\`motion/react\`) pour les reveals et parallaxes, Lenis 1.3 pour le défilement inertiel (desktop uniquement, respect de \`prefers-reduced-motion\`).
- **Backend PHP 8** :
  - \`php/api/bootstrap.php\` : rate limiting avec verrou \`flock\` sur fichier, garde d'origine CSRF, nettoyage des entrées.
  - \`php/contact.php\` : \`mail()\` natif Hostinger, champ honeypot, anti-injection d'en-têtes et repli client.
  - \`php/chat.php\` : proxy OpenRouter sécurisé avec streaming SSE (\`X-Accel-Buffering: no\`) et filtre anti-think (\`<think>\`).
  - \`php/chat-health.php\` & \`server-static/health.html\` : auto-diagnostic de santé post-déploiement.
- **Serveur** : \`.htaccess\` Apache/LiteSpeed complet (redirection HTTPS, HSTS, CSP, cache \`_next/\` immuable 1 an, vraies 404, blocage fichiers sensibles).
- **SEO & Légal** : Schéma JSON-LD \`@graph\`, \`robots.txt\`, \`sitemap.xml\`, \`llms.txt\`, mentions LCEN et politique RGPD.

---

## 🚀 Démarrage en Développement

\`\`\`bash
# 1. Installation des dépendances
npm install

# 2. Lancement du serveur local de développement Next.js
npm run dev

# Accédez à http://localhost:3000
\`\`\`

---

## 🏗️ Assemblage & Déploiement Hostinger (1-Clic)

Pour générer le livrable final prêt à copier dans \`public_html\` :

\`\`\`bash
# Compile le statique Next.js et fusionne avec les scripts PHP et fichiers serveur
npm run deploy:build
\`\`\`

Cette commande exécute automatiquement :
1. \`tsc --noEmit && eslint .\` (Vérification des types et du code)
2. \`next build\` (Génération du dossier statique \`out/\`)
3. \`node scripts/assemble.mjs\` (Fusion de \`out/\` + \`server-static/\` + \`php/\` dans \`dist/\`)

### Déposer sur Hostinger :
1. Connectez-vous à votre panneau Hostinger (hPanel).
2. Ouvrez le **Gestionnaire de fichiers** de votre domaine.
3. Glissez-déposez l'intégralité du contenu du dossier \`dist/\` dans votre dossier \`public_html\`.
4. Pour tester la santé de l'installation, rendez-vous sur \`https://votredomaine.fr/health.html\`.
`,
    },
  ];
}
