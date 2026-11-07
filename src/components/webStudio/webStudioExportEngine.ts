import { getAssetBlob, getSiteAssets } from './siteAssetStore';
import JSZip from 'jszip';
import { WebProjectFile, ExportFormatId } from './webStudioTypes';
import { generateHostingerNextPhpBundle } from './hostingerNextPhpGenerator';
import { buildReactLivePreviewHtml, isBundlerReactProject } from './webStudioPreviewBuilder';

/** Formats déposés tels quels sur un hébergement statique : la page doit marcher sans `npm run build`. */
const STATIC_DEPLOY_FORMATS = new Set<ExportFormatId>(['hostinger_cpanel', 'single_html', 'vercel_netlify', 'pwa_bundle']);

/**
 * Projet Vite/React source : son index.html charge /src/main.tsx, que le navigateur ne sait pas exécuter
 * (page blanche une fois déposé sur Hostinger). On remplace la page d'entrée par une page autonome qui
 * exécute les vrais modules (React + transpilation TSX dans le navigateur). Les sources restent dans
 * l'archive pour un vrai `npm run build` plus tard.
 */
export function makeStaticDeployableFiles(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  if (!isBundlerReactProject(files)) return files;
  const safeTitle = projectName.replace(/</g, '&lt;');
  const html = buildReactLivePreviewHtml(files, projectName).replace(
    /<title>[\s\S]*?<\/title>/,
    () => `<title>${safeTitle}</title>`,
  );
  const pages = files.filter((f) => /(^|\/)index\.html?$/i.test(f.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);
  const entryPath = pages[0]?.path ?? 'index.html';
  return [{ path: entryPath, content: html }, ...files.filter((f) => f.path !== entryPath)];
}

/**
 * Inlines all CSS and JS files into a single standalone HTML document
 */
export function buildSingleHtmlBundle(files: WebProjectFile[], projectName = 'Projet Web'): string {
  const htmlFile = files.find((f) => f.path.endsWith('.html')) || {
    path: 'index.html',
    content: '<!DOCTYPE html><html><head><title>Web App</title></head><body></body></html>',
  };

  const cssFiles = files.filter((f) => f.path.endsWith('.css'));
  const jsFiles = files.filter((f) => f.path.endsWith('.js') && !f.path.includes('service-worker') && !f.path.includes('sw.js'));
  
  let htmlContent = htmlFile.content;

  // Remove external relative CSS links that exist in the files bundle
  cssFiles.forEach((css) => {
    const filename = css.path.split('/').pop() || css.path;
    const linkRegex = new RegExp(`<link[^>]+href=["'](?:\.\/)?${filename}["'][^>]*>`, 'gi');
    htmlContent = htmlContent.replace(linkRegex, '');
  });

  // Remove external relative JS script tags that exist in the files bundle
  jsFiles.forEach((js) => {
    const filename = js.path.split('/').pop() || js.path;
    const scriptRegex = new RegExp(`<script[^>]+src=["'](?:\.\/)?${filename}["'][^>]*>\\s*<\\/script>`, 'gi');
    htmlContent = htmlContent.replace(scriptRegex, '');
  });

  // Aggregate inlined CSS
  const aggregatedCss = cssFiles.map((c) => `/* --- ${c.path} --- */\n${c.content}`).join('\n\n');
  const styleTag = aggregatedCss.trim() ? `\n  <style>\n${aggregatedCss}\n  </style>` : '';

  // Aggregate inlined JS
  const aggregatedJs = jsFiles.map((j) => `// --- ${j.path} ---\n${j.content}`).join('\n\n');
  const scriptTag = aggregatedJs.trim() ? `\n  <script>\n${aggregatedJs}\n  </script>` : '';

  // Inject CSS before </head>
  if (htmlContent.includes('</head>')) {
    htmlContent = htmlContent.replace('</head>', `${styleTag}\n</head>`);
  } else {
    htmlContent = `${styleTag}\n${htmlContent}`;
  }

  // Inject JS before </body>
  if (htmlContent.includes('</body>')) {
    htmlContent = htmlContent.replace('</body>', `${scriptTag}\n</body>`);
  } else {
    htmlContent = `${htmlContent}\n${scriptTag}`;
  }

  return htmlContent;
}

/**
 * Generates an automated GitHub Repository Bundle with CI/CD and README
 */
export function generateGitHubRepoFiles(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const result: WebProjectFile[] = [...files];

  // README.md
  if (!result.some((f) => f.path === 'README.md')) {
    result.push({
      path: 'README.md',
      content: `# ${projectName} ⚡

> Application web moderne générée avec le **Studio Web 360° & Usine IA**.

## 🚀 Démarrage Rapide

### Option 1 : Ouvrir directement
Ouvrez simplement le fichier \`index.html\` dans n'importe quel navigateur web moderne.

### Option 2 : Serveur local de développement
\`\`\`bash
# Avec npx serve
npx serve .

# Avec Python 3
python3 -m http.server 3000

# Avec Node & Vite (si configuré)
npm install
npm run dev
\`\`\`

## 📦 Structure du Projet

\`\`\`
${files.map((f) => `├── ${f.path}`).join('\n')}
\`\`\`

## 🛠️ Technologies
- **HTML5 Sémantique & Accessibilité**
- **Tailwind CSS & Styling Responsive**
- **JavaScript ES6+**
- **CI/CD GitHub Actions & Déploiement Automatique**

## 📄 Licence
Ce projet est libre de droits et prêt pour la production.
`,
    });
  }

  // .gitignore
  if (!result.some((f) => f.path === '.gitignore')) {
    result.push({
      path: '.gitignore',
      content: `node_modules/
dist/
build/
.DS_Store
*.log
.env
.env.local
.cache/
`,
    });
  }

  // package.json for standard npm workflows
  if (!result.some((f) => f.path === 'package.json')) {
    result.push({
      path: 'package.json',
      content: JSON.stringify(
        {
          name: projectName.toLowerCase().replace(/[^a-z0-9]/g, '-'),
          version: '1.0.0',
          description: `${projectName} - Application web optimisée`,
          scripts: {
            dev: 'vite',
            build: 'vite build',
            preview: 'vite preview',
            serve: 'npx serve .',
          },
          devDependencies: {
            vite: '^6.0.0',
          },
        },
        null,
        2
      ),
    });
  }

  // GitHub Actions Workflow for automatic deployment to GitHub Pages
  if (!result.some((f) => f.path === '.github/workflows/deploy.yml')) {
    result.push({
      path: '.github/workflows/deploy.yml',
      content: `name: Deploy to GitHub Pages

on:
  push:
    branches: [main, master]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Pages
        uses: actions/configure-pages@v4
      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: '.'
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`,
    });
  }

  return result;
}

/**
 * Generates a Complete React + Vite + TypeScript Scaffold from the project
 */
export function generateReactViteBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  // Un projet React existant contient déjà son code et sa configuration : ne pas le réécrire en HTML encapsulé.
  if (isBundlerReactProject(files)) return files.map((file) => ({ ...file }));

  const htmlFile = files.find((f) => f.path.endsWith('.html'));
  const cssFile = files.find((f) => f.path.endsWith('.css'));
  const jsFile = files.find((f) => f.path.endsWith('.js'));

  return [
    {
      path: 'package.json',
      content: JSON.stringify(
        {
          name: projectName.toLowerCase().replace(/[^a-z0-9]/g, '-'),
          private: true,
          version: '1.0.0',
          type: 'module',
          scripts: {
            dev: 'vite',
            build: 'tsc -b && vite build',
            preview: 'vite preview',
          },
          dependencies: {
            react: '^19.0.0',
            'react-dom': '^19.0.0',
            'lucide-react': '^0.546.0',
            'motion': '^12.0.0',
          },
          devDependencies: {
            '@types/react': '^19.0.0',
            '@types/react-dom': '^19.0.0',
            '@vitejs/plugin-react': '^5.0.0',
            autoprefixer: '^10.4.20',
            postcss: '^8.4.49',
            tailwindcss: '^3.4.17',
            typescript: '^5.7.0',
            vite: '^6.0.0',
          },
        },
        null,
        2
      ),
    },
    {
      path: 'vite.config.ts',
      content: `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
  },
});
`,
    },
    {
      path: 'tsconfig.json',
      content: JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2020',
            useDefineForClassFields: true,
            lib: ['ES2020', 'DOM', 'DOM.Iterable'],
            module: 'ESNext',
            skipLibCheck: true,
            moduleResolution: 'bundler',
            allowImportingTsExtensions: true,
            resolveJsonModule: true,
            isolatedModules: true,
            noEmit: true,
            jsx: 'react-jsx',
            strict: true,
            noUnusedLocals: true,
            noUnusedParameters: true,
            noFallthroughCasesInSwitch: true,
          },
          include: ['src'],
        },
        null,
        2
      ),
    },
    {
      path: 'index.html',
      content: `<!doctype html>
<html lang="fr" class="dark">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName} — React & Vite</title>
  </head>
  <body class="bg-[#090b14] text-slate-100 antialiased min-h-screen">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
    },
    {
      path: 'src/main.tsx',
      content: `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,
    },
    {
      path: 'src/index.css',
      content: `@tailwind base;
@tailwind components;
@tailwind utilities;

${cssFile ? cssFile.content : ''}
`,
    },
    {
      path: 'src/App.tsx',
      content: `import React, { useState, useEffect } from 'react';

export default function App() {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(true);
  }, []);

  return (
    <div className="min-h-screen bg-[#090b14] text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="max-w-4xl w-full text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse"></span>
          Application React 19 + Vite + TypeScript
        </div>
        <h1 className="text-4xl sm:text-6xl font-extrabold text-white tracking-tight">
          ${projectName}
        </h1>
        <p className="text-slate-400 max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
          Composants modulaires et réactifs prêts pour l'extension et le déploiement.
        </p>
      </div>
    </div>
  );
}
`,
    },
    {
      path: 'tailwind.config.js',
      content: `/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {},
  },
  plugins: [],
};
`,
    },
  ];
}

