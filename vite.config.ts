import { defineConfig } from 'vite'
import metadata from './package.json' with { type: 'json' }
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(metadata.version) },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png', 'document.ttf'],
      manifest: {
        name: 'Документум',
        short_name: 'Документум',
        lang: 'ru',
        theme_color: '#f6f7fb',
        background_color: '#f6f7fb',
        display: 'standalone',
        start_url: './',
        scope: './',
        id: './',
        icons: [
          ...[192, 512].map((size) => ({
            src: `icon-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
            purpose: 'any',
          })),
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        skipWaiting: false,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,png,svg,ttf,txt,aff,dic}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
})
