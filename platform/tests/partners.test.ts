// Market dossiers, sales holds, purchase orders and supplier returns, on a real D1 engine.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { blank, migrations, open, refuses, statements } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() })
after(async () => { await t.close() })
const stock = (sku: string, extra: object) => t.do('ID', 'warehouse', 'lot.receive', { location: t.w.ID.store, sku, code: 'PT-' + Math.random().toString(36).slice(2, 8), good: 2, damaged: 0, ...extra })

test('R036 a recount replaces only the waiting count of the same person', async () => {
  const w = t.w.ID, count = (who: string, counted: number) => t.do('ID', who, 'count.submit', { location: w.store, lot: w.lot.S01, counted }), open = async () => (await t.db.all("SELECT counted FROM stock_count WHERE lot=? AND state='open' ORDER BY counted", w.lot.S01)).map(x => x.counted)
  await count('warehouse', 1); await count('manager', 2); assert.deepEqual(await open(), [1, 2]); await count('warehouse', 3); assert.deepEqual(await open(), [2, 3])
})
test('one paper covers a delivery, a second person releases its lots together, and every check of a single release holds', async () => {
  const w = t.w.ID, supplier = w.doc['supplier.veil'], sku = w.sku.P01, get = async (o: object = {}) => (await stock(sku, { ownership: 'purchased', supplier, unit_cost: 1000, ...o })).id as string, ids = [await get(), await get({ damaged: 1 }), await get()], own = (await stock(w.sku.S01, { ownership: 'own', unit_cost: 1000 })).id
  const data = { packaging: 'match', lot_evidence: 'Codes read on every carton', provenance: 'Invoice 77', expiry_checked: true }, vouch = (lots: string[], who = 'buyer', d: object = data) => t.do('ID', who, 'lots.vouch', { lots, data: d }), waiting = async (who = 'safety') => ((await t.view('ID', who, 'lotpapers')).items as any[]).filter(l => ids.includes(l.id))
  await refuses(vouch([own]), 'LOTS_CHANGED'); await refuses(vouch([ids[0], ids[0]]), 'TWICE'); await refuses(vouch(ids, 'cashier'), 'FORBIDDEN'); await refuses(vouch(ids, 'buyer', { ...data, packaging: 'maybe' }), 'INPUT'); assert.equal((await waiting()).filter(l => !l.doc).length, 3)
  assert.deepEqual(await vouch(ids.slice(0, 2)), { lots: 2 }); await refuses(vouch(ids), 'LOTS_CHANGED'); await vouch([ids[2]], 'buyer', { ...data, provenance: 'Invoice 78' })
  const seen = await waiting(), row = (id: string) => { const l = seen.find(x => x.id === id); return { id, rev: l.rev, doc: l.doc, doc_rev: l.doc_rev } }, clear = (lots: object[], who = 'safety') => t.do('ID', who, 'lots.clear', { lots, reason: 'Read' }), pair = [row(ids[0]), row(ids[1])]
  await refuses(clear(ids.map(row)), 'PAPERS_DIFFER'); await refuses(clear([{ ...pair[0], doc_rev: 2 }]), 'LOTS_CHANGED'); await refuses(clear([{ ...pair[0], doc: pair[1].doc }]), 'LOTS_CHANGED'); await refuses(clear(pair, 'buyer'), 'FORBIDDEN')
  assert.deepEqual(await clear(pair), { lots: 2 }); const now = await t.db.all("SELECT l.state,(SELECT qty FROM stock WHERE lot=l.id AND bucket='available') free,(SELECT qty FROM stock WHERE lot=l.id AND bucket='damaged') bad,(SELECT state FROM doc WHERE subject=l.id AND kind='authenticity') paper,(SELECT count(*) FROM doc_rev v JOIN doc d ON d.id=v.id WHERE d.subject=l.id) steps FROM lot l WHERE id IN (?,?) ORDER BY bad", ids[0], ids[1])
  assert.deepEqual(now, [{ state: 'released', free: 2, bad: null, paper: 'approved', steps: 3 }, { state: 'released', free: 2, bad: 1, paper: 'approved', steps: 3 }]); await refuses(clear(pair), 'LOTS_CHANGED'); assert.deepEqual((await waiting()).map(l => l.id), [ids[2]])
  // A mismatch never releases, and neither the writer nor the receiver of a lot approves it.
  const odd = await get(); await vouch([odd], 'buyer', { ...data, packaging: 'mismatch' }); const of = async (id: string) => { const l = ((await t.view('ID', 'safety', 'lotpapers')).items as any[]).find(x => x.id === id); return [{ id, rev: l.rev, doc: l.doc, doc_rev: l.doc_rev }] }; await refuses(clear(await of(odd)), 'AUTHENTICITY')
  const received = await get(); await vouch([received]); const last = await of(received); await t.db.batch([t.db.q("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) VALUES(?,?,1,NULL,NULL,?,'quarantine','receive','x',?,?)", w.entity, received, w.store, w.who.safety.person, t.now)]); await refuses(clear(last), 'RECEIVED_BY_REVIEWER')
  await t.db.batch([t.db.q('UPDATE doc SET editor=? WHERE id=?', w.who.safety.person, last[0].doc)]); await refuses(clear(last), 'SELF_APPROVAL')
})
test('R032 suspending the current dossier stops sales even when an older one was approved', async () => {
  const w = t.w.ID, sku = w.sku.S03 ?? w.sku.S02, old = (await t.db.one("SELECT * FROM doc WHERE entity=? AND kind='dossier.ID' AND subject=? AND state='approved'", w.entity, sku))!
  const next = await t.approve('ID', 'studio', 'safety', 'dossier.ID', sku, JSON.parse(old.data))
  const approved = async () => (await t.db.all("SELECT id FROM doc WHERE entity=? AND kind='dossier.ID' AND subject=? AND state='approved'", w.entity, sku)).map(d => d.id)
  assert.deepEqual(await approved(), [next]); assert(await t.db.one("SELECT 1 FROM doc_rev WHERE id=? AND state='retired'", old.id)); assert((await t.web('ID', [{ sku, qty: 1 }])).o.id)
  await t.do('ID', 'safety', 'doc.move', { id: next, rev: (await t.db.one('SELECT rev FROM doc WHERE id=?', next))!.rev, to: 'suspended', reason: 'Label recalled' })
  await refuses(t.web('ID', [{ sku, qty: 1 }]), 'NOT_AVAILABLE')
})

