import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/** As on Vercel (vercel.json): a missing built file is a 404 under `vite preview`, not the app. */
const missingAssets404: Plugin = {
  name: 'felt-missing-assets-404',
  configurePreviewServer({ config, middlewares }) {
    const out = resolve(config.root, config.build.outDir);
    middlewares.use((req, res, next) => {
      const path = (req.url ?? '').split('?')[0]!;
      if (!path.startsWith('/assets/') || existsSync(resolve(out, `.${path}`))) return next();
      res.statusCode = 404;
      res.end('Not found');
    });
  },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    missingAssets404,
    // The worker is ours (src/sw.ts) and registered by src/lib/pwa.ts; the plugin lists the files.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      includeManifestIcons: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png}'] },
      manifest: {
        id: '/',
        name: 'FELT',
        short_name: 'FELT',
        description: "No-limit Texas Hold'em with friends.",
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b3d2e',
        theme_color: '#0b3d2e',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    name: 'web',
    environment: 'jsdom',
    exclude: ['e2e/**', 'node_modules/**'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
