// R013 and R015: the release gate, and a restore that a later refund and erasure survive.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as pub from '../server/public.ts'
import { checkConfig, checkMigration, checkPlan, checkSource, parse } from '../tools/gate.ts'
import { carry, later, openCopy, reconcile, restore, schemaFiles, sealCopy, take, totals } from '../tools/recovery.ts'
import { blank, open, statements } from './rig.ts'

test('R013 a paid binding, a trial, an unknown host or an unproven plan stops the release', () => {
  const ok = parse(String(readFileSync(import.meta.dirname + '/../wrangler.example.jsonc'))); assert.deepEqual(checkConfig(ok), [])
  for (const extra of [{ r2_buckets: [] }, { ai: {} }, { queues: {} }, { limits: { cpu_ms: 50 } }, { observability: { logpush: true } }, { routes: ['shop.example'] }]) assert.equal(checkConfig({ ...ok, ...extra }).length, 1)
  assert.equal(checkConfig({ ...ok, vars: { PROFILE: 'live' } }).length, 1); for (const name of ['the-indo-kopi', 'rona-synthetic']) assert.equal(checkConfig({ ...ok, name }).length, 1)
  assert.deepEqual(checkConfig({ ...ok, vars: { ...ok.vars, ORIGIN: 'https://rona.example.workers.dev' } }), []); assert.equal(checkConfig({ ...ok, vars: { ...ok.vars, ORIGIN: 'https://rona-synthetic.example.workers.dev' } }).length, 1)
  assert(checkSource('x', "await fetch('https://api.example.com')").length); assert(checkMigration('x', 'DROP TABLE stock').length)
  const now = Date.parse('2026-12-25T00:00:00Z'); assert(checkPlan(null, now).length); assert(checkPlan({ workers_plan: 'paid', checked_at: '2026-12-24' }, now).length); assert(checkPlan({ workers_plan: 'free', checked_at: '2026-12-01' }, now).length); assert.deepEqual(checkPlan({ workers_plan: 'free', checked_at: '2026-12-24' }, now), [])
})
test('R015 restore, carry a later refund and erasure, and reconcile before reopening', async () => {
  const t = await open(), target = await blank(), key = 'ab'.repeat(32)
  try {
    const w = t.w.ID, sale = await t.sale('ID', w.sku.S01), { o, secret } = await t.web('ID', [{ sku: w.sku.V01, qty: 1 }], {}, { name: 'Sari', contact: 'sari@example.test', contact_kind: 'email', marketing: true })
    const file = sealCopy(await take(t.env.DB, t.now), key); assert(!file.includes('Sari')); assert.throws(() => openCopy(file, 'cd'.repeat(32))); const copy = openCopy(file, key)
    assert(!('session' in copy.tables)); assert(!('key_hash' in copy.tables.staff[0])); assert(!('totp' in copy.tables.staff[0]))
    // After the copy: money goes back and the customer asks to be forgotten.
    t.now += 600000; const tender = (await t.db.one('SELECT * FROM tender WHERE order_id=?', sale.id))!, line = (await t.db.one('SELECT l.id,h.lot FROM order_line l JOIN hold h ON h.line=l.id WHERE l.order_id=?', sale.id))!
    const back = await t.do('ID', 'manager', 'rma.open', { order: sale.id, line: line.id, qty: 1, reason: 'Wrong scent', seal: 'sealed' }); await t.do('ID', 'manager', 'rma.receive', { id: back.id, lot: line.lot, location: w.store, seal: 'sealed' })
    const ask = await t.do('ID', 'manager', 'refund.request', { order: sale.id, tender: tender.id, amount: tender.amount, rma: back.id, reason: 'Wrong scent' })
    const refund = ask.pending ? (await t.do('ID', 'finance', 'approval.decide', { id: ask.pending, accept: true, reason: 'Checked' })).result.id : ask.id
    await t.do('ID', 'cashier', 'refund.confirm', { id: refund, outcome: 'confirmed', reference: 'REF-0001', shift: sale.shift })
    const person = (await t.db.one('SELECT customer FROM orders WHERE id=?', o.id))!.customer; await t.do('ID', 'care', 'customer.erase', { id: person, basis: 'Verified request' })
    await restore(target.env.DB, copy, schemaFiles().flatMap(statements)); assert.deepEqual(await reconcile(target.env.DB, copy.totals), [])
    await assert.rejects(restore(target.env.DB, copy, []), /already holds data/)
    const l = await later(t.env.DB, copy); assert(await carry(target.env.DB, l) > 0); await carry(target.env.DB, l)
    assert.deepEqual(await reconcile(target.env.DB, await totals(t.env.DB)), [])
    const get = async (sql: string, ...a: any[]) => (await target.env.DB.prepare(sql).bind(...a).first()) as any
    assert.equal((await get('SELECT state FROM customer WHERE id=?', person)).state, 'erased'); assert.equal((await get('SELECT count(*) n FROM suppression')).n, 1); assert.equal((await get('SELECT state FROM refund WHERE id=?', refund)).state, 'confirmed')
    assert.equal((await get("SELECT count(*) n FROM name_word WHERE customer=? AND word<>''", person)).n, 0, 'an erased name can be searched in the restored copy')
    assert.equal((await get("SELECT count(*) n FROM connection WHERE mode<>'disabled'")).n, 0); assert.equal((await get("SELECT value FROM setting WHERE entity='*' AND key='mode'")).value, 'BLOCK')
    await assert.rejects(target.env.DB.prepare("UPDATE audit SET person='x'").run(), /APPEND_ONLY/); void secret; void pub
  } finally { await t.close(); await target.close() }
})