/**
 * Generates a Progressive Web App (PWA) bundle with Service Worker and Manifest
 */
export function generatePwaBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const result: WebProjectFile[] = [...files];

  // manifest.webmanifest
  if (!result.some((f) => f.path === 'manifest.webmanifest' || f.path === 'manifest.json')) {
    result.push({
      path: 'manifest.webmanifest',
      content: JSON.stringify(
        {
          name: projectName,
          short_name: projectName.slice(0, 12),
          description: `${projectName} - Application Web Progressive & Hors-Ligne`,
          start_url: './',
          display: 'standalone',
          background_color: '#090b14',
          theme_color: '#f59e0b',
          icons: [
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
        null,
        2
      ),
    });
  }

  // sw.js (Service Worker)
  if (!result.some((f) => f.path === 'sw.js' || f.path === 'service-worker.js')) {
    result.push({
      path: 'sw.js',
      content: `const CACHE_NAME = '${projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-v1';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.webmanifest'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(e.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, responseToCache));
        return networkResponse;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
`,
    });
  }

  // Inject PWA link & script into index.html
  const htmlIndex = result.findIndex((f) => f.path === 'index.html');
  if (htmlIndex >= 0) {
    let html = result[htmlIndex].content;
    if (!html.includes('manifest.webmanifest')) {
      const pwaMeta = `
  <link rel="manifest" href="manifest.webmanifest">
  <meta name="theme-color" content="#f59e0b">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(console.error);
      });
    }
  </script>`;
      html = html.replace('</head>', `${pwaMeta}\n</head>`);
      result[htmlIndex] = { ...result[htmlIndex], content: html };
    }
  }

  return result;
}

/**
 * Generates Dockerfile & NGINX configuration for containerized deployment
 */
export function generateDockerBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const result: WebProjectFile[] = [...files];

  // Dockerfile
  result.push({
    path: 'Dockerfile',
    content: `# Image NGINX ultra-légère et sécurisée pour la production
FROM nginx:alpine

# Sécurité & Utilisateur non-root
RUN addgroup -g 1000 -S appuser && adduser -u 1000 -S appuser -G appuser

# Copie de la configuration NGINX optimisée
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copie des fichiers statiques du site
COPY . /usr/share/nginx/html

# Droits appropriés
RUN chown -R appuser:appuser /usr/share/nginx/html /var/cache/nginx /var/log/nginx /etc/nginx/conf.d
RUN touch /var/run/nginx.pid && chown -R appuser:appuser /var/run/nginx.pid

USER appuser

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s \\
  CMD wget --quiet --tries=1 --spider http://localhost:80/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
`,
  });

  // nginx.conf
  result.push({
    path: 'nginx.conf',
    content: `server {
    listen 80;
    server_name localhost;
    root /usr/share/nginx/html;
    index index.html;

    # Compression GZIP
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript image/svg+xml;
    gzip_min_length 256;

    # Headers de Sécurité
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Mise en cache des assets statiques
    location ~* \\.(?:css|js|jpg|jpeg|gif|png|ico|cur|gz|svg|svgz|mp4|ogg|ogv|webm|htc|woff2|woff)$ {
        expires 1M;
        access_log off;
        add_header Cache-Control "public";
    }
}
`,
  });

  // docker-compose.yml
  result.push({
    path: 'docker-compose.yml',
    content: `version: '3.8'

services:
  web:
    build: .
    container_name: ${projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-app
    ports:
      - "3000:80"
    restart: unless-stopped
    environment:
      - NODE_ENV=production
`,
  });

  return result;
}

