// Release gate. Fails on anything that could cost money, call an unapproved service, leak a secret or break the older Worker.
//   node platform/tools/gate.ts [config]            checks code and configuration
//   node platform/tools/gate.ts <config> --deploy   also needs fresh written proof that the account is on the Free plan
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { cli } from '../../tools/cli.ts'
import { first } from '../server/head.ts'
import { pushHosts } from '../server/vendors/push.ts'

const root = join(import.meta.dirname, '..')
/** Configuration that stays inside Workers Free, Static Assets and D1 Free. Everything unlisted is refused, so a new product needs a decision here first. */
const allowed: Record<string, (v: any) => boolean> = {
  $schema: () => true, name: v => v === 'rona', main: v => v === 'server/index.ts', compatibility_date: () => true, workers_dev: v => typeof v === 'boolean', preview_urls: v => v === false, account_id: () => true,
  assets: v => Object.keys(v).every(k => ['directory', 'binding', 'not_found_handling', 'run_worker_first'].includes(k)) && v.directory === 'web/dist' && v.binding === 'ASSETS' && v.not_found_handling === 'none' && String(v.run_worker_first) === first.join(),
  d1_databases: v => v[0]?.binding === 'DB' && /^rona-/.test(v[0].database_name) && (v.length === 1 || (v.length === 2 && v[1].binding === 'ARCHIVE' && v[1].database_name === v[0].database_name + '-archive' && v[1].database_id !== v[0].database_id)), triggers: v => Object.keys(v).join() === 'crons' && v.crons.length <= 1,
  vars: v => Object.keys(v).every(k => ['PROFILE', 'VERSION', 'ORIGIN'].includes(k)) && v.PROFILE === 'synthetic' && (v.ORIGIN === undefined || /^https:\/\/rona\.[\w-]+\.workers\.dev$/.test(v.ORIGIN))
}
export function checkConfig(c: Record<string, any>) { return Object.entries(c).flatMap(([k, v]) => !allowed[k] ? [`${k}: not classified as free`] : allowed[k](v) ? [] : [`${k}: value not allowed`]) }
/** The official marketplace addresses, read from each vendor's own pages (docs/commerce/VENDOR_APIS.md). Calling them costs nothing. Only server/vendors/ may name them. */
export const hosts = ['partner.shopeemobile.com', 'openplatform.sandbox.test-stable.shopee.sg', 'open.shopee.com', 'open.sandbox.test-stable.shopee.com', 'api.lazada.co.id', 'api.lazada.com.my', 'auth.lazada.com', 'open-api.tiktokglobalshop.com', 'auth.tiktok-shops.com', 'services.tiktokshop.com', 'api.blibli.com']
/** Written into the Coretax file as the name of an XML namespace. Nothing calls it, and only this exact text passes. */
const names = "'http://www.w3.org/2001/XMLSchema-instance'"
export function checkSource(name: string, text: string) {
  if (/^(platform\/)?server\/filing\.ts$/.test(name)) text = text.replace(names, '')
  // The vocabulary that search engines read product details in. It is a name too.
  if (/^(platform\/)?server\/head\.ts$/.test(name)) text = text.replace(/'https:\/\/schema\.org(\/)?'/g, '')
  const vendor = /^(platform\/)?server\/vendors\//.test(name), out: string[] = []; for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) if (!vendor || !hosts.includes(m[1].toLowerCase())) out.push(`${name}: calls or names unapproved host ${m[1]}`)
  if (!name.endsWith('server/vendors/shared.ts') && /\bfetch\(/.test(text.replace(/async fetch\(|\bnet\.fetch\(|\benv\.ASSETS!\.fetch\(/g, ''))) out.push(`${name}: outbound fetch needs an approved host`)
  if (/-----BEGIN|AKIA[0-9A-Z]{16}|gh[pousr]_\w{30}|sk-[\w-]{30}/.test(text)) out.push(`${name}: looks like a credential`)
  if (/INSERT INTO \w+ (?:VALUES|SELECT)/.test(text)) out.push(`${name}: insert without a column list breaks when a column is added`)
  return out
}
/** Messages to staff phones go to the browsers' own free push hosts and nowhere else. A leading dot stands for any name below it. */
export const push = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com']
export const checkPush = (list: string[]) => list.filter(h => !push.includes(h)).map(h => `server/vendors/push.ts: unapproved push host ${h}`)
export function checkMigration(name: string, sql: string) { return /\b(DROP\s+(TABLE|COLUMN|INDEX)|RENAME\s+(TO|COLUMN)|DELETE\s+FROM)\b/i.test(sql.replace(/--.*/g, '')) ? [`${name}: destructive change needs its own reviewed contract release`] : [] }
export function checkPlan(p: any, now: number) { return !p ? ['No proof of the account plan. Billing is unknown, so nothing is deployed.'] : p.workers_plan !== 'free' ? ['The account is not on Workers Free.'] : !(now - Date.parse(p.checked_at) < 7 * 86400000) ? ['The plan proof is older than 7 days.'] : [] }
export const parse = (t: string) => JSON.parse(t.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*/g, (_, s) => s ?? ''))
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
if (process.argv[1] === import.meta.filename) {
  const { values, words } = cli({
    about: 'Release gate. Fails on anything that could cost money, call an unapproved service, leak a secret or break the older Worker.',
    examples: ['npm run platform:gate', 'npm run platform:gate -- --json'], usage: ['node platform/tools/gate.ts [config] [--deploy] [--json]'], words: [0, 1],
    flags: { deploy: { type: 'boolean', help: 'Also ask for fresh written proof that the account is on the Free plan' }, json: { type: 'boolean', help: 'Answer as JSON: { ok, problems }' } }
  })
  const file = words[0] ?? join(root, 'wrangler.example.jsonc'), found = [...checkConfig(parse(String(readFileSync(file)))), ...checkPush(pushHosts)]
  for (const f of walk(join(root, 'server'))) found.push(...checkSource(f.slice(root.length + 1), String(readFileSync(f))))
  for (const f of [...walk(join(root, 'migrations')), ...walk(join(root, 'archive'))]) found.push(...checkMigration(f.slice(root.length + 1), String(readFileSync(f))))
  const dist = join(root, 'web/dist'); if (existsSync(dist)) { const files = walk(dist); if (files.length > 20000 || files.some(f => statSync(f).size > 25 * 1048576)) found.push('Static files exceed the Free limits') } else found.push('Build the web app first')
  if (values.deploy) { const p = join(root, '../proof/cloudflare-plan.json'); found.push(...checkPlan(existsSync(p) ? JSON.parse(String(readFileSync(p))) : null, Date.now())) }
  console.log(values.json ? JSON.stringify({ ok: !found.length, problems: found }) : found.length ? found.map(x => '✗ ' + x).join('\n') : '✓ Free-only configuration, no unapproved calls, additive migrations'); process.exit(found.length ? 1 : 0)
}
