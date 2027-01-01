import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {resolveSiteOrigin, rewriteSeoSiteOrigin} from './shared/platformDefaults.ts';

export default defineConfig(({command, mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const activeSiteOrigin = resolveSiteOrigin(
    command === 'serve'
      ? env.VITE_SITE_URL || process.env.VITE_SITE_URL || env.APP_URL || process.env.APP_URL
      : env.VITE_SITE_URL || process.env.VITE_SITE_URL,
  );
  let localFirebaseConfig: Record<string, string> = {};
  try {
    const localConfigPath = path.resolve(import.meta.dirname, 'firebase-applet-config.json');
    if (fs.existsSync(localConfigPath)) {
      const parsed = JSON.parse(fs.readFileSync(localConfigPath, 'utf8')) as Record<string, unknown>;
      for (const key of [
        'apiKey',
        'authDomain',
        'projectId',
        'storageBucket',
        'messagingSenderId',
        'appId',
        'firestoreDatabaseId',
      ]) {
        if (typeof parsed[key] === 'string' && parsed[key].trim()) {
          localFirebaseConfig[key] = parsed[key].trim();
        }
      }
    }
  } catch {
    localFirebaseConfig = {};
  }

  return {
    define: {
      __LOCAL_FIREBASE_CONFIG__: JSON.stringify(localFirebaseConfig),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'dynamic-seo-origin',
        transformIndexHtml(html: string): string {
          if (!activeSiteOrigin) return html;
          return rewriteSeoSiteOrigin(html, activeSiteOrigin);
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          start_url: '/',
          scope: '/',
          name: 'PM-Ustoz',
          short_name: 'PM-Ustoz',
          description:
            "Mavzular bo‘yicha mashqlar, moslashuvchi testlar, Imtihon javoblar varaqasi simulyatori, chuqur tahlil va internetsiz ishlovchi tayyorgarlik platformasi.",
          theme_color: '#2563EB',
          background_color: '#F4F7FC',
          display: 'standalone',
          orientation: 'any',
          lang: 'uz',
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
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/api\//, /^\/assets\//],
          globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,ico,woff2}'],
          globIgnores: ['**/src/assets/images/*.jpg', '**/assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'html-pages',
                networkTimeoutSeconds: 4,
                expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 24 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-css',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-woff',
                expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^\/api\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 600,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|react-is|scheduler)[\\/]/,
                priority: 40,
              },
              {
                name: 'vendor-firebase-firestore',
                test: /node_modules[\\/](firebase|@firebase)[\\/]firestore/,
                priority: 35,
              },
              {
                name: 'vendor-firebase',
                test: /node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-recharts',
                test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|decimal\.js-light|es-toolkit|eventemitter3|immer|reselect|use-sync-external-store)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-xlsx',
                test: /node_modules[\\/]xlsx[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
