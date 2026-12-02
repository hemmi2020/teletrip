import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react()],
  server: {
    port: 5173,
    host: true
  },
  preview: {
    port: 4173,
    host: true,
    allowedHosts: [
      'telitrip.onrender.com',
      'https://www.telitrip.com',
        'https://telitrip.com',
      'localhost',
      'www.telitrip.com',
      'telitrip.com',
      '127.0.0.1',
      'http://localhost:5173'
    ]
  },
  build: {
    outDir: 'dist'
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  }
})
