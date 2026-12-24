// One store on a working day, for tests that ask who can see what happened there.
import type { Rig, Row } from './platform.ts'

type M = 'ID' | 'MY'
/** A busy day: orders at each stage, a return at each stage, a count, a transfer, quarantined stock and a request to approve. */
export async function busy(r: Rig, m: M) {
  const w = r.w[m], line = [{ sku: w.sku.S02, qty: 1 }], paid = async () => { const x = await r.web(m, line); await r.pay(m, x.o.id, x.q.total); return x.o.id as string }
  await r.web(m, line); await paid(); await paid(); const picked = await paid(); await r.pick(m, picked)
  const back = async (receive: boolean) => { const s = await r.sale(m, w.sku.S02), l = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id, lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', s.id))!.lot, x = await r.do(m, 'cashier', 'rma.open', { order: s.id, line: l, qty: 1, reason: 'Unwanted', seal: 'sealed' }); if (receive) await r.do(m, 'warehouse', 'rma.receive', { id: x.id, lot, location: w.store, seal: 'sealed' }) }
  await back(false); await back(true); const at = (await r.view(m, 'manager', 'sheet', { location: w.store })).items[0].id; await r.do(m, 'cashier', 'count.submit', { location: w.store, lot: at, counted: 1 })
  await r.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'NEW-1', ownership: 'own', unit_cost: 1000, expiry: '2028-01-01', good: 2, damaged: 0 }); return at
}
