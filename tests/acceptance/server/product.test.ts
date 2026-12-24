// M05 to M11
import { assert, check, collected, fields, hire, pending, race, refusal, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import * as pub from '../../../platform/server/public.ts'
import { sweep } from '../../../platform/server/jobs.ts'
import { applyPromotions } from '../../../platform/server/policy.ts'
import { DAY } from '../../../platform/server/core.ts'

const barcode = async (r: Rig, sku: string) => (await r.db.one("SELECT value FROM alias WHERE kind='barcode' AND target=?", sku))!.value as string
const shows = async (r: Rig, m: 'ID' | 'MY', sku: string, now = r.now) => (await pub.catalogue(r.env, m, now)).items.some(x => x.id === sku)
const sellable = async (r: Rig, sku: string) => [await shows(r, 'ID', sku), await refusal(r.web('ID', [{ sku, qty: 1 }])) === 'ACCEPTED', await refusal(r.sale('ID', sku)) === 'ACCEPTED']
const edit = async (r: Rig, who: string, id: string, change: Row) => { const d = (await r.db.one('SELECT * FROM doc WHERE id=?', id))!; return r.do('ID', who, 'doc.save', { id, kind: d.kind, subject: d.subject, rev: d.rev, data: { ...JSON.parse(d.data), ...change } }) }
const receive = async (r: Rig, code: string, o: Row = {}) => (await r.do('ID', 'warehouse', 'lot.receive', { location: r.w.ID.store, sku: r.w.ID.sku[code], code: 'T-' + Math.random().toString(36).slice(2, 8), ownership: code.startsWith('P') ? 'purchased' : 'own', unit_cost: 1000, expiry: new Date(r.now + 400 * DAY).toISOString().slice(0, 10), good: 5, damaged: 0, ...o })).id as string
const file = { batch: 'B', quality: 'pass', retention_sample: 'Shelf', packaging_copy: '1', documents: ['Synthetic'] }, genuine = { packaging: 'match', lot_evidence: 'x', provenance: 'y', expiry_checked: true }
const stocked = async (r: Rig, code: string, o: Row = {}) => { const id = await receive(r, code, o), own = !code.startsWith('P'); await r.approve('ID', own ? 'studio' : 'buyer', 'safety', own ? 'lotfile' : 'authenticity', id, own ? file : genuine); await r.do('ID', 'safety', 'lot.release', { id, reason: 'ok' }); return id }
const total = async (r: Rig, lot: string) => (await r.db.one('SELECT sum(qty) n FROM stock WHERE lot=?', lot))!.n

check('R017.1 R048.3', 'the approved wording for jasmine reaches the shop in every language', async r => {
  const s = (await pub.catalogue(r.env, 'ID', r.now)).items.find(x => x.slug === 'sela')!
  assert.match(JSON.stringify(s.copy[0]), /melati/i); assert.match(JSON.stringify(s.copy[1]), /melur/i); assert.match(JSON.stringify(s.copy[2]), /jasmine/i); assert.equal(fields(s, /ingredient/i).length, 0)
})
check('R018.1 R053.2', 'a tester scan offers a sample and never becomes a sale', async r => {
  const { sku } = r.w.ID; await assert.rejects(r.view('ID', 'cashier', 'scan', { code: await barcode(r, sku.T01) }), (e: any) => e.code === 'SCAN_TESTER' && e.detail.action === 'sample')
  await refused(r.sale('ID', sku.T01)); await refused(r.web('ID', [{ sku: sku.T01, qty: 1 }]))
})
check('R018.2', 'a duplicate barcode stops both products until review', async r => {
  const { sku } = r.w.ID, code = await barcode(r, sku.S01); await r.do('ID', 'buyer', 'alias.add', { kind: 'barcode', value: code, target: sku.S03 })
  assert.equal(await refusal(r.view('ID', 'cashier', 'scan', { code })), 'SCAN_REVIEW')
  const keep = await r.db.one("SELECT id FROM alias WHERE value=? AND target=?", code, sku.S01); await r.do('ID', 'studio', 'alias.resolve', { keep: keep!.id, reason: 'Checked' }); assert.equal((await r.view('ID', 'cashier', 'scan', { code })).id, sku.S01)
})
check('R019.1', 'a consigned sale owes the owner', async r => {
  const { sku, house } = r.w.ID; await r.db.batch([r.db.q("UPDATE lot SET state='held' WHERE sku=?", sku.P02)]); await stocked(r, 'P02', { ownership: 'consignment', supplier: house.veil, unit_cost: 70000 })
  await r.sale('ID', sku.P02); assert.equal(await r.account('ID', 'payable:consignment'), -70000); assert.equal((await r.db.one('SELECT sum(amount) n FROM consign_item WHERE supplier=?', house.veil))!.n, 70000); await r.balanced()
})
check('R019.2 R022.1', 'only the studio and safety read the confidential reference', async r => {
  await r.approve('ID', 'studio', 'studio2', 'spec', r.w.ID.scent.pagi, { reference: 'VAULT-77', supplier: 'Hidden Lab', safety_evidence: ['IFRA-9'], markets: ['ID', 'MY'] })
  for (const who of ['buyer', 'cashier', 'manager', 'warehouse', 'finance', 'adviser']) { const x = await r.view('ID', who, 'docs', { kind: 'spec' }), t = JSON.stringify(x); assert(!/VAULT-77|Hidden Lab|IFRA-9/.test(t), who); assert.equal(x.items[0].state, 'approved', who + ' still sees the release status') }
  for (const who of ['marketing', 'channels', 'care']) await refused(r.view('ID', who, 'docs', { kind: 'spec' }))
  const id = (await r.view('ID', 'studio', 'docs', { kind: 'spec' })).items[0].id; for (const who of ['cashier', 'manager']) assert(!/VAULT-77|Hidden Lab/.test(JSON.stringify(await r.view('ID', who, 'doc', { id }))), who + ' through history')
})
check('R020.1 R020.2', 'expired imagery disappears and a takedown opens', async r => {
  const later = r.now + 331 * DAY, before = (await pub.catalogue(r.env, 'ID', r.now)).items.find(x => x.slug === 'pagi')!; assert(before.media)
  const d = JSON.parse((await r.db.one('SELECT data FROM doc WHERE id=?', r.w.ID.doc.media))!.data); await r.db.batch([r.db.q('UPDATE doc SET expires=? WHERE id=?', r.now + DAY, r.w.ID.doc.media)]); assert(d && later)
  const after = (await pub.catalogue(r.env, 'ID', r.now + 2 * DAY)).items.find(x => x.slug === 'pagi')!; assert.equal(after.media, null, 'the shop shows its own fallback')
  await sweep(r.env, r.now + 2 * DAY); assert(await r.db.one("SELECT 1 FROM doc WHERE kind='takedown' AND subject=? AND state='open'", r.w.ID.doc.media))
})
check('R021.1 R021.2', 'only a passed evaluation is approved, and a failed one keeps the last version', async r => {
  const b = { audience: 'x', format: '30 ml', cost_target: 100, manufacturer: 'm', checkpoints: ['a'], evaluation: 'passed' }, id = await r.approve('ID', 'studio', 'studio2', 'brief', r.w.ID.scent.pagi, b)
  const e = await edit(r, 'studio', id, { evaluation: 'failed', format: 'NEW' }); await r.do('ID', 'studio', 'doc.move', { id, rev: e.rev, to: 'review', reason: 'r' }); await refused(r.do('ID', 'studio2', 'doc.move', { id, rev: e.rev, to: 'approved', reason: 'r' }))
  const x = await r.view('ID', 'studio', 'doc', { id }); assert.equal(x.live_rev, 1); const kept = await r.db.one("SELECT data FROM doc_rev WHERE id=? AND rev=1 AND state='approved'", id); assert.equal(JSON.parse(kept!.data).format, '30 ml')
})
check('R022.2', 'a changed supplier dossier asks for a check in each market', async r => {
  const id = await r.approve('ID', 'studio', 'studio2', 'spec', r.w.ID.scent.pagi, { reference: 'V', supplier: 'L', safety_evidence: ['a'], markets: ['ID', 'MY'] }); await edit(r, 'studio', id, { supplier: 'Other' })
  const t = (await r.db.all("SELECT data FROM doc WHERE kind='issue' AND subject LIKE ?", id + '%')).map(x => JSON.parse(x.data).topic).join('|'); assert.match(t, /\bID\b/); assert.match(t, /\bMY\b/)
})
check('R023.1 R023.2', 'a new carton needs a packaging review and old cost stays', async r => {
  const b = { components: ['bottle|1|100|10000'], carton: 'A', packaging_reviewed: 'A', freight: 5 }, id = await r.approve('ID', 'studio', 'studio2', 'bom', r.w.ID.sku.S01, b), cost = await r.db.one('SELECT unit_cost FROM lot WHERE id=?', r.w.ID.lot.S01)
  const e = await edit(r, 'studio', id, { carton: 'B', components: ['bottle|1|999|10000'] }); await r.do('ID', 'studio', 'doc.move', { id, rev: e.rev, to: 'review', reason: 'r' }); assert.equal(await refusal(r.do('ID', 'studio2', 'doc.move', { id, rev: e.rev, to: 'approved', reason: 'r' })), 'PACKAGING_REVIEW')
  assert.deepEqual(await r.db.one('SELECT unit_cost FROM lot WHERE id=?', r.w.ID.lot.S01), cost)
})
check('R024.1', 'a lot with a missing document is unavailable to every path', async r => {
  const { sku, lot, store } = r.w.ID, d = await r.db.one("SELECT id,rev FROM doc WHERE kind='lotfile' AND subject=?", lot.V01); await r.do('ID', 'safety', 'doc.move', { id: d!.id, rev: d!.rev, to: 'suspended', reason: 'Certificate missing' })
  assert.equal(await r.free(sku.V01), 0); await refused(r.do('ID', 'warehouse', 'kit.assemble', { kit: sku.D01, location: store, units: 1, code: 'X' })); await refused(r.do('ID', 'adviser', 'sample.give', { location: store, sku: sku.V01, ref: 'c1', subject: 'g1' })); assert.deepEqual((await sellable(r, sku.V01)).slice(1), [false, false])
  const n = await receive(r, 'S01'); await refused(r.do('ID', 'safety', 'lot.release', { id: n, reason: 'No file' }))
})
check('R025.1', 'an Indonesia-only distributor cannot supply Malaysia', async r => {
  const { house, sku, doc } = r.w.MY, d = (await r.db.one('SELECT * FROM doc WHERE id=?', doc['supplier.ember']))!
  const e = await r.do('MY', 'buyer', 'doc.save', { id: d.id, kind: 'supplier', subject: house.ember, rev: d.rev, data: { ...JSON.parse(d.data), markets: ['ID'] } }); await r.do('MY', 'buyer', 'doc.move', { id: d.id, rev: e.rev, to: 'review', reason: 'r' }); await r.do('MY', 'finance', 'doc.move', { id: d.id, rev: e.rev, to: 'approved', reason: 'r' })
  assert.equal(await shows(r, 'MY', sku.P01), false); await refused(r.web('MY', [{ sku: sku.P01, qty: 1 }])); await refused(r.do('MY', 'buyer', 'po.save', { supplier: d.id, lines: [{ sku: sku.P01, ordered: 1, unit_cost: 1 }] }))
})
check('R026.1 R026.2', 'a short delivery stays open and a repeated invoice is one case', async r => {
  const { doc, sku } = r.w.ID, po = await r.do('ID', 'buyer', 'po.save', { supplier: doc['supplier.ember'], lines: [{ sku: sku.P01, ordered: 12, unit_cost: 400000 }] }); await receive(r, 'P01', { po: po.id, good: 7, damaged: 1, unit_cost: undefined })
  const l = (await r.view('ID', 'buyer', 'lots')).pos.find((p: any) => p.id === po.id); assert.equal(l.due, 4); assert.equal(l.state, 'open'); const inv = { po: po.id, number: 'INV-7', amount: 100 }
  await r.do('ID', 'finance', 'po.invoice', inv); assert.equal((await r.do('ID', 'finance', 'po.invoice', inv)).duplicate, true); await r.do('ID', 'finance', 'po.invoice', inv); assert.equal((await r.db.one("SELECT count(*) n FROM doc WHERE kind='issue' AND subject LIKE 'invoice:%'"))!.n, 1)
})
check('R027.1 R027.2', 'suspicious stock stays apart and nothing claims authenticity', async r => {
  const id = await receive(r, 'P01'), d = await r.do('ID', 'buyer', 'doc.save', { kind: 'authenticity', subject: id, data: { ...genuine, packaging: 'mismatch' } }); await r.do('ID', 'buyer', 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'r' }); await refused(r.do('ID', 'safety', 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'r' }))
  await refused(r.do('ID', 'safety', 'lot.release', { id, reason: 'barcode matches' })); assert.equal(await r.qty(id, 'available'), 0); assert(!/authentic|asli|tulen|genuine/i.test(JSON.stringify(await pub.catalogue(r.env, 'ID', r.now))))
})
check('R028.1', 'a return after settlement adjusts and keeps the paid statement', async r => {
  const { sku, house, store } = r.w.ID; await r.db.batch([r.db.q("UPDATE lot SET state='held' WHERE sku=?", sku.P02)]); const lot = await stocked(r, 'P02', { ownership: 'consignment', supplier: house.veil, unit_cost: 70000 }), s = await r.sale('ID', sku.P02)
  const st = await r.dual('ID', 'finance', 'controller', 'consign.settle', { supplier: house.veil, day: '2026-12-10', expect: 70000 }), before = await r.db.one('SELECT * FROM consign_statement WHERE id=?', st.result?.id ?? st.id), line = (await r.view('ID', 'manager', 'order', { id: s.id })).lines[0]
  const a = await r.do('ID', 'manager', 'rma.open', { order: s.id, line: line.id, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await r.do('ID', 'manager', 'rma.receive', { id: a.id, lot, location: store, seal: 'sealed' }); await r.do('ID', 'manager', 'rma.close', { id: a.id, disposition: 'supplier', location: store, reason: 'Back' })
  assert.deepEqual(await r.db.one('SELECT * FROM consign_statement WHERE id=?', before!.id), before); const adj = await r.db.one('SELECT * FROM consign_item WHERE adjusts=?', before!.id); assert.equal(adj?.amount, -70000); await r.balanced()
})
check('R029.1 R029.2 R030.1', 'only a current approval for the right country releases', async r => {
  const { sku, doc } = r.w.ID, id = doc['dossier.S01']; assert.deepEqual(await sellable(r, sku.S01), [true, true, true])
  await edit(r, 'buyer', id, { pack: 'Amended' }); assert.deepEqual(await sellable(r, sku.S01), [false, false, false], 'an amended pack is pending')
  await r.approve('ID', 'buyer', 'safety', 'dossier.MY', sku.S01, { cnh: 'x', notification: 'x', pif_custody: 'x', label: 'x', claims: 'x', contact: 'x', halal: 'not_applicable', evidence: ['x'], expires: '2027-06-01', instrument: 'x' }); assert.deepEqual(await sellable(r, sku.S01), [false, false, false], 'Malaysian evidence')
  await r.db.batch([r.db.q('UPDATE doc SET expires=? WHERE id=?', r.now - 1, doc['dossier.S02'])]); assert.deepEqual(await sellable(r, sku.S02), [false, false, false], 'expired')
})
check('R030.2', 'an unverified halal state is never presented as halal', async r => { assert(!/"halal|halal"/i.test(JSON.stringify(await pub.catalogue(r.env, 'MY', r.now)))); const d = await r.db.one('SELECT data FROM doc WHERE id=?', r.w.MY.doc['dossier.S01']); await refused(r.approve('MY', 'buyer', 'safety', 'dossier.MY', r.w.MY.sku.S01, { ...JSON.parse(d!.data), halal: 'certified' })) })
const claims: [string, string][] = [['id', 'Mengobati sakit kepala'], ['ms', 'Merawat ekzema dan tekanan'], ['en', 'Relieves anxiety and heals skin'], ['en', 'Treats headaches'], ['id', 'Menyembuhkan insomnia'], ['ms', 'Melegakan sakit kepala']]
const lasting: [string, string][] = [['en', 'Lasts 12 hours'], ['en', 'A 12-hour scent'], ['id', 'Tahan 12 jam'], ['ms', 'Tahan selama 12 jam'], ['en', 'Lasts twelve hours'], ['id', 'Tahan dua belas jam'], ['en', 'Lasts all day long']]
async function screens(r: Rig, list: [string, string][]) {
  const missed: string[] = []
  for (const [lang, text] of list) for (const kind of ['article', 'scent', 'alt']) {
    let c: string
    if (kind === 'article') { const b = { slug: 'x', type: 'story', title_id: 'a', title_ms: 'a', title_en: 'a', body_id: 'a', body_ms: 'a', body_en: 'a', markets: ['ID'], embargo: '2026-12-01', expires: '2027-06-01', ['body_' + lang]: text }; c = await refusal(r.approve('ID', 'marketing', 'editor', 'article', 'x', b)) }
    else if (kind === 'scent') { const i = ['id', 'ms', 'en'].indexOf(lang), base = { opening: 'a', heart: 'b', drydown: 'c', story: 'd', warning: 'e' }, s = await r.do('ID', 'buyer', 'scent.save', { house: r.w.ID.house.own, name: 'X', slug: 'x' + Math.random().toString(36).slice(2, 9), family: 'fresh', concentration: 'EDP', intensity: 1, brightness: 1, warmth: 1, copy: [0, 1, 2].map(l => ({ lang: l, ...base, ...(l === i ? { story: text } : {}) })) }); c = await refusal(r.do('ID', 'marketing', 'scent.publish', { id: s.id, state: 'published', reason: 'Go' })) }
    else c = await refusal(r.approve('ID', 'marketing', 'editor', 'media', r.w.ID.scent.sela, { path: '/assets/x.png', rights_owner: 'R', markets: ['ID'], channels: ['*'], alt_id: 'a', alt_ms: 'a', alt_en: 'a', rendition: 'x', expires: '2027-06-01', ['alt_' + lang]: text }))
    if (c === 'ACCEPTED') missed.push(`${kind}: ${text}`)
  }
  return missed
}
check('R031.1', 'a therapeutic claim is refused wherever it is written', async r => assert.deepEqual(await screens(r, claims), []))
check('R031.2', 'a duration claim without support is refused', async r => assert.deepEqual(await screens(r, lasting), []))
check('R032.1 R032.2', 'a suspended dossier stops fulfilment and keeps delisting open', async r => {
  const { sku, doc, conn } = r.w.ID, x = await r.web('ID', [{ sku: sku.S01, qty: 1 }]); await r.pay('ID', x.o.id, x.q.total); await r.do('ID', 'safety', 'doc.move', { id: doc['dossier.S01'], rev: 1, to: 'suspended', reason: 'Withdrawn' })
  const jobs = await r.db.all("SELECT * FROM outbox WHERE op='delist'"); assert.equal(jobs.length, Object.keys(conn).length); assert(jobs.every(j => j.state !== 'confirmed')); await sweep(r.env, r.now + DAY / 2); assert.equal((await r.db.one("SELECT count(*) n FROM outbox WHERE op='delist' AND state='confirmed'"))!.n, 0)
  await refused(r.pick('ID', x.o.id), 'an already paid order must not be packed')
})
check('R033.1 R034.2', 'receipt splits add up', async r => { const id = await receive(r, 'S01', { good: 10, damaged: 2 }); assert.equal(await r.qty(id, 'quarantine') + await r.qty(id, 'damaged'), 12); assert.equal(await r.qty(id, 'damaged'), 2); assert.equal(await r.qty(id, 'available'), 0); assert.equal(await total(r, id), 12) })
check('R034.1 R034.2 R034.3', 'a short transfer opens an exception and conserves units', async r => {
  const { store, warehouse, lot } = r.w.ID, id = await stocked(r, 'S01', { location: warehouse, good: 12 }); assert(lot); const t = await r.do('ID', 'warehouse', 'transfer.send', { lot: id, from: warehouse, to: store, qty: 12 }); assert.equal(await r.qty(id, 'available'), 0)
  assert.equal((await r.do('ID', 'warehouse', 'transfer.receive', { id: t.id, received: 11 })).short, 1); assert.deepEqual([await r.qty(id, 'available'), await r.qty(id, 'exception'), await r.qty(id, 'transit'), await total(r, id)], [11, 1, 0, 12])
  await refused(r.do('ID', 'warehouse', 'transfer.receive', { id: t.id, received: 11 })); await refused(r.db.batch([r.db.q('UPDATE movement SET qty=9 WHERE lot=?', id)])); await refused(r.db.batch([r.db.q('DELETE FROM movement WHERE lot=?', id)]))
})
check('R035.1 R035.2', 'a held lot is skipped and competing picks stay above zero', async r => {
  const { sku, lot } = r.w.ID, near = await stocked(r, 'S03', { good: 3, expiry: new Date(r.now + 90 * DAY).toISOString().slice(0, 10) }); await r.do('ID', 'safety', 'lot.hold', { id: near, reason: 'Check' }); const s = await r.sale('ID', sku.S03); assert.equal((await r.db.one('SELECT lot FROM hold WHERE order_id=?', s.id))!.lot, lot.S03)
  await r.do('ID', 'safety', 'lot.release', { id: near, reason: 'Fine' }); const s2 = await r.sale('ID', sku.S03); assert.equal((await r.db.one('SELECT lot FROM hold WHERE order_id=?', s2.id))!.lot, near, 'the nearest life date goes first')
  const n = await r.free(sku.S03) as number, all = await race(Array.from({ length: n + 4 }, () => r.web('ID', [{ sku: sku.S03, qty: 1 }]))); assert(all.won.length <= n); assert(all.won.length > 0); await r.balanced(); assert.equal(await r.free(sku.S03), n - all.won.length)
})
check('R036.1 R036.2', 'a count waits for approval and reorder ignores blocked stock', async r => {
  const { store, lot, sku } = r.w.ID, c = await r.do('ID', 'warehouse', 'count.submit', { location: store, lot: lot.S01, counted: 20 }); assert(!('book' in c)); assert.equal(await r.qty(lot.S01, 'available'), 24); await refused(r.do('ID', 'cashier', 'count.approve', { id: c.id, accept: true, reason: 'x' })); await r.do('ID', 'manager', 'count.approve', { id: c.id, accept: true, reason: 'Counted twice' }); assert.equal(await r.qty(lot.S01, 'available'), 20)
  await r.do('ID', 'safety', 'recall.open', { lot: lot.S02, reason: 'x' }); const rows = (await r.view('ID', 'buyer', 'reorder')).items; assert(!rows.some((x: any) => x.sku === sku.S02 && x.free > 0)); assert(!rows.some((x: any) => x.sku === sku.T01))
})
check('R037.1 R037.2', 'no kit from two vials, and a recall names its kits', async r => {
  const { sku, lot, store } = r.w.ID, before = await r.db.all('SELECT lot,bucket,qty FROM stock ORDER BY 1,2'); await r.db.batch([r.db.q("UPDATE lot SET state='held' WHERE id=?", lot.V03)]); await refused(r.do('ID', 'warehouse', 'kit.assemble', { kit: sku.D01, location: store, units: 1, code: 'K' })); assert.deepEqual(await r.db.all('SELECT lot,bucket,qty FROM stock ORDER BY 1,2'), before)
  await r.db.batch([r.db.q("UPDATE lot SET state='released' WHERE id=?", lot.V03)]); const k = await r.do('ID', 'warehouse', 'kit.assemble', { kit: sku.D01, location: store, units: 1, code: 'K2' }); await r.do('ID', 'safety', 'recall.open', { lot: lot.V02, reason: 'x' }); for (const id of [lot.D01, k.id]) assert.equal((await r.db.one('SELECT state FROM lot WHERE id=?', id))!.state, 'recalled')
})
check('R038.1 R038.2', 'a repeated giveaway uses one vial and is not a sale', async r => {
  const { sku, lot, store } = r.w.ID, n = await r.qty(lot.V01, 'available'), give = { location: store, sku: sku.V01, ref: 'visit-1', subject: 'guest-1', campaign: 'open day' }; await r.do('ID', 'adviser', 'sample.give', give); await refusal(r.do('ID', 'adviser', 'sample.give', give)); assert.equal(await r.qty(lot.V01, 'available'), n - 1)
  await r.sale('ID', sku.V01); const m = (await r.db.all("SELECT reason,to_bucket FROM movement WHERE lot=? ORDER BY seq DESC LIMIT 3", lot.V01)); assert(m.some(x => x.reason === 'giveaway' && x.to_bucket === 'consumed') && m.some(x => x.reason === 'fulfil' && x.to_bucket === 'sold'))
})
check('R039.1 R039.2', 'opening a tester takes one sealed unit', async r => { const { lot, store, sku } = r.w.ID, n = await r.qty(lot.S01, 'available'); await r.do('ID', 'adviser', 'tester.open', { location: store, lot: lot.S01, check_days: 30 }); assert.equal(await r.qty(lot.S01, 'available'), n - 1); assert.equal(await r.qty(lot.S01, 'tester'), 1); assert.equal(await r.free(sku.S01), n - 1); await refused(r.web('ID', [{ sku: sku.S01, qty: 9 }, { sku: sku.T01, qty: 1 }])) })
async function credit(r: Rig) { const x = await collected(r, 'ID', [{ sku: r.w.ID.sku.D01, qty: 1 }]); return { ...x, code: (await pub.lookup(r.env, { secret: x.secret }, '5.5.5.5', r.now)).credits[0].code as string } }
check('R040.1 R040.2', 'one redemption wins and a partner bottle does not qualify', async r => {
  const { sku } = r.w.ID, { code } = await credit(r); assert.equal(await refusal(r.web('ID', [{ sku: sku.P01, qty: 1 }], { credit: code })), 'CREDIT_NOT_ELIGIBLE'); const out = await race([1, 2, 3].map(() => r.web('ID', [{ sku: sku.S01, qty: 1 }], { credit: code }))); assert.equal(out.won.length, 1); assert.equal(out.won[0].q.total, 290000)
  await refused(r.web('ID', [{ sku: sku.S01, qty: 1 }], { credit: code })); await refused(r.web('MY', [{ sku: r.w.MY.sku.S01, qty: 1 }], { credit: code }), 'Indonesian credit in Malaysia')
})
check('R040.3', 'returning the kit ends its credit', async r => {
  const { store, lot, sku } = r.w.ID, x = await credit(r), line = (await r.db.one('SELECT id FROM order_line WHERE order_id=?', x.o.id))!.id, a = await r.do('ID', 'manager', 'rma.open', { order: x.o.id, line, qty: 1, reason: 'Changed mind', seal: 'sealed' }); await r.do('ID', 'manager', 'rma.receive', { id: a.id, lot: lot.D01, location: store, seal: 'sealed' }); await refused(r.web('ID', [{ sku: sku.S01, qty: 1 }], { credit: x.code }))
})
check('R041.1 R041.2', 'no Malaysian price, no Malaysian item, and no browser price', async r => {
  const { sku, store } = r.w.MY, p = await r.db.one("SELECT id FROM price WHERE sku=?", sku.S03); await r.do('MY', 'finance', 'price.retire', { id: p!.id, reason: 'x' }); assert.equal(await shows(r, 'MY', sku.S03), false); assert.equal(await shows(r, 'ID', r.w.ID.sku.S03), true); await refused(r.web('MY', [{ sku: sku.S03, qty: 1 }]))
  await refused(pub.quote(r.env, { market: 'MY', location: store, fulfil: 'pickup', lines: [{ sku: sku.S01, qty: 1, unit: 1 }] }, '1.2.3.4', r.now)); const q = await pub.quote(r.env, { market: 'MY', location: store, fulfil: 'pickup', lines: [{ sku: sku.S01, qty: 1 }] }, '1.2.3.4', r.now); await refused(pub.submit(r.env, { quote: q.id, secret: 'b'.repeat(48), total: 1, lang: 2 }, '1.2.3.4', r.now))
})
check('R041.3 X08', 'fractions and unsafe numbers are refused', async r => { for (const amount of [1.5, -1, 0, '100', NaN, 2 ** 53, null]) await refused(r.do('ID', 'finance', 'price.set', { sku: r.w.ID.sku.S01, amount, reason: 'x' }), String(amount)); for (const qty of [0.5, 0, -1, '1', 1e9]) await refused(r.web('ID', [{ sku: r.w.ID.sku.S01, qty }]), String(qty)) })
check('R042.1 R042.2', 'promotion order does not matter and discounts stay within the line', async () => {
  const p = (id: string, o: Row) => ({ id, data: { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: true, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: '2026-01-01', expires: '2027-01-01', ...o } }), rnd = (n: number) => Math.floor(Math.random() * n)
  for (let k = 0; k < 400; k++) {
    const lines = Array.from({ length: 1 + rnd(5) }, (_, i) => ({ sku: 's' + i, gross: 1 + rnd(900000) })), promos = Array.from({ length: 1 + rnd(4) }, (_, i) => p('p' + i, { type: rnd(2) ? 'percent' : 'amount', value: 1 + rnd(2000000), priority: rnd(3), stackable: rnd(4) > 0 }))
    const a = applyPromotions(lines, promos, 'web', '2026-06-01'), b = applyPromotions([...lines].reverse(), [...promos].reverse(), 'web', '2026-06-01')
    for (const l of lines) { assert.equal(a.left.get(l.sku), b.left.get(l.sku)); const cut = a.parts.get(l.sku)!.reduce((x, y) => x + y.amount, 0); assert(cut >= 0 && cut <= l.gross); assert.equal(a.left.get(l.sku), l.gross - cut) }
  }
})
check('R043.1 R043.2', 'an unapproved tax rate stops sales and old receipts keep theirs', async r => {
  const { sku } = r.w.ID, s = await r.sale('ID', sku.S01), before = await r.view('ID', 'manager', 'order', { id: s.id }), d = { tax_class: 'cosmetic', label: 'New', rate_bp: 1200, inclusive: true, starts: '2026-12-01', invoice: 'x', evidence: ['x'] }, t = await r.do('ID', 'finance', 'doc.save', { kind: 'tax', subject: 'cosmetic', data: d })
  assert.equal(await refusal(r.web('ID', [{ sku: sku.S01, qty: 1 }])), 'TAX_REVIEW'); await r.do('ID', 'finance', 'doc.move', { id: t.id, rev: 1, to: 'review', reason: 'r' }); await r.do('ID', 'controller', 'doc.move', { id: t.id, rev: 1, to: 'approved', reason: 'r' }); const n = await r.web('ID', [{ sku: sku.S01, qty: 1 }]); assert.equal(n.q.tax, 389000 - Math.round(389000 / 1.12)); const after = await r.view('ID', 'manager', 'order', { id: s.id }); assert.deepEqual(after.lines, before.lines); assert.equal(before.tax, 389000 - Math.round(389000 / 1.11))
})
check('R044.1', 'an unknown platform fee is not shown as profit', async r => { await r.do('ID', 'finance', 'price.set', { sku: r.w.ID.sku.S01, channel: 'shopee-id', amount: 395000, reason: 'x' }); const m = (await r.view('ID', 'finance', 'sku', { id: r.w.ID.sku.S01 })).margin; const x = m.find((p: any) => p.channel === 'shopee-id'); assert.equal(x.fee, null); assert.match(x.fee_status, /missing|estimate/); assert.equal(x.contribution, null); assert(m.every((p: any) => /estimate/.test(p.status))) })
pending('R017.2', 'a storefront product page is needed to see how notes are labelled')
void hire