/**
 * Generates Vercel & Netlify configuration files
 */
export function generateVercelNetlifyBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const result: WebProjectFile[] = [...files];

  // vercel.json
  result.push({
    path: 'vercel.json',
    content: JSON.stringify(
      {
        version: 2,
        name: projectName.toLowerCase().replace(/[^a-z0-9]/g, '-'),
        routes: [
          {
            handle: 'filesystem',
          },
          {
            src: '/(.*)',
            dest: '/index.html',
          },
        ],
        headers: [
          {
            source: '/(.*)',
            headers: [
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
              { key: 'X-XSS-Protection', value: '1; mode=block' },
            ],
          },
        ],
      },
      null,
      2
    ),
  });

  // netlify.toml
  result.push({
    path: 'netlify.toml',
    content: `[build]
  publish = "."

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "SAMEORIGIN"
    X-Content-Type-Options = "nosniff"
    X-XSS-Protection = "1; mode=block"
`,
  });

  return result;
}

/**
 * Generates a full Markdown export documentation with code snippets and prompt instructions
 */
export function generateMarkdownDoc(files: WebProjectFile[], projectName = 'Projet Web'): string {
  return `# Documentation & Code Source — ${projectName} ⚡

Généré le ${new Date().toLocaleString('fr-FR')} via le **Studio Web 360° & Usine IA**.

---

## 📁 Arborescence des Fichiers (${files.length} fichiers)

${files.map((f) => `- \`${f.path}\` (${(f.content.length / 1024).toFixed(1)} Ko)`).join('\n')}

