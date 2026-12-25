// What a company can add after its first sale. "On" has to be true for a buyer or a colleague today, and not only once.
import * as pub from '../../../platform/server/public.ts'
import { DAY } from '../../../platform/server/core.ts'
import { assert, check, hire } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { fake, live, off } from '../lib/vendor.ts'

type M = 'ID' | 'MY'
const more = async (r: Rig, m: M, who = 'owner') => Object.fromEntries(((await r.view(m, who, 'setup')).more as Row[]).map(x => [x.id, x])) as Record<string, Row>, on = async (r: Rig, m: M) => Object.entries(await more(r, m)).filter(x => x[1].on).map(x => x[0]).sort()
const iso = (t: number) => new Date(t).toISOString().slice(0, 10), lane = (r: Rig, o: Row = {}) => ({ carrier: 'Example', service: 'Road', direction: 'outward', mode: 'road', from: 'A', to: 'B', max_ml: 200, max_units: 9, fee: 1000, classification: 'Example', contract: 'Example', accepted: true, promise_days: 2, expires: iso(r.now + 60 * DAY), ...o })
/** Takes away whatever the example data has switched on. */
const bare = (r: Rig, m: M) => r.db.batch(["UPDATE merchant SET state='paused' WHERE entity=? AND kind<>'cash'", "UPDATE doc SET state='retired' WHERE entity=? AND kind IN ('lane','digital_value','tax_profile')", 'DELETE FROM booking WHERE entity=?', 'DELETE FROM slot WHERE entity=?', "UPDATE setting SET value='0' WHERE entity=? AND key='points_unit'", "UPDATE connection SET mode='fixture' WHERE entity=?"].map(q => r.db.q(q, r.w[m].entity)))

