// Local server with fictional data for both markets: `npm run platform:dev`.
// Open /__dev/login?as=cashier&market=ID to sign in as anyone in the seed. That route exists only here, never in the Worker.
// Add &at=store, &at=second or &at=warehouse to hold that role in one place only.
// Add --empty for two companies that have just begun: no store, product or colleague. The owners' links are printed, and anyone else is hired when they first sign in.
// Set PORT for another port than 5173. PORT=0 takes any free one, and the output names it.
// Set TLS to a folder with key.pem and cert.pem to serve https. Safari keeps no sign-in on plain http, not even on localhost.
// Add --dist to serve the built files under the production security headers.
import { createServer } from 'node:http'
import { createServer as secure } from 'node:https'
import { existsSync, readFileSync, statSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { createServer as vite } from 'vite'
import { Db, secret, sha } from '../server/core.ts'
import { workerFirst } from '../server/head.ts'
import worker from '../server/index.ts'
import { pushAddress } from '../server/vendors/push.ts'
import { net } from '../server/vendors/shared.ts'
import { roles } from '../server/bus.ts'
import type { Role } from '../server/bus.ts'
import { blank, migrate, open } from '../tests/rig.ts'
import { beginSql } from './begin.ts'
import { cli } from '../../tools/cli.ts'
import { staff } from './seed.ts'
import type { World } from './seed.ts'

const { values: flag } = cli({
  about: 'Local server with fictional data for both markets.',
  examples: ['npm run platform:dev', 'npm run platform:dev -- --dist', 'PORT=0 npm run platform:dev'], usage: ['node platform/tools/dev.ts [--dist] [--empty]'],
  flags: { dist: { type: 'boolean', help: 'Serve the built files under the production security headers' }, empty: { type: 'boolean', help: 'Start with two companies that have just begun' } },
  notes: ['It needs up to 25 seconds before it answers.', 'Sign in as anyone: /__dev/login?as=cashier&market=ID', 'PORT sets another port than 5173, and 0 takes a free one.', 'TLS names a folder with key.pem and cert.pem, for https.']
})
// The port is held from the start, because the links printed below name it. Free ports that a system hands out lie far above those that Chromium refuses.
const tls = process.env.TLS, server = tls ? secure({ key: readFileSync(tls + '/key.pem'), cert: readFileSync(tls + '/cert.pem') }) : createServer(); await new Promise<void>((ok, no) => { server.once('error', no).listen(Number(process.env.PORT ?? 5173), ok) })
const port = (server.address() as AddressInfo).port, origin = `${tls ? 'https' : 'http'}://localhost:${port}`, web = import.meta.dirname + '/../web', built = !!flag.dist
const today = Math.floor(Date.now() / 86400000) * 86400000, fresh = !!flag.empty, rig = fresh ? await begun() : await open(today), db = new Db(rig.env.DB)
async function begun() {
  const { env } = await blank(); await migrate(env); const { sql, invites } = await beginSql([{ market: 'ID', name: 'PT Contoh Baru', owner: 'Fictional Owner' }, { market: 'MY', name: 'Contoh Baru Sdn Bhd', owner: 'Fictional Owner' }], Date.now()); await env.DB.batch(sql.map(s => env.DB.prepare(s)))
  for (const x of invites) console.log(`${x.handle}: ${origin}/staff#invite=${x.token}`)
  const of = async (m: string) => ({ entity: (await new Db(env.DB).one('SELECT id FROM entity WHERE market=?', m))!.id, who: {} }) as unknown as World
  return { env, w: { ID: await of('ID'), MY: await of('MY') } }
}
const dev = built ? null : await vite({ configFile: web + '/vite.config.ts', server: { middlewareMode: true, hmr: { port: port + 1 } }, appType: 'spa' })
const rules: Record<string, string>[] = [], types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }
if (built) { let r: Record<string, string> | null = null; for (const l of String(readFileSync(web + '/dist/_headers')).split('\n')) if (/^\S/.test(l)) rules.push(r = { path: l.trim() }); else if (l.trim()) { const i = l.indexOf(':'); r![l.slice(0, i).trim()] = l.slice(i + 1).trim() } }
if (built) rig.env.ASSETS = { fetch: async () => new Response(readFileSync(web + '/dist/index.html')) } as any
// Messages to phones stop here. A made-up device must not reach a real push host.
rig.env.ORIGIN ??= origin; const pushes: string[] = [], out = net.fetch; net.fetch = async (u, i) => pushAddress(u) ? (pushes.push(u), new Response(null, { status: 201 })) : out(u, i)
server.on('request', async (req, res) => {
  const url = new URL(req.url ?? '/', origin)
  if (url.pathname === '/__dev/pushes') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(pushes)); return }
  if (url.pathname === '/__dev/login') {
    const w = rig.w[url.searchParams.get('market') === 'MY' ? 'MY' : 'ID'], as = url.searchParams.get('as') ?? 'owner', at = url.searchParams.get('at'), place = at === 'store' ? w.store : at === 'second' ? w.second : at === 'warehouse' ? w.warehouse : undefined
    if (fresh && (roles as string[]).includes(as)) w.who[as] ??= await staff(rig.env, w.entity, `${url.searchParams.get('market') ?? 'ID'}-${as}`.toLowerCase(), [[as as Role]], Date.now())
    if (!w.who[as] || (at && !place)) { res.writeHead(404).end('Unknown person'); return }
    const who = at ? w.who[`${as}@${at}`] ??= await staff(rig.env, w.entity, `${as}-${at}`, [[w.who[as].grants[0].role as Role, place]], Date.now()) : w.who[as]
    const token = secret(32), now = Date.now(); await db.batch([db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(token), who.staff, now, now + 36000000, now, now + 36000000)])
    res.writeHead(302, { 'set-cookie': `__Host-rona=${token}; Path=/; Secure; HttpOnly; SameSite=Strict`, location: url.searchParams.get('to') ?? '/staff' }).end(); return
  }
  if (built ? workerFirst(url.pathname) : url.pathname.startsWith('/api/')) {
    const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer)
    const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: parts.length ? Buffer.concat(parts) : undefined }) as any, rig.env, { waitUntil: (p: Promise<unknown>) => { p.catch(() => {}) }, passThroughOnException() {} } as any)
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer())); return
  }
  if (dev) { dev.middlewares(req, res); return }
  let file = web + '/dist' + decodeURIComponent(url.pathname); if (url.pathname.includes('..') || !existsSync(file) || statSync(file).isDirectory()) file = web + '/dist/index.html'
  for (const r of rules) if (new RegExp('^' + r.path.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$').test(url.pathname)) for (const [k, v] of Object.entries(r)) if (k !== 'path') res.setHeader(k, v)
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
})
console.log(`${origin}  staff: ${origin}/__dev/login?as=owner&market=ID\npeople: ${Object.keys(rig.w.ID.who).join(', ')}`)
