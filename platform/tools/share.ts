// Draws the pictures that chat apps show beside a shared link, 1200 by 630, from the shop's own colours, type and bottles.
// Usage: node platform/tools/share.ts. Run it again after changing the colours in style.css or a bottle, and commit the files.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { browserPath } from '../tests/site.ts'
import { cli } from '../../tools/cli.ts'

cli({ about: 'Draws the pictures that chat apps show beside a shared link, from the shop’s own colours, type and bottles.', examples: ['node platform/tools/share.ts'], usage: ['node platform/tools/share.ts'], notes: ['Run it again after changing the colours in style.css or a bottle, and commit the files.'] })

const pub = join(import.meta.dirname, '../web/public/assets'), css = readFileSync(join(import.meta.dirname, '../web/src/style.css'), 'utf8')
const data = (f: string, type: string) => `data:${type};base64,${readFileSync(join(pub, f)).toString('base64')}`, bottle = (f: string, h: number, more = '') => `<img src="${data(`scent/${f}.webp`, 'image/webp')}" style="height:${h}px;${more}">`
const color = (name: string) => new RegExp(`--color-${name}:\\s*(#\\w+)`).exec(css)![1], fields = Object.fromEntries([...css.matchAll(/\[data-field=(\w+)\] \{ --field: ([^;]+); --on: [^;]+; --word: ([^;]+);/g)].map(m => [m[1], [m[2], m[3]].map(v => v.replace(/var\(--color-(\w+)\)/, (_, n) => color(n)))]))
const cards: Record<string, [string, string]> = {
  home: ['fresh', ['floral', 'fresh', 'woody'].map((f, i) => bottle('bottle-' + f, i === 1 ? 540 : 450, i === 1 ? 'margin:0 -30px;z-index:1' : '')).join('')],
  ...Object.fromEntries(['fresh', 'floral', 'woody', 'amber'].map(f => [f, [f, bottle('bottle-' + f, 510)]])), mixed: ['mixed', bottle('trio', 540)], house: ['house', '']
}
mkdirSync(join(pub, 'share'), { recursive: true }); const b = await chromium.launch({ executablePath: browserPath, args: ['--no-sandbox'] }), p = await b.newPage({ viewport: { width: 1200, height: 630 } })
for (const [name, [field, art]] of Object.entries(cards)) {
  const [ground, word] = fields[field]
  await p.setContent(`<style>@font-face{font-family:C;src:url(${data('fonts/CormorantGaramond_700Bold.woff2', 'font/woff2')})}body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;background:${ground}}p{position:absolute;inset:0;margin:0;display:grid;place-items:center;font:700 ${art ? 400 : 300}px/1 C;color:${word};${art ? 'letter-spacing:-.02em' : 'letter-spacing:.1em;text-indent:.1em'}}div{position:absolute;inset:0 0 34px;display:flex;align-items:end;justify-content:center}img{filter:drop-shadow(0 22px 16px rgb(30 6 8/.35))}</style>${name === 'home' ? '' : '<p>RONA</p>'}<div>${art}</div>`)
  await p.evaluate('Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]).then(() => 1)'); const shot = await p.screenshot({ type: 'jpeg', quality: 84 }); writeFileSync(join(pub, 'share', name + '.jpg'), shot); console.log(name, Math.round(shot.length / 1024) + ' KB')
}
await b.close()
