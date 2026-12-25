// Two new doors: a buyer asks for a return with the order key, and a store looks up a sale it did not make by receipt number.
import { askReturn } from '../../../platform/server/public.ts'
import { assert, check, collected, hire, lookup, race, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
let ip = 0
const ask = (r: Rig, secret: string, x: Row = {}, from = '9.9.9.' + (ip++ % 250)) => askReturn(r.env, { secret, line: 0, qty: 1, reason: 'mind', seal: 'sealed', note: '', ...x }, from, r.now) as Promise<Row>
const buyer = (n: string) => ({ name: 'Buyer ' + n, contact: n.toLowerCase() + '@example.test', contact_kind: 'email' })
/** Everything that a request to return something must leave alone. */
const facts = async (r: Rig) => JSON.stringify(await Promise.all(['stock', 'movement', 'journal_line', 'tender', 'refund', 'rma', 'orders', 'order_line', 'points', 'benefit'].map(t => r.db.all(`SELECT * FROM ${t} ORDER BY 1,2,3`))))
const store2 = async (r: Rig, m: M) => { if (!r.w[m].second) { r.w[m].who.owner.stepUp = r.now + 300000; r.w[m].second = (await r.do(m, 'owner', 'location.save', { name: 'Second', kind: 'store', tz: 'Asia/Kuala_Lumpur' })).id }; return r.w[m].second! }

for (const m of ['ID', 'MY'] as M[]) {
  check('R089.1 R006.3', `${m}: a return request touches one buyer's order only and moves no goods or money`, async r => {
    const { sku } = r.w[m], a = await collected(r, m, [{ sku: sku.S02, qty: 2 }, { sku: sku.S01, qty: 1 }], buyer('Ayu')), b = await collected(r, m, [{ sku: sku.S02, qty: 1 }], buyer('Bima')), was = await facts(r)
    // The product named to the store is the one the buyer saw at that place in the order.
    const seen = (await lookup(r, a.secret)).lines as Row[], last = seen.length - 1; assert.deepEqual(await ask(r, a.secret, { line: last }), { state: 'open' })
    const d = JSON.parse((await r.db.one("SELECT data FROM doc WHERE kind='care' AND json_extract(data,'$.order')=?", a.o.id))!.data); assert(d.note.includes(seen[last].name) && d.note.includes(seen[last].ml + ' ml'), d.note)
    assert.equal(await facts(r), was); assert.deepEqual((await lookup(r, b.secret)).asks, [], 'the other buyer sees nothing of it')
    // Many at once leave one request.
    const x = await race(Array.from({ length: 6 }, () => ask(r, b.secret))); assert.equal(x.won.length, 1); assert(x.lost.every(c => c === 'RETURN_ASKED'), x.lost.join())
    for (const bad of [{ secret: 'x'.repeat(48) }, { secret: a.o.id }, { line: 9 }, { qty: 0 }, { qty: -1 }, { qty: 1.5 }, { order: b.o.id }, { location: r.w[m].store }]) assert.notEqual(await refusal(ask(r, a.secret, bad)), 'ACCEPTED', JSON.stringify(bad))
    assert.equal(await facts(r), was)
  })
  check('R006.3', `${m}: a return request is read by the selling store and by nobody else`, async r => {
    const second = await store2(r, m), o = m === 'ID' ? 'MY' : 'ID', a = await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 1 }], buyer('Ayu')); await ask(r, a.secret, { note: 'Marker-77' })
    await hire(r, m, 'near-care', [['care', r.w[m].store]]); await hire(r, m, 'far-care', [['care', second]]); await hire(r, m, 'far-boss', [['manager', second]])
    const has = async (mk: M, who: string) => JSON.stringify(await r.view(mk, who, 'docs', { kind: 'care' })).includes('Marker-77'); assert(await has(m, 'near-care')); assert(!await has(m, 'far-care')); assert(!await has(m, 'far-boss')); assert(!await has(o, 'care'))
    const id = (await r.db.one("SELECT id FROM doc WHERE kind='care' AND json_extract(data,'$.order')=?", a.o.id))!.id
    for (const [mk, who] of [[m, 'far-care'], [m, 'far-boss'], [o, 'care'], [m, 'cashier']] as [M, string][]) { assert.notEqual(await refusal(r.view(mk, who, 'doc', { id })), 'ACCEPTED', who); assert.notEqual(await refusal(r.do(mk, who, 'doc.move', { id, rev: 1, to: 'closed', reason: 'Not ours' })), 'ACCEPTED', who) }
  })
  check('R089.1', `${m}: units that already came back, or are on their way back, cannot be asked for again`, async r => {
    const a = await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 3 }]), line = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', a.o.id))!.id, lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', a.o.id))!.lot
    const x = await r.do(m, 'cashier', 'rma.open', { order: a.o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await r.do(m, 'warehouse', 'rma.receive', { id: x.id, lot, location: r.w[m].store, seal: 'sealed' })
    assert.equal(await refusal(ask(r, a.secret, { qty: 3 })), 'RETURN_NONE'); await ask(r, a.secret, { qty: 2 })
  })
  check('R055.2 R006.3', `${m}: the receipt search names no buyer, price or payment and stays inside one seller`, async r => {
    const second = await store2(r, m), o = m === 'ID' ? 'MY' : 'ID', a = await collected(r, m, [{ sku: r.w[m].sku.S02, qty: 2 }], buyer('Ayu')), number = (await r.db.one('SELECT number FROM orders WHERE id=?', a.o.id))!.number as string, open = await r.web(m, [{ sku: r.w[m].sku.S02, qty: 1 }]), was = await facts(r)
    await hire(r, m, 'far-till', [['cashier', second]]); await hire(r, m, 'far-boss', [['manager', second]]); const find = (n: string, who = 'far-till', mk: M = m) => r.view(mk, who, 'bringback', { number: n })
    for (const who of ['far-till', 'far-boss']) { const text = JSON.stringify(await find(number, who)); for (const s of ['Ayu', 'ayu@example', String(a.q.total), a.secret]) assert(!text.includes(s), who + ' sees ' + s); assert(!/"(net|unit|unit_cost|cost|total|customer|contact|tender|pay|value|email|phone)"/.test(text), text) }
    // Waiting for collection, unknown, of the other seller, or a part of a number: one and the same answer.
    const waiting = (await r.db.one('SELECT number FROM orders WHERE id=?', open.o.id))!.number, fail = (p: Promise<unknown>) => p.then(() => 'found', (e: any) => JSON.stringify([e.code, e.status, e.detail ?? null]))
    const said = new Set([await fail(find(waiting)), await fail(find('R-999999')), await fail(find(number.slice(0, 5))), await fail(find('%')), await fail(find(number + "' OR 1=1 --"))]); assert.equal(said.size, 1, [...said].join()); assert(!said.has('found'))
    const other = await fail(find(number, 'cashier', o)), theirs = await r.db.one('SELECT id FROM orders WHERE entity=? AND number=?', r.w[o].entity, number); if (!theirs) assert.equal(other, [...said][0]); else assert(!other.includes(a.o.id))
    for (const who of ['warehouse', 'marketing', 'buyer', 'finance', 'channels', 'safety']) assert.equal(await refusal(find(number, who)), 'FORBIDDEN', who)
    assert.equal(await facts(r), was); assert.notEqual(await refusal(r.view(m, 'far-till', 'order', { id: a.o.id })), 'ACCEPTED')
  })
}
for (const m of ['ID', 'MY'] as M[]) check('R089.1 R097.1', `${m}: part of an order comes back from a buyer who earned points on it, whatever the number of points`, async r => {
  const stuck: string[] = []; for (const qty of [2, 3, 7]) {
    const a = await collected(r, m, [{ sku: r.w[m].sku.S01, qty }], buyer('Ayu')), line = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', a.o.id))!.id, lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', a.o.id))!.lot, earned = (await r.db.one("SELECT delta FROM points WHERE ref=? AND kind='earned'", a.o.id))?.delta
    const x = await r.do(m, 'cashier', 'rma.open', { order: a.o.id, line, qty: 1, reason: 'Unwanted', seal: 'sealed' }), said = await refusal(r.do(m, 'warehouse', 'rma.receive', { id: x.id, lot, location: r.w[m].store, seal: 'sealed' })); if (said !== 'ACCEPTED') stuck.push(`1 of ${qty}, ${earned} points: ${said}`)
  }
  assert.deepEqual(stuck, []); assert.deepEqual(await r.db.all("SELECT delta FROM points WHERE typeof(delta)<>'integer'"), [])
})
check('R006.3', 'one person cannot walk through receipt numbers', async r => {
  const n = 40, codes: string[] = []; for (let i = 0; i < n; i++) codes.push(await refusal(r.view('ID', 'cashier', 'bringback', { number: 'R-' + String(i + 1).padStart(6, '0') }))); const stop = codes.findIndex(c => c !== 'NO_RETURN' && c !== 'ACCEPTED'); assert(stop > 0 && stop <= 30, codes.join())
  r.now += 16 * 60000; assert(['NO_RETURN', 'ACCEPTED'].includes(await refusal(r.view('ID', 'cashier', 'bringback', { number: 'R-000001' }))), 'the pause ends')
})
