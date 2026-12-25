// R016: the code from just before the newest migration runs against today's schema, as it would after a rollback.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {root} from '../lib/repo.mjs'

const git = (...a) => execFileSync('git', a, {cwd: root, encoding: 'utf8'}).trim()
/** The server from just before the newest migration, laid over today's schema. */
async function older(t, use) {
  const now = readdirSync(`${root}/platform/migrations`).sort(), added = git('log', '--first-parent', '-m', '--diff-filter=A', '-1', '--format=%H', '--', `platform/migrations/${now.at(-1)}`)
  if (!added) return t.todo('the history that holds the earlier server is missing')
  const dir = mkdtempSync(`${tmpdir()}/rona-older-`)
  try {
    execFileSync('tar', ['-x', '-C', dir], {input: execFileSync('git', ['archive', `${added}^1`, 'platform'], {cwd: root, maxBuffer: 1 << 28})})
    const had = readdirSync(`${dir}/platform/migrations`); assert(!had.includes(now.at(-1)), 'the earlier server must predate the newest migration')
    rmSync(`${dir}/platform/migrations`, {recursive: true}); cpSync(`${root}/platform/migrations`, `${dir}/platform/migrations`, {recursive: true}); symlinkSync(`${root}/node_modules`, `${dir}/node_modules`)
    await use(dir)
  } finally { rmSync(dir, {recursive: true, force: true}) }
}
test('[R016.1] the earlier server sells, takes payment and hands over on the newer schema', async t => {
  await older(t, async dir => {
    const {open} = await import(`${dir}/platform/tests/rig.ts`), {lookup} = await import(`${dir}/platform/server/public.ts`), r = await open()
    try {
      for (const m of ['ID', 'MY']) { const {o, q, secret} = await r.web(m, [{sku: r.w[m].sku.S01, qty: 1}]); await r.pay(m, o.id, q.total); await r.pick(m, o.id); await r.do(m, 'cashier', 'order.collect', {code: (await lookup(r.env, {secret}, '2.2.2.2', r.now)).pickup}); assert.equal((await r.db.one("SELECT count(*) n FROM hold WHERE order_id=? AND state='held'", o.id)).n, 0) }
      const s = await r.sale('ID', r.w.ID.sku.S01); assert(s.id); await r.balanced()
    } finally { await r.close() }
  })
})
test('[J16] a rollback with a stock message and a refund pending loses nothing', async t => {
  await older(t, async dir => {
    const {open} = await import('../../../platform/tests/rig.ts'), {fake, live, off} = await import('../lib/vendor.ts'), jobs = await import('../../../platform/server/jobs.ts'), r = await open(), f = fake({fail: () => true})
    try {
      const {sku, lot, store, conn, who} = r.w.ID, x = await r.web('ID', [{sku: sku.S01, qty: 1}]), y = await r.web('ID', [{sku: sku.S02, qty: 1}]), one = (sql, ...a) => r.db.one(sql, ...a); assert(lot)
      await live(r, 'shopee-id', f); await r.do('ID', 'channels', 'allocation.set', {sku: sku.S01, location: store, slice: 'pool_' + conn['shopee-id'], target: 5, reason: 'x'}); await jobs.dispatch(r.env, r.now); assert.equal(f.writes, 1); assert.equal((await one("SELECT state FROM outbox WHERE op='publishAllocation'")).state, 'unknown')
      await r.pay('ID', x.o.id, x.q.total); await r.pay('ID', y.o.id, y.q.total); await r.do('ID', 'manager', 'order.cancel', {id: y.o.id, reason: 'x'}); const refund = await r.dual('ID', 'manager', 'finance', 'refund.request', {order: y.o.id, tender: (await one('SELECT id FROM tender WHERE order_id=?', y.o.id)).id, amount: y.q.total, reason: 'x'})
      // From here only the earlier server runs, on the same database.
      await import(`${dir}/platform/server/index.ts`); const {run} = await import(`${dir}/platform/server/bus.ts`), old = await import(`${dir}/platform/server/jobs.ts`), was = await import(`${dir}/platform/server/adapters.ts`), {lookup} = await import(`${dir}/platform/server/public.ts`), act = (by, op, input) => run(r.env, who[by], op, input, 'old-' + crypto.randomUUID(), r.now)
      was.transports.shopee = f.api; f.fail = null; r.now += 3600000; await old.dispatch(r.env, r.now); assert.equal(f.writes, 1, 'the seller was written to twice'); assert.equal((await one("SELECT state FROM outbox WHERE op='publishAllocation'")).state, 'confirmed'); assert.equal((await one('SELECT exposure n FROM allocation WHERE slice=?', 'pool_' + conn['shopee-id'])).n, 5)
      await act('finance', 'refund.confirm', {id: refund.id, outcome: 'confirmed', reference: 'RF-1616'}); await assert.rejects(act('finance', 'refund.confirm', {id: refund.id, outcome: 'confirmed', reference: 'RF-1616'})); assert.equal((await one("SELECT count(*) n FROM refund WHERE state='confirmed'")).n, 1)
      const h = await one('SELECT h.id,l.code FROM hold h JOIN lot l ON l.id=h.lot WHERE h.order_id=?', x.o.id); await act('warehouse', 'pick.confirm', {order: x.o.id, items: [{hold: h.id, lot_code: h.code, barcode: (await one("SELECT value v FROM alias WHERE kind='barcode' AND target=?", sku.S01)).v, seal_ok: true, leak_ok: true}]}); await act('cashier', 'order.collect', {code: (await lookup(r.env, {secret: x.secret}, '3.3.3.3', r.now)).pickup}); assert.equal((await one('SELECT state FROM orders WHERE id=?', x.o.id)).state, 'done'); await r.balanced()
    } finally { off(); await r.close() }
  })
})
