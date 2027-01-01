// Opening data: every source row gets a verdict first. Accepted rows become products and stock once a second person agrees, and suppliers become drafts for the usual review.
import { DAY, bool, day, id, int, list, need, newId, obj, oneOf, opt, s } from '../core.ts'
import type { Check, Row } from '../core.ts'
import { Ctx, define } from '../bus.ts'
import { post } from '../books.ts'
import { setup } from '../setup.ts'
import { kinds } from '../kinds.ts'
import { marketDay } from './finance.ts'
import { taxWords } from './shared.ts'

const isoToMs = (d: string) => Date.parse(d + 'T00:00:00Z')
const shapes: Record<string, Check> = {
  product: obj({ key: id, house: s(80), name: s(80), kind: oneOf('bottle', 'partner', 'vial', 'kit'), ml: int(1, 5000), price: int(1), barcode: opt(s(64)), family: opt(oneOf('fresh', 'floral', 'woody', 'amber', 'mixed')), concentration: opt(s(40)), intensity: opt(int(1, 5)), tax_class: opt(s(40)) }), supplier: obj({ key: id, legal_name: s(), rights: s(200), house: opt(s(80)), contact: opt(s()), channels: opt(s(200)), expires: opt(day) }),
  opening: obj({ key: id, sku: id, lot: s(64), qty: int(1, 1000000), unit_cost: int(), expiry: opt(day) }), order: obj({ key: id, total: int(1), paid: int(), promised: day })
}
/** The most one row of stock may be worth. A whole sheet of such rows still adds up exactly. */
const MOST = 1e13
interface Kept extends Row { n: number; made: string; why: string }
/** The accepted rows of a sheet that nothing was made from yet, and what they are worth together. */
export async function waiting(c: Ctx, batch: string) {
  const all = await c.db.all("SELECT n,kind,body FROM onboarding_row WHERE batch=? AND entity=? AND verdict='accepted' AND made='' ORDER BY n", batch, c.entity)
  const rows = all.map((r): Kept => ({ ...shapes[r.kind](JSON.parse(r.body), 'row'), n: r.n, made: '', why: '' }))
  return { kind: all[0]?.kind as string | undefined, rows, worth: rows.reduce((a, r) => a + (all[0].kind === 'opening' ? r.qty * r.unit_cost : 0), 0) }
}
const low = (v: string) => v.trim().toLowerCase(), slugOf = (v: string) => v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
/** Products with their house, fragrance, barcode and price. A new fragrance stays a draft until its three languages are written. */
async function products(c: Ctx, rows: Kept[]) {
  const json = (v: unknown) => JSON.stringify(v), [houses, scents, codes, bars] = await Promise.all([c.db.all('SELECT id,name,kind FROM house WHERE entity=?', c.entity), c.db.all('SELECT id,house,name,slug FROM scent WHERE entity=?', c.entity),
    c.db.all('SELECT code FROM sku WHERE entity=? AND code IN (SELECT value FROM json_each(?))', c.entity, json(rows.map(r => r.key))), c.db.all("SELECT value FROM alias WHERE entity=? AND kind='barcode' AND state<>'retired' AND value IN (SELECT value FROM json_each(?))", c.entity, json(rows.map(r => r.barcode ?? '')))])
  // A row without a tax class is an ordinary cosmetic, as in the form for one product.
  const word = await taxWords(c, rows.map(r => r.tax_class ?? 'cosmetic')); for (const r of rows) r.tax = word(r.tax_class ?? 'cosmetic')
  const taken = new Set(codes.map(x => x.code)), used = new Set(bars.map(x => x.value)), slugs = new Set(scents.map(x => x.slug)), newHouses: Row[] = [], newScents: Row[] = []
  for (const r of rows) {
    const kind = r.kind === 'partner' ? 'partner' : 'own', h = houses.find(x => low(x.name) === low(r.house)), old = h && scents.find(x => x.house === h.id && low(x.name) === low(r.name))
    r.why = taken.has(r.key) ? 'SKU_EXISTS' : r.barcode && used.has(r.barcode) ? 'BARCODE_TAKEN' : h && h.kind !== kind ? 'KIND_HOUSE' : !old && !(r.family && r.concentration && r.intensity) ? 'SCENT_FACTS' : ''
    if (r.why) continue
    const house = h ?? { id: newId('ho'), name: r.house, kind }; if (!h) { houses.push(house); newHouses.push(house) }
    let scent = old
    if (!scent) {
      const base = slugOf(r.name), full = slugOf(r.house + ' ' + r.name); let slug = base.length > 1 ? base : full.length > 1 ? full : 'scent'
      if (slugs.has(slug) && full.length > 1) slug = full; for (let i = 2, root = slug; slugs.has(slug); i++) slug = `${root}-${i}`
      slugs.add(slug); scent = { id: newId('sc'), house: house.id, name: r.name, slug, family: r.family, concentration: r.concentration, intensity: r.intensity }; scents.push(scent); newScents.push(scent)
    }
    taken.add(r.key); if (r.barcode) used.add(r.barcode); r.made = newId('sk'); r.scent = scent.id; r.price_id = newId('pr'); r.alias = newId('al')
  }
  const made = json(rows.filter(r => r.made)), of = (k: string) => `json_extract(value,'$.${k}')`
  c.add(`INSERT INTO house(id,entity,name,kind) SELECT ${of('id')},?1,${of('name')},${of('kind')} FROM json_each(?2)`, c.entity, json(newHouses))
  c.add(`INSERT INTO scent(id,entity,house,name,slug,family,concentration,intensity) SELECT ${of('id')},?1,${of('house')},${of('name')},${of('slug')},${of('family')},${of('concentration')},${of('intensity')} FROM json_each(?2)`, c.entity, json(newScents))
  c.add(`INSERT INTO sku(id,entity,scent,code,kind,volume_ul,tax_class) SELECT ${of('made')},?1,${of('scent')},${of('key')},${of('kind')},${of('ml')}*1000,${of('tax')} FROM json_each(?2)`, c.entity, made)
  c.guard('BARCODE_TAKEN', `NOT EXISTS(SELECT 1 FROM json_each(?2) JOIN alias a ON a.entity=?1 AND a.kind='barcode' AND a.value=${of('barcode').replace('value', 'json_each.value')} AND a.state<>'retired')`, c.entity, made)
  c.add(`INSERT INTO alias(id,entity,kind,value,target,state) SELECT ${of('alias')},?1,'barcode',${of('barcode')},${of('made')},'active' FROM json_each(?2) WHERE ${of('barcode')} IS NOT NULL`, c.entity, made)
  c.add(`INSERT INTO price(id,entity,sku,amount,currency,starts,state) SELECT ${of('price_id')},?1,${of('made')},${of('price')},?2,?3,'approved' FROM json_each(?4)`, c.entity, c.actor.currency, c.now, made)
}
/** Lots that were in the building before the first day. They wait in quarantine like any arrival, and no supplier is owed for them. */
async function stock(c: Ctx, batch: string, rows: Kept[], location: string) {
  const at = location && await c.day(location), skus = new Map((await c.db.all('SELECT k.id,k.code,k.kind,h.kind hk FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.entity=? AND k.code IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(rows.map(r => r.sku)))).map(x => [x.code, x]))
  const lots = new Set((await c.db.all("SELECT sku||'|'||code k FROM lot WHERE entity=? AND code IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify(rows.map(r => r.lot)))).map(x => x.k))
  for (const r of rows) {
    const k = skus.get(r.sku), name = `${k?.id}|${r.lot}`
    // A kit is packed from its own lots, so that a recall of one vial still finds the box.
    r.why = !k ? 'SKU' : k.kind === 'kit' ? 'KIT_PACKED' : lots.has(name) ? 'LOT_EXISTS' : r.expiry && isoToMs(r.expiry) + DAY <= c.now ? 'LOT_EXPIRED' : ''
    if (r.why) continue
    lots.add(name); Object.assign(r, { made: newId('lt'), item: k!.id, own: k!.hk === 'own' ? 'own' : 'purchased', until: r.expiry ? isoToMs(r.expiry) : null })
  }
  const kept = rows.filter(r => r.made), made = JSON.stringify(kept), of = (k: string) => `json_extract(value,'$.${k}')`, worth = kept.reduce((a, r) => a + r.qty * r.unit_cost, 0)
  // Another sheet approved at the same moment may name the same lot. Only one of them makes it.
  c.guard('LOT_EXISTS', "NOT EXISTS(SELECT 1 FROM json_each(?2) v CROSS JOIN lot l INDEXED BY lot_code ON l.entity=?1 AND l.code=json_extract(v.value,'$.lot') WHERE l.sku=json_extract(v.value,'$.item'))", c.entity, made)
  c.add(`INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,expiry,received_at,state) SELECT ${of('made')},?1,${of('item')},${of('lot')},${of('own')},${of('unit_cost')},${of('until')},?2,'quarantine' FROM json_each(?3)`, c.entity, c.now, made)
  c.add(`INSERT INTO movement(entity,lot,qty,to_loc,to_bucket,reason,ref,person,at) SELECT ?1,${of('made')},${of('qty')},?2,'quarantine','receive',${of('made')},?3,?4 FROM json_each(?5)`, c.entity, location, c.actor.person, c.now, made)
  post(c, at, 'opening:' + batch, 'Opening stock', [['inventory', worth], ['opening_balance', -worth]])
}
/** A channel as people write it in a sheet. Marketplaces belong to the country of the company. */
const channelOf = (v: string, market: string) => {
  const x = low(v).replace(/[\s_]+/g, ' '), shop = /^(shopee|lazada|tokopedia|tiktok|blibli)(?: shop)?(?:-(id|my))?$/.exec(x)
  if (/^(\*|all|semua|everywhere)$/.test(x)) return '*'
  if (/^(web|website|online|situs|laman web)$/.test(x)) return 'web'
  if (/^(pos|store|toko|kedai)$/.test(x)) return 'pos'
  if (x === 'trade') return x
  return shop && (!shop[2] || shop[2] === low(market)) && (market === 'ID' || !['tokopedia', 'blibli'].includes(shop[1])) ? `${shop[1]}-${low(market)}` : ''
}
/** Supplier records as drafts. What the sheet says about rights becomes their evidence, and copy rights stay off until somebody reads the agreement. */
async function suppliers(c: Ctx, rows: Kept[]) {
  const [houses, old] = await Promise.all([c.db.all('SELECT id,name FROM house WHERE entity=?', c.entity), c.db.all("SELECT subject,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND kind='supplier' AND state NOT IN ('retired','rejected')", c.entity)])
  const same = (name: string, house: string) => low(name) + '|' + house, there = new Set(old.map(x => same(x.name, x.subject)))
  for (const r of rows) {
    const h = r.house ? houses.find(x => low(x.name) === low(r.house)) : null, to = [...new Set((r.channels ?? '').split(/[,;\/|]/).filter((x: string) => x.trim()).map((x: string) => channelOf(x, c.actor.market)))]
    r.why = !(r.contact && to.length && r.expires) ? 'SUPPLIER_FACTS' : r.house && !h ? 'HOUSE_NONE' : to.includes('') ? 'CHANNEL_NONE' : isoToMs(r.expires) + DAY <= c.now ? 'DATE_PAST' : there.has(same(r.legal_name, h?.id ?? '')) ? 'SUPPLIER_EXISTS' : ''
    if (r.why) continue
    const data = obj(kinds.supplier.fields)({ legal_name: r.legal_name, ...(h ? { house: h.id } : {}), markets: [c.actor.market], channels: to, contact: r.contact, copy_rights: false, evidence: [r.rights], expires: r.expires }, 'data')
    there.add(same(r.legal_name, h?.id ?? '')); Object.assign(r, { made: newId('dc'), subject: h?.id ?? '', data: JSON.stringify(data), until: isoToMs(r.expires) + DAY })
  }
  const made = JSON.stringify(rows.filter(r => r.made).map(({ made, subject, data, until }) => ({ made, subject, data, until }))), of = (k: string) => `json_extract(value,'$.${k}')`
  c.add(`INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT ${of('made')},?1,'supplier',${of('subject')},'draft',1,NULL,${of('data')},${of('until')},?2,NULL,CAST(?3 AS INTEGER) FROM json_each(?4)`, c.entity, c.actor.person, c.now, made)
  c.add(`INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT ${of('made')},1,'draft',${of('data')},?1,'created',CAST(?2 AS INTEGER) FROM json_each(?3)`, c.actor.person, c.now, made)
}
const make = (c: Ctx, batch: string, w: Awaited<ReturnType<typeof waiting>>, location = '') => w.kind === 'opening' ? stock(c, batch, w.rows, location) : w.kind === 'product' ? products(c, w.rows) : w.kind === 'supplier' ? suppliers(c, w.rows) : undefined
/** The tax classes of the products that would be made, and whether the till could sell them today: a rule that has begun is agreed, and none waits. */
async function taxes(c: Ctx, rows: Kept[]) {
  const rules = await c.db.all("SELECT json_extract(data,'$.tax_class') name,min(state='approved') ok FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected') AND json_extract(data,'$.starts')<=? GROUP BY 1", c.entity, marketDay(c)), sound = new Set(rules.filter(r => r.ok).map(r => r.name)), n = new Map<string, number>()
  for (const r of rows) n.set(r.tax, (n.get(r.tax) ?? 0) + 1); return [...n].sort(([a], [b]) => a < b ? -1 : 1).map(([name, n]) => ({ name, n, ok: sound.has(name) }))
}
/** What would happen to the rows that are left. Nothing is written. */
export async function rehearse(c: Ctx, batch: string) {
  const w = await waiting(c, batch), dry = new Ctx(c.env, c.actor, c.now); await make(dry, batch, w)
  const ready = w.rows.filter(r => r.made)
  return { kind: w.kind, rows: w.rows.length, worth: w.worth, ready: ready.length, ...(w.kind === 'product' ? { taxes: await taxes(c, ready) } : {}), why: w.rows.filter(r => r.why).map(({ n, why }) => ({ n, why })) }
}
async function agreed(c: Ctx, i: Row) {
  const w = await waiting(c, i.id); need(w.rows.length, 'NOTHING_LEFT'); need(w.kind !== 'order', 'SHEET_KIND'); need(w.kind !== 'supplier' || c.has(...kinds.supplier.write), 'FORBIDDEN', 403); need(w.rows.length === i.rows && w.worth === i.worth, 'SHEET_CHANGED'); need((w.kind === 'opening') === !!i.location, 'LOCATION', 400)
  if (i.location) await c.location(i.location); return w
}
define({
  'onboard.apply': {
    roles: ['buyer', 'finance', 'owner'], wide: true, async dual(c, i) { const w = await agreed(c, i); need((await rehearse(c, i.id)).ready, 'NOTHING_MADE'); return w.kind === 'supplier' ? null : ['owner', 'finance'] },
    // The number of rows and their worth are part of the request, so the second person approves what the first one saw.
    input: { id, location: opt(id), rows: int(1, 200), worth: int(0, 200 * MOST) },
    async run(c, i) {
      const w = await agreed(c, i); await make(c, i.id, w, i.location)
      const made = w.rows.filter(r => r.made).length; need(made, 'NOTHING_MADE')
      c.guard('SHEET_CHANGED', "(SELECT count(*) FROM onboarding_row WHERE batch=? AND entity=? AND verdict='accepted' AND made='')=?", i.id, c.entity, w.rows.length)
      c.add("UPDATE onboarding_row SET (made,reason)=(SELECT json_extract(value,'$.made'),json_extract(value,'$.why') FROM json_each(?1) WHERE json_extract(value,'$.n')=onboarding_row.n) WHERE batch=?2 AND entity=?3 AND n IN (SELECT json_extract(value,'$.n') FROM json_each(?1))", JSON.stringify(w.rows.map(({ n, made, why }) => ({ n, made, why }))), i.id, c.entity)
      c.object = i.id; return { id: i.id, made, left: w.rows.length - made }
    }
  },
  'shop.open': {
    roles: ['owner'], wide: true, step: true, input: { open: bool, reason: s() }, dual: (_, i) => i.open ? ['owner', 'finance', 'safety'] : null,
    async run(c, i) {
      if (i.open) { const x = await setup(c), missing = x.steps.filter(y => y.needed && y.n === 0).map(y => y.id); need(!missing.length, 'NOT_READY', 409, { missing }); need(x.ready, 'NO_PRODUCT_READY') }
      c.object = 'storefront'; c.add("INSERT INTO setting(entity,key,value) VALUES(?,'storefront',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", c.entity, i.open ? '1' : '0')
    }
  },
  'onboard.stage': {
    roles: ['buyer', 'admin', 'finance'], wide: true, input: { kind: oneOf('product', 'supplier', 'opening', 'order'), rows: list(v => v, 200, 1), exclude: opt(list(int(1, 200), 200), []) },
    async run(c, i) {
      const keys = i.rows.map((r: any) => String(r?.key ?? '').slice(0, 80)), b = newId('on'), totals: Record<string, number> = {}, here = new Set<string>(), replaced: string[] = []
      need(i.exclude.every((n: number) => n <= i.rows.length), 'INPUT', 400, { field: 'exclude' })
      const [seen, known] = await Promise.all([c.db.all("SELECT key,body,made FROM onboarding_row WHERE entity=?1 AND kind=?2 AND verdict='accepted' AND key IN (SELECT value FROM json_each(?3))", c.entity, i.kind, JSON.stringify(keys)),
        i.kind === 'opening' ? c.db.all('SELECT code FROM sku WHERE entity=?1 AND code IN (SELECT value FROM json_each(?2))', c.entity, JSON.stringify(i.rows.map((r: any) => String(r?.sku ?? '')))) : []])
      const codes = new Set(known.map(x => x.code)), rows: Row[] = []
      i.rows.forEach((raw: any, n: number) => {
        let verdict = 'accepted', reason = ''; const key = keys[n]
        if (i.exclude.includes(n + 1)) { verdict = 'excluded'; reason = 'Excluded by operator' }
        else try {
          const r = shapes[i.kind](raw, 'row')
          if (i.kind === 'opening' && !codes.has(r.sku)) { verdict = 'quarantined'; reason = 'Unknown SKU' }
          if (i.kind === 'opening' && r.qty * r.unit_cost > MOST) { verdict = 'quarantined'; reason = 'TOO_MUCH' }
          if (i.kind === 'order' && r.paid > r.total) { verdict = 'quarantined'; reason = 'Paid above total' }
        } catch (e: any) { verdict = 'quarantined'; reason = 'Invalid ' + String(e.detail?.field ?? 'row').replace(/^row\./, '') }
        // A row is a repeat when something was made from it, or when it says the same again. A corrected row takes the place of the earlier one.
        const body = JSON.stringify(raw ?? null).slice(0, 2000), old = seen.filter(x => x.key === key)
        if (verdict === 'accepted') { if (here.has(key) || old.some(x => x.made || x.body === body)) verdict = 'repeat'; else if (old.length) replaced.push(key); here.add(key) }
        totals[verdict] = (totals[verdict] ?? 0) + 1; rows.push({ n: n + 1, key, body, verdict, reason })
      })
      if (replaced.length) c.add("UPDATE onboarding_row SET verdict='excluded',reason='Replaced' WHERE entity=?1 AND kind=?2 AND verdict='accepted' AND made='' AND key IN (SELECT value FROM json_each(?3))", c.entity, i.kind, JSON.stringify(replaced))
      c.add("INSERT INTO onboarding_row(batch,n,entity,kind,key,body,verdict,reason) SELECT ?1,json_extract(value,'$.n'),?2,?3,json_extract(value,'$.key'),json_extract(value,'$.body'),json_extract(value,'$.verdict'),json_extract(value,'$.reason') FROM json_each(?4)", b, c.entity, i.kind, JSON.stringify(rows))
      c.object = b; return { id: b, totals }
    }
  }
})
