// Measures what one request costs on the Free plan: rows read and written by the everyday reads and commands, on a young and on an old database.
// Usage: node platform/tools/load.ts [orders] [movements]. The history is made up, lives in a temporary local database and is deleted afterwards.
import { open } from '../tests/rig.ts'
import type { Rig } from '../tests/rig.ts'
import { handle } from '../server/index.ts'
import { sweep } from '../server/jobs.ts'
import { DAY, Fail, meter, secret, sha } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { limits } from '../server/usage.ts'
import { cli, whole } from '../../tools/cli.ts'
import type { Tool } from '../../tools/cli.ts'

/** `calls` are trips to the database, `sql` the statements in them. */
export interface Cost { name: string; read: number; written: number; calls: number; sql: number; kb: number }
const DAYS = 365, PRODUCTS = 200, LOTS = 3, STORES = 5, SHIFTS = DAYS * STORES
const product = `(n%${PRODUCTS})`, batch = `(n/${PRODUCTS}%${LOTS})`, shift = `(n%${SHIFTS})`, age = `(n/${STORES}%${DAYS})`
/** Columns that must differ between copies although they name no copied record. */
const own = new Set(['alias.value', 'sku.code', 'scent.slug', 'lot.code', 'orders.lookup_hash', 'pickup.hash', 'customer.token_hash', 'customer.contact_hash', 'tender.reference', 'idem.k', 'audit.id', 'audit.correlation', 'orders.number', 'benefit.code_hash'])
type Marks = Map<string, string>
const text = (v: string) => `'${v.replaceAll("'", "''")}'`
/** SQL for one value of a copied row. Marks give the SQL that takes the place of an id wherever it is mentioned. */
function value(at: string, v: any, marks: Marks, aged: boolean) {
  if (typeof v === 'number') return aged && v > 1e12 ? `${v}-${age}*${DAY}` : String(v)
  if (v === null) return 'NULL'
  if (aged && /^\d{4}-\d\d-\d\d$/.test(v)) return `date('${v}','-'||${age}||' days')`
  const parts = [...marks.keys()].filter(k => v.includes(k)), split = parts.length ? v.split(new RegExp(`(${parts.join('|')})`)) : [v]
  const sql = split.filter((x: string) => x).map((x: string) => marks.get(x) ?? text(x)).join('||') || "''"
  return at === 'orders.number' ? "'R-'||printf('%06d',100000+n)" : own.has(at) ? `${sql}||'_'||n` : sql
}
/** Copies the given rows once for every n from `from` up to `to`. */
async function copy(t: Rig, rows: [string, Row][], marks: Marks, from: number, to: number, aged = true) {
  for (let a = from; a < to; a += 2500) await t.env.DB.batch(rows.map(([table, r]) => { const cols = Object.keys(r).filter(c => c !== 'seq'); return t.env.DB.prepare(`WITH RECURSIVE s(n) AS (SELECT ${a} UNION ALL SELECT n+1 FROM s WHERE n+1<${Math.min(a + 2500, to)}) INSERT INTO ${table}(${cols.join(',')}) SELECT ${cols.map(c => value(table + '.' + c, r[c], marks, aged)).join(',')} FROM s`) }))
}
const tables = ['lot', 'idem', 'audit', 'movement', 'transfer', 'customer', 'consent', 'orders', 'order_line', 'hold', 'tender', 'shift', 'pickup', 'benefit', 'benefit_event', 'points', 'journal', 'journal_line']
/** The rows a piece of real work leaves behind, parents first. */
async function trace(t: Rig, work: () => Promise<unknown>) {
  const read = async (n: string) => (await t.db.all(`SELECT * FROM ${n}`)).map(r => [JSON.stringify(r), r] as const), before = new Map<string, Set<string>>()
  for (const n of tables) before.set(n, new Set((await read(n)).map(x => x[0])))
  await work(); const out: [string, Row][] = []; for (const n of tables) for (const [k, r] of await read(n)) if (!before.get(n)!.has(k)) out.push([n, r]); return out
}
/** Every record that these rows create gets its own copy. */
const fresh = (rows: [string, Row][], suffix: string) => new Map(rows.flatMap(([n, r]) => typeof r.id === 'string' && n !== 'audit' ? [[r.id, `${text(r.id + '_')}||${suffix}`] as [string, string]] : []))

