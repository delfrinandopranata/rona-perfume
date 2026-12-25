// Jobs around the counter: visitors booked by staff, and money that has to go back.
import test from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'

test('staff book a visitor into a free place once, and can take back an arrival', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], slot = (await t.do(m, 'adviser', 'slot.save', { location: w.store, service: 'consultation', starts: t.now + 3600000, langs: '0,2', operator: w.who.adviser.staff, capacity: 1 })).id
      const b = await t.do(m, 'adviser', 'booking.make', { slot, name: ' Aina ' }), row = (await t.db.one('SELECT * FROM booking WHERE id=?', b.id))!; assert(!row.name.includes('Aina'), 'the name is sealed'); assert.equal((await t.view(m, 'adviser', 'visits')).bookings.find((x: any) => x.id === b.id).name, 'Aina')
      await refuses(t.do(m, 'adviser', 'booking.make', { slot, name: 'Second' }), 'SLOT_FULL'); await refuses(t.do(m, 'warehouse', 'booking.make', { slot, name: 'X' }), 'FORBIDDEN'); await refuses(t.do(m === 'ID' ? 'MY' : 'ID', 'adviser', 'booking.make', { slot, name: 'X' }), 'SLOT')
      const state = async () => (await t.db.one('SELECT state FROM booking WHERE id=?', b.id))!.state
      await refuses(t.do(m, 'adviser', 'booking.attend', { id: b.id, undo: true }), 'BOOKING'); await t.do(m, 'adviser', 'booking.attend', { id: b.id }); assert.equal(await state(), 'attended'); await t.do(m, 'adviser', 'booking.attend', { id: b.id, undo: true }); assert.equal(await state(), 'confirmed'); assert.equal((await t.db.one('SELECT booked FROM slot WHERE id=?', slot))!.booked, 1)
      const late = (await t.do(m, 'adviser', 'slot.save', { location: w.store, service: 'consultation', starts: t.now + 1000, langs: '2', operator: w.who.adviser.staff, capacity: 2 })).id
      t.now += 1800000; await t.do(m, 'adviser', 'booking.make', { slot: late, name: 'Walks in' }); t.now += 3600000; await refuses(t.do(m, 'adviser', 'booking.make', { slot: late, name: 'Too late' }), 'SLOT')
    }
  } finally { await t.close() }
})
test('a cash refund is named for its approver, and reaches the cashier until it is paid back', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], s = await t.sale(m, w.sku.S01), o = await t.view(m, 'cashier', 'order', { id: s.id }), pay = o.tenders[0]
      const back = await t.do(m, 'cashier', 'rma.open', { order: s.id, line: o.lines[0].id, qty: 1, reason: 'Damaged', seal: 'sealed' }); await t.do(m, 'cashier', 'rma.receive', { id: back.id, lot: w.lot.S01, location: w.store, seal: 'sealed' })
      const ask = await t.do(m, 'cashier', 'refund.request', { order: s.id, tender: pay.id, amount: pay.amount, rma: back.id, reason: 'Damaged' })
      const seen = (await t.view(m, 'manager', 'approvals')).items.find((a: any) => a.id === ask.pending); assert.equal(seen.names[s.id], o.number); assert.equal(seen.names[pay.id], 'kind:cash'); assert.match(seen.names[back.id], /^1 × .+ · Damaged$/)
      assert.deepEqual((await t.view(m, 'cashier', 'order', { id: s.id })).asked.map((x: any) => [x.amount, x.rma, x.tender]), [[pay.amount, back.id, pay.id]])
      const due = async () => (await t.view(m, 'cashier', 'work')).work.find((x: any) => x.id === 'payback')?.n ?? 0; assert.equal(await due(), 0); assert.equal((await t.view(m, 'cashier', 'till')).refunds.length, 0)
      const r = (await t.do(m, 'manager', 'approval.decide', { id: ask.pending, accept: true, reason: 'Seen' })).result
      assert.equal(await due(), 1); const till = await t.view(m, 'cashier', 'till'); assert.deepEqual(till.refunds.map((x: any) => [x.id, x.amount, x.number]), [[r.id, pay.amount, o.number]]); assert.equal((await t.view(m, 'cashier', 'order', { id: s.id })).asked.length, 0)
      await t.do(m, 'cashier', 'refund.confirm', { id: r.id, outcome: 'confirmed', shift: till.shift.id }); assert.equal(await due(), 0); assert.equal((await t.view(m, 'cashier', 'till')).refunds.length, 0); await t.balanced()
    }
  } finally { await t.close() }
})
