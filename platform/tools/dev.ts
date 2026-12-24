// Local server with fictional data for both markets: `npm run platform:dev`.
// Open /__dev/login?as=cashier&market=ID to sign in as anyone in the seed. That route exists only here, never in the Worker.
// Add --dist to serve the built files under the production security headers.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { createServer as vite } from 'vite'
import { Db, secret, sha } from '../server/core.ts'
import worker from '../server/index.ts'
import { open } from '../tests/rig.ts'

const port = Number(process.env.PORT ?? 5173), origin = `http://localhost:${port}`, web = import.meta.dirname + '/../web', built = process.argv.includes('--dist')
const today = Math.floor(Date.now() / 86400000) * 86400000, rig = await open(today), db = new Db(rig.env.DB)
const dev = built ? null : await vite({ configFile: web + '/vite.config.ts', server: { middlewareMode: true, hmr: { port: port + 1 } }, appType: 'spa' })
const rules: Record<string, string>[] = [], types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }
if (built) { let r: Record<string, string> | null = null; for (const l of String(readFileSync(web + '/dist/_headers')).split('\n')) if (/^\S/.test(l)) rules.push(r = { path: l.trim() }); else if (l.trim()) { const i = l.indexOf(':'); r![l.slice(0, i).trim()] = l.slice(i + 1).trim() } }
createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', origin)
  if (url.pathname === '/__dev/login') {
    const who = rig.w[url.searchParams.get('market') === 'MY' ? 'MY' : 'ID'].who[url.searchParams.get('as') ?? 'owner']; if (!who) { res.writeHead(404).end('Unknown person'); return }
    const token = secret(32), now = Date.now(); await db.batch([db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(token), who.staff, now, now + 36000000, now, now + 36000000)])
    res.writeHead(302, { 'set-cookie': `__Host-rona=${token}; Path=/; Secure; HttpOnly; SameSite=Strict`, location: url.searchParams.get('to') ?? '/staff' }).end(); return
  }
  if (url.pathname.startsWith('/api/')) {
    const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer)
    const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: parts.length ? Buffer.concat(parts) : undefined }) as any, rig.env, { waitUntil: (p: Promise<unknown>) => { p.catch(() => {}) }, passThroughOnException() {} } as any)
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer())); return
  }
  if (dev) { dev.middlewares(req, res); return }
  let file = web + '/dist' + decodeURIComponent(url.pathname); if (url.pathname.includes('..') || !existsSync(file) || statSync(file).isDirectory()) file = web + '/dist/index.html'
  for (const r of rules) if (new RegExp('^' + r.path.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$').test(url.pathname)) for (const [k, v] of Object.entries(r)) if (k !== 'path') res.setHeader(k, v)
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
}).listen(port, () => console.log(`${origin}  staff: ${origin}/__dev/login?as=owner&market=ID\npeople: ${Object.keys(rig.w.ID.who).join(', ')}`))
