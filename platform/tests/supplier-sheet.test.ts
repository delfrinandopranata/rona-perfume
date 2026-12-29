// Suppliers from a sheet become drafts that a buyer completes and a second person approves.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const sheet = async (m: 'ID' | 'MY', rows: Row[]) => (await t.do(m, 'buyer', 'onboard.stage', { kind: 'supplier', rows })).id as string
const left = async (m: 'ID' | 'MY', id: string) => (await t.view(m, 'buyer', 'onboarding', { batch: id })).left
const docs = (m: 'ID' | 'MY') => t.db.all("SELECT * FROM doc WHERE entity=? AND kind='supplier' AND json_extract(data,'$.legal_name') LIKE 'Sheet %' ORDER BY json_extract(data,'$.legal_name')", t.w[m].entity)

for (const m of ['ID', 'MY'] as const) test(`R117 R025 ${m}: accepted supplier rows become drafts, and a row that is not enough says why`, async () => {
  const w = t.w[m], house = (await t.db.one('SELECT name FROM house WHERE id=?', w.house.ember))!.name, base = { rights: 'Agreement 7', contact: 'Fictional desk', channels: 'Web, store; Shopee', expires: '2028-05-31' }
  const id = await sheet(m, [{ key: 'V1', legal_name: 'Sheet One', house: house.toUpperCase(), ...base }, { key: 'V2', legal_name: 'Sheet Two', ...base, channels: 'all' }, { key: 'V3', legal_name: 'Sheet Three', rights: 'x' }, { key: 'V4', legal_name: 'Sheet Four', ...base, house: 'Nobody' },
    { key: 'V5', legal_name: 'Sheet Five', ...base, channels: 'web, fax' }, { key: 'V6', legal_name: 'Sheet Six', ...base, expires: '2020-01-01' }, { key: 'V7', legal_name: 'sheet one', house, ...base }])
  assert.deepEqual([(await left(m, id)).ready, (await left(m, id)).why], [2, [{ n: 3, why: 'SUPPLIER_FACTS' }, { n: 4, why: 'HOUSE_NONE' }, { n: 5, why: 'CHANNEL_NONE' }, { n: 6, why: 'DATE_PAST' }, { n: 7, why: 'SUPPLIER_EXISTS' }]])
  assert.equal((await docs(m)).length, 0, 'looking makes nothing'); await refuses(t.do(m, 'finance', 'onboard.apply', { id, rows: 7, worth: 0 }), 'FORBIDDEN'); await refuses(t.do(m, 'buyer', 'onboard.apply', { id, rows: 6, worth: 0 }), 'SHEET_CHANGED')
  // A draft binds nobody, so nobody else is asked yet.
  const done = await t.do(m, 'buyer', 'onboard.apply', { id, rows: 7, worth: 0 }); assert.deepEqual([done.made, done.left, done.pending], [2, 5, undefined])
  const [one, two] = await docs(m), data = JSON.parse(one.data); assert.deepEqual([one.state, one.rev, one.subject, two.subject], ['draft', 1, w.house.ember, '']); assert.deepEqual(data, { legal_name: 'Sheet One', house: w.house.ember, markets: [m], channels: ['web', 'pos', m === 'ID' ? 'shopee-id' : 'shopee-my'], contact: 'Fictional desk', copy_rights: false, evidence: ['Agreement 7'], expires: '2028-05-31' })
  assert.deepEqual(JSON.parse(two.data).channels, ['*']); assert.equal(one.expires, Date.parse('2028-06-01')); assert.equal((await t.db.one('SELECT count(*) n FROM doc_rev WHERE id=?', one.id))!.n, 1)
  // The buyer who loaded it can't approve it. Another person can, and then goods may be ordered from this supplier.
  const order = () => t.do(m, 'buyer', 'po.save', { supplier: one.id, lines: [{ sku: w.sku.P01, ordered: 1, unit_cost: 5 }] }); await refuses(order(), 'SUPPLIER_LAPSED'); await t.do(m, 'buyer', 'doc.move', { id: one.id, rev: 1, to: 'review', reason: 'Ready' }); await refuses(t.do(m, 'buyer', 'doc.move', { id: one.id, rev: 1, to: 'approved', reason: 'x' }), 'FORBIDDEN'); await t.do(m, 'finance', 'doc.move', { id: one.id, rev: 1, to: 'approved', reason: 'Read' }); assert((await order()).id)
  // The same row again has no effect, and a corrected one is used.
  assert.equal((await t.do(m, 'buyer', 'onboard.stage', { kind: 'supplier', rows: [{ key: 'V1', legal_name: 'Sheet One', house: house.toUpperCase(), ...base }] })).totals.repeat, 1)
  const again = await sheet(m, [{ key: 'V3', legal_name: 'Sheet Three', ...base }]); await t.do(m, 'buyer', 'onboard.apply', { id: again, rows: 1, worth: 0 }); assert.equal((await docs(m)).length, 3); await refuses(t.do(m, 'buyer', 'onboard.apply', { id: again, rows: 1, worth: 0 }), 'NOTHING_LEFT')
})
test('R117 a sheet of 200 suppliers stays inside the free limit on database calls', async () => {
  const id = await sheet('ID', Array.from({ length: 200 }, (_, i) => ({ key: 'B' + i, legal_name: 'Bulk ' + i, rights: 'x', contact: 'x', channels: 'web', expires: '2028-01-01' }))); assert.equal((await t.do('ID', 'buyer', 'onboard.apply', { id, rows: 200, worth: 0 })).made, 200)
})
test('R117 pending orders are still only checked', async () => {
  const { id } = await t.do('ID', 'buyer', 'onboard.stage', { kind: 'order', rows: [{ key: 'O1', total: 5, paid: 1, promised: '2027-01-01' }] }); await refuses(t.do('ID', 'buyer', 'onboard.apply', { id, rows: 1, worth: 0 }), 'SHEET_KIND')
})
