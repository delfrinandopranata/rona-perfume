// The staff start page against the lists it leads to: same number, same store, same seller.
import { assert, check, hire } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { DAY } from '../../../platform/server/core.ts'

type M = 'ID' | 'MY'
const work = async (r: Rig, m: M, who: string) => new Map((await r.view(m, who, 'console')).work.map((x: Row) => [x.kind ? x.id + ':' + x.kind : x.id, x])) as Map<string, Row>
const n = (w: Map<string, Row>, id: string) => w.get(id)?.n ?? 0
/** A busy day: orders at each stage, a return at each stage, a count, a transfer, quarantined stock and a request to approve. */
async function busy(r: Rig, m: M) {
  const w = r.w[m], line = [{ sku: w.sku.S02, qty: 1 }], paid = async () => { const x = await r.web(m, line); await r.pay(m, x.o.id, x.q.total); return x.o.id as string }
  await r.web(m, line); await paid(); await paid(); const picked = await paid(); await r.pick(m, picked)
  const back = async (receive: boolean) => { const s = await r.sale(m, w.sku.S02), l = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id, lot = (await r.db.one('SELECT lot FROM hold WHERE order_id=?', s.id))!.lot, x = await r.do(m, 'cashier', 'rma.open', { order: s.id, line: l, qty: 1, reason: 'Unwanted', seal: 'sealed' }); if (receive) await r.do(m, 'warehouse', 'rma.receive', { id: x.id, lot, location: w.store, seal: 'sealed' }) }
  await back(false); await back(true); const at = (await r.view(m, 'manager', 'sheet', { location: w.store })).items[0].id; await r.do(m, 'cashier', 'count.submit', { location: w.store, lot: at, counted: 1 })
  await r.do(m, 'warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'NEW-1', ownership: 'own', unit_cost: 1000, expiry: '2028-01-01', good: 2, damaged: 0 }); return at
}
for (const m of ['ID', 'MY'] as M[]) check('R004.2', `${m}: every number on the start page is the length of the list behind it`, async r => {
  const lot = await busy(r, m)
  for (const who of ['warehouse', 'cashier', 'manager', 'safety', 'finance', 'adviser', 'owner']) {
    const w = await work(r, m, who), read = async (v: string) => r.view(m, who, v).catch(() => null) as Promise<Row | null>, bad: string[] = [], same = (id: string, list: number) => { if (w.has(id) && n(w, id) !== list) bad.push(`${id}: start page ${n(w, id)}, list ${list}`) }
    const d = await read('dispatch'); if (d) { const o = d.orders.filter((x: Row) => x.state === 'open' && ['paid', 'external'].includes(x.pay)); same('pick', o.filter((x: Row) => x.to_pick > 0).length); same('pack', o.filter((x: Row) => !x.to_pick && x.picked > 0 && x.fulfil !== 'pickup').length); same('held', d.orders.filter((x: Row) => x.state === 'held').length) }
    const b = await read('returns'); if (b) { same('rma', b.items.filter((x: Row) => x.state === 'requested').length); same('inspect', b.items.filter((x: Row) => x.state === 'received').length) }
    const l = await read('lots'); if (l) { same('lot', l.items.filter((x: Row) => x.state === 'quarantine').length); same('count', l.counts.length) }
    assert.deepEqual(bad, [], who)
  }
  const boss = await work(r, m, 'manager'); assert.equal(n(boss, 'count'), 1); assert.equal(n(await work(r, m, 'warehouse'), 'pick'), 2); assert.equal(n(boss, 'inspect'), 1); assert.equal(n(await work(r, m, 'cashier'), 'rma'), 1); assert(n(await work(r, m, 'safety'), 'lot') >= 1); assert(!(await work(r, m, 'cashier')).has('count'), 'the person who counted is not asked to approve')
  const other = m === 'ID' ? 'MY' : 'ID', fresh = await work(r, other, 'manager'); for (const id of ['pick', 'inspect', 'count']) assert.equal(n(fresh, id), 0, `${other} sees ${id} of ${m}`)
})
check('R006.3', 'staff of one store see the work of that store only, on the start page and in the list', async r => {
  await busy(r, 'ID'); await r.do('ID', 'manager', 'tester.open', { lot: r.w.ID.lot.S01, location: r.w.ID.store, check_days: 30 }); const second = r.w.ID.second!; await hire(r, 'ID', 'far', [['manager', second]]); await hire(r, 'ID', 'mixed', [['warehouse', second], ['cashier', r.w.ID.store]])
  const far = await work(r, 'ID', 'far'); for (const id of ['pick', 'pack', 'rma', 'inspect', 'count', 'refund']) assert.equal(n(far, id), 0, 'start page: ' + id); assert.equal(n(await work(r, 'ID', 'mixed'), 'pick'), 2, 'the cashier role still counts for the first store'); assert.equal(n(await work(r, 'ID', 'mixed'), 'inspect'), 0)
  assert.equal((await r.view('ID', 'far', 'dispatch')).orders.length, 0); assert.equal((await r.view('ID', 'far', 'returns')).items.length, 0); const l = await r.view('ID', 'far', 'lots'), floor = await r.view('ID', 'far', 'discovery'), tester = await r.db.all("SELECT id FROM tester WHERE entity=? AND state='open' AND location=?", r.w.ID.entity, r.w.ID.store); assert.deepEqual({ counts: l.counts.length, testers: floor.testers.filter((x: Row) => tester.some(y => y.id === x.id)).length }, { counts: 0, testers: 0 }, 'the lots page shows counts or testers of another store')
})
check('R004.2', 'lateness starts at the due time and not before', async r => {
  await busy(r, 'ID'); const due = (await r.db.one("SELECT due FROM rma WHERE state='requested'"))!.due as number, was = r.now, at = async (t: number) => { r.now = t; try { return (await work(r, 'ID', 'manager')).get('rma')!.late } finally { r.now = was } }; assert.equal(await at(due - 1000), 0); assert.equal(await at(due + 1000), 1); assert(due > was + DAY)
})
