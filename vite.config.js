import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const demo = p => fileURLToPath(new URL(`./src/js/demo/${p}`, import.meta.url));

// base relativa: funciona igual en https://usuario.github.io/jimbocs/ que en local.
// `--mode demo` sustituye Firebase por una base de datos local (sin red).
export default defineConfig(({ mode }) => ({
  base: './',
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