test('R032 a sales hold must name something that exists', async () => {
  const hold = (scope: string, target: string) => t.do('ID', 'safety', 'switch.set', { scope, target, state: 'held', reason: 'Check' })
  await refuses(hold('sku', 'sk_typo'), 'TARGET'); await refuses(hold('house', 'ho_typo'), 'TARGET'); await refuses(hold('sku', t.w.MY.sku.S01), 'TARGET'); await refuses(hold('capability', 'sale'), 'TARGET')
  await hold('capability', 'messaging'); await hold('sku', t.w.ID.sku.S01); await refuses(t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]), 'NOT_AVAILABLE')
})

test('R026 a purchase order the supplier will not finish is closed and leaves reorder advice', async () => {
  const w = t.w.ID, sku = w.sku.P01, po = await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 12, unit_cost: 400000 }] })
  const got = { ownership: 'purchased', po: po.id }, incoming = async () => (await t.view('ID', 'buyer', 'reorder')).items.find((x: any) => x.sku === sku && x.location === w.store).incoming
  await stock(sku, got); const before = await incoming()
  await refuses(t.do('ID', 'cashier', 'po.close', { id: po.id, reason: 'Out of stock' }), 'FORBIDDEN')
  assert.deepEqual(await t.do('ID', 'buyer', 'po.close', { id: po.id, reason: 'Out of stock' }), { id: po.id, state: 'closed', short: 10 })
  assert.equal(before - await incoming(), 10); await refuses(stock(sku, got), 'PO'); await refuses(t.do('ID', 'buyer', 'po.close', { id: po.id, reason: 'Again' }), 'PO')
  const none = await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.ember'], lines: [{ sku, ordered: 3, unit_cost: 1 }] })
  assert.equal((await t.do('ID', 'buyer', 'po.close', { id: none.id, reason: 'Wrong supplier' })).state, 'cancelled')
})

