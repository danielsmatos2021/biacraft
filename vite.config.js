import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// caminhos relativos: o jogo funciona em qualquer pasta do site (ex.: GitHub Pages em /biacraft/)
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2000,
    // duas páginas: o jogo e o painel do admin
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), admin: resolve(import.meta.dirname, 'admin.html') } },
  },
  // no "npm run dev", as chamadas /api vão para o servidor (npm run server, porta 8787)
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
