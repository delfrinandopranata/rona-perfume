// Every staff read, opened by someone who works in one store. Nothing that belongs to another store or seller may be in the answer.
import { views } from '../../../platform/server/views.ts'
import { roles } from '../../../platform/server/bus.ts'
import type { Role } from '../../../platform/server/bus.ts'
import { DAY } from '../../../platform/server/core.ts'
import { busy } from '../lib/busy.ts'
import { assert, base, check, hire, load } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

/** Fill the first store with one of everything that belongs to a store. */
async function fill(r: Rig) {
  const m = 'ID', w = r.w.ID, { sku, lot, store } = w; await busy(r, m)
  await r.do(m, 'manager', 'tester.open', { lot: lot.S01, location: store, check_days: 30 })
  const slot = await r.do(m, 'manager', 'slot.save', { location: store, service: 'consultation', starts: r.now + DAY, langs: '0', operator: w.who.adviser.staff, capacity: 2 })
  const account = await r.approve(m, 'buyer', 'finance', 'trade_account', 'acc', { legal_name: 'Fictional Trade', territories: ['ID'], rights: 'x', credit_limit: 99000000, contact: 'x', expires: '2027-01-15' })
  const quote = await r.approve(m, 'buyer', 'finance', 'trade_quote', 'q', { account, location: store, lines: [`${sku.S01}|10|300000`], min_units: 5, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-10' })
  await r.do(m, 'manager', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'x' }); await r.do(m, 'manager', 'trade.reserve', { quote, keep_days: 9, recipients: [{ address: 'Jalan Contoh 1, Kota', sku: sku.S01, qty: 1 }] })
  await r.do(m, 'care', 'doc.save', { kind: 'care', data: { topic: 'Late parcel', location: store, note: 'Call back', due: '2026-12-20' } })
  await load(r, m, 'shopee-id', ['shopee-id,alpha,EXT-77,1,I1,1,389000,IDR'], base)
  await r.do(m, 'safety', 'recall.open', { lot: lot.S02, reason: 'Loose cap' }); return { slot, quote }
}
/** Marks of the rows of every other store: ids, and the numbers people read. */
async function marks(r: Rig, entity: string, own: string) {
  const out = new Map<string, string>(), put = (kind: string, rows: Row[]) => rows.forEach(x => Object.values(x).forEach(v => typeof v === 'string' && v.length > 5 && out.set(v, kind))), by = (sql: string) => r.db.all(sql, entity, own)
  put('order', await by('SELECT id,number FROM orders WHERE entity=? AND location<>?')); for (const t of ['rma', 'parcel', 'tender', 'refund', 'hold']) put(t, await by(`SELECT t.id FROM ${t} t JOIN orders o ON o.id=t.order_id WHERE o.entity=? AND o.location<>?`))
  for (const t of ['shift', 'stock_count', 'tester', 'slot', 'trade_parcel']) put(t, await by(`SELECT id FROM ${t} WHERE entity=? AND location<>?`)); put('quote or care request', await by("SELECT id FROM doc WHERE entity=? AND kind IN ('trade_quote','care') AND json_extract(data,'$.location')<>?")); return out
}
const texts = function* (v: unknown): Generator<string> { if (typeof v === 'string') { yield v; if (/^[[{]/.test(v)) try { yield* texts(JSON.parse(v)) } catch { /* plain text */ } } else if (v && typeof v === 'object') for (const x of Object.values(v)) yield* texts(x) }
/** Open every read a role has, with every argument that names something of the first store. */
async function sweep(r: Rig, who: string, m: 'ID' | 'MY', marked: Map<string, string>, args: Record<string, Row[]>) {
  const seen = new Set<string>(); r.w[m].who[who].stepUp = r.now + 300000
  for (const name of Object.keys(views)) for (const p of args[name] ?? [{}]) {
    let x: unknown; try { x = await r.view(m, who, name, p) } catch (e: any) { if (!e.code) throw e; continue }
    for (const s of texts(x)) { const kind = marked.get(s.replace(/^(trade|sale|order|refund|rma|return):/, '')); if (kind) seen.add(`${name}${p.table ? '/' + p.table : ''}: ${kind}`) }
  }
  return [...seen].sort()
}
async function asks(r: Rig, m: 'ID' | 'MY'): Promise<Record<string, Row[]>> {
  const e = r.w[m].entity, store = r.w[m].store, one = async (sql: string) => (await r.db.all(sql, e)).map(x => ({ id: x.id })), lots = await one('SELECT id FROM lot WHERE entity=?')
  return { orders: [{}, ...(await r.db.all('SELECT number FROM orders WHERE entity=?', e)).map(x => ({ q: x.number }))], catalogue: [{}, { q: 'S0' }], export: [{ table: 'orders' }, { table: 'journal' }], order: await one('SELECT id FROM orders WHERE entity=?'), lot: lots, trace: lots.map(x => ({ lot: x.id })), recall: await one('SELECT id FROM recall WHERE entity=?'), sheet: [{ location: store }], batch: await one('SELECT id FROM import_batch WHERE entity=?'), shoporders: [{}], held: [{}], docs: ['trade_quote', 'trade_account', 'care', 'issue', 'shopreturn'].map(kind => ({ kind })), doc: await one("SELECT id FROM doc WHERE entity=? AND kind IN ('trade_quote','care')"), customer: await one('SELECT id FROM customer WHERE entity=?'), ledger: ['inventory', 'cash', 'deposits'].map(account => ({ account })), sku: (await one('SELECT id FROM sku WHERE entity=?')).slice(0, 3), 'report.lines': [{}, { channel: 'trade' }] }
}
/** Reads that follow a batch through the whole company. A recall needs them, so the roles that run one may see every store. */
const chain: Record<string, string[]> = { lot: ['owner', 'safety', 'studio'], trace: ['owner', 'safety', 'studio'], recall: ['owner', 'safety', 'manager'] }
check('R006.3', 'no staff read gives a person with one store the rows of another store', async r => {
  await fill(r); const second = r.w.ID.second!, marked = await marks(r, r.w.ID.entity, second), args = await asks(r, 'ID'), bad: Record<string, string[]> = {}; assert(new Set(marked.values()).size >= 10, 'the store is not busy enough')
  await hire(r, 'ID', 'near', [['manager', r.w.ID.store]]); assert((await sweep(r, 'near', 'ID', marked, args)).length >= 10, 'the sweep would not notice a leak')
  for (const role of roles as readonly Role[]) { await hire(r, 'ID', 'one-' + role, [[role, second]]); const seen = (await sweep(r, 'one-' + role, 'ID', marked, args)).filter(x => !chain[x.split(':')[0]]?.includes(role)); if (seen.length) bad[role] = seen }
  assert.deepEqual(bad, {})
})
check('R006.3', 'no staff read gives anyone the rows of the other seller', async r => {
  await fill(r); const marked = await marks(r, r.w.ID.entity, ''), args = await asks(r, 'ID'), bad: Record<string, string[]> = {}
  for (const role of roles as readonly Role[]) { await hire(r, 'MY', 'all-' + role, [[role]]); const seen = await sweep(r, 'all-' + role, 'MY', marked, args); if (seen.length) bad[role] = seen }
  assert.deepEqual(bad, {})
})
check('R006.3', 'work in one store does not move the figures shown to finance of another store', async r => {
  await hire(r, 'ID', 'far', [['finance', r.w.ID.second!]]); r.w.ID.who.far.stepUp = r.now + 300000; const asked: [string, Row][] = [['books', {}], ['ledger', { account: 'inventory' }], ['margin', {}], ['export', { table: 'journal' }], ['report', {}]], get = async () => Object.fromEntries(await Promise.all(asked.map(async ([v, p]) => [v, JSON.stringify(await r.view('ID', 'far', v, p).then(({ coverage, ...x }: Row) => x, e => e.code))])))
  // Coverage says when a channel was last read, which is no figure of a store.
  const was = await get(); await fill(r); const now = await get(); assert.deepEqual(Object.keys(was).filter(k => was[k] !== now[k]), [])
})
check('R006.3', 'a role in one store adds nothing to what the same person sees in another', async r => {
  await fill(r); const { store, second } = r.w.ID, id = (await r.db.one("SELECT id FROM orders WHERE location=? AND pay='paid'", store))!.id; await hire(r, 'ID', 'adviser-here', [['adviser', store]]); await hire(r, 'ID', 'cashier-there', [['adviser', store], ['cashier', second!]])
  const shown = async (who: string) => { const o = await r.view('ID', who, 'order', { id }); return { payments: o.tenders.length, refunds: o.refunds.length } }; assert.deepEqual(await shown('adviser-here'), { payments: 0, refunds: 0 }); assert.deepEqual(await shown('cashier-there'), { payments: 0, refunds: 0 })
})