---

${files
  .map(
    (f) => `### 📄 Fichier : \`${f.path}\`

\`\`\`${f.path.split('.').pop() || 'text'}
${f.content}
\`\`\`
`
  )
  .join('\n---\n\n')}
`;
}

/**
 * Generates an installable WordPress Theme ZIP structure
 */
export function generateWordPressThemeBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'custom_theme';
  const htmlFile = files.find((f) => f.path.endsWith('.html')) || {
    path: 'index.html',
    content: '<!DOCTYPE html><html><head><title>WordPress Theme</title></head><body><header><h1>Welcome</h1></header><main><p>Contenu principal</p></main></body></html>',
  };
  const cssFile = files.find((f) => f.path.endsWith('.css'));
  const jsFiles = files.filter((f) => f.path.endsWith('.js') && !f.path.includes('service-worker'));

  const result: WebProjectFile[] = [];

  // 1. style.css with standard WordPress theme header
  const wpThemeHeader = `/*
Theme Name: ${projectName} (IA Studio)
Theme URI: https://wordpress.org/themes/
Author: Usine Web 360° & Studio IA
Author URI: https://wordpress.org
Description: Thème WordPress moderne, responsive et performant, exporté directement depuis l'Usine Web & Studio IA.
Version: 1.0.0
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
License: GNU General Public License v2 or later
License URI: http://www.gnu.org/licenses/gpl-2.0.html
Text Domain: ${slug}
Tags: responsive-layout, clean, modern, custom-colors, full-site-editing
*/

/* --- Styles du projet --- */
${cssFile ? cssFile.content : 'body { margin: 0; font-family: system-ui, sans-serif; }'}
`;
  result.push({ path: 'style.css', content: wpThemeHeader });

  // 2. Extract HTML parts (header, body content, footer)
  const rawHtml = htmlFile.content;
  const headerMatch = rawHtml.match(/<header[\s\S]*?<\/header>/i);
  const headerHtml = headerMatch ? headerMatch[0] : `  <header class="site-header py-6 bg-slate-900 text-white text-center border-b border-white/10">\n    <div class="max-w-6xl mx-auto px-4">\n      <h1 class="text-2xl font-bold"><?php bloginfo('name'); ?></h1>\n      <p class="text-sm text-slate-400"><?php bloginfo('description'); ?></p>\n    </div>\n  </header>`;

  const footerMatch = rawHtml.match(/<footer[\s\S]*?<\/footer>/i);
  const footerHtml = footerMatch ? footerMatch[0] : `  <footer class="site-footer py-8 bg-slate-950 text-slate-400 text-center border-t border-white/10 text-xs">\n    <p>&copy; <?php echo date('Y'); ?> <?php bloginfo('name'); ?>. Tous droits réservés.</p>\n  </footer>`;

  // Extract inner body without header and footer for index.php
  let bodyContent = rawHtml;
  if (bodyContent.includes('<body')) {
    bodyContent = bodyContent.substring(bodyContent.indexOf('>', bodyContent.indexOf('<body')) + 1);
  }
  if (bodyContent.includes('</body>')) {
    bodyContent = bodyContent.substring(0, bodyContent.indexOf('</body>'));
  }
  if (headerMatch) {
    bodyContent = bodyContent.replace(headerMatch[0], '');
  }
  if (footerMatch) {
    bodyContent = bodyContent.replace(footerMatch[0], '');
  }
  // Strip trailing script tags from body content
  bodyContent = bodyContent.replace(/<script[\s\S]*?<\/script>/gi, '');

  // 3. header.php
  result.push({
    path: 'header.php',
    content: `<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
  <meta charset="<?php bloginfo('charset'); ?>">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="profile" href="https://gmpg.org/xfn/11">
  <script src="https://cdn.tailwindcss.com"></script>
  <?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<div id="page" class="site min-h-screen flex flex-col">
