// A bank line that is no buyer's payment: booked by finance, once, on the right side, and never for more cash than the shop holds.
import { DAY } from '../../../platform/server/core.ts'
import { closeMonths } from '../../../platform/tools/archive.ts'
import { assert, check, collected, hire, key, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet } from '../lib/meet.ts'

type M = 'ID' | 'MY'
let n = 0
const line = async (r: Rig, m: M, amount: number, day = '2026-12-10') => { const reference = 'LINE-' + ++n; await r.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day }] }); return (await r.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', r.w[m].entity, reference))!.id as string }
const book = (r: Rig, m: M, bank: string, as: string, more: Row = {}, who = 'finance') => r.do(m, who, 'bank.book', { bank, as, ...more }), state = async (r: Rig, id: string) => (await r.db.one('SELECT state FROM bank_entry WHERE id=?', id))!.state as string
const ledger = async (r: Rig, m: M) => Object.fromEntries((await r.db.all('SELECT l.account,sum(l.amount) n FROM journal_line l JOIN journal j ON j.id=l.journal WHERE j.entity=? GROUP BY l.account', r.w[m].entity)).map(x => [x.account, x.n])) as Record<string, number>
/** What a step changed in the books. */
async function moved(r: Rig, m: M, step: () => Promise<unknown>) { const a = await ledger(r, m); await step(); const b = await ledger(r, m); await r.balanced(); return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map(k => [k, (b[k] ?? 0) - (a[k] ?? 0)]).filter(x => x[1])) }
/** A buyer's transfer, paid back by bank transfer after the order was cancelled. */
async function refunded(r: Rig, m: M, less = 0) {
  const x = await r.web(m, [{ sku: r.w[m].sku.S01, qty: 1 }]); await r.pay(m, x.o.id, x.q.total); const tender = (await r.db.one('SELECT id FROM tender WHERE order_id=?', x.o.id))!.id; await r.do(m, 'manager', 'order.cancel', { id: x.o.id, reason: 'Asked' })
  const f = await r.dual(m, 'care', 'finance', 'refund.request', { order: x.o.id, tender, amount: x.q.total - less, reason: 'Cancelled' }); return { id: f.id as string, amount: x.q.total - less as number, confirm: () => r.do(m, 'finance', 'refund.confirm', { id: f.id, outcome: 'confirmed', reference: 'OUT-' + ++n }) }
}
async function settled(r: Rig, m: M, amount: number) {
  const w = r.w[m], supplier = (await r.db.one("SELECT id FROM doc WHERE entity=? AND kind='supplier' LIMIT 1", w.entity))!.id; await r.db.batch([r.db.q('INSERT INTO consign_item(ref,entity,supplier,lot,amount,gross,commission,at) VALUES(?,?,?,?,?,0,0,?)', 'made-up-' + ++n, w.entity, supplier, w.lot.S01, amount, r.now)])
  return (await r.dual(m, 'finance', 'owner', 'consign.settle', { supplier, day: '2026-12-10', expect: amount })).id as string
}
const open = async (r: Rig, m: M) => ((await r.view(m, 'finance', 'settlements')).outgoing as Row[]).map(x => x.id as string)