for (const m of ['ID', 'MY'] as M[]) {
  const other = m === 'ID' ? 'MY' : 'ID'
  check('R119.1', `${m}: nothing is on in a company that added nothing, and each part turns on alone`, async r => {
    const w = r.w[m]; w.who.owner.stepUp = w.who.finance.stepUp = r.now + 9e7; await bare(r, m); assert.deepEqual(await on(r, m), []); const theirs = await on(r, other); assert(theirs.length > 1, 'the other company keeps its own')
    await r.approve(m, 'warehouse', 'safety', 'lane', 'lane', lane(r)); assert.deepEqual(await on(r, m), ['delivery']); const slot = await r.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: r.now + 7200000, langs: '2', operator: w.who.adviser.staff, capacity: 1 }); assert.deepEqual(await on(r, m), ['delivery', 'visits']); assert((await pub.slots(r.env, m, r.now)).items.some(s => s.id === slot.id))
    await r.do(m, 'owner', 'setting.save', { key: 'points_unit', value: 100, reason: 'Start' }); assert.deepEqual(await on(r, m), ['delivery', 'points', 'visits']); await r.do(m, 'owner', 'setting.save', { key: 'points_unit', value: 0, reason: 'Stop' }); assert.deepEqual(await on(r, m), ['delivery', 'visits']); assert.deepEqual(await on(r, other), theirs)
  })
  check('R061.1 R119.1', `${m}: delivery is on only while a buyer gets a carrier`, async r => {
    const bad: string[] = [], seen = async () => (await pub.catalogue(r.env, m, r.now)).lanes.length > 0, same = async (what: string) => { const a = (await more(r, m)).delivery.on, b = await seen(); if (a !== b) bad.push(`${what}: the list says ${a ? 'on' : 'not on'}, a buyer gets ${b ? 'a' : 'no'} carrier`) }; await bare(r, m)
    const d = await r.do(m, 'warehouse', 'doc.save', { kind: 'lane', subject: 'x', data: lane(r) }); await same('a draft'); await r.do(m, 'warehouse', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await same('sent for review'); assert.equal((await more(r, m)).delivery.on, false); assert((await more(r, m)).delivery.wait, 'the list says that it waits'); await r.approve(m, 'warehouse', 'safety', 'lane', 'back', lane(r, { direction: 'return' })); await same('returns only'); assert.equal((await more(r, m)).delivery.on, false)
    await r.do(m, 'safety', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); await same('approved'); assert.equal((await more(r, m)).delivery.on, true); r.now += 61 * DAY; await r.db.batch([r.db.q('UPDATE session SET expires=?', r.now + DAY)]); assert.equal((await more(r, m)).delivery.on, false, 'the approval has run out'); assert.deepEqual(bad, [])
  })
  check('R119.1', `${m}: visits, payments, gift value and tax papers are on only while they work`, async r => {
    const w = r.w[m], bad: string[] = []; await bare(r, m); for (const x of Object.values(w.who)) x.stepUp = r.now + 9e7
    const is = async (id: string, want: boolean, what: string) => { if ((await more(r, m))[id].on !== want) bad.push(`${id}, ${what}: ${want ? 'not shown as on' : 'shown as on'}`) }
    await r.do(m, 'manager', 'slot.save', { location: w.store, service: 'consultation', starts: r.now + 3600000, langs: '2', operator: w.who.adviser.staff, capacity: 1 }); await is('visits', true, 'an open time'); r.now += 7200000; await is('visits', false, 'only past times')
    await r.db.batch([r.db.q("INSERT INTO merchant(id,entity,kind,label,reference,state) VALUES('mc_p',?,'transfer','Main','EX-1','paused')", w.entity)]); await is('transfer', false, 'a paused account'); const ask = await r.do(m, 'owner', 'merchant.save', { kind: 'transfer', label: 'Main', reference: 'EX-2', reason: 'New account' }); assert(ask.pending); await is('transfer', false, 'a request nobody agreed to'); if (!(await more(r, m)).transfer.wait) bad.push('transfer: the list does not say that it waits'); await r.do(m, 'finance', 'approval.decide', { id: ask.pending, accept: true, reason: 'Checked' }); await is('transfer', true, 'agreed')
    const gift = await r.do(m, 'finance', 'doc.save', { kind: 'digital_value', subject: 'primary', data: { legal_treatment: 'Example', accounting_treatment: 'Example', refund_rule: 'Example', amounts: [{ amount: 1000 }], valid_days: 30, evidence: ['Example'], expires: iso(r.now + 20 * DAY) } }).catch(e => { bad.push('test data: ' + e.code + JSON.stringify(e.detail)); return null })
    if (gift) { await is('giftvalue', false, 'a draft'); await r.do(m, 'finance', 'doc.move', { id: gift.id, rev: 1, to: 'review', reason: 'Ready' }); await is('giftvalue', false, 'in review'); await r.do(m, 'owner', 'doc.move', { id: gift.id, rev: 1, to: 'approved', reason: 'Checked' }); await is('giftvalue', true, 'approved'); await r.do(m, 'owner', 'doc.move', { id: gift.id, rev: 1, to: 'suspended', reason: 'Stop' }).catch(() => r.db.batch([r.db.q("UPDATE doc SET expires=? WHERE id=?", r.now - 1, gift.id)])); await is('giftvalue', false, 'stopped') }
    assert.deepEqual(bad, [])
  })
  check('R069.2 R119.1', `${m}: a marketplace shop is on only while its access is valid`, async r => {
    const route = m === 'ID' ? 'shopee-id' : 'shopee-my', id = r.w[m].conn[route], shop = (await r.db.one('SELECT shop FROM connection WHERE id=?', id))!.shop, bad: string[] = [], is = async (want: boolean, what: string) => { if ((await more(r, m)).channels.on !== want) bad.push(`${what}: ${want ? 'not shown as on' : 'shown as on'}`) }; await bare(r, m); for (const x of Object.values(r.w[m].who)) x.stepUp = r.now + 9e7
    await is(false, 'practice files only'); try { await live(r, route, fake({ market: m, shop }), m); await is(true, 'connected'); await r.db.batch([r.db.q('UPDATE connection SET grant_expires=? WHERE id=?', r.now - 1, id)]); await is(false, 'the access ran out'); await r.db.batch([r.db.q('UPDATE connection SET grant_expires=? WHERE id=?', r.now + DAY, id)]); await r.do(m, 'channels', 'connection.mode', { id, to: 'paused', reason: 'Stop' }); await is(false, 'paused') } finally { off() }
    assert.deepEqual(bad, [])
  })
  check('R007.1 R119.1', `${m}: the list names who has to look, and never the person who asked`, async r => {
    const w = r.w[m]; await bare(r, m); const d = await r.do(m, 'warehouse', 'doc.save', { kind: 'lane', subject: 'x', data: lane(r) }); await r.do(m, 'warehouse', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); const wait = async (who: string) => (await more(r, m, who)).delivery.wait as Row
    const names = (await wait('owner')).names as string[]; assert(names.length); assert(!names.includes((await r.view(m, 'warehouse', 'me')).name)); assert((await wait('safety')).href); assert.equal((await wait('finance')).href, null, 'finance may not decide on a carrier')
    await hire(r, m, 'both', [['owner'], ['warehouse']]); const e = await r.do(m, 'both', 'doc.save', { kind: 'lane', subject: 'y', data: lane(r) }); await r.db.batch([r.db.q("UPDATE doc SET state='retired' WHERE id=?", d.id)]); await r.do(m, 'both', 'doc.move', { id: e.id, rev: 1, to: 'review', reason: 'Ready' }); assert.equal((await wait('both')).href, null, 'nobody checks their own work')
  })
}
