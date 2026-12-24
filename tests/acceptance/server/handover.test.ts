// Independent tests of the work handed over in the second round, from the wording of the requirements it serves.
import { assert, check, race, refusal, refused } from '../lib/platform.ts'
import type { Rig } from '../lib/platform.ts'

const carton = (r: Rig, po: string, good: number, m: 'ID' | 'MY' = 'ID') => r.do(m, 'warehouse', 'lot.receive', { location: r.w[m].store, sku: r.w[m].sku.P01, code: 'H-' + crypto.randomUUID().slice(0, 6), po, ownership: 'purchased', expiry: '2028-01-01', good, damaged: 0 })
const order = (r: Rig) => r.do('ID', 'buyer', 'po.save', { supplier: r.w.ID.doc['supplier.ember'], lines: [{ sku: r.w.ID.sku.P01, ordered: 12, unit_cost: 400000 }] })

check('R002.1 R002.3', 'a hold on a misspelled channel is refused, because it would stop nothing', async r => {
  const hold = (o: object) => refusal(r.do('ID', 'safety', 'switch.set', { scope: 'sku', target: r.w.ID.sku.S01, state: 'held', reason: 'Synthetic check', ...o })), missed = []
  if (await hold({ scope: 'channel', target: 'shoppee' }) === 'ACCEPTED') missed.push('scope channel, target shoppee'); if (await hold({ channel: 'wbe' }) === 'ACCEPTED') missed.push('one item on channel wbe'); assert.notEqual(await hold({ target: r.w.MY.sku.S01 }), 'ACCEPTED'); assert.equal(await hold({ scope: 'channel', target: 'web' }), 'ACCEPTED'); await refused(r.web('ID', [{ sku: r.w.ID.sku.S01, qty: 1 }])); assert.deepEqual(missed, [])
})
check('R032.1', 'a replaced dossier leaves no gap in sales and cannot keep them open afterwards', async r => {
  const { sku, doc } = r.w.ID, was = await r.db.one('SELECT data FROM doc WHERE id=?', doc['dossier.S01']), buy = () => refusal(r.web('ID', [{ sku: sku.S01, qty: 1 }])); r.now += 1000
  const n = await r.approve('ID', 'buyer', 'safety', 'dossier.ID', sku.S01, JSON.parse(was!.data)); assert.equal(await buy(), 'ACCEPTED'); assert.equal((await r.db.one('SELECT state FROM doc WHERE id=?', doc['dossier.S01']))!.state, 'retired'); assert.equal((await r.db.one("SELECT count(*) n FROM doc_rev WHERE id=? AND state='approved'", doc['dossier.S01']))!.n, 1, 'the old approval stays on record'); assert.equal(await r.view('MY', 'manager', 'catalogue').then(() => (r.db.one("SELECT count(*) n FROM doc WHERE entity=? AND kind='dossier.MY' AND state='approved'", r.w.MY.entity))).then(x => x!.n > 0), true)
  await r.do('ID', 'safety', 'doc.move', { id: n, rev: 1, to: 'suspended', reason: 'Synthetic check' }); assert.notEqual(await buy(), 'ACCEPTED')
})
check('R026.1', 'closing a short order races cleanly with a late carton and stays with its seller', async r => {
  const { sku, store } = r.w.ID, a = await order(r); await carton(r, a.id, 5); await refused(r.do('MY', 'buyer', 'po.close', { id: a.id, reason: 'Synthetic check' })); await refused(r.do('ID', 'cashier', 'po.close', { id: a.id, reason: 'Synthetic check' }))
  const out = await race([carton(r, a.id, 7), r.do('ID', 'buyer', 'po.close', { id: a.id, reason: 'Supplier stopped' })]); assert(out.won.length >= 1); const p = await r.db.one('SELECT p.state,l.received FROM po p JOIN po_line l ON l.po=p.id WHERE p.id=?', a.id), lots = (await r.db.one("SELECT COALESCE(sum(s.qty),0) n FROM stock s JOIN lot l ON l.id=s.lot WHERE l.po=?", a.id))!.n; assert.equal(p!.state, 'closed'); assert.equal(p!.received, lots); await refused(carton(r, a.id, 1)); await refused(r.do('ID', 'buyer', 'po.close', { id: a.id, reason: 'Synthetic check' }))
  const b = await order(r), seen = async () => (await r.view('ID', 'buyer', 'reorder')).items.find((x: any) => x.sku === sku.P01 && x.location === store).incoming, n = await seen(); await r.do('ID', 'buyer', 'po.close', { id: b.id, reason: 'Synthetic check' }); assert.equal(await seen(), n - 12); assert.equal((await r.db.one('SELECT state FROM po WHERE id=?', b.id))!.state, 'cancelled'); await r.balanced()
})
