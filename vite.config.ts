import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  server: {
    // Express API (npm run api:dev) руу /api хүсэлтийг дамжуулна (.env-ийн API_PROXY_TARGET-оор өөрчилж болно)
    proxy: { '/api': loadEnv(mode, process.cwd(), '').API_PROXY_TARGET || 'http://localhost:4000' },
  },
}))
