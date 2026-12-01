import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'お金の計画',
        short_name: 'お金',
        display: 'standalone',
        lang: 'ja',
        start_url: './',
        scope: './',
        theme_color: '#2f7d5b',
        background_color: '#f6f7f4',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'] },
    }),
  ],
  test: {
    environment: 'jsdom',
    env: { TZ: 'Asia/Tokyo' },
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
