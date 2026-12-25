// Checkout shows carriers from the product list before the first price. Whatever a buyer picks there, a parcel the carrier may not take is never sold.
import { handle } from '../../../platform/server/index.ts'
import { assert, check, cookieFor, key, lane, origin } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
let n = 0
async function call(r: Rig, path: string, body?: Row, cookie = '') {
  const headers: Record<string, string> = { 'cf-connecting-ip': '5.5.5.' + (n++ % 250), ...(body ? { origin, 'x-rona': '1', 'content-type': 'application/json', 'idempotency-key': key() } : {}), ...(cookie ? { cookie } : {}) }
  try { const x = await handle(new Request(origin + '/api/v1/' + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) }), r.env, r.now); return { status: x.status, json: await x.json() as Row } } catch (e: any) { if (typeof e.status !== 'number') throw e; return { status: e.status as number, json: { code: e.code } as Row } }
}
for (const m of ['ID', 'MY'] as M[]) {
  const list = async (r: Rig) => (await call(r, 'shop/catalogue?market=' + m)).json.lanes as Row[], quote = (r: Rig, id: string | undefined, sku: string, qty = 1) => call(r, 'shop/quote', { market: m, location: r.w[m].store, lines: [{ sku, qty }], fulfil: 'delivery', ...(id ? { lane: id } : {}) })
  check('R061.1 R051.1', `${m}: a carrier is sold only for bags it may carry`, async r => {
    const { sku } = r.w[m], o = m === 'ID' ? 'MY' : 'ID', ok = await lane(r, m), tiny = await lane(r, m, { max_ml: 10 }), single = await lane(r, m, { max_units: 1 }), theirs = await lane(r, o), unready = (await r.do(m, 'warehouse', 'doc.save', { kind: 'lane', subject: 'draft', data: { carrier: 'Draft', service: 'Air', direction: 'outward', mode: 'air', from: 'A', to: 'B', max_ml: 100, max_units: 5, fee: 1, classification: 'x', contract: 'x', accepted: true, promise_days: 2, expires: '2027-06-01' } })).id, refusedLane = await lane(r, m, { accepted: false }).catch(() => ''), inward = await lane(r, m, { direction: 'inward' }).catch(() => '')
    const seen = await list(r), ids = seen.map(l => l.id); assert.deepEqual([...ids].sort(), [ok, tiny, single].sort(), 'only approved, accepted, outward carriers of this country'); assert.deepEqual(Object.keys(seen[0]).sort(), ['carrier', 'days', 'fee', 'id', 'max_ml', 'max_units', 'service'], 'no contract or classification')
    for (const [name, id, qty] of [['too large a bottle', tiny, 1], ['too many units', single, 2], ['of the other country', theirs, 1], ['not approved', unready, 1], ['not accepted', refusedLane, 1], ['for returns only', inward, 1], ['made up', 'dc_nothing', 1], ['none', undefined, 1]] as const) { if (id === '') continue; const x = await quote(r, id, sku.S02, qty); assert.equal(x.json.code, 'NO_DELIVERY', name + ' ' + JSON.stringify(x)); assert.equal(x.json.detail?.offer ?? 'pickup', 'pickup') }
    const good = await quote(r, ok, sku.S02, 2); assert.equal(good.status, 200, JSON.stringify(good.json)); assert.deepEqual(good.json.options.lanes.map((l: Row) => l.id), [ok]); assert.equal(good.json.fee, seen.find(l => l.id === ok)!.fee)
  })
  check('R061.1 R002.1', `${m}: a carrier that staff stop is off the list at once and cannot be ordered on an earlier price`, async r => {
    const id = await lane(r, m); assert((await list(r)).some(l => l.id === id)); const q = await quote(r, id, r.w[m].sku.S02); assert.equal(q.status, 200); const d = (await r.db.one('SELECT rev FROM doc WHERE id=?', id))!, to = ['retired', 'withdrawn', 'expired', 'rejected', 'draft']
    r.now = Date.now(); const cookie = await cookieFor(r, m, 'safety', true); let done = ''; for (const s of to) { const x = await call(r, 'staff/do/doc.move', { id, rev: d.rev, to: s, reason: 'Contract ended' }, cookie); if (x.status === 200) { done = s; break } } assert(done, 'no way to stop a carrier'); assert(!(await list(r)).some(l => l.id === id), 'still on the list'); assert.equal((await quote(r, id, r.w[m].sku.S02)).json.code, 'NO_DELIVERY')
    await r.db.batch([r.db.q('UPDATE quote SET expires=? WHERE id=?', r.now + 60000, q.json.id)]); const o = await call(r, 'shop/order', { quote: q.json.id, secret: 'c'.repeat(48), total: q.json.total, lang: 2, address: 'Example lane 9, Example town' }); assert.equal(o.json.code, 'NO_DELIVERY', JSON.stringify(o)); assert.equal((await r.db.one('SELECT count(*) n FROM orders WHERE entity=?', r.w[m].entity))!.n, 0)
  })
}
