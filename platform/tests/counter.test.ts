// Jobs around the counter: visitors booked by staff, and money that has to go back.
import { hours } from '../web/src/staff/service/hours.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import * as pub from '../server/public.ts'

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

test('a visit time is corrected or withdrawn, and a guest who booked keeps the hour or loses the booking openly', async () => {
  const t = await open()
  try {
    const m = 'ID' as const, w = t.w[m], at = t.now + 5 * 3600000, body = { location: w.store, service: 'consultation', starts: at, langs: '0', operator: w.who.adviser.staff, capacity: 1 }, id = (await t.do(m, 'adviser', 'slot.save', body)).id, row = () => t.db.one('SELECT * FROM slot WHERE id=?', id), shown = async () => (await pub.slots(t.env, m, t.now)).items.some((s: any) => s.id === id)
    await t.do(m, 'manager', 'slot.save', { ...body, id, starts: at + 3600000, langs: '0,2', capacity: 2 }); assert.deepEqual([(await row())!.starts, (await row())!.langs, (await row())!.capacity], [at + 3600000, '0,2', 2]); const now = { ...body, id, starts: at + 3600000, capacity: 2 }
    await refuses(t.do(m, 'adviser', 'slot.save', { ...now, location: w.second! }), 'LOCATION')
    const secret = 'g'.repeat(48); await pub.book(t.env, { slot: id, name: 'Web guest', secret }, '1.2.3.4', t.now); await t.do(m, 'adviser', 'booking.make', { slot: id, name: 'Caller' })
    await refuses(t.do(m, 'manager', 'slot.save', { ...now, starts: at }), 'SLOT_BOOKED'); await refuses(t.do(m, 'manager', 'slot.save', { ...now, capacity: 1 }), 'SLOT_BOOKED'); await t.do(m, 'manager', 'slot.save', { ...now, capacity: 3, operator: w.who.manager.staff }); assert.equal((await row())!.operator, w.who.manager.staff); assert.equal(await shown(), true)
    await refuses(t.do(m, 'manager', 'slot.drop', { id, booked: 1, reason: 'Ill' }), 'SLOT_MOVED'); await refuses(t.do(m, 'care', 'slot.drop', { id, booked: 2, reason: 'Ill' }), 'FORBIDDEN'); await refuses(t.do('MY', 'manager', 'slot.drop', { id, booked: 2, reason: 'Ill' }), 'SLOT')
    assert.equal((await t.do(m, 'manager', 'slot.drop', { id, booked: 2, reason: 'Adviser is ill' })).cancelled, 2); assert.deepEqual([(await row())!.state, (await row())!.booked, await shown()], ['withdrawn', 0, false]); assert.equal((await pub.book(t.env, { secret }, '1.2.3.4', t.now))!.state, 'cancelled', 'the guest sees it')
    await refuses(pub.book(t.env, { slot: id, name: 'Late', secret: 'h'.repeat(48) }, '1.2.3.4', t.now), 'SLOT'); await refuses(t.do(m, 'adviser', 'booking.make', { slot: id, name: 'Late' }), 'SLOT')
    const seen = await t.view(m, 'manager', 'visits'); assert.equal(seen.slots.find((s: any) => s.id === id).state, 'withdrawn'); assert.equal(seen.bookings.filter((b: any) => b.slot === id).length, 2, 'staff still see whom to tell')
    const empty = (await t.do(m, 'manager', 'slot.save', { ...body, starts: at + 7200000 })).id; await t.do(m, 'manager', 'slot.drop', { id: empty, booked: 0, reason: 'Wrong day' }); assert.ok(!(await t.view(m, 'manager', 'visits')).slots.some((s: any) => s.id === empty))
  } finally { await t.close() }
})
test('the hours of a week open together, and an hour that the person already has is left out', async () => {
  const t = await open()
  try {
    const m = 'ID' as const, w = t.w[m], H = 3600000, from = t.now + 30 * H, body = { location: w.store, service: 'consultation', langs: '0,2', operator: w.who.adviser.staff, capacity: 1, minutes: 60 }, n = async () => (await t.db.one('SELECT count(*) n FROM slot WHERE operator=?', w.who.adviser.staff))!.n, was = await n()
    const { minutes: _, ...one } = body; await t.do(m, 'adviser', 'slot.save', { ...one, starts: from + 1.5 * H }); const starts = [0, 1, 2, 3, 24].map(x => from + x * H)
    assert.deepEqual(await t.do(m, 'adviser', 'slot.load', { ...body, starts }), { set: 3, left: 2 }); assert.equal(await n(), was + 4); assert.deepEqual(await t.do(m, 'manager', 'slot.load', { ...body, starts }), { set: 0, left: 5 }); assert((await pub.slots(t.env, m, t.now)).items.some((s: any) => s.starts === from + 24 * H))
    await refuses(t.do(m, 'adviser', 'slot.load', { ...body, starts: [from, from + H / 2] }), 'INPUT'); await refuses(t.do(m, 'adviser', 'slot.load', { ...body, starts: [t.now - H, from] }), 'PAST'); await refuses(t.do(m, 'adviser', 'slot.load', { ...body, location: w.second!, starts }), 'LOCATION'); await refuses(t.do(m, 'manager', 'slot.load', { ...body, operator: t.w.MY.who.adviser.staff, starts }), 'OPERATOR'); await refuses(t.do(m, 'cashier', 'slot.load', { ...body, starts }), 'FORBIDDEN'); await refuses(t.do(m, 'manager', 'slot.load', { ...body, service: 'refill', operator: w.who.manager.staff, starts }), 'REFILL_NOT_APPROVED')
  } finally { await t.close() }
})
test('the hours form counts the days and times that were chosen and stops at a wrong year', () => {
  const v = { from: '2027-01-04', to: '2027-01-10', week: [1, 2, 3, 4, 5], first: '10:00', last: '17:00' }, all = hours(v, 60); assert.equal(all.length, 40); assert.equal(all[0], '2027-01-04T10:00'); assert.equal(all.at(-1), '2027-01-08T17:00'); assert.equal(hours({ ...v, last: '10:50' }, 45).length, 10)
  assert.deepEqual(hours({ ...v, to: '2027-01-01' }, 60), []); assert.deepEqual(hours({ ...v, from: '' }, 60), []); assert(hours({ ...v, to: '9999-12-31' }, 15).length < 260)
})
