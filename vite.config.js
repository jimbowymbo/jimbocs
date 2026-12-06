import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { VitePWA } from 'vite-plugin-pwa';

const demo = p => fileURLToPath(new URL(`./src/js/demo/${p}`, import.meta.url));

// base relativa: funciona igual en https://usuario.github.io/jimbocs/ que en local.
// `--mode demo` sustituye Firebase por una base de datos local (sin red).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    // App instalable y usable sin conexión: guarda la propia app y las fuentes.
    // Los datos (cócteles, notas, fotos) se guardan aparte desde la app.
    VitePWA({
      disable: mode === 'demo',
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: false, // usamos public/site.webmanifest
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com', handler: 'StaleWhileRevalidate', options: { cacheName: 'google-fonts-css' } },
          { urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com', handler: 'CacheFirst', options: { cacheName: 'google-fonts', expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [0, 200] } } },
        ],
      },
    }),
  ],
  resolve: mode === 'demo' ? {
    alias: {
      'firebase/app': demo('firebase-app.js'),
      'firebase/database': demo('firebase-database.js'),
      'firebase/auth': demo('firebase-auth.js'),
    },
  } : {},
  build: {
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    target: 'es2022',
    rollupOptions: {
      output: {
        // Firebase y los datos en trozos propios: cambian poco y el navegador
        // los cachea aunque cambie la lógica de la app.
        manualChunks(id) {
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) return 'firebase';
          if (id.endsWith('/src/js/data.js')) return 'data';
        },
      },
    },
  },
}));
