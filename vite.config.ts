import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
// Note: manualChunks ci-dessous est typé via (id: string) — Rollup accepte une fonction.
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        injectRegister: null,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: '/',
          name: 'Nexus',
          short_name: 'Nexus',
          description: 'Cockpit d\'intelligence artificielle tout-en-un, multi-modèles, mode agent autonome et outils natifs.',
          theme_color: '#090a0f',
          background_color: '#090a0f',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    esbuild: {
      target: 'es2022',
      supported: {
        destructuring: true,
      },
    },
    optimizeDeps: {
      esbuildOptions: {
        target: 'es2022',
        supported: {
          destructuring: true,
        },
      },
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          /**
           * Découpe honnête du bundle : les grosses bibliothèques sortent du
           * chunk d'entrée unique (5,6 MB -> entrées parallèles et cache
           * durable). Aucun `chunkSizeWarningLimit` n'est posé : le seuil
           * d'alerte reste à 500 kB pour que la régression reste visible.
           */
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            const p = id.replace(/\\/g, '/');
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(p)) return 'vendor-react';
            if (/\/node_modules\/(three|@types\/three)\//.test(p)) return 'vendor-three';
            if (/\/node_modules\/(firebase|@firebase)\//.test(p)) return 'vendor-firebase';
            if (/\/node_modules\/@google\/genai\//.test(p)) return 'vendor-genai';
            if (/\/node_modules\/(motion|framer-motion)\//.test(p)) return 'vendor-motion';
            if (/\/node_modules\/lucide-react\//.test(p)) return 'vendor-icons';
            if (/\/node_modules\/(jspdf|html2canvas|dompurify|canvg)\//.test(p)) return 'vendor-pdf';
            if (/\/node_modules\/(pptxgenjs|jszip)\//.test(p)) return 'vendor-office';
            if (/\/node_modules\/(prismjs|refractor|react-syntax-highlighter)\//.test(p)) return 'vendor-code';
            if (/\/node_modules\/(react-markdown|remark\S*|micromark\S*|unified|unist\S*|mdast\S*|hast\S*|vfile\S*|character-entities\S*|decode-named-character-reference|property-information|space-separated-tokens|comma-separated-tokens|html-url-attributes|trim-lines|bail|is-plain-obj|zwitch|longest-streak)\//.test(p)) return 'vendor-markdown';
            if (/\/node_modules\/(canvas-confetti|qs|zod)\//.test(p)) return 'vendor-misc';
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      // Autorise les hôtes proxyés (aperçu sandbox, tunnel) en développement.
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
