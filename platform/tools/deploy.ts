// Publishes the synthetic build to Cloudflare Free. Run it where `npx wrangler login` was done: `npm run platform:deploy`. Cloudflare's build machine can run it too (docs/build/HANDOFF.md, "Publishing from Cloudflare").
// It proves the plan first, touches only the Worker rona and the database rona-synthetic, seeds an empty database once and never prints a secret.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli, version as number } from '../../tools/cli.ts'
import { secret } from '../server/core.ts'
import { cloud, probeEnv, refuse, release, wranglerEnv } from './cloud.ts'
import { parse } from './gate.ts'
import { invite } from './owner.ts'
import { quote, syntheticSql } from './synthetic.ts'

cli({
  about: 'Publishes the fictional test site to Cloudflare Free, after it has proven that the account costs nothing.', examples: ['npm run platform:build && npm run platform:rehearse && npm run platform:deploy'], usage: ['node platform/tools/deploy.ts'],
  notes: ['It changes the live site: new tables first, then the Worker rona. It never prints a key or an invitation.', 'It needs a computer where `npx wrangler login` was done, or Cloudflare’s own build machine.', 'Exit code 1: nothing was published, or the look at the live site failed. The text says which.']
})
const platform = join(import.meta.dirname, '..'), root = join(platform, '..'), proof = join(root, 'proof'), config = join(platform, 'wrangler.jsonc'), name = 'rona-synthetic', site = 'rona'
const say = (s: string) => console.log(s)
const wrangler = (args: string[], input?: string, env = wranglerEnv(process.env)) => execFileSync('npx', ['wrangler', ...args], { cwd: platform, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'], env: env as NodeJS.ProcessEnv, maxBuffer: 64e6 })
const failure = (f: () => string) => { try { f(); return null } catch (e: any) { return String(e.stdout) + String(e.stderr) } }
const no = refuse(process.env); if (no) { say('✗ ' + no); process.exit(1) }
mkdirSync(proof, { recursive: true })

// 0. The Worker had another name before. A second one beside it would start without the application key that sealed the stored data, so the old one is renamed, never replaced.
const there = (worker: string) => { const f = failure(() => wrangler(['secret', 'list', '--name', worker])); if (f && !/10007|not found|does not exist/i.test(f)) { say('✗ The Workers of this account could not be read:\n' + f.slice(-600)); process.exit(1) } return !f }
if (!there(site) && there(name)) { say(`✗ Rename the Worker ${name} to ${site} first (docs/build/HANDOFF.md, "Address"). Nothing was deployed.`); process.exit(1) }

// 1. The Free plan refuses a CPU limit. A paid plan accepts it, and then nothing else happens.
const probe = join(proof, 'probe.jsonc'); writeFileSync(join(proof, 'probe.js'), 'export default { fetch() { return new Response(null, { status: 503 }) } }')
writeFileSync(probe, JSON.stringify({ name: name + '-probe', main: 'probe.js', compatibility_date: '2026-12-01', workers_dev: false, preview_urls: false, limits: { cpu_ms: 50 } }))
const refused = failure(() => wrangler(['deploy', '-c', probe], undefined, probeEnv(process.env)))
if (!refused) { wrangler(['delete', '-c', probe, '--force']); say('✗ This account is on a paid Workers plan. Nothing was deployed.'); process.exit(1) }
if (!/100328|not supported for the Free plan/i.test(refused)) { say('✗ The plan could not be proven:\n' + refused.slice(-600)); process.exit(1) }
writeFileSync(join(proof, 'cloudflare-plan.json'), JSON.stringify({ workers_plan: 'free', checked_at: new Date().toISOString(), how: 'CPU limit refused with error 100328' })); say('✓ Workers Free confirmed')

// 2. Database, found by name or created.
const list = () => JSON.parse(wrangler(['d1', 'list', '--json'])) as { name: string; uuid: string }[]
let db = list().find(d => d.name === name); if (!db) { wrangler(['d1', 'create', name, '--location', 'apac']); db = list().find(d => d.name === name)! }
const c = parse(String(readFileSync(join(platform, 'wrangler.example.jsonc')))); c.d1_databases[0].database_id = db.uuid
// The second database for old records is a person's decision. It is used when it exists and never created here.
const far = list().find(d => d.name === name + '-archive'); if (far) c.d1_databases.push({ binding: 'ARCHIVE', database_name: far.name, database_id: far.uuid, migrations_dir: 'archive' })
let revision = 'local'; try { revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() } catch { revision = process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7) ?? revision }
const version = release(number(), revision)
c.vars.VERSION = version; writeFileSync(config, JSON.stringify(c, null, 2)); say('✓ Database ready')

// 3. Build and gate.
execFileSync('npx', ['vite', 'build', '--config', 'platform/web/vite.config.ts'], { cwd: root, stdio: 'pipe' }); execFileSync(process.execPath, ['platform/tools/gate.ts', config, '--deploy'], { cwd: root, stdio: 'inherit' })

// 4. Schema first, so the running version keeps working, then data into an empty database only.
say('✓ Restore point before this release: ' + JSON.parse(wrangler(['d1', 'time-travel', 'info', name, '--json', '-c', config])).bookmark)
wrangler(['d1', 'migrations', 'apply', name, '--remote', '-c', config]); if (far) { wrangler(['d1', 'migrations', 'apply', far.name, '--remote', '-c', config]); say('✓ Archive database connected') }
const rows = (sql: string) => JSON.parse(wrangler(['d1', 'execute', name, '--remote', '--json', '-c', config, '--command', sql]))[0].results
if (!rows('SELECT count(*) n FROM entity')[0].n) {
  const sql = await syntheticSql()
  const file = join(proof, 'synthetic.sql'); writeFileSync(file, sql.join('\n')); wrangler(['d1', 'execute', name, '--remote', '-c', config, '--file', file, '--yes']); say(`✓ Fictional data loaded (${sql.length} rows)`)
}

// 5. The application key is made here, sent once to the secret store and forgotten.
const deployed = wrangler(['deploy', '-c', config]); if (!/APP_KEY/.test(wrangler(['secret', 'list', '-c', config]))) wrangler(['secret', 'put', 'APP_KEY', '-c', config], secret(32))
const url = /https:\/\/rona\.[\w-]+\.workers\.dev/.exec(deployed)?.[0]; if (!url) { say('✗ No address in the deployment output'); process.exit(1) }
let live = deployed; if (c.vars.ORIGIN !== url) { c.vars.ORIGIN = url; writeFileSync(config, JSON.stringify(c, null, 2)); live = wrangler(['deploy', '-c', config]) }
const worker = /Version ID:\s*([\w-]+)/.exec(live)?.[1] ?? 'unknown'
rows(`INSERT INTO release(version,worker,schema,replaced,at) SELECT ${quote(version)},${quote(worker)},(SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1),coalesce((SELECT worker FROM release ORDER BY id DESC LIMIT 1),''),${Date.now()}`)

// 6. First owner per market. The invitation goes to a private file, never to the screen. The build machine keeps no file, and a new link would end the one that the owner holds, so it makes none.
const invites = join(proof, 'owner-invitations.txt')
if (!cloud(process.env) && !existsSync(invites)) writeFileSync(invites, await invite(rows, url, ['id.owner', 'my.owner']), { mode: 0o600 })

// 7. Look at it from outside. Cloudflare can answer with the version before for a while, so the new one gets two minutes to show, and only then is the rest judged.
const bad: string[] = [], look = async (path: string, ok: (r: Response, t: string) => boolean, tries = 6) => { let last = ''; for (let i = 0; i < tries; i++) { const r = await fetch(url + path).catch(() => null), t = r ? await r.text() : ''; if (r && ok(r, t)) return; last = `${r?.status} ${t.slice(0, 80)}`; await new Promise(f => setTimeout(f, 3000)) } bad.push(path + ' → ' + last) }
await look('/api/v1/health', (r, t) => r.ok && JSON.parse(t).version === version && JSON.parse(t).recorded === version, 40)
await look('/', (r, t) => r.ok && t.includes('id="root"') && !!r.headers.get('content-security-policy')); await look('/staff', r => r.ok); await look('/api/v1/staff/me', r => r.status === 401)
await look('/id/en/collection', (r, t) => r.ok && t.includes('og:image') && !!r.headers.get('content-security-policy') && /noindex/.test(r.headers.get('x-robots-tag') ?? ''))
for (const m of ['ID', 'MY']) await look('/api/v1/shop/catalogue?market=' + m, (r, t) => r.ok && JSON.parse(t).items.length > 0 && JSON.parse(t).synthetic === true)
say(bad.length ? '✗ Smoke test failed. Roll back with: npx wrangler rollback -c platform/wrangler.jsonc\n' + bad.join('\n') : `✓ ${url} answers in both markets (version ${version})` + (cloud(process.env) ? '' : `\n  Owner invitations, valid for 2 days: ${invites}`)); process.exit(bad.length ? 1 : 0)
