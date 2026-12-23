import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Окно чата — frame.html (открывается во фрейме с хоста ассистента, `/widget/`); загрузчик `public/widget.js`
// и демо-страница копируются как есть. `base: './'` — ресурсы относительно `/widget/`.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: { input: { frame: 'frame.html' } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