${headerHtml}
`,
  });

  // 4. footer.php
  result.push({
    path: 'footer.php',
    content: `
${footerHtml}
</div><!-- #page -->
<?php wp_footer(); ?>
</body>
</html>
`,
  });

  // 5. index.php
  result.push({
    path: 'index.php',
    content: `<?php
/**
 * The main template file for ${projectName}
 *
 * @package ${slug}
 */

get_header();
?>

<main id="primary" class="site-main flex-grow">
  <?php if ( have_posts() ) : ?>
    <div class="site-content">
      ${bodyContent.trim() || `<?php while ( have_posts() ) : the_post(); ?>\n        <article id="post-<?php the_ID(); ?>" <?php post_class('max-w-4xl mx-auto p-6'); ?>>\n          <h2 class="text-2xl font-bold mb-4"><?php the_title(); ?></h2>\n          <div class="entry-content text-slate-300"><?php the_content(); ?></div>\n        </article>\n      <?php endwhile; ?>`}
    </div>
  <?php else : ?>
    <div class="max-w-3xl mx-auto py-12 text-center">
      <p class="text-slate-400">Aucun article publié pour le moment.</p>
    </div>
  <?php endif; ?>
</main>

<?php
get_footer();
`,
  });

  // 6. functions.php
  result.push({
    path: 'functions.php',
    content: `<?php
/**
 * ${projectName} functions and definitions
 *
 * @package ${slug}
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit; // Exit if accessed directly.
}

function ${slug}_setup() {
    // Add theme supports
    add_theme_support( 'title-tag' );
    add_theme_support( 'post-thumbnails' );
    add_theme_support( 'responsive-embeds' );
    add_theme_support( 'html5', array(
        'search-form',
        'comment-form',
        'comment-list',
        'gallery',
        'caption',
        'style',
        'script',
    ) );
    add_theme_support( 'custom-logo', array(
        'height'      => 100,
        'width'       => 400,
        'flex-height' => true,
        'flex-width'  => true,
    ) );

    // Register primary navigation menu
    register_nav_menus( array(
        'primary' => esc_html__( 'Menu Principal', '${slug}' ),
        'footer'  => esc_html__( 'Menu Pied de Page', '${slug}' ),
    ) );
}
add_action( 'after_setup_theme', '${slug}_setup' );

function ${slug}_scripts() {
    // Enqueue theme stylesheet
    wp_enqueue_style( '${slug}-style', get_stylesheet_uri(), array(), '1.0.0' );

    // Enqueue theme javascript if present
    if ( file_exists( get_template_directory() . '/script.js' ) ) {
        wp_enqueue_script( '${slug}-script', get_template_directory_uri() . '/script.js', array(), '1.0.0', true );
    }
}
add_action( 'wp_enqueue_scripts', '${slug}_scripts' );
`,
  });

  // 7. front-page.php (Dedicated home page)
  result.push({
    path: 'front-page.php',
    content: `<?php
/**
 * The template for displaying the front page
 *
 * @package ${slug}
 */

get_header();
?>

<main id="primary" class="site-main flex-grow">
${bodyContent.trim()}
</main>

<?php
get_footer();
`,
  });

  // 8. page.php (Generic page template)
  result.push({
    path: 'page.php',
    content: `<?php
/**
 * The template for displaying standard pages
 *
 * @package ${slug}
 */

get_header();
?>

<main id="primary" class="site-main flex-grow max-w-5xl mx-auto px-4 py-12">
  <?php while ( have_posts() ) : the_post(); ?>
    <article id="post-<?php the_ID(); ?>" <?php post_class(); ?>>
      <header class="entry-header mb-8">
        <h1 class="text-3xl font-extrabold text-white tracking-tight"><?php the_title(); ?></h1>
      </header>
      <div class="entry-content text-slate-300 leading-relaxed">
        <?php the_content(); ?>
      </div>
    </article>
  <?php endwhile; ?>
</main>

