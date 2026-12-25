// Fictional starting data for both markets, written through the same commands staff use.
import '../server/index.ts'
import { Db, DAY, newId, secret, sha } from '../server/core.ts'
import type { Env, Row } from '../server/core.ts'
import { loadActor, run } from '../server/bus.ts'
import type { Actor, Role } from '../server/bus.ts'
import { gtinCheckDigit } from '../web/src/staff/store/scan.ts'

const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
/** An EAN-13 number from its first twelve digits. */
const ean = (body: string) => body + gtinCheckDigit(body)
export const key = () => 'seed-' + crypto.randomUUID()
/** A signed-in staff member without the sign-in ceremony. For seeding and tests only. */
export async function staff(env: Env, entity: string, handle: string, grants: [Role, string?][], now: number, person = newId('pe'), stepUp = now + 3600000): Promise<Actor> {
  const db = new Db(env.DB), id = newId('st'), hash = await sha(secret(8))
  await db.batch([db.q("INSERT INTO staff(id,person,entity,handle,name,state,factor_at) VALUES(?,?,?,?,?,'active',?)", id, person, entity, handle, handle, now),
    ...grants.map(([r, l]) => db.q('INSERT INTO staff_grant(staff,role,location) VALUES(?,?,?)', id, r, l ?? '*')), db.q('INSERT INTO session(hash,staff,created,expires,seen,step_up) VALUES(?,?,?,?,?,?)', hash, id, now, now + 30 * DAY, now, stepUp)])
  return (await loadActor(db, id, hash, stepUp))!
}
export interface World { entity: string; market: 'ID' | 'MY'; store: string; warehouse: string; second?: string; sku: Record<string, string>; scent: Record<string, string>; lot: Record<string, string>; house: Record<string, string>; till: string; who: Record<string, Actor>; doc: Record<string, string>; conn: Record<string, string> }

const scents = [
  { k: 'pagi', name: 'Pagi', family: 'fresh', i: 2, b: 5, w: 1, occ: 'day', c: [['Jeruk bali', 'Teh hijau', 'Kayu putih lembut', 'Pagi yang terang di teras rumah.', 'jeruk segar citrus'], ['Limau bali', 'Teh hijau', 'Kayu putih lembut', 'Pagi yang cerah di beranda rumah.', 'limau segar sitrus'], ['Pomelo', 'Green tea', 'Soft white wood', 'A bright morning on the terrace.', 'citrus fresh grapefruit']] },
  { k: 'sela', name: 'Sela', family: 'floral', i: 3, b: 3, w: 3, occ: 'evening', c: [['Daun pandan', 'Melati', 'Kesturi halus', 'Bunga melati selepas hujan.', 'melati jasmine bunga'], ['Daun pandan', 'Melur', 'Kasturi halus', 'Bunga melur selepas hujan.', 'melur jasmine bunga'], ['Pandan leaf', 'Jasmine', 'Soft musk', 'Jasmine after the rain.', 'jasmine melati floral']] },
  { k: 'bara', name: 'Bara', family: 'woody', i: 4, b: 1, w: 5, occ: 'evening', c: [['Lada merah muda', 'Cendana', 'Damar hangat', 'Bara kecil di malam yang tenang.', 'cendana kayu hangat'], ['Lada merah jambu', 'Cendana', 'Damar hangat', 'Bara kecil pada malam yang tenang.', 'cendana kayu hangat'], ['Pink pepper', 'Sandalwood', 'Warm resin', 'A low ember on a quiet night.', 'sandalwood wood warm']] },
  { k: 'trio', name: 'Trio', family: 'mixed', i: 3, b: 3, w: 3, occ: 'discovery', c: [['Pagi', 'Sela', 'Bara', 'Tiga vial 2 ml untuk dicoba di kulit sendiri.', 'sampel set coba'], ['Pagi', 'Sela', 'Bara', 'Tiga vial 2 ml untuk dicuba pada kulit sendiri.', 'sampel set cuba'], ['Pagi', 'Sela', 'Bara', 'Three 2 ml vials to wear on your own skin.', 'sample discovery set']] },
  { k: 'ember', name: 'Ember 04', family: 'woody', i: 4, b: 2, w: 4, occ: 'evening', partner: 'Atelier Example', c: [['Kulit jeruk', 'Akar wangi', 'Kayu asap', 'Akar wangi kering dengan kulit jeruk.', 'akar wangi vetiver'], ['Kulit oren', 'Vetiver', 'Kayu asap', 'Vetiver kering dengan kulit oren.', 'vetiver oren'], ['Orange zest', 'Vetiver', 'Smoked wood', 'Dry vetiver with orange zest.', 'vetiver orange']] },
  { k: 'veil', name: 'Veil 07', family: 'floral', i: 2, b: 4, w: 2, occ: 'day', partner: 'Studio Example', c: [['Pir', 'Iris', 'Bedak halus', 'Iris yang lembut dan bersih.', 'iris pir'], ['Pir', 'Iris', 'Bedak halus', 'Iris yang lembut dan bersih.', 'iris pir'], ['Pear', 'Iris', 'Fine powder', 'A soft, clean iris.', 'iris pear']] }]
