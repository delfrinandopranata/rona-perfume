// Rehearses the deployment on this computer: the bundled Worker in Cloudflare's own runtime, on a database made from the real migrations and data file.
// Usage: npm run platform:build && npm run platform:rehearse. Nothing leaves the computer.
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { get as ask } from 'node:http'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { secret, sha } from '../server/core.ts'
import { parse } from './gate.ts'
import { syntheticSql } from './synthetic.ts'
import { cli } from '../../tools/cli.ts'

cli({ about: 'Rehearses the deployment on this computer, in Cloudflare’s own runtime. Nothing leaves the computer.', examples: ['npm run platform:build && npm run platform:rehearse'], usage: ['node platform/tools/rehearse.ts'] })

const platform = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'rona-rehearsal-')), config = join(dir, 'wrangler.json'), bin = join(platform, '../node_modules/.bin/wrangler'), name = 'rona-synthetic'
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, wrangler = async (...a: string[]) => (await promisify(execFile)(bin, [...a, '-c', config], { cwd: dir, env, maxBuffer: 64e6 })).stdout
const port = await new Promise<number>(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => ok(p)) }) }), url = `http://127.0.0.1:${port}`
const c = parse(readFileSync(join(platform, 'wrangler.example.jsonc'), 'utf8')); c.main = join(platform, c.main); c.assets.directory = join(platform, c.assets.directory); Object.assign(c.d1_databases[0], { database_id: name, migrations_dir: join(platform, 'migrations') }); c.vars.VERSION = 'rehearsal'
writeFileSync(config, JSON.stringify(c)); writeFileSync(join(dir, '.dev.vars'), `APP_KEY=${secret(32)}\n`)
const bad: string[] = [], check = (what: string, ok: boolean, seen: unknown = '') => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) bad.push(`${what}: ${String(seen).slice(0, 300)}`) }
let child: ReturnType<typeof spawn> | undefined
try {
  await wrangler('d1', 'migrations', 'apply', name, '--local'); const sql = await syntheticSql(), file = join(dir, 'data.sql'), token = secret(24)
  writeFileSync(file, [...sql, `INSERT INTO invite(hash,staff,expires) SELECT '${await sha(token)}',id,${Date.now() + 600000} FROM staff WHERE handle='id.owner';`].join('\n')); await wrangler('d1', 'execute', name, '--local', '--file', file, '--yes'); check(`${sql.length} statements load into an empty database`, true)
  await wrangler('deploy', '--dry-run', '--outdir', join(dir, 'out')); const size = gzipSync(readFileSync(join(dir, 'out/index.js'))).length; check(`the Worker is ${Math.round(size / 1024)} KB compressed, under the 3 MB Free limit`, size < 3 * 1024 * 1024)
  let log = ''; child = spawn(bin, ['dev', '--local', '--port', String(port), '--ip', '127.0.0.1', '--test-scheduled', '-c', config], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }); child.stdout!.on('data', b => { log += b }); child.stderr!.on('data', b => { log += b })
  const get = (path: string) => fetch(url + path), post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', origin: url, ...headers }, body: JSON.stringify(body) })
  let up = false; for (let i = 0; i < 60 && !up; i++) { up = await get('/api/v1/health').then(r => r.ok, () => false); if (!up) await new Promise(r => setTimeout(r, 500)) }
  check('the Worker starts and reaches its database', up, log.slice(-600)); if (!up) throw new Error('not started')
  const home = await get('/'), page = await home.text(); check('the shop page arrives with its security policy', home.ok && page.includes('id="root"') && !!home.headers.get('content-security-policy'), home.status)
  check('the example site has no site map under either name', (await get('/sitemap.xml')).status === 404 && (await get('/sitemap.txt')).status === 404)
  // A browser marks the opening of a page, which Cloudflare can route in its own way.
  const opened = await new Promise<string>((ok, no) => ask(url + '/id/en/checkout', { headers: { 'sec-fetch-mode': 'navigate' } }, r => { let s = r.statusCode + ' '; r.on('data', b => { s += b }).on('end', () => ok(s)) }).on('error', no)); check('a page without a preview opens in a browser', opened.startsWith('200 ') && opened.includes('id="root"'), opened)
  const deep = await get('/staff/orders'), lost = await get('/app/not-a-real-file.js'), real = await get(/src="(\/app\/[^"]+)"/.exec(page)?.[1] ?? '/none')
  check('staff pages load by address', deep.ok && (await deep.text()).includes('id="root"') && !!deep.headers.get('content-security-policy'), deep.status)
  check('a missing file answers 404 and is not kept, and a real one is kept', lost.status === 404 && lost.headers.get('cache-control') === 'no-store' && real.ok && /javascript/.test(real.headers.get('content-type') ?? '') && /immutable/.test(real.headers.get('cache-control') ?? ''), `${lost.status} ${lost.headers.get('cache-control')} ${real.status} ${real.headers.get('content-type')} ${real.headers.get('cache-control')}`); check('staff data needs a sign-in', (await get('/api/v1/staff/me')).status === 401)
  for (const [m, lang] of [['ID', 0], ['MY', 1]] as const) {
    const r = await get('/api/v1/shop/catalogue?market=' + m), text = await r.text(), cat = r.ok ? JSON.parse(text) : {}; check(`${m} catalogue lists products`, r.ok && cat.items?.length > 0 && cat.synthetic === true, text)
    const one = cat.items?.[0], at = `/${m.toLowerCase()}/en/scent/`, link = await get(at + one?.slug), html = await link.text(), gone = await get(at + 'not-there'); await gone.text()
    check(`${m} product link names its product, and an unknown one answers 404`, link.ok && html.includes('id="root"') && html.includes(`og:title" content="${one?.name}`) && !!link.headers.get('content-security-policy') && gone.status === 404, `${link.status} ${gone.status} ${html.slice(0, 200)}`)
    let sold = false, seen: unknown = ''
    for (const item of cat.items ?? []) for (const s of item.stock) {
      if (sold || s.level === 'none') continue
      const key = secret(32), q = await post('/api/v1/shop/quote', { market: m, lines: [{ sku: item.id, qty: 1 }], fulfil: 'pickup', location: s.store }); const quote = await q.json() as any; seen = JSON.stringify(quote); if (!q.ok) continue
      const o = await post('/api/v1/shop/order', { quote: quote.id, secret: key, total: quote.total, name: 'Example', contact: 'example@example.test', contact_kind: 'email', lang }); seen = await o.text(); if (o.ok) sold = (await post('/api/v1/shop/lookup', { secret: key })).ok
    }
    check(`${m} customer can quote, order and look the order up`, sold, seen)
  }
  const enrol = await post('/api/v1/enrol', { invite: token }), text = await enrol.text(); check('the owner invitation opens', enrol.ok, text)
  const cron = await get('/__scheduled?cron=*/15+*+*+*+*'); check('the 15-minute job runs', cron.ok, await cron.text()); await new Promise(r => setTimeout(r, 1500)); check('no error was logged', !/\[ERROR\]|Uncaught|exceptionThrown/i.test(log), log.slice(-600))
} catch (e: any) { bad.push(String(e.stderr || e.stdout || e.message).slice(-900)) } finally { if (child?.pid) try { process.kill(-child.pid) } catch { /* already gone */ }; rmSync(dir, { recursive: true, force: true }) }
console.log(bad.length ? '✗ Rehearsal failed\n' + bad.join('\n') : '✓ The deployment works here from start to finish'); process.exit(bad.length ? 1 : 0)
