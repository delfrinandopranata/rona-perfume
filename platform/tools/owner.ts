// Owner sign-in for the synthetic test site, set up and used on the owner's own computer.
//   node platform/tools/owner.ts setup   uses the links in proof/owner-invitations.txt once, keeps the result in proof/ and proves a sign-in
//   node platform/tools/owner.ts open    opens the sign-in page and puts the access key, then the current code, on the clipboard
// Setup never prints a link, key, secret or code. All of them stay in proof/, which git ignores, in files only this user can read.
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { totp } from '../server/auth.ts'

const root = join(import.meta.dirname, '..', '..'), STEP = 30000
export interface Access { site: string; handle: string; secret: string; key: string; recovery: string }
type Ask = (url: string, init?: RequestInit) => Promise<Response>
const wait = (ms: number) => new Promise(f => setTimeout(f, ms))
const post = async (ask: Ask, site: string, path: string, body: object, cookie = '') => {
  const r = await ask(`${site}/api/v1/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', origin: site, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), data = await r.json().catch(() => ({})) as Record<string, any>
  if (!r.ok) throw Error(data.code ?? 'HTTP ' + r.status); return { data, cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] }
}
/** The lines of the private file: `handle: https://site/staff#invite=token`. Only the test site and a local one are accepted. */
export const links = (text: string) => text.split('\n').flatMap(l => { const m = /^([\w.]+): (https:\/\/rona-synthetic\.[\w.-]+\.workers\.dev|http:\/\/127\.0\.0\.1:\d+)\/staff#invite=([\w-]+)$/.exec(l.trim()); return m ? [{ handle: m[1], site: m[2], invite: m[3] }] : [] })
/** Uses one link. The authenticator secret is made by the site and only becomes valid with a matching code. */
export async function enrolOwner(ask: Ask, site: string, invite: string, now = Date.now): Promise<Access> {
  const { data: first } = await post(ask, site, 'enrol', { invite }), { data: done } = await post(ask, site, 'enrol', { invite, code: await totp(first.secret, Math.floor(now() / STEP)) })
  return { site, handle: done.handle, secret: first.secret, key: done.key, recovery: done.recovery }
}
/** Signs in, reads the own profile and signs out again. A code works once, so the caller waits for a new one after enrolment. */
export async function proveSignIn(ask: Ask, a: Access, now = Date.now) {
  const { cookie } = await post(ask, a.site, 'login', { handle: a.handle, key: a.key, code: await totp(a.secret, Math.floor(now() / STEP)) }), me = await ask(a.site + '/api/v1/staff/me', { headers: { cookie } }); if (!me.ok) throw Error('PROFILE ' + me.status)
  const who = await me.json() as Record<string, any>; await post(ask, a.site, 'staff/logout', {}, cookie); return { market: who.market as string, roles: (who.grants as { role: string }[]).map(g => g.role) }
}

const file = join(root, 'proof', 'owner-access.json'), kept = (): Access[] => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
const keep = (all: Access[]) => { writeFileSync(file + '.new', JSON.stringify(all, null, 2), { mode: 0o600 }); renameSync(file + '.new', file); chmodSync(file, 0o600) }
const country = (h: string) => h.startsWith('my') ? 'Malaysia' : 'Indonesia'
async function setup() {
  const invites = join(root, 'proof', 'owner-invitations.txt'); let bad = false
  for (const l of existsSync(invites) ? links(readFileSync(invites, 'utf8')) : []) {
    if (kept().some(a => a.handle === l.handle && a.site === l.site)) { console.log(`✓ ${country(l.handle)}: was set up before`); continue }
    try { const a = await enrolOwner(fetch, l.site, l.invite); keep([...kept(), a]); console.log(`✓ ${country(l.handle)}: owner account set up`) } catch (e: any) { bad = true; console.log(`✗ ${country(l.handle)}: ${e.message === 'INVITE' ? 'the link was used already or has expired' : e.message}`) }
  }
  if (!kept().length) { console.log('✗ No owner account to sign in with'); process.exit(1) }
  await wait(STEP - Date.now() % STEP + 1500)
  for (const a of kept()) try { const w = await proveSignIn(fetch, a); console.log(`✓ ${country(a.handle)}: signed in as ${w.roles.join(' and ')} in ${w.market}, and signed out`) } catch (e: any) { bad = true; console.log(`✗ ${country(a.handle)}: sign-in failed with ${e.message}`) }
  const door = join(root, 'proof', 'RONA sign-in.command'), q = (s: string) => `'${s.replaceAll("'", "'\\''")}'`
  writeFileSync(door, `#!/bin/sh\nexec ${q(process.execPath)} ${q(import.meta.filename)} open\n`, { mode: 0o700 }); chmodSync(door, 0o700); console.log('✓ Made ' + door); process.exit(bad ? 1 : 0)
}
async function open() {
  const copy = (s: string) => execFileSync('pbcopy', { input: s }), all = kept(), rl = createInterface({ input: process.stdin, output: process.stdout }); if (!all.length) { console.log('✗ Run setup first'); process.exit(1) }
  const n = all.length > 1 ? +await rl.question(all.map((a, i) => `${i + 1}  ${country(a.handle)}`).join('\n') + '\n\nType a number and press Enter: ') || 1 : 1, a = all[Math.min(n, all.length) - 1]
  copy(a.key); execFileSync('open', [a.site + '/staff']); console.log(`\nThe sign-in page is open.\n1. Username: ${a.handle}\n2. Access key: it is copied. Click the field and paste with Cmd+V.`)
  await rl.question('3. Click the code field, come back here and press Enter. ')
  for (;;) {
    // A code that is about to run out is not worth copying.
    const left = STEP - Date.now() % STEP; if (left < 8000) await wait(left + 200); copy(await totp(a.secret, Math.floor(Date.now() / STEP))); console.log('   The code is copied. Paste it with Cmd+V within 30 seconds, then sign in.')
    await rl.question('\nPress Enter for a new code, also when a page asks for one later. Close this window when you are done. ')
  }
}
if (process.argv[1] === import.meta.filename) { if (process.argv[2] === 'setup') await setup(); else if (process.argv[2] === 'open') await open(); else { console.log('Use: setup or open'); process.exit(1) } }
