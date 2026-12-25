// The shop's product list is refreshed in part. Whatever happens, a visitor sees what a list read in full would show.
import { handle } from '../../../platform/server/index.ts'
import * as pub from '../../../platform/server/public.ts'
import { sweep } from '../../../platform/server/jobs.ts'
import { DAY } from '../../../platform/server/core.ts'
import { assert, check, collected, cookieFor, key, origin } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const LATER = 600001
/** The shop as a visitor sees it, and staff work through the real entry point, because that is what withdraws a kept list. */
async function shop(r: Rig, m: M) {
  r.now = Date.now(); const cookies: Record<string, string> = {}, far = async () => { await r.db.batch([r.db.q('UPDATE session SET expires=?,step_up=?', r.now + DAY, r.now + DAY)]) }
  const list = async () => JSON.parse(await (await handle(new Request(`${origin}/api/v1/shop/catalogue?market=${m}`), r.env, r.now)).text()) as Row, built = async () => JSON.parse((await r.db.one('SELECT built FROM shop_page WHERE market=?', m))?.built || '{"full":0}') as Row
  const plain = (l: Row) => ({ ...l, at: 0, items: (l.items as Row[]).map(x => ({ ...x, stock: [...x.stock].sort((a: Row, b: Row) => a.store < b.store ? -1 : 1) })) })
  const staff = async (who: string, op: string, input: Row) => { cookies[who] ??= await cookieFor(r, m, who, true); await far(); const res = await handle(new Request(`${origin}/api/v1/staff/do/${op}`, { method: 'POST', headers: { origin, 'x-rona': '1', 'content-type': 'application/json', cookie: cookies[who], 'idempotency-key': key() }, body: JSON.stringify(input) }), r.env, r.now), x = JSON.parse(await res.text()) as Row; assert.equal(res.status, 200, `${op}: ${JSON.stringify(x)}`); return x }
  /** Ten minutes on: the visitor's list against one read in full. `part` tells whether only the moved products were read. */
  const same = async (what: string, wait = LATER) => { r.now += wait; const l = await list(), full = await pub.catalogue(r.env, m, r.now); assert.deepEqual(plain(l), plain(full), what); return { l, part: (await built()).full < r.now, item: (sku: string) => (l.items as Row[]).find(x => x.id === sku), level: (sku: string, store = r.w[m].store) => (l.items as Row[]).find(x => x.id === sku)?.stock.find((s: Row) => s.store === store)?.level as string | undefined } }
  const start = async () => { await r.db.batch([r.db.q('DELETE FROM shop_page')]); await list() }; await start(); return { list, built, staff, same, start }
}
const leave = async (r: Rig, m: M, sku: string, n: number) => { const w = r.w[m], rows = await r.db.all("SELECT s.lot,s.qty FROM stock s JOIN lot l ON l.id=s.lot WHERE l.sku=? AND s.location=? AND s.bucket='available' AND s.qty>0", sku, w.store); let keep = n; for (const s of rows) { const k = Math.min(keep, s.qty); keep -= k; if (s.qty > k) await r.do(m, 'warehouse', 'stock.move', { lot: s.lot, location: w.store, from: 'available', to: 'damaged', qty: s.qty - k, reason: 'Water' }) } }

