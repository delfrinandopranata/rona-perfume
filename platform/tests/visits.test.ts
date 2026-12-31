// Store visits from the schedule to the end: an adviser who leaves, a guest who moves or stays away, and refills that wait.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Role } from '../server/bus.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'
import * as pub from '../server/public.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], HOUR = 3600000, code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code))
const hire = async (m: M, who: string, grants: [Role, string?][]) => t.w[m].who[who] = await staff(t.env, t.w[m].entity, `${m.toLowerCase()}.${who}`, grants, t.now)
const work = async (m: M, who: string, id: string) => ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === id)
const body = (m: M, starts: number, more: Row = {}) => ({ location: t.w[m].store, service: 'consultation', starts, langs: '0', operator: t.w[m].who.adviser!.staff, capacity: 1, ...more })
const slot = async (m: M, starts: number, more: Row = {}) => (await t.do(m, 'manager', 'slot.save', body(m, starts, more))).id as string
const book = async (m: M, s: string, name = 'Guest') => (await t.do(m, 'manager', 'booking.make', { slot: s, name })).id as string
const taken = async (s: string) => (await t.db.one("SELECT booked,(SELECT count(*) FROM booking b WHERE b.slot=slot.id AND b.state<>'cancelled') held FROM slot WHERE id=?", s))!

