// Care requests, adverse reports and takedowns, from the first report to closing, in both countries.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import { DAY } from '../server/core.ts'
import { sweep } from '../server/jobs.ts'

let t: Rig
type M = 'ID' | 'MY'
const both: M[] = ['ID', 'MY'], other = (m: M): M => m === 'ID' ? 'MY' : 'ID'
before(async () => { t = await open() })
after(async () => { await t.close() })
const iso = (n: number) => new Date(t.now + n * DAY + 8 * 3600000).toISOString().slice(0, 10)
const row = async (id: string) => (await t.db.one('SELECT * FROM doc WHERE id=?', id))!
const save = (m: M, who: string, kind: string, data: object, id?: string, rev?: number) => t.do(m, who, 'doc.save', { kind, data, ...(id ? { id, rev } : {}) })
const move = async (m: M, who: string, id: string, to: string) => t.do(m, who, 'doc.move', { id, rev: (await row(id)).rev, to, reason: 'Checked' })
const care = (m: M, more: object = {}) => ({ topic: 'Rash', location: t.w[m].store, note: 'Red skin, says Ana', due: iso(1), ...more })

test('R095 a care request names a customer, an order and a colleague that exist here', async () => {
  for (const m of both) {
    const { o } = await t.web(m, [{ sku: t.w[m].sku.S01, qty: 1 }], {}, { name: 'Ana', contact: `ana${m}@example.test`, contact_kind: 'email' }), customer = (await t.db.one('SELECT customer FROM orders WHERE id=?', o.id))!.customer
    await refuses(save(m, 'care', 'care', care(m, { customer: 'cu_typo' })), 'CUSTOMER'); await refuses(save(m, 'care', 'care', care(m, { order: 'or_typo' })), 'ORDER'); await refuses(save(m, 'care', 'care', care(m, { owner: 'st_typo' })), 'OPERATOR')
    await refuses(save(other(m), 'care', 'care', care(other(m), { customer })), 'CUSTOMER'); await refuses(save(other(m), 'care', 'care', care(other(m), { order: o.id })), 'ORDER')
    assert((await save(m, 'care', 'care', care(m, { customer, order: o.id }))).id)
  }
})
test('R095 a request of a customer without an order has no store, and can still be taken on', async () => {
  for (const m of both) {
    const { id } = await save(m, 'care', 'care', care(m)); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.location','') WHERE id=?", id)])
    const d = await row(id); assert.equal((await save(m, 'care', 'care', { ...JSON.parse(d.data), due: iso(3) }, id, d.rev)).rev, 2)
  }
})
test('R090 R114 what a closed case needed to close cannot be emptied afterwards', async () => {
  for (const m of both) for (const [who, kind, data, field, code] of [
    ['safety', 'adverse', { health: 'Rash', reviewer: 'Dr', channel: 'phone', due: iso(1), outcome: 'Not our lot' }, 'outcome', 'OUTCOME'],
    ['marketing', 'takedown', { where: 'A site', item: 'A film', verified: 'Seen gone today', due: iso(1) }, 'verified', 'VERIFY_TAKEDOWN'],
    ['manager', 'issue', { topic: 'Broken lock', outcome: 'Fixed' }, 'outcome', 'OUTCOME']] as const) {
    const { id } = await save(m, who, kind, data); await move(m, who, id, 'closed')
    await refuses(save(m, who, kind, { ...data, [field]: '' }, id, 1), code); assert.equal((await save(m, who, kind, { ...data, [field]: 'Said better' }, id, 1)).state, 'closed')
  }
})
test('R090 care staff hand a reaction to safety without the name or the notes, and only safety reads it', async () => {
  for (const m of both) {
    const { id } = await save(m, 'care', 'care', care(m)), told = { id, health: 'Rash on an elbow after two days' }
    await refuses(t.do(m, 'marketing', 'care.escalate', told), 'FORBIDDEN'); await t.do(m, 'care', 'care.escalate', told); await refuses(t.do(m, 'care', 'care.escalate', told), 'ALREADY_REPORTED')
    const r = (await t.db.one("SELECT * FROM doc WHERE kind='adverse' AND subject=?", id))!, j = JSON.parse(r.data); assert.deepEqual([r.state, j.lot, j.health, j.reviewer], ['open', 'unknown', told.health, '']); assert(!/Ana/.test(r.data)); assert.equal((await row(id)).state, 'working')
    const mine = (await t.view(m, 'care', 'docs', { kind: 'care' })).items.find((x: any) => x.id === id); assert.equal(mine.reported, true); assert(!JSON.stringify(mine).includes('elbow')); await refuses(t.view(m, 'care', 'doc', { id: r.id }), 'FORBIDDEN')
    for (const who of ['owner', 'manager']) assert(!JSON.stringify(await t.view(m, who, 'audit')).includes('elbow'))
    // A person who may judge it is named before the report closes.
    await refuses(save(m, 'safety', 'adverse', { ...j, outcome: 'Done' }, r.id, 1), 'INPUT'); await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.outcome','Done') WHERE id=?", r.id)]); await refuses(move(m, 'safety', r.id, 'closed'), 'REVIEWER')
    await save(m, 'safety', 'adverse', { ...j, reviewer: 'Dr', outcome: 'Done' }, r.id, 1); assert.equal((await move(m, 'safety', r.id, 'closed')).state, 'closed'); await move(m, 'care', id, 'closed'); await refuses(t.do(m, 'care', 'care.escalate', told), 'CLOSED')
  }
})
test('R114 content that is stopped is taken down once, and again when it runs out a second time', async () => {
  for (const m of both) {
    const w = t.w[m], open = (id: string) => t.db.all("SELECT * FROM doc WHERE kind='takedown' AND subject=? AND state<>'closed'", id), done = async (id: string) => { for (const d of await open(id)) await t.db.batch([t.db.q("UPDATE doc SET state='closed',updated=? WHERE id=?", t.now, d.id)]) }
    const old = (await t.db.one('SELECT data,subject FROM doc WHERE id=?', w.doc.media))!, media = (channels: string[]) => t.approve(m, 'marketing', 'editor', 'media', old.subject, { ...JSON.parse(old.data), channels })
    const far = await media(['web', 'shopee']), near = await media(['web', 'pos']); for (const id of [far, near]) await t.do(m, 'marketing', 'doc.move', { id, rev: 1, to: 'suspended', reason: 'Rights withdrawn' })
    assert.equal((await open(far)).length, 1, 'a marketplace may still show the picture'); assert.equal((await open(near)).length, 0, 'our own pages stop by themselves')
    const c = { creator: 'Dewi', rights: 'Reels', gifted: [], disclosure: 'Ad', starts: iso(-5), expires: iso(5), channels: ['web'] }, id = await t.approve(m, 'marketing', 'editor', 'creator', 'x', c)
    await t.do(m, 'marketing', 'doc.save', { id, kind: 'creator', subject: 'x', rev: 1, data: { ...c, rights: 'Reels and stories' } }); assert.equal((await open(id)).length, 0, 'the approved agreement stays in force')
    const again = async () => { await move(m, 'marketing', id, 'review'); await move(m, 'editor', id, 'approved') }; await again(); await move(m, 'marketing', id, 'suspended'); assert.equal((await open(id)).length, 1, 'one request at a time')
    assert.equal((await t.view(m, 'marketing', 'docs', { kind: 'takedown' })).items.find((x: any) => x.subject === id).named.item, 'Dewi'); assert.equal((await t.view(m, 'marketing', 'docs', { kind: 'takedown' })).items.find((x: any) => x.subject === far).named.item, JSON.parse(old.data).path)
    await done(id); t.now += 1000; await again(); await sweep(t.env, t.now); assert.equal((await open(id)).length, 0)
    await sweep(t.env, t.now + 7 * DAY); await sweep(t.env, t.now + 7 * DAY); assert.equal((await open(id)).length, 1, 'renewed content that runs out needs a new request')
  }
})