export async function prepare(t: Rig) {
  const w = t.w.ID, stores = [w.store, w.second!], tills = [w.till]
  for (const name of ['Kemang', 'Dago', 'Tunjungan']) { const id = (await t.do('ID', 'owner', 'location.save', { name, kind: 'store', tz: 'Asia/Jakarta' })).id; await t.do('ID', 'owner', 'location.source', { store: id, warehouse: w.warehouse }); stores.push(id) }
  for (const location of stores.slice(1)) tills.push((await t.do('ID', 'owner', 'till.save', { location, name: 'Till 1' })).id)
  const pick = (list: string[]) => `CASE n%${STORES} ${list.map((x, i) => `WHEN ${i} THEN ${text(x)}`).join(' ')} END`, places: Marks = new Map([[w.store, `(${pick(stores)})`], [w.till, `(${pick(tills)})`]])
  // A catalogue of partner bottles, each with its price, papers and three lots in every store.
  const sku = w.sku.P01, scent = w.scent.ember, lot = w.lot.P01, goods: [string, Row][] = []
  for (const n of ['scent', 'scent_copy', 'sku', 'alias', 'price', 'doc', 'doc_rev']) for (const r of await t.db.all(`SELECT * FROM ${n}`)) if ([sku, scent, ...goods.filter(x => x[0] === 'doc').map(x => x[1].id)].some(id => JSON.stringify(r).includes(id)) && !(n === 'alias' && r.kind !== 'barcode')) goods.push([n, r])
  const things = fresh(goods, product); await copy(t, goods, things, 0, PRODUCTS, false)
  const lots: Marks = new Map([...things, [lot, `${text(lot + '_')}||${product}||'_'||${batch}`]]), received = (await t.db.must('LOT', 'SELECT * FROM lot WHERE id=?', lot))
  await copy(t, [['lot', received]], lots, 0, PRODUCTS * LOTS, false)
  for (const place of [...stores, w.warehouse]) await copy(t, [['movement', { entity: w.entity, lot, qty: 100000, from_loc: null, from_bucket: null, to_loc: place, to_bucket: 'available', reason: 'receive', ref: 'opening', person: w.who.warehouse.person, at: t.now }]], lots, 0, PRODUCTS * LOTS, false)
  for (const place of stores) await copy(t, [['movement', { entity: w.entity, lot: w.lot.D01, qty: 100000, from_loc: null, from_bucket: null, to_loc: place, to_bucket: 'available', reason: 'receive', ref: 'opening', person: w.who.warehouse.person, at: t.now }]], new Map(), 0, 1, false)
  // One of each kind of finished work, done through the real commands.
  let till = '', sold: Row = {}
  const opened = await trace(t, async () => { sold = await t.sale('ID', sku); till = sold.shift })
  await t.do('ID', 'cashier', 'shift.close', { shift: till, counted: sold.total })
  const day = [['shift', await t.db.must('SHIFT', 'SELECT * FROM shift WHERE id=?', till)], ...opened.filter(([n, r]) => n === 'audit' && r.op === 'shift.open' || n === 'idem' && r.op === 'shift.open')] as [string, Row][]
  const counter = opened.filter(x => !day.some(d => d[1].id && d[1].id === x[1].id) && x[0] !== 'shift' && !['shift.open'].includes(x[1].op))
  const web = await trace(t, async () => {
    const x = await t.web('ID', [{ sku, qty: 1 }, { sku: w.sku.D01, qty: 1 }], {}, { name: 'Contoh', contact: 'contoh@example.com', contact_kind: 'email' }); await t.pay('ID', x.o.id, x.q.total); await t.pick('ID', x.o.id)
    await t.do('ID', 'manager', 'order.collect', { order: x.o.id, exception: 'Known customer' })
  })
  const moved = await trace(t, async () => { const x = await t.do('ID', 'warehouse', 'transfer.send', { lot, from: w.warehouse, to: w.store, qty: 1 }).catch(async () => { await t.do('ID', 'warehouse', 'transfer.send', { lot, from: w.store, to: w.warehouse, qty: 1 }).then(y => t.do('ID', 'warehouse', 'transfer.receive', { id: y.id, received: 1 })); return t.do('ID', 'warehouse', 'transfer.send', { lot, from: w.warehouse, to: w.store, qty: 1 }) }); await t.do('ID', 'warehouse', 'transfer.receive', { id: x.id, received: 1 }) })
  const rush: Marks = new Map([[till, `${text(till + '_')}||${shift}`]]), all = (rows: [string, Row][]): Marks => new Map([...lots, ...places, ...rush, ...fresh(rows, 'n')])
  const perSale = (rows: [string, Row][]) => rows.filter(x => x[0] === 'movement').length
  await copy(t, day, all([]), 0, SHIFTS)
  /** Two of five orders come from the web shop, the rest from the tills. */
  return {
    stores, sku: sku + '_7', lot: `${lot}_7_0`, per: { sale: perSale(counter), web: perSale(web), move: perSale(moved) },
    async grow(orders: number, from = 0) { const cut = (n: number) => Math.floor(n * 0.6); await copy(t, counter, all(counter), cut(from), cut(orders)); const web0 = 1000000; await copy(t, web, all(web), web0 + from - cut(from), web0 + orders - cut(orders)) },
    async move(count: number, from = 0) { await copy(t, moved, all(moved), 2000000 + from, 2000000 + count) }
  }
}
export type History = Awaited<ReturnType<typeof prepare>>

