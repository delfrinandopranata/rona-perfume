// The shop's product list may be ten minutes old. Whatever it still shows, a buyer must never get a recalled, held or sold out product, or pay a price nobody confirmed.
import { handle } from '../../../platform/server/index.ts'
import { assert, check, cookieFor, key, origin } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
let n = 0
/** One request to the Worker at the rig's own time. */
async function call(r: Rig, path: string, body?: Row, o: { cookie?: string; env?: any; now?: number } = {}) {
  const headers: Record<string, string> = { 'cf-connecting-ip': '3.3.3.' + (n++ % 250), ...(body ? { origin, 'x-rona': '1', 'content-type': 'application/json', 'idempotency-key': key() } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) }
  try { const res = await handle(new Request(origin + '/api/v1/' + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }), o.env ?? r.env, o.now ?? r.now); return { status: res.status, json: await res.json() as Row } } catch (e: any) { if (typeof e.status !== 'number') throw e; return { status: e.status as number, json: { code: e.code } as Row } }
}
const shop = async (r: Rig, m: M, o = {}) => (await call(r, 'shop/catalogue?market=' + m, undefined, o)).json, shown = (page: Row, sku: string) => page.items.find((x: Row) => x.id === sku) as Row | undefined
const quote = (r: Rig, m: M, sku: string, qty = 1) => call(r, 'shop/quote', { market: m, location: r.w[m].store, lines: [{ sku, qty }], fulfil: 'pickup' })
const buy = (r: Rig, q: Row, total = q.total) => call(r, 'shop/order', { quote: q.id, secret: crypto.randomUUID() + crypto.randomUUID(), total, lang: 2 })
const orders = async (r: Rig) => (await r.db.one('SELECT count(*) n FROM orders'))!.n as number

for (const m of ['ID', 'MY'] as M[]) {
  // The change is made past the web entry, so the stored list is not renewed. This is the oldest list a buyer can meet.
  const blocked: [string, (r: Rig) => Promise<unknown>][] = [
    ['recalled', r => r.do(m, 'safety', 'recall.open', { lot: r.w[m].lot.S01, reason: 'Loose cap' })],
    ['held', r => r.do(m, 'safety', 'switch.set', { scope: 'sku', target: r.w[m].sku.S01, state: 'held', reason: 'Label check' })],
    ['held for the website', r => r.do(m, 'safety', 'switch.set', { scope: 'channel', target: 'web', state: 'held', reason: 'Label check' })],
    ['held with its batch', r => r.do(m, 'safety', 'lot.hold', { id: r.w[m].lot.S01, reason: 'Label check' })]]
  for (const [what, change] of blocked) check('R002.2', `${m}: a product ${what} after the list was stored cannot be ordered`, async r => {
    const sku = r.w[m].sku.S01; assert(shown(await shop(r, m), sku)); const early = await quote(r, m, sku); assert.equal(early.status, 200, JSON.stringify(early.json)); const was = await orders(r)
    await change(r); assert(shown(await shop(r, m), sku), 'the old list still shows it, or this proves nothing'); assert.notEqual((await quote(r, m, sku)).status, 200, 'a new quote'); const late = await buy(r, early.json); assert.notEqual(late.status, 200, 'an order on a quote from before'); assert.equal(await orders(r), was); await r.balanced()
  })
  check('R049.2', `${m}: a new price is shown before it is paid`, async r => {
    const sku = r.w[m].sku.S01, old = shown(await shop(r, m), sku)!.price as number, early = await quote(r, m, sku); assert.equal(early.json.total, old)
    r.now += 1000; await r.do(m, 'finance', 'price.set', { sku, channel: 'web', amount: old * 2, reason: 'New price' }); assert.equal(shown(await shop(r, m), sku)!.price, old); const q = await quote(r, m, sku); assert.equal(q.json.total, old * 2)
    assert.equal((await buy(r, early.json)).json.code, 'PRICE_CHANGED'); assert.equal((await buy(r, q.json, old)).json.code, 'PRICE_CHANGED'); const o = await buy(r, q.json); assert.equal(o.status, 200, JSON.stringify(o.json)); assert.equal((await r.db.one('SELECT total FROM orders WHERE id=?', o.json.id))!.total, old * 2)
  })
  check('R050.1', `${m}: the last bottle on an old list is sold once`, async r => {
    const w = r.w[m], sku = w.sku.S01; const free = (await r.db.one("SELECT sum(s.qty) n FROM stock s WHERE s.lot=? AND s.location=? AND s.bucket='available'", w.lot.S01, w.store))!.n; await shop(r, m); if (free > 1) await r.do(m, 'warehouse', 'stock.move', { lot: w.lot.S01, location: w.store, from: 'available', to: 'damaged', qty: free - 1, reason: 'Water damage' })
    const two = [await quote(r, m, sku), await quote(r, m, sku)]; assert.deepEqual(two.map(x => x.status), [200, 200], JSON.stringify(two)); const out = await Promise.all(two.map(q => buy(r, q.json))); assert.equal(out.filter(x => x.status === 200).length, 1, JSON.stringify(out)); assert.notEqual(shown(await shop(r, m), sku)!.stock.find((x: Row) => x.store === w.store)?.level, 'none', 'the list is old'); assert.notEqual((await quote(r, m, sku)).status, 200); await r.balanced()
  })
  check('R002.1', `${m}: a stop made by staff leaves the list at once, also while a visitor is loading it`, async r => {
    const sku = r.w[m].sku.S01, cookie = await cookieFor(r, m, 'safety', true), set = (state: string, now = r.now) => call(r, 'staff/do/switch.set', { scope: 'sku', target: sku, state, reason: 'Label check' }, { cookie, now })
    /** A database that lets something happen just before the finished list is stored. */
    const between = (then: () => Promise<unknown>) => { let last = '', once = true; const DB = r.env.DB as any; return { ...r.env, DB: { prepare: (sql: string) => { last = sql; return DB.prepare(sql) }, batch: async (x: unknown[]) => { if (once && last.startsWith('INSERT INTO shop_page')) { once = false; await then() } return DB.batch(x) }, exec: (s: string) => DB.exec(s) } } }
    await r.db.batch([r.db.q('DELETE FROM shop_page')]); assert(shown(await shop(r, m), sku)); r.now += 1000; const held = await set('held'); assert.equal(held.status, 200, JSON.stringify(held.json)); assert.equal(shown(await shop(r, m), sku), undefined, 'the next visitor')
    const bad: string[] = []; for (const [state, sql] of [['with no list stored', 'DELETE FROM shop_page'], ['just after another change', "UPDATE shop_page SET body='',at=at-1000"], ['with an expired list stored', 'UPDATE shop_page SET at=at-700000']] as const) {
      await r.db.batch([r.db.q("DELETE FROM launch_switch WHERE target=?", sku)]).catch(() => r.db.batch([r.db.q("INSERT INTO launch_switch(entity,scope,target,channel,state,starts,reason,owner,evidence) VALUES(?,'sku',?,'*','open',?,'x','x','x')", r.w[m].entity, sku, r.now)])); await r.db.batch([r.db.q('DELETE FROM shop_page')]); await shop(r, m); await r.db.batch([r.db.q(sql)])
      let went = 0; await shop(r, m, { env: between(async () => { went = (await set('held', r.now + 500)).status }) }); assert.equal(went, 200, 'the stop was made in between'); r.now += 1000; if (shown(await shop(r, m), sku)) bad.push(state); r.now += 1000
    }
    assert.deepEqual(bad, [], 'a stopped product stays on the list for ten minutes')
  })
}