<?php
get_footer();
`,
  });

  // 9. Keep existing javascript & assets
  jsFiles.forEach((js) => {
    result.push({ path: js.path, content: js.content });
  });

  // Other non-html files (images, assets, json)
  files.forEach((f) => {
    if (!f.path.endsWith('.html') && !f.path.endsWith('.css') && !result.some((r) => r.path === f.path)) {
      result.push(f);
    }
  });

  // 10. README.txt and instructions
  result.push({
    path: 'readme.txt',
    content: `=== ${projectName} ===
Contributors: Usine Web 360 Studio
Requires at least: 6.0
Tested up to: 6.7
Stable tag: 1.0.0
License: GPLv2 or later

== Description ==
Thème WordPress généré par Usine Web 360 & Studio IA.
100% prêt à l'emploi.

== Installation ==
1. Dans votre tableau de bord WordPress, allez dans "Apparence" > "Thèmes".
2. Cliquez sur "Ajouter un thème", puis sur "Téléverser un thème".
3. Choisissez cette archive ZIP et cliquez sur "Installer maintenant".
4. Cliquez sur "Activer".
`,
  });

  return result;
}

/**
 * Generates a full Hostinger & cPanel / Shared Hosting ready archive
 */
export function generateHostingerCPanelBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const result: WebProjectFile[] = [...files];

  // 1. High-Performance .htaccess with GZIP, Caching, Security Headers, HTTPS and Clean URLs
  result.push({
    path: '.htaccess',
    content: `# ==============================================================================
# ARCHITECTURE HOSTINGER / CPANEL & APACHE PROD — OPTIMISATION COMPLÈTE
# Généré par Usine Web 360° & Studio IA
# ==============================================================================

# 1. ENCODAGE PAR DÉFAUT
AddDefaultCharset UTF-8
DefaultLanguage fr-FR

# 2. FORCE REDIRECTION HTTPS (SSL OBLIGATOIRE)
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTPS} off
  RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</IfModule>

# 3. SÉCURITÉ RENFORCÉE (OWASP HEADERS)
<IfModule mod_headers.c>
  Header set X-XSS-Protection "1; mode=block"
  Header set X-Content-Type-Options "nosniff"
  Header set X-Frame-Options "SAMEORIGIN"
  Header set Referrer-Policy "strict-origin-when-cross-origin"
  Header set Permissions-Policy "geolocation=(), microphone=(), camera=()"
</IfModule>

# 4. COMPRESSION GZIP / BROTLI (VITESSE ACCÉLÉRÉE)
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript
  AddOutputFilterByType DEFLATE application/javascript application/x-javascript application/json
  AddOutputFilterByType DEFLATE application/xml application/xhtml+xml application/rss+xml
  AddOutputFilterByType DEFLATE image/svg+xml
</IfModule>

# 5. MISE EN CACHE NAVIGATEUR (CACHE EXPIRES)
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresDefault "access plus 1 month"
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType image/jpeg "access plus 1 year"
  ExpiresByType image/png "access plus 1 year"
  ExpiresByType image/webp "access plus 1 year"
  ExpiresByType image/svg+xml "access plus 1 year"
  ExpiresByType font/woff2 "access plus 1 year"
</IfModule>

# 6. URLS PROPRES & ROUTAGE (Clean URLs sans .html)
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteCond %{REQUEST_FILENAME}\\.html -f
  RewriteRule ^(.*)$ $1.html [NC,L]
</IfModule>

# 7. PROTECTION DES FICHIERS SENSIBLES
<FilesMatch "(\\.(env|git|htaccess|json|config|log|md)|package\\.json)$">
  Order allow,deny
  Deny from all
</FilesMatch>

# 8. PAGE D'ERREUR 404 PERSONNALISÉE
ErrorDocument 404 /404.html
`,
  });

  // 2. Custom 404.html error page
  if (!result.some((f) => f.path === '404.html')) {
    result.push({
      path: '404.html',
      content: `<!DOCTYPE html>
<html lang="fr" class="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Page non trouvée — 404</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-[#090b14] text-slate-100 min-h-screen flex items-center justify-center p-6 text-center">
  <div class="max-w-md w-full bg-[#111422] border border-white/10 p-8 rounded-3xl shadow-2xl">
    <div class="text-6xl mb-4">🔍</div>
    <h1 class="text-3xl font-extrabold text-white mb-2">Page introuvable</h1>
    <p class="text-sm text-slate-400 mb-6 leading-relaxed">
      La page que vous cherchez n'existe pas ou a été déplacée.
    </p>
    <a href="/" class="inline-block px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-sm transition-all shadow-lg shadow-amber-500/20">
      Retour à l'accueil
    </a>
  </div>
