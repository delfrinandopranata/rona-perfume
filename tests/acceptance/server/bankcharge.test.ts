// Money the bank took for itself: who may book it, why, and that it is counted once.
import { assert, check, hire, key, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet } from '../lib/meet.ts'

type M = 'ID' | 'MY'
const line = async (r: Rig, m: M, reference: string, amount: number, day = '2026-12-10') => { await r.do(m, 'finance', 'bank.import', { account: 'MAIN', rows: [{ reference, amount, day }] }); return (await r.db.one('SELECT id FROM bank_entry WHERE entity=? AND reference=?', r.w[m].entity, reference))!.id as string }
const sums = async (r: Rig, m: M) => [await r.account(m, 'bank'), await r.account(m, 'fees:merchant')], state = async (r: Rig, id: string) => (await r.db.one('SELECT state FROM bank_entry WHERE id=?', id))!.state
const charge = (bank: string, fee: number, note = 'Monthly account fee') => ({ bank, targets: [], fee, note })

for (const m of ['ID', 'MY'] as M[]) {
  check('R109.1 R006.3', `${m}: only finance of the whole company books a bank charge, with a reason and the exact amount`, async r => {
    const w = r.w[m], b = await line(r, m, 'FEE-1', -1500), was = await sums(r, m), other = m === 'ID' ? 'MY' : 'ID', bad: string[] = []; await hire(r, m, 'far-finance', [['finance', w.store]])
    for (const who of Object.keys(w.who)) if (who !== 'finance' && !w.who[who].grants.some((g: Row) => g.role === 'finance' && g.location === '*') && await refusal(r.do(m, who, 'bank.match', charge(b, 1500))) === 'ACCEPTED') bad.push(who); if (await refusal(r.do(other, 'finance', 'bank.match', charge(b, 1500))) === 'ACCEPTED') bad.push('the other seller'); assert.deepEqual(bad, [])
    for (const x of [charge(b, 1500, ''), charge(b, 1500, '   '), charge(b, 1499), charge(b, 1501), charge(b, 0), { bank: b, targets: [], fee: 1500 }, { bank: b, targets: [], note: 'No amount' }, charge(b, -1500)]) assert.notEqual(await refusal(r.do(m, 'finance', 'bank.match', x)), 'ACCEPTED', JSON.stringify(x)); assert.equal(await state(r, b), 'open'); assert.deepEqual(await sums(r, m), was)
    const got = await line(r, m, 'IN-1', 1500); for (const x of [charge(got, 1500), charge(got, 0), { bank: got, targets: [] }]) assert.notEqual(await refusal(r.do(m, 'finance', 'bank.match', x)), 'ACCEPTED', 'money that came in is not a charge')
    await r.do(m, 'finance', 'bank.match', charge(b, 1500, 'Fee for December')); assert.equal(await state(r, b), 'matched'); assert.deepEqual((await sums(r, m)).map((x, i) => x - was[i]), [-1500, 1500]); await r.balanced()
    const a = (await r.db.all("SELECT * FROM audit WHERE op='bank.match' AND object=?", b)); assert.equal(a.length, 1); assert(JSON.stringify(a).includes('Fee for December'), 'the reason is kept'); assert.equal(a[0].person, w.who.finance.person)
  })
  check('R109.1 R060.2', `${m}: a charge is counted once, also when it is loaded again, sent twice or booked by two people at once`, async r => {
    const w = r.w[m], was = await sums(r, m), b = await line(r, m, 'FEE-2', -700), k = key(); await hire(r, m, 'finance2', [['finance']])
    const x = await meet(r, act(r, m, 'finance', 'bank.match', charge(b, 700)), act(r, m, 'finance2', 'bank.match', charge(b, 700, 'Seen by me'))); assert.equal(x.codes.filter(c => c === 'done').length, 1, String(x.codes))
    await line(r, m, 'FEE-2', -700); assert.equal((await r.db.one("SELECT count(*) n FROM bank_entry WHERE reference='FEE-2' AND entity=?", w.entity))!.n, 1); assert.notEqual(await refusal(r.do(m, 'finance', 'bank.match', charge(b, 700))), 'ACCEPTED')
    const c = await line(r, m, 'FEE-3', -300); await Promise.all([1, 2].map(() => r.do(m, 'finance', 'bank.match', charge(c, 300), k))); assert.deepEqual((await sums(r, m)).map((v, i) => v - was[i]), [-1000, 1000]); await r.balanced()
  })
  check('R060.2', `${m}: two charges with the same reference are both kept, or finance is told`, async r => {
    // Banks write the same words on every monthly fee.
    const at = async (rows: Row[]) => { const n = async () => (await r.db.one('SELECT count(*) n FROM bank_entry WHERE entity=?', r.w[m].entity))!.n as number, was = await n(); let said = ''; try { said = JSON.stringify(await r.do(m, 'finance', 'bank.import', { account: 'MAIN', rows })) } catch (e: any) { if (!e.code) throw e; said = 'refused ' + e.code } return { kept: await n() - was, said } }, fee = (day: string, amount: number) => ({ reference: 'BIAYA ADM', amount, day }), bad: string[] = []
    const one = await at([fee('2026-11-30', -1000)]); assert.equal(one.kept, 1); const two = await at([fee('2026-12-10', -1500)]); if (!two.kept && /^(\{\}|null)$/.test(two.said)) bad.push('the fee of the next month, with another amount, is dropped and the answer says nothing')
    const three = await at([{ reference: 'STAMP', amount: -100, day: '2026-12-01' }, { reference: 'STAMP', amount: -200, day: '2026-12-02' }]); if (three.kept === 1 && /^(\{\}|null)$/.test(three.said)) bad.push('of two different lines in one load, one is dropped and the answer says nothing'); assert.deepEqual(bad, [])
  })
}
