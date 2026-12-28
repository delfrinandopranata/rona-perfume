// Requests that wait for a second person, and routines: what they can still come to when people leave.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Role } from '../server/bus.ts'
import { DAY } from '../server/core.ts'
import type { Row } from '../server/core.ts'
import { staff } from '../tools/seed.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
type M = 'ID' | 'MY'
const markets: M[] = ['ID', 'MY'], code = (e: Promise<unknown>) => e.then(() => 'done', (x: Row) => String(x.code))
const hire = async (m: M, who: string, grants: [Role, string?][]) => t.w[m].who[who] = await staff(t.env, t.w[m].entity, `${m.toLowerCase()}.${who}`, grants, t.now)
const see = async (m: M, who: string, id: string) => ((await t.view(m, who, 'approvals')).items as Row[]).find(x => x.id === id)
const work = async (m: M, who: string, id: string) => ((await t.view(m, who, 'work')).work as Row[]).find(x => x.id === id)?.n ?? 0

test('R007 a request of someone who lost the access says so, and only then', async () => {
  for (const m of markets) {
    const w = t.w[m], price = (reason: string, location?: string) => ({ sku: w.sku.S01, amount: 1000, reason, ...(location ? { location, channel: 'pos' } : {}) }), who = await hire(m, 'leaver', [['finance', '*']])
    const id = (await t.do(m, 'leaver', 'price.set', price('One'))).pending as string, yes = (accept = true) => t.do(m, 'owner', 'approval.decide', { id, accept, reason: 'Seen' }); assert.equal((await see(m, 'owner', id))!.gone, false); assert.equal((await see(m, 'owner', id))!.nobody, false)
    // Another job, a store instead of the company, and no job at all: each is what the answer would run into.
    for (const change of [{ grants: ['care'] }, { grants: ['finance@' + w.store] }, null]) {
      if (change) await t.do(m, 'owner', 'staff.grants', { id: who.staff, ...change, reason: 'New job' }); else { await t.do(m, 'owner', 'staff.grants', { id: who.staff, grants: ['finance'], reason: 'Back' }); assert.equal((await see(m, 'owner', id))!.gone, false); await t.do(m, 'owner', 'staff.suspend', { id: who.staff, reason: 'Left' }) }
      const refused = await code(yes()), gone = (await see(m, 'owner', id))!.gone; assert.equal(gone, refused === 'REQUESTER_REVOKED', `${JSON.stringify(change)} ${refused}`); if (refused === 'done') assert.fail('it ran')
    }
    assert(await work(m, 'owner', 'approval') > 0, 'it still waits for a no'); assert.equal(await code(yes(false)), 'done'); assert.equal((await see(m, 'owner', id))!.gone, undefined, 'an answered one is only history')
  }
})
test('R007 a request that nobody else can answer says so to whoever asked', async () => {
  for (const m of markets) {
    const w = t.w[m], id = (await t.do(m, 'finance', 'price.set', { sku: w.sku.S01, amount: 1000, reason: 'Two' })).pending as string, a = (await see(m, 'finance', id))!; assert.equal(a.nobody, false)
    const others = await t.db.all("SELECT DISTINCT s.id FROM staff s JOIN staff_grant g ON g.staff=s.id WHERE s.entity=? AND s.state='active' AND s.person<>? AND g.role IN (SELECT value FROM json_each(?))", w.entity, w.who.finance!.person, JSON.stringify(a.approvers)), set = (state: string) => t.db.batch(others.map(x => t.db.q('UPDATE staff SET state=? WHERE id=?', state, x.id))); assert(others.length)
    await set('suspended'); try { const alone = (await see(m, 'finance', id))!; assert.equal(alone.nobody, true); assert.equal(alone.gone, false) } finally { await set('active') }
    await t.do(m, 'owner', 'approval.decide', { id, accept: false, reason: 'No' })
  }
})
test('R007 whoever asked hears that it ran out, however many others asked since', async () => {
  const w = t.w.ID, was = t.now, id = (await t.do('ID', 'finance', 'price.set', { sku: w.sku.S01, amount: 1000, reason: 'Three' })).pending as string
  try {
    await t.db.batch(Array.from({ length: 90 }, (_, i) => t.db.q("INSERT INTO approval(id,entity,op,object,digest,input,summary,requester,requester_staff,state,created,expires) SELECT 'ap_many'||?1,entity,op,object,digest,input,summary,'pe_other','st_other','used',created+1000+?1,expires FROM approval WHERE id=?2", i, id)))
    t.now += 3 * DAY + 60000; const a = await see('ID', 'finance', id); assert(a, 'the request is still in the list'); assert.equal(a.state, 'expired'); assert(await work('ID', 'finance', 'refused') >= 1)
  } finally { t.now = was }
})
test('R101 a routine whose owner left belongs to nobody, on the screen as in its count', async () => {
  for (const m of markets) {
    const who = await hire(m, 'keeper', [['manager', '*']]), id = (await t.do(m, 'manager', 'doc.save', { kind: 'routine', subject: 'keep-' + m, data: { name: 'Compare channels', cadence: 'daily', owner: who.name, escalation: 'x' } })).id as string
    const list = async () => { const x = await t.view(m, 'manager', 'docs', { kind: 'routine' }); return { unheld: (x.items as Row[]).find(r => r.id === id)!.unheld, sum: x.sums?.unheld } }, a = await list(); assert.equal(a.unheld, 0)
    await t.do(m, 'owner', 'staff.suspend', { id: who.staff, reason: 'Left' }); const b = await list(); assert.equal(b.unheld, 1); assert.equal(b.sum, a.sum + 1)
  }
})
