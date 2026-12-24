import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({ root: import.meta.dirname, plugins: [react(), tailwind()], build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'app', assetsInlineLimit: 0, target: 'es2022' } })
