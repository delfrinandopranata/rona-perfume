// After a bad connection a screen asks whether a change was saved. The answer has to be true for good, and about the person's own changes only.
import { handle } from '../../../platform/server/index.ts'
import { settle as ask } from '../../../platform/server/bus.ts'
import { sweep } from '../../../platform/server/jobs.ts'
import { act, meet, meetEarly, settle } from '../lib/meet.ts'
import type { Act } from '../lib/meet.ts'
import { assert, check, cookieFor, key, origin, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'

type M = 'ID' | 'MY'
const asked = (r: Rig, m: M, who: string, op: string, k: string): Act => (env, now) => ask(env, r.w[m].who[who], op, k, now)
const fresh = (r: Rig) => { for (const m of ['ID', 'MY'] as M[]) for (const x of Object.values(r.w[m].who) as Row[]) x.stepUp = r.now + 3600000 }
/** Everything except the keys, sessions and counters themselves. */
const facts = async (r: Rig) => { const names = (await r.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name NOT IN ('idem','session','throttle','usage_day')")).map(x => x.name as string).sort(), out: Row = {}; for (const n of names) out[n] = JSON.stringify(await r.db.all(`SELECT * FROM "${n}"`)); return out }
const moved = (a: Row, b: Row) => Object.keys(a).filter(k => a[k] !== b[k])
async function web(r: Rig, path: string, body: Row, cookie = '', headers: Record<string, string> = { origin, 'x-rona': '1' }) {
  try { const x = await handle(new Request(origin + '/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '4.4.4.4', ...headers, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), r.env, Date.now()); return { status: x.status, json: await x.json() as Row } } catch (e: any) { if (typeof e.status !== 'number') throw e; return { status: e.status as number, json: { code: e.code } as Row } }
}

for (const m of ['ID', 'MY'] as M[]) {
  check('R054.2 R050.2', `${m}: what was answered as not saved is never saved, whatever the change and whenever it arrives`, async r => {
    fresh(r); const w = r.w[m], sku = w.sku.S02, bad: string[] = [], line = [{ sku, qty: 1 }], paid = async () => { const x = await r.web(m, line); await r.pay(m, x.o.id, x.q.total); return x.o.id as string }, shift = (await r.do(m, 'cashier', 'shift.open', { till: w.till, float: 0 })).id, total = (await r.view(m, 'cashier', 'price', { lines: JSON.stringify(line) })).total
    const open = await r.web(m, line), a = await paid(), b = await paid(), gone = await paid(); await r.do(m, 'manager', 'order.cancel', { id: gone, reason: 'Not wanted' }); const t = (await r.db.one('SELECT id,amount FROM tender WHERE order_id=?', gone))!, waits = (await r.do(m, 'care', 'refund.request', { order: gone, tender: t.id, amount: t.amount, reason: 'Cancelled' })).pending
    const route = m === 'ID' ? 'shopee-id' : 'shopee-my', cases: [string, string, Row][] = [
      ['cashier', 'pos.sale', { shift, lines: line, expect: total, tenders: [{ kind: 'cash', amount: total }] }], ['finance', 'tender.record', { order: open.o.id, kind: 'transfer', amount: open.q.total, reference: 'LOST-1', evidence: 'provider_confirmed' }], ['manager', 'order.cancel', { id: a, reason: 'Not wanted' }],
      ['finance', 'approval.decide', { id: waits, accept: true, reason: 'Checked' }], ['care', 'refund.request', { order: gone, tender: t.id, amount: t.amount - 1, reason: 'Again' }], ['warehouse', 'lot.receive', { location: w.store, sku: w.sku.S01, code: 'LOST-LOT', ownership: 'own', unit_cost: 1000, expiry: '2028-01-01', good: 2, damaged: 0 }],
      ['channels', 'import.stage', { connection: w.conn[route], csv: `route,shop,order,line,listing,units,unit_amount,currency\n${route},alpha,LOST-9,1,I1,1,100,${m === 'ID' ? 'IDR' : 'MYR'}` }], ['care', 'doc.save', { kind: 'care', data: { topic: 'Lost', location: w.store, note: 'x', due: '2026-12-20' } }], ['safety', 'recall.open', { lot: w.lot.S03 ?? w.lot.P01, reason: 'Loose cap' }], ['finance', 'price.set', { sku: w.sku.S01, amount: 12300, reason: 'New price' }]]
    for (const [who, op, input] of cases) for (const together of [meet, meetEarly]) {
      if (together === meetEarly && op === 'doc.save') continue // It reads nothing before it writes, so there is no earlier moment.
      const k = key(), was = await facts(r), x = await together(r, act(r, m, who, op, input, k), asked(r, m, who, op, k)); if (x.second.result?.saved !== false) bad.push(`${op}: answered ${JSON.stringify(x.second)}`); if (x.first.code !== 'STOPPED') bad.push(`${op}: ${x.first.code}`)
      const late = await settle(act(r, m, who, op, input, k)(r.env, r.now)); if (late.code !== 'STOPPED') bad.push(`${op} late: ${late.code}`); const did = moved(was, await facts(r)); if (did.length) bad.push(`${op} left something in ${did.join()}`)
    }
    // The same key also stays closed after the daily clean-up of a day later.
    const k = key(), sent = act(r, m, 'manager', 'order.cancel', { id: b, reason: 'Not wanted' }, k); assert.equal((await ask(r.env, w.who.manager, 'order.cancel', k, r.now)).saved, false); r.now += 2 * 3600000; await sweep(r.env, r.now); assert.equal((await settle(sent(r.env, r.now))).code, 'STOPPED')
    // Every one of them can still be done with a new key, so the refusals above were about the key.
    fresh(r)
    for (const [who, op, input] of cases) { const c = await refusal(r.do(m, who, op, input)); if (c !== 'ACCEPTED' && op !== 'refund.request') bad.push(`${op} afresh: ${c}`) }
    assert.deepEqual(bad, []); await r.balanced()
  })
  check('R054.2 R006.3', `${m}: nobody learns or stops the change of another person`, async r => {
    fresh(r); const o = m === 'ID' ? 'MY' : 'ID', x = await r.web(m, [{ sku: r.w[m].sku.S02, qty: 1 }]), k = key(), input = { order: x.o.id, kind: 'transfer', amount: x.q.total, reference: 'MINE-1', evidence: 'provider_confirmed' }, others: [M, string][] = [[m, 'manager'], [m, 'cashier'], [m, 'controller'], [m, 'owner'], [o, 'finance']]
    for (const [mk, who] of others) assert.deepEqual(await ask(r.env, r.w[mk].who[who], 'tender.record', k, r.now), { saved: false }, who)
    const done = await r.do(m, 'finance', 'tender.record', input, k); for (const [mk, who] of others) assert.deepEqual(await ask(r.env, r.w[mk].who[who], 'tender.record', k, r.now), { saved: false }, who)
    const mine = await ask(r.env, r.w[m].who.finance, 'tender.record', k, r.now); assert.equal(mine.saved, true); assert.equal(mine.result.id, done.id); assert.equal((await ask(r.env, r.w[m].who.finance, 'order.cancel', k, r.now)).saved, false, 'another action under the same key is another change')
    // Two buyers and staff share no keys either: the key of an order in the shop says nothing here.
    const said = JSON.stringify(await ask(r.env, r.w[m].who.owner, 'pos.sale', x.secret, r.now)); assert.equal(said, '{"saved":false}')
  })
  check('X02 X04', `${m}: the question itself needs a session, the right site and a known action`, async r => {
    const cookie = await cookieFor(r, m, 'finance'), q = { op: 'tender.record', key: key() }; assert.deepEqual((await web(r, 'staff/settle', q, cookie)).json, { saved: false }); assert.equal((await web(r, 'staff/settle', q)).status, 401); assert.equal((await web(r, 'staff/settle', q, cookie, { origin: 'https://elsewhere.test', 'x-rona': '1' })).status, 403)
    for (const bad of [{}, { op: 'tender.record' }, { key: key() }, { op: 'constructor', key: key() }, { op: '__proto__', key: key() }, { op: ['tender.record'], key: key() }, { op: 'tender.record', key: { a: 1 } }, { op: 'tender.record', key: 'x' }, { op: 'tender.record', key: 'y'.repeat(200) }]) { const a = await web(r, 'staff/settle', bad, cookie); assert(a.status >= 400 && a.status < 500, JSON.stringify([bad, a])) }
    await r.db.batch([r.db.q('UPDATE session SET revoked=1')]); assert.equal((await web(r, 'staff/settle', q, cookie)).status, 401)
  })
}