test('R026 a supplier bill is due until one bank line pays it, a wrong one is put right, and none is paid twice', async () => {
  const w = t.w.ID, supplier = w.doc['supplier.ember'], today = (n: number) => new Date(t.now + n * DAY + 7 * 3600000).toISOString().slice(0, 10), see = async () => (await t.view('ID', 'finance', 'purchasing')).bills as any[]
  const po = await t.do('ID', 'buyer', 'po.save', { supplier, lines: [{ sku: w.sku.P01, ordered: 3, unit_cost: 1000 }] }); await stock(w.sku.P01, { po: po.id, ownership: 'purchased' })
  const bill = async (number: string, amount: number, due?: string) => (await t.do('ID', 'finance', 'po.invoice', { po: po.id, number, amount, ...(due ? { due } : {}) })).id as string, a = await bill('B-1', 1500, today(-1)), b = await bill('B-2', 700, today(2)), c = await bill('B-3', 50)
  assert.deepEqual((await see()).map(x => [x.id, x.asked, x.arrived]), [[a, 2250, 2000], [c, 2250, 2000], [b, 2250, 2000]], 'past due first, then the one without a day, next to what arrived')
  const job = async (who: string) => (await t.view('ID', who, 'console')).work.find((x: any) => x.id === 'bill'); assert.deepEqual([(await job('finance')).n, (await job('finance')).late], [3, 1]); assert.equal(await job('buyer'), undefined)
  await refuses(t.do('ID', 'buyer', 'po.invoice_fix', { id: b, amount: 500, reason: 'Typed wrongly' }), 'FORBIDDEN'); await t.do('ID', 'finance', 'po.invoice_fix', { id: b, amount: 500, due: today(20), reason: 'Typed wrongly' }); await t.do('ID', 'finance', 'po.invoice_fix', { id: c, amount: 0, reason: 'Withdrawn' }); assert.deepEqual((await see()).map(x => x.id), [a, b])
  const line = async (reference: string, amount: number) => { await t.do('ID', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day: today(0) }] }); return (await t.db.one('SELECT id FROM bank_entry WHERE reference LIKE ?', reference + '%'))!.id as string }, pay = (bank: string, bills: string[], as = 'supplier') => t.do('ID', 'finance', 'bank.book', { bank, as, bills })
  const one = await line('PAY-1', -2000), two = await line('PAY-2', -2000), back = await line('PAY-3', 2000), owed = await t.account('ID', 'payable:supplier')
  await refuses(pay(one, [a]), 'BANK_DIFFERENCE'); await refuses(pay(back, [a, b]), 'BANK_SIDE'); await refuses(pay(one, [a, b], 'rent'), 'BANK_SIDE'); await refuses(pay(one, [a, c]), 'TARGET'); await refuses(pay(one, [a, 'si_none']), 'TARGET')
  const other = await t.do('ID', 'buyer', 'po.save', { supplier: w.doc['supplier.veil'], lines: [{ sku: w.sku.P02, ordered: 1, unit_cost: 500 }] }), veil = (await t.do('ID', 'finance', 'po.invoice', { po: other.id, number: 'B-1', amount: 500 })).id; await refuses(pay(one, [a, veil]), 'TARGET')
  assert.equal((await Promise.allSettled([pay(one, [a, b]), pay(two, [b, a])])).filter(x => x.status === 'fulfilled').length, 1, 'two lines at the same moment pay the bills once'); assert.equal(await t.account('ID', 'payable:supplier') - owed, 2000)
  await refuses(t.do('ID', 'finance', 'po.invoice_fix', { id: a, amount: 1, reason: 'Late' }), 'BILL_PAID'); assert.deepEqual((await see()).map(x => x.id), [veil]); assert.equal((await t.do('ID', 'finance', 'po.invoice', { po: po.id, number: 'B-3', amount: 50 })).duplicate, true, 'a withdrawn number stays taken')
  assert.equal((await t.view('ID', 'finance', 'purchasing')).orders.find((o: any) => o.id === po.id).invoices.filter((i: any) => i.paid).length, 2); await refuses(t.do('MY', 'finance', 'po.invoice_fix', { id: veil, amount: 1, reason: 'x' }), 'BILL')
  await t.balanced()
})
test('R028 goods are owed to, and go back to, a supplier that exists', async () => {
  const w = t.w.ID
  await refuses(stock(w.sku.P01, { ownership: 'consignment', supplier: 'dc_typo', unit_cost: 1000 }), 'SUPPLIER')
  assert((await stock(w.sku.P01, { ownership: 'consignment', supplier: w.doc['supplier.ember'], unit_cost: 1000 })).id)
  await refuses(t.do('ID', 'warehouse', 'stock.move', { lot: w.lot.S02, location: w.store, from: 'available', to: 'supplier_return', qty: 1, reason: 'Back' }), 'OWNERSHIP')
})

