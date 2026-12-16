import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Göreli taban yolu: GitHub Pages alt dizininde de (kullanici.github.io/depo/) çalışır.
  base: './',
  plugins: [react(), tailwindcss()],
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 30_000 },
});
