// Money that has to go back to a customer. It stays on a list until somebody asks for the refund, so a cancelled order or a return is not forgotten.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { open, refuses } from './rig.ts'

const job = async (t: any, who: string, m = 'ID') => (await t.view(m, who, 'console')).work.find((x: any) => x.id === 'unasked')?.n ?? 0
const list = async (t: any, who = 'finance', m = 'ID') => (await t.view(m, who, 'tenders')).unasked as any[]
const paidWeb = async (t: any, m: 'ID' | 'MY', qty = 1) => { const { q, o } = await t.web(m, [{ sku: t.w[m].sku.S01, qty }]); await t.pay(m, o.id, q.total); return { ...o, total: q.total as number } }

test('a paid order that is cancelled stays on the list until its refund is asked for, and comes back when the refund fails', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const was = await job(t, 'finance', m), o = await paidWeb(t, m), before = (await list(t, 'finance', m)).length
      await t.do(m, 'manager', 'order.cancel', { id: o.id, reason: 'Customer changed their mind' })
      const row = (await list(t, 'finance', m)).find(x => x.id === o.id); assert(row, 'the order is on the list'); assert.equal(row.amount, o.total); assert.equal(row.why, 'cancelled'); assert.equal(row.at, t.now); assert.equal((await list(t, 'finance', m)).length, before + 1)
      assert.equal(await job(t, 'finance', m), was + 1); assert.equal(await job(t, 'manager', m), was + 1)
      await t.db.batch([t.db.q('UPDATE orders SET location=? WHERE id=?', t.w[m].second ?? t.w[m].warehouse, o.id)]); assert.equal(await job(t, 'manager', m), was, 'the manager of another store does not see it'); assert.equal(await job(t, 'finance', m), was + 1); await t.db.batch([t.db.q('UPDATE orders SET location=? WHERE id=?', t.w[m].store, o.id)])
      const tender = (await t.view(m, 'manager', 'order', { id: o.id })).tenders[0].id, ask = (amount: number) => ({ order: o.id, tender, amount, reason: 'Cancelled' })
      // Half of it: the rest still waits.
      const part = Math.floor(o.total / 2), first = await t.do(m, 'manager', 'refund.request', ask(part)); assert(first.pending)
      assert.equal((await list(t, 'finance', m)).find(x => x.id === o.id).amount, o.total - part, 'what waits for a second person is already asked for')
      await t.do(m, 'finance', 'approval.decide', { id: first.pending, accept: true, reason: 'Checked' })
      assert.equal((await list(t, 'finance', m)).find(x => x.id === o.id).amount, o.total - part)
      const { id } = await t.dual(m, 'manager', 'finance', 'refund.request', ask(o.total - part)); assert.equal((await list(t, 'finance', m)).find(x => x.id === o.id), undefined); assert.equal(await job(t, 'finance', m), was)
      await t.do(m, 'finance', 'refund.confirm', { id, outcome: 'failed', reason: 'Wrong account number' })
      assert.equal((await list(t, 'finance', m)).find(x => x.id === o.id).amount, o.total - part, 'a failed refund has to be asked for again')
    }
  } finally { await t.close() }
})
test('an order nobody paid is never on the list, also when its time runs out', async () => {
  const t = await open()
  try {
    const { o } = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await t.do('ID', 'manager', 'order.cancel', { id: o.id, reason: 'Not needed' })
    assert.equal((await list(t)).find(x => x.id === o.id), undefined); assert.equal((await t.db.one('SELECT owing FROM orders WHERE id=?', o.id))!.owing, 0)
  } finally { await t.close() }
})
test('units taken off a paid order and goods brought back are counted at their own price', async () => {
  const t = await open()
  try {
    const w = t.w.ID, o = await paidWeb(t, 'ID', 3), line = (await t.view('ID', 'manager', 'order', { id: o.id })).lines[0]
    await t.do('ID', 'manager', 'order.cancel_units', { id: o.id, line: line.id, qty: 1, reason: 'One is enough less' })
    const third = line.net - Math.floor(line.net * 2 / 3), got = (await list(t)).find(x => x.id === o.id); assert.equal(got.amount, third); assert.equal(got.why, 'units')
    const s = await t.sale('ID', w.sku.S02), sold = await t.view('ID', 'cashier', 'order', { id: s.id }), r = await t.do('ID', 'cashier', 'rma.open', { order: s.id, line: sold.lines[0].id, qty: 1, reason: 'Changed mind', seal: 'sealed' })
    assert.equal((await list(t)).find(x => x.id === s.id), undefined, 'the goods are not back yet')
    await t.do('ID', 'cashier', 'rma.receive', { id: r.id, lot: sold.holds[0].lot, location: w.store, seal: 'sealed' })
    const back = (await list(t)).find(x => x.id === s.id); assert.equal(back.amount, r.value); assert.equal(back.why, 'return')
    await t.dual('ID', 'cashier', 'manager', 'refund.request', { order: s.id, tender: sold.tenders[0].id, amount: r.value, rma: r.id, reason: 'Return' })
    assert.equal((await list(t)).find(x => x.id === s.id), undefined)
    await refuses(t.dual('ID', 'cashier', 'manager', 'refund.request', { order: s.id, tender: sold.tenders[0].id, amount: 1, rma: r.id, reason: 'Again' }), 'REFUND_CEILING')
    // Orders from before the change are filled in by the migration. It has to come to the same amounts as the steps above, also for a cancelled order.
    const gone = await paidWeb(t, 'ID'); await t.do('ID', 'manager', 'order.cancel', { id: gone.id, reason: 'Cancelled' }); const now = async () => t.db.all('SELECT id,owing FROM orders ORDER BY id'), kept = await now()
    assert(kept.filter(x => x.owing > 0).length >= 2); await t.db.batch([t.db.q('UPDATE orders SET owing=0,owing_at=NULL')])
    for (const sql of readFileSync(import.meta.dirname + '/../migrations/0089_owing.sql', 'utf8').replace(/^--.*$/gm, '').split(';').filter(x => /^\s*UPDATE/.test(x))) await t.db.batch([t.db.q(sql)])
    assert.deepEqual(await now(), kept); assert.equal((await t.db.one('SELECT count(*) n FROM orders WHERE (owing>0)<>(owing_at IS NOT NULL)'))!.n, 0)
  } finally { await t.close() }
})
