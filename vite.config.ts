import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
// IMPORTANTE: antes de entregar por GitHub Pages, cambiar este base para que
// coincida EXACTO con el nombre del repositorio en GitHub:
// base: '/nombre-del-repo/'  →  queda en <usuario>.github.io/nombre-del-repo/
// En desarrollo local (npm run dev) este valor no afecta nada.
export default defineConfig({
  base: '/raiz-local-vivero/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
})
