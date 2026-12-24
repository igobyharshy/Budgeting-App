/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { APP_NAME } from './src/app.config.ts';

export default defineConfig(({ mode }) => ({
  // Relative, so one build works on a site, in a subfolder and inside the APK.
  base: './',
  plugins: [
    react(),
    VitePWA({
      // The APK already has every file on the phone.
      disable: mode === 'android',
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg', 'licences.txt'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Log an expense by saying it in one sentence.',
        lang: 'en-IN',
        display: 'standalone',
        start_url: './',
        background_color: '#f9f9fc',
        theme_color: '#f9f9fc',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,txt}'],
        // Actual's engine is one file of about 5 MB.
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 6000 },
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
}));
