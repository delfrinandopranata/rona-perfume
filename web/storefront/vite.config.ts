import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: import.meta.dirname,
  publicDir: '../../app',
  plugins: [react()],
  build: { copyPublicDir: false, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 4180 },
})
