// Shared start for the marketplace tests: a seeded copy per file and a pretend vendor. Vendor answers are made up.
import { after, before } from 'node:test'
import { open, iso, T0 } from './rig.ts'
import type { Rig } from './rig.ts'
import { Timeout, transports } from '../server/adapters.ts'
import type { ExtLine, ExtOrder, VendorTransport } from '../server/adapters.ts'
import { applyImport } from '../server/commands/channels.ts'
import { net } from '../server/vendors/shared.ts'
import { Fail } from '../server/core.ts'
import type { Row } from '../server/core.ts'

type M = 'ID' | 'MY'
export let t: Rig; export const real = { ...transports }, wire = net.fetch
before(async () => { t = await open() }); after(async () => { Object.assign(transports, real); net.fetch = wire; await t.close() })
export const fresh = async () => { await t.close(); Object.assign(transports, real); net.fetch = wire; t = await open() }
export const csv = (rows: string[]) => ['route,shop,order,line,listing,units,unit_amount,currency,variation,pickup_point,attribution,revision,status,deadline', ...rows].join('\n') + '\n'
export const load = async (m: M, route: string, rows: string[]) => { const b = await t.do(m, 'channels', 'import.stage', { connection: t.w[m].conn[route], csv: csv(rows) }); if (b.repeat) return b; for (;;) { const r = await applyImport(t.env, t.w[m].who.channels, b.id, t.now); if (!r.remaining) return { ...b, outcomes: Object.fromEntries((r.outcomes as Row[]).map(o => [o.outcome, o.n])) } } }
export const conn = (m: M, route: string) => t.db.one('SELECT * FROM connection WHERE id=?', t.w[m].conn[route]) as Promise<Row>
export const line = (n: string, o: Partial<ExtLine> = {}): ExtLine => ({ line: n, item: 'I1', variation: '', units: 1, amount: 389000, revision: 1, status: 'new', pickup: '', attribution: 'unknown', deadline: null, ...o })
/** A pretend vendor with its own state. */
export function vendor(route: string, shop: string, market: M) {
  const v = { orders: [] as ExtOrder[], stock: 0, writes: 0, fail: '' as '' | 'before' | 'after' }
  const f: VendorTransport = { verify: async () => ({ shop, market, expires: T0 + 30 * 86400000, operations: ['order_read', 'stock', 'statement'] }), page: async () => ({ orders: v.orders, cursor: 'c1', more: false }), getOrder: async (_c, ext) => { const o = v.orders.find(x => x.ext === ext); if (!o) throw new Fail('ORDER_NOT_FOUND', 404); return o }, publishAllocation: async (_c, _i, _v, q) => { if (v.fail === 'before') throw new Timeout('x'); v.stock = q; v.writes++; if (v.fail === 'after') throw new Timeout('x'); return { receipt: 'r' } }, readAllocation: async () => v.stock }
  transports[route] = f; return v
}
export async function live(m: M, route: string, to = 'limited', provider = route.split('-')[0], extra: string[] = []) {
  const id = t.w[m].conn[route], ops = ['order_read', 'stock', 'statement']
  await t.approve(m, 'channels', 'owner', 'contract', provider, { provider, market: m, integration: 'own_seller', document: 'Test contract', version: '1', captured: iso(t.now), operations: [...ops, ...extra], expires: iso(t.now + 90 * 86400000) })
  await t.do(m, 'channels', 'connection.test', { id })
  await t.do(m, 'channels', 'connection.mode', { id, to: 'read', ops: ['order_read'], reason: 'Test' }); await t.do(m, 'channels', 'connection.mode', { id, to: 'shadow', ops: ['order_read'], reason: 'Test' })
  if (to === 'limited') await t.dual(m, 'channels', 'owner', 'connection.mode', { id, to, ops: [...ops, ...extra], reason: 'Test' }); t.now += 16 * 60000; return id
}
