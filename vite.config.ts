import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'pwa-192.png', 'pwa-512.png', 'splash/aurora.webp', 'splash/aurora.mp4'],
      manifest: {
        name: 'Kitty Player',
        short_name: 'Kitty',
        description:
          'A personal player for songs on your phone, plus Suno links in Suno’s own player.',
        theme_color: '#110d18',
        background_color: '#110d18',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'en',
        categories: ['music', 'entertainment'],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-maskable-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
          { src: 'icon-monochrome-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'monochrome' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,mp4,woff2,ico,webmanifest}'],
        navigateFallback: 'index.html',
        // Song bytes live in IndexedDB as blob URLs. Don't intercept them.
        navigateFallbackDenylist: [/^\/assets\//],
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