test('R026 an open purchase order gets a new version, with minimums and delivery days, and keeps its receipts', async () => {
  const w = t.w.ID, supplier = w.doc['supplier.ember'], sku = w.sku.P01, line = { sku, ordered: 12, unit_cost: 400000, min_units: 6, schedule: [{ day: '2027-01-20', units: 8 }, { day: '2027-01-10', units: 4 }] }, save = (o: object) => t.do('ID', 'buyer', 'po.save', { supplier, lines: [line], ...o })
  await refuses(save({ lines: [{ ...line, ordered: 5, schedule: [] }] }), 'BELOW_MINIMUM'); await refuses(save({ lines: [{ ...line, ordered: 13 }] }), 'SCHEDULE'); await refuses(save({ lines: [line, line] }), 'DUPLICATE_LINE'); await refuses(save({ lines: [{ ...line, sku: t.w.MY.sku.P01 }] }), 'SKU')
  const po = await save({ terms: 'Net 30' }), seen = async (who = 'buyer') => (await t.view('ID', who, 'purchasing')).orders.find((o: any) => o.id === po.id); assert.equal(po.rev, 1)
  await stock(sku, { ownership: 'purchased', po: po.id, good: 5 })
  assert.deepEqual((await seen()).lines[0].schedule.map((x: any) => [x.day, x.left]), [['2027-01-10', 0], ['2027-01-20', 7]])
  const next = { id: po.id, rev: 1, reason: 'Fewer bottles', terms: 'Net 45' }
  await refuses(save({ ...next, reason: '' }), 'REASON'); await refuses(save({ ...next, rev: 2 }), 'STALE'); await refuses(save({ ...next, supplier: w.doc['supplier.veil'] }), 'SUPPLIER_CHANGED')
  await refuses(save({ ...next, lines: [{ ...line, ordered: 4, min_units: 1, schedule: [] }] }), 'BELOW_RECEIVED'); await refuses(save({ ...next, lines: [{ ...line, sku: w.sku.S01 }] }), 'BELOW_RECEIVED')
  const both = await Promise.allSettled([1, 2].map(n => save({ ...next, lines: [{ ...line, ordered: 8, schedule: [] }, { sku: w.sku.S01, ordered: n, unit_cost: 1 }] }))); assert.equal(both.filter(x => x.status === 'fulfilled').length, 1)
  const now = await seen(); assert.equal(now.rev, 2); assert.equal(now.lines.find((l: any) => l.sku === sku).received, 5); assert.equal(now.terms, 'Net 45'); assert.deepEqual(now.versions.map((v: any) => [v.rev, v.lines[0].ordered]), [[2, 8], [1, 12]])
  assert(!JSON.stringify((await seen('warehouse')).versions).includes('unit_cost'))
  assert.equal((await save({ id: po.id, rev: 2, reason: 'That is all', lines: [{ sku, ordered: 5, unit_cost: 400000 }] })).state, 'closed')
})