</body>
</html>`,
    });
  }

  // 3. robots.txt
  if (!result.some((f) => f.path === 'robots.txt')) {
    result.push({
      path: 'robots.txt',
      content: `User-agent: *
Allow: /

Sitemap: /sitemap.xml
`,
    });
  }

  // 4. sitemap.xml
  if (!result.some((f) => f.path === 'sitemap.xml')) {
    result.push({
      path: 'sitemap.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>/</loc>
    <lastmod>${new Date().toISOString().split('T')[0]}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`,
    });
  }

  // 5. Hostinger deployment guide
  result.push({
    path: 'DEPLOY_HOSTINGER.txt',
    content: `==============================================================================
GUIDE DE DÉPLOIEMENT EN 1 CLIC SUR HOSTINGER / CPANEL
==============================================================================
Projet : ${projectName}
Date : ${new Date().toLocaleDateString('fr-FR')}

OPTION 1 : Déploiement via le Gestionnaire de Fichiers Hostinger (Recommandé)
------------------------------------------------------------------------------
1. Connectez-vous à votre panneau Hostinger (hPanel).
2. Rendez-vous dans "Sites Web" > Cliquez sur votre domaine > "Gestionnaire de fichiers".
3. Ouvrez le dossier "public_html".
4. Glissez-déposez cette archive ZIP directement dans public_html.
5. Faites un clic droit sur le ZIP et choisissez "Extraire" (Extract).
6. Félicitations ! Votre site est immédiatement en ligne avec HTTPS, compression GZIP
   et en-têtes de sécurité configurés via le .htaccess fourni.

OPTION 2 : Déploiement via FTP (FileZilla / WinSCP)
------------------------------------------------------------------------------
1. Décompressez l'archive ZIP sur votre ordinateur.
2. Connectez-vous à votre compte FTP Hostinger.
3. Glissez tous les fichiers décompressés directement dans le dossier "public_html".

Compatible avec :
- Hostinger Web Hosting (Single, Premium, Business, Cloud)
- cPanel / Plesk / DirectAdmin
- Serveurs Apache & LiteSpeed
==============================================================================
`,
  });

  return result;
}

/**
 * Generates a full Node.js / Express production server bundle
 */
export function generateNodeJsExpressBundle(files: WebProjectFile[], projectName = 'Projet Web'): WebProjectFile[] {
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]/g, '-') || 'node-web-app';
  const result: WebProjectFile[] = [];

  // 1. package.json for Node.js Express server
  result.push({
    path: 'package.json',
    content: JSON.stringify(
      {
        name: slug,
        version: '1.0.0',
        description: `Application Web Node.js pour ${projectName}`,
        main: 'server.js',
        scripts: {
          start: 'node server.js',
          dev: 'nodemon server.js',
        },
        dependencies: {
          express: '^4.21.2',
          compression: '^1.7.4',
          helmet: '^7.1.0',
          cors: '^2.8.5',
        },
        devDependencies: {
          nodemon: '^3.1.0',
        },
        engines: {
          node: '>=18.0.0',
        },
      },
      null,
      2
    ),
  });

  // 2. server.js Express implementation
  result.push({
    path: 'server.js',
    content: `const express = require('express');
const path = require('path');
const helmet = require('helmet');
const compression = require('compression');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware de sécurité et compression
app.use(helmet({
  contentSecurityPolicy: false, // Permet l'intégration fluide des CDN (Tailwind, Google Fonts)
}));
app.use(compression());
app.use(cors());
app.use(express.json());

// Servir les fichiers statiques depuis le dossier public
const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir, {
  maxAge: process.env.NODE_ENV === 'production' ? '1d' : 0,
}));

// Route de santé
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    project: '${projectName}',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Fallback SPA vers index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Démarrage du serveur
app.listen(PORT, '0.0.0.0', () => {
  console.log(\`🚀 Serveur \${'${projectName}'} en ligne sur http://localhost:\${PORT}\`);
});
`,
  });

  // 3. Procfile for PaaS (Heroku, Render, Railway)
  result.push({
    path: 'Procfile',
    content: 'web: node server.js\n',
  });

  // 4. .env.example
  result.push({
    path: '.env.example',
    content: `NODE_ENV=production
PORT=3000
`,
  });

  // 5. Place all web project files into public/ folder
  files.forEach((f) => {
    result.push({
      path: `public/${f.path}`,
      content: f.content,
    });
  });

  // 6. README.md
  result.push({
    path: 'README.md',
    content: `# ${projectName} — Serveur Node.js / Express 🚀

Application web servie par un serveur Express léger et sécurisé avec support compression et en-têtes de sécurité.

## 📦 Démarrage en Local

\`\`\`bash
# 1. Installer les dépendances
npm install

# 2. Lancer en mode production
npm start

# 3. Lancer en mode développement (avec rechargement automatique)
npm run dev
\`\`\`

Le site sera accessible sur : **http://localhost:3000**

## 🌐 Déploiement
- **Hostinger VPS / Node.js** : Uploadez le dossier, lancez \`npm install\` et configurez le port.
- **Heroku / Render / Railway** : Connectez votre dépôt Git, le \`Procfile\` est déjà configuré.
- **Docker** : Fonctionne directement avec n'importe quelle image \`node:20-alpine\`.
`,
  });

  return result;
}

