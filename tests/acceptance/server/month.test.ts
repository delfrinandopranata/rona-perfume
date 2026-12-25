// The month path has to name the step that really comes next. The tests put a month in a known state and ask.
import { assert, check, hire, load, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const at = async (r: Rig, iso: string) => { r.now = Date.parse(iso); await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + 86400000)]); for (const m of ['ID', 'MY'] as M[]) for (const x of Object.values(r.w[m].who) as Row[]) x.stepUp = r.now + 3600000 }
const see = (r: Rig, m: M, ym = '', who = 'finance') => r.view(m, who, 'month', ym ? { ym } : {}) as Promise<Row>
const state = (x: Row, id: string) => x.steps.find((s: Row) => s.id === id).state as string
const checks = (ym: string) => ({ ym, stock_checked: true, tax_checked: true, supplier_checked: true, note: 'Checked' })
const close = (r: Rig, m: M, ym: string) => r.dual(m, 'finance', 'owner', 'period.close', checks(ym))
const route = { ID: 'shopee-id', MY: 'shopee-my' }
const entry = (r: Rig, m: M, day: string) => r.dual(m, 'finance', 'owner', 'journal.adjust', { day, lines: [{ account: 'cash', amount: 100 }, { account: 'write_off', amount: -100 }], evidence: 'Example', reason: 'Example entry' })

for (const m of ['ID', 'MY'] as M[]) {
  check('R112.3', `${m}: a payout of last month that does not add up is named before the close, also when it arrives after the month ended`, async r => {
    await at(r, '2027-01-04T04:00:00Z'); await r.do(m, 'finance', 'statement.import', { connection: r.w[m].conn[route[m]], ext: 'DEC-LAST', day: '2026-12-30', declared: 90000, lines: [{ order: 'UNKNOWN-1', kind: 'item_gross', amount: 100000 }] })
    const x = await see(r, m, '2026-12'); assert.equal(state(x, 'payouts'), 'open', 'the payout of 30 December has an unexplained difference'); assert.notEqual(state(x, 'close'), 'open')
  })
  check('R112.3', `${m}: a month with an unexplained payout difference is not closed, also when the payout arrives after the month ended`, async r => {
    await at(r, '2027-01-04T04:00:00Z'); await r.do(m, 'finance', 'statement.import', { connection: r.w[m].conn[route[m]], ext: 'DEC-LAST', day: '2026-12-30', declared: 90000, lines: [{ order: 'UNKNOWN-1', kind: 'item_gross', amount: 100000 }] })
    assert.equal(await refusal(r.do(m, 'finance', 'period.close', checks('2026-12'))), 'OPEN_VARIANCE')
  })
  check('R112.3', `${m}: a till difference in the first hours of a new month belongs to the new month`, async r => {
    await at(r, '2026-12-31T17:30:00Z'); const till = await r.do(m, 'cashier', 'shift.open', { till: r.w[m].till, float: 1000 }); await r.do(m, 'cashier', 'shift.close', { shift: till.id, counted: 900 })
    const day = (await r.db.one('SELECT day FROM shift WHERE id=?', till.id))!.day; assert.equal(day.slice(0, 7), '2027-01'); await at(r, '2027-01-04T04:00:00Z')
    const x = await see(r, m, '2026-12'); assert.equal(state(x, 'tills'), 'done', 'December has no open till'); assert.equal(state(await see(r, m, '2027-01'), 'tills'), 'open')
  })
  check('R110.1', `${m}: a closed month without a tax file is named before later months`, async r => {
    await entry(r, m, '2026-12-05'); await at(r, '2027-01-20T04:00:00Z'); await entry(r, m, '2027-01-05'); await close(r, m, '2026-12'); assert.equal((await see(r, m)).ym, '2026-12')
    await at(r, '2027-02-03T04:00:00Z'); const x = await see(r, m); assert.equal(x.ym, '2026-12', 'December still has no tax file'); assert.equal(x.next, 'file')
  })
  check('R110.1', `${m}: a tax file that is missing for an older closed month is not hidden by a later one that is done`, async r => {
    const tax = { template: m === 'ID' ? 'coretax_retail' : 'myinvois_month', template_version: '1', applicability: 'Monthly', tax_code: m === 'ID' ? 'ID04' : 'MY06' }
    await entry(r, m, '2026-12-05'); await at(r, '2027-01-20T04:00:00Z'); await entry(r, m, '2027-01-05'); await at(r, '2027-02-03T04:00:00Z'); await close(r, m, '2026-12'); await close(r, m, '2027-01')
    const f = await r.do(m, 'finance', 'doc.save', { kind: 'filing', data: { ...tax, month: '2027-01' } }); await r.db.q("UPDATE doc SET state='acknowledged' WHERE id=?", f.id).run(); const x = await see(r, m); assert.equal(x.ym, '2026-12', 'December was never filed')
  })
  check('R112.3 R110.1', `${m}: the path and the close agree at every step, and a closed month stays done`, async r => {
    await entry(r, m, '2026-12-05'); let x = await see(r, m, '2026-12'); assert.equal(x.running, true); assert.notEqual(state(x, 'close'), 'open'); assert.equal(await refusal(r.do(m, 'finance', 'period.close', checks('2026-12'))), 'MONTH_RUNNING')
    await at(r, '2027-01-03T04:00:00Z'); x = await see(r, m, '2026-12'); const go = state(x, 'close'), stops = x.steps.slice(0, 2).some((s: Row) => s.state === 'open'); assert.equal(go === 'open', !stops)
    if (stops) assert.notEqual(await refusal(r.do(m, 'finance', 'period.close', checks('2026-12'))), 'ACCEPTED'); else { await close(r, m, '2026-12'); x = await see(r, m, '2026-12'); assert.equal(state(x, 'close'), 'done'); assert.equal(state(x, 'file'), 'open') }
    assert.equal((await see(r, m, 'nonsense')).ym, x.ym)
  })
  check('R006.3', `${m}: the month path is for company finance only`, async r => {
    await hire(r, m, 'near-money', [['finance', r.w[m].store]]); assert.notEqual(await refusal(see(r, m, '', 'near-money')), 'ACCEPTED'); for (const who of ['manager', 'cashier', 'warehouse', 'channels', 'buyer', 'marketing']) assert.equal(await refusal(see(r, m, '', who)), 'FORBIDDEN', who)
    const o = m === 'ID' ? 'MY' : 'ID', was = JSON.stringify(await see(r, o)); await load(r, m, route[m], [`${route[m]},alpha,O1,1,I1,1,${m === 'ID' ? '389000,IDR' : '12900,MYR'}`]); await r.do(m, 'finance', 'bank.import', { account: 'A', rows: [{ reference: 'T1', amount: 5, day: '2026-12-09' }] }); assert.equal(JSON.stringify(await see(r, o)), was, 'the other seller moved')
  })
}