test('R028 consignment terms set what is owed, survive a settlement and limit returns to the supplier', async () => {
  const w = t.w.ID, supplier = w.doc['supplier.veil'], sku = w.sku.P02, deal = { commission_basis: 'share', commission_bp: 3000, return_days: 30, evidence: ['Signed terms'], expires: '2027-12-01' }
  await refuses(t.do('ID', 'buyer', 'doc.save', { kind: 'consignment', subject: supplier, data: { ...deal, commission_bp: undefined } }), 'COMMISSION'); await refuses(t.do('ID', 'buyer', 'doc.save', { kind: 'consignment', subject: w.doc['dossier.S01'], data: deal }), 'SUBJECT')
  await t.db.batch([t.db.q("UPDATE lot SET state='held' WHERE sku=?", sku)]); const terms = await t.approve('ID', 'buyer', 'finance', 'consignment', supplier, deal)
  t.now += 1000; const lot = (await stock(sku, { ownership: 'consignment', supplier, unit_cost: 70000, good: 6 })).id, file = await t.approve('ID', 'warehouse', 'safety', 'authenticity', lot, { packaging: 'match', lot_evidence: 'Photo', provenance: 'Invoice', expiry_checked: true }); assert(file)
  await t.do('ID', 'safety', 'lot.release', { id: lot, reason: 'Checked' }); assert.equal((await t.view('ID', 'finance', 'lot', { id: lot })).commission_bp, 3000); assert(!('commission_bp' in await t.view('ID', 'warehouse', 'lot', { id: lot })))
  // A later agreement does not touch goods that are already here.
  assert.notEqual(await t.approve('ID', 'buyer', 'finance', 'consignment', supplier, { ...deal, commission_bp: 9000 }), terms)
  const s = await t.sale('ID', sku, 3), line = (await t.db.one('SELECT * FROM order_line WHERE order_id=?', s.id))!, net = line.net - line.tax, item = (await t.db.one('SELECT i.* FROM consign_item i JOIN hold h ON h.id=i.ref WHERE h.order_id=?', s.id))!
  assert.deepEqual([item.gross, item.amount + item.commission, item.commission], [net, net, Math.round(net * 0.3)]); assert.equal(await t.account('ID', 'payable:consignment'), -item.amount)
  // The figures of the office show what the books hold, not the unit cost typed when the goods came in. The price list says what one more sale would leave.
  const cost = async () => ({ report: (await t.view('ID', 'finance', 'report.lines', { channel: 'pos', house: 'Studio Example' })).items.find((x: any) => x.id === line.id).cost, margin: (await t.view('ID', 'finance', 'margin')).sku.find((x: any) => x.key === 'P02').cost })
  assert.deepEqual(await cost(), { report: item.amount, margin: item.amount }); for (const x of (await t.view('ID', 'finance', 'sku', { id: sku })).margin) if (x.contribution !== null) assert.deepEqual([x.tax, x.tax + x.landed + x.contribution, x.contribution], [x.price - Math.round(x.price / 1.11), x.price, Math.round((x.price - x.tax) * 0.3)])
  const back = async () => { const r = await t.do('ID', 'cashier', 'rma.open', { order: s.id, line: line.id, qty: 1, reason: 'Unwanted', seal: 'sealed' }); await t.do('ID', 'warehouse', 'rma.receive', { id: r.id, lot, location: w.store, seal: 'sealed' }); return { id: r.id, location: w.store, reason: 'Checked' } }
  const one = await back(); await t.do('ID', 'manager', 'rma.close', { ...one, disposition: 'restock' })
  assert.equal((await cost()).margin, (await t.db.one('SELECT sum(amount) n FROM consign_item WHERE lot=?', lot))!.n)
  const owing = (await t.view('ID', 'finance', 'purchasing')).consignment.find((x: any) => x.supplier === supplier), paid = await t.dual('ID', 'finance', 'controller', 'consign.settle', { supplier, day: '2026-12-10', expect: owing.amount }), st = (await t.view('ID', 'finance', 'purchasing')).statements[0]
  assert(paid); assert.deepEqual([st.amount, st.gross - st.commission], [owing.amount, owing.amount]); assert.equal(await t.account('ID', 'payable:consignment'), 0)
  // The settlement already left the bank account in the books, so its bank line changes nothing and closes once.
  const bank = await t.account('ID', 'bank'); await t.do('ID', 'finance', 'bank.import', { account: 'MAIN', rows: ['KONSI-1', 'KONSI-2'].map(reference => ({ reference, amount: -st.amount, day: '2026-12-10' })) }); const seen = async (reference: string) => t.do('ID', 'finance', 'bank.book', { bank: (await t.db.one('SELECT id FROM bank_entry WHERE reference=?', reference))!.id, as: 'consignment', target: st.id })
  await seen('KONSI-1'); assert.equal(await t.account('ID', 'bank'), bank); await refuses(seen('KONSI-2'), 'TARGET'); assert.equal((await t.db.one("SELECT state FROM bank_entry WHERE reference='KONSI-1'"))!.state, 'matched')
  for (const disposition of ['restock', 'supplier']) await t.do('ID', 'manager', 'rma.close', { ...await back(), disposition })
  assert.equal((await t.db.one("SELECT sum(amount) n FROM consign_item WHERE lot=?", lot))!.n, 0); assert.equal((await t.db.one("SELECT count(*) n FROM consign_item WHERE lot=? AND adjusts=?", lot, st.id))!.n, 2)
  assert.equal((await t.db.one('SELECT amount FROM consign_statement WHERE id=?', st.id))!.amount, st.amount)
  const send = () => t.do('ID', 'warehouse', 'stock.move', { lot, location: w.store, from: 'available', to: 'supplier_return', qty: 1, reason: 'Unsold' }); await send()
  t.now += 31 * DAY; await refuses(send(), 'RETURN_WINDOW')
})

