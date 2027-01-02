// Every staff action that names something of the first store, tried by each role that works in the second store only.
// A refusal proves little when the request itself was wrong, so the same request is then made by someone who may, and has to succeed.
import { after } from 'node:test'
import { registry } from '../../../platform/server/bus.ts'
import type { Role } from '../../../platform/server/bus.ts'
import { DAY } from '../../../platform/server/core.ts'
import { busy } from '../lib/busy.ts'
import { assert, base, check, hire, lane, load, lookup, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { shop } from '../lib/shop.ts'
import { off } from '../lib/vendor.ts'
import { dispatch, returned } from '../../../platform/server/jobs.ts'

after(off)
type Case = { op: string; input: Row | (() => Promise<Row>); by?: string; own?: boolean; roles?: Role[] }
/** A till answers only to the person who opened it, whatever their store. */
const tillOnly = ['SHIFT', 'BASKET']
const refusals = ['LOCATION', 'COMPANY_ONLY', 'FORBIDDEN']
/** Run each request as everyone from the other store, then as `by`. Returns what went through and what was refused for another reason. */
async function attempt(r: Rig, cases: Case[]) {
  const through: string[] = [], unclear: string[] = [], broken: string[] = [], second = r.w.ID.second!, crew = r.w.ID.who
  const go = async (who: string, x: Case) => { crew[who].stepUp = r.now + 300000; return r.do('ID', who, x.op, typeof x.input === 'function' ? await x.input() : x.input).then(() => '', (e: any) => { if (!e.code) throw e; return e.code + (e.detail ? ' ' + JSON.stringify(e.detail) : '') }) }
  for (const x of cases) {
    for (const role of x.roles ?? registry[x.op].roles) { const who = 'far-' + role; if (!crew[who]) await hire(r, 'ID', who, [[role, second]]); const said = await go(who, x); if (!said) through.push(`${x.op}: ${role}`); else if (!(x.own ? tillOnly : refusals).includes(said.split(' ')[0])) unclear.push(`${x.op}: ${role} ${said}`) }
    const role = registry[x.op].roles[0], by = x.by ?? 'all-' + role; if (!crew[by]) await hire(r, 'ID', by, [[role]]); const said = await go(by, x); if (said && !through.some(t => t.startsWith(x.op + ':'))) broken.push(`${x.op}: ${by} ${said}`)
  }
  return { through, unclear, broken }
}
const none = { through: [], unclear: [], broken: [] }

check('R006.3', 'orders, payments, returns and parcels of another store cannot be changed', async r => {
  const m = 'ID', w = r.w.ID, { sku, lot, store } = w, one = async (sql: string, ...a: unknown[]) => (await r.db.one(sql, ...a))!, S = [{ sku: sku.S02, qty: 1 }]
  const fresh = async (state: 'open' | 'paid' | 'picked' = 'open', n = 1) => { const x = await r.web(m, [{ sku: sku.S02, qty: n }]); if (state !== 'open') await r.pay(m, x.o.id, x.q.total); if (state === 'picked') await r.pick(m, x.o.id); return { ...x, id: x.o.id as string, total: x.q.total as number, code: (await lookup(r, x.secret)).pickup } }
  const sold = async () => { const s = await r.sale(m, sku.S02), l = await one('SELECT id FROM order_line WHERE order_id=?', s.id), h = await one('SELECT lot FROM hold WHERE order_id=?', s.id); return { ...s, line: l.id, lot: h.lot } as Row }
  const back = async (receive = false) => { const s = await sold(), x = await r.do(m, 'cashier', 'rma.open', { order: s.id, line: s.line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); if (receive) await r.do(m, 'warehouse', 'rma.receive', { id: x.id, lot: s.lot, location: store, seal: 'sealed' }); return { ...s, rma: x.id } as Row }
  const a = await fresh(), b = await fresh('paid'), c = await fresh('paid', 2), d = await fresh('paid'), e = await fresh('picked'), f = await fresh('paid'), g = await fresh('picked'), s = await sold(), q1 = await back(), q2 = await back(), q3 = await back(true), t = await one('SELECT id,amount FROM tender WHERE order_id=?', b.id)
  const way = await lane(r), y = await r.web(m, S, { fulfil: 'delivery', lane: way }, { name: 'Fictional', contact: 'dewi@example.test', contact_kind: 'email', address: 'Jalan Contoh 12, Jakarta' }); await r.pay(m, y.o.id, y.q.total); await r.pick(m, y.o.id); const hd = await one('SELECT id FROM hold WHERE order_id=?', y.o.id)
  const hp = await one("SELECT h.id,h.lot,l.code FROM hold h JOIN lot l ON l.id=h.lot WHERE h.order_id=?", d.id), bar = await one("SELECT value FROM alias WHERE target=? AND kind='barcode'", sku.S02), rf = await one("SELECT id FROM order_line WHERE order_id=?", c.id)
  const shot = async (o: string) => (await r.do(m, 'cashier', 'tender.record', { order: o, kind: 'transfer', amount: 1000, evidence: 'screenshot' })).id as string, u = await fresh(), us = await shot(u.id)
  for (const x of [b, f]) await r.do(m, 'manager', 'order.cancel', { id: x.id, reason: 'Not wanted' })
  const loose = (await one('SELECT id FROM tender WHERE order_id=?', (await fresh('paid')).id)).id as string
  const pend = (await r.dual(m, 'cashier', 'finance', 'refund.request', { order: f.id, tender: (await one('SELECT id FROM tender WHERE order_id=?', f.id)).id, amount: f.total, reason: 'Cancelled gift' })) as Row, ask = await r.do(m, 'cashier', 'refund.request', { order: b.id, tender: t.id, amount: t.amount, reason: 'Cancelled gift' })
  const parcel = async () => ({ id: (await one('SELECT id FROM parcel WHERE order_id=?', y.o.id)).id, to: 'labelled', tracking: 'TRK-9', evidence: 'Label seen' })
  const seen = await attempt(r, [
    { op: 'approval.decide', input: { id: ask.pending, accept: false, reason: 'Not agreed' }, by: 'finance' },
    { op: 'tender.record', input: { order: a.id, kind: 'transfer', amount: 1000, reference: 'ACTS-1', evidence: 'provider_confirmed' } },
    { op: 'tender.match', input: { id: us, order: u.id, reference: 'ACTS-2', reason: 'Seen at the bank' } },
    { op: 'refund.request', input: { order: b.id, tender: t.id, amount: t.amount, reason: 'Cancelled gift' } },
    { op: 'tender.release', input: { id: loose, reason: 'For another order' } },
    { op: 'refund.confirm', input: { id: pend.id, outcome: 'confirmed', reference: 'ACTS-3' } },
    { op: 'pick.confirm', input: { order: d.id, items: [{ hold: hp.id, lot_code: hp.code, barcode: bar.value, seal_ok: true, leak_ok: true }] } },
    { op: 'order.cancel_units', input: { id: c.id, line: rf.id, qty: 1, reason: 'Fewer wanted' } },
    { op: 'order.expect', input: { order: e.id, day: new Date(r.now + 86400000).toISOString().slice(0, 10) } },
    { op: 'order.cancel', input: { id: c.id, reason: 'Not wanted' } },
    { op: 'order.collect', input: { code: e.code } }, { op: 'order.collect', input: { order: g.id, exception: 'Phone broken' }, by: 'manager' },
    { op: 'order.readdress', input: { order: y.o.id, address: 'Jalan Contoh 14, Jakarta', reason: 'Moved' } }, { op: 'order.address', input: { order: y.o.id } }, { op: 'parcel.pack', input: { order: y.o.id, holds: [hd.id], lane: way, documents: 'Form 1' } }, { op: 'parcel.update', input: parcel },
    { op: 'receipt.reprint', input: { id: s.id } }, /* rma.open is left out: goods may come back to any store. */
    { op: 'rma.receive', input: { id: q1.rma, lot: q1.lot, location: store, seal: 'sealed' } }, { op: 'rma.refuse', input: { id: q2.rma, reason: 'Too late' } }, { op: 'rma.close', input: { id: q3.rma, disposition: 'dispose', location: store, reason: 'Damaged box' } }])
  const { id: gone } = await parcel(); for (const to of ['accepted', 'claim']) await r.do(m, 'warehouse', 'parcel.update', { id: gone, to, evidence: 'Carrier' })
  const z = await r.web(m, S, { fulfil: 'delivery', lane: way }, { address: 'Jalan Contoh 15, Jakarta' }); await r.pay(m, z.o.id, z.q.total); await r.pick(m, z.o.id); const { id: home } = await r.do(m, 'warehouse', 'parcel.pack', { order: z.o.id, holds: [(await one('SELECT id FROM hold WHERE order_id=?', z.o.id)).id], lane: way, documents: 'Form 1' })
  for (const to of ['labelled', 'accepted', 'failed']) await r.do(m, 'warehouse', 'parcel.update', { id: home, to, tracking: 'TRK-8', evidence: 'Carrier' }); assert.deepEqual(await attempt(r, [{ op: 'parcel.back', input: { id: home, location: store, seal: 'sealed', evidence: 'Returned' } }]), none)
  assert.deepEqual([seen, await attempt(r, [{ op: 'parcel.lost', input: { id: gone, evidence: 'Carrier wrote' } }])], [none, none]); await r.balanced()
})
check('R006.3', 'stock, counts, tills and visits of another store cannot be changed', async r => {
  const m = 'ID', w = r.w.ID, { sku, lot, store, till } = w, second = w.second!, one = async (sql: string, ...a: unknown[]) => (await r.db.one(sql, ...a))!
  await busy(r, m); const count = await one("SELECT id FROM stock_count WHERE state='open'"), shift = (await r.view(m, 'cashier', 'till')).shift.id, house = await one("SELECT location id FROM stock WHERE lot=? AND location<>? AND bucket='available' LIMIT 1", lot.S01, store).catch(() => null)
  const kit = await r.do(m, 'warehouse', 'kit.assemble', { kit: sku.D01, location: store, units: 1, code: 'ACTS-KIT' })
  const tester = await r.do(m, 'manager', 'tester.open', { lot: lot.S01, location: store, check_days: 30 }), slot = await r.do(m, 'manager', 'slot.save', { location: store, service: 'consultation', starts: r.now + DAY, langs: '0', operator: w.who.adviser.staff, capacity: 4 }), basket = await r.do(m, 'cashier', 'basket.suspend', { shift, lines: [{ sku: sku.S02, qty: 1 }] })
  const past = await r.do(m, 'manager', 'slot.save', { location: store, service: 'consultation', starts: r.now + DAY + 3600000, langs: '0', operator: w.who.adviser.staff, capacity: 4 }); await r.db.batch([r.db.q('UPDATE slot SET starts=? WHERE id=?', r.now - 60000, past.id)])
  const book = async (n: number, at = slot.id) => { const id = 'bk_acts_' + n; await r.db.batch([r.db.q(`INSERT INTO booking(${(await cols(r, 'booking')).join()}) SELECT ${(await cols(r, 'booking')).map(k => k === 'id' ? `'${id}'` : k === 'entity' ? `'${w.entity}'` : k === 'slot' ? `'${at}'` : k === 'state' ? "'confirmed'" : k === 'missed' ? '0' : k === 'party' ? '1' : k === 'bought' ? 'NULL' : k === 'felt' ? 'NULL' : ['smell', 'tried', 'better'].includes(k) ? "'[]'" : k === 'at' ? String(r.now) : `'${k}${n}'`).join()}`)]); return id }
  const b5 = await book(5, past.id); await r.db.batch([r.db.q("UPDATE booking SET state='attended' WHERE id=?", b5)]); const b1 = await book(1), b2 = await book(2), b3 = await book(3), b4 = await book(4, past.id), price = await r.do(m, 'finance', 'price.set', { sku: sku.S01, location: store, channel: 'pos', amount: 400000, reason: 'Store price' }), S = [{ sku: sku.S02, qty: 1 }], due = (await r.view(m, 'cashier', 'price', { lines: JSON.stringify(S) })).total
  const depot = (await one("SELECT warehouse id FROM store_source WHERE store=?", store)).id, there = await r.do(m, 'warehouse', 'transfer.send', { lot: lot.S02, from: store, to: depot, qty: 1 }); await r.do(m, 'warehouse', 'transfer.receive', { id: there.id, received: 1 }); const back = await r.do(m, 'warehouse', 'transfer.send', { lot: lot.S02, from: depot, to: store, qty: 1 })
  const chore = await r.do(m, 'manager', 'chore.add', { location: store, part: 'open', task: 'Switch on the lamps' }), old = await r.do(m, 'manager', 'chore.add', { location: store, part: 'close', task: 'Old task' }); await r.do(m, 'owner', 'chore.add', { location: second, part: 'open', task: 'Raise the shutters' })
  const next = new Date(r.now + 7 * DAY).toISOString().slice(0, 10), worker = (await one("SELECT staff id FROM staff_grant WHERE role='cashier' AND location=? LIMIT 1", store)).id, planned = { next, staff: worker, id: (await r.do(m, 'manager', 'roster.add', { location: store, staff: worker, day: next, begins: '08:00', until: '10:00' })).id }
  await r.do(m, 'manager', 'roster.add', { location: store, staff: worker, day: next, begins: '14:00', until: '16:00' })
  const free = new Date(r.now + 40 * DAY).toISOString().slice(0, 10), rest = await r.do(m, 'cashier', 'dayoff.ask', { first: free, last: free })
  const [given, taken] = await Promise.all([[17], [18]].map(async ([h]) => (await r.do(m, 'manager', 'roster.add', { location: store, staff: worker, day: next, begins: h + ':00', until: h + ':30' })).id)), mate = w.who.adviser.staff
  await r.do(m, 'cashier', 'roster.offer', { id: given, offer: true }); await r.do(m, 'cashier', 'roster.offer', { id: taken, offer: true }); await r.do(m, 'adviser', 'roster.take', { id: taken, take: true })
  await r.do(m, 'manager', 'hours.week', { location: store, week: Array(7).fill('10:00-22:00') })
  await r.do(m, 'manager', 'wish.add', { location: store, thing: 'Fig' }); const fig = await one('SELECT id FROM wish LIMIT 1')
  const bags = await r.do(m, 'manager', 'supplies.add', { location: store, thing: 'Small bags' })
  await r.do(m, 'manager', 'supplies.level', { id: bags.id, level: 'low' }); const rolls = await r.do(m, 'manager', 'supplies.add', { location: store, thing: 'Rolls' }); await r.do(m, 'manager', 'supplies.level', { id: rolls.id, level: 'out' })
  const wrap = await r.do(m, 'manager', 'guide.add', { location: store, title: 'Wrap a gift', steps: 'Fold\nTie' })
  const soon = new Date(r.now + 3 * DAY).toISOString().slice(0, 10), job = await r.do(m, 'manager', 'errand.add', { location: store, task: 'New display', due: soon })
  const guest = await r.do(m, 'manager', 'queue.join', { location: store, want: 'gift', party: 2 })
  const clean = await r.do(m, 'owner', 'inspect.add', { point: 'Clean display' })
  await r.do(m, 'manager', 'inspect.save', { location: store, marks: [{ id: clean.id, fine: false, note: 'Dusty' }] })
  const guard = await r.do(m, 'manager', 'helper.add', { location: store, helps: 'Doors', name: 'Guard', phone: '021 555 0100' })
  const lamp = await r.do(m, 'manager', 'fault.add', { location: store, thing: 'Lamp', wrong: 'Dark', stops: false })
  const umbrella = await r.do(m, 'manager', 'found.add', { location: store, thing: 'Red umbrella', kept: 'Back office' })
  const worked = await r.do(m, 'manager', 'attend.add', { location: store, staff: w.who.cashier.staff, came: r.now - 20 * 3600000, left: r.now - 18 * 3600000 })
  const memo = await r.do(m, 'manager', 'note.post', { location: store, note: 'Window is new', expires: new Date(r.now + DAY).toISOString().slice(0, 10), confirm: true })
  const seen = await attempt(r, [
    { op: 'price.load', input: { location: store, channel: 'pos', reason: 'Store list', rows: [{ sku: sku.S01, amount: 405000 }] } }, { op: 'price.set', input: { sku: sku.S01, location: store, channel: 'pos', amount: 410000, reason: 'Store price' } }, { op: 'price.set', input: { sku: sku.S01, amount: 420000, reason: 'Everywhere' } }, { op: 'price.retire', input: { id: price.id, reason: 'Ended' } },
    { op: 'lot.load', input: { location: store, po: (await r.do(m, 'buyer', 'po.save', { supplier: (await r.view(m, 'buyer', 'purchasing')).suppliers.find((x: any) => x.state === 'approved').id, lines: [{ sku: sku.S01, ordered: 2, unit_cost: 1000 }] })).id, rows: [{ sku: sku.S01, code: 'ACTS-0', good: 1 }] } }, { op: 'lot.receive', input: { location: store, sku: sku.S01, code: 'ACTS-1', ownership: 'own', unit_cost: 1000, expiry: '2028-01-01', good: 1, damaged: 0 } }, { op: 'stock.move', input: { lot: lot.S01, location: store, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' } },
    { op: 'errand.add', input: { location: store, task: 'Paint', due: soon } }, { op: 'errand.plan', input: { id: job.id, due: soon } }, { op: 'errand.done', input: { id: job.id, done: true } }, { op: 'errand.drop', input: { id: job.id } },
    { op: 'queue.join', input: { location: store, want: 'advice', party: 1 } }, { op: 'queue.move', input: { id: guest.id, to: 'called' } },
    { op: 'inspect.right', input: { location: store, point: clean.id, done: true } },
    { op: 'count.submit', input: { location: store, lot: lot.S01, counted: 3 } }, { op: 'count.approve', input: { id: count.id, accept: false, reason: 'Count again' }, by: 'manager' },
    { op: 'kit.split', input: { lot: kit.id, location: store, units: 1, reason: 'Season is over' } }, { op: 'sample.give', input: { location: store, sku: sku.V01, ref: 'acts-1', subject: 'guest-1' }, by: 'adviser' }, { op: 'tester.open', input: { lot: lot.S01, location: store, check_days: 30 } }, { op: 'tester.close', input: { id: tester.id, outcome: 'Empty' } },
    { op: 'transfer.load', input: async () => ({ from: store, to: (await one("SELECT id FROM location WHERE entity=? AND kind='warehouse'", w.entity)).id, rows: [{ lot: lot.S01, qty: 1 }] }) }, { op: 'transfer.take', input: { location: store, ids: [back.id] } }, { op: 'transfer.send', input: { lot: lot.S01, from: store, to: (await one("SELECT id FROM location WHERE entity=? AND kind='warehouse'", w.entity)).id, qty: 1 } }, { op: 'allocation.load', input: { location: store, slice: 'pool_' + w.conn[m === 'ID' ? 'shopee-id' : 'shopee-my'], rows: [{ sku: sku.S01, target: 1 }], reason: 'Shares' } }, { op: 'allocation.set', input: { sku: sku.S01, location: store, slice: 'web', target: 1, reason: 'Web share' } },
    { op: 'slot.load', input: { location: store, service: 'consultation', starts: [r.now + 5 * DAY], minutes: 60, langs: '0', operator: w.who.adviser.staff, capacity: 1 } }, { op: 'slot.save', input: { location: store, service: 'consultation', starts: r.now + 2 * DAY, langs: '0', operator: w.who.adviser.staff, capacity: 1 } }, { op: 'booking.attend', input: { id: b1 } }, { op: 'booking.tried', input: { id: b5, scents: [] } }, { op: 'booking.bought', input: { id: b5, bought: true } }, { op: 'booking.cancel', input: { id: b2, reason: 'Guest called' } }, { op: 'booking.party', input: { id: b3, party: 2 } }, { op: 'booking.move', input: { id: b3, slot: past.id } }, { op: 'booking.missed', input: { id: b4 } },
    { op: 'roster.edit', input: { id: planned.id, begins: '08:30', until: '10:30' } },
    { op: 'wish.add', input: { location: store, thing: 'Rose' } }, { op: 'wish.again', input: { location: store, id: fig.id } }, { op: 'hours.week', input: { location: store, week: Array(7).fill('09:00-22:00') } }, { op: 'hours.place', input: { location: store, street: 'Jalan Contoh 1' } }, { op: 'hours.day', input: { location: store, day: next, shut: true } }, { op: 'hours.drop', input: { location: store, day: next } }, { op: 'attend.start', input: { location: store } }, { op: 'attend.add', input: { location: store, staff: w.who.cashier.staff, came: r.now - 30 * 3600000, left: r.now - 28 * 3600000 } }, { op: 'attend.fix', input: { id: worked.id, came: r.now - 20 * 3600000, left: r.now - 17 * 3600000 } }, { op: 'roster.take', input: { id: given, take: true } }, { op: 'roster.pass', input: { id: taken, taker: mate, grant: true } }, { op: 'dayoff.answer', input: { id: rest.id, grant: true } }, { op: 'roster.add', input: { location: store, staff: planned.staff, day: planned.next, begins: '12:00', until: '13:00' } }, { op: 'roster.drop', input: { id: planned.id } }, { op: 'roster.copy', input: { location: store, week: new Date(r.now + 14 * DAY).toISOString().slice(0, 10) } }, { op: 'supplies.add', input: { location: store, thing: 'Ribbon' } }, { op: 'supplies.level', input: { id: bags.id, level: 'out' } }, { op: 'supplies.order', input: { id: bags.id } }, { op: 'supplies.bulk', input: { ids: [rolls.id] } }, { op: 'supplies.drop', input: { id: bags.id } }, { op: 'inspect.save', input: { location: store, marks: [{ id: clean.id, fine: true }] } }, { op: 'guide.add', input: { location: store, title: 'Close the store', steps: 'Count\nLock' } }, { op: 'guide.know', input: { id: wrap.id, rev: 1 } }, { op: 'guide.edit', input: { id: wrap.id, rev: 1, title: 'Wrap a gift', steps: 'Fold' } }, { op: 'guide.drop', input: { id: wrap.id } }, { op: 'helper.add', input: { location: store, helps: 'Power', name: 'Electrician', phone: '021 555 0101' } }, { op: 'helper.edit', input: { id: guard.id, helps: 'Doors', name: 'Night guard', phone: '021 555 0102' } }, { op: 'helper.drop', input: { id: guard.id } }, { op: 'fault.add', input: { location: store, thing: 'Till printer', wrong: 'Prints nothing', stops: true } }, { op: 'fault.plan', input: { id: lamp.id, repair: 'Electrician', ready: '2099-01-01' } }, { op: 'fault.fixed', input: { id: lamp.id } }, { op: 'found.add', input: { location: store, thing: 'Black umbrella', kept: 'Back office' } }, { op: 'found.end', input: { id: umbrella.id, ended: 'returned' } }, { op: 'door.count', input: { location: store, hour: Math.floor(r.now / 3600000), n: 3 } }, { op: 'chore.add', input: { location: store, part: 'close', task: 'Count the till' } }, { op: 'chore.guide', input: { id: chore.id } }, { op: 'chore.copy', input: { location: store, from: second } }, { op: 'chore.tick', input: { id: chore.id, done: true } }, { op: 'chore.drop', input: { id: old.id } },
    { op: 'supplies.unorder', input: { id: rolls.id } },
    { op: 'supplies.rename', input: { id: rolls.id, thing: 'Till rolls' } },
    { op: 'attend.drop', input: { id: worked.id, reason: 'Nobody worked then' } },
    { op: 'fault.again', input: { id: lamp.id } }, { op: 'found.back', input: { id: umbrella.id, kept: 'Till' } },
    { op: 'fault.edit', input: { id: lamp.id, thing: 'Lamp', wrong: 'Blinks', stops: false } }, { op: 'found.edit', input: { id: umbrella.id, thing: 'Red umbrella', kept: 'Safe' } },
    { op: 'note.post', input: { location: store, note: 'Count the gift bags', expires: new Date(r.now + DAY).toISOString().slice(0, 10) } }, { op: 'note.seen', input: { id: memo.id } }, { op: 'note.drop', input: { id: memo.id } }, { op: 'till.save', input: { location: store, name: 'Till 9' } }, { op: 'basket.suspend', input: { shift, lines: S }, by: 'cashier', own: true }, { op: 'basket.drop', input: { id: basket.id }, by: 'cashier', own: true }, { op: 'shift.cash', input: { shift, kind: 'paid_in', amount: 1000, reason: 'Change' }, by: 'cashier', own: true }, { op: 'wanted.add', input: { shift, sku: sku.S01, qty: 99 }, by: 'cashier', own: true }, { op: 'goal.set', input: { location: store, ym: '2027-01', amount: 1000 }, by: 'manager' },
    { op: 'pos.sale', input: { shift, lines: S, expect: due, tenders: [{ kind: 'cash', amount: due }] }, by: 'cashier', own: true }, { op: 'shift.close', input: { shift, counted: 0 }, by: 'cashier', own: true }, { op: 'shift.approve', input: { shift, reason: 'Counted twice' }, by: 'finance' }, { op: 'shift.adjust', input: { shift, amount: 500, reason: 'Found later' }, by: 'finance' }, { op: 'shift.open', input: { till, float: 0 }, by: 'cashier' }])
  assert.deepEqual(seen, none); await r.balanced()
})
const cols = async (r: Rig, t: string) => (await r.db.all(`PRAGMA table_info(${t})`)).map(x => x.name as string)
check('R006.3', 'trade orders and care requests of another store cannot be changed', async r => {
  const m = 'ID', w = r.w.ID, { sku, store } = w, addr = 'Jalan Contoh 1, Kota', account = await r.approve(m, 'buyer', 'finance', 'trade_account', 'acc', { legal_name: 'Fictional Trade', territories: ['ID'], rights: 'x', credit_limit: 99000000, contact: 'x', expires: '2027-01-15' })
  const data = { account, location: store, lines: [`${sku.S01}|30|300000`], min_units: 5, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-10' }, q1 = await r.approve(m, 'buyer', 'finance', 'trade_quote', 'q1', data), q2 = await r.approve(m, 'buyer', 'finance', 'trade_quote', 'q2', data); await r.do(m, 'manager', 'trade.accept', { quote: q1, rev: 1, artwork: 'A', evidence: 'x' })
  const box = async () => { await r.do(m, 'manager', 'trade.reserve', { quote: q1, keep_days: 9, recipients: [{ address: addr, sku: sku.S01, qty: 1 }] }); return (await r.db.one("SELECT id FROM trade_parcel ORDER BY rowid DESC LIMIT 1").catch(() => r.db.one("SELECT id FROM trade_parcel WHERE id NOT IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify(used))))!.id as string }, used: string[] = []
  const p1 = await box(); used.push(p1); const p2 = await box(); const review = await r.do(m, 'buyer', 'doc.save', { kind: 'trade_quote', subject: 'q3', data }); await r.do(m, 'buyer', 'doc.move', { id: review.id, rev: 1, to: 'review', reason: 'Ready' })
  const lot = (await r.do(m, 'warehouse', 'lot.receive', { location: store, sku: sku.S01, code: 'ACTS-T', ownership: 'own', unit_cost: 1000, expiry: '2028-12-31', good: 5, damaged: 0 })).id; await r.approve(m, 'studio', 'safety', 'lotfile', lot, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await r.do(m, 'safety', 'lot.release', { id: lot, reason: 'Checked' })
  const file = (location: string) => ({ kind: 'care', data: { topic: 'Late parcel', location, note: 'Call back', due: '2026-12-20' } }), care = await r.do(m, 'care', 'doc.save', { kind: 'care', data: { topic: 'Late parcel', location: store, note: 'Call back', due: '2026-12-20' } })
  await hire(r, m, 'far-care', [['care', w.second!]]); await refused(r.do(m, 'far-care', 'doc.save', { ...file(w.second!), id: care.id, rev: 1 }), 'a request is not pulled over to another store')
  const seen = await attempt(r, [
    { op: 'trade.accept', input: { quote: q2, rev: 1, artwork: 'A', evidence: 'x' }, by: 'manager' }, { op: 'trade.reserve', input: { quote: q1, keep_days: 9, recipients: [{ address: addr, sku: sku.S01, qty: 1 }] } }, { op: 'trade.payment', input: { quote: q1, kind: 'transfer', amount: 1000, reference: 'ACTS-T1' } }, { op: 'trade.refund', input: { quote: q1, amount: 1000, reason: 'Fewer guests' } },
    { op: 'trade.address', input: { parcel: p1, reason: 'Label' } }, { op: 'trade.readdress', input: { parcel: p1, address: 'Jalan Contoh 2, Kota', keep_days: 5 } }, { op: 'trade.swap', input: { parcel: p1 } }, { op: 'trade.dispatch', input: { parcel: p1, evidence: 'Courier' } }, { op: 'trade.return', input: { parcel: p1, qty: 1, goods: 'sealed', note: 'Refused' } }, { op: 'trade.deliver', input: { parcel: p1, evidence: 'Signed' } }, { op: 'trade.release', input: { parcel: p2, reason: 'Not wanted' } },
    { op: 'doc.move', input: { id: review.id, rev: 1, to: 'approved', reason: 'Checked' }, roles: ['finance', 'owner'], by: 'finance' }, { op: 'doc.save', input: { id: care.id, kind: 'care', rev: 1, data: { topic: 'Late parcel', location: store, note: 'Called', due: '2026-12-21' } }, roles: ['care', 'manager', 'adviser'], by: 'care' }])
  assert.deepEqual(seen, none); await r.balanced()
})
check('R006.3', 'the marketplace shop of another store cannot be changed', async r => {
  const m = 'ID', w = r.w.ID, { sku } = w, id = w.conn['shopee-id'], csv = (n: string) => [base, `shopee-id,alpha,${n},1,I1,1,389000,IDR`].join('\n')
  assert.equal((await r.db.one('SELECT location FROM connection WHERE id=?', id))!.location, w.store); await load(r, m, 'shopee-id', ['shopee-id,alpha,EXT-77,1,I1,1,389000,IDR'], base); const staged = await r.do(m, 'channels', 'import.stage', { connection: id, csv: csv('EXT-78') })
  const seen = await attempt(r, [
    { op: 'import.reject', input: { id: staged.id, reason: 'Wrong file' }, by: 'channels' }, { op: 'import.stage', input: { connection: id, csv: csv('EXT-79') }, by: 'channels' }, { op: 'listing.load', input: { connection: id, rows: [{ item: 'I8', title: 'Synthetic' }] }, by: 'channels' }, { op: 'listing.save', input: { connection: id, item: 'I9', title: 'Synthetic', sku: sku.S01, volume_ul: 50000, price: 389000 }, by: 'channels' },
    { op: 'alias.order', input: { connection: id, alias: 'EXT-90', canonical: 'EXT-77', verified: true, evidence: 'Shop chat' }, by: 'channels' }, { op: 'connection.retry', input: { id, reason: 'Try again' }, by: 'channels' }])
  assert.deepEqual(seen, none)
})
check('R006.3', 'a connected shop of another store cannot be packed, repriced, returned or tested', async r => {
  const m = 'ID', w = r.w.ID, s = await shop(r, m, 2, ['offer']), item = 'I2', wait = async () => (await r.db.one("SELECT id FROM outbox WHERE op='price' AND state='manual'"))?.id ?? 'none'
  await r.dual(m, 'channels', 'owner', 'offer.send', { connection: s.id, item, what: 'price', price: 388000, reason: 'Promotion' })
  const seen = await attempt(r, [
    { op: 'connection.test', input: { id: s.id } }, { op: 'offer.send', input: { connection: s.id, item, what: 'price', price: 387000, reason: 'Promotion' }, by: 'channels' }, { op: 'offer.check', input: { connection: s.id, item }, by: 'channels' }, { op: 'outbox.confirm', input: async () => ({ id: await wait(), evidence: 'Seen in the shop' }), by: 'channels' },
    { op: 'shipment.check', input: { parcel: s.parcel } }, { op: 'shipment.send', input: { parcel: s.parcel, step: 'arrange', way: 'w1' } }, { op: 'shipment.label', input: { parcel: s.parcel } }])
  await dispatch(r.env, r.now); await r.do(m, 'warehouse', 'parcel.update', { id: s.parcel, to: 'accepted', evidence: 'Courier' })
  s.v.returns = ['R1', 'R2'].map(ext => ({ ext, order: 'L1', status: 'OPEN', ended: false, goods: true, at: r.now, lines: [{ line: '1', item: 'I2', variation: '', units: 1 }] })); for (let i = 0; i < 3; i++) { r.now += 1800000; await returned(r.env, r.now) }
  const [a, b] = await r.db.all("SELECT id FROM doc WHERE kind='shopreturn'"), more = await attempt(r, [{ op: 'shopreturn.open', input: { id: a.id, reason: 'Goods came back' }, by: 'care' }, { op: 'shopreturn.close', input: { id: b.id, reason: 'Settled in the shop' }, by: 'care' }])
  assert.deepEqual([seen, more], [none, none])
})
check('R006.3', 'a customer and a personal label of another store cannot be changed', async r => {
  const m = 'ID', w = r.w.ID, o = await r.web(m, [{ sku: w.sku.S01, qty: 1 }], {}, { name: 'Dewi', contact: 'dewi@example.test', contact_kind: 'email' }), id = (await r.db.one('SELECT customer FROM orders WHERE id=?', o.o.id))!.customer
  await hire(r, m, 'far-care', [['care', w.second!]]); await refused(r.view(m, 'far-care', 'customer', { id }), 'the profile itself is closed to the other store')
  const label = async (state: 'review' | 'approved' | 'printed') => { const d = await r.do(m, 'adviser', 'doc.save', { kind: 'personal', subject: 'p-' + state, data: { order: o.o.id, label: 'For Sari', covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } }); for (const [who, to] of [['adviser', 'review'], ['manager', 'approved'], ['adviser', 'printed']]) { await r.do(m, who, 'doc.move', { id: d.id, rev: 1, to, reason: 'Ready' }); if (to === state) break } return d.id as string }
  const seen = await attempt(r, [
    { op: 'customer.verify', input: { id, evidence: 'Called back' } }, { op: 'customer.correct', input: { id, name: 'Dewi A', evidence: 'Called back' } }, { op: 'doc.move', input: { id: await label('review'), rev: 1, to: 'approved', reason: 'Checked' }, roles: ['manager', 'safety'], by: 'manager' },
    { op: 'doc.move', input: { id: await label('approved'), rev: 1, to: 'printed', reason: 'Print' }, roles: ['adviser', 'manager'], by: 'adviser' }, { op: 'label.reprint', input: { id: await label('printed'), rev: 1, wasted: 1, reason: 'Smudged' } },
    // Last, because it writes the papers of this customer anew.
    { op: 'customer.erase', input: { id, basis: 'Asked by phone' } }])
  // A code of 404 says that the profile is not known here, which is a refusal too.
  seen.unclear = seen.unclear.filter(x => !/ (CUSTOMER|DOC) /.test(x)); assert.deepEqual(seen, none)
})
check('R006.3', 'what every store shares is changed only by someone who works for the whole company', async r => {
  const day = '2026-12-10', x = 'or_any1', reason = 'Synthetic', why: Record<string, Row> = {
    'sku.retire': { id: x, reason }, 'sku.restore': { id: x, reason },
    'sku.tax': { skus: [x], was_class: 'cosmetic', tax_class: 'candle', reason },
    'bank.reopen': { id: x, reason },
    'bank.bills': { bank: x, bills: [x] },
    'variance.reopen': { id: x, reason },
    'inspect.reword': { id: x, point: 'Clean' },
    'inspect.add': { point: 'Clean' }, 'inspect.drop': { id: x }, 'budget.set': { account: 'expense:rent', since: '2026-12', amount: 1 }, 'bank.book': { bank: x, as: 'rent', note: reason }, 'location.close': { id: x, reason }, 'location.open': { id: x, reason }, 'po.invoice': { po: x, number: 'INV-1', amount: 1 }, 'po.invoice_fix': { id: x, amount: 1, reason }, 'customer.merge': { from: x, into: 'cu_any2', evidence: reason }, 'customer.erase': { id: x, basis: reason }, 'location.save': { name: 'Store 3', kind: 'store', tz: 'Asia/Jakarta' }, 'location.source': { store: r.w.ID.second!, warehouse: r.w.ID.store }, 'setting.save': { key: 'safety_units', value: 1, reason }, 'tender.dismiss': { id: x, reason }, 'tender.return': { id: x, reference: 'REF-1', reason }, 'consign.settle': { supplier: x, day, expect: 1 },
    'connection.create': { route: 'shopee-id', shop: 'gamma', location: r.w.ID.second!, owner: 'Fictional' }, 'connection.mode': { id: x, to: 'paused', reason }, 'connection.authorise': { id: x }, 'connection.revoke': { id: x, reason }, 'statement.import': { connection: x, ext: 'S1', day, declared: 1, lines: [{ order: x, kind: 'item_gross', amount: 1 }] },
    'lot.terms': { id: x }, 'lot.cost': { id: x, unit_cost: 1, reason }, 'bank.import': { account: 'main', rows: [{ reference: 'B1', amount: 1, day }] }, 'bank.match': { bank: x, targets: [{ kind: 'tender', id: x, amount: 1 }] }, 'variance.explain': { id: x, note: reason }, 'audit.seal': {}, 'journal.adjust': { day, lines: [{ account: 'cash', amount: 1 }, { account: 'cash', amount: -1 }], evidence: reason, reason },
    'period.close': { ym: '2026-11', stock_checked: true, tax_checked: true, supplier_checked: true, note: reason }, 'filing.result': { id: x, rev: 1, outcome: 'acknowledged', reference: 'A1' }, 'onboard.stage': { kind: 'product', rows: [{}] }, 'onboard.apply': { id: x, rows: 1, worth: 0 }, 'shop.open': { open: true, reason }, 'staff.invite': { handle: 'far-new', name: 'Fictional', grants: ['cashier@' + r.w.ID.second] }, 'staff.link': { id: x }, 'staff.suspend': { id: x, reason },
    'staff.grants': { id: x, grants: ['cashier'], reason }, 'entity.state': { state: 'suspended', reason }, 'merchant.save': { kind: 'transfer', label: 'Main', reference: 'M-1', reason }, 'push.allow': { on: true, reason }, 'archive.on': { months: 12, reason }, 'archive.off': { reason }, 'wish.answer': { id: x, verdict: 'no' }, 'wish.drop': { id: x } }, bad: string[] = []
  for (const op of new Set([...Object.keys(why), ...Object.keys(registry).filter(k => registry[k].wide)])) for (const role of registry[op].roles) { const who = 'far-' + role; if (!r.w.ID.who[who]) await hire(r, 'ID', who, [[role, r.w.ID.second!]]); r.w.ID.who[who].stepUp = r.now + 300000; const said = await r.do('ID', who, op, why[op] ?? {}).then(() => 'went through', (e: any) => e.code); if (said !== 'COMPANY_ONLY') bad.push(`${op}: ${role} ${said}`) }
  assert.deepEqual(bad, [])
})