test('R101 a visit whose adviser left asks for a new one, on the screen and on the start page', async () => {
  for (const m of markets) {
    const w = t.w[m], who = await hire(m, 'host', [['adviser', w.store]]), id = await slot(m, t.now + 2 * DAY, { operator: who.staff }), seen = async () => ((await t.view(m, 'manager', 'visits')).slots as Row[]).find(s => s.id === id)!
    assert.equal((await seen()).unheld, 0); assert.equal((await seen()).host, who.name); assert.equal(await work(m, 'manager', 'host'), undefined)
    await t.do(m, 'owner', 'staff.grants', { id: who.staff, grants: ['adviser@' + w.warehouse], reason: 'Moved' }); assert.equal((await seen()).unheld, 1, 'works somewhere else now')
    await t.do(m, 'owner', 'staff.suspend', { id: who.staff, reason: 'Left' }); assert.equal((await seen()).unheld, 1); assert.deepEqual([(await work(m, 'manager', 'host'))!.n, (await work(m, 'manager', 'host'))!.late], [1, 0])
    await book(m, id); t.now += DAY + HOUR; assert.equal((await work(m, 'manager', 'host'))!.late, 1, 'a guest comes within a day'); t.now -= DAY + HOUR
    await t.do(m, 'manager', 'slot.save', body(m, t.now + 2 * DAY, { id })); assert.equal((await seen()).unheld, 0); assert.equal(await work(m, 'manager', 'host'), undefined)
    await t.do(m, 'manager', 'slot.drop', { id, booked: 1, reason: 'Done' })
  }
})
test('R101 only somebody who receives visitors in that store can be put on a visit, and once for each hour', async () => {
  for (const m of markets) {
    const w = t.w[m], at = t.now + 4 * DAY + 2 * HOUR, far = await hire(m, 'elsewhere', [['adviser', w.warehouse]])
    for (const operator of [w.who.finance!.staff, far.staff]) { assert.equal(await code(t.do(m, 'manager', 'slot.save', body(m, at, { operator }))), 'OPERATOR'); const { starts, ...rest } = body(m, at, { operator }); assert.equal(await code(t.do(m, 'manager', 'slot.load', { ...rest, starts: [starts], minutes: 60 })), 'OPERATOR') }
    const a = await slot(m, at); assert.equal(await code(slot(m, at)), 'SLOT_TWICE'); await t.do(m, 'manager', 'slot.save', body(m, at, { id: a, capacity: 2 })); const b = await slot(m, at + HOUR); assert.equal(await code(t.do(m, 'manager', 'slot.save', body(m, at, { id: b }))), 'SLOT_TWICE')
    await t.do(m, 'manager', 'slot.drop', { id: a, booked: 0, reason: 'Ill' }); await t.do(m, 'manager', 'slot.save', body(m, at, { id: b }))
    const list = (await t.view(m, 'manager', 'operators')).items as Row[]; assert.deepEqual(list.find(x => x.id === far.staff)!.at, [w.warehouse])
  }
})
test('R101 a guest who stayed away is marked, frees the place, and can still be taken back', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + HOUR), id = await book(m, s), away = (undo = false) => t.do(m, 'adviser', 'booking.missed', { id, undo })
    try {
      assert.equal(await code(away()), 'BOOKING', 'the visit has not begun'); t.now += HOUR + 600000; await away(); assert.deepEqual(await taken(s), { booked: 0, held: 0 })
      const seen = async () => ((await t.view(m, 'adviser', 'visits')).bookings as Row[]).find(b => b.id === id)!; assert.equal((await seen()).state, 'missed'); assert.equal(await code(away()), 'BOOKING')
      const next = await book(m, s, 'Walks in'); assert.equal(await code(away(true)), 'SLOT_FULL'); await t.do(m, 'adviser', 'booking.cancel', { id: next, reason: 'Left' }); assert.equal(await code(t.do(m, 'adviser', 'booking.missed', { id: next, undo: true })), 'BOOKING', 'a cancelled visit is not one that was missed')
      await away(true); assert.equal((await seen()).state, 'confirmed'); assert.deepEqual(await taken(s), { booked: 1, held: 1 }); await t.do(m, 'adviser', 'booking.attend', { id })
      assert.equal(await code(t.do(m, 'finance', 'booking.missed', { id })), 'FORBIDDEN')
    } finally { t.now = was }
  }
})
test('R101 a visit without an answer stays on the start page and on its screen for a week', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + 2 * HOUR), id = await book(m, s), quiet = await slot(m, t.now + 3 * HOUR)
    try {
      const n = async () => (await work(m, 'adviser', 'visit'))?.n ?? 0, shown = async (x: string) => ((await t.view(m, 'adviser', 'visits')).slots as Row[]).some(v => v.id === x)
      t.now += 3 * DAY; assert.equal(await n(), 1); assert(await shown(s)); assert.equal(await shown(quiet), false, 'nobody was expected'); await t.do(m, 'adviser', 'booking.missed', { id }); assert.equal(await n(), 0); assert.equal(await shown(s), false)
      await t.do(m, 'adviser', 'booking.missed', { id, undo: true }); t.now += 5 * DAY; assert.equal(await n(), 0); assert.equal(await shown(s), false)
    } finally { t.now = was; await t.do(m, 'adviser', 'booking.cancel', { id, reason: 'Done' }) }
  }
})
test('R101 a guest moves to another time and keeps the booking and its key', async () => {
  for (const m of markets) {
    const w = t.w[m], a = await slot(m, t.now + 5 * DAY), b = await slot(m, t.now + 5 * DAY + HOUR), secret = (m + 'k').repeat(16), seen = () => pub.book(t.env, { secret }, '1.2.3.4', t.now); await pub.book(t.env, { slot: a, name: 'Web guest', secret }, '1.2.3.4', t.now)
    const id = (await t.db.one('SELECT id FROM booking WHERE slot=?', a))!.id as string, move = (to: string, who = 'care') => t.do(m, who, 'booking.move', { id, slot: to })
    await move(b); assert.deepEqual([await taken(a), await taken(b)], [{ booked: 0, held: 0 }, { booked: 1, held: 1 }]); assert.equal((await seen())!.starts, t.now + 5 * DAY + HOUR); assert.equal((await seen())!.state, 'confirmed')
    assert.equal(await code(move(b)), 'BOOKING_SAME'); const other = await book(m, a, 'Other'); assert.equal(await code(move(a)), 'SLOT_FULL'); await t.do(m, 'manager', 'booking.cancel', { id: other, reason: 'Off' })
    await t.do(m, 'manager', 'slot.drop', { id: a, booked: 0, reason: 'Ill' }); assert.equal(await code(move(a)), 'SLOT'); assert.equal(await code(move(b, 'finance')), 'FORBIDDEN')
    await hire(m, 'afar', [['manager', w.warehouse]]); assert.equal(await code(move(b, 'afar')), 'LOCATION')
    const c = await slot(m, t.now + 6 * DAY), d = await slot(m, t.now + 7 * DAY), x = await Promise.all([code(move(c)), code(move(d, 'manager')), code(pub.unbook(t.env, { secret }))]); assert.equal(x.filter(y => y === 'done').length >= 1, true)
    for (const s of [b, c, d]) { const n = await taken(s); assert.equal(n.booked, n.held, String(x)) }
  }
})
test('R103 a refill that nobody finished waits on the start page', async () => {
  for (const m of markets) {
    const w = t.w[m], lot = w.lot.S01, was = t.now
    const d = await t.do(m, 'adviser', 'doc.save', { kind: 'refill_job', subject: 'fill-' + m, data: { sku: w.sku.S01, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: lot, bottle_lot: 'B1', measured_ul: 30000, loss_ul: 0 } })
    assert.deepEqual([(await work(m, 'manager', 'refill'))!.n, (await work(m, 'manager', 'refill'))!.late], [1, 0]); try { t.now += 2 * DAY; assert.equal((await work(m, 'adviser', 'refill'))!.late, 1) } finally { t.now = was }
    await t.do(m, 'adviser', 'doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'The guest took the bottle back' }); assert.equal(await work(m, 'adviser', 'refill'), undefined)
  }
})
test('R101 a guest changes the time with the key alone, and never loses the old one to a time that is taken', async () => {
  for (const m of markets) {
    const secret = (m + 'g').repeat(16), a = await slot(m, t.now + 8 * DAY), b = await slot(m, t.now + 8 * DAY + HOUR), c = await slot(m, t.now + 8 * DAY + 2 * HOUR), ip = '8.8.' + (m === 'ID' ? 1 : 2), go = (to: string, key = secret, from = ip + '.1') => pub.rebook(t.env, { secret: key, slot: to }, from, t.now) as Promise<Row>
    await pub.book(t.env, { slot: a, name: 'Web guest', secret }, ip + '.9', t.now); const got = await go(b); assert.deepEqual([got.starts, got.state], [t.now + 8 * DAY + HOUR, 'confirmed']); assert(!JSON.stringify(got).includes('Web guest')); assert.deepEqual([await taken(a), await taken(b)], [{ booked: 0, held: 0 }, { booked: 1, held: 1 }])
    assert.equal((await go(b)).starts, got.starts, 'pressed twice'); assert.equal((await taken(b)).booked, 1); await book(m, c, 'Other'); assert.equal(await code(go(c)), 'SLOT_FULL'); assert.deepEqual(await taken(b), { booked: 1, held: 1 }, 'the old time stays')
    assert.equal(await code(go(a, 'x'.repeat(40))), 'BOOKING'); const abroad = await slot(m === 'ID' ? 'MY' : 'ID', t.now + 8 * DAY + 5 * HOUR); assert.equal(await code(go(abroad)), 'SLOT', 'another country')
    const refill = 'rf' + m; await t.db.batch([t.db.q("INSERT INTO slot(id,entity,location,service,starts,langs,operator,capacity) SELECT ?,entity,location,'refill',starts+?,langs,operator,capacity FROM slot WHERE id=?", refill, 9 * HOUR, a)]); assert.equal(await code(go(refill)), 'SLOT', 'another service')
    await t.do(m, 'manager', 'slot.drop', { id: a, booked: 0, reason: 'Ill' }); assert.equal(await code(go(a)), 'SLOT')
    // Two guests want the last place, and one guest presses for two times at once. No place is counted twice.
    const d = await slot(m, t.now + 9 * DAY), e = await slot(m, t.now + 9 * DAY + HOUR), rival = (m + 'r').repeat(16), f = await slot(m, t.now + 9 * DAY + 2 * HOUR); await pub.book(t.env, { slot: f, name: 'Rival', secret: rival }, ip + '.8', t.now); const race = await Promise.all([code(go(d, secret, ip + '.2')), code(go(d, rival, ip + '.3'))]); assert.equal(race.filter(x => x === 'done').length, 1, String(race))
    await Promise.all([code(go(e, secret, ip + '.4')), code(go(f, secret, ip + '.5')), code(pub.unbook(t.env, { secret: rival }))]); for (const s of [b, d, e, f]) { const n = await taken(s); assert.equal(n.booked, n.held) }
    const was = t.now; t.now += 10 * DAY; const later = await slot(m, t.now + DAY); assert.equal(await code(go(later)), 'VISIT_OVER', 'the visit has begun'); t.now = was; await pub.unbook(t.env, { secret }); assert.equal(await code(go(later)), 'VISIT_OVER')
    for (let i = 0; i < 12; i++) await code(go(b, 'y'.repeat(40), ip + '.7')); assert.equal(await code(go(b, 'y'.repeat(40), ip + '.7')), 'SLOW_DOWN')
  }
})

test('R089 the example site opens new times for advice when none are left, and a real one never does', async () => {
  const own = await open(), hour = 3600000, quarter = 900000
  try {
    const free = async (m: M) => (await pub.slots(own.env, m, own.now)).items as Row[], run = (profile: string) => sweep({ ...own.env, PROFILE: profile }, own.now)
    own.now += 20 * DAY; own.now -= own.now % hour; assert.equal((await free('ID')).length, 0)
    await run('synthetic'); assert.equal((await free('ID')).length, 0, 'once an hour is enough'); own.now += 3 * quarter; await run('live'); assert.equal((await free('ID')).length, 0)
    await run('synthetic')
    for (const m of ['ID', 'MY'] as const) {
      const all = await own.db.all("SELECT s.starts,l.tz FROM slot s JOIN location l ON l.id=s.location WHERE s.entity=(SELECT id FROM entity WHERE market=?) AND s.starts>?", m, own.now); assert.equal(all.length, 28)
      assert.deepEqual([...new Set(all.map(x => new Date(x.starts).toLocaleTimeString('en-GB', { timeZone: x.tz, hour: '2-digit', minute: '2-digit' })))].sort(), ['11:00', '15:00']); assert((await free(m)).length > 0)
    }
    const n = async () => (await own.db.one('SELECT count(*) n FROM slot'))!.n, had = await n(); own.now += hour; await run('synthetic'); assert.equal(await n(), had, 'nothing while one is open')
    const s = (await free('ID'))[0]!; await pub.book(own.env, { slot: s.id, name: 'Guest', secret: 'k'.repeat(48) }, '1.2.3.4', own.now); await run('synthetic'); assert.equal(await n(), had)
    // Nobody has signed in to a new example site yet, so its advisers are only invited. A real shop shows a time once somebody can receive the visitor, and nobody who has left ever counts.
    const shown = async (profile: string) => (await pub.slots({ ...own.env, PROFILE: profile }, 'ID', own.now)).items as Row[], take = (profile: string, slot: string, secret: string) => pub.book({ ...own.env, PROFILE: profile }, { slot, name: 'Guest', secret: secret.repeat(48) }, '1.2.3.5', own.now), advisers = (state: string) => own.db.batch([own.db.q('UPDATE staff SET state=? WHERE id IN (SELECT operator FROM slot)', state)])
    await advisers('invited'); assert.equal((await shown('live')).length, 0); const next = (await shown('synthetic'))[0]!; assert(next); await assert.rejects(take('live', next.id, 'l'), (e: any) => e.code === 'SLOT'); assert.equal((await take('synthetic', next.id, 'm') as Row).state, 'confirmed')
    await advisers('suspended'); assert.equal((await shown('synthetic')).length, 0)
  } finally { await own.close() }
})
test('R101 a guest names up to three scents to smell, changes them with the key, and the adviser sees which have a tester', async () => {
  for (const m of markets) {
    const w = t.w[m], secret = (m + 's').repeat(20), ip = '8.9.' + (m === 'ID' ? 1 : 2), s = await slot(m, t.now + 12 * DAY), late = await slot(m, t.now + 12 * DAY + HOUR), abroad = m === 'ID' ? 'MY' : 'ID', cat = async (x: M) => [...new Set(((await pub.catalogue(t.env, x, t.now)).items as Row[]).filter(i => i.own && i.kind === 'bottle').map(i => i.slug as string))]
    const [a, b, c] = await cat(m), put = (smell: unknown, key = secret, from = ip + '.1') => pub.smell(t.env, { secret: key, smell }, from, t.now) as Promise<Row>, slugs = (v: Row) => (v.smell as Row[]).map(x => x.slug)
    for (const bad of [['no-such-scent'], ['a', 'b', 'c', 'd'], 'pagi', [1]]) assert.notEqual(await code(pub.book(t.env, { slot: s, name: 'Web guest', secret, smell: bad }, ip + '.9', t.now)), 'done', String(bad))
    assert.deepEqual(await taken(s), { booked: 0, held: 0 }); assert.deepEqual(slugs(await pub.book(t.env, { slot: s, name: 'Web guest', secret, smell: [b, a, b] }, ip + '.9', t.now) as Row), [b, a], 'in the order of the guest, each once')
    const seen = async () => ((await t.view(m, 'adviser', 'visits')).bookings as Row[]).find(x => x.slot === s)!, open = await t.db.all("SELECT DISTINCT c.slug FROM tester x JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE x.location=? AND x.state='open' AND l.state='released'", w.store)
    assert.deepEqual((await seen()).smell.map((x: Row) => x.tester), [b, a].map(x => open.some(o => o.slug === x)))
    // A tester that is put out in that store answers the note.
    const lot = (await t.db.one("SELECT l.id FROM stock s JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE s.location=? AND s.bucket='available' AND s.qty>0 AND l.state='released' AND k.kind='bottle' AND c.slug=?", w.store, a))
    if (lot) { await t.db.batch([t.db.q("INSERT INTO tester(id,entity,lot,location,opened,check_at,state) VALUES(?,?,?,?,?,?,'open')", 'ts' + m, w.entity, lot.id, w.store, t.now, t.now + 90 * DAY)]); assert.equal((await seen()).smell[1].tester, true) }
    assert.deepEqual(slugs(await put([c])), [c]); assert.deepEqual((await seen()).smell.length, 1); assert.equal(await code(put([a], 'z'.repeat(40))), 'BOOKING'); assert.equal(await code(put(['no-such-scent'])), 'WISH_GONE'); assert.deepEqual(slugs(await pub.book(t.env, { secret }, ip + '.9', t.now) as Row), [c], 'a refused change keeps the old one')
    assert.deepEqual(slugs(await pub.rebook(t.env, { secret, slot: late }, ip + '.9', t.now) as Row), [c], 'the wish moves with the visit'); assert.deepEqual(slugs(await put([])), [])
    const foreign = (await t.db.one("SELECT slug FROM scent WHERE entity=? AND slug NOT IN (SELECT slug FROM scent WHERE entity=?)", t.w[abroad as M].entity, w.entity)); if (foreign) assert.equal(await code(put([foreign.slug])), 'WISH_GONE')
    const was = t.now; t.now += 13 * DAY; assert.equal(await code(put([a])), 'VISIT_OVER', 'the visit has begun'); t.now = was; await pub.unbook(t.env, { secret }); assert.equal(await code(put([a])), 'VISIT_OVER')
    for (let i = 0; i < 21; i++) await code(put([], 'y'.repeat(40), ip + '.7')); assert.equal(await code(put([], 'y'.repeat(40), ip + '.7')), 'SLOW_DOWN')
  }
})
test('R101 what a guest smelled is noted after the visit, and the guest reads it with the key', async () => {
  for (const m of markets) {
    const w = t.w[m], was = t.now, secret = (m + 't').repeat(20), ip = '8.10.' + (m === 'ID' ? 1 : 2) + '.1', wait = HOUR + 420000, s = await slot(m, t.now + wait), mine = (await t.db.all("SELECT id,slug FROM scent WHERE entity=? AND state='published' ORDER BY name LIMIT 9", w.entity)), read = () => pub.book(t.env, { secret }, ip, t.now) as Promise<Row>
    await pub.book(t.env, { slot: s, name: 'Web guest', secret, smell: [mine[0]!.slug] }, ip, t.now); const seen = async () => ((await t.view(m, 'adviser', 'visits')).bookings as Row[]).find(x => x.slot === s)!, id = (await seen()).id as string, note = (scents: string[], who = 'adviser') => t.do(m, who, 'booking.tried', { id, scents })
    try {
      assert.equal(await code(note([mine[1]!.id])), 'BOOKING', 'the guest is not here yet'); t.now += wait; await t.do(m, 'adviser', 'booking.attend', { id }); assert.deepEqual((await read()).tried, [], 'a wish is not a note')
      await note([mine[2]!.id, mine[1]!.id, mine[2]!.id]); assert.deepEqual(((await read()).tried as Row[]).map(x => x.slug), [mine[2]!.slug, mine[1]!.slug]); assert.deepEqual((await seen()).tried.map((x: Row) => x.id), [mine[2]!.id, mine[1]!.id])
      const other = (await t.db.one('SELECT id FROM scent WHERE entity<>? LIMIT 1', w.entity))!.id; assert.equal(await code(note([other])), 'SCENT'); assert.notEqual(await code(note(Array(9).fill(mine[0]!.id))), 'done'); assert.equal(await code(note([], 'finance')), 'FORBIDDEN'); assert.equal((await read()).tried.length, 2, 'a refused note changes nothing')
      await t.do(m, 'adviser', 'booking.attend', { id, undo: true }); assert.deepEqual((await read()).tried, [], 'not a visit that was held'); await t.do(m, 'adviser', 'booking.attend', { id }); assert.equal((await read()).tried.length, 2); await note([]); assert.deepEqual((await read()).tried, [])
    } finally { t.now = was }
  }
})
test('R101 a guest whom no time suits is counted for the store, and nothing about them is kept', async () => {
  for (const m of markets) {
    const w = t.w[m], ip = '8.13.' + (m === 'ID' ? 1 : 2), tell = (when: unknown, more: Row = {}, from = ip + '.1') => pub.slotWish(t.env, { market: m, location: w.store, when, ...more }, from, t.now), see = async (who = 'manager') => (await t.view(m, who, 'slotwish')).items as Row[]
    assert.deepEqual(await see(), []); await tell(['end_eve', 'week_am', 'end_eve']); await tell(['end_eve']); assert.deepEqual(await see(), [{ id: w.store, name: (await see())[0]!.name, parts: [{ id: 'end_eve', n: 2 }, { id: 'week_am', n: 1 }] }]); assert.deepEqual((await see('adviser')).length, 1)
    for (const [i, bad] of [[], ['night'], 'end_eve'].entries()) assert.equal(await code(tell(bad, {}, ip + '.2' + i)), 'INPUT'); assert.equal(await code(tell(['end_am'], { location: w.warehouse }, ip + '.3')), 'LOCATION'); assert.equal(await code(tell(['end_am'], { location: t.w[m === 'ID' ? 'MY' : 'ID'].store }, ip + '.3')), 'LOCATION')
    assert.deepEqual(Object.keys((await t.db.one('SELECT * FROM slot_wish LIMIT 1'))!).sort(), ['day', 'entity', 'location', 'n', 'part']); assert.equal(await code(t.view(m, 'cashier', 'slotwish')), 'FORBIDDEN')
    for (let i = 0; i < 3; i++) await tell(['end_am']); assert.equal(await code(tell(['end_am'])), 'SLOW_DOWN'); const was = t.now; t.now += 29 * DAY; try { assert.deepEqual(await see(), [], 'four weeks later') } finally { t.now = was }
  }
  if (t.w.ID.second) { await hire('ID', 'far', [['adviser', t.w.ID.second]]); assert.deepEqual((await t.view('ID', 'far', 'slotwish')).items, [], 'another store') }
})
test('R101 a party takes a place for each person, whoever books, moves, misses or cancels it', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + 5 * DAY + 3 * HOUR, { capacity: 5 }), small = await slot(m, t.now + 5 * DAY + 5 * HOUR, { capacity: 2 }), ip = '8.12.' + (m === 'ID' ? 1 : 2) + '.1', key = (n: number) => (m + 'party' + n).repeat(8), booked = async (id: string) => (await taken(id)).booked as number, n = async () => (await t.db.one('SELECT typeof(booked) x FROM slot WHERE id=?', s))!.x
    const web = (k: number, party?: number, at = s) => pub.book(t.env, { slot: at, name: 'Guest', secret: key(k), ...(party ? { party } : {}) }, ip, t.now) as Promise<Row>
    try {
      assert.equal((await web(1, 3)).party, 3); assert.equal(await booked(s), 3); assert.equal(await code(web(2, 3)), 'SLOT_FULL', 'two places are left'); assert.equal(await booked(s), 3); for (const bad of [0, 5, 1.5, -1]) assert.equal(await code(web(3, bad || -1)), 'INPUT')
      assert.equal((await web(1, 1)).party, 3, 'the same key shows the booking it holds'); assert.equal((await web(4)).party, 1, 'one without a number'); assert.equal(await booked(s), 4)
      const id = (await t.do(m, 'manager', 'booking.make', { slot: small, name: 'Two friends', party: 2 })).id as string; assert.equal(await booked(small), 2); assert.equal(await code(t.do(m, 'manager', 'booking.make', { slot: s, name: 'Too many', party: 2 })), 'SLOT_FULL')
      assert.equal(await code(pub.rebook(t.env, { secret: key(1), slot: small }, ip, t.now)), 'SLOT_FULL'); assert.equal(await code(t.do(m, 'manager', 'booking.move', { id, slot: s })), 'SLOT_FULL'); assert.deepEqual([await booked(s), await booked(small)], [4, 2])
      const wide = await slot(m, t.now + 5 * DAY + 7 * HOUR, { capacity: 6 }); await pub.rebook(t.env, { secret: key(1), slot: wide }, ip, t.now); assert.deepEqual([await booked(s), await booked(wide)], [1, 3]); await t.do(m, 'manager', 'booking.move', { id, slot: wide }); assert.deepEqual([await booked(small), await booked(wide)], [0, 5]); assert.equal(await n(), 'integer')
      const seen = ((await t.view(m, 'adviser', 'visits')).bookings as Row[]).filter(b => b.slot === wide).map(b => b.party).sort(); assert.deepEqual(seen, [2, 3])
      await pub.unbook(t.env, { secret: key(1) }); assert.equal(await booked(wide), 2); t.now += 5 * DAY + 7 * HOUR + 60000; await t.do(m, 'adviser', 'booking.missed', { id }); assert.equal(await booked(wide), 0)
      await t.do(m, 'manager', 'booking.make', { slot: wide, name: 'Walks in', party: 4 }); await t.do(m, 'manager', 'booking.make', { slot: wide, name: 'One more' }); assert.equal(await code(t.do(m, 'adviser', 'booking.missed', { id, undo: true })), 'SLOT_FULL', 'only one place is left for two')
    } finally { t.now = was }
  }
})
test('R101 a guest or the store changes how many people come while the visit is ahead', async () => {
  for (const m of markets) {
    const was = t.now, s = await slot(m, t.now + 9 * DAY + 3 * HOUR, { capacity: 5 }), other = await slot(m, t.now + 9 * DAY + 6 * HOUR, { capacity: 5 }), ip = '8.13.' + (m === 'ID' ? 1 : 2) + '.', key = (n: number) => (m + 'resize' + n).repeat(8), booked = async (id: string) => (await taken(id)).booked as number, held = async (id: string) => (await t.db.one("SELECT coalesce(sum(party),0) n FROM booking WHERE slot=? AND state='confirmed'", id))!.n as number
    const web = (k: number, party: number, at = s) => pub.book(t.env, { slot: at, name: 'Guest', secret: key(k), party }, ip + 1, t.now) as Promise<Row>, change = (k: number, party: number) => pub.party(t.env, { secret: key(k), party }, ip + 2, t.now) as Promise<Row>
    try {
      const first = await web(1, 2), id = (await t.db.one('SELECT id FROM booking WHERE slot=?', s))!.id as string; assert.deepEqual([first.party, first.room], [2, 3]); const more = await change(1, 4); assert.deepEqual([more.party, more.room, more.starts], [4, 1, first.starts]); assert.equal(await booked(s), 4); assert.equal((await change(1, 4)).party, 4, 'the same number again changes nothing'); assert.equal(await booked(s), 4)
      await web(2, 1); assert.equal(await code(change(2, 2)), 'PARTY_ROOM'); assert.equal((await change(1, 1)).room, 3); assert.equal(await booked(s), 2); assert.equal((await t.db.one('SELECT typeof(booked) x FROM slot WHERE id=?', s))!.x, 'integer'); for (const bad of [0, 5, 1.5]) assert.equal(await code(change(1, bad)), 'INPUT'); assert.equal(await code(pub.party(t.env, { secret: 'nobody'.repeat(8), party: 2 }, ip + 3, t.now)), 'BOOKING')
      const set = (party: number, who = 'care') => t.do(m, who, 'booking.party', { id, party })
      await set(3); assert.equal(await booked(s), 4); assert.equal(await code(set(3)), 'PARTY_SAME'); await t.do(m, 'manager', 'booking.make', { slot: s, name: 'One more' }); assert.equal(await code(set(4, 'adviser')), 'PARTY_ROOM'); assert.equal(await code(set(1, 'finance')), 'FORBIDDEN'); await hire(m, 'faraway', [['manager', t.w[m].warehouse]]); assert.equal(await code(set(1, 'faraway')), 'LOCATION'); await set(1, 'manager'); assert.equal(await booked(s), 3)
      // Two people act at once: whatever wins, a time never counts other than who is booked on it.
      await Promise.all([code(set(3)), code(change(1, 2)), code(pub.rebook(t.env, { secret: key(1), slot: other }, ip + 4, t.now)), code(t.do(m, 'manager', 'booking.move', { id, slot: other }))]); for (const x of [s, other]) assert.equal(await booked(x), await held(x), 'places and people agree')
      await pub.unbook(t.env, { secret: key(1) }); assert.equal(await code(change(1, 2)), 'VISIT_OVER'); assert.equal(await code(set(2)), 'BOOKING'); for (const x of [s, other]) assert.equal(await booked(x), await held(x))
      t.now += 9 * DAY + 3 * HOUR + 60000; assert.equal(await code(change(2, 1)), 'VISIT_OVER', 'it has begun')
    } finally { t.now = was }
  }
})
