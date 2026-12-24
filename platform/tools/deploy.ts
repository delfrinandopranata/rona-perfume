// Publishes the synthetic build to Cloudflare Free. Run it where `npx wrangler login` was done: `npm run platform:deploy`.
// It proves the plan first, touches only resources named rona-synthetic, seeds an empty database once and never prints a secret.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { secret, sha } from '../server/core.ts'
import { open } from '../tests/rig.ts'
import { parse } from './gate.ts'
import { take } from './recovery.ts'

const platform = join(import.meta.dirname, '..'), root = join(platform, '..'), proof = join(root, 'proof'), config = join(platform, 'wrangler.jsonc'), name = 'rona-synthetic'
const say = (s: string) => console.log(s)
const wrangler = (args: string[], input?: string) => execFileSync('npx', ['wrangler', ...args], { cwd: platform, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, maxBuffer: 64e6 })
const failure = (f: () => string) => { try { f(); return null } catch (e: any) { return String(e.stdout) + String(e.stderr) } }
const quote = (v: unknown) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`
mkdirSync(proof, { recursive: true })

// 1. The Free plan refuses a CPU limit. A paid plan accepts it, and then nothing else happens.
const probe = join(proof, 'probe.jsonc'); writeFileSync(join(proof, 'probe.js'), 'export default { fetch() { return new Response(null, { status: 503 }) } }')
writeFileSync(probe, JSON.stringify({ name: name + '-probe', main: 'probe.js', compatibility_date: '2026-12-01', workers_dev: false, preview_urls: false, limits: { cpu_ms: 50 } }))
const refused = failure(() => wrangler(['deploy', '-c', probe]))
if (!refused) { wrangler(['delete', '-c', probe, '--force']); say('✗ This account is on a paid Workers plan. Nothing was deployed.'); process.exit(1) }
if (!/100328|not supported for the Free plan/i.test(refused)) { say('✗ The plan could not be proven:\n' + refused.slice(-600)); process.exit(1) }
writeFileSync(join(proof, 'cloudflare-plan.json'), JSON.stringify({ workers_plan: 'free', checked_at: new Date().toISOString(), how: 'CPU limit refused with error 100328' })); say('✓ Workers Free confirmed')

// 2. Database, found by name or created.
const list = () => JSON.parse(wrangler(['d1', 'list', '--json'])) as { name: string; uuid: string }[]
let db = list().find(d => d.name === name); if (!db) { wrangler(['d1', 'create', name, '--location', 'apac']); db = list().find(d => d.name === name)! }
const c = parse(String(readFileSync(join(platform, 'wrangler.example.jsonc')))); c.d1_databases[0].database_id = db.uuid
let version = 'local'; try { version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() } catch { /* not a checkout */ }
c.vars.VERSION = version; writeFileSync(config, JSON.stringify(c, null, 2)); say('✓ Database ready')

// 3. Build and gate.
execFileSync('npx', ['vite', 'build', '--config', 'platform/web/vite.config.ts'], { cwd: root, stdio: 'pipe' }); execFileSync(process.execPath, ['platform/tools/gate.ts', config, '--deploy'], { cwd: root, stdio: 'inherit' })

// 4. Schema first, so the running version keeps working, then data into an empty database only.
wrangler(['d1', 'migrations', 'apply', name, '--remote', '-c', config])
const rows = (sql: string) => JSON.parse(wrangler(['d1', 'execute', name, '--remote', '--json', '-c', config, '--command', sql]))[0].results
if (!rows('SELECT count(*) n FROM entity')[0].n) {
  const rig = await open(Math.floor(Date.now() / 86400000) * 86400000), copy = await take(rig.env.DB, Date.now()), order = (await rig.db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY rowid")).map(r => r.name as string); await rig.close()
  // The movement trigger rebuilds stock, so stock rows stay out of the file.
  const sql = order.filter(t => copy.tables[t] && t !== 'stock').flatMap(t => copy.tables[t].map(r => `INSERT INTO "${t}"(${Object.keys(r).map(k => `"${k}"`).join(',')}) VALUES(${Object.values(r).map(quote).join(',')});`)); sql.push("UPDATE staff SET state='invited';")
  const file = join(proof, 'synthetic.sql'); writeFileSync(file, sql.join('\n')); wrangler(['d1', 'execute', name, '--remote', '-c', config, '--file', file, '--yes']); say(`✓ Fictional data loaded (${sql.length} rows)`)
}

// 5. The application key is made here, sent once to the secret store and forgotten.
const deployed = wrangler(['deploy', '-c', config]); if (!/APP_KEY/.test(wrangler(['secret', 'list', '-c', config]))) wrangler(['secret', 'put', 'APP_KEY', '-c', config], secret(32))
const url = /https:\/\/rona-synthetic\.[\w.-]+\.workers\.dev/.exec(deployed)?.[0]; if (!url) { say('✗ No address in the deployment output'); process.exit(1) }
let live = deployed; if (c.vars.ORIGIN !== url) { c.vars.ORIGIN = url; writeFileSync(config, JSON.stringify(c, null, 2)); live = wrangler(['deploy', '-c', config]) }
const worker = /Version ID:\s*([\w-]+)/.exec(live)?.[1] ?? 'unknown'
rows(`INSERT INTO release(version,worker,schema,replaced,at) SELECT ${quote(version)},${quote(worker)},(SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1),coalesce((SELECT worker FROM release ORDER BY id DESC LIMIT 1),''),${Date.now()}`)

// 6. First owner per market. The invitation goes to a private file, never to the screen.
const invites = join(proof, 'owner-invitations.txt')
if (!existsSync(invites)) { const lines: string[] = []; for (const h of ['id.owner', 'my.owner']) { const token = secret(24); rows(`INSERT INTO invite(hash,staff,expires) SELECT '${await sha(token)}',id,${Date.now() + 172800000} FROM staff WHERE handle='${h}' AND state='invited'`); lines.push(`${h}: ${url}/staff#invite=${token}`) } writeFileSync(invites, lines.join('\n') + '\n', { mode: 0o600 }) }

// 7. Look at it from outside.
const bad: string[] = [], look = async (path: string, ok: (r: Response, t: string) => boolean) => { let last = ''; for (let i = 0; i < 6; i++) { const r = await fetch(url + path).catch(() => null), t = r ? await r.text() : ''; if (r && ok(r, t)) return; last = `${r?.status} ${t.slice(0, 80)}`; await new Promise(f => setTimeout(f, 3000)) } bad.push(path + ' → ' + last) }
await look('/', (r, t) => r.ok && t.includes('id="root"') && !!r.headers.get('content-security-policy')); await look('/staff', r => r.ok); await look('/api/v1/staff/me', r => r.status === 401); await look('/api/v1/health', (r, t) => r.ok && JSON.parse(t).version === version && JSON.parse(t).recorded === version)
for (const m of ['ID', 'MY']) await look('/api/v1/shop/catalogue?market=' + m, (r, t) => r.ok && JSON.parse(t).items.length > 0 && JSON.parse(t).synthetic === true)
say(bad.length ? '✗ Smoke test failed. Roll back with: npx wrangler rollback -c platform/wrangler.jsonc\n' + bad.join('\n') : `✓ ${url} answers in both markets (version ${version})\n  Owner invitations, valid for 2 days: ${invites}`); process.exit(bad.length ? 1 : 0)
