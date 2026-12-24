import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

/** Asks for the shop's code together with the page instead of after it, and numbers the offline copy after what was built. */
const release = (): Plugin => ({
  name: 'rona-release', apply: 'build',
  transformIndexHtml: { order: 'post', handler: (_, { bundle }) => {
    const chunks = Object.values(bundle ?? {}).filter(f => f.type === 'chunk'), shop = chunks.find(c => c.facadeModuleId?.endsWith('/src/shop/shell.tsx')), entry = chunks.find(c => c.isEntry)
    return shop ? [...new Set([shop.fileName, ...shop.imports])].filter(f => f !== entry?.fileName && !entry?.imports.includes(f)).map(f => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: '/' + f }, injectTo: 'head' as const })) : []
  } },
  closeBundle() {
    const dist = join(import.meta.dirname, 'dist'), sw = join(dist, 'sw.js'), sum = createHash('sha256')
    for (const f of (readdirSync(dist, { recursive: true }) as string[]).filter(f => /\.\w+$/.test(f)).sort()) sum.update(f).update(readFileSync(join(dist, f)))
    writeFileSync(sw, readFileSync(sw, 'utf8').replace('__BUILD__', sum.digest('hex').slice(0, 12)))
  },
})
export default defineConfig({ root: import.meta.dirname, plugins: [react(), tailwind(), release()], build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'app', assetsInlineLimit: 0, target: 'es2022' } })
