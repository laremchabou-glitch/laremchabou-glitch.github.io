import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// "single" mode produces one self-contained index.html (used for the Claude artifact).
// Default mode produces the installable PWA (service worker + manifest) for Netlify.
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    plugins: [
      react(),
      // PWA build only: the same script policy as the Netlify header, written into the page
      // itself, so it also applies when the service worker serves index.html from its cache
      // (cached responses keep the headers of the deploy they were fetched from).
      // Not for the single-file build, whose scripts are inline.
      !single && {
        name: 'csp-meta',
        transformIndexHtml: (html: string) =>
          html.replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="script-src 'self'; object-src 'none'; base-uri 'self'" />`
          )
      },
      single
        ? viteSingleFile()
        : VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg', 'apple-touch-icon.png'],
            manifest: {
              name: 'AM Operations',
              short_name: 'AM Ops',
              description: 'Personal Operations & Productivity System',
              lang: 'fr',
              theme_color: '#0b1530',
              background_color: '#0b1530',
              display: 'standalone',
              orientation: 'portrait',
              start_url: './',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
              ]
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,svg,png}'],
              globIgnores: ['push-sw.js'],
              maximumFileSizeToCacheInBytes: 5_000_000,
              importScripts: ['push-sw.js'] // push notifications (reminders with the app closed)
            }
          })
    ],
    build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 2000 }
  };
});
