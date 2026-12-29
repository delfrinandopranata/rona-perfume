// Bank and payout reports as they come: CSV in any layout and Excel, in both currencies. The layouts are made up in the shape such reports have. R060, R076, R084, R085, R087.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { load, t } from './channel-rig.ts'
import { parseOrders } from '../server/commands/channels.ts'
import { iso, refuses, T0 } from './rig.ts'
import { meter } from '../server/core.ts'
import type { Row } from '../server/core.ts'

// The screen's own code, which expects a page around it. The path is put together here because the server's type check knows no page.
Object.assign(globalThis, { document: { documentElement: {} } })
const { amountOf, bankLines, bankMap, dayOf, goodsLines, goodsMap, headerOf, named, orderLines, orderOf, packLines, parts, priceLines, payLines, payMap, readReport, readText, trackLines, renamed, saleFile, saleLines, saleMap, sizeOf, statusOf, timeOf } = await import(join(import.meta.dirname, '../web/src/staff/parts/report.ts'))
const bytes = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer
/** A small Excel file: the parts of the archive, compressed, with a list of them at the end. */
function zip(files: Record<string, string>): ArrayBuffer {
  const body: Buffer[] = [], list: Buffer[] = []; let at = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), pack = deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(pack.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26)
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(pack.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42)
    body.push(h, n, pack); list.push(c, n); at += 30 + n.length + pack.length
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(list.length / 2, 8); end.writeUInt16LE(list.length / 2, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16)
  const all = Buffer.concat([...body, dir, end]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer
}
const book = (rows: string) => zip({
  'xl/workbook.xml': '<workbook><sheets><sheet name="Income &amp; fees" sheetId="1" r:id="rId1"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<sst><si><t>Order ID</t></si><si><r><t>Product </t></r><r><t xml:space="preserve">price</t></r></si><si><t>Paid on</t></si></sst>',
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/></cellXfs></styleSheet>', 'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${rows}</sheetData></worksheet>`
})

test('amounts are read as banks write them, and never guessed', () => {
  for (const [v, n] of [['100,000.00 CR', 100000], ['100,000.00 DB', -100000], ['1.250.000,00', 1250000], ['(75.000)', -75000], ['Rp 75.000', 75000], ['-Rp75.000', -75000], ['5.000-', -5000], [389123, 389123]] as const) assert.equal(amountOf(v, 'IDR'), n, String(v))
  for (const [v, n] of [['1,234.50', 123450], ['RM 12.50', 1250], ['(12.50)', -1250], ['12.50 DR', -1250], [12.5, 1250], [0.29, 29]] as const) assert.equal(amountOf(v, 'MYR'), n, String(v))
  for (const v of ['', 'abc', '12.5.0', '1,234.56']) assert.equal(amountOf(v, 'IDR'), null, v); assert.equal(amountOf(12.505, 'MYR'), null)
})
test('dates are read in both orders, and a column that does not tell is said to be unclear', () => {
  assert.equal(orderOf(['03/04/2026', '25/12/2026']), 'dmy'); assert.equal(orderOf(['12/25/2026']), 'mdy'); assert.equal(orderOf(['03/04/2026']), '')
  for (const v of ['24/12/2026', '24-12-26', '2026-12-24 10:00', '24 Des 2026', '24 Disember 2026', 'Dec 24, 2026', '20261224']) assert.equal(dayOf(v, 'dmy'), '2026-12-24', v)
  assert.equal(dayOf('12/24/2026', 'mdy'), '2026-12-24'); assert.equal(dayOf('31/02/2026', 'dmy'), null); assert.equal(dayOf('PEND', 'dmy'), null)
})
test('a bank file with lines above and below the table gives its lines, and shows the rest', async () => {
  const [{ rows }] = await readReport(bytes('Account No,:,000111\nName,:,"Example, PT"\n\nDate,Description,Branch,Amount,,Balance\n24/12/2026,"TRSF E-BANKING CR, 77",0000,"75,000.00",CR,"175,000.00"\n24/12/2026,BIAYA ADM,0000,"5,000.00",DB,"170,000.00"\nPEND,NOT YET,0000,"1,000.00",CR,\nOpening balance,:,"100,000.00"\n'))
  const from = headerOf(rows); assert.deepEqual(rows[from].slice(0, 2), ['Date', 'Description'])
  const got = bankLines(rows, from + 1, { ...bankMap, day: 0, ref: 1, amount: 3, mark: 4 }, 'dmy', 'IDR')
  assert.deepEqual(got.rows, [{ day: '2026-12-24', reference: 'TRSF E-BANKING CR, 77', amount: 75000 }, { day: '2026-12-24', reference: 'BIAYA ADM', amount: -5000 }]); assert.equal(got.left.length, 2)
})
test('money in and money out can stand in separate columns, with semicolons or tabs', () => {
  for (const by of [';', '\t']) {
    const [{ rows }] = readText([['Tarikh', 'Butiran', 'Debit', 'Kredit'], ['24-12-2026', 'DUITNOW 9', '', '1,234.50'], ['24-12-2026', 'FEE', '0.50', '0.00'], ['24-12-2026', 'BOTH', '1.00', '2.00']].map(r => r.join(by)).join('\r\n')), got = bankLines(rows, 1, { ...bankMap, day: 0, ref: 1, out: 2, into: 3 }, 'dmy', 'MYR')
    assert.deepEqual(got.rows.map((r: Row) => r.amount), [123450, -50]); assert.deepEqual(got.left.map((l: Row) => l.text.split(' · ')[1]), ['BOTH'])
  }
})
test('equal bank lines stay in one part, so the server can count them', () => {
  const line = (reference: string) => ({ day: '2026-12-24', reference, amount: 1 }), rows = [...Array.from({ length: 199 }, (_, i) => line('L' + i)), line('SAME'), line('X'), line('SAME')], got = parts(rows)
  assert.deepEqual(got.map((p: Row[]) => p.length), [199, 3]); assert.equal(got[1].filter((r: Row) => r.reference === 'SAME').length, 2)
})
test('an Excel report keeps its numbers, dates and long order numbers', async () => {
  const [s] = await readReport(book('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>581234567890123456</t></is></c><c r="B2"><v>389.5</v></c><c r="C2"/><c r="D2" s="1"><v>46380</v></c></row><row r="3"><c r="A3"><v>581234567890123456</v></c><c r="B3"><v>1</v></c></row>'))
  assert.equal(s.name, 'Income & fees'); assert.deepEqual(s.rows[0], ['Order ID', 'Product price', '', 'Paid on']); assert.deepEqual(s.rows[1], ['581234567890123456', 389.5, '', '2026-12-24'])
  // Excel has already lost the last digits of the second one, so it is shown and not sent.
  const got = payLines(s.rows, 1, { ...payMap, order: 0, kinds: { 1: 'item_gross' } }, true, 'MYR'); assert.deepEqual(got.lines, [{ order: '581234567890123456', kind: 'item_gross', amount: 38950 }]); assert.equal(got.left.length, 1)
})
test('a file that is no table is refused', async () => {
  for (const x of ['%PDF-1.7', '<html><table></table></html>', '', 'PK\u0003\u0004 broken']) await assert.rejects(readReport(bytes(x)), Error, 'read: ' + x.slice(0, 9))
  await assert.rejects(readReport(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]).buffer))
})
test('payout reports with a column or a row for each fee give the same lines', () => {
  const wide = readText('Order ID,Price,Commission,Total\nA-1,"100,000","10,000","90,000"\nA-2,"50,000",0,"50,000"')[0].rows, long = readText('Order ID,Type,Amount\nA-1,Sale,"100,000"\nA-1,Commission,"-10,000"\nA-2,Sale,"50,000"\nA-2,Odd fee,-500')[0].rows
  const a = payLines(wide, 1, { ...payMap, order: 0, kinds: { 1: 'item_gross', 2: 'commission' }, minus: true }, true, 'IDR'), b = payLines(long, 1, { ...payMap, order: 0, type: 1, amount: 2, types: { Sale: 'item_gross', Commission: 'commission' } }, false, 'IDR')
  assert.deepEqual(a.lines, b.lines.slice(0, 3)); assert.deepEqual(b.lines[3], { order: 'A-2', kind: 'Odd fee', amount: -500 }); assert.deepEqual([a.left, b.left], [[], []])
})
test('a payout of 1,200 lines is booked in one request, and lines nobody knows wait for a person', async () => {
  const c = t.w.ID.conn['shopee-id'], lines: Row[] = Array.from({ length: 1200 }, (_, i) => ({ order: 'BIG-' + (i >> 1), kind: i % 2 ? 'commission' : i === 1198 ? 'Odd fee' : 'item_gross', amount: i % 2 ? -1000 : 10000 })), declared = lines.reduce((a, l) => a + l.amount, 0), send = { connection: c, ext: 'BIG-1', day: iso(T0), declared, lines }
  const r = await t.do('ID', 'finance', 'statement.import', send); assert.equal(r.net, declared); assert.equal(r.difference, 0); await t.balanced()
  const kept = await t.db.one("SELECT count(*) n,sum(amount) s,min(n) a,max(n) z FROM statement_line WHERE statement=?", r.id); assert.deepEqual({ ...kept }, { n: 1200, s: declared, a: 1, z: 1200 })
  const odd = await t.db.one("SELECT note,amount,typeof(amount) k,typeof(due) d FROM variance WHERE kind='statement_line' AND ref LIKE '%:BIG-1:1199'"); assert.deepEqual({ ...odd }, { note: 'Unknown line type', amount: 10000, k: 'integer', d: 'integer' })
  assert.equal((await t.do('ID', 'finance', 'statement.import', send)).repeat, true); await refuses(t.do('ID', 'finance', 'statement.import', { ...send, ext: 'BIG-2', lines: [...lines, lines[0]] }), 'INPUT')
})

const sales = 'Order ID,Order Status,Product ID,Variation ID,Quantity,Price,Ship by,Buyer,Phone\nS-1,To ship,P1,V1,2,"389,000",30/12/2026 17:00,Example Buyer,0800000000\nS-1,To ship,P2,,1,"100,000",30/12/2026 17:00,Example Buyer,0800000000\nS-2,Unpaid,P1,V1,1,"389,000",,Example Buyer,0800000000\nS-3,Cancelled,P1,V1,1,"389,000",,Example Buyer,0800000000\nS-4,To ship,P1,V1,1,"389,000",,Example Buyer,0800000000\nS-4,To ship,P2,,0,"100,000",,Example Buyer,0800000000'
const chosen = { ...saleMap, order: 0, status: 1, item: 2, variation: 3, units: 4, amount: 5, due: 6, statuses: { 'To ship': 'new', Unpaid: 'skip', Cancelled: 'cancelled' } }, jakarta = (w: string) => new Date(w + '+07:00').toISOString()
test('an order export becomes a file the server accepts, without buyer details and without half orders', () => {
  const got = saleLines(readText(sales)[0].rows, 1, chosen, 'dmy', 'IDR', false, jakarta), csv = saleFile('shopee-id', 'SHOP-1', 'IDR', got.lines)
  assert.deepEqual(got.lines.map((l: Row) => [l.order, l.line, l.units, l.amount, l.status]), [['S-1', 'row.P2.0', 1, 100000, 'new'], ['S-1', 'row.P1.V1', 2, 389000, 'new'], ['S-3', 'row.P1.V1', 1, 389000, 'cancelled']]); assert.equal(got.skipped, 1); assert.equal(got.left.length, 2)
  assert.doesNotMatch(csv, /Example|0800/); const read = parseOrders(csv); assert.deepEqual(read.map(r => r.error), ['', '', '']); assert.equal(read[0].body!.line.deadline, Date.parse('2026-12-30T10:00:00Z'))
})
test('a price for the whole row is split, and one that does not divide is left out', () => {
  const rows = readText('Order,Status,Item,Qty,Total\nA,To ship,P1,3,30.00\nB,To ship,P1,3,10.00\nC,Strange,P1,1,10.00')[0].rows, got = saleLines(rows, 1, { ...saleMap, order: 0, status: 1, item: 2, units: 3, amount: 4, whole: true, statuses: { 'To ship': 'new' } }, 'dmy', 'MYR', false, jakarta)
  assert.deepEqual(got.lines.map((l: Row) => [l.order, l.amount]), [['A', 1000]]); assert.deepEqual(got.left.map((l: Row) => l.text[0]), ['B', 'C'])
})
test('two rows of one product keep their names when the export changes their order', () => {
  const names = (body: string) => saleLines(readText('Order,Status,Item,Qty,Price\n' + body)[0].rows, 1, { ...saleMap, order: 0, status: 1, item: 2, units: 3, amount: 4, statuses: { 'To ship': 'new' } }, 'dmy', 'IDR', false, jakarta).lines
  assert.deepEqual(names('A,To ship,P1,1,5000\nA,To ship,P1,2,5000'), names('A,To ship,P1,2,5000\nA,To ship,P1,1,5000'))
})
test('status words and times', () => {
  assert.deepEqual(['To ship', 'Perlu Dikirim', 'Untuk dihantar', 'Batal', 'Belum Bayar', 'Selesai', 'Shipped', 'Other'].map(statusOf), ['new', 'new', 'new', 'cancelled', 'skip', 'skip', 'skip', ''])
  assert.equal(timeOf('30/12/2026 05:30 PM', 'dmy'), '2026-12-30T17:30'); assert.equal(timeOf('2026-12-30', 'dmy'), '2026-12-30T23:59'); assert.equal(timeOf('30/12/2026 25:00', 'dmy'), null)
})
test('an order from an export is not booked again when it comes with the shop\'s own line numbers', async () => {
  const row = (order: string, line: string, units = 1, status = '', rev = 1) => `shopee-id,${conn.shop},${order},${line},I1,${units},389000,IDR,,,,${rev},${status},`, conn = await t.db.one('SELECT * FROM connection WHERE id=?', t.w.ID.conn['shopee-id']) as Row, item = await t.db.one("SELECT item,variation FROM listing WHERE connection=? AND state='mapped'", conn.id) as Row
  const of = async (order: string) => (await t.db.all('SELECT ext_line,state,order_id FROM ext_line WHERE ext_order=?', order)), send = (...a: Parameters<typeof row>) => load('ID', 'shopee-id', [row(...a).replace(',I1,', `,${item.item},`).replace(',IDR,,', `,IDR,${item.variation},`)])
  await send('DUP-1', 'row.X.0'); const [first] = await of('DUP-1'); assert.equal(first.ext_line, 'row.X.0')
  assert.deepEqual((await send('DUP-1', '900.0', 1, '', 5)).outcomes, { duplicate: 1 }); assert.deepEqual((await of('DUP-1')).map(x => ({ ...x })), [{ ...first, ext_line: '900.0' }])
  assert.deepEqual((await send('DUP-1', 'row.X.0', 1, '', 2)).outcomes, { duplicate: 1 }); assert.equal((await of('DUP-1')).length, 1)
  assert.deepEqual((await send('DUP-1', '900.0', 1, 'cancelled', 6)).outcomes, { cancelled: 1 })
  await send('DUP-2', 'row.X.0'); assert.deepEqual((await send('DUP-2', '901.0', 2, '', 5)).outcomes, { 'held:LINE_SOURCE': 1 }); assert.equal((await of('DUP-2')).length, 1)
})

test('the size of a bottle is read from its name, and a set names none', () => assert.deepEqual(['Pagi 30 ml', 'Pagi · 30ML', 'Decant 2,5 ml', 'Set 30 ml', '2 x 30 ml', '30 ml + 5 ml', 'Pagi'].map(sizeOf), [30000, 30000, 2500, undefined, undefined, undefined, undefined]))
test('a shop\'s product list is matched by our code and the size, and never undoes a person\'s match', async () => {
  const c = t.w.MY.conn['shopee-my'], code = async (k: string) => (await t.db.one('SELECT code FROM sku WHERE id=?', t.w.MY.sku[k]))!.code, a = await code('S01'), b = await code('S02'), rows = readText(`Product ID,Variation ID,Product Name,Variation Name,SKU,Price\nG1,V1,Pagi,30 ml,${a.toLowerCase()},"199.00"\nG1,V2,Pagi,50 ml,${a},199.00\nG2,,Mystery 30 ml,,NOT-OURS,10\nG1,V1,Pagi twice,30 ml,${a},1.00`)[0].rows
  const { lines, left } = goodsLines(rows, 1, { ...goodsMap, item: 0, variation: 1, title: 2, option: 3, code: 4, price: 5 }, 'MYR'); assert.equal(left.length, 1); assert.equal(lines.length, 3)
  const go = (l: Row[]) => t.do('MY', 'channels', 'listing.load', { connection: c, rows: l }), of = async (item: string, variation: string) => ({ ...await t.db.one('SELECT sku,title,state,price,volume_ul FROM listing WHERE connection=? AND item=? AND variation=?', c, item, variation) })
  assert.deepEqual(await go(lines), { mapped: 1, kept: 0, review: 2, why: { VOLUME: 1, NO_SKU: 1 } }); assert.deepEqual(await of('G1', 'V1'), { sku: t.w.MY.sku.S01, title: 'Pagi · 30 ml', state: 'mapped', price: 19900, volume_ul: 30000 }); assert.equal((await of('G2', '')).state, 'review')
  await t.do('MY', 'channels', 'listing.save', { connection: c, item: 'G2', title: 'Mystery', sku: t.w.MY.sku.S02, volume_ul: 30000 })
  const again = await go([{ ...lines[2], code: a, price: 1500 }]); assert.equal(again.kept, 1); const g2 = await of('G2', ''); assert.equal(g2.sku, t.w.MY.sku.S02); assert.equal(g2.price, 1500); assert.ok(b)
  await refuses(go([lines[0], lines[0]]), 'TWICE'); await refuses(t.do('MY', 'finance', 'listing.load', { connection: c, rows: lines }), 'FORBIDDEN')
})

test('any sheet comes out under our column names, with sums and days the check can read', () => {
  const rows = [['Kode', 'Nama, lengkap', 'Harga', 'Exp'], ['A1', 'Pagi, "besar"', 389.5, '24/12/2027'], ['A2', 'Malam', 'RM 1,200.00', 'soon']]
  assert.equal(renamed(rows, 1, { key: 0, name: 1, price: 2, expiry: 3, lot: -1 }, { price: 'cash', expiry: 'day' }, 'dmy', 'MYR'), 'key,name,price,expiry\nA1,"Pagi, ""besar""",389.50,2027-12-24\nA2,Malam,1200.00,soon')
})

test('a provider\'s report names the payments behind one bank line, and a wrong amount is told apart', () => {
  const paid = [['a', 'QR-1001', 5000], ['b', 'QR-1002', 7000], ['c', 'QR-1003', 9000]].map(([id, reference, amount]) => ({ id, reference, amount })), rows = readText('RRN,Gross,MDR\nqr1001,"5,000",35\nQR-1002,"7,500",50\nQR-9,"1,000",7\nTotal,"13,500",92')[0].rows
  assert.deepEqual(named(rows, 1, { ref: 0, amount: 1 }, paid, 'IDR'), { ids: ['a'], unknown: ['QR-9', 'Total'], differ: ['QR-1002'] })
})
test('a day of 200 payments is matched to one bank line in one request', async () => {
  const x = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await t.pay('ID', x.o.id, x.q.total); const from = (await t.db.one('SELECT * FROM tender WHERE order_id=?', x.o.id))!
  await t.db.batch(Array.from({ length: 200 }, (_, i) => t.db.q("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,reference,state,day,person,at) VALUES(?,?,NULL,?,'transfer',1000,'IDR',?,'confirmed',?,?,?)", 'tn_m' + i, from.entity, from.merchant, 'MANY-' + i, iso(T0), from.person, T0 + i)))
  await t.do('ID', 'finance', 'bank.import', { account: 'main', rows: [{ reference: 'QRIS DAY', amount: 198600, day: iso(T0) }, { reference: 'QRIS AGAIN', amount: 1000, day: iso(T0) }] }); const bank = async (r: string) => (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', r))!.id
  const targets = Array.from({ length: 200 }, (_, i) => ({ kind: 'tender', id: 'tn_m' + i, amount: 1000 })), send = { bank: await bank('QRIS DAY'), targets, fee: 1400, note: 'MDR' }
  await refuses(t.do('ID', 'finance', 'bank.match', { ...send, targets: [...targets, targets[0]] }), 'TWICE'); await refuses(t.do('ID', 'finance', 'bank.match', { ...send, targets: [...targets.slice(1), { kind: 'tender', id: 'tn_none', amount: 1000 }] }), 'TARGET')
  const calls = meter.calls; await t.do('ID', 'finance', 'bank.match', send); assert.ok(meter.calls - calls < 20, String(meter.calls - calls)); await t.balanced()
  assert.equal((await t.db.one("SELECT sum(banked) n FROM tender WHERE id LIKE 'tn_m%'"))!.n, 200000)
  await refuses(t.do('ID', 'finance', 'bank.match', { bank: await bank('QRIS AGAIN'), targets: [targets[0]] }), 'OVER_MATCHED')
})

test('a price list changes only what differs, in one request, and leaves prices near cost to two people', async () => {
  const { sku } = t.w.MY, items = ((await t.view('MY', 'finance', 'prices')).items as Row[]).map(k => ({ id: k.id, code: k.code, now: k.prices.find((p: Row) => p.location === '*' && p.channel === '*')?.amount ?? null })), code = (id: string) => items.find(k => k.id === id)!.code, now = items.find(k => k.id === sku.S01)!.now
  const got = priceLines(readText(`SKU,Harga\n${code(sku.S01)},${(now / 100).toFixed(2)}\n${code(sku.S02).toLowerCase()},"1,299.00"\n${code(sku.V01)},0.10\nNOPE,5.00\n${code(sku.S02)},1.00`)[0].rows, 1, { code: 0, price: 1 }, items, 'MYR')
  assert.equal(got.same, 1); assert.deepEqual(got.changes.map((c: Row) => [c.id, c.amount]), [[sku.S02, 129900], [sku.V01, 10]]); assert.equal(got.left.length, 2)
  t.now += 1000; const send = { reason: 'January list', rows: got.changes.map((c: Row) => ({ sku: c.id, amount: c.amount })) }; assert.deepEqual(await t.do('MY', 'finance', 'price.load', send), { set: 1, low: [sku.V01] })
  const after = (await t.view('MY', 'finance', 'prices')).items as Row[]; assert.equal(after.find(k => k.id === sku.S02)!.prices[0].amount, 129900); assert.notEqual(after.find(k => k.id === sku.V01)!.prices[0]?.amount, 10)
  await refuses(t.do('MY', 'finance', 'price.load', { ...send, rows: [send.rows[0], send.rows[0]] }), 'TWICE'); await refuses(t.do('MY', 'finance', 'price.load', { ...send, rows: [{ sku: t.w.ID.sku.S01, amount: 9900 }] }), 'SKU'); await refuses(t.do('MY', 'cashier', 'price.load', send), 'FORBIDDEN')
})

test('an order sheet passes over rows without a quantity and becomes one purchase order', async () => {
  const { sku } = t.w.ID, items = ((await t.view('ID', 'finance', 'prices')).items as Row[]).map(k => ({ id: k.id, code: k.code })), code = (id: string) => items.find(k => k.id === id)!.code
  const rows = readText(`Kode SKU;Jumlah;Biaya\n${code(sku.S01)};24;Rp 85.000\n${code(sku.S02).toLowerCase()};6;\n${code(sku.V01)};;12.000\n${code(sku.S01)};1;1\nNOPE;4;1.000\n${code(sku.V01)};2,5;1.000`)[0].rows, got = orderLines(rows, 1, { code: 0, units: 1, cost: 2 }, items, 'IDR')
  assert.deepEqual(got.lines, [{ sku: sku.S01, ordered: 24, unit_cost: 85000 }, { sku: sku.S02, ordered: 6 }]); assert.equal(got.skipped, 1); assert.deepEqual(got.left.map((l: Row) => l.row), [5, 6, 7])
  t.now += 1000; const buying = await t.view('ID', 'buyer', 'purchasing'), supplier = buying.suppliers.find((x: Row) => x.state === 'approved' && x.expires > buying.now).id, sets = new Set(((await t.view('ID', 'buyer', 'catalogue')).items as Row[]).filter(k => k.kind === 'kit').map(k => k.id)), some = items.filter(k => !sets.has(k.id) && ![sku.P01, sku.P02].includes(k.id)).slice(0, 300).map((k, i) => ({ sku: k.id, ordered: i + 1, unit_cost: 1000 }))
  const po = await t.do('ID', 'buyer', 'po.save', { supplier, lines: some }); assert.equal((await t.view('ID', 'buyer', 'purchasing')).orders.find((o: Row) => o.id === po.id).lines.length, some.length)
})

test('a packing list becomes one lot for each code, books what single receipts book, and never exceeds the order', async () => {
  const w = t.w.ID, { sku } = w, buying = await t.view('ID', 'buyer', 'purchasing'), supplier = buying.suppliers.find((x: Row) => x.state === 'approved' && x.expires > buying.now).id
  t.now += 1000; const po = await t.do('ID', 'buyer', 'po.save', { supplier, lines: [{ sku: sku.S01, ordered: 30, unit_cost: 85000 }, { sku: sku.P01, ordered: 5, unit_cost: 9000 }] }), order = async () => (await t.view('ID', 'warehouse', 'purchasing')).orders.find((o: Row) => o.id === po.id), items = (await order()).lines.map((l: Row) => ({ sku: l.sku, code: l.code, due: l.ordered - l.received })), code = (id: string) => items.find((k: Row) => k.sku === id).code, map = { code: 0, lot: 1, good: 2, damaged: 3, expiry: 4 }
  const rows = readText(`SKU,Lot,Qty,Damaged,Expiry\n${code(sku.S01)},PL-1,10,,31/12/2028\n${code(sku.S01)},PL-1,10,1,31/12/2028\n${code(sku.S01)},PL-2,4,0,31/01/2029\n${code(sku.S01)},PL-2,1,0,01/02/2029\n${code(sku.P01)},PL-3,5,,\nNOPE,PL-4,5,,`)[0].rows, got = packLines(rows, 1, map, 'dmy', items)
  assert.deepEqual(got.lots, [{ sku: sku.S01, code: 'PL-1', good: 20, damaged: 1, expiry: '2028-12-31' }, { sku: sku.S01, code: 'PL-2', good: 4, damaged: 0, expiry: '2029-01-31' }, { sku: sku.P01, code: 'PL-3', good: 5, damaged: 0 }]); assert.deepEqual([got.left.map((l: Row) => l.row), got.over, got.units, got.waits], [[5, 7], [], 30, 5])
  assert.deepEqual(packLines(readText(`a,b,c\n${code(sku.P01)},X,6`)[0].rows, 1, { ...map, damaged: -1, expiry: -1 }, 'dmy', items).over, [code(sku.P01)])
  const send = { location: w.store, po: po.id, rows: got.lots }, go = (o: object, who = 'warehouse') => t.do('ID', who, 'lot.load', { ...send, ...o })
  await refuses(go({}), 'OWNERSHIP'); await refuses(go({ ownership: 'purchased' }, 'cashier'), 'FORBIDDEN'); await refuses(go({ ownership: 'purchased', rows: [send.rows[0], send.rows[0]] }), 'TWICE'); await refuses(go({ ownership: 'purchased', rows: [{ sku: sku.P01, code: 'X', good: 6 }] }), 'OVER_ORDER'); await refuses(go({ rows: [{ sku: sku.S02, code: 'X', good: 1 }] }), 'PO')
  assert.deepEqual(await go({ ownership: 'purchased' }), { lots: 3, units: 30, review: [] })
  const lots = await t.db.all("SELECT l.*,(SELECT sum(qty) FROM stock WHERE lot=l.id AND bucket='quarantine') good,(SELECT sum(qty) FROM stock WHERE lot=l.id AND bucket='damaged') bad,(SELECT sum(amount) FROM journal_line n JOIN journal j ON j.id=n.journal WHERE j.ref='receive:'||l.id AND account='inventory') worth,(SELECT sum(amount) FROM journal_line n JOIN journal j ON j.id=n.journal WHERE j.ref='receive:'||l.id) net FROM lot l WHERE po=? ORDER BY code", po.id)
  assert.deepEqual(lots.map(l => [l.code, l.ownership, l.state, l.good, l.bad, l.worth, l.net]), [['PL-1', 'own', 'quarantine', 20, 1, 21 * 85000, 0], ['PL-2', 'own', 'quarantine', 4, null, 4 * 85000, 0], ['PL-3', 'purchased', 'quarantine', 5, null, 45000, 0]]); assert.equal(lots[0].expiry, Date.parse('2028-12-31'))
  assert.deepEqual((await order()).lines.map((l: Row) => [l.ordered, l.received]).sort(), [[30, 25], [5, 5]]); t.now += 1000
  assert.deepEqual((await go({ rows: [{ sku: sku.S01, code: 'PL-2', good: 5 }] })).review, ['PL-2']); assert.equal((await order()).state, 'closed'); assert(await t.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='issue' AND json_extract(data,'$.topic') LIKE '%PL-2%' OR kind='issue' AND subject LIKE 'lotcode:%'", w.entity)); t.now += 1000; await refuses(go({ rows: [{ sku: sku.S01, code: 'PL-9', good: 1 }] }), 'PO')
})

test('tracking numbers find their parcel by our number or the shop\'s, and a doubtful one is left to a person', () => {
  const parcels = [{ id: 'a', number: 'ON-1', ext: null }, { id: 'b', number: 'ON-2', ext: '2412ABC' }, { id: 'c', number: 'ON-3' }, { id: 'd', number: 'ON-3' }, { id: 'e', number: 'ON-5' }, { id: 'f', number: 'ON-6' }], got = trackLines(readText('Order,Resi\non-1,JX0001\n2412abc,JX0002\nON-3,JX0003\nON-9,JX0004\nON-5,JX0005\nON-6,JX0005\nON-1,JX0006\nON-2,')[0].rows, 1, { order: 0, tracking: 1 }, parcels)
  assert.deepEqual(got.lines, [{ id: 'a', number: 'ON-1', tracking: 'JX0001' }, { id: 'b', number: 'ON-2', tracking: 'JX0002' }]); assert.deepEqual(got.left.map((l: Row) => l.row), [4, 5, 6, 7, 8, 9])
})