for (const m of ['ID', 'MY'] as M[]) {
  check('R109.1 R109.2', `${m}: every use of a bank line balances and lands on its own account, on the right side only`, async r => {
    const out = ['supplier', 'tax', 'rent', 'salary', 'utilities', 'marketing', 'delivery', 'owner', 'other'], into = ['supplier', 'owner', 'other'], bad: string[] = [], used = new Set<string>()
    for (const [uses, amount] of [[out, -100], [into, 100]] as [string[], number][]) for (const as of uses) { const b = await line(r, m, amount), d = await moved(r, m, () => book(r, m, b, as, { note: 'For ' + as })); if (d.bank !== amount || Object.keys(d).length !== 2) bad.push(`${as} ${amount}: ${JSON.stringify(d)}`); if (amount < 0) used.add(Object.keys(d).find(k => k !== 'bank')!); if (await state(r, b) !== 'matched') bad.push(as + ' stays open'); const j = await r.db.one("SELECT j.day,j.memo FROM journal j WHERE j.entity=? AND j.ref=?", r.w[m].entity, 'bank:' + b); if (j?.day !== '2026-12-10' || !String(j?.memo).includes('For ' + as)) bad.push(`${as}: ${JSON.stringify(j)}`) }
    assert.equal(used.size, out.length, 'two uses share one account'); const plus = await line(r, m, 100), minus = await line(r, m, -100), was = await ledger(r, m)
    for (const as of ['tax', 'rent', 'salary', 'utilities', 'marketing', 'delivery', 'refund', 'consignment']) if (await refusal(book(r, m, plus, as, { note: 'Wrong side' })) === 'ACCEPTED') bad.push(as + ' for money that came in')
    for (const as of out) for (const note of [undefined, '', '  ']) if (await refusal(book(r, m, minus, as, note === undefined ? {} : { note })) === 'ACCEPTED') bad.push(as + ' without a reason')
    for (const as of ['refund', 'consignment']) for (const target of [undefined, 'nothing', plus]) if (await refusal(book(r, m, minus, as, { note: 'x', ...(target ? { target } : {}) })) === 'ACCEPTED') bad.push(`${as} of ${target}`); assert.deepEqual(bad, []); assert.deepEqual(await ledger(r, m), was); assert.deepEqual([await state(r, plus), await state(r, minus)], ['open', 'open'])
  })
  check('R006.3', `${m}: only finance of the whole company books a bank line of its own company`, async r => {
    const w = r.w[m], b = await line(r, m, -100), other = m === 'ID' ? 'MY' : 'ID', bad: string[] = []; await hire(r, m, 'near-finance', [['finance', w.store]])
    for (const who of Object.keys(w.who)) if (!w.who[who].grants.some((g: Row) => g.role === 'finance' && g.location === '*') && await refusal(book(r, m, b, 'rent', { note: 'x' }, who)) === 'ACCEPTED') bad.push(who); if (await refusal(book(r, other, b, 'rent', { note: 'x' })) === 'ACCEPTED') bad.push('the other seller'); assert.deepEqual(bad, [])
    const f = await refunded(r, other); await f.confirm(); assert.notEqual(await refusal(book(r, m, await line(r, m, -f.amount), 'refund', { target: f.id })), 'ACCEPTED', 'a refund of the other seller'); assert.equal(await state(r, b), 'open')
  })
  check('R059.1 R109.1', `${m}: a refund that was paid out is confirmed by one bank line, for its exact amount`, async r => {
    const f = await refunded(r, m), bad: string[] = [], lines = [await line(r, m, -f.amount), await line(r, m, -f.amount), await line(r, m, -f.amount - 1), await line(r, m, 1 - f.amount), await line(r, m, f.amount)]
    if (await refusal(book(r, m, lines[0], 'refund', { target: f.id })) === 'ACCEPTED') bad.push('before it was paid out'); assert(!(await open(r, m)).includes(f.id)); await f.confirm(); assert((await open(r, m)).includes(f.id)); for (const b of lines.slice(2)) if (await refusal(book(r, m, b, 'refund', { target: f.id })) === 'ACCEPTED') bad.push('another amount')
    await hire(r, m, 'finance2', [['finance']]); const was = await ledger(r, m), x = await meet(r, act(r, m, 'finance', 'bank.book', { bank: lines[0], as: 'refund', target: f.id }), act(r, m, 'finance2', 'bank.book', { bank: lines[1], as: 'refund', target: f.id })); if (x.codes.filter(c => c === 'done').length !== 1) bad.push('two lines at once: ' + x.codes)
    const now = await ledger(r, m); assert.equal(now.bank - (was.bank ?? 0), -f.amount); assert.equal(now['clearing:transfer'], f.amount, 'only the money that came in still waits for its own bank line'); assert(!(await open(r, m)).includes(f.id)); if (await refusal(book(r, m, x.codes[0] === 'done' ? lines[1] : lines[0], 'refund', { target: f.id })) === 'ACCEPTED') bad.push('a second time'); assert.deepEqual(bad, []); await r.balanced()
  })
  check('R019.1 R109.1', `${m}: a paid consignment settlement is confirmed by one bank line and moves no money again`, async r => {
    const id = await settled(r, m, 5000), a = await line(r, m, -5000), b = await line(r, m, -5000), c = await line(r, m, -4999); assert.notEqual(await refusal(book(r, m, c, 'consignment', { target: id })), 'ACCEPTED'); assert.notEqual(await refusal(book(r, m, a, 'refund', { target: id })), 'ACCEPTED')
    await hire(r, m, 'finance2', [['finance']]); let x: Row = {}; const d = await moved(r, m, async () => { x = await meet(r, act(r, m, 'finance', 'bank.book', { bank: a, as: 'consignment', target: id }), act(r, m, 'finance2', 'bank.book', { bank: b, as: 'consignment', target: id })) }); assert.equal(x.codes.filter((k: string) => k === 'done').length, 1, String(x.codes)); assert.deepEqual(d, {}); assert(!(await open(r, m)).includes(id)); assert.deepEqual([await state(r, a), await state(r, b)].sort(), ['matched', 'open'])
  })
  check('R019.1 R109.1', `${m}: a settlement that the supplier pays to Rona is confirmed too, and not counted twice`, async r => {
    const start = (await ledger(r, m)).bank ?? 0, id = await settled(r, m, -3000), b = await line(r, m, 3000); assert.equal(((await ledger(r, m)).bank ?? 0) - start, 3000, 'the settlement itself puts the money in the bank'); const c = await refusal(book(r, m, b, 'consignment', { target: id })); assert.equal(c, 'ACCEPTED', 'the bank line can not be tied to its settlement; any other use counts the money a second time'); assert.equal(((await ledger(r, m)).bank ?? 0) - start, 3000)
  })
  check('R060.2', `${m}: one bank line is used once, whatever two people make of it at the same moment`, async r => {
    await hire(r, m, 'finance2', [['finance']]); const bad: string[] = [], open = { refund: '', consignment: '' }, f = await refunded(r, m); await f.confirm(); const price = f.amount
    /** Each use of a line. A refund or settlement that was confirmed is replaced by a new one. */
    const uses = (b: string): [string, string, Row][] => [['rent', 'bank.book', { bank: b, as: 'rent', note: 'Rent' }], ['a refund', 'bank.book', { bank: b, as: 'refund', target: open.refund }], ['a settlement', 'bank.book', { bank: b, as: 'consignment', target: open.consignment }], ['cash', 'bank.book', { bank: b, as: 'cash' }], ['a bank fee', 'bank.match', { bank: b, targets: [], fee: price, note: 'Fee' }]]
    open.refund = f.id
    for (const [i, j] of [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [3, 1], [1, 3], [4, 0], [0, 4], [4, 1], [1, 4], [4, 2], [2, 4]]) {
      if (!open.refund) { const g = await refunded(r, m); await g.confirm(); open.refund = g.id } if (!open.consignment) open.consignment = await settled(r, m, price)
      const b = await line(r, m, -price), u = uses(b), x = await meet(r, act(r, m, 'finance', u[i][1], u[i][2]), act(r, m, 'finance2', u[j][1], u[j][2])); if (x.codes.filter(c => c === 'done').length !== 1) bad.push(`${u[i][0]} while ${u[j][0]}: ${x.codes}`); if ([i, j].includes(1)) open.refund = ''; if ([i, j].includes(2)) open.consignment = ''
    }
    const b = await line(r, m, -40), k = key(); await Promise.all([1, 2].map(() => r.do(m, 'finance', 'bank.book', { bank: b, as: 'rent', note: 'Twice' }, k))); assert.equal((await r.db.all('SELECT 1 FROM journal WHERE ref=?', 'bank:' + b)).length, 1); assert.deepEqual(bad, []); await r.balanced()
  })
  check('R056.1 R109.2', `${m}: cash brought to the bank is never more than the cash the shop holds`, async r => {
    const bad: string[] = [], w = r.w[m], held = async () => { const x = await ledger(r, m); return (x.cash ?? 0) + (x.safe ?? 0) }; assert.equal(await held(), 0); if (await refusal(book(r, m, await line(r, m, 1), 'cash')) === 'ACCEPTED') bad.push('with no cash at all')
    const s = await r.sale(m, w.sku.S01), took = await held(); assert(took > 100); await r.do(m, 'cashier', 'shift.cash', { shift: s.shift, kind: 'drop', amount: 100, reason: 'To the safe' }); await r.do(m, 'cashier', 'shift.close', { shift: s.shift, counted: took - 100 })
    if (await refusal(book(r, m, await line(r, m, took + 1), 'cash')) === 'ACCEPTED') bad.push('one more than there is'); await hire(r, m, 'finance2', [['finance']]); const x = await meet(r, act(r, m, 'finance', 'bank.book', { bank: await line(r, m, took), as: 'cash' }), act(r, m, 'finance2', 'bank.book', { bank: await line(r, m, took - 1), as: 'cash' })); if (x.codes.filter(c => c === 'done').length !== 1) bad.push('two at once: ' + x.codes)
    const l = await ledger(r, m); if ((l.cash ?? 0) < 0 || (l.safe ?? 0) < 0) bad.push(`below zero: ${JSON.stringify([l.cash, l.safe])}`); assert.deepEqual(bad, []); await r.balanced()
    // Money taken out of the bank fills the safe.
    const d = await moved(r, m, async () => book(r, m, await line(r, m, -900), 'cash')); assert.deepEqual(d, { bank: -900, safe: 900 })
  })
  check('R056.1', `${m}: money that is still in an open till is not brought to the bank`, async r => {
    const s = await r.sale(m, r.w[m].sku.S01), took = await r.account(m, 'cash'), c = await refusal(book(r, m, await line(r, m, took), 'cash')); if (c !== 'ACCEPTED') return
    const drop = await refusal(r.do(m, 'cashier', 'shift.cash', { shift: s.shift, kind: 'drop', amount: took, reason: 'To the safe' })), l = await ledger(r, m); assert.fail(`the whole drawer of an open till was booked as deposited; the till still lets the same money go to the safe (${drop}), and the books then show ${l.cash} in the tills and ${l.safe} in the safe`)
  })
  check('R112.1 R112.2', `${m}: a line of a closed month is booked now and names its month, and the closed report stays as it was`, async r => {
    const f = await refunded(r, m); await f.confirm(); const id = await settled(r, m, 700), late = [await line(r, m, -60, '2026-12-20'), await line(r, m, -f.amount, '2026-12-21'), await line(r, m, -700, '2026-12-22'), await line(r, m, 50, '2026-12-23')]
    r.now = Date.parse('2027-01-12T04:00:00Z'); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 30 * DAY)]); await closeMonths(r, m); const rep = await r.db.all('SELECT * FROM period WHERE entity=? ORDER BY ym', r.w[m].entity), n12 = async () => (await r.db.one("SELECT count(*) n FROM journal WHERE entity=? AND day LIKE '2026-12%'", r.w[m].entity))!.n, was = await n12(); assert(rep.some(p => p.ym === '2026-12'))
    await book(r, m, late[0], 'utilities', { note: 'December' }); await book(r, m, late[1], 'refund', { target: f.id }); await book(r, m, late[2], 'consignment', { target: id }); await book(r, m, late[3], 'owner', { note: 'December' })
    const j = await r.db.all("SELECT day,original_ym FROM journal WHERE entity=? AND ref IN (?,?,?,?)", r.w[m].entity, 'bank:' + late[0], 'repaid:' + f.id, 'settled:' + id, 'bank:' + late[3]); assert.deepEqual(j, Array(4).fill({ day: '2027-01-12', original_ym: '2026-12' })); assert.equal(await n12(), was); assert.deepEqual(await r.db.all('SELECT * FROM period WHERE entity=? ORDER BY ym', r.w[m].entity), rep); await r.balanced()
  })
  check('R112.1', `${m}: a line with a day that is still to come is not booked in a later month`, async r => {
    const c = await refusal((async () => book(r, m, await line(r, m, -80, '2028-03-01'), 'rent', { note: 'Typing mistake in the year' }))()); const j = await r.db.all("SELECT day FROM journal WHERE entity=? AND day>'2026-12-31'", r.w[m].entity); assert.deepEqual(j, [], `a mistyped year puts rent in the books of ${j[0]?.day} (${c})`)
  })
  check('R059.1', `${m}: an older refund can still be tied to its bank line after many others`, async r => {
    const f = await refunded(r, m, 100); await f.confirm(); const x = await r.db.one('SELECT * FROM refund WHERE id=?', f.id) as Row, cols = Object.keys(x); await r.db.batch([r.db.q("UPDATE refund SET day='2026-12-01' WHERE id=?", f.id)])
    await r.db.batch(Array.from({ length: 70 }, (_, i) => r.db.q(`INSERT INTO refund(${cols.join()}) VALUES(${cols.map(() => '?').join()})`, ...cols.map(c => c === 'id' ? 'rf_more' + i : c === 'amount' ? 1 : c === 'reference' ? 'MORE-' + i : x[c])))).catch(async e => { throw Error('test data: ' + e.message) })
    assert.equal(await refusal(book(r, m, await line(r, m, -f.amount), 'refund', { target: f.id })), 'ACCEPTED')
  })
}
