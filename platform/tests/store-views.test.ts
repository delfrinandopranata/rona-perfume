import test from 'node:test'
import assert from 'node:assert/strict'
import { staff } from '../tools/seed.ts'
import { DAY } from '../server/core.ts'
import { transports } from '../server/adapters.ts'
import { open, refuses } from './rig.ts'

test('store reads answer for both markets and keep cost, scope and other sellers out', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], other = t.w[m === 'ID' ? 'MY' : 'ID']
      assert.equal((await t.view(m, 'marketing', 'scent', { id: w.scent.pagi })).copy.length, 3)
      await refuses(t.view(m, 'marketing', 'scent', { id: other.scent.pagi }), 'SCENT')
      await refuses(t.view(m, 'safety', 'lot', { id: other.lot.S01 }), 'LOT')
      const lot = await t.view(m, 'warehouse', 'lot', { id: w.lot.V01 })
      assert(!('unit_cost' in lot)); assert.equal(lot.inside[0].code, 'TRIO-1'); assert(lot.movements.length > 1)
      const till = await t.view(m, 'cashier', 'lot', { id: w.lot.S01 }); assert.equal(till.movements.length, 0); assert.equal(till.deep, false)
      assert('unit_cost' in await t.view(m, 'buyer', 'lot', { id: w.lot.S01 }))
      const book = await t.view(m, 'finance', 'prices'); assert(book.items.find((x: any) => x.code === 'S01').live)
      assert((await t.view(m, 'safety', 'compliance')).items.every((x: any) => x.state === 'approved'))
      const kit = (await t.view(m, 'studio', 'discovery')).kits[0]; assert.equal(kit.recipe.length, 3); assert.equal(kit.possible.find((x: any) => x.location === w.store).units, 28)
      assert.equal((await t.view(m, 'warehouse', 'purchasing')).money, false)
      assert((await t.view(m, 'manager', 'operators')).items.length >= 2)
      await refuses(t.view(m, 'cashier', 'prices'), 'FORBIDDEN'); await refuses(t.view(m, 'cashier', 'shifts'), 'FORBIDDEN')
    }
  } finally { await t.close() }
})
test('dispatch, returns and shifts follow one pickup order and one counter sale', async () => {
  const t = await open()
  try {
    const w = t.w.ID, { o } = await t.web('ID', [{ sku: w.sku.S01, qty: 2 }])
    const row = () => t.view('ID', 'warehouse', 'dispatch').then(d => d.orders.find((x: any) => x.id === o.id))
    assert.equal((await row()).to_pick, 2); const walk = async (who = 'warehouse') => (await t.view('ID', who as any, 'round')).items; assert.equal((await walk()).length, 0, 'an unpaid order is not fetched')
    await t.pay('ID', o.id, 778000)
    // One line for a lot, however many orders need it. The soonest deadline is on top of the packing list.
    const { o: next, q } = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }]); await t.pay('ID', next.id, q.total); const [line1, ...rest] = await walk(); assert.equal(rest.length, 0); assert.equal(line1.units, 3); assert.deepEqual(line1.orders.map((x: any) => x.qty).sort(), [1, 2]); assert.equal((await walk('cashier2')).length, 0)
    await t.db.batch([t.db.q('UPDATE orders SET expires=? WHERE id=?', t.now + 1000, next.id)]); assert.equal((await t.view('ID', 'warehouse', 'dispatch')).orders[0].id, next.id)
    await t.pick('ID', o.id); assert.deepEqual((await walk()).map((x: any) => x.units), [1]); assert.equal((await row()).loose.length, 1); assert.deepEqual([(await row()).to_pick, (await row()).picked], [0, 2])
    // The second store's cashier has no view of the first store's work.
    assert.equal((await t.view('ID', 'cashier2', 'dispatch')).orders.length, 0)
    const s = await t.sale('ID', w.sku.S02), line = (await t.view('ID', 'cashier', 'order', { id: s.id })).lines[0].id
    await t.do('ID', 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
    const r = (await t.view('ID', 'cashier', 'returns')).items[0]; assert.equal(r.sold[0].lot, w.lot.S02); assert.equal((await t.view('ID', 'cashier2', 'returns')).items.length, 0)
    await t.do('ID', 'cashier', 'shift.close', { shift: s.shift, counted: 0 })
    const sh = (await t.view('ID', 'finance', 'shifts')).items[0]; assert.equal(sh.state, 'variance'); assert.equal(sh.expected - sh.counted, s.total)
  } finally { await t.close() }
})
test('R104 a printed label keeps its text while reprints and spoiled labels add up', async () => {
  const t = await open()
  try {
    const d = await t.do('ID', 'adviser', 'doc.save', { kind: 'personal', subject: 'or_x', data: { order: 'or_x', label: 'For Sari', covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } }), move = (who: any, to: string) => t.do('ID', who, 'doc.move', { id: d.id, rev: 1, to, reason: 'Checked' })
    await refuses(t.do('ID', 'adviser', 'label.reprint', { id: d.id, rev: 1, wasted: 1, reason: 'Smudged' }), 'DOC')
    await move('adviser', 'review'); await move('manager', 'approved'); await move('adviser', 'printed')
    const r = await t.do('ID', 'adviser', 'label.reprint', { id: d.id, rev: 1, wasted: 2, reason: 'Smudged' }); await refuses(t.do('ID', 'adviser', 'label.reprint', { id: d.id, rev: 1, wasted: 1, reason: 'Again' }), 'STALE'); assert.equal(r.rev, 2)
    const x = await t.view('ID', 'adviser', 'doc', { id: d.id }); assert.equal(x.state, 'printed'); assert.deepEqual([x.data.label, x.data.reprints, x.data.waste], ['For Sari', 1, 2]); await refuses(t.do('ID', 'cashier', 'label.reprint', { id: d.id, rev: 2, wasted: 0, reason: 'x' }), 'FORBIDDEN')
  } finally { await t.close() }
})
test('R036 a matching count needs nobody, a recount replaces the waiting one but cannot hide a shortage, and the sheet hides quantities', async () => {
  const t = await open()
  try {
    const w = t.w.ID, count = (n: number, who: any = 'warehouse') => t.do('ID', who, 'count.submit', { location: w.store, lot: w.lot.S01, counted: n }), waiting = async () => (await t.view('ID', 'manager', 'lots')).counts
    const sheet = (await t.view('ID', 'warehouse', 'sheet', { location: w.store })).items; assert(sheet.some((l: any) => l.id === w.lot.S01)); assert(!/"(qty|stock|book)"/.test(JSON.stringify(sheet))); await refuses(t.view('ID', 'marketing', 'sheet', { location: w.store }), 'FORBIDDEN')
    const book = (await t.view('ID', 'manager', 'lots', { q: 'S01' })).items.find((l: any) => l.id === w.lot.S01).stock.find((s: any) => s.location === w.store && s.bucket === 'available').qty
    assert.deepEqual(Object.keys(await count(book)), ['id']); assert.equal((await waiting()).length, 0)
    await count(book - 3); await count(book - 1); const open1 = await waiting(); assert.deepEqual(open1.map((c: any) => c.counted), [book - 1]); await count(book); assert.deepEqual((await waiting()).map((c: any) => c.counted).sort(), [book - 1, book])
  } finally { await t.close() }
})
test('R053 a 12-digit UPC and the same number with a leading zero are one product', async () => {
  const t = await open()
  try {
    const w = t.w.ID; await t.do('ID', 'buyer', 'alias.add', { kind: 'barcode', value: '036000291452', target: w.sku.S01 })
    for (const code of ['036000291452', '0036000291452']) assert.equal((await t.view('ID', 'cashier', 'scan', { code })).id, w.sku.S01)
    await t.do('ID', 'buyer', 'alias.add', { kind: 'barcode', value: '0036000291452', target: w.sku.S02 }); await refuses(t.view('ID', 'cashier', 'scan', { code: '036000291452' }), 'SCAN_REVIEW')
  } finally { await t.close() }
})
test('store lists give a scent its family colour and a partner brand none', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], lots = (await t.view(m, 'warehouse', 'lots')).items, items = (await t.view(m, 'cashier', 'catalogue')).items, field = (rows: any[], sku: string) => rows.find(r => (r.sku ?? r.id) === sku)?.field
      for (const rows of [lots, items]) { assert.equal(field(rows, w.sku.S01), 'fresh'); assert.equal(field(rows, w.sku.S02), 'floral'); assert.equal(field(rows, w.sku.P01), 'house') }
    }
  } finally { await t.close() }
})
test('R039 an adviser sees, is reminded of and closes the testers of their own outlet only', async () => {
  const t = await open()
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], who = w.who.adviser.staff, mine = await t.do(m, 'manager', 'tester.open', { location: w.store, lot: w.lot.S01, check_days: 7 }), at = (await t.db.one('SELECT id FROM location WHERE entity=? AND id<>? LIMIT 1', w.entity, w.store))!.id
      await t.db.batch([t.db.q("INSERT INTO tester(id,entity,lot,location,opened,check_at,state) VALUES(?,?,?,?,1,1,'open')", 'ts_other' + m, w.entity, w.lot.S01, at), t.db.q('UPDATE tester SET check_at=1 WHERE id=?', mine.id)])
      await t.db.batch([t.db.q("UPDATE staff_grant SET location=? WHERE staff=? AND role='adviser'", w.store, who)])
      assert.deepEqual((await t.view(m, 'adviser', 'discovery')).testers.map((x: any) => x.id), [mine.id])
      const todo = (await t.view(m, 'adviser', 'console')).work.find((x: any) => x.id === 'tester'); assert.equal(todo.n, 1); assert.equal(todo.href, '/staff/discovery?part=testers')
      await refuses(t.do(m, 'adviser', 'tester.close', { id: 'ts_other' + m, outcome: 'Empty' }), 'LOCATION'); await t.do(m, 'adviser', 'tester.close', { id: mine.id, outcome: 'Empty' })
      assert.equal((await t.view(m, 'adviser', 'discovery')).testers.length, 0)
    }
  } finally { await t.close() }
})
test('R006 a store manager sees the counts, transfers and payments of that store only', async () => {
  const t = await open()
  try {
    const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'far', [['manager', w.second!]], t.now)
    await t.do('ID', 'warehouse', 'count.submit', { location: w.store, lot: w.lot.S01, counted: 1 }); await t.do('ID', 'warehouse', 'transfer.send', { lot: w.lot.S01, from: w.store, to: w.warehouse, qty: 1 })
    const { o } = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }]); for (const [id, order] of [['tn_ours', o.id], ['tn_loose', null]]) await t.env.DB.prepare("INSERT INTO tender(id,entity,order_id,merchant,kind,amount,currency,state,note,person,day,at) SELECT ?1,?2,?3,(SELECT id FROM merchant WHERE entity=?2 LIMIT 1),'transfer',1000,'IDR','review','unverified','pe_x','2026-01-01',?4").bind(id, w.entity, order, t.now).run()
    const near = await t.view('ID', 'manager', 'lots'), away = await t.view('ID', 'far', 'lots'), ids = async (who: string) => (await t.view('ID', who, 'tenders')).review.map((x: any) => x.id).sort()
    assert.equal(near.counts.length, 1); assert.equal(near.transfers.length, 1); assert.deepEqual([away.counts, away.transfers], [[], []])
    assert.deepEqual(await ids('finance'), ['tn_loose', 'tn_ours']); assert.deepEqual(await ids('far'), [])
  } finally { await t.close() }
})
test('money the bank took is a stated charge, and money that came in still needs its payment', async () => {
  const t = await open()
  try {
    await t.do('MY', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference: 'FEE DEC', amount: -1200, day: '2026-12-10' }, { reference: 'IN-1', amount: 500, day: '2026-12-10' }] })
    const bank = (await t.view('MY', 'finance', 'settlements')).bank, fee = bank.find((b: any) => b.amount < 0).id, came = bank.find((b: any) => b.amount > 0).id
    await refuses(t.do('MY', 'finance', 'bank.match', { bank: came, targets: [], note: 'Found money' }), 'TARGET')
    await refuses(t.do('MY', 'finance', 'bank.match', { bank: fee, targets: [], fee: 1200 }), 'NOTE'); await refuses(t.do('MY', 'finance', 'bank.match', { bank: fee, targets: [], fee: 1100, note: 'Monthly fee' }), 'BANK_DIFFERENCE')
    const was = await t.account('MY', 'fees:merchant'); await t.do('MY', 'finance', 'bank.match', { bank: fee, targets: [], fee: 1200, note: 'Monthly fee' }); assert.equal(await t.account('MY', 'fees:merchant') - was, 1200)
    await refuses(t.do('MY', 'finance', 'bank.match', { bank: fee, targets: [], fee: 1200, note: 'Again' }), 'BANK')
  } finally { await t.close() }
})
test('two people who book the same bank line, or the same cash, at the same moment book it once', async () => {
  const t = await open()
  try {
    const w = t.w.MY; w.who.finance2 = await staff(t.env, w.entity, 'finance2', [['finance']], t.now)
    await t.do('MY', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference: 'RENT', amount: -900, day: '2026-12-10' }, { reference: 'ATM', amount: -700, day: '2026-12-10' }, { reference: 'CASH-1', amount: 700, day: '2026-12-10' }, { reference: 'CASH-2', amount: 700, day: '2026-12-10' }] })
    const line = async (reference: string) => (await t.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference LIKE ?', w.entity, reference + '%'))!.id, both = async (a: Record<string, unknown>, b: Record<string, unknown>) => (await Promise.allSettled([t.do('MY', 'finance', 'bank.book', a), t.do('MY', 'finance2', 'bank.book', b)])).filter(x => x.status === 'fulfilled').length
    const rent = { bank: await line('RENT'), as: 'rent', note: 'December' }; assert.equal(await both(rent, rent), 1); assert.equal(await t.account('MY', 'expense:rent'), 900)
    const held = await t.account('MY', 'cash') + await t.account('MY', 'safe'); assert.equal(held, 0, 'no cash in the books yet'); await t.do('MY', 'finance', 'bank.book', { bank: await line('ATM'), as: 'cash' })
    assert.equal(await both({ bank: await line('CASH-1'), as: 'cash' }, { bank: await line('CASH-2'), as: 'cash' }), 1); assert.equal(await t.account('MY', 'safe'), 0); await t.balanced()
  } finally { await t.close() }
})
test('bank lines with the same words are kept apart by day and amount, and a file loaded twice adds nothing', async () => {
  const t = await open()
  try {
    const fee = (day: string, amount = -1000) => ({ reference: 'ADMIN FEE', amount, day }), load = (...rows: any[]) => t.do('MY', 'finance', 'bank.import', { account: 'MAIN', rows }), dec = [fee('2026-12-10'), fee('2026-12-10'), fee('2026-12-10', -50), { reference: 'IN-1', amount: 500, day: '2026-12-10' }]
    assert.deepEqual(await load(fee('2026-11-10')), { added: 1, kept: 0 }); assert.deepEqual(await load(...dec), { added: 4, kept: 0 }); assert.deepEqual(await load(...dec), { added: 0, kept: 4 }); assert.deepEqual(await load(fee('2026-11-10'), ...dec, fee('2026-12-11')), { added: 1, kept: 5 })
    const bank = (await t.view('MY', 'finance', 'settlements')).bank.filter((b: any) => b.amount < 0); assert.equal(bank.length, 5); assert(bank.every((b: any) => b.reference === 'ADMIN FEE'), 'the bank’s own words are shown')
    const both = await Promise.allSettled([load({ reference: 'NEW', amount: 1, day: '2026-12-10' }), load({ reference: 'NEW', amount: 2, day: '2026-12-10' })]), n = both.filter(x => x.status === 'fulfilled').length; assert(n >= 1); assert.equal((await t.view('MY', 'finance', 'settlements')).bank.filter((b: any) => b.reference === 'NEW').length, n, 'two people at once lose nothing in silence')
  } finally { await t.close() }
})
test('records are counted for the people who may read them, and named by what they are about', async () => {
  const t = await open()
  try {
    const lot = t.w.ID.lot.S01, count = async (who: string, kind: string, m: 'ID' | 'MY' = 'ID') => (await t.view(m, who, 'records')).items.find((x: any) => x.kind === kind), was = (await count('safety', 'lotfile'))?.review ?? 0, there = (await count('safety', 'lotfile', 'MY'))?.review ?? 0
    const d = await t.do('ID', 'studio', 'doc.save', { kind: 'lotfile', subject: lot, data: { batch: 'B-1', quality: 'pass', retention_sample: 'Shelf 1', packaging_copy: 'P-1', documents: ['coa.pdf'] } }); await t.do('ID', 'studio', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' })
    assert.equal((await count('safety', 'lotfile')).review, was + 1); assert.equal((await count('safety', 'lotfile', 'MY'))?.review ?? 0, there, 'the other company sees nothing of it')
    const row = (await t.view('ID', 'safety', 'docs', { kind: 'lotfile' })).items.find((x: any) => x.id === d.id), code = (await t.view('ID', 'safety', 'lot', { id: lot })).code; assert.equal(row.about, code)
    for (const who of ['cashier', 'finance', 'buyer', 'owner']) for (const x of (await t.view('ID', who, 'records')).items) await t.view('ID', who, 'docs', { kind: x.kind })
    assert.equal(await count('cashier', 'adverse'), undefined)
  } finally { await t.close() }
})
test('a price that waits for approval shows the price it would replace', async () => {
  const t = await open()
  try {
    const now = (await t.view('MY', 'finance', 'prices')).items.find((x: any) => x.code === 'S01').prices[0].amount; await t.do('MY', 'finance', 'price.set', { sku: t.w.MY.sku.S01, amount: 3200, reason: 'Clearance' })
    const a = (await t.view('MY', 'owner', 'approvals')).items.find((x: any) => x.op === 'price.set' && x.state === 'pending'); assert.equal(a.was, now); assert.equal(a.summary.amount, 3200)
  } finally { await t.close() }
})
test('whoever approves sees the amount, the lot or the shop behind each request, and never only a key', async () => {
  const t = await open(), was = transports.lazada; transports.lazada = {} as any
  try {
    for (const m of ['ID', 'MY'] as const) {
      const w = t.w[m], s = await t.sale(m, w.sku.S01), o = await t.view(m, 'cashier', 'order', { id: s.id }), pay = o.tenders[0], supplier = (await t.db.one("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND kind='supplier' LIMIT 1", w.entity))!, shop = (await t.db.one("SELECT id,provider,route,shop,'shadow' mode FROM connection WHERE entity=? AND provider='lazada' LIMIT 1", w.entity))!
      const [a, b] = ['cu_from' + m.toLowerCase(), 'cu_into' + m.toLowerCase()]; await t.db.batch([t.db.q("INSERT INTO customer(id,entity,name,verified,at) VALUES(?1,?3,'Sari',1,1),(?2,?3,'Sari W',1,1)", a, b, w.entity), t.db.q("INSERT INTO points(entity,customer,delta,kind,ref,at) VALUES(?,?,70,'earned',?,1)", w.entity, a, a), t.db.q("INSERT INTO recall(id,entity,lot,reason,state,affected,at) VALUES(?,?,?,'Leak','open',3,1)", 'rc_' + m, w.entity, w.lot.S01)])
      const asked = async (who: string, op: string, input: any, by = 'owner') => { const { pending } = await t.do(m, who as any, op, input); assert.ok(pending, op); return (await t.view(m, by as any, 'approvals')).items.find((x: any) => x.id === pending) }
      await t.db.batch([t.db.q("UPDATE tender SET state='review',note='late' WHERE id=?", pay.id), t.db.q("UPDATE connection SET mode='shadow',grant_state='verified',grant_expires=?,tested=1 WHERE id=?", t.now + 90 * DAY, shop.id)]); await t.approve(m, 'channels', 'owner', 'contract', shop.provider, { provider: shop.provider, market: m, integration: 'own_seller', document: 'Synthetic', version: '1', captured: '2026-12-01', operations: ['order_read'], expires: '2027-06-01' })
      const back = await asked('finance', 'tender.return', { id: pay.id, reference: 'BACK-1', reason: 'Paid twice' }); assert.deepEqual([back.summary.amount, back.summary.kind, back.names[back.summary.order], back.summary.id], [pay.amount, pay.kind, o.number, undefined]); assert.equal(back.asker, (await t.db.one('SELECT name FROM staff WHERE id=?', w.who.finance.staff))!.name)
      const close = await asked('safety', 'recall.close', { id: 'rc_' + m, preventive: 'New caps' }); assert.equal(close.names[close.summary.lot], (await t.db.one('SELECT code FROM lot WHERE id=?', w.lot.S01))!.code); assert.equal(close.summary.affected, 3); assert.equal(close.summary.still_held, await t.qty(w.lot.S01!, 'available') + await t.qty(w.lot.S01!, 'reserved'), 'whoever agrees sees what is still in the building')
      const run = await asked('channels', 'connection.mode', { id: shop.id, to: 'limited', ops: ['order_read'], reason: 'Trial went well' }); assert.equal(run.names[run.summary.connection], `route:${shop.route}:${shop.shop}`); assert.equal(run.summary.from, shop.mode)
      await t.db.batch([t.db.q('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,1000,0,0,?)', 'owed-' + m, w.entity, supplier.id, w.lot.P01, t.now)])
      const settle = await asked('finance', 'consign.settle', { supplier: supplier.id, day: '2026-12-10', expect: 1000 }); assert.equal(settle.names[supplier.id], supplier.name)
      // Customers are named for the people who look after them, and stay a key for everyone else.
      const join = await asked('care', 'customer.merge', { from: a, into: b, evidence: 'Same person' }, 'manager'); assert.equal(join.summary.points, 70); assert.equal(join.names[a], 'Sari'); assert.equal((await t.view(m, 'owner', 'approvals')).items.find((x: any) => x.id === join.id).names[a], undefined)
    }
  } finally { transports.lazada = was; await t.close() }
})

test('staff read times on the clock of their own store, or of the capital when they work in several', async () => {
  const t = await open(); try {
    const w = t.w.ID; await t.db.batch([t.db.q("UPDATE location SET tz='Asia/Makassar' WHERE id=?", w.second!)]); w.who.bali = await staff(t.env, w.entity, 'id.bali', [['cashier', w.second!]], t.now); w.who.both = await staff(t.env, w.entity, 'id.both', [['cashier', w.second!], ['cashier', w.store]], t.now)
    assert.deepEqual(await Promise.all(['bali', 'both', 'cashier', 'owner'].map(async who => (await t.view('ID', who, 'me')).tz)), ['Asia/Makassar', 'Asia/Jakarta', 'Asia/Jakarta', 'Asia/Jakarta']); assert.equal((await t.view('MY', 'owner', 'me')).tz, 'Asia/Kuala_Lumpur')
  } finally { await t.close() }
})
