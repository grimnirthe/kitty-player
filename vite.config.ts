import path from 'node:path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const rawBase = process.env.KITTY_BASE?.trim() || '/'
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
const nativeShell = process.env.KITTY_NATIVE === '1'

export default defineConfig({
  base,
  define: nativeShell ? { 'import.meta.env.VITE_KITTY_NATIVE': '"1"' } : {},
  resolve: nativeShell
    ? { alias: { 'virtual:pwa-register': path.resolve('src/pwa-stub.ts') } }
    : {},
  plugins: [
    react(),
    ...(nativeShell
      ? []
      : [
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icon-face-192.png', 'icon-face-512.png', 'splash/aurora.webp', 'splash/aurora.mp4'],
      manifest: {
        name: 'Kitty Player',
        short_name: 'Kitty',
        description:
          'A personal player for songs on your phone, plus Suno links in Suno’s own player.',
        theme_color: '#110d18',
        background_color: '#110d18',
        display: 'standalone',
        id: base,
        start_url: `${base}index.html`,
        scope: base,
        lang: 'en',
        categories: ['music', 'entertainment'],
        icons: [
          { src: 'icon-face-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-face-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-face-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'any' },
          { src: 'icon-face-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-face-maskable-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
          { src: 'icon-face-mono-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
          { src: 'icon-face-mono-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'monochrome' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,mp4,woff2,ico,webmanifest}'],
        navigateFallback: 'index.html',
        // Song bytes live in IndexedDB as blob URLs. Don't intercept them.
        navigateFallbackDenylist: [/\/assets\//],
        runtimeCaching: [],
      },
      devOptions: { enabled: false },
    }),
      ]),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
