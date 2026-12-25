// A year of work moves to the second database. Every staff read of both sellers, and every later step on an old sale, has to give the same answer as in a twin that kept it.
import { views } from '../../../platform/server/views.ts'
import { nextSeal } from '../../../platform/server/archive.ts'
import { DAY } from '../../../platform/server/core.ts'
import { closeMonths, settle } from '../../../platform/tools/archive.ts'
import { open } from '../../../platform/tests/rig.ts'
import { busy } from '../lib/busy.ts'
import { assert, check, collected, load, lookup, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
/** Two people of different roles read each page; the store limits are checked in scope.test.ts. */
const people = ['owner', 'finance', 'manager', 'warehouse', 'safety', 'channels', 'care', 'buyer', 'marketing', 'studio', 'adviser', 'cashier']
const age = async (r: Rig) => { r.now += 400 * DAY; await closeMonths(r, 'ID'); await closeMonths(r, 'MY'); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 30 * DAY)]); for (const m of ['ID', 'MY'] as M[]) for (const x of Object.values(r.w[m].who) as Row[]) x.stepUp = r.now + 30 * DAY }
async function year(r: Rig, m: M) {
  const w = r.w[m], buyer = { name: 'Buyer Ayu', contact: 'ayu@example.test', contact_kind: 'email' }, web = await collected(r, m, [{ sku: w.sku.S02, qty: 2 }], buyer); await busy(r, m); const sold = await r.sale(m, w.sku.S01)
  const route = m === 'ID' ? 'shopee-id' : 'shopee-my'; await load(r, m, route, [`${route},alpha,OLD-1,1,I1,1,${m === 'ID' ? '389000,IDR' : '12900,MYR'}`]); await r.do(m, 'finance', 'statement.import', { connection: w.conn[route], ext: 'OLD-S', day: '2026-12-10', declared: 100, lines: [{ order: 'OLD-1', kind: 'item_gross', amount: 100 }] })
  const file = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { template: m === 'ID' ? 'coretax' : 'myinvois', template_version: '1', applicability: 'One sale', order: web.o.id, tax_code: m === 'ID' ? 'ID04' : 'MY06' } })
  return { web, sold, file: file.id as string }
}
async function args(r: Rig, m: M, file: string): Promise<Record<string, Row[]>> {
  const e = r.w[m].entity, ids = async (sql: string, k = 'id') => (await r.db.all(sql, e)).map(x => ({ [k]: x.id })), months = [{}, { ym: '2026-12' }, { ym: '2026-11' }], span = [{}, { from: '2026-12-01', to: '2026-12-31' }], lots = await ids('SELECT id FROM lot WHERE entity=? ORDER BY id'), orders = await ids('SELECT id FROM orders WHERE entity=? ORDER BY id')
  return { books: months, month: months, ledger: ['cash', 'revenue', 'inventory', 'deposits', 'tax_payable'].flatMap(account => [{ account }, { account, ym: '2026-12' }]), report: span, 'report.lines': span, margin: span, payouts: span, lot: lots, trace: lots.map(x => ({ lot: x.id })), order: orders, audit: [{}, ...orders.map(x => ({ object: x.id })), ...lots.map(x => ({ object: x.id }))], customer: await ids('SELECT id FROM customer WHERE entity=? ORDER BY id'), sheet: [{ location: r.w[m].store }], sku: await ids('SELECT id FROM sku WHERE entity=? ORDER BY id'), doc: await ids('SELECT id FROM doc WHERE entity=? ORDER BY id'), docs: ['care', 'filing', 'lane', 'issue'].map(kind => ({ kind })), batch: await ids('SELECT id FROM import_batch WHERE entity=? ORDER BY id'), statement: await ids('SELECT id FROM statement WHERE entity=? ORDER BY id'), filing: [{ id: file }], bringback: (await r.db.all('SELECT number FROM orders WHERE entity=? ORDER BY id', e)).map(x => ({ number: x.number })).slice(0, 10), orders: [{}, { state: 'done' }], shoporders: Object.values(r.w[m].conn).map(connection => ({ connection })) as Row[], held: Object.values(r.w[m].conn).map(connection => ({ connection })) as Row[], reorder: [{ lead: '7' }], export: ['orders', 'stock', 'tenders'].map(table => ({ table })) }
}
/** Reads that write an audit row or talk about the move itself are asked in a fixed order in both runs, or left out. */
const about = ['archive', 'capacity', 'export']
async function answers(r: Rig, m: M, p: Record<string, Row[]>) {
  const out: Record<string, string> = {}; for (const name of Object.keys(views)) if (!about.includes(name)) for (const x of p[name] ?? [{}]) for (const who of people.filter(w => views[name].roles.includes(w as any)).slice(0, 2)) out[`${m} ${who} ${name} ${JSON.stringify(x)}`] = await r.view(m, who, name, x).then(v => JSON.stringify(v), (e: any) => { if (!e.code) throw e; return 'refused ' + e.code })
  return out
}
const moved = async (r: Rig) => (await r.db.all('SELECT entity,kind,sum(n) n FROM archive_pack GROUP BY 1,2')) as Row[]