/** Runs each request once through the real handler, sign-in check included. */
export async function measure(t: Rig, h: History) {
  const w = t.w.ID, out: Cost[] = [], tokens = new Map<string, string>()
  for (const [who, a] of Object.entries(w.who)) { const x = secret(32); tokens.set(who, x); await t.env.DB.prepare('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)').bind(await sha(x), a.staff, t.now, t.now + DAY, t.now, t.now).run() }
  const cost = async (name: string, run: () => Promise<any>) => { const a = { ...meter }, r = await run(), body = r instanceof Response ? await r.text() : ''; if (r instanceof Response && !r.ok) throw Error(`${name}: ${r.status} ${body}`); if (name) out.push({ name, read: meter.read - a.read, written: meter.written - a.written, calls: meter.calls - a.calls, sql: meter.sql - a.sql, kb: Math.round(body.length / 102.4) / 10 }); return body ? JSON.parse(body) : r }
  const call = (path: string, who = '', body?: Row) => handle(new Request('https://rona.example/api/v1/' + path, { method: body ? 'POST' : 'GET', headers: { ...(who ? { cookie: '__Host-rona=' + tokens.get(who) } : {}), ...(body ? { 'content-type': 'application/json', origin: 'https://rona.example', 'x-rona': '1', 'idempotency-key': 'load-' + secret(8) } : {}), 'cf-connecting-ip': '10.0.0.' + out.length }, body: body && JSON.stringify(body) }), t.env, t.now)
  /** A read that does not come back is a result too. */
  const see = async (name: string, who: string, q: Record<string, string> = {}, label = name) => { try { return await cost(`${label} (${who})`, () => call(`staff/${name}?${new URLSearchParams(q)}`, who)) } catch (e) { if (e instanceof Fail) throw e; out.push({ name: `${label} (${who})`, read: Infinity, written: 0, calls: 0, sql: 0, kb: 0 }) } }, act = (op: string, who: string, body: Row, label = op) => cost(label, () => call('staff/do/' + op, who, body))
  const { sku, lot } = h
  await t.env.DB.prepare('DELETE FROM shop_page').run(); await cost('shop list, new copy', () => call('shop/catalogue?market=ID')); await cost('shop list', () => call('shop/catalogue?market=ID'))
  // As if the list were kept ten minutes ago, with two sales a store since.
  const moves = (await t.db.one('SELECT max(seq) n FROM movement'))!.n; await t.env.DB.prepare("UPDATE shop_page SET at=at-600001,built=json_set(built,'$.at',at-600001,'$.seq',?)").bind(moves - 10 * h.per.sale).run(); await cost('shop list, new stock', () => call('shop/catalogue?market=ID'))
  const quote = () => call('shop/quote', '', { market: 'ID', location: w.store, lines: [{ sku, qty: 1 }], fulfil: 'pickup' }), order = (q: Row, key: string) => call('shop/order', '', { quote: q.id, secret: key, total: q.total, lang: 2, name: 'Contoh', contact: 'contoh@example.com', contact_kind: 'email' })
  const q = await cost('shop quote', quote), k = secret(24), o = await cost('shop order', () => order(q, k)); await cost('shop order lookup', () => call('shop/lookup', '', { secret: k }))
  const q2 = await cost('', quote), k2 = secret(24); await cost('', () => order(q2, k2)); await cost('shop order cancel', () => call('shop/cancel', '', { secret: k2 }))
  await act('tender.record', 'finance', { order: o.id, kind: 'transfer', amount: q.total, reference: 'LOAD-' + secret(6), evidence: 'provider_confirmed' })
  const holds = (await t.db.all("SELECT h.id,l.code FROM hold h JOIN lot l ON l.id=h.lot WHERE h.order_id=?", o.id)), barcode = (await t.db.one("SELECT value FROM alias WHERE target=? AND kind='barcode'", sku))!.value
  await see('dispatch', 'warehouse'); await act('pick.confirm', 'warehouse', { order: o.id, items: holds.map(x => ({ hold: x.id, lot_code: x.code, barcode, seal_ok: true, leak_ok: true })) }); await act('order.collect', 'manager', { order: o.id, exception: 'Known customer' })
  const sh = await act('shift.open', 'cashier', { till: w.till, float: 0 }); await see('till', 'cashier'); await see('catalogue', 'cashier', { q: 'ember' }); await see('scan', 'cashier', { code: barcode }); const p = await see('price', 'cashier', { lines: JSON.stringify([{ sku, qty: 1 }]) })
  const s = await act('pos.sale', 'cashier', { shift: sh.id, lines: [{ sku, qty: 1 }], expect: p.total, tenders: [{ kind: 'cash', amount: p.total }] })
  await see('order', 'cashier', { id: s.id }); const line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', s.id))!.id
  const r = await act('rma.open', 'cashier', { order: s.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' }), from = (await t.db.one('SELECT lot FROM hold WHERE order_id=?', s.id))!.lot; await act('rma.receive', 'cashier', { id: r.id, lot: from, location: w.store, seal: 'sealed' })
  const cash = (await t.db.one("SELECT COALESCE(sum(amount),0) n FROM tender WHERE shift=? AND kind='cash'", sh.id))!.n; await act('shift.close', 'cashier', { shift: sh.id, counted: cash })
  await act('lot.receive', 'warehouse', { location: w.store, sku, code: 'LOAD-' + secret(4), ownership: 'purchased', unit_cost: 1000, expiry: new Date(t.now + 700 * DAY).toISOString().slice(0, 10), good: 5, damaged: 0 })
  const tr = await act('transfer.send', 'warehouse', { lot, from: w.warehouse, to: w.store, qty: 1 }); await act('transfer.receive', 'warehouse', { id: tr.id, received: 1 })
  await see('me', 'manager'); for (const who of ['owner', 'manager', 'finance', 'warehouse', 'cashier']) await see('console', who); for (const who of ['manager', 'cashier']) await see('work', who)
  await see('orders', 'manager'); await see('orders', 'manager', { state: 'open' }, 'orders, open only'); await see('orders', 'manager', { from: '2020-01-01', to: '2020-01-31' }, 'orders, other days'); await see('orders', 'manager', { q: 'R-100007' }, 'orders, whole number'); await see('orders', 'manager', { q: '0007' }, 'orders, part of a number')
  await see('lots', 'warehouse'); await see('lotsums', 'warehouse'); await see('lot', 'warehouse', { id: lot }); await see('trace', 'warehouse', { lot }); await see('sheet', 'warehouse', { location: w.store }); await see('reorder', 'manager'); await see('discovery', 'manager'); await see('sku', 'manager', { id: sku }); await see('prices', 'finance'); await see('compliance', 'owner')
  await see('returns', 'manager'); await see('shifts', 'manager'); await see('tenders', 'finance'); await see('approvals', 'manager'); await see('settlements', 'finance'); await see('payoutorders', 'finance'); await see('payoutorders', 'finance', { open: '1' }, 'payoutorders, open only');
  await see('customers', 'care'); await see('customer', 'care', { id: (await t.db.one('SELECT customer FROM orders WHERE id=?', o.id))!.customer }); await see('membership', 'care'); await see('visits', 'manager'); await see('recalls', 'safety')
  await see('report', 'owner'); await see('trend', 'owner'); await see('report.lines', 'owner'); await see('books', 'finance'); await see('ledger', 'finance', { account: 'cash' }); await see('campaigns', 'owner'); await see('audit', 'owner'); await see('capacity', 'owner'); await see('launch', 'owner'); await see('trade', 'manager'); await see('organisation', 'owner'); await see('channels', 'channels')
  await sweep(t.env, t.now); await cost('sweep', () => sweep(t.env, t.now))
  return out
}
/** A busy day for five stores, as an assumption to argue with. Counts are requests a day, or requests for each sale. */
export const day = {
  till: { 'scan (cashier)': 2, 'price (cashier)': 2, 'pos.sale': 1, 'order (cashier)': 1, 'catalogue (cashier)': 0.3, 'orders, whole number (manager)': 0.1, 'rma.open': 0.03, 'rma.receive': 0.03 },
  web: { 'shop list': 50, 'shop quote': 2, 'shop order': 1, 'shop order lookup': 3, 'shop order cancel': 0.05, 'tender.record': 1, 'pick.confirm': 1, 'order.collect': 1, 'order (cashier)': 1 },
  /** Screens left open: the menu counts every three minutes on three devices a store, the start page, orders and packing page every minute for some hours. */
  fixed: { 'work (manager)': 5 * 720, 'dispatch (warehouse)': 5 * 360, 'orders (manager)': 5 * 120, 'console (manager)': 5 * 40, 'console (owner)': 50, 'me (manager)': 200, 'till (cashier)': 200, 'shift.open': 10, 'shift.close': 10, 'lots (warehouse)': 200, 'lotsums (warehouse)': 20, 'lot.receive': 15, 'transfer.send': 25, 'transfer.receive': 25, 'sheet (warehouse)': 5, 'reorder (manager)': 5, 'tenders (finance)': 40, 'customers (care)': 50, 'customer (care)': 50, 'orders, part of a number (manager)': 100, 'report (owner)': 10, 'report.lines (owner)': 10, 'books (finance)': 10, 'ledger (finance)': 20, 'audit (owner)': 10, 'membership (care)': 5, 'returns (manager)': 50, sweep: 96, 'shop list, new copy': 24, 'shop list, new stock': 120 }
}
/** How many sales a day fit under each daily limit when `web` of all sales come from the website. */
export function capacity(costs: Cost[], web = 0.4) {
  const by = new Map(costs.map(x => [x.name, x])), sum = (plan: Record<string, number>, k: 'read' | 'written' | 'n') => Object.entries(plan).reduce((a, [name, n]) => { const c = by.get(name); if (!c) throw Error('Not measured: ' + name); return a + n * (k === 'n' ? +(name !== 'sweep') : c[k]) }, 0)
  const part = (k: 'read' | 'written' | 'n', limit: number) => { const fixed = sum(day.fixed, k), sale = sum(day.till, k) * (1 - web) + sum(day.web, k) * web; return { fixed: Math.round(fixed), sale: Math.round(sale * 10) / 10, limit, sales: Math.floor((limit - fixed) / sale) } }
  return { read: part('read', limits.rows_read), written: part('written', limits.rows_written), requests: part('n', limits.requests) }
}
if (import.meta.main) {
  const tool: Tool = {
    about: 'Measures what one request costs on the Free plan, on a young and on an old made-up database.',
    examples: ['node platform/tools/load.ts', 'node platform/tools/load.ts 5000 20000'], usage: ['node platform/tools/load.ts [orders] [movements]'], words: [0, 2],
    notes: ['Without numbers it makes 50000 orders and 200000 stock movements, which takes about 30 seconds.', 'The database is temporary and deleted afterwards.']
  }
  const { words } = cli(tool), orders = whole(tool, 'orders', words[0], 50000), movements = whole(tool, 'movements', words[1], 200000), t = await open(), few = Math.min(500, orders), log = (x: string) => console.log(x)
  try {
    const h = await prepare(t), size = async () => { await t.db.one('SELECT 1'); return meter.bytes }
    await h.grow(few); const young = await measure(t, h), a = await size(); await h.grow(orders, few); const b = await size(), left = movements - (await t.db.one('SELECT count(*) n FROM movement'))!.n; await h.move(Math.max(0, Math.ceil(left / h.per.move)))
    const old = await measure(t, h), c = await t.db.one('SELECT (SELECT count(*) FROM orders) orders,(SELECT count(*) FROM movement) movements,(SELECT count(*) FROM audit) audit,(SELECT count(*) FROM idem) idem')
    log(`${c!.orders} orders, ${c!.movements} stock movements, ${c!.audit} log entries, ${Math.round(await size() / 1e6)} MB; ${Math.round((b - a) / (orders - few))} bytes for each order, stock movements of the sale included`)
    log('request | read, young | read, old | written | trips | statements | KB'); for (const x of old) { const y = young.find(z => z.name === x.name)!; log(`${x.name} | ${y.read} | ${x.read} | ${x.written} | ${x.calls} | ${x.sql} | ${x.kb}${x.read > 1000 && x.read > 2 * y.read ? ' <<' : ''}`) }
    for (const [k, x] of Object.entries(capacity(old))) log(`${k}: ${x.fixed} a day before the first sale, ${x.sale} for each sale, limit ${x.limit}, room for ${x.sales} sales a day`)
    const keys = (await t.db.one('SELECT sum(length(scope)+length(op)+length(k)+length(digest)+length(result)+12) n FROM idem'))!.n; log(`replay keys, deleted after 60 days: ${Math.round(keys / c!.orders)} of those bytes`)
  } finally { await t.close() }
}
