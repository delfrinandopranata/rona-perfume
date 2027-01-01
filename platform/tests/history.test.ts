// The free plan counts every row a query looks at. Everyday work must cost the same after years of sales.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as pub from '../server/public.ts'
import { sweep } from '../server/jobs.ts'
import { handle } from '../server/index.ts'
import { DAY, meter, unsettled } from '../server/core.ts'
import { measure, prepare } from '../tools/load.ts'
import { open } from './rig.ts'

test('R014 no everyday read or command costs more after five times the history', async () => {
  const t = await open()
  try {
    const h = await prepare(t); await h.grow(800); await h.move(200); const young = await measure(t, h); await h.grow(4000, 800); await h.move(1000, 200); const old = await measure(t, h)
    // These cover a chosen period or the newest rows up to a stated limit, so they grow with trade, not with age. The figures above the lots count what the stores hold.
    const period = /^(report|trend|reorder|books|ledger|orders|customers|audit|trace|payoutorders, open|lot |lotsums|shop list, new|console|membership)/, worse = old.filter(x => { const y = young.find(z => z.name === x.name)!; return x.read > (period.test(x.name) ? 60000 : y.read + 200) })
    assert.deepEqual(worse, []); assert(old.every(x => Number.isFinite(x.read)), 'a read did not come back')
    // The work list reads the units in quarantine to tell those that nobody decides on from those with a job already: two rows for each, as long as they stand there.
    for (const [name, most] of Object.entries({ 'work (manager)': 80, 'pos.sale': 250, 'shop quote': 100, 'shop order': 150, 'shop list': 10, 'orders, part of a number (manager)': 2100 })) { const { read } = old.find(x => x.name === name)!; assert(read <= most, `${name} ${read}`) }
    // The running totals say what the records say.
    const said = await t.db.all('SELECT entity,kind,key,period,n,amount FROM running WHERE n>0 ORDER BY 1,2,3,4')
    const real = await t.db.all("SELECT * FROM (SELECT j.entity,'ledger' kind,l.account key,substr(j.day,1,7) period,count(*) n,sum(l.amount) amount FROM journal_line l JOIN journal j ON j.id=l.journal GROUP BY 1,3,4 UNION ALL SELECT entity,'journal','',substr(day,1,7),count(*),0 FROM journal GROUP BY 1,4 UNION ALL SELECT entity,'points',kind,'',count(*),sum(delta) FROM points GROUP BY 1,3 UNION ALL SELECT entity,'benefit',kind||':'||state,'',count(*),sum(value) FROM benefit GROUP BY 1,3) ORDER BY 1,2,3,4")
    assert.deepEqual(said, real); assert(said.some(x => x.kind === 'benefit'), 'no credits in the history')
  } finally { await t.close() }
})
test('R014 one copy of the product list serves every visitor, and a price change replaces it', async () => {
  const t = await open()
  try {
    const list = async (m = 'ID') => JSON.parse(await (await handle(new Request('https://rona.example/api/v1/shop/catalogue?market=' + m), t.env, t.now)).text()), price = (l: any) => l.items.find((x: any) => x.code === 'S01').price, was = price(await list()), copies = async () => (await t.db.all("SELECT market FROM shop_page WHERE body<>''")).map(x => x.market)
    assert.deepEqual({ ...(await pub.catalogue(t.env, 'ID', t.now)) }, await list()); assert.deepEqual(await copies(), ['ID'])
    await t.db.batch([t.db.q("UPDATE price SET amount=amount+1000 WHERE entity=? AND sku=?", t.w.ID.entity, t.w.ID.sku.S01)]); assert.equal(price(await list()), was, 'the copy is used'); await list('MY')
    // A change made through the server withdraws the copy of that market only, even when an older reading arrives late.
    const cookie = 'ab'.repeat(32), { sha } = await import('../server/core.ts'); await t.db.batch([t.db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', await sha(cookie), t.w.ID.who.finance.staff, t.now, t.now + DAY, t.now, t.now)])
    t.now += 1000; const set = await handle(new Request('https://rona.example/api/v1/staff/do/price.set', { method: 'POST', headers: { cookie: '__Host-rona=' + cookie, origin: 'https://rona.example', 'x-rona': '1', 'content-type': 'application/json', 'idempotency-key': 'history-price-01' }, body: JSON.stringify({ sku: t.w.ID.sku.S01, amount: was + 5000, reason: 'New price' }) }), t.env, t.now); assert.equal(set.status, 200)
    assert.deepEqual(await copies(), ['MY']); t.now -= 500; await list(); assert.deepEqual(await copies(), ['MY'], 'a reading from before the change was kept')
    t.now += 60000; await list(); assert.deepEqual(await copies(), ['ID', 'MY']); t.now += 3600001; await t.db.batch([t.db.q("UPDATE price SET amount=777000 WHERE entity=? AND sku=?", t.w.ID.entity, t.w.ID.sku.S01)]); assert.equal(price(await list()), 777000, 'an hour later')
  } finally { await t.close() }
})
test('R014 after ten minutes only the products that moved are read again, and the list is the same as one read in full', async () => {
  const t = await open()
  try {
    const w = t.w.ID, ask = async () => { const was = meter.read, l = JSON.parse(await (await handle(new Request('https://rona.example/api/v1/shop/catalogue?market=ID'), t.env, t.now)).text()); return { l, read: meter.read - was } }
    const plain = (l: any) => ({ ...l, items: l.items.map((x: any) => ({ ...x, stock: [...x.stock].sort((a: any, b: any) => a.store < b.store ? -1 : 1) })) }), built = async () => JSON.parse((await t.db.one("SELECT built FROM shop_page WHERE market='ID'"))!.built), later = (ms = 600001) => { t.now += ms }
    const same = async (what: string) => { later(); const { l, read } = await ask(), full = (await built()).full; assert.deepEqual(plain(l), plain(await pub.catalogue(t.env, 'ID', t.now)), what); return { l, read, part: full < t.now } }
    const level = (l: any, sku: string) => l.items.find((x: any) => x.id === sku).stock.find((x: any) => x.store === w.store)?.level
    const first = await ask(), quiet = await same('nothing moved'); assert(quiet.part); assert(quiet.read < 60 && quiet.read < first.read / 3, `${first.read} then ${quiet.read}`)
    const free = (await t.db.one("SELECT qty n FROM stock WHERE lot=? AND location=? AND bucket='available'", w.lot.S01, w.store))!.n; assert.equal(level(quiet.l, w.sku.S01), 'ready')
    await t.do('ID', 'warehouse', 'stock.move', { lot: w.lot.S01, location: w.store, from: 'available', to: 'damaged', qty: free - 1, reason: 'Water damage' }); const low = await same('stock left'); assert(low.part); assert.equal(level(low.l, w.sku.S01), 'low')
    await t.sale('ID', w.sku.S01); const none = await same('the last one was sold'); assert(none.part); assert.equal(level(none.l, w.sku.S01), 'none')
    // Set aside for a marketplace, which moves no bottle.
    const other = w.sku.P01; assert.equal(level(none.l, other), 'ready'); await t.db.batch([t.db.q("INSERT INTO allocation(entity,sku,location,slice,target,confirmed,updated) VALUES(?,?,?,'shopee',100000,0,?)", w.entity, other, w.store, t.now)]); const aside = await same('set aside'); assert(aside.part); assert.equal(level(aside.l, other), 'none')
    // Whatever takes effect by the clock ends the hour early.
    const stops = async (what: string, sql: string, ...a: any[]) => { await t.db.batch([t.db.q('DELETE FROM shop_page'), t.db.q(sql, ...a)]); await ask(); assert((await built()).until <= t.now + 900000, what); await same(what); const { l, part } = await same(what); assert(!part, what); return l }
    await stops('price', "INSERT INTO price(id,entity,sku,amount,currency,starts,state) VALUES('pr_soon',?,?,123000,'IDR',?,'approved')", w.entity, other, t.now + 900000)
    await stops('approval', "UPDATE doc SET expires=? WHERE entity=? AND subject=? AND kind='dossier.ID' AND state='approved'", t.now + 900000, w.entity, w.sku.S01)
    await stops('planned stop', "INSERT INTO launch_switch(entity,scope,target,channel,state,starts,reason,owner,evidence) VALUES(?,'sku',?,'*','held',?,'Label check','x','x')", w.entity, other, t.now + 900000)
    for (let i = 0; i < 6; i++) later(), await ask(); assert(t.now - (await built()).full <= 3600000 + 600001)
    // A list kept by an older Worker, which did not say how it was made, is read in full.
    await t.db.batch([t.db.q("UPDATE shop_page SET at=at+1")]); later(700000); await ask(); assert.equal((await built()).full, t.now)
  } finally { await t.close() }
})
test('R014 replay keys go after two months and everything newer stays', async () => {
  const t = await open()
  try {
    const n = async () => (await t.db.one('SELECT count(*) n FROM idem'))!.n, all = await n(), at = (days: number) => { const d = t.now + days * DAY; return d - d % DAY + 76 * 900000 }; assert(all > 0)
    await sweep(t.env, at(58)); assert.equal(await n(), all); await sweep(t.env, at(62)); assert.equal(await n(), 0)
  } finally { await t.close() }
})
test('R014 money that a bank entry covers leaves the list of unbanked payments', async () => {
  const t = await open()
  try {
    const { o, q } = await t.web('ID', [{ sku: t.w.ID.sku.S01, qty: 1 }]); await t.pay('ID', o.id, q.total); const waiting = async () => (await t.view('ID', 'finance', 'tenders')).unbanked as any[], [x] = await waiting(); assert.equal(x.amount, q.total)
    await t.db.batch([t.db.q("INSERT INTO bank_entry(id,entity,account,reference,amount,currency,day,state) VALUES('be_1',?,'A','R1',?,'IDR','2026-12-10','matched')", t.w.ID.entity, q.total), t.db.q("INSERT INTO bank_match(bank,kind,target,amount) VALUES('be_1','tender',?,?)", x.id, q.total - 1)])
    assert.equal((await waiting()).length, 1); await t.db.batch([t.db.q("INSERT INTO bank_entry(id,entity,account,reference,amount,currency,day,state) VALUES('be_2',?,'A','R2',1,'IDR','2026-12-10','matched')", t.w.ID.entity), t.db.q("INSERT INTO bank_match(bank,kind,target,amount) VALUES('be_2','tender',?,1)", x.id)]); assert.deepEqual(await waiting(), [])
  } finally { await t.close() }
})
test('R014 finished returns, messages, imports, transfers and papers are not read again by the timed job or by the pages people open all day', async () => {
  const t = await open()
  try {
    const w = t.w.ID, e = w.entity, conn = w.conn['shopee-id'], sale = await t.sale('ID', w.sku.S01), line = (await t.db.one('SELECT id FROM order_line WHERE order_id=?', sale.id))!.id, old = `(${t.now - 20 * DAY}-n*3600000)`, day = `date(${old}/1000,'unixepoch')`
    const sup = (await t.db.one("SELECT id FROM doc WHERE entity=? AND kind='supplier'", e))!.id, x = await t.db.must('ORDER', 'SELECT * FROM orders WHERE id=?', sale.id), staff = w.who.manager.staff
    const fill = (from: number, to: number) => t.db.batch([
      `orders(id,entity,number,channel,origin,location,fulfil,day,currency,total,state,pay,person,at) SELECT 'zo'||n,'${e}','Z'||n,'shopee-id','shopee','${x.location}','marketplace',${day},'IDR',5,'done','external','t',${old}`,
      `order_line(id,entity,order_id,sku,qty,fulfilled,unit,net,snapshot) SELECT 'zl'||n,'${e}','zo'||n,'${w.sku.S01}',1,1,5,5,'{}'`,
      `rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) SELECT 'zr'||n,'${e}','zo'||n,'zl'||n,1,'x','sealed','closed',1,${old},${old}`,
      `inbox(connection,event,kind,ref,revision,state,at) SELECT '${conn}','e'||n,'order','X'||n,1,'done',${old}`,
      `outbox(id,entity,connection,op,ref,payload,state,next_at,at,receipt) SELECT 'zu'||n,'${e}','${conn}','publishAllocation','z'||n,'{}',CASE WHEN n%2 THEN 'confirmed' ELSE 'dead' END,${old},${old},CASE WHEN n%2 THEN '' ELSE 'superseded' END`,
      `import_batch(id,entity,connection,kind,digest,state,rows,person,at) SELECT 'zi'||n,'${e}','${conn}','orders','z'||n,'applied',1,'t',${old}`,
      `consign_statement(id,entity,supplier,amount,state,day,at) SELECT 'zc'||n,'${e}','${sup}',5,'paid',${day},${old}`,
      `consign_item(ref,entity,supplier,lot,amount,statement,at) SELECT 'zg'||n,'${e}','${sup}','${w.lot.S01}',5,'zc'||n,${old}`,
      `approval(id,entity,op,object,digest,input,summary,requester,requester_staff,approver,state,created,expires) SELECT 'za'||n,'${e}','price.set','x','d','{}','{"approvers":[]}','p1','${staff}','p2','used',${old},${old}`,
      `trade_parcel(id,entity,quote,sku,qty,state,location,purge_at,delivered) SELECT 'zh'||n,'${e}','zq'||n,'${w.sku.S01}',1,'purged','${x.location}',${old},'x'`,
      `doc(id,entity,kind,subject,state,rev,data,expires,editor,updated) SELECT 'zd'||n,'${e}',CASE n%3 WHEN 0 THEN 'case' WHEN 1 THEN 'creator' ELSE 'media' END,'x',CASE n%3 WHEN 0 THEN 'closed' ELSE 'retired' END,1,'{}',${old},'t',${old}`,
    ].map(q => t.db.q(`WITH RECURSIVE s(n) AS (SELECT CAST(? AS INTEGER) UNION ALL SELECT n+1 FROM s WHERE n<?) INSERT INTO ${q} FROM s`, from, to)))
    const cost = async () => {
      const out: Record<string, number> = {}, add = async (name: string, f: () => Promise<unknown>) => { const was = meter.read; await f(); out[name] = meter.read - was }
      await sweep(t.env, t.now); await add('timed job', () => sweep(t.env, t.now))
      await add('order', () => t.view('ID', 'cashier', 'order', { id: sale.id })); await add('marketplaces', () => t.view('ID', 'channels', 'channels')); await add('held messages', () => t.view('ID', 'channels', 'held', { connection: conn })); await add('work', () => t.view('ID', 'manager', 'work'))
      return out
    }
    await fill(1, 100); const young = await cost(); await fill(101, 1600); const late = await cost()
    for (const [name, n] of Object.entries(late)) assert(n <= young[name] + 150, `${name}: ${young[name]} rows, then ${n}`)
    // What is still open is found among the finished ones.
    await t.db.batch([t.db.q("INSERT INTO rma(id,entity,order_id,line,qty,reason,seal,state,value,due,at) VALUES('zopen',?,?,?,1,'x','sealed','requested',1,?,?)", e, sale.id, line, t.now, t.now), t.db.q("INSERT INTO consign_item(ref,entity,supplier,lot,amount,at) VALUES('zdue',?,?,?,700,?)", e, sup, w.lot.S01, t.now), t.db.q("INSERT INTO consign_item(ref,entity,supplier,lot,amount,at) VALUES('zdue2',?,'zz_other',?,300,?)", e, w.lot.S01, t.now),
      t.db.q("INSERT INTO inbox(connection,event,kind,ref,revision,state,at) VALUES(?,'zheld','order','Q1',1,'review',?)", conn, t.now), t.db.q("UPDATE approval SET state='pending' WHERE id='za7'"), t.db.q("UPDATE doc SET state='approved' WHERE id='zd7'"), t.db.q("UPDATE trade_parcel SET recipient_enc='x' WHERE id='zh7'"), t.db.q("UPDATE outbox SET state='dead',receipt='' WHERE id='zu1500'")])
    assert.deepEqual((await t.view('ID', 'cashier', 'order', { id: sale.id })).returns.map((r: any) => r.id), ['zopen'])
    const due = (await t.db.all(`SELECT supplier,sum(amount) n FROM ${unsettled} GROUP BY supplier`, e)); assert.deepEqual(due.filter(d => d.supplier === 'zz_other').map(d => d.n), [300]); assert.deepEqual(due, await t.db.all('SELECT supplier,sum(amount) n FROM consign_item WHERE entity=? AND statement IS NULL GROUP BY supplier', e))
    assert((await t.view('ID', 'channels', 'held', { connection: conn })).items.some((i: any) => i.event === 'zheld')); assert((await t.view('ID', 'channels', 'channels')).outbox.some((o: any) => o.id === 'zu1500'))
    await sweep(t.env, t.now); assert.deepEqual([(await t.db.one("SELECT state FROM approval WHERE id='za7'"))!.state, (await t.db.one("SELECT state FROM doc WHERE kind='takedown' AND subject='zd7'"))?.state, (await t.db.one("SELECT recipient_enc r FROM trade_parcel WHERE id='zh7'"))!.r], ['expired', 'open', null])
  } finally { await t.close() }
})