const ALREADY_COMPRESSED_RE = /\.(?:jpe?g|png|gif|webp|avif|mp4|webm|mov|mp3|m4a|ogg|wav|aac|woff2?|zip|gz|br|pdf)$/i;

/**
 * Universal Zip Exporter creating downloadable archives
 */
export async function createExportZipBlob(opts: {
  files: WebProjectFile[];
  format: ExportFormatId;
  projectName: string;
}): Promise<{ blob: Blob; filename: string }> {
  const { format, projectName } = opts;
  const zip = new JSZip();
  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'projet_web';

  const deployable = STATIC_DEPLOY_FORMATS.has(format) ? makeStaticDeployableFiles(opts.files, projectName) : opts.files;
  const files = deployable;
  let exportFiles: WebProjectFile[] = files;

  if (format === 'single_html') {
    const singleHtml = isBundlerReactProject(opts.files) ? files[0].content : buildSingleHtmlBundle(files, projectName);
    return {
      blob: new Blob([singleHtml], { type: 'text/html;charset=utf-8' }),
      filename: `${safeName}_standalone.html`,
    };
  }

  if (format === 'markdown_doc') {
    const md = generateMarkdownDoc(files, projectName);
    return {
      blob: new Blob([md], { type: 'text/markdown;charset=utf-8' }),
      filename: `${safeName}_documentation.md`,
    };
  }

  if (format === 'hostinger_next_php') {
    exportFiles = generateHostingerNextPhpBundle(files, projectName);
  } else if (format === 'wordpress_theme') {
    exportFiles = generateWordPressThemeBundle(files, projectName);
  } else if (format === 'hostinger_cpanel') {
    exportFiles = generateHostingerCPanelBundle(files, projectName);
  } else if (format === 'nodejs_express') {
    exportFiles = generateNodeJsExpressBundle(files, projectName);
  } else if (format === 'github_repo') {
    exportFiles = generateGitHubRepoFiles(files, projectName);
  } else if (format === 'react_vite') {
    exportFiles = generateReactViteBundle(files, projectName);
  } else if (format === 'pwa_bundle') {
    exportFiles = generatePwaBundle(files, projectName);
  } else if (format === 'docker_cloud') {
    exportFiles = generateDockerBundle(files, projectName);
  } else if (format === 'vercel_netlify') {
    exportFiles = generateVercelNetlifyBundle(files, projectName);
  }

  // Add all files to zip
  exportFiles.forEach((file) => {
    zip.file(file.path, file.content);
  });

  // Site importé depuis un ZIP : on réinjecte ses ressources binaires (images, polices, audio/vidéo) à leur emplacement
  // d'origine, sauf pour les formats qui réorganisent complètement l'arborescence.
  const siteAssets = getSiteAssets();
  if (siteAssets && siteAssets.entryPath && (exportFiles.some((f) => f.path === siteAssets.entryPath) || opts.files.some((f) => f.path === siteAssets.entryPath))) {
    const present = new Set(exportFiles.map((f) => f.path));
    for (const entry of siteAssets.entries.values()) {
      if (present.has(entry.path)) continue;
      const blob = await getAssetBlob(entry);
      const compression = ALREADY_COMPRESSED_RE.test(entry.path) ? 'STORE' : 'DEFLATE';
      zip.file(entry.path, blob, { compression });
      // Vite sert public/ à la racine du site : la page autonome référence /logo.png, pas /public/logo.png.
      const publicPrefix = `${siteAssets.webRoot}public/`;
      if (deployable !== opts.files && entry.path.startsWith(publicPrefix)) {
        const rootPath = siteAssets.webRoot + entry.path.slice(publicPrefix.length);
        if (!present.has(rootPath)) zip.file(rootPath, blob, { compression });
      }
    }
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob: zipBlob,
    filename: `${safeName}_${format}.zip`,
  };
}
