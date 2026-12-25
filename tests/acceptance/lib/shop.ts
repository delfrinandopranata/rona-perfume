// A stand-in shop with one packed order, for tests of packing, labels, returns and access.
import { assert, load } from './platform.ts'
import type { Rig, Row } from './platform.ts'
import { fake } from './vendor.ts'
import { transports, Timeout } from '../../../platform/server/adapters.ts'
import { DAY } from '../../../platform/server/core.ts'

type M = 'ID' | 'MY'
const basic = ['order_read', 'stock', 'pack', 'label', 'return'], cur = { ID: 'IDR', MY: 'MYR' }
export const pdf = Buffer.from('%PDF-1.4 Jalan Rahasia 9').toString('base64')
/** A packed marketplace order on a connection that may pack. */
export async function shop(r: Rig, m: M, qty = 2, more: string[] = []) {
  const ops = [...basic, ...more], route = 'lazada-' + m.toLowerCase(), v = fake({ market: m, shop: m === 'ID' ? 'alpha' : 'beta' }) as Row, id = r.w[m].conn[route]; Object.assign(v, { expires: r.now + 90 * DAY, pack: { id: 'PK', state: 'open', tracking: '' }, arranged: 0, labels: 0, returns: [] as Row[] }); transports.lazada = v.api
  const verify = v.api.verify; Object.assign(v.api, { verify: async () => ({ ...await verify(), operations: ops }), parcel: async () => ({ ...v.pack }), ways: async () => [{ id: 'w1', kind: 'pickup', place: '', from: null, to: null }], arrange: async () => { v.arranged++; Object.assign(v.pack, { state: 'arranged', tracking: 'TRK-1' }); if (v.lost) throw new Timeout('x') }, offer: async () => ({ title: 'Synthetic', price: 388000, locked: false }), ready: async () => { v.pack.state = 'ready' }, label: async () => { v.labels++; return { pdf } }, returns: async () => ({ returns: v.returns, cursor: 'c', more: false }) })
  await r.approve(m, 'channels', 'owner', 'contract', 'lazada', { provider: 'lazada', market: m, integration: 'own_seller', document: 'Synthetic', version: '1', captured: '2026-12-01', operations: ops, expires: '2027-06-01' }); await r.do(m, 'channels', 'connection.test', { id })
  for (const to of ['read', 'shadow']) await r.do(m, 'channels', 'connection.mode', { id, to, ops: ['order_read'], reason: 'Synthetic' }); await r.dual(m, 'channels', 'owner', 'connection.mode', { id, to: 'limited', ops, reason: 'Synthetic' })
  const b = await load(r, m, route, [`${route},${v.shop},L1,1,${m === 'ID' ? 'I2' : 'M2'},${qty},${m === 'ID' ? 389000 : 15900},${cur[m]}`]); assert(b.rows.every((x: Row) => x.outcome === 'accepted'), JSON.stringify(b.rows)); const o = (await r.db.one("SELECT order_id FROM ext_line WHERE ext_order='L1'"))!.order_id as string; await r.pick(m, o)
  const holds = (await r.db.all('SELECT id FROM hold WHERE order_id=?', o)).map((h: Row) => h.id), parcel = (await r.do(m, 'warehouse', 'parcel.pack', { order: o, holds })).id as string
  return { v, id, o, parcel, send: (step = 'arrange') => r.do(m, 'warehouse', 'shipment.send', { parcel, step, way: 'w1' }), at: async () => (await r.db.one('SELECT * FROM parcel WHERE id=?', parcel))! }
}
