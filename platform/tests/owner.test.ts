// The owner's sign-in helper against the real server code: one link gives one working account, and nothing private is printed.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { handle } from '../server/index.ts'
import { beginSql } from '../tools/begin.ts'
import { enrolOwner, follow, invite, links, proveSignIn } from '../tools/owner.ts'
import { T0, blank, migrate } from './rig.ts'

const site = 'https://rona.example.workers.dev'
let env: Awaited<ReturnType<typeof blank>>['env'], close: () => Promise<void>, now = T0, file = ''
before(async () => {
  const b = await blank(); env = b.env; close = b.close; await migrate(env)
  const first = await beginSql([{ market: 'ID', name: 'PT Contoh', owner: 'Fictional Owner' }, { market: 'MY', name: 'Contoh Sdn Bhd', owner: 'Fictional Owner' }], now); await env.DB.batch(first.sql.map(s => env.DB.prepare(s))); file = first.invites.map(x => `${x.handle}: ${site}/staff#invite=${x.token}`).join('\n') + '\n'
})
after(() => close())
const ask = (url: string, init?: RequestInit) => handle(new Request(url, init), env as never, now)

test('R006 a link that ran out is replaced, and the one before it opens nothing', async () => {
  const run = (sql: string) => env.DB.prepare(sql).run(), old = links(file)[0].invite, was = now; now += 3 * 86400000; await assert.rejects(enrolOwner(ask, site, old, () => now), /INVITE/)
  const next = links(await invite(run, site, ['id.owner', 'my.owner'], now)); assert.deepEqual(next.map(x => x.handle), ['id.owner', 'my.owner']); now = was; await assert.rejects(enrolOwner(ask, site, old, () => now), /INVITE/, 'the old link has ended, not only run out')
  file = next.map(x => `${x.handle}: ${x.site}/staff#invite=${x.invite}`).join('\n') + '\n'; await assert.rejects(invite(run, site, ["x' OR 1=1"], now), /HANDLE/)
})
test('R006 an owner link sets up one account that signs in, and works only once', async () => {
  const l = links(file + 'id.owner: https://elsewhere.example/staff#invite=abc\nnonsense\n'); assert.deepEqual(l.map(x => x.handle), ['id.owner', 'my.owner'], 'a link to another site is ignored')
  for (const [i, m] of ['ID', 'MY'].entries()) {
    const a = await enrolOwner(ask, site, l[i].invite, () => now); assert.equal(a.handle, l[i].handle); assert(a.key.length >= 26 && a.recovery.length >= 26 && a.secret.length === 32)
    await assert.rejects(proveSignIn(ask, a, () => now), /SIGN_IN/, 'the code of the setup is used up'); now += 30000
    const w = await proveSignIn(ask, a, () => now); assert.equal(w.market, m); assert.deepEqual(w.roles.sort(), ['admin', 'owner']); await assert.rejects(enrolOwner(ask, site, l[i].invite, () => now), /INVITE/)
  }
})
test('R006 an owner with an account gets no second link', async () => {
  const [l] = links(await invite(sql => env.DB.prepare(sql).run(), site, ['id.owner'], now)); await assert.rejects(enrolOwner(ask, site, l.invite, () => now), /INVITE/)
})
test('R006 a link and an account made at the address before work at the new one', () => {
  const old = 'https://rona-synthetic.before.workers.dev', [l] = follow(links(`id.owner: ${old}/staff#invite=abc`), site); assert.deepEqual(l, { handle: 'id.owner', site, invite: 'abc' })
  assert.equal(follow([{ site: old, handle: 'id.owner' }], site)[0].site, site); assert.equal(follow([{ site: old }])[0].site, old); assert.equal(follow([{ site: 'http://127.0.0.1:5391' }], site)[0].site, 'http://127.0.0.1:5391', 'a local site stays local')
})
