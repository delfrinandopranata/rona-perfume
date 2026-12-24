// A stand-in seller account for the tests that need a marketplace to answer.
import { transports, Timeout } from '../../../platform/server/adapters.ts'
import type { ExtOrder } from '../../../platform/server/adapters.ts'
import { DAY } from '../../../platform/server/core.ts'
import type { Rig, Row } from './platform.ts'

/** A stand-in seller account. Its state lives in this test only and it never leaves the process. */
export function fake(o: Row = {}) { const v: Row = { shop: 'alpha', market: 'ID', stock: {} as Row, writes: 0, orders: [] as ExtOrder[], ...o }
  return Object.assign(v, { api: { verify: async () => ({ shop: v.shop, market: v.market, expires: v.expires, operations: ['order_read', 'stock'] }), page: async () => ({ orders: v.orders, cursor: 'c', more: false }), getOrder: async (_c: string, e: string) => v.orders.find((x: ExtOrder) => x.ext === e), publishAllocation: async (_c: string, item: string, _v: string, qty: number) => { v.writes++; if (v.applies !== false) v.stock[item] = qty; if (v.fail?.(item)) throw new Timeout(); return { receipt: 'r' } }, readAllocation: async (_c: string, item: string) => v.stock[item] ?? 0, verifyEvent: async (_c: string, raw: string, h: Headers) => h.get('x-sign') === 'good' ? JSON.parse(raw) : null } as any }) }
export async function live(r: Rig, route: string, f: Row, m: 'ID' | 'MY' = 'ID') {
  const provider = route.startsWith('tokopedia') || route.startsWith('tiktok') ? 'tiktok' : route.split('-')[0], id = r.w[m].conn[route]; f.expires ??= r.now + 90 * DAY; transports[provider] = f.api
  if (!(await r.db.one("SELECT 1 FROM doc WHERE kind='contract' AND subject=? AND entity=?", provider, r.w[m].entity))) await r.approve(m, 'channels', 'owner', 'contract', provider, { provider, market: m, integration: 'own_seller', document: 'Synthetic', version: '1', captured: '2026-12-01', operations: ['order_read', 'stock'], expires: '2027-06-01' })
  await r.do(m, 'channels', 'connection.test', { id }); for (const to of ['read', 'shadow']) await r.do(m, 'channels', 'connection.mode', { id, to, ops: ['order_read'], reason: 'x' }); await r.dual(m, 'channels', 'owner', 'connection.mode', { id, to: 'limited', ops: ['order_read', 'stock'], reason: 'x' })
}
export const off = () => { for (const k of Object.keys(transports)) delete transports[k] }
