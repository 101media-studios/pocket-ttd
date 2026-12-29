import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures builds work on custom domains and GitHub Pages alike
  base: './',
  build: {
    target: 'es2022',
    sourcemap: false
  }
});
