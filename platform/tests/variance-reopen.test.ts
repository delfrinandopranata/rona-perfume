// A payout difference that was explained wrongly is opened again: the money it moved goes back by an entry of its own, and the difference waits once more.
import test, { afterEach, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY, dayIn } from '../server/core.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(() => t.close())
type M = 'ID' | 'MY'
const shop = { ID: 'shopee-id', MY: 'shopee-my' }, odd = (amount: number) => ({ order: 'none', kind: 'odd_fee', amount })
const paper = (m: M, lines: Row[], more: Row = {}) => t.do(m, 'finance', 'statement.import', { connection: t.w[m].conn[shop[m]], ext: 'VR:1', day: dayIn(m, t.now), declared: lines.reduce((a, l) => a + l.amount, 0), lines, ...more }) as Promise<Row>
const waits = async (m: M) => (await t.view(m, 'finance', 'settlements')).variances as Row[], answered = async (m: M, id: string, who = 'finance') => (await t.view(m, who, 'statement', { id })).answers as Row[]
const explain = (m: M, id: string, account?: string, who = 'finance') => t.do(m, who, 'variance.explain', { id, note: 'Seen in the dispute', ...(account ? { account } : {}) }), back = (m: M, id: string, who = 'finance') => t.do(m, who, 'variance.reopen', { id, reason: 'Wrong account' })
const entries = (id: string) => t.db.all("SELECT id,day,original_ym,reverses FROM journal WHERE ref>=?1 AND ref<?1||';' ORDER BY at,reverses IS NOT NULL", 'explain:' + id)

for (const m of ['ID', 'MY'] as const) test(`[R084] ${m}: a line explained wrongly waits again, and can be explained as often as needed`, async () => {
  const at = (a: string) => t.account(m, a), base = [await at('suspense'), await at('write_off'), await at('fees:service')], moved = async () => [await at('suspense') - base[0], await at('write_off') - base[1], await at('fees:service') - base[2]]
  const s = await paper(m, [odd(-700)]), [v] = await waits(m); assert.deepEqual(await moved(), [700, 0, 0]); await refuses(back(m, v.id), 'VARIANCE'); assert.deepEqual(await answered(m, s.id), [])
  await explain(m, v.id, 'write_off'); assert.deepEqual(await moved(), [0, 700, 0]); const [a] = await answered(m, s.id); assert.deepEqual([a.id, a.n, a.amount, a.note, a.account], [v.id, 1, -700, 'Seen in the dispute', 'write_off']); assert.ok(a.who)
  t.now += 1000; await back(m, v.id); assert.deepEqual(await moved(), [700, 0, 0]); const [w] = await waits(m); assert.deepEqual([w.id, w.note, w.amount], [v.id, 'Unknown line type', -700]); assert.ok(w.due > t.now + 6 * DAY); assert.deepEqual(await answered(m, s.id), [])
  t.now += 1000; await explain(m, v.id, 'fees:service'); assert.deepEqual(await moved(), [0, 0, 700]); assert.equal((await answered(m, s.id))[0].account, 'fees:service'); t.now += 1000; await back(m, v.id); assert.deepEqual(await moved(), [700, 0, 0])
  // An answer that moved nothing leaves nothing to take back, and the older entries are not touched again.
  t.now += 1000; await explain(m, v.id); assert.equal((await answered(m, s.id))[0].account, null); t.now += 1000; await back(m, v.id); assert.deepEqual(await moved(), [700, 0, 0]); const all = await entries(v.id); assert.equal(all.length, 4); assert.deepEqual(all.filter(j => j.reverses).map(j => j.reverses), all.filter(j => !j.reverses).map(j => j.id)); await t.balanced()
})
test('[R084] a corrected paper still undoes everything once, also after a line was opened again', async () => {
  const at = async () => [await t.account('ID', 'suspense'), await t.account('ID', 'write_off')], base = await at(), now = async () => (await at()).map((n, i) => n - base[i]); await paper('ID', [odd(-700)]); const [v] = await waits('ID'); await explain('ID', v.id, 'write_off'); t.now += 1000; await back('ID', v.id)
  t.now += 1000; await paper('ID', [odd(-900)]); assert.deepEqual(await now(), [900, 0]); await explain('ID', v.id, 'write_off'); assert.deepEqual(await now(), [0, 900]); t.now += 1000; await paper('ID', [odd(-950)]); assert.deepEqual(await now(), [950, 0])
  // The answer to the newest paper moved nothing, so the entry for the earlier one stays out of it.
  await explain('ID', v.id); t.now += 1000; await back('ID', v.id); assert.deepEqual(await now(), [950, 0]); await t.balanced()
})
test('[R084] a difference in the stated total opens again, and one that a corrected paper settled does not', async () => {
  const s = await paper('ID', [{ order: 'none', kind: 'commission', amount: -500 }], { declared: -450 }), [line, net] = [(await waits('ID')).find(v => v.kind === 'statement_line')!, (await waits('ID')).find(v => v.kind === 'statement_net')!]; await explain('ID', line.id); await explain('ID', net.id)
  assert.deepEqual((await answered('ID', s.id)).map(a => [a.n, a.amount]), [[null, 50], [1, -500]]); await back('ID', net.id); assert.equal((await waits('ID'))[0].note, 'Declared net differs from its lines'); await explain('ID', net.id)
  t.now += 1000; const z = await paper('ID', [{ order: 'none', kind: 'commission', amount: -450 }]); assert.deepEqual((await waits('ID')).map(v => v.amount), [-450]); assert.deepEqual(await answered('ID', z.id), []); await refuses(back('ID', net.id), 'VARIANCE'); assert.deepEqual(await answered('ID', s.id), [], 'an old paper has nothing to open')
})
test('[R084] in a closed month nothing moves: the difference and its reversal belong to this month', async () => {
  const today = dayIn('ID', t.now), old = dayIn('ID', t.now - 40 * DAY), real = t.now; t.now -= 40 * DAY; await t.do('ID', 'finance', 'statement.import', { connection: t.w.ID.conn['shopee-id'], ext: 'VR:1', day: old, declared: -700, lines: [odd(-700)] }); const [v] = await waits('ID'); await explain('ID', v.id, 'write_off'); t.now = real
  await t.db.q("INSERT INTO period(entity,ym,state,report,digest,at) VALUES(?,?,'closed','{}','x',?)", t.w.ID.entity, old.slice(0, 7), t.now).run(); await back('ID', v.id); assert.deepEqual((await entries(v.id)).map(j => [j.day, j.original_ym]), [[old, null], [today, old.slice(0, 7)]]); assert.equal((await waits('ID'))[0].day, today)
})
test('[R084] only finance of the company opens one, and a till difference stays with its shift', async () => {
  await paper('ID', [odd(-700)]); const [v] = await waits('ID'); await explain('ID', v.id, 'write_off'); for (const who of ['manager', 'channels', 'owner']) await refuses(back('ID', v.id, who), 'FORBIDDEN'); await refuses(back('MY', v.id), 'VARIANCE'); await refuses(t.do('ID', 'finance', 'variance.reopen', { id: v.id, reason: ' ' }), 'INPUT')
  await t.db.q("INSERT INTO variance(id,entity,kind,ref,amount,currency,state,note,at) VALUES('va_till',?,'till','sh_x',5,'IDR','explained','x',?)", t.w.ID.entity, t.now).run(); await refuses(back('ID', 'va_till'), 'VARIANCE')
})
