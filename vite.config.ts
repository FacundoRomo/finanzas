import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

// base relativa: funciona igual en GitHub Pages (usuario.github.io/finanzas/) y en local.
export default defineConfig({
  base: './',
  plugins: [
    preact(),
    !process.env.VITEST &&
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: './',
          name: 'Finanzas',
          short_name: 'Finanzas',
          description: 'Ingresos y egresos, simple y sin conexión.',
          lang: 'es-AR',
          categories: ['finance'],
          start_url: './',
          scope: './',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0b0b0c',
          theme_color: '#0b0b0c',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          shortcuts: [
            {
              name: 'Nuevo movimiento',
              short_name: 'Nuevo',
              description: 'Cargar un ingreso o egreso rápido',
              url: './?nuevo=1',
              icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html}'],
          cleanupOutdatedCaches: true,
          navigateFallback: 'index.html',
        },
      }),
  ],
});