for (const m of ['ID', 'MY'] as M[]) {
  check('R048.1 R050.1', `${m}: the refreshed list follows a sale, an order, its end and a return`, async r => {
    const w = r.w[m], sku = w.sku.S01, s = await shop(r, m); assert((await s.same('nothing moved')).part); await leave(r, m, sku, 2); let x = await s.same('two left'); assert(x.part); assert.equal(x.level(sku), 'low')
    await r.sale(m, sku); x = await s.same('one sold'); assert(x.part); const done = await collected(r, m, [{ sku, qty: 1 }]); x = await s.same('the last one collected'); assert.equal(x.level(sku), 'none')
    const order = await r.db.one('SELECT id FROM order_line WHERE order_id=?', done.o.id), back = await r.do(m, 'manager', 'rma.open', { order: done.o.id, line: order!.id, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await r.do(m, 'manager', 'rma.receive', { id: back.id, lot: w.lot.S01, location: w.store, seal: 'sealed' }); x = await s.same('back, not checked'); assert.equal(x.level(sku), 'none')
    await r.do(m, 'manager', 'rma.close', { id: back.id, disposition: 'restock', location: w.store, reason: 'Sealed' }); x = await s.same('back on the shelf'); assert.equal(x.level(sku), 'low')
    await r.web(m, [{ sku, qty: 1 }]); x = await s.same('ordered, not paid'); assert.equal(x.level(sku), 'none'); r.now += 5 * DAY; await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + DAY)]); await s.start(); await sweep(r.env, r.now); x = await s.same('the order ran out'); assert.equal(x.level(sku), 'low')
  })
  check('R048.1 R041.1', `${m}: a recall, a hold, a new price and a closed product reach the list at once`, async r => {
    const w = r.w[m], s = await shop(r, m), now = async (what: string) => { await new Promise(ok => setTimeout(ok, 60)); return s.same(what, Date.now() - r.now) }; let x = await now('start'); const was = x.item(w.sku.S02)!.price; assert.equal(x.level(w.sku.S01) !== 'none', true)
    await s.staff('finance', 'price.set', { sku: w.sku.S02, amount: was + 1000, reason: 'New' }); x = await now('a new price'); assert.equal(x.item(w.sku.S02)!.price, was + 1000)
    await s.staff('safety', 'recall.open', { lot: w.lot.S01, reason: 'Leak' }); x = await now('a recall'); assert.notEqual(x.level(w.sku.S01), 'ready'); await s.staff('safety', 'switch.set', { scope: 'sku', target: w.sku.S02, state: 'held', reason: 'Label' }); x = await now('a hold'); assert(!x.item(w.sku.S02)); await s.staff('safety', 'lot.hold', { id: w.lot.P01, reason: 'Check' }); x = await now('a held batch'); assert.notEqual(x.level(w.sku.P01), 'ready')
    // Later the partly refreshed list keeps all of it.
    await r.sale(m, w.sku.S03).catch(() => 0); x = await s.same('after another sale'); assert(!x.item(w.sku.S02)); assert.notEqual(x.level(w.sku.S01), 'ready')
  })
  check('R041.1 R029.1', `${m}: a price that starts or ends and an approval that runs out show on the next refresh`, async r => {
    const w = r.w[m], s = await shop(r, m), price = (await s.list()).items.find((i: Row) => i.id === w.sku.S02).price as number, soon = r.now + 25 * 60000
    await s.staff('finance', 'price.set', { sku: w.sku.S02, amount: price + 500, starts: soon, ends: soon + 15 * 60000, reason: 'Short offer' }); await r.db.batch([r.db.q("UPDATE doc SET expires=? WHERE entity=? AND subject=? AND kind=?", soon, w.entity, w.sku.S01, 'dossier.' + m)]); await s.start()
    let x = await s.same('before'); assert.equal(x.item(w.sku.S02)!.price, price); assert(x.item(w.sku.S01)); await r.sale(m, w.sku.S01); x = await s.same('still before, after a sale'); assert(x.part); assert(x.item(w.sku.S01)); x = await s.same('started'); assert.equal(x.item(w.sku.S02)!.price, price + 500); assert(!x.item(w.sku.S01), 'its approval has run out'); x = await s.same('ended', 15 * 60000); assert.equal(x.item(w.sku.S02)!.price, price)
  })
  check('R035.3 R048.1', `${m}: a batch that comes near its date leaves the list, also one that reached the store after the list was made`, async r => {
    // The bottle is with a buyer when the list is read in full. The database compares the date with the real clock, so this test waits for real, and past the next whole second, because that clock counts whole seconds.
    const w = r.w[m], sku = w.sku.S01, ends = 9000, s = await shop(r, m); await leave(r, m, sku, 1); const o = await collected(r, m, [{ sku, qty: 1 }]), line = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', o.o.id))!.id; await s.start(); assert.equal((await s.same('none')).level(sku), 'none')
    const lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', o.o.id))!.lot; await r.db.batch([r.db.q('UPDATE lot SET expiry=? WHERE id=?', Date.now() + 30 * DAY + ends, lot)]); const back = await r.do(m, 'manager', 'rma.open', { order: o.o.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await r.do(m, 'manager', 'rma.receive', { id: back.id, lot, location: w.store, seal: 'sealed' }); await r.do(m, 'manager', 'rma.close', { id: back.id, disposition: 'restock', location: w.store, reason: 'Sealed' })
    let x = await s.same('back in the store'); assert(x.part); assert.equal(x.level(sku), 'low'); await new Promise(ok => setTimeout(ok, ends + 1500)); x = await s.same('too near its date'); assert(!['low', 'ready'].includes(x.level(sku) ?? 'none'))
  })
  check('R048.1 R050.1', `${m}: a visitor who reads while a bottle is sold gets it right on the next refresh`, async r => {
    const w = r.w[m], sku = w.sku.S01, s = await shop(r, m); await leave(r, m, sku, 1); await s.same('one left'); r.now += LATER
    // The sale lands after the visitor's request has read the stock and before it stores the list.
    let sold = false; const raw = r.env.DB as any, env = { ...r.env, DB: new Proxy(raw, { get: (o, k) => k === 'batch' ? async (l: any[]) => { if (!sold) { sold = true; await r.sale(m, sku) } return o.batch(l) } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] }) } as Rig['env']; await r.do(m, 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Water' })
    await handle(new Request(`${origin}/api/v1/shop/catalogue?market=${m}`), env, r.now); assert(sold); const x = await s.same('the next refresh'); assert.equal(x.level(sku), 'none')
  })
}