for (const m of ['ID', 'MY'] as M[]) check('R014.1 R008.2', `${m}: after a year of records moved, every staff read is the same`, async r => {
  const done = { ID: await year(r, 'ID'), MY: await year(r, 'MY') }; await age(r); const p = await args(r, m, done[m].file)
  // The trail is sealed first, because the move seals it and the seal is part of the page.
  for (let x; (x = await nextSeal(r.db));) await r.db.batch([r.db.q('INSERT INTO audit_seal(upto,digest,at) VALUES(?,?,?)', x.upto, x.digest, r.now)])
  const was = await answers(r, m, p); console.log(Object.keys(was).length, 'answers'); await r.shelf(); for (const x of ['ID', 'MY'] as M[]) await settle(r, x, 12); await r.db.batch([r.db.q("UPDATE session SET expires=?", r.now + 30 * DAY)])
  const left = await moved(r); for (const x of ['ID', 'MY'] as M[]) for (const kind of ['movement', 'journal', 'audit']) assert(left.some(y => y.entity === r.w[x].entity && y.kind === kind && y.n > 0), `${x} ${kind} did not move`)
  const now = await answers(r, m, p), off = Object.keys(was).filter(k => was[k] !== now[k]), given = Object.values(was).filter(x => !x.startsWith('refused')).length; assert(given > 200, 'only ' + given + ' answers')
  for (const k of off.slice(0, 12)) console.log(k, '\n  was', diff(was[k], now[k]), '\n  now', diff(now[k], was[k])); assert.deepEqual(off, [])
})
const diff = (a: string, b: string) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.length + ' …' + a.slice(Math.max(0, i - 60), i + 160) }
check('R089.1 R055.1 R112.1', 'every later step on a sale from the archived year ends as it does without the move', async r => {
  const run = async (x: Rig, move: boolean) => {
    const out: Row = {}; for (const m of ['ID', 'MY'] as M[]) {
      const d = await year(x, m); if (m === 'MY') { await age(x); if (move) { await x.shelf(); for (const k of ['ID', 'MY'] as M[]) await settle(x, k, 12) } } out[m] = d }
    const said: Row = {}; for (const m of ['ID', 'MY'] as M[]) {
      const d = out[m], line = async (o: string) => (await x.db.one('SELECT id FROM order_line WHERE order_id=?', o))!.id, lot = async (o: string) => (await x.db.one('SELECT lot FROM hold WHERE order_id=?', o))!.lot, go = async (n: string, p: () => Promise<unknown>) => { said[m + ' ' + n] = await refusal(p()) }
      await go('lookup', () => lookup(x, d.web.secret)); await go('reprint', () => x.do(m, 'cashier', 'receipt.reprint', { id: d.sold.id })); await go('return', async () => { const q = await x.do(m, 'cashier', 'rma.open', { order: d.sold.id, line: await line(d.sold.id), qty: 1, reason: 'Unwanted', seal: 'sealed' }); await x.do(m, 'warehouse', 'rma.receive', { id: q.id, lot: await lot(d.sold.id), location: x.w[m].store, seal: 'sealed' }) })
      await go('correction', () => x.dual(m, 'finance', 'owner', 'journal.adjust', { day: new Date(x.now).toISOString().slice(0, 10), original_ym: '2026-12', lines: [{ account: 'cash', amount: 5 }, { account: 'write_off', amount: -5 }], evidence: 'Old', reason: 'Correction' })); await go('old entry', () => x.do(m, 'finance', 'journal.adjust', { day: '2026-12-10', lines: [{ account: 'cash', amount: 5 }, { account: 'write_off', amount: -5 }], evidence: 'Old', reason: 'Correction' }))
      await go('recall', async () => { const c = await x.do(m, 'safety', 'recall.open', { lot: await lot(d.web.o.id), reason: 'Loose cap' }); said[m + ' recall list'] = (await x.db.all('SELECT kind,count(*) n FROM recall_item WHERE recall=? GROUP BY kind ORDER BY kind', c.id)).map(i => i.kind + ':' + i.n).join() })
      await go('erase', async () => x.do(m, 'care', 'customer.erase', { id: (await x.db.one('SELECT customer FROM orders WHERE id=?', d.web.o.id))!.customer, basis: 'Request' })); await go('statement again', () => x.do(m, 'finance', 'statement.import', { connection: x.w[m].conn[m === 'ID' ? 'shopee-id' : 'shopee-my'], ext: 'OLD-S', day: '2026-12-10', declared: 100, lines: [{ order: 'OLD-1', kind: 'item_gross', amount: 100 }] }))
      await go('statement restated', () => x.do(m, 'finance', 'statement.import', { connection: x.w[m].conn[m === 'ID' ? 'shopee-id' : 'shopee-my'], ext: 'OLD-S', day: new Date(x.now).toISOString().slice(0, 10), declared: 120, lines: [{ order: 'OLD-1', kind: 'item_gross', amount: 120 }] }))
      said[m + ' ledger'] = JSON.stringify(await x.db.all("SELECT key,sum(amount) n FROM running WHERE entity=? AND kind='ledger' GROUP BY key ORDER BY key", x.w[m].entity)); said[m + ' stock'] = JSON.stringify(await x.db.all('SELECT bucket,sum(qty) n FROM stock WHERE entity=? GROUP BY bucket ORDER BY bucket', x.w[m].entity))
    }
    await x.balanced(); return said
  }
  const twin = await open(); try { const kept = await run(twin, false), gone = await run(r, true); assert.deepEqual(gone, kept) } finally { await twin.close() }
})