test('R026 purchase orders made before versions existed are copied into the history', async () => {
  const b = await blank(), run = (files: string[]) => b.env.DB.batch(files.flatMap(f => statements(String(readFileSync(migrations + f)))).map(q => b.env.DB.prepare(q))), all = readdirSync(migrations).sort()
  try {
    await run(all.filter(f => f < '0021'))
    await b.env.DB.batch(["INSERT INTO entity(id,name,market,currency) VALUES('e','E','ID','IDR')", "INSERT INTO doc(id,entity,kind,subject,state,rev,data,editor,updated) VALUES('d','e','supplier','','approved',1,'{}','p',1)", "INSERT INTO po(id,entity,supplier,number,rev,state,currency,terms) VALUES('p1','e','d','PO-1',1,'open','IDR','Net 30')", "INSERT INTO po_line(po,sku,ordered,received,unit_cost) VALUES('p1','a',5,2,10)"].map(q => b.env.DB.prepare(q)))
    await run(all.filter(f => f >= '0021'))
    const v = await b.env.DB.prepare('SELECT * FROM po_rev').first<any>(); assert.deepEqual(JSON.parse(v.body), { terms: 'Net 30', lines: [{ sku: 'a', ordered: 5, unit_cost: 10, min_units: 1, schedule: [] }] })
  } finally { await b.close() }
})

test('every journal balances and no stock is negative', () => t.balanced())
