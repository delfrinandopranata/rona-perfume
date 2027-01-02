// The start page: each role sees the work it can finish, counted for its own outlets, with a link that opens for it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { open } from './rig.ts'
import { registry } from '../server/bus.ts'
import '../server/index.ts'
import { kinds } from '../server/kinds.ts'
import { jobs } from '../server/today.ts'
import { readdirSync } from 'node:fs'

const DAY = 86400000, find = (list: any[], id: string, kind?: string) => list.find(x => x.id === id && x.kind === kind)

test('a paid order moves through the list as it is picked, and only at its own outlet', async () => {
  const t = await open()
  try {
    const w = t.w.ID, work = async (who: string) => (await t.view('ID', who, 'console')).work, was = find(await work('warehouse'), 'pick')?.n ?? 0
    const { o } = await t.web('ID', [{ sku: w.sku.S01, qty: 1 }]); assert.equal(find(await work('warehouse'), 'pick')?.n ?? 0, was, 'an unpaid order is not work yet')
    await t.pay('ID', o.id, 389000); const now = find(await work('warehouse'), 'pick'); assert.equal(now.n, was + 1); assert.equal(now.href, '/staff/dispatch')
    assert.equal(find(await work('cashier2'), 'pick'), undefined, 'the other store has nothing to pick'); assert.equal(find(await work('finance'), 'pick'), undefined)
    await t.pick('ID', o.id); assert.equal(find(await work('warehouse'), 'pick')?.n ?? 0, was)
  } finally { await t.close() }
})
test('work that needs a second person is listed for that person and not for the one who did it', async () => {
  const t = await open()
  try {
    const w = t.w.ID, work = async (who: string) => (await t.view('ID', who, 'console')).work
    await t.do('ID', 'finance', 'tender.record', { kind: 'transfer', amount: 5000, reference: 'LOOSE-1', location: w.store, evidence: 'provider_confirmed' }); assert.equal(find(await work('finance'), 'payment'), undefined)
    const s = await t.sale('ID', w.sku.S02); await t.do('ID', 'cashier', 'shift.close', { shift: s.shift, counted: 0 })
    assert.equal(find(await work('cashier'), 'shift'), undefined); assert.equal(find(await work('manager'), 'shift').n, 1); assert.equal(find(await work('finance'), 'shift').href, '/staff/shifts')
    const was = find(await work('warehouse'), 'issue') ?? { n: 0, late: 0 }; await t.do('ID', 'manager', 'doc.save', { kind: 'issue', data: { topic: 'Broken shelf', due: '2026-12-01' } })
    const i = find(await work('warehouse'), 'issue'); assert.deepEqual([i.n, i.late], [was.n + 1, was.late + 1]); assert.equal((await work('warehouse'))[0].late > 0, true, 'late work comes first')
  } finally { await t.close() }
})
test('the start page shows refunds to whoever can pay them, and leaves out a payment that already waits for a second person', async () => {
  const t = await open()
  try {
    const w = t.w.ID, n = async (who: string, id: string) => find((await t.view('ID', who, 'console')).work, id)?.n ?? 0, was = { finance: await n('finance', 'refund'), manager: await n('manager', 'payback') }
    const s = await t.sale('ID', w.sku.S02), line = (await t.view('ID', 'cashier', 'order', { id: s.id })).lines[0].id, back = await t.do('ID', 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
    await t.db.batch([t.db.q("INSERT INTO refund(id,entity,order_id,tender,rma,amount,reason,state,day,at) SELECT 'rf_cash',entity,order_id,id,?,1000,'Example','pending','2026-12-01',? FROM tender WHERE order_id=? LIMIT 1", back.id, t.now, s.id)])
    assert.equal(await n('finance', 'refund'), was.finance, 'finance has no drawer to pay cash from'); assert.equal(await n('manager', 'payback'), was.manager + 1); assert.equal(await n('cashier', 'payback'), was.manager + 1)
    const late = await n('controller', 'payment'), { id } = await t.do('ID', 'finance', 'tender.record', { kind: 'transfer', amount: 5000, reference: 'LOOSE-9', location: w.store, evidence: 'provider_confirmed' }); assert.equal(await n('controller', 'payment'), late + 1)
    assert((await t.do('ID', 'controller', 'tender.return', { id, reference: 'BACK-9', reason: 'Sent back' })).pending); assert.equal(await n('controller', 'payment'), late)
    await t.do('ID', 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference: 'LINE-9', amount: 700, day: '2026-12-01' }] }); assert.equal(await n('finance', 'match'), 1); assert.equal(await n('manager', 'match'), 0)
  } finally { await t.close() }
})
test('the start page counts stock as the stock screen does', async () => {
  const t = await open()
  try {
    const w = t.w.MY, look = async () => { const { available, blocked } = (await t.view('MY', 'warehouse', 'console')).stock; return [available ?? 0, blocked ?? 0] }, was = await look(), lot = w.lot.S01, on = (await t.db.one("SELECT sum(qty) n FROM stock WHERE lot=? AND bucket='available'", lot))!.n
    await t.do('MY', 'warehouse', 'stock.move', { lot, location: w.store, from: 'available', to: 'damaged', qty: 1, reason: 'Dropped' }); assert.deepEqual(await look(), [was[0] - 1, was[1] + 1], 'a damaged unit is on hold')
    await t.db.batch([t.db.q('UPDATE lot SET expiry=? WHERE id=?', Date.now() + 20 * DAY, lot)]); assert.deepEqual(await look(), [was[0] - on, was[1] + on], 'no till sells a lot this close to its end')
  } finally { await t.close() }
})
test('an open till from an earlier day, a late return and a record to review are named', async () => {
  const t = await open()
  try {
    const w = t.w.MY, work = async (who: string) => (await t.view('MY', who, 'console')).work, s = await t.sale('MY', w.sku.S02), line = (await t.view('MY', 'cashier', 'order', { id: s.id })).lines[0].id
    assert.equal(find(await work('cashier'), 'till'), undefined); await t.do('MY', 'cashier', 'rma.open', { order: s.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' })
    assert.equal(find(await work('cashier'), 'rma').late, 0); t.now += 20 * DAY
    const late = await work('cashier'); assert.equal(find(late, 'till').late, 1); assert.equal(find(late, 'rma').late, 1)
    const d = await t.do('MY', 'studio', 'doc.save', { kind: 'lotfile', subject: w.lot.S01, data: { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: 'P', documents: ['x'] } }); await t.do('MY', 'studio', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' })
    assert.equal(find(await work('safety'), 'review', 'lotfile').href, '/staff/records/lotfile'); assert.equal(find(await work('studio'), 'review', 'lotfile'), undefined)
  } finally { await t.close() }
})
test('every role in both markets gets a list, and every link opens for the role that sees it', async () => {
  const t = await open(), web = import.meta.dirname + '/../web/src/staff/', routes: any[] = []
  for (const a of readdirSync(web, { withFileTypes: true })) if (a.isDirectory()) try { routes.push(...(await import(web + a.name + '/routes.ts')).routes) } catch (e: any) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e }
  assert(routes.length > 30)
  const acts: Record<string, string> = { unbilled: 'po.invoice', sharesback: 'allocation.load', setaside: 'stock.move', access: 'connection.test', toprepare: 'trade.reserve', deposit: 'trade.payment', heldlot: 'lot.release', unarrived: 'transfer.cancel', noday: 'po.save', holdreview: 'switch.set', hoursnew: 'roster.read', unstopped: 'attend.fix', recall: 'recall.resolve', oversell: 'oversell.resolve', held: 'order.unhold', pick: 'pick.confirm', pack: 'parcel.pack', uncollected: 'order.expect', parcel: 'parcel.update', till: 'shift.close', left: 'shift.close', taxstop: 'doc.move', taxnone: 'doc.save', payment: 'tender.match', sent: 'tender.record', refund: 'refund.confirm', unasked: 'refund.request', payback: 'refund.confirm', visit: 'booking.attend', host: 'slot.save', unfit: 'slot.drop', refill: 'refill.finish', label: 'label.reprint', rma: 'rma.receive', inspect: 'rma.close', arrive: 'lot.receive', overdue: 'po.save', bill: 'po.invoice_fix', goback: 'stock.move', transfer: 'transfer.receive', lot: 'lot.release', count: 'count.approve', tester: 'tester.close', fault: 'fault.plan', supplies: 'supplies.order', putright: 'inspect.right', errand: 'errand.done', swap: 'roster.pass', dayoff: 'dayoff.answer', shift: 'shift.approve', bank: 'variance.explain', match: 'bank.match', shop: 'connection.retry', trade: 'trade.dispatch', setup: 'location.save' }
  for (const j of jobs) {
    const r = routes.find(r => r.path === j.href.split('?')[0].replace(/records\/.*/, 'records/:kind')); assert(r, j.href); if (r.roles) assert.deepEqual(j.who.filter(x => !r.roles.includes(x)), [], j.id + ' leads to a closed screen')
    if (['approval', 'refused', 'renew'].includes(j.id)) continue
    const may = acts[j.id] ? registry[acts[j.id]].roles : kinds[j.id].write; assert.deepEqual(j.who.filter(x => !may.includes(x)), [], j.id + ' is shown to someone who cannot finish it')
  }
  try { for (const m of ['ID', 'MY'] as const) for (const who of Object.keys(t.w[m].who)) { const { work } = await t.view(m, who, 'console'); assert(Array.isArray(work)); assert.deepEqual((await t.view(m, who, 'work')).work, work, 'the menu and the start page agree'); for (const x of work) assert(x.n > 0 && x.late <= x.n && x.href.startsWith('/staff'), `${who} ${x.id}`) } } finally { await t.close() }
})
test('the start page reads open work through indexes, not whole tables', async () => {
  const t = await open()
  try {
    for (const j of jobs) if (j.from) {
      const plan = await t.db.all(`EXPLAIN QUERY PLAN SELECT count(*) n FROM ${j.from}${j.from.includes('?8') ? '' : ' AND ?8 IS NOT NULL'}`, t.w.ID.entity, t.now, 'p', 's', 'n', '2026-12-10', null, '[]')
      const scans = plan.map(x => x.detail as string).filter(d => /^SCAN/.test(d) && !/VIRTUAL TABLE|CONSTANT ROW|\bq\b/.test(d)); assert.deepEqual(scans.filter(d => !(j.id === 'taxnone' && d === 'SCAN c') /* the list of tax classes it just made, not a table */).filter(d => !/^SCAN (r|p)\b.*/.test(d) || !['recall', 'arrive', 'overdue'].includes(j.id)), [], j.id)
    }
  } finally { await t.close() }
})
test('whoever asked learns who said no and why, or that nobody answered, for a day on the start page', async () => {
  const t = await open()
  try {
    const w = t.w.ID, ask = async (reason: string, amount: number) => (await t.do('ID', 'finance', 'price.set', { sku: w.sku.S01, amount, reason })).pending as string, mine = async (id: string) => (await t.view('ID', 'finance', 'approvals')).items.find((a: any) => a.id === id), news = async (who: any) => (await t.view('ID', who, 'work')).work.find((x: any) => x.id === 'refused')
    const no = await ask('Clearance', 1000), late = await ask('Second try', 1001), yes = await ask('Third try', 1002); assert.equal(await news('finance'), undefined); assert.equal((await mine(no)).answer, undefined)
    await t.do('ID', 'owner', 'approval.decide', { id: no, accept: false, reason: 'Below cost' }); const seen = await mine(no); assert.equal(seen.state, 'rejected'); assert.equal(seen.answer.reason, 'Below cost'); assert.equal(seen.answer.at, t.now); assert.equal(seen.answer.name, (await t.db.one('SELECT name FROM staff WHERE id=?', w.who.owner.staff))!.name)
    assert.equal((await news('finance')).n, 1); assert.equal(await news('owner'), undefined); await t.do('ID', 'owner', 'approval.decide', { id: yes, accept: true, reason: 'Agreed' }); assert.equal((await mine(yes)).answer.reason, 'Agreed'); assert.equal((await news('finance')).n, 1)
    t.now = (await mine(late)).expires + 1; assert.equal((await mine(late)).state, 'expired'); assert.equal((await news('finance')).n, 1, 'the no of three days ago is no longer news'); t.now += 86400000; assert.equal(await news('finance'), undefined)
  } finally { await t.close() }
})
test('whoever wrote a record learns who sent it back and why, until it is sent again', async () => {
  const t = await open()
  try {
    const save = (o: any = {}) => t.do('MY', 'studio', 'doc.save', { kind: 'lotfile', subject: t.w.MY.lot.S01, data: { batch: 'B', quality: 'pass', retention_sample: 'S', packaging_copy: 'P', documents: ['x'] }, ...o }), news = async (who: string) => find((await t.view('MY', who, 'work')).work, 'returned', 'lotfile'), d = await save(), doc = () => t.view('MY', 'studio', 'doc', { id: d.id }), move = (who: any, rev: number, to: string, reason: string) => t.do('MY', who, 'doc.move', { id: d.id, rev, to, reason })
    assert.equal(await news('studio'), undefined); assert.equal((await doc()).back, undefined); t.now += 1000; await move('studio', 1, 'review', 'Ready'); t.now += 1000; await move('safety', 1, 'draft', 'The batch number is missing a digit')
    const safety = (await t.db.one('SELECT name FROM staff WHERE id=?', t.w.MY.who.safety.staff))!.name, seen = await doc(); assert.deepEqual(seen.back, { name: safety, note: 'The batch number is missing a digit', at: t.now }); assert.equal(seen.history[0].name, safety)
    assert.equal((await news('studio')).n, 1); assert.equal((await news('studio')).href, '/staff/records/lotfile'); assert.equal(await news('safety'), undefined); t.now += 30 * 86400000; assert.equal((await news('studio')).n, 1, 'it waits as long as it takes'); t.now -= 30 * 86400000
    await save({ id: d.id, rev: 1 }); assert.equal(await news('studio'), undefined); assert.equal((await doc()).back, undefined)
    t.now += 1000; await move('studio', 2, 'review', 'Again'); t.now += 1000; await move('safety', 2, 'rejected', 'Wrong lot'); assert.equal((await news('studio')).n, 1); t.now += 8 * 86400000; assert.equal(await news('studio'), undefined)
  } finally { await t.close() }
})
