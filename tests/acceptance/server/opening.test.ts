// Opening data becomes products and stock once, for what the second person saw, and at its worth in the books.
import { assert, check, hire, key, refusal } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { act, meet, settle } from '../lib/meet.ts'
import * as pub from '../../../platform/server/public.ts'

type M = 'ID' | 'MY'
const facts = { family: 'fresh', concentration: 'Eau de Parfum', intensity: 2 }, both = ['ID', 'MY'] as M[]
const bottle = (k: string, name: string, more: Row = {}) => ({ key: k, house: 'Rona', name, kind: 'bottle', ml: 30, price: 50000, ...facts, ...more })
const stage = async (r: Rig, m: M, kind: string, rows: Row[], who = 'buyer') => (await r.do(m, who, 'onboard.stage', { kind, rows })).id as string
const ask = (r: Rig, m: M, id: string, rows: number, worth = 0, location?: string, who = 'buyer', k = key()) => r.do(m, who, 'onboard.apply', { id, rows, worth, ...(location ? { location } : {}) }, k)
const yes = (id: string) => ({ id, accept: true, reason: 'Checked' })
/** Everything that opening data can create. */
const counts = (r: Rig, m: M) => r.db.one('SELECT (SELECT count(*) FROM sku WHERE entity=?1) sku,(SELECT count(*) FROM scent WHERE entity=?1) scent,(SELECT count(*) FROM house WHERE entity=?1) house,(SELECT count(*) FROM alias WHERE entity=?1) alias,(SELECT count(*) FROM price WHERE entity=?1) price,(SELECT count(*) FROM lot WHERE entity=?1) lot,(SELECT count(*) FROM movement WHERE entity=?1) movement,(SELECT count(*) FROM journal WHERE entity=?1) journal', r.w[m].entity)
const code = async (r: Rig, id: string) => (await r.db.one('SELECT code FROM sku WHERE id=?', id))!.code as string
const lots = (r: Rig, m: M, like: string) => r.db.all('SELECT l.*,s.qty,s.bucket,s.location FROM lot l JOIN stock s ON s.lot=l.id AND s.qty>0 WHERE l.entity=? AND l.code LIKE ? ORDER BY l.code', r.w[m].entity, like)

