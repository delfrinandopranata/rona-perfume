// The built site with its production headers, the real API and a fresh two-market seed, for browser tests.
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import { gzipSync } from 'node:zlib'
import type { AddressInfo } from 'node:net'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { chromium } from 'playwright-core'
import { workerFirst } from '../server/head.ts'
import worker from '../server/index.ts'
import { open } from './rig.ts'

const dist = import.meta.dirname + '/../web/dist'
export const browserPath = process.env.CHROMIUM ?? ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync)
export async function site() {
  if (!existsSync(dist + '/index.html')) throw new Error('Run npm run platform:build first')
  const rig = await open(Math.floor(Date.now() / 86400000) * 86400000), types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
  const rules: { path: RegExp; set: [string, string][] }[] = []
  for (const l of String(readFileSync(dist + '/_headers')).split('\n')) if (/^\S/.test(l)) rules.push({ path: new RegExp('^' + l.trim().replace(/\./g, '\\.').replace(/\*/g, '.*') + '$'), set: [] }); else if (l.trim()) { const i = l.indexOf(':'); rules.at(-1)!.set.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]) }
  /** Files served in place of the built ones, to act out a new release. */
  const swap = new Map<string, string>()
  /** A file that is asked for and does not arrive until `end` is called. */
  const hang = { path: '', held: [] as ServerResponse[], end() { hang.path = ''; for (const r of hang.held.splice(0)) r.writeHead(404).end() } }
  /** Files that this server does not have yet, as in the first moments after a release, and how often each was asked for. */
  const late = new Map<string, number>()
  /** A status here answers everything that needs the Worker, as Cloudflare does once a daily limit is used up. */
  const refuse = { status: 0 }
  rig.env.ASSETS = { fetch: async () => new Response(swap.get('/') ?? readFileSync(dist + '/index.html')) } as any
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
    if (hang.path === url.pathname) { hang.held.push(res); return }
    if (late.has(url.pathname)) { late.set(url.pathname, late.get(url.pathname)! + 1); res.writeHead(404, { 'cache-control': 'no-store' }).end(); return }
    const file = dist + url.pathname, here = !url.pathname.includes('..') && existsSync(file) && !statSync(file).isDirectory()
    if (workerFirst(url.pathname) || (!here && !swap.has(url.pathname))) {
      if (refuse.status) { res.writeHead(refuse.status, { 'content-type': 'text/html' }).end('<h1>Error 1027</h1>'); return }
      const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer)
      const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: parts.length ? Buffer.concat(parts) : undefined }) as any, rig.env, { waitUntil() {}, passThroughOnException() {} } as any), plain = Buffer.from(await r.arrayBuffer()), zip = !url.pathname.startsWith('/api/') && /gzip/.test(String(req.headers['accept-encoding'])), out = zip ? gzipSync(plain) : plain
      res.writeHead(r.status, { ...Object.fromEntries(r.headers), ...(zip ? { 'content-encoding': 'gzip' } : {}) }).end(out); return
    }
    for (const r of rules) if (r.path.test(url.pathname)) for (const [k, v] of r.set) res.setHeader(k, v)
    // Compressed like the real host, so loading times mean something.
    const type = types[extname(file)] ?? 'application/octet-stream', body = swap.get(url.pathname) ?? readFileSync(file), zip = /^text|svg/.test(type) && /gzip/.test(String(req.headers['accept-encoding']))
    res.writeHead(200, { 'content-type': type, ...(zip ? { 'content-encoding': 'gzip' } : {}) }).end(zip ? gzipSync(body) : body)
  })
  await new Promise<void>(ok => server.listen(0, '127.0.0.1', ok))
  const browser = await chromium.launch({ executablePath: browserPath, args: ['--no-sandbox'] })
  return { rig, browser, swap, hang, late, refuse, base: `http://localhost:${(server.address() as AddressInfo).port}`, close: async () => { await browser.close(); server.closeAllConnections(); server.close(); await rig.close() } }
}
export type Site = Awaited<ReturnType<typeof site>>
