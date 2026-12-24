// M04: a recovery copy, restored into an empty database, with later events carried over
import { assert, check, collected } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { blank, statements } from '../../../platform/tests/rig.ts'
import * as pub from '../../../platform/server/public.ts'
import { carry, later, openCopy, reconcile, restore, schemaFiles, sealCopy, take, totals } from '../../../platform/tools/recovery.ts'

const who = { name: 'Dewi', contact: 'dewi@example.test', contact_kind: 'email', marketing: true }
async function restored(r: Rig, after: () => Promise<void>, look: (db: D1Database) => Promise<void>) {
  const copy = await take(r.env.DB, r.now); await after(); const more = await later(r.env.DB, copy), want = await totals(r.env.DB), t = await blank()
  try { await restore(t.env.DB, copy, schemaFiles().flatMap(statements)); await carry(t.env.DB, more); await carry(t.env.DB, more); assert.deepEqual(await reconcile(t.env.DB, want), []); await look(t.env.DB) } finally { await t.close() }
}
const n = async (db: D1Database, sql: string) => ((await db.prepare(sql).first()) as Row).n
async function refund(r: Rig, order: string) { const line = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', order))!.id, tender = (await r.db.one('SELECT id FROM tender WHERE order_id=?', order))!.id, a = await r.do('ID', 'manager', 'rma.open', { order, line, qty: 1, reason: 'x', seal: 'sealed' }); await r.do('ID', 'manager', 'rma.receive', { id: a.id, lot: r.w.ID.lot.S01, location: r.w.ID.store, seal: 'sealed' }); const f = await r.dual('ID', 'manager', 'finance', 'refund.request', { order, tender, rma: a.id, amount: 389000, reason: 'x' }); await r.do('ID', 'finance', 'refund.confirm', { id: f.id, outcome: 'confirmed', reference: 'RF-0001' }) }

check('R015.1 R015.2 R096.2', 'a restored copy keeps later refunds and withdrawals and sends nothing', async r => {
  const x = await collected(r, 'ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], who)
  await restored(r, async () => { await refund(r, x.o.id); await pub.profile(r.env, { secret: x.secret, action: 'consent', purpose: 'marketing', channel: 'email', grant: false }, r.now) }, async db => {
    assert.equal(await n(db, "SELECT count(*) n FROM refund WHERE state='confirmed'"), 1); assert.equal(((await db.prepare('SELECT state FROM consent ORDER BY seq DESC LIMIT 1').first()) as Row).state, 'withdrawn'); assert.equal(await n(db, "SELECT count(*) n FROM connection WHERE mode<>'disabled'"), 0); assert.equal(await n(db, "SELECT count(*) n FROM outbox WHERE state IN ('queued','leased','unknown')"), 0)
  })
})
check('R015.2', 'an order placed and refunded after the copy is not lost', async r => { await restored(r, async () => { const x = await collected(r, 'ID', [{ sku: r.w.ID.sku.S01, qty: 1 }], who); await refund(r, x.o.id) }, async db => { assert.equal(await n(db, 'SELECT count(*) n FROM orders'), 1); assert.equal(await n(db, 'SELECT count(*) n FROM refund'), 1) }) })
check('R015.1', 'a copy needs its key, and a damaged one is refused', async r => { const copy = await take(r.env.DB, r.now), file = sealCopy(copy, 'a'.repeat(64)); assert.equal(file.includes('Rona Indonesia'), false); assert.throws(() => openCopy(file, 'b'.repeat(64))); const bad = Buffer.from(file); bad[bad.length - 1] ^= 1; assert.throws(() => openCopy(bad, 'a'.repeat(64))); assert.equal(openCopy(file, 'a'.repeat(64)).at, copy.at); assert(!/"totp"|"key_hash"|"recovery_hash"/.test(JSON.stringify(copy))) })
