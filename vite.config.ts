import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative paths so the built app works from a GitHub Pages sub-folder.
  base: './',
  // Shown on the Backup tab, so it is possible to tell which release a phone is running.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    {
      // The cut-out tool downloads its 24 MB engine from its own host on first use, so the
      // copy the bundler would also emit is never loaded. Leave it out of the published app.
      name: 'drop-unused-wasm',
      generateBundle(_options, bundle) {
        for (const fileName of Object.keys(bundle)) {
          if (fileName.endsWith('.wasm')) delete bundle[fileName];
        }
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      // src/app/update.ts registers the service worker, so it can switch to a new release
      // as soon as one arrives instead of two page loads later.
      injectRegister: null,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'],
      workbox: {
        // The cut-out tool's code is large and only needed on the cut-out screen, so it is
        // fetched on first use instead of with the app.
        globIgnores: ['**/ort*', '**/*.wasm'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            // The tool's own code, served with the app but only fetched on first use.
            urlPattern: /\/assets\/ort[^/]*$/,
            handler: 'CacheFirst',
            options: { cacheName: 'cutout-code', cacheableResponse: { statuses: [200] } },
          },
          {
            // The background-removal model and its runtime, downloaded once and then kept so
            // cut-outs work with no internet.
            urlPattern: /^https:\/\/staticimgly\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cutout-tool',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 80 },
            },
          },
        ],
      },
      manifest: {
        name: 'Flower CAD',
        short_name: 'Flower CAD',
        description: 'Design floral arrangements and track what the materials cost.',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        theme_color: '#2f6b4f',
        background_color: '#f6f4ee',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