for (const m of both) {
  check('R117.2', `${m}: opening data asked for, approved and sent again makes everything once`, async r => {
    const w = r.w[m], was = (await counts(r, m))!, id = await stage(r, m, 'product', [bottle('ZA30', 'Zara Satu', { barcode: '7770000000011' }), bottle('ZA50', 'Zara Satu', { ml: 50 })]), k = key()
    const [a, b] = await Promise.all([ask(r, m, id, 2, 0, undefined, 'buyer', k), ask(r, m, id, 2, 0, undefined, 'buyer', k)]); assert.equal(a.pending, b.pending, 'one request sent twice is one approval'); assert.deepEqual(await counts(r, m), was, 'nothing is made before the second person agrees')
    const more = await ask(r, m, id, 2); const x = await Promise.all([settle(r.do(m, 'finance', 'approval.decide', yes(a.pending))), settle(r.do(m, 'owner', 'approval.decide', yes(more.pending)))]); assert.equal(x.filter(y => y.code === 'done').length, 1, JSON.stringify(x))
    const now = (await counts(r, m))!; assert.deepEqual([now.sku - was.sku, now.scent - was.scent, now.house - was.house, now.alias - was.alias, now.price - was.price, now.lot - was.lot], [2, 1, 0, 1, 2, 0])
    assert.notEqual(await refusal(ask(r, m, id, 2)), 'ACCEPTED'); const again = await stage(r, m, 'product', [bottle('ZA30', 'Zara Satu', { barcode: '7770000000011' }), bottle('ZA50', 'Zara Satu', { ml: 50 })]); assert.notEqual(await refusal(ask(r, m, again, 2)), 'ACCEPTED')
    const s = await stage(r, m, 'opening', [{ key: 'z1', sku: 'ZA30', lot: 'ZL-1', qty: 7, unit_cost: 1300 }]), p = await ask(r, m, s, 1, 9100, w.store), q = await ask(r, m, s, 1, 9100, w.store); await r.do(m, 'finance', 'approval.decide', yes(p.pending)); assert.notEqual(await refusal(r.do(m, 'finance', 'approval.decide', yes(q.pending))), 'ACCEPTED'); assert.notEqual(await refusal(r.do(m, 'finance', 'approval.decide', yes(p.pending))), 'ACCEPTED')
    assert.equal((await lots(r, m, 'ZL-%')).reduce((n, l) => n + l.qty, 0), 7); await r.balanced()
  })
  check('R117.2', `${m}: two sheets approved at the same moment do not make a lot, a house or a fragrance twice`, async r => {
    const w = r.w[m], bad: string[] = [], c = await code(r, w.sku.S01)
    const pair = async (rows: Row[][], kind: string, worth: number) => { const ids = []; for (const x of rows) ids.push(await stage(r, m, kind, x)); const asks = []; for (const id of ids) asks.push((await ask(r, m, id, 1, worth, kind === 'opening' ? w.store : undefined)).pending); return meet(r, act(r, m, 'finance', 'approval.decide', yes(asks[0])), act(r, m, 'owner', 'approval.decide', yes(asks[1]))) }
    const one = await pair([[{ key: 'r1', sku: c, lot: 'RACE-1', qty: 3, unit_cost: 100 }], [{ key: 'r2', sku: c, lot: 'RACE-1', qty: 3, unit_cost: 100 }]], 'opening', 300), n = (await lots(r, m, 'RACE-1')).length; if (n !== 1) bad.push(`lot RACE-1 exists ${n} times (${one.codes})`)
    const two = await pair([[bottle('RC1', 'Kembar Satu', { house: 'Rumah Baru', kind: 'partner' })], [bottle('RC2', 'Kembar Satu', { house: 'Rumah Baru', kind: 'partner', ml: 50 })]], 'product', 0)
    const h = (await r.db.one("SELECT count(*) n FROM house WHERE entity=? AND name='Rumah Baru'", w.entity))!.n, f = (await r.db.one("SELECT count(*) n FROM scent WHERE entity=? AND name='Kembar Satu'", w.entity))!.n; if (h !== 1) bad.push(`house exists ${h} times (${two.codes})`); if (f !== 1) bad.push(`fragrance exists ${f} times (${two.codes})`)
    assert.deepEqual(bad, []); await r.balanced()
  })
  check('R117.1 R054.1', `${m}: what changed after the request is not made on the old approval, and nobody approves their own request`, async r => {
    const w = r.w[m], c = await code(r, w.sku.S01), was = await counts(r, m)
    const id = await stage(r, m, 'opening', [{ key: 'c1', sku: c, lot: 'CH-1', qty: 2, unit_cost: 1000 }, { key: 'c2', sku: c, lot: 'CH-2', qty: 3, unit_cost: 1000 }]), p = (await ask(r, m, id, 2, 5000, w.store)).pending
    // One row is corrected in a new sheet while the request waits.
    await stage(r, m, 'opening', [{ key: 'c2', sku: c, lot: 'CH-2', qty: 300, unit_cost: 1000 }]); assert.notEqual(await refusal(r.do(m, 'finance', 'approval.decide', yes(p))), 'ACCEPTED'); assert.deepEqual(await counts(r, m), was)
    for (const [rows, worth] of [[1, 5000], [2, 2000], [1, 1999], [1, 0]]) assert.notEqual(await refusal(ask(r, m, id, rows, worth, w.store)), 'ACCEPTED', `${rows} rows worth ${worth}`)
    assert.notEqual(await refusal(ask(r, m, id, 1, 2000)), 'ACCEPTED', 'stock needs a place'); assert.notEqual(await refusal(ask(r, m, id, 1, 2000, r.w[m === 'ID' ? 'MY' : 'ID'].store)), 'ACCEPTED', 'a store of the other seller'); assert.notEqual(await refusal(ask(r, m === 'ID' ? 'MY' : 'ID', id, 1, 2000, r.w[m === 'ID' ? 'MY' : 'ID'].store)), 'ACCEPTED', 'a sheet of the other seller')
    // The same person with a second account, and the requester who also holds an approving role.
    const own = (await ask(r, m, id, 1, 2000, w.store, 'finance')).pending; await hire(r, m, 'twin', [['owner']], w.who.finance.person); w.who.twin.stepUp = r.now + 300000
    for (const who of ['finance', 'twin']) assert.equal(await refusal(r.do(m, who, 'approval.decide', yes(own))), 'SELF_APPROVAL', who)
    for (const who of ['manager', 'safety', 'buyer']) assert.notEqual(await refusal(r.do(m, who, 'approval.decide', yes(own))), 'ACCEPTED', who); assert.deepEqual(await counts(r, m), was)
    await r.do(m, 'owner', 'approval.decide', yes(own)); assert.deepEqual((await lots(r, m, 'CH-%')).map(l => [l.code, l.qty]), [['CH-1', 2]])
  })
  check('R117.1 R008.1', `${m}: opening stock is in the books at its worth, waits for a check and is owed to nobody`, async r => {
    const w = r.w[m], own = await code(r, w.sku.S01), acc = ['inventory', 'opening_balance', 'payable:supplier', 'cogs', 'revenue', 'expense:petty'], sum = async () => Promise.all(acc.map(a => r.account(m, a))), was = await sum(), free = await r.free(w.sku.S01)
    const rows = [{ key: 'b1', sku: own, lot: 'BK-1', qty: 3, unit_cost: 12345 }, { key: 'b2', sku: own, lot: 'BK-2', qty: 1, unit_cost: 0 }, { key: 'b3', sku: own, lot: 'BK-1', qty: 9, unit_cost: 500 }, { key: 'b4', sku: own, lot: 'BK-4', qty: 5, unit_cost: 700, expiry: '2026-12-01' }], worth = 3 * 12345 + 4500 + 3500
    const id = await stage(r, m, 'opening', rows), left = (await r.view(m, 'buyer', 'onboarding', { batch: id })).left; assert.deepEqual([left.rows, left.worth, left.ready], [4, worth, 2]); assert.deepEqual(left.why.map((x: Row) => x.n), [3, 4])
    const p = await ask(r, m, id, 4, worth, w.store); await r.do(m, 'finance', 'approval.decide', yes(p.pending)); const now = await sum(); assert.deepEqual(now.map((x, i) => x - was[i]), [3 * 12345, -3 * 12345, 0, 0, 0, 0]); await r.balanced()
    const made = await lots(r, m, 'BK-%'); assert.deepEqual(made.map(l => [l.code, l.qty, l.bucket, l.state, l.unit_cost, l.location]), [['BK-1', 3, 'quarantine', 'quarantine', 12345, w.store], ['BK-2', 1, 'quarantine', 'quarantine', 0, w.store]]); assert.equal(await r.free(w.sku.S01), free, 'nothing is on sale before a check')
    const free2 = await stage(r, m, 'opening', [{ key: 'b9', sku: own, lot: 'BK-9', qty: 4, unit_cost: 0 }]); const q = await ask(r, m, free2, 1, 0, w.store); await r.do(m, 'owner', 'approval.decide', yes(q.pending)); assert.equal((await lots(r, m, 'BK-9')).length, 1); await r.balanced()
  })
  check('R117.1', `${m}: a row that looks odd gets an outcome, and its sheet can still be opened and used`, async r => {
    const bad: string[] = [], odd: [string, string, Row[]][] = [['very long text', 'product', [bottle('OD1', 'Odd', { note: 'x'.repeat(2600) }), bottle('OD2', 'Oddity')]], ['quotes and signs', 'product', [bottle('OD3', '\u0001'.repeat(80), { house: '\u0001'.repeat(80), concentration: '\u0001'.repeat(40), barcode: '\u0001'.repeat(64) })]], ['no letters of the alphabet', 'product', [bottle('OD4', '香水')]], ['an empty row', 'product', [null as any, bottle('OD5', 'Odd Five')]], ['a number too large', 'opening', [{ key: 'o1', sku: await code(r, r.w[m].sku.S01), lot: 'BIG', qty: 1000000, unit_cost: 10000000000 }]]]
    for (const [what, kind, rows] of odd) { const s = await settle(r.do(m, 'buyer', 'onboard.stage', { kind, rows })).catch(e => ({ code: 'crash: ' + e.message, result: null })); if (s.code.startsWith('crash')) { bad.push(`${what}: ${s.code}`); continue } if (!s.result) continue
      const n = Object.values(s.result.totals as Row).reduce((a: number, b: any) => a + b, 0); if (n !== rows.length) bad.push(`${what}: ${n} outcomes for ${rows.length} rows`)
      const v = await r.view(m, 'buyer', 'onboarding', { batch: s.result.id }).catch(e => { bad.push(`${what}: the sheet cannot be opened (${e.message})`); return null }); if (v?.left.ready) { const x = await settle(ask(r, m, s.result.id, v.left.rows, v.left.worth, kind === 'opening' ? r.w[m].store : undefined).then(p => r.do(m, 'finance', 'approval.decide', yes(p.pending)))).catch(e => ({ code: 'crash: ' + e.message })); if (x.code !== 'done') bad.push(`${what}: ready, but ${x.code}`) } }
    assert.deepEqual(bad, [])
  })
  check('R117.1', `${m}: a shop opens only when a customer could buy something, and a closed shop takes no order`, async r => {
    const w = r.w[m], open = async (o = true) => { const a = await r.do(m, 'owner', 'shop.open', { open: o, reason: 'Test of the shop' }); return a.pending ? r.do(m, 'finance', 'approval.decide', yes(a.pending)) : a }, quote = () => pub.quote(r.env, { market: m, location: w.store, lines: [{ sku: w.sku.S01, qty: 1 }], fulfil: 'pickup' }, '1.1.1.1', r.now)
    for (const x of Object.values(w.who)) x.stepUp = r.now + 9e7
    const bad: string[] = [], q = await quote(), before = (await r.db.one('SELECT count(*) n FROM orders'))!.n; await open(false)
    assert.notEqual(await refusal(quote()), 'ACCEPTED', 'a price in a closed shop'); assert.notEqual(await refusal(pub.catalogue(r.env, m, r.now)), 'ACCEPTED'); if (await refusal(pub.submit(r.env, { quote: q.id, secret: 'a'.repeat(48), total: q.total, lang: 2 }, '1.1.1.2', r.now)) === 'ACCEPTED' || (await r.db.one('SELECT count(*) n FROM orders'))!.n !== before) bad.push('an order on an earlier price went through in a closed shop')
    for (const who of ['manager', 'finance', 'safety']) assert.notEqual(await refusal(r.do(m, who, 'shop.open', { open: true, reason: 'Not the owner' })), 'ACCEPTED', who)
    // Each part in turn is missing, then put back.
    const one = async (what: string, sql: string[], back: string[]) => { await r.db.batch(sql.map(s => r.db.q(s, w.entity))); const c = await refusal(open()); if (c !== 'NOT_READY') { bad.push(`${what}: ${c}`); await open(false) } await r.db.batch(back.map(s => r.db.q(s, w.entity))) }
    await one('no way to pay', ["UPDATE merchant SET state='paused' WHERE entity=?"], ["UPDATE merchant SET state='active' WHERE entity=?"]); await one('no product text', ["UPDATE scent SET state='draft' WHERE entity=? AND state='published'"], ["UPDATE scent SET state='published' WHERE entity=? AND state='draft'"])
    await one('no price', ["UPDATE price SET starts=starts+9e12 WHERE entity=?"], ["UPDATE price SET starts=starts-9e12 WHERE entity=?"].map(s => s.replace('starts-9e12', 'CAST(starts-9000000000000 AS INTEGER)')))
    await one('no product files', ["UPDATE doc SET state='retired' WHERE entity=? AND kind LIKE 'dossier.%' AND state='approved'"], ["UPDATE doc SET state='approved' WHERE entity=? AND kind LIKE 'dossier.%' AND state='retired'"]); await one('no tax rule', ["UPDATE doc SET state='retired' WHERE entity=? AND kind='tax' AND state='approved'"], ["UPDATE doc SET state='approved' WHERE entity=? AND kind='tax' AND state='retired'"])
    assert.equal(await refusal(open()), 'ACCEPTED', 'a complete shop opens'); await quote(); await open(false)
    // Every part is there, but no product has all of them: one has a price, the others have the rest.
    const skus = await r.db.all("SELECT id FROM sku WHERE entity=? AND kind IN ('bottle','partner','vial','kit') AND state='active'", w.entity), first = w.sku.S01
    await r.db.batch([r.db.q("UPDATE price SET ends=? WHERE entity=? AND sku<>?", r.now - 1, w.entity, first), r.db.q("UPDATE doc SET state='retired' WHERE entity=? AND kind LIKE 'dossier.%' AND subject=?", w.entity, first)]); assert(skus.length > 1)
    const s = await r.view(m, 'owner', 'setup'); assert.equal(s.ready, 0); const c = await refusal(open()); if (c === 'ACCEPTED') bad.push('no product is ready for sale, and the shop opened'); assert.deepEqual(bad, [])
  })
  check('R117.1 R008.1', `${m}: a large opening stock that the check accepts can also be used, up to the limit`, async r => {
    const w = r.w[m], c = await code(r, w.sku.S01), bad: string[] = []
    for (const [lot, qty, cost] of [['LG-1', 100000, 100000], ['LG-2', 100000, 200000], ['LG-3', 1000000, 10000000]] as [string, number, number][]) {
      const x = await r.do(m, 'buyer', 'onboard.stage', { kind: 'opening', rows: [{ key: lot, sku: c, lot, qty, unit_cost: cost }] }); if (!x.totals.accepted) { bad.push(`${lot}: set aside`); continue }
      const v = await r.view(m, 'buyer', 'onboarding', { batch: x.id }), was = await r.account(m, 'inventory'), y = await settle(ask(r, m, x.id, 1, v.left.worth, w.store).then(p => r.do(m, 'finance', 'approval.decide', yes(p.pending)))); if (y.code !== 'done') bad.push(`worth ${qty * cost}: ready ${v.left.ready}, but ${y.code}`); else assert.equal(await r.account(m, 'inventory') - was, qty * cost)
    }
    await r.balanced(); assert.deepEqual(bad, [])
  })
  check('R117.1', `${m}: an order that is being placed while the owner closes the shop is refused and holds no stock`, async r => {
    const w = r.w[m], free = await r.free(w.sku.S01), q = await pub.quote(r.env, { market: m, location: w.store, lines: [{ sku: w.sku.S01, qty: 1 }], fulfil: 'pickup' }, '1.1.1.1', r.now), n = async () => (await r.db.one('SELECT count(*) n FROM orders'))!.n, was = await n(); w.who.owner.stepUp = r.now + 300000
    const x = await meet(r, (env, now) => pub.submit(env, { quote: q.id, secret: 'b'.repeat(48), total: q.total, lang: 2 }, '1.1.1.2', now), act(r, m, 'owner', 'shop.open', { open: false, reason: 'Closing now' }), sql => /INSERT INTO orders/.test(sql)); assert.equal(x.codes[1], 'done'); assert.notEqual(x.codes[0], 'done'); assert.equal(await n(), was); assert.equal(await r.free(w.sku.S01), free)
  })
}
