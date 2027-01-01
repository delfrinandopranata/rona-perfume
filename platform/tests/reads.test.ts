// The free plan allows 50 reads in one request. A page or a step has to keep to that with many buyers, products, requests and reminders, not only with the few of the examples.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, meter } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], count = async <T>(f: () => Promise<T>) => { const was = meter.calls, out = await f(); return { out, calls: meter.calls - was } }
/** The same row again with other values, whatever columns the table has. */
const copy = async (table: string, where: string, arg: string, to: Row) => { const r = { ...await t.db.one(`SELECT * FROM ${table} WHERE ${where}`, arg) as Row, ...to }, k = Object.keys(r); return t.db.q(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`, ...k.map(x => r[x])) }

for (const m of markets) {
  test(`[X09 R105] ${m}: the trade page opens with forty buyers, and each keeps its own sums`, async () => {
    const w = t.w[m], first = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Hotel', territories: [m], rights: 'Gifts for guests', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' }) as string
    const deal = async (account: string, qty: number) => { const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: [`${w.sku.S01}|6|9000`], min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); await t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: w.sku.S01, qty }] }); return quote as string }
    await t.db.batch(await Promise.all(Array.from({ length: 40 }, (_, i) => copy('doc', 'id=?', first, { id: `dc_buyer${m}${i}` }))))
    await deal(first, 2); const sent = await deal(`dc_buyer${m}7`, 3), parcel = (await t.db.one('SELECT id FROM trade_parcel WHERE quote=?', sent))!.id; await t.do(m, 'warehouse', 'trade.dispatch', { parcel, evidence: 'Courier' }); await t.do(m, 'finance', 'trade.payment', { quote: sent, kind: 'transfer', amount: 30000, reference: 'TR-' + m })
    const { out, calls } = await count(() => t.view(m, 'finance', 'trade') as Promise<Row>), of = (id: string) => { const a = (out.accounts as Row[]).find(x => x.id === id)!; return [a.owed, a.prepaid, a.reserved, a.parcels, a.credit_limit - a.room] }
    assert.ok(out.accounts.length >= 41); assert.ok(calls <= 20, calls + ' reads'); assert.deepEqual(of(first), [0, 0, 18000, 1, 18000]); assert.deepEqual(of(`dc_buyer${m}7`), [0, 3000, 0, 0, -3000]); assert.deepEqual(of(`dc_buyer${m}8`), [0, 0, 0, 0, 0])
  })
  test(`[X09 R108] ${m}: a trade order of thirty products is reserved in one go`, async () => {
    const w = t.w[m], account = await t.approve(m, 'buyer', 'finance', 'trade_account', '', { legal_name: 'Example Office', territories: [m], rights: 'Gifts', credit_limit: 900000000, contact: 'Fictional', expires: '2027-06-01' }), skus = Array.from({ length: 30 }, (_, i) => `sk_many${m}${i}`), paper = (await t.db.one("SELECT id FROM doc WHERE subject=? AND kind LIKE 'dossier.%' AND state='approved'", w.sku.S01))!.id as string
    for (const [i, id] of skus.entries()) await t.db.batch([await copy('sku', 'id=?', w.sku.S01!, { id, code: 'MANY' + i }), await copy('doc', 'id=?', paper, { id: 'dc_paper' + id, subject: id }), await copy('lot', 'id=?', w.lot.S01!, { id: 'lt_' + id, sku: id, code: 'MANY-' + i }), t.db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,?,?,'available',4)", w.entity, 'lt_' + id, w.store)])
    const quote = await t.approve(m, 'buyer', 'finance', 'trade_quote', '', { account, location: w.store, lines: skus.map(s => `${s}|6|9000`), min_units: 1, deposit: 0, lead_days: 7, sample_allowance: 0, artwork: 'A', partial: true, expires: '2027-01-09' }); await t.do(m, 'buyer', 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' })
    const ask = (qty: number, of = skus) => t.do(m, 'warehouse', 'trade.reserve', { quote, keep_days: 30, recipients: of.map(sku => ({ address: 'Jalan Contoh 1, Kota Contoh', sku, qty })) })
    await assert.rejects(ask(5), (e: Row) => e.code === 'SHORT'); await assert.rejects(ask(3, [skus[0]!, skus[0]!]), (e: Row) => e.code === 'SHORT', 'two parcels never take the same units')
    await t.db.batch([t.db.q("UPDATE doc SET expires=1 WHERE id=?", 'dc_paper' + skus[9])]); await assert.rejects(ask(1), (e: Row) => e.code === 'NOT_RELEASED' && (e.detail?.sku ?? e.data?.sku ?? skus[9]) === skus[9]); await t.db.batch([t.db.q("UPDATE doc SET expires=? WHERE id=?", t.now + 300 * DAY, 'dc_paper' + skus[9])])
    const { out, calls } = await count(() => ask(2)); assert.equal(out.reserved, 30); assert.ok(calls <= 25, calls + ' reads'); assert.equal((await t.db.one("SELECT count(*) n FROM trade_parcel p JOIN lot l ON l.id=p.lot AND l.sku=p.sku WHERE p.quote=?", quote))!.n, 30)
  })
  test(`[X09 R007] ${m}: the list of requests opens with a hundred waiting, and each shows its own facts`, async () => {
    const w = t.w[m], lot = (await t.do(m, 'warehouse', 'lot.correct', { id: w.lot.S01, code: 'S01-FIX', reason: 'Misread' })) as Row, price = (await t.do(m, 'finance', 'price.set', { sku: w.sku.S02, amount: 100, reason: 'Season' })) as Row, id = (r: Row) => r.pending as string
    const rows = Array.from({ length: 50 }, (_, i) => i); for (const [r, k] of [[lot, 'code'], [price, 'price']] as const) await t.db.batch(await Promise.all(rows.map(i => copy('approval', 'id=?', id(r), { id: `ap_${k}${m}${i}` }))))
    await t.db.batch([t.db.q("UPDATE approval SET summary=json_set(summary,'$.input.id',?) WHERE id=?", w.lot.S02, `ap_code${m}3`), t.db.q("UPDATE approval SET summary=json_set(summary,'$.input.sku',?) WHERE id=?", w.sku.S03, `ap_price${m}4`)])
    const { out, calls } = await count(() => t.view(m, 'owner', 'approvals') as Promise<Row>), list = (Array.isArray(out) ? out : out.items) as Row[], of = (x: string) => list.find(a => a.id === x)!, code = async (l: string) => (await t.db.one('SELECT code n FROM lot WHERE id=?', l))!.n, now = async (s: string) => (await t.db.one("SELECT amount n FROM price WHERE sku=? AND location='*' AND channel='*' AND state='approved' AND starts<=? AND (ends IS NULL OR ends>?) ORDER BY starts DESC,id DESC", s, t.now, t.now))!.n
    assert.ok(list.length >= 100); assert.ok(calls <= 20, calls + ' reads'); assert.deepEqual([of(`ap_code${m}0`).summary.was_code, of(`ap_code${m}3`).summary.was_code], [await code(w.lot.S01!), await code(w.lot.S02!)]); assert.deepEqual([of(`ap_price${m}0`).was, of(`ap_price${m}4`).was], [await now(w.sku.S02!), await now(w.sku.S03!)]); assert.equal('was' in of(`ap_code${m}0`), false)
  })
  test(`[X09 R100] ${m}: reminders are counted for three hundred customers`, async () => {
    const w = t.w[m], [good, gone] = [w.scent.pagi!, w.scent.sela!], q = [] as ReturnType<typeof t.db.q>[]
    for (let i = 0; i < 300; i++) { const c = `cu_many${m}${i}`; q.push(t.db.q("INSERT INTO customer(id,entity,name,contact_hash,contact_kind,at) VALUES(?,?,'x',?,'email',?)", c, w.entity, c, t.now), t.db.q("INSERT INTO consent(entity,customer,purpose,channel,state,policy,lang,at) VALUES(?,?,'reminder','email','granted','1',2,?)", w.entity, c, t.now), t.db.q("INSERT INTO wear_note(id,entity,customer,scent,note,remind_at,state) VALUES(?,?,?,?,'',?,'saved')", 'wn_' + c, w.entity, c, i % 3 ? good : gone, t.now - 1)) }
    for (let i = 0; i < q.length; i += 90) await t.db.batch(q.slice(i, i + 90))
    await t.db.batch([t.db.q("UPDATE sku SET state='retired' WHERE scent=?", gone)]); const at = t.now; t.now = Date.parse(new Date(at + DAY).toISOString().slice(0, 10) + 'T04:00Z'); for (const p of Object.values(t.w[m].who) as Row[]) p.stepUp = t.now + 3600000
    const { out, calls } = await count(() => t.do(m, 'marketing', 'reminder.prepare', { channel: 'email' }) as Promise<Row>); assert.deepEqual([out.ready, out.skipped, out.sent], [200, 100, 0]); assert.ok(calls <= 15, calls + ' reads'); t.now = at
  })
  test(`[X09 R037] ${m}: making sets reads no more when each vial lies in several lots`, async () => {
    const w = t.w[m], make = (code: string, units: number) => count(() => t.do(m, 'warehouse', 'kit.assemble', { kit: w.sku.D01, location: w.store, units, code }) as Promise<Row>), one = (await make('FEW', 1)).calls
    for (const v of ['V01', 'V03']) for (let i = 0; i < 5; i++) await t.db.batch([await copy('lot', 'id=?', w.lot[v]!, { id: `lt_${v}${m}${i}`, code: `${v}-X${i}`, unit_cost: 7, expiry: t.now + (40 + i) * DAY }), t.db.q("INSERT INTO stock(entity,lot,location,bucket,qty) VALUES(?,?,?,'available',1)", w.entity, `lt_${v}${m}${i}`, w.store)])
    const { out, calls } = await make('MANY', 6); assert.ok(calls <= one, `${calls} reads, ${one} before`); const made = (await t.db.one('SELECT expiry FROM lot WHERE id=?', out.id))!; assert.equal(made.expiry, t.now + 40 * DAY, 'the set ends with its first vial'); assert.ok((await t.db.one('SELECT count(*) n FROM lot_component WHERE parent=?', out.id))!.n >= 10); await t.balanced()
  })
}