const warn = ['Untuk pemakaian luar. Mudah terbakar. Jauhkan dari api dan mata.', 'Untuk kegunaan luar. Mudah terbakar. Jauhkan daripada api dan mata.', 'For external use. Flammable. Keep away from flame and eyes.']
const price: Record<string, [number, number]> = { S01: [389000, 11900], S02: [429000, 12900], S03: [689000, 20900], D01: [99000, 2900], P01: [790000, 23900], P02: [199000, 0], V01: [39000, 1200], V02: [39000, 1200], V03: [45000, 1400] }
const cost: Record<string, [number, number]> = { S01: [120000, 3700], S02: [130000, 4000], S03: [210000, 6400], P01: [420000, 12800], P02: [95000, 2900], V01: [9000, 280], V02: [9500, 290], V03: [11000, 330] }

export async function seed(env: Env, market: 'ID' | 'MY', now: number, tag = ''): Promise<World> {
  const db = new Db(env.DB), my = market === 'MY' ? 1 : 0, entity = newId('en'), cur = my ? 'MYR' : 'IDR'
  await db.batch([db.q("INSERT INTO entity(id,name,market,currency,state) VALUES(?,?,?,?,'active')", entity, my ? 'Rona Malaysia (contoh)' : 'Rona Indonesia (contoh)', market, cur), db.q("INSERT INTO setting(entity,key,value) VALUES(?,'storefront',?)", entity, tag ? '0' : '1')])
  const p = tag + market.toLowerCase(), who: Record<string, Actor> = {}
  who.owner = await staff(env, entity, p + '.owner', [['owner'], ['admin']], now)
  const go = (a: string, op: string, input: Row) => run(env, who[a], op, input, key(), now)
  const store = (await go('owner', 'location.save', { name: my ? 'Bangsar' : 'Senopati', kind: 'store', tz: my ? 'Asia/Kuala_Lumpur' : 'Asia/Jakarta' })).id, warehouse = (await go('owner', 'location.save', { name: my ? 'Gudang Shah Alam' : 'Gudang Cakung', kind: 'warehouse', tz: my ? 'Asia/Kuala_Lumpur' : 'Asia/Jakarta' })).id
  const second = my ? undefined : (await go('owner', 'location.save', { name: 'Seminyak', kind: 'store', tz: 'Asia/Makassar' })).id
  await go('owner', 'location.source', { store, warehouse }); if (second) await go('owner', 'location.source', { store: second, warehouse })
  const crew: [string, [Role, string?][]][] = [['manager', [['manager', store]]], ['cashier', [['cashier', store]]], ['cashier2', [['cashier', second ?? store]]], ['adviser', [['adviser', store]]], ['warehouse', [['warehouse']]], ['buyer', [['buyer']]], ['finance', [['finance']]], ['controller', [['finance']]], ['safety', [['safety']]], ['marketing', [['marketing']]], ['editor', [['marketing']]], ['channels', [['channels']]], ['care', [['care']]], ['studio', [['studio']]], ['studio2', [['studio']]]]
  for (const [h, g] of crew) who[h] = await staff(env, entity, `${p}.${h}`, g, now)
  const w: World = { entity, market, store, warehouse, second, sku: {}, scent: {}, lot: {}, house: {}, till: '', who, doc: {}, conn: {} }
  for (const [k, v] of Object.entries({ safety_units: 0, discovery_value: price.D01[my], points_unit: my ? 100 : 10000, sample_daily_cap: 3, reward_points: 50, reward_value: my ? 1000 : 25000 })) await go('owner', 'setting.save', { key: k, value: v, reason: 'Starting rule' })
  /** Create a reviewed record as one person and approve it as another. */
  const approve = async (by: string, reviewer: string, kind: string, subject: string, data: Row) => { const d = await go(by, 'doc.save', { kind, subject, data }); await go(by, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready for review' }); await go(reviewer, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Synthetic example reviewed' }); return d.id as string }
  const year = iso(now + 330 * DAY), start = iso(now - 30 * DAY)
  w.doc.tax = await approve('finance', 'controller', 'tax', 'cosmetic', { tax_class: 'cosmetic', label: my ? 'Example tax' : 'Contoh pajak', rate_bp: my ? 0 : 1100, inclusive: true, starts: start, invoice: 'Fictional rule for demonstration', evidence: ['Synthetic example, not tax advice'] })
  w.house.own = (await go('buyer', 'house.save', { name: 'Rona', kind: 'own' })).id
  for (const x of scents) {
    if (my && x.k === 'veil') continue
    let house = w.house.own
    if (x.partner) { house = w.house[x.k] = (await go('buyer', 'house.save', { name: x.partner, kind: 'partner' })).id; w.doc['supplier.' + x.k] = await approve('buyer', 'finance', 'supplier', house, { legal_name: x.partner + ' Ltd (fictional)', house, markets: [market], channels: ['*'], contact: 'Fictional contact', copy_rights: true, evidence: ['Synthetic distribution letter'], expires: year }) }
    w.scent[x.k] = (await go('buyer', 'scent.save', { house, name: x.name, slug: x.k, family: x.family, concentration: 'Eau de Parfum', intensity: x.i, brightness: x.b, warmth: x.w, perfumer: 'Fictional', occasion: x.occ, copy: x.c.map((c, lang) => ({ lang, opening: c[0], heart: c[1], drydown: c[2], story: c[3], warning: warn[lang], synonyms: c[4] })) })).id
    await go('marketing', 'scent.publish', { id: w.scent[x.k], state: 'published', reason: 'Three languages reviewed' })
  }
  const defs: [string, string, string, number][] = [['S01', 'pagi', 'bottle', 30000], ['S02', 'sela', 'bottle', 30000], ['S03', 'bara', 'bottle', 50000], ['V01', 'pagi', 'vial', 2000], ['V02', 'sela', 'vial', 2000], ['V03', 'bara', 'vial', 2000], ['D01', 'trio', 'kit', 6000], ['P01', 'ember', 'partner', 50000], ['P02', 'veil', 'partner', 10000], ['T01', 'pagi', 'tester', 30000], ['R01', 'pagi', 'refill', 1000]]
  // Twelve digits; the check digit makes them real EAN-13 numbers that a camera accepts.
  let bar = my ? 955000000000 : 899000000000
  for (const [code, sc, kind, vol] of defs) {
    if (!w.scent[sc]) continue
    w.sku[code] = (await go('buyer', 'sku.save', { scent: w.scent[sc], code, kind, volume_ul: vol })).id
    await go('buyer', 'alias.add', { kind: 'barcode', value: ean(code === 'S01' ? '00' + String(++bar).slice(2) : String(++bar)), target: w.sku[code] })
    if (!price[code]?.[my]) continue
    await go('finance', 'price.set', { sku: w.sku[code], amount: price[code][my], reason: 'Opening price' })
    w.doc['dossier.' + code] = await approve('buyer', 'safety', 'dossier.' + market, w.sku[code], my ? { cnh: 'Fictional holder', notification: 'EXAMPLE-' + code, pif_custody: 'Fictional custodian', label: 'Example label', claims: 'Descriptive only', contact: 'Fictional', halal: 'not_applicable', evidence: ['Synthetic file'], expires: year, instrument: 'NPRA guidance to be verified' } : { responsible: 'Fictional business', bpom: 'EXAMPLE-' + code, pack: code, artwork: 'Example artwork', claims: 'Descriptive only', halal: 'pending_review', evidence: ['Synthetic file'], expires: year, instrument: 'BPOM instrument to be verified' })
  }
  // Counted for each market, because both are seeded at once and a shared count would differ from run to run.
  let lots = 0
  const receive = async (code: string, good: number, where = store, o: Row = {}) => {
    const own = !code.startsWith('P'), id = (await go('warehouse', 'lot.receive', { location: where, sku: w.sku[code], code: `${code}-A${++lots}`, ownership: own ? 'own' : 'purchased', unit_cost: cost[code]?.[my] ?? 1000, expiry: iso(now + 700 * DAY), good, damaged: 0, ...o })).id as string
    await approve(own ? 'studio' : 'buyer', 'safety', own ? 'lotfile' : 'authenticity', id, own ? { batch: code, quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] } : { packaging: 'match', lot_evidence: 'Carton label', provenance: 'Fictional distributor', expiry_checked: true })
    await go('safety', 'lot.release', { id, reason: 'Dossier complete' }); return id
  }
  for (const [code, units] of [['S01', 24], ['S02', 18], ['S03', 12], ['V01', 40], ['V02', 40], ['V03', 40], ['P01', 6], ['P02', 5]] as [string, number][]) if (w.sku[code]) w.lot[code] = await receive(code, units)
  await go('studio', 'recipe.save', { kit: w.sku.D01, components: ['V01', 'V02', 'V03'].map(x => ({ sku: w.sku[x], units: 1 })) })
  w.lot.D01 = (await go('warehouse', 'kit.assemble', { kit: w.sku.D01, location: store, units: 12, code: 'TRIO-1' })).id
  await approve('studio', 'safety', 'lotfile', w.lot.D01, { batch: 'TRIO-1', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await go('safety', 'lot.release', { id: w.lot.D01, reason: 'Dossier complete' })
  w.till = (await go('manager', 'till.save', { location: store, name: 'Till 1' })).id
  for (const kind of ['cash', 'transfer', my ? 'duitnow' : 'qris']) await db.batch([db.q("INSERT INTO merchant(id,entity,kind,label,reference,state) VALUES(?,?,?,?,?,'active')", newId('mc'), entity, kind, { cash: 'Cash', transfer: 'Bank transfer', duitnow: 'DuitNow QR', qris: 'QRIS' }[kind]!, 'EXAMPLE-' + kind.toUpperCase())])
  w.doc.media = await approve('marketing', 'editor', 'media', w.scent.pagi, { path: '/assets/rona-campaign.webp', rights_owner: 'Rona', markets: ['ID', 'MY'], channels: ['*'], alt_id: 'Botol parfum merah tua di atas kertas krem', alt_ms: 'Botol minyak wangi merah tua di atas kertas krem', alt_en: 'Dark red perfume bottle on cream paper', rendition: '1536x1024', expires: year })
  w.doc.article = await approve('marketing', 'editor', 'article', 'wear-first', { slug: 'wear-first', type: 'education', title_id: 'Coba dulu di kulit', title_ms: 'Cuba dahulu pada kulit', title_en: 'Wear it before you choose', body_id: 'Semprotkan satu vial di pergelangan tangan. Tunggu sampai kering, lalu cium lagi setelah makan siang. Catatan akhir sering berbeda dari kesan pertama.', body_ms: 'Sembur satu vial pada pergelangan tangan. Tunggu hingga kering, kemudian hidu semula selepas makan tengah hari. Nota akhir selalunya berbeza daripada kesan pertama.', body_en: 'Put one vial on your wrist. Let it dry, then smell it again after lunch. The dry-down is often different from the first impression.', markets: ['ID', 'MY'], embargo: start, expires: year })
  const lineup: [string, string][] = my ? [['shopee-my', 'beta'], ['lazada-my', 'beta'], ['tiktok-my', 'beta']] : [['shopee-id', 'alpha'], ['lazada-id', 'alpha'], ['tokopedia-id', 'alpha'], ['tiktok-id', 'alpha'], ['blibli-id', 'alpha']]
  const items = my ? ['M1', 'M2', 'M4'] : ['I1', 'I2', 'I3', 'I4', 'I5']
  for (const [i, [route, shop]] of lineup.entries()) {
    const id = w.conn[route] = (await go('channels', 'connection.create', { route, shop: tag + shop, location: store, owner: 'Channel lead', ...(route === 'tiktok-id' ? { pool: 'pool_' + w.conn['tokopedia-id'] } : {}) })).id
    await go('channels', 'listing.save', { connection: id, item: items[i], title: 'Pagi 30 ml', sku: w.sku.S01, volume_ul: 30000, ...(route === 'blibli-id' ? { pickup_point: 'PP-1' } : {}) })
    await go('channels', 'connection.mode', { id, to: 'fixture', reason: 'File rehearsal only' })
  }
  await go('adviser', 'slot.save', { location: store, service: 'consultation', starts: now + 3 * DAY, langs: '0,1,2', operator: who.adviser.staff, capacity: 1 })
  return w
}
