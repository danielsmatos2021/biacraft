import { defineConfig } from 'vite';

// caminhos relativos: o jogo funciona em qualquer pasta do site (ex.: GitHub Pages em /biacraft/)
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
