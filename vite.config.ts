import { defineConfig } from 'vite';

// Vite configuration. Three.js and Rapier are split into their own chunks so
// that game-code changes do not invalidate the (large) engine bundles in
// browser caches after deployment.
export default defineConfig({
  base: './',
  server: { port: 5173, host: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: true,
    // Rapier's compat build inlines its WASM (~1.7 MB gzipped); it is isolated
    // in its own long-cached chunk, so the warning threshold is raised.
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/@dimforge')) return 'rapier';
          return undefined;
        },
      },
    },
  },
});
