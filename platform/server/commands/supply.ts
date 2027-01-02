// Entities, catalogue, reviewed records, supply and stock.
import { routes } from '../adapters.ts'
import { DAY, Fail, bool, day, dayIn, id, idOrAll, int, list, localDay, need, newId, oneOf, opt, obj, s, time } from '../core.ts'
import type { Row } from '../core.ts'
import { tell } from './roster.ts'
import { define, scrub } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'
import { corrections, failed, moved, promises, kinds } from '../kinds.ts'
import { keepPromised, keepSpoken, move, orderAt, post, returnable } from '../books.ts'
import { lotPicker, pickLots, released } from '../policy.ts'
import { once, packet } from '../filing.ts'
import { filingOk, quoteOk, openIssue, taxWord, unusedSku } from './shared.ts'
import { emptied } from '../today.ts'
import { skuDone } from '../sku-left.ts'
import { cutShares, ofLot } from '../shares.ts'

const allRoles: Role[] = ['owner', 'admin', 'manager', 'cashier', 'adviser', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'channels', 'care', 'studio']
const skuOf = (c: Ctx, sku: string) => c.db.must('SKU', 'SELECT k.*,c.house,h.kind hk FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.id=? AND k.entity=?', sku, c.entity)
const scentFacts = ['house', 'name', 'slug', 'family', 'concentration', 'intensity', 'brightness', 'warmth', 'perfumer', 'occasion'], scentText = ['opening', 'heart', 'drydown', 'story', 'warning', 'synonyms']
const scentWords = (c: Ctx, scent: string, copy: Row[]) => { for (const x of copy) c.add(`INSERT INTO scent_copy(scent,lang,${scentText.join()}) VALUES(?,?${',?'.repeat(scentText.length)}) ON CONFLICT(scent,lang) DO UPDATE SET ${scentText.map(f => `${f}=excluded.${f}`).join()}`, scent, x.lang, ...scentText.map(f => x[f])) }
/** Goods whose last day is over can only come in as damaged. */
const past = (c: Ctx, expiry?: string) => !!expiry && isoToMs(expiry) + DAY <= c.now
export const lotOf = (c: Ctx, lot: string) => c.db.must('LOT', 'SELECT * FROM lot WHERE id=? AND entity=?', lot, c.entity)
const isoToMs = (d: string) => Date.parse(d + 'T00:00:00Z')
const worded = ['title', 'body'].flatMap(x => ['id', 'ms', 'en'].map(l => `${x}_${l}`))
/** Whoever read an article is told when its words change. The note of an earlier correction does not speak for this one. */
async function corrected(c: Ctx, d: Row, data: Row) {
  const past = await c.db.all("SELECT data,at,COALESCE((SELECT min(n.at) FROM doc_rev n WHERE n.id=h.id AND (n.rev>h.rev OR n.rev=h.rev AND n.at>h.at)),?2) until FROM doc_rev h WHERE h.id=?1 AND h.state='approved' ORDER BY h.at DESC,h.rev DESC LIMIT 20", d.id, c.now)
  const read = past.map(x => ({ at: x.at as number, until: x.until as number, data: JSON.parse(x.data) as Row })).find(x => x.data.embargo <= dayIn(c.actor.market, x.until) && isoToMs(x.data.expires) + DAY > x.at && x.data.markets.includes(c.actor.market))
  if (!read || worded.every(k => read.data[k] === data[k])) return
  const now = corrections(data); need(now.every(Boolean) && now.join('|') !== corrections(read.data).join('|'), 'CORRECTION')
}

async function subjectOk(c: Ctx, kind: string, subject: string) {
  const type = kinds[kind].subject
  need(subject || !kinds[kind].about, 'SUBJECT', 400)
  if (!type || type === 'free' || !subject) return
  const table = type === 'doc' ? 'doc' : type
  if (kind === 'consignment') { await c.db.must('SUBJECT', "SELECT 1 FROM doc WHERE id=? AND entity=? AND kind='supplier'", subject, c.entity); return }
  await c.db.must('SUBJECT', `SELECT 1 FROM ${table} WHERE id=? AND entity=?`, subject, c.entity)
}
/** A paper `d` that is still being worked on and says that the goods are not right. */
const fails = "d.kind IN ('lotfile','authenticity') AND d.state IN ('draft','review') AND (json_extract(d.data,'$.quality')='fail' OR json_extract(d.data,'$.packaging')='mismatch')"
/** The sets made with a lot. ?1 is the lot. */
const SETS = 'SELECT parent FROM lot_component WHERE child=?1'
/** Who held or rejected a lot, when and why, for the person who has to decide about it. */
const WHO = 'held_at=CAST(? AS INTEGER),held_by=?,held_why=?', HELD = `state='held',rev=rev+1,${WHO}`, stopped = (c: Ctx, why: string) => [c.now, c.actor.person, scrub(why)]
/** Stops a lot and the sets made with it. What was for sale waits in quarantine. */
function stopLot(c: Ctx, lot: string, why: string) {
  c.add(`INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT s.entity,s.lot,s.qty,s.location,'available',s.location,'quarantine','hold',s.lot,?3,CAST(?4 AS INTEGER) FROM (SELECT ?1 id UNION ${SETS}) x JOIN lot l ON l.id=x.id AND l.state='released' JOIN stock s ON s.entity=?2 AND s.lot=l.id AND s.bucket='available' AND s.qty>0`, lot, c.entity, c.actor.person, c.now)
  c.add(`UPDATE lot SET ${HELD} WHERE entity=? AND state='released' AND id IN (SELECT ? UNION ${SETS.replace('?1', '?')})`, ...stopped(c, why), c.entity, lot, lot)
  cutShares(c, `SELECT l.sku FROM (SELECT ?2 id UNION ${SETS.replace('?1', '?2')}) x JOIN lot l ON l.id=x.id`, lot)
}
/** Everything a change to a reviewed record must stop or reopen. */
async function impact(c: Ctx, d: Row, was: string, to: string, why = '') {
  if (d.live_rev && (d.kind === 'creator' || d.kind === 'media')) await ended(c, d, to)
  if (was !== 'approved' || to === 'approved') return
  if (d.kind === 'spec') { const j = JSON.parse(d.data); for (const m of j.markets) await openIssue(c, `Check ${m} release after supplier dossier change`, `${d.id}:${d.rev + 1}:${m}`) }
  if (d.kind.startsWith('dossier.')) for (const l of await c.db.all("SELECT connection,item,variation FROM listing WHERE entity=? AND sku=? AND state='mapped'", c.entity, d.subject))
    c.add("INSERT INTO outbox(id,entity,connection,op,ref,payload,state,next_at,at) VALUES(?,?,?,'delist',?,?,'manual',?,?) ON CONFLICT DO NOTHING", newId('ob'), c.entity, l.connection, `${d.id}:${d.rev}:${l.item}:${l.variation}`, JSON.stringify({ item: l.item, variation: l.variation, reason: 'dossier ' + to }), c.now, c.now)
  if (d.kind === 'lotfile' || d.kind === 'authenticity') stopLot(c, d.subject, why)
}
/** Asks for content back once its rights end. Writing a new version ends nothing, so it is the version in force that counts, not the one just written. */
async function ended(c: Ctx, d: Row, to: string) {
  if (!['suspended', 'retired', 'rejected'].includes(to) || (to === 'rejected' && kinds[d.kind].keepLive)) return
  const live = await c.db.one("SELECT data,at FROM doc_rev WHERE id=? AND rev=? AND state='approved' ORDER BY at DESC LIMIT 1", d.id, d.live_rev)
  // Rights that ran out earlier were asked back then.
  if (!live || await c.db.one("SELECT 1 FROM doc WHERE entity=? AND kind='takedown' AND subject=? AND state='closed' AND updated>=? AND ?<=?", c.entity, d.id, live.at, isoToMs(JSON.parse(live.data).expires) + DAY, c.now)) return
  if (d.kind === 'creator') await openTakedown(c, 'Creator content', d.id)
  // Our own pages stop showing a picture by themselves. Marketplaces and partners keep their copy until somebody asks.
  else if (JSON.parse(live.data).channels.some((x: string) => x !== 'web' && x !== 'pos')) await openTakedown(c, 'Marketplace and partner copies', d.id)
}
/** The approved consignment terms of a supplier, named by its record or by its house. */
/** Keeps on the order since when its goods wait for a bill: the first of those that came after the last one. Goods on consignment are settled when they sell and wait for none. */
const billed = (c: Ctx, po: string) => c.add("UPDATE po SET unbilled=(SELECT min(l.received_at) FROM lot l WHERE l.po=po.id AND l.ownership<>'consignment' AND l.received_at>COALESCE((SELECT max(i.at) FROM supplier_invoice i WHERE i.entity=po.entity AND i.supplier=po.supplier AND i.po=po.id AND i.amount>0),0)) WHERE id=? AND entity=?", po, c.entity)
const agreed = (c: Ctx, supplier: string) => c.db.one("SELECT t.id,t.rev,t.data FROM doc t WHERE t.entity=?1 AND t.kind='consignment' AND t.state='approved' AND t.expires>?3 AND (t.subject=?2 OR t.subject IN (SELECT id FROM doc WHERE entity=?1 AND kind='supplier' AND subject=?2)) ORDER BY t.subject=?2 DESC,t.updated DESC LIMIT 1", c.entity, supplier, c.now)
/** These answer one question about one subject, so a newly approved record replaces the one before it. */
const single = (kind: string) => kind.startsWith('dossier.') || kind === 'lotfile' || kind === 'authenticity' || kind === 'consignment' || kind === 'bom'
function supersede(c: Ctx, d: Row) {
  const old = "entity=? AND kind=? AND subject=? AND state='approved' AND id<>?", args = [c.entity, d.kind, d.subject, d.id]
  c.add(`INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT id,rev,'retired',data,?,?,? FROM doc WHERE ${old}`, c.actor.person, 'replaced by ' + d.id, c.now, ...args)
  c.add(`UPDATE doc SET state='retired',live_rev=NULL,updated=? WHERE ${old}`, c.now, ...args)
  if (kinds[d.kind].keepLive) c.add("UPDATE doc SET live_rev=NULL WHERE entity=? AND kind=? AND subject=? AND state<>'approved' AND id<>? AND live_rev IS NOT NULL", ...args)
}
/** A hold on something that does not exist would stop nothing while looking like a stop. */
const sold = new Set(['*', 'pos', 'web', 'trade', ...Object.values(routes).map(r => r.origin)])
/** Prices name a marketplace by its route, one for each country, as the price screens offer it. */
const priced = (channel: string, market: string) => ['*', 'pos', 'web', 'trade'].includes(channel) || routes[channel]?.market === market
async function holdable(c: Ctx, scope: string, target: string, channel: string) {
  if (scope === 'sku' || scope === 'house') await c.db.must('TARGET', `SELECT 1 FROM ${scope} WHERE id=? AND entity=?`, target, c.entity)
  need(sold.has(channel) && (scope !== 'channel' || sold.has(target)), 'CHANNEL', 404)
  if (scope === 'capability') need(['sales', 'messaging'].includes(target), 'TARGET', 404)
}
/** One request at a time for each piece of content. */
async function openTakedown(c: Ctx, where: string, item: string) {
  const tid = newId('dc')
  c.add("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT ?1,?2,'takedown',?3,'open',1,NULL,?4,NULL,?5,NULL,?6 WHERE NOT EXISTS(SELECT 1 FROM doc WHERE entity=?2 AND kind='takedown' AND subject=?3 AND state<>'closed')", tid, c.entity, item, JSON.stringify({ where, item, verified: '', due: dayIn(c.actor.market, c.now + 7 * DAY) }), c.actor.person, c.now)
}
/** A name typed wrong would point nowhere, and the person who waits would never be found. */
/** A request to erase someone's data is done once the data is gone. Until then it can't be closed, and it keeps saying what was asked and for whom. */
export const unerased = async (c: Ctx, d: Row) => d.topic === 'Erasure request' && !!d.customer && !!await c.db.one("SELECT 1 FROM customer WHERE id=? AND entity=? AND state<>'erased'", d.customer, c.entity)
async function careOk(c: Ctx, d: Row) {
  if (d.customer) await c.db.must('CUSTOMER', 'SELECT 1 FROM customer WHERE id=? AND entity=?', d.customer, c.entity)
  if (d.order) await c.db.must('ORDER', 'SELECT 1 FROM orders WHERE id=? AND entity=?', d.order, c.entity)
  if (d.owner) await c.db.must('OPERATOR', 'SELECT 1 FROM staff WHERE id=? AND entity=?', d.owner, c.entity)
}
/** The store a record belongs to: its own field, or the store of its order for a personal label. Undefined when it belongs to the company. */
export const homeOf = async (c: Ctx, kind: string, data: Row): Promise<string | undefined> => 'location' in kinds[kind].fields ? data.location || (kinds[kind].loose ? undefined : data.location) : kind === 'personal' ? orderAt(c, data.order) : undefined
define({
  'location.save': {
    // A place keeps its kind and time zone, because its stock rules and business days hang on them.
    roles: ['owner', 'admin'], wide: true, input: { id: opt(id), name: s(80), kind: oneOf('store', 'warehouse'), tz: s(60), pickup_capacity: opt(int(0, 1000), 20) },
    async run(c, i) {
      const ok: Record<string, string[]> = { ID: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Pontianak'], MY: ['Asia/Kuala_Lumpur', 'Asia/Kuching'] }
      need(ok[c.actor.market].includes(i.tz), 'TIMEZONE', 400)
      if (i.id) { const was = await c.location(i.id); need(was.kind === i.kind && was.tz === i.tz, 'PLACE_FIXED'); c.detail = { was: { name: was.name, pickup_capacity: was.pickup_capacity } }; c.add('UPDATE location SET name=?,pickup_capacity=? WHERE id=?', i.name, i.pickup_capacity, i.id); return { id: i.id } }
      const l = newId('lc'); c.add('INSERT INTO location(id,entity,name,kind,tz,pickup_capacity) VALUES(?,?,?,?,?,?)', l, c.entity, i.name, i.kind, i.tz, i.pickup_capacity); return { id: l }
    }
  },
  'location.source': {
    // What is already on its way still arrives after a link has ended.
    roles: ['owner', 'admin'], wide: true, input: { store: id, warehouse: id, on: opt(bool, true) },
    async run(c, i) {
      const store = await c.location(i.store), from = await c.location(i.warehouse); need(store.kind === 'store' && from.kind === 'warehouse', 'PLACE_KIND', 400); c.object = i.store
      if (i.on) c.add('INSERT INTO store_source(entity,store,warehouse) VALUES(?,?,?) ON CONFLICT DO NOTHING', c.entity, i.store, i.warehouse)
      else c.add('DELETE FROM store_source WHERE entity=? AND store=? AND warehouse=?', c.entity, i.store, i.warehouse)
    }
  },
  // A place closes empty: no stock, order, till, refund, visit or online shop is left behind. Its orders and books stay, and the people who work there keep their access to them. Hours planned after today go, so these people can be planned elsewhere.
  'location.close': {
    roles: ['owner', 'admin'], wide: true, input: { id, reason: s() },
    async run(c, i) {
      const l = await c.location(i.id), other = "EXISTS(SELECT 1 FROM location WHERE entity=? AND kind='store' AND state='active' AND id<>?)"
      need(l.kind !== 'store' || (await c.db.one(`SELECT ${other} ok`, c.entity, l.id))!.ok, 'LAST_STORE'); need((await c.db.one(`SELECT ${emptied} ok`, c.entity, l.id, c.now))!.ok, 'PLACE_BUSY')
      c.guard('LOCATION', "EXISTS(SELECT 1 FROM location WHERE id=? AND state='active')", l.id).guard('PLACE_BUSY', emptied, c.entity, l.id, c.now)
      if (l.kind === 'store') c.guard('LAST_STORE', other, c.entity, l.id)
      c.add("UPDATE location SET state='closed' WHERE id=?", l.id).add('DELETE FROM store_source WHERE entity=?1 AND (store=?2 OR warehouse=?2)', c.entity, l.id)
      c.add("UPDATE slot SET state='withdrawn' WHERE entity=? AND service IN ('consultation','refill') AND starts>? AND location=? AND state='open'", c.entity, c.now, l.id); const today = localDay(l.tz, c.now); tell(c, 'removed', 'r.entity=?3 AND r.location=?4 AND r.day>?5', c.entity, l.id, today).add('DELETE FROM roster WHERE entity=? AND location=? AND day>?', c.entity, l.id, today)
      c.add("UPDATE stock_count SET state='rejected' WHERE entity=? AND location=? AND state='open'", c.entity, l.id).add('UPDATE allocation SET target=0,confirmed=0,was=NULL,updated=? WHERE entity=? AND location=?', c.now, c.entity, l.id)
    }
  },
  'location.open': {
    roles: ['owner', 'admin'], wide: true, input: { id, reason: s() },
    async run(c, i) { await c.db.must('LOCATION', "SELECT 1 FROM location WHERE id=? AND entity=? AND state='closed'", i.id, c.entity); c.add("UPDATE location SET state='active' WHERE id=?", i.id) }
  },
  'setting.save': { roles: ['owner', 'finance'], wide: true, step: true, input: { key: oneOf('safety_units', 'discovery_value', 'points_unit', 'points_days', 'privacy_days', 'sample_daily_cap', 'reward_points', 'reward_value'), value: int(), reason: s() }, async run(c, i) { /* An order has to be able to end before its address goes. */ need(i.key !== 'privacy_days' || !i.value || i.value >= 30, 'TOO_SHORT', 400); c.object = i.key; c.add('INSERT INTO setting(entity,key,value) VALUES(?,?,?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value', c.entity, i.key, String(i.value)) } },
  'switch.set': {
    roles: ['owner', 'safety', 'manager'], input: { scope: oneOf('sku', 'house', 'channel', 'capability'), target: id, channel: opt(idOrAll, '*'), state: oneOf('open', 'held'), starts: opt(time), reason: s(), evidence: opt(s(200), ''), review_day: opt(day) },
    dual: (c, i) => i.state === 'open' ? ['owner', 'safety'] : null,
    async run(c, i) { if (i.state === 'held') await holdable(c, i.scope, i.target, i.channel); c.object = i.scope + ':' + i.target; c.add('INSERT INTO launch_switch(entity,scope,target,channel,state,starts,reason,owner,evidence,review_at) VALUES(?,?,?,?,?,?,?,?,?,?)', c.entity, i.scope, i.target, i.channel, i.state, i.starts ?? c.now, i.reason, c.actor.person, i.evidence, i.review_day ? isoToMs(i.review_day) : null) }
  },
  'alias.add': {
    roles: ['buyer', 'warehouse', 'studio', 'channels', 'manager'], input: { kind: oneOf('barcode', 'supplier', 'merchant', 'external'), value: s(64), target: id },
    async run(c, i) {
      await c.db.must('TARGET', 'SELECT 1 FROM sku WHERE id=?1 AND entity=?2 UNION SELECT 1 FROM lot WHERE id=?1 AND entity=?2 UNION SELECT 1 FROM house WHERE id=?1 AND entity=?2', i.target, c.entity)
      const a = newId('al'), clash = await c.db.all("SELECT id,target FROM alias WHERE entity=? AND kind=? AND value=? AND state<>'retired'", c.entity, i.kind, i.value)
      if (clash.some(x => x.target === i.target)) return { id: clash[0].id, state: 'exists' }
      // The clash is recomputed inside the batch so two devices cannot both create an active mapping.
      c.add("INSERT INTO alias(id,entity,kind,value,target,state) VALUES(?,?,?,?,?,'active')", a, c.entity, i.kind, i.value, i.target)
      c.add("UPDATE alias SET state='review' WHERE entity=?1 AND kind=?2 AND value=?3 AND state='active' AND (SELECT count(*) FROM alias WHERE entity=?1 AND kind=?2 AND value=?3 AND state<>'retired')>1", c.entity, i.kind, i.value)
      if (clash.length) await openIssue(c, `Duplicate ${i.kind} ${i.value}`, 'alias:' + i.kind + ':' + i.value)
      return { id: a, state: clash.length ? 'review' : 'active' }
    }
  },
  /** Takes a code typed wrong off its product, so a scan no longer finds it there. */
  'alias.drop': {
    roles: ['buyer', 'studio', 'manager'], input: { id, reason: s() },
    async run(c, i) {
      const a = await c.db.must('ALIAS', "SELECT * FROM alias WHERE id=? AND entity=? AND state<>'retired'", i.id, c.entity); c.detail = { was: { kind: a.kind, value: a.value, target: a.target } }
      c.add("UPDATE alias SET state='retired' WHERE id=?", a.id)
      // Whoever is left alone with a doubled code has it without doubt.
      c.add("UPDATE alias SET state='active' WHERE entity=?1 AND kind=?2 AND value=?3 AND state='review' AND (SELECT count(*) FROM alias WHERE entity=?1 AND kind=?2 AND value=?3 AND state<>'retired')=1", c.entity, a.kind, a.value)
    }
  },
  'alias.resolve': { roles: ['buyer', 'studio', 'manager'], input: { keep: id, reason: s() }, async run(c, i) { const a = await c.db.must('ALIAS', "SELECT * FROM alias WHERE id=? AND entity=? AND state<>'retired'", i.keep, c.entity); c.guard('STALE', "EXISTS(SELECT 1 FROM alias WHERE id=? AND state=?)", a.id, a.state); c.add("UPDATE alias SET state=CASE WHEN id=? THEN 'active' ELSE 'retired' END WHERE entity=? AND kind=? AND value=?", a.id, c.entity, a.kind, a.value) } },

  'house.save': { roles: ['buyer', 'studio', 'owner'], input: { id: opt(id), name: s(80), kind: oneOf('own', 'partner') }, async run(c, i) { if (i.id) { const was = await c.db.must('HOUSE', 'SELECT * FROM house WHERE id=? AND entity=?', i.id, c.entity); need(was.kind === i.kind, 'HOUSE_FIXED'); c.detail = { was: { name: was.name } }; c.add('UPDATE house SET name=? WHERE id=?', i.name, i.id); return { id: i.id } } const h = newId('ho'); c.add('INSERT INTO house(id,entity,name,kind) VALUES(?,?,?,?)', h, c.entity, i.name, i.kind); return { id: h } } },
  'scent.save': {
    roles: ['buyer', 'studio', 'marketing'], input: { id: opt(id), house: id, name: s(80), slug: (v, p) => { if (!/^[a-z0-9-]{2,60}$/.test(v)) throw new Fail('INPUT', 400, { field: p }); return v }, family: oneOf('fresh', 'floral', 'woody', 'amber', 'mixed'), concentration: s(40), intensity: int(1, 5), brightness: int(1, 5), warmth: int(1, 5), perfumer: opt(s(80), ''), occasion: opt(s(80), ''),
      copy: list(obj({ lang: oneOf(0, 1, 2), opening: s(200), heart: s(200), drydown: s(200), story: s(1200), warning: s(400), synonyms: opt(s(300), '') }), 3) },
    async run(c, i) {
      await c.db.must('HOUSE', 'SELECT 1 FROM house WHERE id=? AND entity=?', i.house, c.entity)
      const sid = i.id ?? newId('sc'), { id: _, copy, ...facts } = i, values = scentFacts.map(f => facts[f]); c.object = sid
      if (!i.id) { c.add(`INSERT INTO scent(id,entity,${scentFacts.join()}) VALUES(?,?${',?'.repeat(scentFacts.length)})`, sid, c.entity, ...values); scentWords(c, sid, copy); return { id: sid } }
      const was = await c.db.must('SCENT', 'SELECT s.*,n.id next,EXISTS(SELECT 1 FROM sku k WHERE k.entity=s.entity AND k.scent=s.id) sold FROM scent s LEFT JOIN scent_next n ON n.scent=s.id WHERE s.id=? AND s.entity=?', i.id, c.entity)
      // The products of a fragrance are bought and approved for its house.
      need(!was.sold || i.house === was.house, 'SCENT_HOUSE')
      if (was.state !== 'published' && !was.next) { c.guard('STALE', "EXISTS(SELECT 1 FROM scent WHERE id=? AND state<>'published')", sid).add(`UPDATE scent SET ${scentFacts.map(f => f + '=?').join()},rev=rev+1,state='draft' WHERE id=?`, ...values, sid); scentWords(c, sid, copy); return { id: sid } }
      // On sale, the approved words stay until someone has read and published the new ones.
      need(!await c.db.one('SELECT 1 FROM scent WHERE entity=? AND slug=? AND id<>?', c.entity, i.slug, sid), 'DUPLICATE')
      const old = await c.db.all(`SELECT lang,${scentText.join()} FROM scent_copy WHERE scent=? ORDER BY lang`, sid), plain = (x: Row) => Object.fromEntries(['lang', ...scentText].map(f => [f, x[f]])), all = [0, 1, 2].flatMap(l => { const x = copy.find((y: Row) => y.lang === l) ?? old.find(y => y.lang === l); return x ? [plain(x)] : [] })
      if (scentFacts.every(f => facts[f] === was[f]) && JSON.stringify(all) === JSON.stringify(old.map(plain))) { c.add('DELETE FROM scent_next WHERE scent=?', sid); return { id: sid } }
      c.add('INSERT INTO scent_next(scent,id,data,staff,at) VALUES(?,?,?,?,?) ON CONFLICT(scent) DO UPDATE SET id=excluded.id,data=excluded.data,staff=excluded.staff,at=excluded.at', sid, newId('sn'), JSON.stringify({ ...Object.fromEntries(scentFacts.map(f => [f, facts[f]])), copy: all }), c.actor.staff, c.now); return { id: sid, waits: true }
    }
  },
  'scent.drop': {
    roles: ['buyer', 'studio', 'marketing'], input: { id },
    async run(c, i) { await c.db.must('SCENT_NEXT', 'SELECT 1 FROM scent_next n JOIN scent s ON s.id=n.scent WHERE s.id=? AND s.entity=?', i.id, c.entity); c.add('DELETE FROM scent_next WHERE scent=?', i.id) }
  },
  'scent.publish': {
    roles: ['marketing', 'safety', 'owner'], input: { id, state: oneOf('published', 'withdrawn'), reason: s(), next: opt(id) },
    async run(c, i) {
      const { claimProblem } = await import('../kinds.ts')
      const x = await c.db.must('SCENT', 'SELECT s.rev,s.name,s.perfumer,s.occasion,n.id next,n.data FROM scent s LEFT JOIN scent_next n ON n.scent=s.id WHERE s.id=? AND s.entity=?', i.id, c.entity)
      if (i.state === 'withdrawn') { c.add("UPDATE scent SET state='withdrawn' WHERE id=?", i.id); return }
      // Whoever publishes names the waiting change they have read. One that came later is not published with it.
      need((i.next ?? null) === x.next, 'STALE'); const next = x.next ? JSON.parse(x.data) : null, now = next ?? x
      const copy = next?.copy ?? await c.db.all('SELECT * FROM scent_copy WHERE scent=?', i.id)
      need(copy.length === 3, 'TRANSLATION_MISSING', 409, { have: copy.map((y: Row) => y.lang) }); need(![[now.name, now.perfumer, now.occasion], ...copy.map((y: Row) => [y.opening, y.heart, y.drydown, y.story, y.synonyms])].some(y => claimProblem(y.join(' | '))), 'CLAIM_REFUSED')
      c.guard('STALE', 'EXISTS(SELECT 1 FROM scent s LEFT JOIN scent_next n ON n.scent=s.id WHERE s.id=? AND s.rev=? AND n.id IS ?)', i.id, x.rev, x.next)
      if (next) { c.add(`UPDATE scent SET ${scentFacts.map(f => f + '=?').join()},rev=rev+1 WHERE id=?`, ...scentFacts.map(f => next[f]), i.id); scentWords(c, i.id, copy); c.add('DELETE FROM scent_next WHERE scent=?', i.id) }
      c.add("UPDATE scent SET state='published' WHERE id=?", i.id)
    }
  },
  'sku.save': {
    roles: ['buyer', 'studio'], input: { id: opt(id), scent: id, code: id, kind: oneOf('bottle', 'partner', 'vial', 'kit', 'tester', 'refill', 'packaging'), volume_ul: int(0, 5000000), edition: opt(s(60), 'standard'), tax_class: opt(s(40), 'cosmetic'), tester_of: opt(id) },
    async run(c, i) {
      const h = await c.db.must('SCENT', 'SELECT h.kind FROM scent s JOIN house h ON h.id=s.house WHERE s.id=? AND s.entity=?', i.scent, c.entity)
      need((i.kind === 'partner') === (h.kind === 'partner') || i.kind === 'tester', 'KIND_HOUSE')
      if (i.tester_of) await skuOf(c, i.tester_of)
      i.tax_class = await taxWord(c, i.tax_class)
      if (i.id) {
        // Once goods, orders or an approved file stand on a product, it stays what it is.
        const was = await skuOf(c, i.id); need(i.tester_of !== i.id, 'KIND'); c.detail = { was: Object.fromEntries(['scent', 'code', 'kind', 'volume_ul', 'edition', 'tax_class', 'tester_of'].map(f => [f, was[f]])) }
        c.guard('SKU_USED', unusedSku, c.entity, i.id)
        c.add('UPDATE sku SET scent=?,code=?,kind=?,volume_ul=?,edition=?,tax_class=?,tester_of=? WHERE id=?', i.scent, i.code, i.kind, i.volume_ul, i.edition, i.tax_class, i.tester_of ?? null, i.id); return { id: i.id }
      }
      const k = newId('sk'); c.add('INSERT INTO sku(id,entity,scent,code,kind,volume_ul,edition,tax_class,tester_of) VALUES(?,?,?,?,?,?,?,?,?)', k, c.entity, i.scent, i.code, i.kind, i.volume_ul, i.edition, i.tax_class, i.tester_of ?? null); return { id: k }
    }
  },
  // A product that is no longer made or bought leaves the shop, the tills and every choice. Its sales, files and prices stay, so it can come back as it was.
  'sku.retire': {
    roles: ['buyer', 'owner'], wide: true, input: { id, reason: s() },
    async run(c, i) {
      const k = await skuOf(c, i.id); need(k.state === 'active', 'SKU_RETIRED'); need((await c.db.one(`SELECT ${skuDone} ok`, c.entity, k.id, c.now))!.ok, 'SKU_BUSY')
      c.guard('SKU_BUSY', skuDone, c.entity, k.id, c.now).add("UPDATE sku SET state='retired' WHERE id=?", k.id).add('UPDATE allocation SET target=0,confirmed=0,was=NULL,updated=? WHERE entity=? AND sku=?', c.now, c.entity, k.id); return { id: k.id }
    }
  },
  'sku.restore': { roles: ['buyer', 'owner'], wide: true, input: { id, reason: s() }, async run(c, i) { const k = await skuOf(c, i.id); need(k.state === 'retired', 'SKU_ACTIVE'); c.add("UPDATE sku SET state='active' WHERE id=?", k.id); return { id: k.id } } },
  // Sales keep the tax that was taken. Only what is sold from now on follows the new class, so a second person agrees.
  'sku.tax': {
    roles: ['finance'], wide: true, input: { skus: list(id, 200, 1), was_class: s(40), tax_class: s(40), reason: s() }, dual: () => ['finance', 'owner'],
    async run(c, i) {
      const to = await taxWord(c, i.tax_class), ids = [...new Set(i.skus as string[])], rows = await c.db.all('SELECT k.id,k.tax_class FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value WHERE k.entity=?1', c.entity, JSON.stringify(ids))
      need(rows.length === ids.length, 'SKU', 404); need(to !== i.was_class, 'TAX_SAME'); need(rows.every(k => k.tax_class === i.was_class), 'TAX_MOVED')
      const rule = await c.db.one("SELECT sum(state='approved') ok,sum(state<>'approved') waits FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected') AND json_extract(data,'$.tax_class')=? AND json_extract(data,'$.starts')<=?", c.entity, to, dayIn(c.actor.market, c.now)); need(rule!.ok && !rule!.waits, 'TAX_REVIEW')
      c.guard('TAX_MOVED', 'NOT EXISTS(SELECT 1 FROM json_each(?1) v CROSS JOIN sku k ON k.id=v.value WHERE k.tax_class<>?2)', JSON.stringify(ids), i.was_class)
      c.add('UPDATE sku SET tax_class=? WHERE entity=? AND id IN (SELECT value FROM json_each(?))', to, c.entity, JSON.stringify(ids)); c.object = ids.length === 1 ? ids[0] : 'tax'; return { moved: ids.length, tax_class: to }
    }
  },
  'price.set': {
    roles: ['finance', 'owner', 'manager'], input: { sku: id, location: opt(id, '*'), channel: opt(id, '*'), amount: int(1), starts: opt(time), ends: opt(time), reason: s() }, place: i => i.location,
    async dual(c, i) { const m = await c.db.one("SELECT max(unit_cost) m FROM lot WHERE entity=? AND sku=? AND state<>'rejected'", c.entity, i.sku); return m?.m && i.amount * 10 < m.m * 11 ? ['owner', 'finance'] : null },
    async run(c, i) { await skuOf(c, i.sku); need(!i.ends || i.ends > Math.max(i.starts ?? 0, c.now), 'PERIOD', 400); need(priced(i.channel, c.actor.market), 'CHANNEL', 404); if (i.location !== '*') await c.location(i.location); const p = newId('pr'); c.object = i.sku; c.add("INSERT INTO price(id,entity,sku,location,channel,amount,currency,starts,ends,state) VALUES(?,?,?,?,?,?,?,?,?,'approved')", p, c.entity, i.sku, i.location, i.channel, i.amount, c.actor.currency, i.starts ?? c.now, i.ends ?? null); return { id: p } }
  },
  // A whole price list at once. A price near or under cost is left out and named, because it needs a second person and goes through price.set.
  'price.load': {
    roles: ['finance', 'owner', 'manager'], input: { location: opt(id, '*'), channel: opt(id, '*'), starts: opt(time), reason: s(), rows: list(obj({ sku: id, amount: int(1) }), 500, 1) }, place: i => i.location,
    async run(c, i) {
      if (i.location !== '*') await c.location(i.location); need(priced(i.channel, c.actor.market), 'CHANNEL', 404); need(new Set(i.rows.map((r: Row) => r.sku)).size === i.rows.length, 'TWICE', 400)
      const known = new Map((await c.db.all("SELECT k.id,(SELECT max(unit_cost) FROM lot l WHERE l.entity=?1 AND l.sku=k.id AND l.state<>'rejected') cost FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value->>'sku' WHERE k.entity=?1 AND k.state='active'", c.entity, JSON.stringify(i.rows))).map(k => [k.id, k]))
      need(i.rows.every((r: Row) => known.has(r.sku)), 'SKU', 404); const low: string[] = [], good: Row[] = []
      for (const r of i.rows as Row[]) { const m = known.get(r.sku)!.cost; if (m && r.amount * 10 < m * 11) low.push(r.sku); else good.push({ id: newId('pr'), sku: r.sku, amount: r.amount }) }
      c.object = 'prices'; c.detail = { rows: good.length, low: low.length }
      if (good.length) c.add("INSERT INTO price(id,entity,sku,location,channel,amount,currency,starts,ends,state) SELECT value->>'id',?1,value->>'sku',?2,?3,value->>'amount',?4,CAST(?5 AS INTEGER),NULL,'approved' FROM json_each(?6)", c.entity, i.location, i.channel, c.actor.currency, i.starts ?? c.now, JSON.stringify(good))
      return { set: good.length, low }
    }
  },
  'price.retire': { roles: ['finance', 'owner', 'manager'], input: { id, reason: s() }, async run(c, i) { const p = await c.db.must('PRICE', "SELECT location,sku,amount FROM price WHERE id=? AND entity=? AND state='approved'", i.id, c.entity); c.at(p.location, 'finance', 'owner', 'manager'); c.guard('PRICE', "EXISTS(SELECT 1 FROM price WHERE id=? AND state='approved')", i.id); c.add("UPDATE price SET state='retired',ends=min(COALESCE(ends,?1),?1) WHERE id=?2", c.now, i.id) } },

  'doc.save': {
    roles: allRoles, input: { id: opt(id), kind: s(40), subject: opt(id, ''), rev: opt(int()), data: v => v }, quiet: i => Object.hasOwn(kinds, i.kind) ? kinds[i.kind].quiet ?? [] : [],
    async run(c, i) {
      const k = Object.hasOwn(kinds, i.kind) ? kinds[i.kind] : null; need(k, 'KIND', 400); need(c.has(...k.write), 'FORBIDDEN', 403); need(!k.wide || c.wide(...k.write), 'COMPANY_ONLY', 403)
      const data = obj(k.fields)(i.data, 'data') as Row
      if (i.kind === 'refill_job' && !data.location) { const own = c.places(...k.write); need(own?.length === 1, 'REFILL_STORE'); data.location = own[0] }
      const here = async (d: Row) => { const at = await homeOf(c, i.kind, d); if (at !== undefined) c.at(at, ...k.write) }; await here(data)
      if (i.kind === 'trade_quote') data.artwork_ok = '' // Only trade.accept records what the buyer signed.
      if (data.receipt) data.receipt = data.receipt.trim().toUpperCase()
      if (i.kind === 'tax') data.tax_class = await taxWord(c, data.tax_class, i.id ?? '')
      const expires = data.expires ? isoToMs(data.expires) + DAY : null, body = JSON.stringify(data)
      await subjectOk(c, i.kind, i.subject)
      const p = k.check?.(data, k.first); need(!p, p!, 409)
      if (i.kind === 'filing') await filingOk(c, data, i.id)
      if (i.kind === 'trade_quote') await quoteOk(c, data, false)
      if (i.kind === 'campaign' && data.promotion) await c.db.must('PROMOTION', "SELECT 1 FROM doc WHERE id=? AND entity=? AND kind='promotion'", data.promotion, c.entity)
      if (i.kind === 'season' && data.sku) await skuOf(c, data.sku)
      if (i.kind === 'care') await careOk(c, data)
      if (i.kind === 'refill_job') await c.db.must('LOCATION', "SELECT 1 FROM location WHERE id=? AND entity=? AND state='active'", data.location, c.entity)
      if (i.kind === 'refill_job' && data.receipt) await c.db.must('ORDER', 'SELECT 1 FROM orders WHERE entity=? AND number=?', c.entity, data.receipt)
      if (i.kind === 'training') need(data.staff === c.actor.staff, 'OWN_PRACTICE', 403)
      if (i.kind === 'routine') need(!data.last_done || data.last_done <= dayIn(c.actor.market, c.now), 'NOT_YET')
      if (i.kind === 'gate' || i.kind === 'refill') need(data.market === c.actor.market, 'MARKET')
      if (i.subject && failed(data) && ['lotfile', 'authenticity'].includes(i.kind)) stopLot(c, i.subject, '')
      // A product typed wrong would leave the promotion without effect, or discount what it should leave out.
      if (i.kind === 'promotion') { const of = JSON.stringify([...data.skus, ...data.exclude]); need((await c.db.one('SELECT NOT EXISTS(SELECT 1 FROM json_each(?1) v WHERE NOT EXISTS(SELECT 1 FROM sku k WHERE k.id=v.value AND k.entity=?2)) ok', of, c.entity))!.ok, 'SKU', 404) }
      if (!i.id) {
        const d = newId('dc'); c.object = d; c.revision = 1
        c.add('INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) VALUES(?,?,?,?,?,1,NULL,?,?,?,NULL,?)', d, c.entity, i.kind, i.subject, k.first, body, expires, c.actor.person, c.now)
        c.add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d, 1, k.first, body, c.actor.person, 'created', c.now)
        return { id: d, rev: 1, state: k.first }
      }
      const d = await c.db.must('DOC', 'SELECT * FROM doc WHERE id=? AND entity=? AND kind=?', i.id, c.entity, i.kind), old = JSON.parse(d.data); await here(old); need(i.kind !== 'training' || old.staff === c.actor.staff, 'OWN_PRACTICE', 403)
      if (i.kind === 'care' && d.state !== 'closed' && (data.topic !== old.topic || data.customer !== old.customer)) need(!await unerased(c, old), 'ERASURE_OPEN')
      need(d.rev === i.rev, 'STALE'); need(!['retired', 'acknowledged', 'printed'].includes(d.state) && !k.locked?.includes(d.state), 'CLOSED')
      const caseLike = !k.reviewed.length, state = caseLike ? d.state : k.first, left = caseLike ? k.check?.(data, state) : null
      need(!left, left!, 409) // A closed case keeps what it needed to close.
      c.revision = d.rev + 1; await impact(c, d, d.state, state)
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state)
      c.add('UPDATE doc SET rev=rev+1,state=?,data=?,expires=?,editor=?,reviewer=NULL,updated=? WHERE id=?', state, body, expires, c.actor.person, c.now, d.id)
      c.add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev + 1, state, body, c.actor.person, 'edited', c.now)
      return { id: d.id, rev: d.rev + 1, state }
    }
  },
  'doc.move': {
    roles: allRoles, input: { id, rev: int(), to: s(20), reason: s() },
    async run(c, i) {
      const d = await c.db.must('DOC', 'SELECT * FROM doc WHERE id=? AND entity=?', i.id, c.entity), k = kinds[d.kind]; need(k, 'KIND', 404)
      const reviewed = k.reviewed.includes(i.to), who = reviewed || ['suspended', 'rejected', 'retired'].includes(i.to) ? [...new Set([...k.review, ...(reviewed ? [] : k.write)])] : k.write
      need(c.has(...who), 'FORBIDDEN', 403); need(!k.wide || c.wide(...who), 'COMPANY_ONLY', 403); need(d.rev === i.rev, 'STALE'); need(k.flow[d.state]?.includes(i.to), 'TRANSITION')
      if (reviewed) need(d.editor !== c.actor.person, 'SELF_APPROVAL', 403)
      const data = JSON.parse(d.data)
      if (d.kind === 'care' && i.to === 'closed') need(!await unerased(c, data), 'ERASURE_OPEN')
      // Content whose rights were approved again may stay up, so nobody has to claim that it is gone.
      const stays = d.kind === 'takedown' && i.to === 'closed' && !!d.subject && !!await c.db.one("SELECT 1 FROM doc WHERE id=? AND entity=? AND kind IN ('creator','media') AND state='approved' AND expires>?", d.subject, c.entity, c.now)
      if (stays) c.guard('VERIFY_TAKEDOWN', "EXISTS(SELECT 1 FROM doc WHERE id=? AND state='approved')", d.subject)
      const p = stays ? null : k.check?.(data, i.to); const at = await homeOf(c, d.kind, data); if (at !== undefined) c.at(at, ...who); need(d.kind !== 'training' || data.staff === c.actor.staff, 'OWN_PRACTICE', 403); need(!p, p!, 409)
      need(!(reviewed || i.to === 'accepted') || !d.expires || d.expires > c.now, 'EXPIRED')
      if (d.kind === 'trade_quote') { need(i.to !== 'accepted', 'ARTWORK_APPROVAL', 409, { edition: data.artwork }); if (reviewed) await quoteOk(c, data, true) }
      if (d.kind === 'season' && reviewed && data.cutoff < dayIn(c.actor.market, c.now)) {
        need(data.promise > data.cutoff && data.promise >= dayIn(c.actor.market, c.now) && promises(data).every(moved), 'PROMISE_NOT_UPDATED')
      }
      // The picture is printed for the season, so its rights run until the event, in this country.
      if (d.kind === 'season' && reviewed) await c.db.must('IMAGERY', "SELECT 1 FROM doc WHERE id=? AND entity=? AND kind='media' AND state='approved' AND expires>max(?,?) AND EXISTS(SELECT 1 FROM json_each(data,'$.markets') WHERE value=?)", data.imagery, c.entity, c.now, isoToMs(data.event_day), c.actor.market)
      if (d.kind === 'article' && (i.to === 'review' || reviewed)) await corrected(c, d, data)
      // Two articles with one address would hide each other.
      const alone = "NOT EXISTS(SELECT 1 FROM doc WHERE entity=? AND kind='article' AND state='approved' AND expires>? AND id<>? AND json_extract(data,'$.slug')=?)", one = [c.entity, c.now, d.id, data.slug]
      if (d.kind === 'article' && reviewed) { need((await c.db.one(`SELECT ${alone} ok`, ...one))!.ok, 'SLUG_TAKEN'); c.guard('SLUG_TAKEN', alone, ...one) }
      const rules = d.kind === 'filing' && reviewed ? once(c, data, d.id) : []; for (const r of rules) need((await c.db.one(`SELECT ${r.sql} ok`, ...r.args))!.ok, r.code)
      await impact(c, d, d.state, i.to, i.reason)
      c.revision = d.rev
      c.guard('STALE', 'EXISTS(SELECT 1 FROM doc WHERE id=? AND rev=? AND state=?)', d.id, d.rev, d.state)
      for (const r of rules) c.guard(r.code, r.sql, ...r.args)
      c.add(`UPDATE doc SET state=?,reviewer=?,updated=?${reviewed ? ',live_rev=rev' : ['suspended', 'retired', 'rejected'].includes(i.to) && !(i.to === 'rejected' && k.keepLive) ? ',live_rev=NULL' : ''} WHERE id=?`, i.to, reviewed ? c.actor.person : d.reviewer, c.now, d.id)
      if (d.kind === 'filing' && i.to === 'pending') c.add('INSERT INTO filing_packet(doc,entity,body,at) VALUES(?,?,?,?)', d.id, c.entity, JSON.stringify(await packet(c, data, { id: d.id, state: i.to })), c.now)
      c.add('INSERT INTO doc_rev(id,rev,state,data,person,note,at) VALUES(?,?,?,?,?,?,?)', d.id, d.rev, i.to, d.data, c.actor.person, i.reason, c.now)
      if (reviewed && d.subject && single(d.kind)) supersede(c, d)
      return { id: d.id, state: i.to }
    }
  },

  // With an id this saves the next version of an open order. Goods that already arrived stay received.
  'po.save': {
    roles: ['buyer'], input: { id: opt(id), rev: opt(int(1)), supplier: id, terms: opt(s(300), ''), reason: opt(s(), ''), lines: list(obj({ sku: id, ordered: int(1, 1000000), unit_cost: int(), min_units: opt(int(1, 1000000), 1), schedule: opt(list(obj({ day, units: int(1, 1000000) }), 24), []) }), 300, 1) },
    async run(c, i) {
      const d = await c.db.must('SUPPLIER', "SELECT * FROM doc WHERE id=? AND entity=? AND kind='supplier'", i.supplier, c.entity), live = d.state === 'approved' && d.expires > c.now
      // Once the approval has ended nothing more is ordered. An order on its way can still become smaller.
      if (!live) { const had = i.id ? new Map((await c.db.all('SELECT l.sku,l.ordered,l.unit_cost FROM po_line l JOIN po p ON p.id=l.po WHERE p.id=? AND p.entity=?', i.id, c.entity)).map(l => [l.sku, l])) : null; need(had && i.lines.every((l: Row) => l.ordered <= (had.get(l.sku)?.ordered ?? 0) && l.unit_cost <= had.get(l.sku)!.unit_cost), 'SUPPLIER_LAPSED') }
      need(JSON.parse(d.data).markets.includes(c.actor.market), 'SUPPLIER_TERRITORY')
      const skus = i.lines.map((l: Row) => l.sku), lines = JSON.stringify(i.lines)
      need(new Set(skus).size === skus.length, 'DUPLICATE_LINE', 400)
      const known = (await c.db.one("SELECT count(*) n,COALESCE(sum(kind='kit'),0) kits,COALESCE(sum(state='retired'),0) gone FROM sku WHERE entity=? AND id IN (SELECT value FROM json_each(?))", c.entity, JSON.stringify(skus)))!; need(known.n === skus.length, 'SKU', 404); need(!known.kits, 'KIT_PACKED'); need(!known.gone, 'SKU_RETIRED')
      // Another brand needs its own approval, which the same company may hold. An order from before keeps such a line, or less of it.
      const foreign = await c.db.all(`SELECT k.id,COALESCE((SELECT l.ordered FROM po_line l WHERE l.po=?5 AND l.sku=k.id),0) had FROM json_each(?2) j CROSS JOIN sku k ON k.id=j.value AND k.entity=?1 JOIN scent z ON z.id=k.scent JOIN house h ON h.id=z.house WHERE h.kind='partner' AND h.id<>?3
        AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='supplier' AND d.subject=h.id AND d.state='approved' AND d.expires>?6 AND EXISTS(SELECT 1 FROM json_each(d.data,'$.markets') WHERE value=?7) AND lower(trim(json_extract(d.data,'$.legal_name')))=lower(trim(?4)))`, c.entity, JSON.stringify(skus), d.subject, JSON.parse(d.data).legal_name, i.id ?? '', c.now, c.actor.market)
      for (const f of foreign) need(i.lines.find((l: Row) => l.sku === f.id).ordered <= f.had, 'SUPPLIER_HOUSE', 409, { sku: f.id })
      for (const l of i.lines) {
        need(l.ordered >= l.min_units, 'BELOW_MINIMUM', 409, { sku: l.sku, min: l.min_units })
        need(!l.schedule.length || l.schedule.reduce((a: number, x: Row) => a + x.units, 0) === l.ordered, 'SCHEDULE', 409, { sku: l.sku })
      }
      const version = (po: string, rev: number, state: string) => c.add('INSERT INTO po_rev(po,rev,state,body,reason,person,at) VALUES(?,?,?,?,?,?,?)', po, rev, state, JSON.stringify({ terms: i.terms, lines: i.lines }), i.reason, c.actor.person, c.now)
      const FROM = "SELECT ?1,json_extract(value,'$.sku'),json_extract(value,'$.ordered'),json_extract(value,'$.unit_cost'),json_extract(value,'$.min_units'),json_extract(value,'$.schedule') FROM json_each(?2) WHERE 1"
      if (!i.id) {
        const p = newId('po'); c.number('PO'); c.object = p; c.revision = 1
        c.add("INSERT INTO po(id,entity,supplier,number,rev,state,currency,terms) VALUES(?,?,?,(SELECT 'PO-'||printf('%06d',n) FROM counter WHERE entity=? AND kind='PO'),1,'open',?,?)", p, c.entity, i.supplier, c.entity, c.actor.currency, i.terms)
        c.add('INSERT INTO po_line(po,sku,ordered,unit_cost,min_units,schedule) ' + FROM, p, lines); version(p, 1, 'open')
        return { id: p, rev: 1 }
      }
      const p = await c.db.must('PO', "SELECT * FROM po WHERE id=? AND entity=? AND state='open'", i.id, c.entity), was = await c.db.all('SELECT sku,received FROM po_line WHERE po=?', p.id)
      need(p.rev === i.rev, 'STALE'); need(p.supplier === i.supplier, 'SUPPLIER_CHANGED'); need(i.reason, 'REASON', 400)
      const got = new Map(was.map(l => [l.sku, l.received as number])), low = was.find(l => l.received > (i.lines.find((x: Row) => x.sku === l.sku)?.ordered ?? 0))
      need(!low, 'BELOW_RECEIVED', 409, { sku: low?.sku, received: low?.received })
      const state = i.lines.every((l: Row) => got.get(l.sku) === l.ordered) ? 'closed' : 'open'
      c.object = p.id; c.revision = p.rev + 1
      c.guard('STALE', "EXISTS(SELECT 1 FROM po WHERE id=?1 AND rev=?2 AND state='open') AND (SELECT sum(received) FROM po_line WHERE po=?1)=?3", p.id, p.rev, was.reduce((a, l) => a + l.received, 0))
      c.add("DELETE FROM po_line WHERE po=?1 AND sku NOT IN (SELECT json_extract(value,'$.sku') FROM json_each(?2))", p.id, lines)
      c.add('INSERT INTO po_line(po,sku,ordered,unit_cost,min_units,schedule) ' + FROM + ' ON CONFLICT(po,sku) DO UPDATE SET ordered=excluded.ordered,unit_cost=excluded.unit_cost,min_units=excluded.min_units,schedule=excluded.schedule', p.id, lines)
      c.add('UPDATE po SET rev=rev+1,terms=?,state=? WHERE id=?', i.terms, state, p.id); version(p.id, p.rev + 1, state)
      return { id: p.id, rev: p.rev + 1, state }
    }
  },
  // What the supplier will no longer send stops counting as incoming. What did arrive stays received.
  'po.close': {
    roles: ['buyer', 'manager'], input: { id, reason: s() },
    async run(c, i) {
      const p = await c.db.must('PO', "SELECT p.id,sum(l.received) got,sum(l.ordered-l.received) short FROM po p JOIN po_line l ON l.po=p.id WHERE p.id=? AND p.entity=? AND p.state='open' GROUP BY p.id", i.id, c.entity), state = p.got ? 'closed' : 'cancelled'
      c.object = p.id; c.guard('PO', "EXISTS(SELECT 1 FROM po WHERE id=? AND state='open') AND (SELECT sum(received) FROM po_line WHERE po=?)=?", p.id, p.id, p.got)
      c.add('UPDATE po SET state=?,rev=rev+1 WHERE id=?', state, p.id)
      c.add("INSERT INTO po_rev(po,rev,state,body,reason,person,at) SELECT p.id,p.rev,p.state,COALESCE((SELECT body FROM po_rev r WHERE r.po=p.id ORDER BY r.rev DESC LIMIT 1),'{}'),?,?,? FROM po p WHERE p.id=?", i.reason, c.actor.person, c.now, p.id); return { id: p.id, state, short: p.short }
    }
  },
  // The supplier sends the rest after all. The goods and the bill belong to this order, so it waits for them again.
  'po.reopen': {
    roles: ['buyer', 'manager'], input: { id, reason: s() },
    async run(c, i) {
      const p = await c.db.must('PO', "SELECT p.id,p.rev,d.state='approved' AND d.expires>? live,EXISTS(SELECT 1 FROM po_line l WHERE l.po=p.id AND l.received<l.ordered) short,EXISTS(SELECT 1 FROM po_line l JOIN sku k ON k.id=l.sku WHERE l.po=p.id AND l.received<l.ordered AND k.state<>'active') gone FROM po p JOIN doc d ON d.id=p.supplier WHERE p.id=? AND p.entity=? AND p.state<>'open'", c.now, i.id, c.entity)
      need(p.short, 'PO_FULL'); need(p.live, 'SUPPLIER_LAPSED'); need(!p.gone, 'SKU_RETIRED'); c.object = p.id; c.revision = p.rev + 1
      c.guard('PO', "EXISTS(SELECT 1 FROM po WHERE id=? AND rev=? AND state<>'open')", p.id, p.rev).add("UPDATE po SET state='open',rev=rev+1 WHERE id=?", p.id)
      c.add("INSERT INTO po_rev(po,rev,state,body,reason,person,at) SELECT p.id,p.rev,p.state,COALESCE((SELECT body FROM po_rev r WHERE r.po=p.id ORDER BY r.rev DESC LIMIT 1),'{}'),?,?,? FROM po p WHERE p.id=?", i.reason, c.actor.person, c.now, p.id); return { id: p.id, rev: p.rev + 1 }
    }
  },
  // A credit note is a bill with a minus: it lowers a payment to the same supplier, or the supplier pays it back.
  'po.invoice': {
    roles: ['finance', 'buyer'], wide: true, input: { po: id, number: s(64), amount: int(1), due: opt(day), credit: opt(bool, false) },
    async run(c, i) {
      const p = await c.db.must('PO', 'SELECT * FROM po WHERE id=? AND entity=?', i.po, c.entity)
      // "INV-7" and "inv - 7" are one paper. Dashes count, because 1-11 and 11-1 are two.
      const same = "EXISTS(SELECT 1 FROM supplier_invoice WHERE entity=? AND supplier=? AND upper(replace(number,' ',''))=upper(replace(?,' ','')))"
      if ((await c.db.one(`SELECT ${same} ok`, c.entity, p.supplier, i.number))!.ok) { await openIssue(c, 'Duplicate supplier invoice ' + i.number, `invoice:${p.supplier}:${i.number}`); return { duplicate: true } }
      if (i.credit) c.guard('CREDIT_OVER', 'COALESCE((SELECT sum(amount) FROM supplier_invoice WHERE entity=? AND po=?),0)>=?', c.entity, p.id, i.amount)
      const n = newId('si'); c.object = n; c.guard('BILL_TWICE', 'NOT ' + same, c.entity, p.supplier, i.number); c.add('INSERT INTO supplier_invoice(id,entity,supplier,number,po,amount,due,at) VALUES(?,?,?,?,?,?,?,?)', n, c.entity, p.supplier, i.number, i.po, i.credit ? -i.amount : i.amount, i.credit ? null : i.due ?? null, c.now); billed(c, p.id); return { id: n, duplicate: false }
    }
  },
  // A bill typed wrongly is put right until it is paid. An amount of 0 withdraws it, and its number stays taken.
  'po.invoice_fix': {
    roles: ['finance'], wide: true, input: { id, amount: int(), due: opt(day), was: opt(int()), reason: s() },
    async run(c, i) {
      const b = await c.db.must('BILL', 'SELECT id,po,amount,paid FROM supplier_invoice WHERE id=? AND entity=?', i.id, c.entity); need(!b.paid, 'BILL_PAID'); c.object = b.id
      c.guard('BILL_PAID', 'EXISTS(SELECT 1 FROM supplier_invoice WHERE id=? AND paid IS NULL)', b.id); const credit = b.amount < 0
      // A part may be paid while the form is open. What was typed then no longer fits what is left.
      need(i.was == null || i.was === Math.abs(b.amount), 'STALE', 409); c.guard('STALE', 'EXISTS(SELECT 1 FROM supplier_invoice WHERE id=? AND amount=?)', b.id, b.amount)
      // The credit notes of an order never come to more than its bills, whichever of the two is changed.
      if (credit || i.amount < b.amount) c.guard('CREDIT_OVER', 'COALESCE((SELECT sum(amount) FROM supplier_invoice WHERE entity=? AND po=? AND id<>?),0)>=?', c.entity, b.po, b.id, credit ? i.amount : -i.amount)
      c.add('UPDATE supplier_invoice SET amount=?,due=? WHERE id=?', credit ? -i.amount : i.amount, credit ? null : i.due ?? null, b.id); billed(c, b.po)
    }
  },
  'lot.receive': {
    roles: ['warehouse', 'manager'], place: i => i.location,
    input: { location: id, sku: id, code: s(64), po: opt(id), ownership: oneOf('own', 'purchased', 'consignment'), supplier: opt(id), unit_cost: opt(int()), expiry: opt(day), good: int(0, 1000000), damaged: int(0, 1000000), note: opt(s(300), '') },
    async run(c, i) {
      const k = await skuOf(c, i.sku), total = i.good + i.damaged; need(total > 0, 'QUANTITY', 400); await c.location(i.location); need(k.state === 'active', 'SKU_RETIRED'); need(k.kind !== 'kit', 'KIT_PACKED'); need(!i.good || !past(c, i.expiry), 'LOT_EXPIRED')
      need((k.hk === 'own') === (i.ownership === 'own'), 'OWNERSHIP')
      let cost = i.unit_cost ?? 0, supplier = i.supplier ?? ''
      if (i.po) {
        const p = await c.db.must('PO', "SELECT p.*,l.unit_cost,l.ordered-l.received due FROM po p JOIN po_line l ON l.po=p.id WHERE p.id=? AND p.entity=? AND l.sku=? AND p.state='open'", i.po, c.entity, i.sku)
        cost = p.unit_cost; supplier = p.supplier
        need(total <= p.due, 'OVER_ORDER', 409, { sku: i.sku })
        c.guard('PO', "EXISTS(SELECT 1 FROM po WHERE id=? AND state='open')", i.po)
        c.guard('OVER_ORDER', 'EXISTS(SELECT 1 FROM po_line WHERE po=? AND sku=? AND ordered-received>=?)', i.po, i.sku, total)
        c.add('UPDATE po_line SET received=received+? WHERE po=? AND sku=?', total, i.po, i.sku)
        c.add("UPDATE po SET state='closed' WHERE id=?1 AND NOT EXISTS(SELECT 1 FROM po_line WHERE po=?1 AND received<ordered)", i.po)
      } else need(i.unit_cost !== undefined, 'COST', 400)
      if (i.ownership === 'consignment') need(supplier, 'SUPPLIER', 400)
      if (i.supplier && !i.po) await c.db.must('SUPPLIER', "SELECT 1 FROM doc WHERE id=?1 AND entity=?2 AND kind='supplier' UNION SELECT 1 FROM house WHERE id=?1 AND entity=?2", i.supplier, c.entity)
      // The terms in force on arrival stay with the lot, so a later agreement never changes goods already here.
      const terms = i.ownership === 'consignment' ? await agreed(c, supplier) : null, deal = terms ? JSON.parse(terms.data) : null
      const l = newId('lt'), repeat = await c.db.one('SELECT id FROM lot WHERE entity=? AND code=? AND supplier=?', c.entity, i.code, supplier)
      c.object = l
      c.add("INSERT INTO lot(id,entity,sku,code,supplier,ownership,unit_cost,expiry,received_at,po,state,terms,commission_bp,return_by) VALUES(?,?,?,?,?,?,?,?,?,?,'quarantine',?,?,?)", l, c.entity, i.sku, i.code, supplier, i.ownership, cost, i.expiry ? isoToMs(i.expiry) : null, c.now, i.po ?? null, terms ? `${terms.id}@${terms.rev}` : null, deal?.commission_basis === 'share' ? deal.commission_bp : null, deal ? c.now + deal.return_days * DAY : null)
      if (i.po) billed(c, i.po)
      if (i.ownership === 'consignment' && !deal) await openIssue(c, 'Consignment received without approved terms', 'terms:' + supplier)
      if (i.good) move(c, l, i.good, null, [i.location, 'quarantine'], 'receive', l)
      if (i.damaged) move(c, l, i.damaged, null, [i.location, 'damaged'], 'receive', l)
      if (i.ownership !== 'consignment') post(c, await c.day(i.location), 'receive:' + l, 'Stock received', [['inventory', cost * total], ['payable:supplier', -cost * total]])
      // A reused supplier code is reviewed. Two lots are never merged.
      if (repeat) await openIssue(c, 'Supplier lot code used again: ' + i.code, 'lotcode:' + l)
      return { id: l, review: !!repeat }
    }
  },
  // A whole delivery on one order, from the supplier's packing list. Each line becomes a lot of its own, with the same bookings as lot.receive.
  'lot.load': {
    roles: ['warehouse', 'manager'], place: i => i.location,
    input: { location: id, po: id, ownership: opt(oneOf('purchased', 'consignment')), rows: list(obj({ sku: id, code: s(64), expiry: opt(day), good: int(0, 1000000), damaged: opt(int(0, 1000000), 0) }), 300, 1) },
    async run(c, i) {
      await c.location(i.location); const p = await c.db.must('PO', "SELECT id,supplier FROM po WHERE id=? AND entity=? AND state='open'", i.po, c.entity)
      const lines = new Map((await c.db.all('SELECT l.sku,l.unit_cost,l.ordered-l.received due,k.kind,h.kind hk FROM po_line l JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE l.po=?', p.id)).map(l => [l.sku as string, l])), sum = new Map<string, number>()
      need(new Set(i.rows.map((x: Row) => x.sku + ' ' + x.code)).size === i.rows.length, 'TWICE')
      for (const x of i.rows) { need(lines.has(x.sku), 'PO', 409, { sku: x.sku }); need(x.good + x.damaged > 0, 'QUANTITY', 400); need(lines.get(x.sku)!.kind !== 'kit', 'KIT_PACKED'); need(!x.good || !past(c, x.expiry), 'LOT_EXPIRED'); sum.set(x.sku, (sum.get(x.sku) ?? 0) + x.good + x.damaged) }
      for (const [sku, n] of sum) need(n <= lines.get(sku)!.due, 'OVER_ORDER', 409, { sku })
      need(i.ownership || i.rows.every((x: Row) => lines.get(x.sku)!.hk === 'own'), 'OWNERSHIP')
      const lots = i.rows.map((x: Row) => { const l = lines.get(x.sku)!, total = x.good + x.damaged; return { ...x, id: newId('lt'), journal: newId('j'), own: l.hk === 'own' ? 'own' : i.ownership, cost: l.unit_cost, worth: l.unit_cost * total, expiry: x.expiry ? isoToMs(x.expiry) : null } }), body = JSON.stringify(lots), lent = lots.some((x: Row) => x.own === 'consignment')
      need(lots.every((x: Row) => Number.isSafeInteger(x.worth)), 'QUANTITY', 400)
      const terms = lent ? await agreed(c, p.supplier) : null, deal = terms ? JSON.parse(terms.data) : null
      const again = await c.db.all("SELECT DISTINCT code FROM lot WHERE entity=?1 AND supplier=?2 AND code IN (SELECT json_extract(value,'$.code') FROM json_each(?3)) LIMIT 300", c.entity, p.supplier, body), j = (k: string) => `json_extract(x.value,'$.${k}')`
      c.object = p.id; c.guard('PO', "EXISTS(SELECT 1 FROM po WHERE id=? AND state='open')", p.id)
      c.guard('OVER_ORDER', "NOT EXISTS(SELECT 1 FROM json_each(?2) x JOIN po_line l ON l.po=?1 AND l.sku=json_extract(x.value,'$[0]') WHERE l.received+json_extract(x.value,'$[1]')>l.ordered)", p.id, JSON.stringify([...sum]))
      c.add("UPDATE po_line SET received=received+(SELECT json_extract(x.value,'$[1]') FROM json_each(?2) x WHERE json_extract(x.value,'$[0]')=po_line.sku) WHERE po=?1 AND sku IN (SELECT json_extract(value,'$[0]') FROM json_each(?2))", p.id, JSON.stringify([...sum]))
      c.add("UPDATE po SET state='closed' WHERE id=?1 AND NOT EXISTS(SELECT 1 FROM po_line WHERE po=?1 AND received<ordered)", p.id)
      c.add(`INSERT INTO lot(id,entity,sku,code,supplier,ownership,unit_cost,expiry,received_at,po,state,terms,commission_bp,return_by) SELECT ${j('id')},?1,${j('sku')},${j('code')},?2,${j('own')},${j('cost')},${j('expiry')},CAST(?3 AS INTEGER),?4,'quarantine',CASE WHEN ${j('own')}='consignment' THEN ?5 END,CASE WHEN ${j('own')}='consignment' THEN CAST(?6 AS INTEGER) END,CASE WHEN ${j('own')}='consignment' THEN CAST(?7 AS INTEGER) END FROM json_each(?8) x`, c.entity, p.supplier, c.now, p.id, terms ? `${terms.id}@${terms.rev}` : null, deal?.commission_basis === 'share' ? deal.commission_bp : null, deal ? c.now + deal.return_days * DAY : null, body); billed(c, p.id)
      for (const [part, bucket] of [['good', 'quarantine'], ['damaged', 'damaged']]) c.add(`INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT ?1,${j('id')},${j(part)},NULL,NULL,?2,?3,'receive',${j('id')},?4,CAST(?5 AS INTEGER) FROM json_each(?6) x WHERE ${j(part)}>0`, c.entity, i.location, bucket, c.actor.person, c.now, body)
      const booked = `FROM json_each(?1) x WHERE ${j('own')}<>'consignment' AND ${j('worth')}>0`
      c.add(`INSERT INTO journal(id,entity,day,ref,memo,at) SELECT ${j('journal')},?2,?3,'receive:'||${j('id')},'Stock received',CAST(?4 AS INTEGER) ${booked}`, body, c.entity, await c.day(i.location), c.now)
      for (const [n, account, sign] of [[1, 'inventory', ''], [2, 'payable:supplier', '-']]) c.add(`INSERT INTO journal_line(journal,n,account,amount,currency) SELECT ${j('journal')},${n},'${account}',${sign}${j('worth')},?2 ${booked}`, body, c.actor.currency)
      if (lent && !deal) await openIssue(c, 'Consignment received without approved terms', 'terms:' + p.supplier)
      if (again.length) await openIssue(c, 'Supplier lot code used again: ' + again.slice(0, 5).map(x => x.code).join(', '), 'lotcode:' + lots[0].id)
      return { lots: lots.length, units: [...sum.values()].reduce((a, n) => a + n, 0), review: again.map(x => x.code) }
    }
  },
  'lot.correct': {
    // A code or date typed wrong on receipt. Before the release safety still compares the lot with its file. Afterwards safety agrees to the change itself.
    roles: ['warehouse', 'manager', 'safety'], input: { id, code: opt(s(64)), expiry: opt(day), reason: s() },
    dual: async (c, i) => (await lotOf(c, i.id)).state === 'quarantine' ? null : ['safety'],
    async run(c, i) {
      const l = await lotOf(c, i.id), code = i.code ?? l.code, expiry = i.expiry ? isoToMs(i.expiry) : l.expiry; need(['quarantine', 'held', 'released'].includes(l.state), 'LOT_STATE'); need(code !== l.code || expiry !== l.expiry, 'SAME_FACTS')
      c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev); c.revision = l.rev + 1; c.detail = { was: { code: l.code, expiry: l.expiry } }
      // A set ends with the first of its vials.
      if (expiry !== l.expiry) c.guard('PART_EXPIRY', 'NOT EXISTS(SELECT 1 FROM lot_component x JOIN lot p ON p.id=x.child WHERE x.parent=? AND p.expiry<?)', l.id, expiry)
      c.add('UPDATE lot SET code=?,expiry=?,rev=rev+1 WHERE id=?', code, expiry, l.id)
      if (expiry && expiry !== l.expiry) c.add(`UPDATE lot SET expiry=CAST(?2 AS INTEGER),rev=rev+1 WHERE entity=?3 AND id IN (${SETS}) AND (expiry IS NULL OR expiry>?2)`, l.id, expiry, c.entity)
      if (code !== l.code && await c.db.one('SELECT 1 FROM lot WHERE entity=? AND code=? AND supplier=? AND id<>?', c.entity, code, l.supplier, l.id)) await openIssue(c, 'Supplier lot code used again: ' + code, 'lotcode:' + l.id)
    }
  },
  'lot.miscount': {
    // More was typed on receipt than came. The units never existed, so the order, the stock value and the debt go back, and nothing is written off.
    roles: ['warehouse', 'manager'], place: i => i.location, dual: () => ['manager', 'finance'], input: { id, location: id, from: oneOf('quarantine', 'damaged'), qty: int(1, 1000000), reason: s() },
    async run(c, i) {
      const l = await lotOf(c, i.id), k = await skuOf(c, l.sku); need(k.kind !== 'kit', 'KIND'); need(l.state === 'quarantine', 'LOT_STATE'); await c.location(i.location)
      c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev); c.revision = l.rev + 1
      move(c, l.id, i.qty, [i.location, i.from], [i.location, 'disposed'], 'miscount', 'miscount:' + l.id)
      if (l.po) {
        // Only an order that this receipt completed opens again.
        c.add("UPDATE po SET state='open' WHERE id=?1 AND state='closed' AND NOT EXISTS(SELECT 1 FROM po_line WHERE po=?1 AND received<ordered)", l.po)
        c.add('UPDATE po_line SET received=received-? WHERE po=? AND sku=?', i.qty, l.po, l.sku)
      }
      if (l.ownership !== 'consignment') {
        // Stock from before the first day was never owed to anyone.
        const owed = await c.db.one("SELECT 1 FROM journal WHERE entity=?1 AND ref='receive:'||?2", c.entity, l.id), worth = l.unit_cost * i.qty
        post(c, await c.day(i.location), `miscount:${l.id}:${l.rev}`, 'Receipt corrected', [[owed ? 'payable:supplier' : 'opening_balance', worth], ['inventory', -worth]])
      }
      c.add("UPDATE lot SET rev=rev+1,state=CASE WHEN EXISTS(SELECT 1 FROM stock WHERE entity=?2 AND lot=?1 AND qty>0 AND bucket<>'disposed') THEN state ELSE 'rejected' END WHERE id=?1", l.id, c.entity)
      // With nothing left the lot is over, and its page says who found that out.
      c.add(`UPDATE lot SET ${WHO} WHERE id=? AND state='rejected'`, ...stopped(c, i.reason), l.id)
    }
  },
  'lot.cost': {
    // Only while every unit received is still here. What has left was already booked at the old cost.
    roles: ['finance', 'buyer'], wide: true, dual: () => ['finance', 'owner'], input: { id, unit_cost: int(), reason: s() },
    async run(c, i) {
      const l = await lotOf(c, i.id); need(l.unit_cost !== i.unit_cost, 'SAME_FACTS'); need(l.ownership !== 'consignment', 'COST_FIXED')
      const from = await c.db.must('COST_FIXED', "SELECT to_loc FROM movement WHERE entity=? AND lot=? AND reason='receive' ORDER BY seq LIMIT 1", c.entity, l.id), n = (await c.db.one("SELECT sum(qty) n FROM stock WHERE entity=? AND lot=? AND bucket IN ('available','reserved','picked','transit','quarantine','damaged','exception','recall')", c.entity, l.id))?.n ?? 0
      c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev); c.revision = l.rev + 1; c.detail = { was: { unit_cost: l.unit_cost } }
      c.guard('COST_FIXED', "EXISTS(SELECT 1 FROM journal WHERE entity=?1 AND ref='receive:'||?2) AND NOT EXISTS(SELECT 1 FROM stock WHERE entity=?1 AND lot=?2 AND qty>CASE bucket WHEN 'disposed' THEN COALESCE((SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=?1 AND m.ref='miscount:'||?2),0) ELSE 0 END AND bucket NOT IN ('available','reserved','picked','transit','quarantine','damaged','exception','recall')) AND NOT EXISTS(SELECT 1 FROM rma WHERE entity=?1 AND lot=?2)", c.entity, l.id)
      c.guard('COST_FIXED', "COALESCE((SELECT sum(qty) FROM stock WHERE entity=? AND lot=? AND qty>0 AND bucket<>'disposed'),0)=?", c.entity, l.id, n)
      const more = (i.unit_cost - l.unit_cost) * n; post(c, await c.day(from.to_loc), `cost:${l.id}:${l.rev}`, 'Lot cost corrected', [['inventory', more], ['payable:supplier', -more]])
      c.add('UPDATE lot SET unit_cost=?,rev=rev+1 WHERE id=?', i.unit_cost, l.id)
    }
  },
  // Goods that came before their terms were approved get them later. Units sold until then stay owed as they were booked.
  'lot.terms': {
    roles: ['buyer', 'finance'], wide: true, input: { id },
    async run(c, i) {
      const l = await lotOf(c, i.id); need(l.ownership === 'consignment' && !l.terms, 'TERMS_FIXED'); const d = await agreed(c, l.supplier); if (!d) throw new Fail('TERMS_NONE')
      const deal = JSON.parse(d.data); c.object = l.id; c.revision = l.rev + 1; c.guard('TERMS_FIXED', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=? AND terms IS NULL)', l.id, l.rev)
      c.add('UPDATE lot SET terms=?,commission_bp=?,return_by=received_at+CAST(? AS INTEGER),rev=rev+1 WHERE id=?', `${d.id}@${d.rev}`, deal.commission_basis === 'share' ? deal.commission_bp : null, deal.return_days * DAY, l.id)
    }
  },
  'lot.release': {
    roles: ['safety'], input: { id, reason: s() },
    async run(c, i) {
      const l = await lotOf(c, i.id); need(['quarantine', 'held'].includes(l.state), 'LOT_STATE'); c.revision = l.rev + 1
      const file = "EXISTS(SELECT 1 FROM doc WHERE entity=? AND subject=? AND kind=? AND state='approved')"
      c.guard('DOSSIER_INCOMPLETE', file, c.entity, l.id, l.ownership === 'own' ? 'lotfile' : 'authenticity')
      c.guard('QUALITY_FAILED', `NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=? AND d.subject=? AND ${fails})`, c.entity, l.id)
      c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev)
      c.guard('PART_HELD', "NOT EXISTS(SELECT 1 FROM lot_component x JOIN lot p ON p.id=x.child WHERE x.parent=? AND p.state<>'released')", l.id)
      c.guard('RECEIVED_BY_REVIEWER', "NOT EXISTS(SELECT 1 FROM movement WHERE entity=? AND lot=? AND reason='receive' AND person=?)", c.entity, l.id, c.actor.person)
      c.add("UPDATE lot SET state='released',rev=rev+1 WHERE id=?", l.id)
      // Customer returns stay in quarantine until each one is inspected and closed.
      c.add("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT entity,lot,n,location,'quarantine',location,'available','release',lot,?,? FROM (SELECT s.entity,s.lot,s.location,s.qty-COALESCE((SELECT sum(r.qty) FROM rma r WHERE r.entity=s.entity AND r.lot=s.lot AND r.state='received' AND EXISTS(SELECT 1 FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' AND m.to_loc=s.location)),0) n FROM stock s WHERE s.entity=? AND s.lot=? AND s.bucket='quarantine') WHERE n>0", c.actor.person, c.now, c.entity, l.id)
    }
  },
  // One supplier paper often covers a whole delivery. Each lot still gets a record of its own, so that one of them can be stopped alone later.
  'lots.vouch': {
    roles: ['warehouse', 'buyer'], input: { lots: list(id, 100, 1), data: v => v },
    async run(c, i) {
      const k = kinds.authenticity, data = obj(k.fields)(i.data, 'data'), ids = JSON.stringify(i.lots); need(new Set(i.lots).size === i.lots.length, 'TWICE')
      const ok = "(SELECT count(*) FROM json_each(?2) x JOIN lot l ON l.id=x.value WHERE l.entity=?1 AND l.state='quarantine' AND l.ownership<>'own' AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=l.entity AND d.subject=l.id AND d.kind='authenticity' AND d.state IN ('draft','review','approved','suspended')))=?3"
      need((await c.db.one(`SELECT ${ok} ok`, c.entity, ids, i.lots.length))!.ok, 'LOTS_CHANGED'); c.guard('LOTS_CHANGED', ok, c.entity, ids, i.lots.length)
      const rows = JSON.stringify(i.lots.map((l: string) => [newId('dc'), l])), body = JSON.stringify(data); c.object = i.lots[0]
      c.add("INSERT INTO doc(id,entity,kind,subject,state,rev,live_rev,data,expires,editor,reviewer,updated) SELECT json_extract(value,'$[0]'),?1,'authenticity',json_extract(value,'$[1]'),'review',1,NULL,?2,NULL,?3,NULL,CAST(?4 AS INTEGER) FROM json_each(?5)", c.entity, body, c.actor.person, c.now, rows)
      for (const [state, note] of [['draft', 'created'], ['review', 'one paper for the delivery']]) c.add("INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT json_extract(value,'$[0]'),1,?1,?2,?3,?4,CAST(?5 AS INTEGER) FROM json_each(?6)", state, body, c.actor.person, note, c.now, rows)
      return { lots: i.lots.length }
    }
  },
  // The second person reads that paper once. It is approved only for lots whose record says exactly the same, and every check of a single release still holds.
  'lots.clear': {
    roles: ['safety'], input: { lots: list(obj({ id, rev: int(), doc: id, doc_rev: int() }), 100, 1), reason: s() },
    async run(c, i) {
      const body = JSON.stringify(i.lots), k = kinds.authenticity; need(new Set(i.lots.map((l: Row) => l.id)).size === i.lots.length, 'TWICE')
      const from = "FROM json_each(?2) x JOIN lot l ON l.id=json_extract(x.value,'$.id') AND l.entity=?1 AND l.state='quarantine' AND l.ownership<>'own' AND l.rev=json_extract(x.value,'$.rev') JOIN doc d ON d.id=json_extract(x.value,'$.doc') AND d.entity=l.entity AND d.subject=l.id AND d.kind='authenticity' AND d.state='review' AND d.rev=json_extract(x.value,'$.doc_rev')"
      const docs = await c.db.all(`SELECT d.id,d.data,d.editor ${from}`, c.entity, body); need(docs.length === i.lots.length, 'LOTS_CHANGED'); need(docs.every(d => d.data === docs[0].data), 'PAPERS_DIFFER'); need(docs.every(d => d.editor !== c.actor.person), 'SELF_APPROVAL', 403)
      const p = k.check?.(JSON.parse(docs[0].data), 'approved'); need(!p, p!); c.object = i.lots[0].id
      c.guard('LOTS_CHANGED', `(SELECT count(*) ${from})=?3`, c.entity, body, i.lots.length)
      c.guard('RECEIVED_BY_REVIEWER', "NOT EXISTS(SELECT 1 FROM json_each(?2) x JOIN movement m ON m.entity=?1 AND m.lot=json_extract(x.value,'$.id') WHERE m.reason='receive' AND m.person=?3)", c.entity, body, c.actor.person)
      c.guard('QUALITY_FAILED', `NOT EXISTS(SELECT 1 FROM json_each(?2) x JOIN doc d ON d.entity=?1 AND d.subject=json_extract(x.value,'$.id') WHERE ${fails})`, c.entity, body)
      const mine = "id IN (SELECT json_extract(value,'$.doc') FROM json_each(?1))"
      c.add(`UPDATE doc SET state='approved',reviewer=?2,updated=CAST(?3 AS INTEGER),live_rev=rev WHERE ${mine}`, body, c.actor.person, c.now)
      c.add(`INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT id,rev,'approved',data,?2,?3,CAST(?4 AS INTEGER) FROM doc WHERE ${mine}`, body, c.actor.person, i.reason, c.now)
      // Whatever was approved for one of these lots before gives way to the record read now.
      const old = "FROM json_each(?1) x JOIN doc o ON o.entity=?2 AND o.subject=json_extract(x.value,'$.id') AND o.kind='authenticity' AND o.state='approved' AND o.id<>json_extract(x.value,'$.doc')"
      c.add(`INSERT INTO doc_rev(id,rev,state,data,person,note,at) SELECT o.id,o.rev,'retired',o.data,?3,'replaced by '||json_extract(x.value,'$.doc'),CAST(?4 AS INTEGER) ${old}`, body, c.entity, c.actor.person, c.now)
      c.add(`UPDATE doc SET state='retired',live_rev=NULL,updated=CAST(?3 AS INTEGER) WHERE id IN (SELECT o.id ${old})`, body, c.entity, c.now)
      const lots = "(SELECT json_extract(value,'$.id') FROM json_each(?1))"
      c.add(`UPDATE lot SET state='released',rev=rev+1 WHERE id IN ${lots}`, body)
      c.add(`INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT entity,lot,n,location,'quarantine',location,'available','release',lot,?2,CAST(?3 AS INTEGER) FROM (SELECT s.entity,s.lot,s.location,s.qty-COALESCE((SELECT sum(r.qty) FROM rma r WHERE r.entity=s.entity AND r.lot=s.lot AND r.state='received' AND EXISTS(SELECT 1 FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' AND m.to_loc=s.location)),0) n FROM stock s WHERE s.entity=?4 AND s.lot IN ${lots} AND s.bucket='quarantine') WHERE n>0`, body, c.actor.person, c.now, c.entity)
      return { lots: i.lots.length }
    }
  },
  'lot.hold': { roles: ['safety', 'warehouse', 'manager'], input: { id, reason: s() }, async run(c, i) { const l = await lotOf(c, i.id); need(l.state === 'released' || l.state === 'quarantine', 'LOT_STATE'); c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev); if (l.state === 'released') stopLot(c, l.id, i.reason); else c.add(`UPDATE lot SET ${HELD} WHERE id=?`, ...stopped(c, i.reason), l.id) } },
  'lot.reject': { roles: ['safety', 'buyer'], input: { id, reason: s() }, async run(c, i) { const l = await lotOf(c, i.id); need(['quarantine', 'held'].includes(l.state), 'LOT_STATE'); c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev); c.add(`UPDATE lot SET state='rejected',rev=rev+1,${WHO} WHERE id=?`, ...stopped(c, i.reason), l.id) } },
  // The wrong lot was rejected. It goes on hold, so nothing sells before the release with all its checks.
  'lot.reopen': {
    roles: ['safety'], input: { id, reason: s() },
    async run(c, i) {
      const l = await lotOf(c, i.id), left = "EXISTS(SELECT 1 FROM stock WHERE entity=? AND lot=? AND qty>0 AND bucket IN ('quarantine','damaged','exception'))"; need(l.state === 'rejected', 'LOT_STATE'); need((await c.db.one(`SELECT ${left} ok`, c.entity, l.id))!.ok, 'LOT_GONE')
      c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev).guard('LOT_GONE', left, c.entity, l.id); c.revision = l.rev + 1
      c.add(`UPDATE lot SET ${HELD} WHERE id=?`, ...stopped(c, i.reason), l.id)
    }
  },
  'stock.move': {
    roles: ['warehouse', 'manager'], place: i => i.location, input: { lot: id, location: id, from: oneOf('available', 'quarantine', 'damaged', 'exception', 'recall'), to: oneOf('available', 'quarantine', 'damaged', 'disposed', 'supplier_return'), qty: int(1), reason: s() },
    // Recalled units leave only with a second signature from safety, and never back towards the shelf. Missing units that turn up, and units set aside that turn out fine, go on sale again once a second person has seen them.
    dual: (c, i) => i.from === 'recall' ? ['safety'] : i.to !== 'available' ? null : i.from === 'exception' ? ['manager', 'finance'] : i.from === 'quarantine' ? ['safety', 'manager'] : null,
    async run(c, i) {
      need(i.from !== i.to, 'SAME_BUCKET', 400); need(i.to !== 'available' || ['exception', 'quarantine'].includes(i.from), 'INPUT', 400, { field: 'to' }); need(i.from !== 'recall' || ['disposed', 'supplier_return'].includes(i.to), 'RECALLED')
      const l = await lotOf(c, i.lot); if (i.to === 'available') c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id); need(i.to !== 'supplier_return' || l.ownership !== 'own' || l.po, 'OWNERSHIP'); if (i.to === 'supplier_return') returnable(c, l); move(c, i.lot, i.qty, [i.location, i.from], [i.location, i.to], i.reason, i.lot); keepSpoken(c, l.id, i.location, i.from); if (i.from === 'available') cutShares(c, ofLot, l.id)
      if (['disposed', 'supplier_return'].includes(i.to) && l.ownership !== 'consignment') post(c, await c.day(i.location), 'dispose:' + newId('x'), 'Stock ' + i.to, [[i.to === 'disposed' ? 'write_off' : 'payable:supplier', l.unit_cost * i.qty], ['inventory', -l.unit_cost * i.qty]])
    }
  },
  'transfer.send': {
    roles: ['warehouse', 'manager'], place: i => i.from, input: { lot: id, from: id, to: id, qty: int(1) },
    async run(c, i) {
      const l = await lotOf(c, i.lot); need(i.from !== i.to, 'SAME_LOCATION', 400); await c.location(i.from); const to = await c.location(i.to)
      if (to.kind === 'store') await c.db.must('SOURCE_NOT_APPROVED', 'SELECT 1 FROM store_source WHERE entity=? AND store=? AND warehouse=?', c.entity, i.to, i.from)
      const t = newId('tr'); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id)
      move(c, l.id, i.qty, [i.from, 'available'], [i.to, 'transit'], 'transfer', t); keepPromised(c, l.sku, i.from); c.add("INSERT INTO transfer(id,entity,lot,from_loc,to_loc,sent,received,state,sent_at) VALUES(?,?,?,?,?,?,NULL,'sent',?)", t, c.entity, l.id, i.from, i.to, i.qty, c.now); return { id: t }
    }
  },
  // One shipment with many products. Each lot travels as a transfer of its own, so a short or a wrong one is settled alone.
  'transfer.load': {
    roles: ['warehouse', 'manager'], place: i => i.from, input: { from: id, to: id, rows: list(obj({ lot: id, qty: int(1, 1000000) }), 300, 1) },
    async run(c, i) {
      need(i.from !== i.to, 'SAME_LOCATION', 400); await c.location(i.from); const to = await c.location(i.to), n = i.rows.length
      if (to.kind === 'store') await c.db.must('SOURCE_NOT_APPROVED', 'SELECT 1 FROM store_source WHERE entity=? AND store=? AND warehouse=?', c.entity, i.to, i.from)
      need(new Set(i.rows.map((x: Row) => x.lot)).size === n, 'TWICE'); const body = JSON.stringify(i.rows.map((x: Row) => ({ ...x, id: newId('tr') }))), j = (k: string) => `json_extract(x.value,'$.${k}')`
      const ours = `(SELECT count(*) FROM json_each(?2) x JOIN lot l ON l.id=${j('lot')} WHERE l.entity=?1`; need((await c.db.one(`SELECT ${ours})=?3 ok`, c.entity, body, n))!.ok, 'LOT', 404)
      c.object = i.to; c.guard('LOT_HELD', `${ours} AND l.state='released')=?3`, c.entity, body, n)
      c.add(`INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT ?1,${j('lot')},${j('qty')},?2,'available',?3,'transit','transfer',${j('id')},?4,CAST(?5 AS INTEGER) FROM json_each(?6) x`, c.entity, i.from, i.to, c.actor.person, c.now, body)
      // What another channel can still sell from here stays here, as in keepPromised.
      c.guard('ALLOCATED', `NOT EXISTS(SELECT 1 FROM (SELECT DISTINCT l.sku FROM json_each(?3) x JOIN lot l ON l.id=${j('lot')}) k WHERE COALESCE((SELECT qty FROM free_stock WHERE entity=?1 AND location=?2 AND sku=k.sku),0)<COALESCE((SELECT sum(exposure) FROM allocation WHERE entity=?1 AND location=?2 AND sku=k.sku),0))`, c.entity, i.from, body)
      c.add(`INSERT INTO transfer(id,entity,lot,from_loc,to_loc,sent,received,state,sent_at) SELECT ${j('id')},?1,${j('lot')},?2,?3,${j('qty')},NULL,'sent',CAST(?5 AS INTEGER) FROM json_each(?4) x`, c.entity, i.from, i.to, body, c.now)
      return { lines: n, units: i.rows.reduce((a: number, x: Row) => a + x.qty, 0) }
    }
  },
  // Everything on the list arrived in full. A line that is short is received on its own.
  'transfer.take': {
    roles: ['warehouse', 'manager'], place: i => i.location, input: { location: id, ids: list(id, 300, 1) },
    async run(c, i) {
      const body = JSON.stringify(i.ids), n = i.ids.length, open = "(SELECT count(*) FROM json_each(?2) x JOIN transfer t ON t.id=x.value WHERE t.entity=?1 AND t.to_loc=?3 AND t.state='sent')=?4"
      need(new Set(i.ids).size === n, 'TWICE'); need((await c.db.one(`SELECT ${open} ok`, c.entity, body, i.location, n))!.ok, 'TRANSFER', 404)
      c.object = i.location; c.guard('TRANSFER', open, c.entity, body, i.location, n)
      c.add("INSERT INTO movement(entity,lot,qty,from_loc,from_bucket,to_loc,to_bucket,reason,ref,person,at) SELECT t.entity,t.lot,t.sent,t.to_loc,'transit',t.to_loc,CASE l.state WHEN 'released' THEN 'available' WHEN 'recalled' THEN 'recall' ELSE 'quarantine' END,'transfer',t.id,?1,CAST(?2 AS INTEGER) FROM json_each(?3) x JOIN transfer t ON t.id=x.value JOIN lot l ON l.id=t.lot", c.actor.person, c.now, body)
      c.add("UPDATE transfer SET received=sent,state='received' WHERE id IN (SELECT value FROM json_each(?))", body); return { lines: n }
    }
  },
  'transfer.cancel': {
    roles: ['warehouse', 'manager'], input: { id, reason: s() }, place: async (i, c) => (await c.db.one('SELECT from_loc FROM transfer WHERE id=? AND entity=?', i.id, c.entity))?.from_loc,
    // For a transfer that never left or went to the wrong store. The units go back where they came from, as far as the lot allows by now.
    async run(c, i) {
      const t = await c.db.must('TRANSFER', "SELECT * FROM transfer WHERE id=? AND entity=? AND state='sent'", i.id, c.entity), l = await lotOf(c, t.lot)
      c.guard('TRANSFER', "EXISTS(SELECT 1 FROM transfer WHERE id=? AND state='sent')", t.id).guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev)
      move(c, t.lot, t.sent, [t.to_loc, 'transit'], [t.from_loc, l.state === 'released' ? 'available' : l.state === 'recalled' ? 'recall' : 'quarantine'], 'transfer cancelled', t.id)
      c.add("UPDATE transfer SET received=0,state='received' WHERE id=?", t.id); return { back: t.sent }
    }
  },
  // `received` is everything that came, and `damaged` how many of those are broken.
  'transfer.receive': {
    roles: ['warehouse', 'manager'], input: { id, received: int(), damaged: opt(int(), 0) }, place: async (i, c) => (await c.db.one('SELECT to_loc FROM transfer WHERE id=? AND entity=?', i.id, c.entity))?.to_loc,
    async run(c, i) {
      const t = await c.db.must('TRANSFER', "SELECT * FROM transfer WHERE id=? AND entity=? AND state='sent'", i.id, c.entity); need(i.received <= t.sent, 'OVER_RECEIVED'); need(i.damaged <= i.received, 'QUANTITY')
      const l = await lotOf(c, t.lot), good = i.received - i.damaged, recalled = l.state === 'recalled'
      c.guard('TRANSFER', "EXISTS(SELECT 1 FROM transfer WHERE id=? AND state='sent')", t.id).guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev)
      if (good) move(c, t.lot, good, [t.to_loc, 'transit'], [t.to_loc, l.state === 'released' ? 'available' : recalled ? 'recall' : 'quarantine'], 'transfer', t.id)
      if (i.damaged) move(c, t.lot, i.damaged, [t.to_loc, 'transit'], [t.to_loc, recalled ? 'recall' : 'damaged'], 'transfer', t.id)
      if (i.received < t.sent) { move(c, t.lot, t.sent - i.received, [t.to_loc, 'transit'], [t.to_loc, 'exception'], 'transfer short', t.id); await openIssue(c, `Transfer short by ${t.sent - i.received}`, 'transfer:' + t.id) }
      c.add('UPDATE transfer SET received=?,state=? WHERE id=?', i.received, i.received < t.sent ? 'exception' : 'received', t.id)
      return { short: t.sent - i.received }
    }
  },
  'count.submit': {
    roles: ['warehouse', 'manager', 'cashier'], place: i => i.location, input: { location: id, lot: id, counted: int(0, 1000000) },
    // Blind: the counter gets no book figure back.
    async run(c, i) {
      // Only units for sale are counted. Those of a held or recalled lot stand in quarantine, and counting them would add them a second time.
      await lotOf(c, i.lot); const k = newId('ct'); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", i.lot)
      // A recount replaces the same person's waiting count, unless it only repeats the book figure: then the difference found first stays for the manager.
      // A colleague's count always stays. A matching count needs a decision only while another count of the lot waits.
      const book = "COALESCE((SELECT qty FROM stock WHERE entity=?2 AND lot=?4 AND location=?3 AND bucket='available'),0)"
      c.add(`UPDATE stock_count SET state='rejected' WHERE entity=?2 AND lot=?4 AND location=?3 AND person=?5 AND state='open' AND ?1<>${book}`, i.counted, c.entity, i.location, i.lot, c.actor.person)
      c.add(`INSERT INTO stock_count(id,entity,location,lot,counted,book,person,state,at) SELECT ?1,?2,?3,?4,?5,b.n,?6,CASE WHEN b.n=?5 AND NOT EXISTS(SELECT 1 FROM stock_count WHERE entity=?2 AND lot=?4 AND location=?3 AND state='open') THEN 'posted' ELSE 'open' END,?7 FROM (SELECT ${book} n) b`, k, c.entity, i.location, i.lot, i.counted, c.actor.person, c.now); return { id: k }
    }
  },
  'count.approve': {
    roles: ['manager', 'finance'], input: { id, accept: bool, reason: s() },
    async run(c, i) {
      const k = await c.db.must('COUNT', "SELECT * FROM stock_count WHERE id=? AND entity=? AND state='open'", i.id, c.entity); need(k.person !== c.actor.person, 'SELF_APPROVAL', 403); c.at(k.location, 'manager', 'finance')
      c.guard('COUNT', "EXISTS(SELECT 1 FROM stock_count WHERE id=? AND state='open')", k.id)
      if (!i.accept) { c.add("UPDATE stock_count SET state='rejected' WHERE id=?", k.id); return }
      const l = await lotOf(c, k.lot), diff = k.counted - k.book; c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id)
      c.guard('BOOK_MOVED', "COALESCE((SELECT qty FROM stock WHERE entity=? AND lot=? AND location=? AND bucket='available'),0)=?", c.entity, k.lot, k.location, k.book)
      // Units found again are first the ones that were missing here. Their value never left the books, so only what goes beyond them is new.
      const missing = diff > 0 ? (await c.db.one("SELECT qty FROM stock WHERE entity=? AND lot=? AND location=? AND bucket='exception'", c.entity, k.lot, k.location))?.qty ?? 0 : 0, back = Math.min(diff, missing), extra = diff - back
      if (back > 0) move(c, k.lot, back, [k.location, 'exception'], [k.location, 'available'], 'count', k.id)
      if (diff > 0 && extra > 0) move(c, k.lot, extra, null, [k.location, 'available'], 'count', k.id)
      // Missing units keep their value in the exception bucket. They are written off once, when someone disposes of the exception.
      if (diff < 0) { move(c, k.lot, -diff, [k.location, 'available'], [k.location, 'exception'], 'count', k.id); await openIssue(c, `Count short by ${-diff}`, 'count:' + k.id); cutShares(c, ofLot, k.lot) }
      if (diff > 0 && extra > 0 && l.ownership !== 'consignment') post(c, await c.day(k.location), 'count:' + k.id, 'Count variance', [['inventory', extra * l.unit_cost], ['write_off', -extra * l.unit_cost]])
      c.add("UPDATE stock_count SET state='posted' WHERE id=?", k.id); return { posted: diff }
    }
  },
  'recipe.save': {
    roles: ['studio', 'buyer'], input: { kit: id, components: list(obj({ sku: id, units: int(1, 50) }), 12, 1) },
    async run(c, i) {
      const k = await skuOf(c, i.kit); need(k.kind === 'kit', 'KIND')
      for (const x of i.components) { const y = await skuOf(c, x.sku); need(['vial', 'packaging'].includes(y.kind), 'COMPONENT_KIND') }
      const e = ((await c.db.one('SELECT max(edition) e FROM recipe WHERE entity=? AND kit=?', c.entity, i.kit))?.e ?? 0) + 1
      need(new Set(i.components.map((x: Row) => x.sku)).size === i.components.length, 'TWICE', 400)
      // Two people who save at once would otherwise fill one edition together.
      c.guard('STALE', 'NOT EXISTS(SELECT 1 FROM recipe WHERE entity=? AND kit=? AND edition>=?)', c.entity, i.kit, e)
      for (const x of i.components) c.add('INSERT INTO recipe(entity,kit,edition,component,units) VALUES(?,?,?,?,?)', c.entity, i.kit, e, x.sku, x.units)
      c.object = i.kit; c.revision = e; return { edition: e }
    }
  },
  'kit.assemble': {
    roles: ['warehouse', 'studio', 'manager'], place: i => i.location, input: { kit: id, location: id, units: int(1, 10000), code: s(64) },
    async run(c, i) {
      const r = await c.db.all('SELECT * FROM recipe WHERE entity=?1 AND kit=?2 AND edition=(SELECT max(edition) FROM recipe WHERE entity=?1 AND kit=?2)', c.entity, i.kit); need(r.length, 'RECIPE', 404)
      const l = newId('lt'); let cost = 0, expiry: number | null = null; const children = new Map<string, number>()
      const moves: (() => void)[] = []
      const pick = await lotPicker(c.db, c.entity, r.map(x => x.component), i.location, c.now, true), taken = r.map(x => ({ x, got: pick(x.component, x.units * i.units) }))
      const held = new Map((await c.db.all('SELECT id,unit_cost,expiry FROM lot WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(taken.flatMap(t => t.got.picks.map(p => p.lot))))).map(l => [l.id, l]))
      for (const { x, got } of taken) {
        need(!got.short, 'SHORT', 409, { sku: x.component, short: got.short })
        for (const p of got.picks) {
          const cl = held.get(p.lot)!; cost += cl.unit_cost * p.qty; if (cl.expiry) expiry = Math.min(expiry ?? cl.expiry, cl.expiry)
          children.set(p.lot, (children.get(p.lot) ?? 0) + p.qty)
          moves.push(() => { c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", p.lot); move(c, p.lot, p.qty, [i.location, 'available'], [i.location, 'consumed'], 'assemble', l) })
        }
      }
      const unit = Math.floor(cost / i.units), rest = cost - unit * i.units
      c.add("INSERT INTO lot(id,entity,sku,code,ownership,unit_cost,expiry,received_at,state) VALUES(?,?,?,?,'own',?,?,?,'quarantine')", l, c.entity, i.kit, i.code, unit, expiry, c.now)
      moves.forEach(f => f()); for (const x of r) keepPromised(c, x.component, i.location); move(c, l, i.units, null, [i.location, 'quarantine'], 'receive', l)
      for (const [child, n] of children) c.add('INSERT INTO lot_component(parent,child,units) VALUES(?,?,?)', l, child, n)
      post(c, await c.day(i.location), 'assemble:' + l, 'Assembly rounding', [['write_off', rest], ['inventory', -rest]])
      c.object = l; return { id: l }
    }
  },
  /** Takes sets apart, for example when a season is over or one was assembled by mistake. Their vials come back under the lots they came from. */
  'kit.split': {
    roles: ['warehouse', 'studio', 'manager'], place: i => i.location, input: { lot: id, location: id, units: int(1, 10000), reason: s() },
    async run(c, i) {
      const l = await lotOf(c, i.lot), k = await skuOf(c, l.sku); need(k.kind === 'kit', 'KIND'); need(['released', 'quarantine', 'held'].includes(l.state), 'LOT_STATE')
      const parts = await c.db.all("SELECT p.units,l.*,(SELECT count(*) FROM lot_component q JOIN lot x ON x.id=q.child WHERE q.parent=p.parent AND x.sku=l.sku) same FROM lot_component p JOIN lot l ON l.id=p.child WHERE p.parent=? ORDER BY l.id", l.id); need(parts.length, 'RECIPE', 404)
      const made = (await c.db.must('RECIPE', "SELECT qty,to_loc FROM movement WHERE entity=? AND lot=? AND reason='receive' AND ref=?", c.entity, l.id, l.id)), bucket = l.state === 'released' ? 'available' : 'quarantine'
      // With two lots of one vial in the batch nobody can tell which set holds which, so only the whole batch can go back.
      need(i.units <= made.qty, 'SHORT', 409, { sku: l.sku }); need(i.units === made.qty || parts.every(p => p.same === 1), 'SPLIT_MIXED')
      c.guard('SHORT', 'COALESCE((SELECT qty FROM stock WHERE entity=? AND lot=? AND location=? AND bucket=?),0)>=?', c.entity, l.id, i.location, bucket, i.units); c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', l.id, l.rev)
      const ref = newId('x'); let worth = 0; move(c, l.id, i.units, [i.location, bucket], [i.location, 'consumed'], 'split', ref); keepSpoken(c, l.id, i.location, bucket); if (bucket === 'available') keepPromised(c, k.id, i.location)
      for (const p of parts) {
        const n = p.units * i.units / made.qty; worth += n * p.unit_cost; c.guard('LOT_STATE', 'EXISTS(SELECT 1 FROM lot WHERE id=? AND rev=?)', p.id, p.rev)
        move(c, p.id, n, [made.to_loc, 'consumed'], [i.location, p.state === 'released' ? 'available' : p.state === 'recalled' ? 'recall' : 'quarantine'], 'split', ref)
      }
      const rest = worth - l.unit_cost * i.units; post(c, await c.day(i.location), 'split:' + ref, 'Sets taken apart', [['inventory', rest], ['write_off', -rest]])
      c.object = l.id; return { id: l.id, vials: parts.reduce((a, p) => a + p.units * i.units / made.qty, 0) }
    }
  },
  'sample.give': {
    roles: ['adviser', 'cashier', 'manager'], place: i => i.location, input: { location: id, sku: id, ref: id, subject: s(80), campaign: opt(s(80), ''), /** The number of the order that the sample goes with. A recall finds its buyer by it. */ order: opt(s(60)) },
    async run(c, i) {
      const k = await skuOf(c, i.sku); need(k.kind === 'vial', 'KIND')
      const o = i.order ? await c.db.must('ORDER', 'SELECT number,customer FROM orders WHERE entity=? AND number=?', c.entity, i.order.trim().toUpperCase()) : null, ref = o?.number ?? i.ref, subject = o?.customer ?? o?.number ?? i.subject
      const d = await c.day(i.location), cap = Number((await c.db.one("SELECT value FROM setting WHERE entity=? AND key='sample_daily_cap'", c.entity))?.value ?? 3)
      const got = await pickLots(c.db, c.entity, i.sku, i.location, 1, c.now); need(!got.short, 'SHORT')
      const l = await lotOf(c, got.picks[0].lot)
      c.guard('SAMPLE_CAP', '(SELECT count(*) FROM sample_event WHERE entity=? AND subject=? AND day=?)<?', c.entity, subject, d, cap)
      // One giveaway per consultation reference and vial, however often the form is sent.
      c.add('INSERT INTO sample_event(id,entity,lot,ref,subject,campaign,cost,day,location) VALUES(?,?,?,?,?,?,?,?,?)', `${c.entity}:${ref}:${i.sku}`, c.entity, l.id, ref, subject, i.campaign, l.unit_cost, d, i.location)
      move(c, l.id, 1, [i.location, 'available'], [i.location, 'consumed'], 'giveaway', ref); keepPromised(c, i.sku, i.location, 'pos')
      // An entry in the books is there once for good, so a vial that was taken back and given after all gets a name of its own.
      const name = `sample:${ref}:${i.sku}`, again = await c.db.one('SELECT 1 FROM journal WHERE entity=? AND ref=?', c.entity, name); post(c, d, again ? `${name}:${newId('x')}` : name, 'Sample giveaway', [['sampling', l.unit_cost], ['inventory', -l.unit_cost]])
    }
  },
  /** A slip of the finger: the vial never left. Only the person who recorded it can say so, and only on the same day. */
  'sample.undo': {
    roles: ['adviser', 'cashier', 'manager'], place: i => i.location, input: { location: id, sku: id, ref: id, order: opt(s(60)) },
    async run(c, i) {
      const ref = i.order ? i.order.trim().toUpperCase() : i.ref, d = await c.day(i.location), key = `${c.entity}:${ref}:${i.sku}`
      const e = await c.db.must('SAMPLE_GONE', "SELECT e.lot,e.cost FROM sample_event e WHERE e.id=? AND e.entity=? AND e.location=? AND e.day=? AND (SELECT m.person FROM movement m INDEXED BY movement_ref WHERE m.entity=e.entity AND m.ref=e.ref AND m.lot=e.lot AND m.reason='giveaway' ORDER BY m.seq DESC LIMIT 1)=?", key, c.entity, i.location, d, c.actor.person)
      c.guard('SAMPLE_GONE', 'EXISTS(SELECT 1 FROM sample_event WHERE id=?)', key); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", e.lot); c.object = e.lot
      c.add('DELETE FROM sample_event WHERE id=?', key); move(c, e.lot, 1, [i.location, 'consumed'], [i.location, 'available'], 'giveaway back', ref); post(c, d, `sample back:${newId('x')}`, 'Sample taken back', [['inventory', e.cost], ['sampling', -e.cost]])
    }
  },
  'tester.open': {
    roles: ['manager', 'adviser'], place: i => i.location, input: { location: id, lot: id, check_days: int(7, 365) },
    async run(c, i) { const l = await lotOf(c, i.lot), k = await skuOf(c, l.sku); need(['bottle', 'partner'].includes(k.kind), 'KIND'); need(!l.expiry || l.expiry > c.now, 'LIFE_DATE'); c.guard('LOT_HELD', "(SELECT state FROM lot WHERE id=?)='released'", l.id); const t = newId('ts'); move(c, l.id, 1, [i.location, 'available'], [i.location, 'tester'], 'tester', t); keepPromised(c, k.id, i.location, 'pos'); c.add("INSERT INTO tester(id,entity,lot,location,opened,check_at,state) VALUES(?,?,?,?,?,?,'open')", t, c.entity, l.id, i.location, c.now, Math.min(c.now + i.check_days * DAY, l.expiry ?? Infinity)); if (l.ownership !== 'consignment') post(c, await c.day(i.location), 'tester:' + t, 'Tester opened', [['sampling', l.unit_cost], ['inventory', -l.unit_cost]]); return { id: t } }
  },
  'tester.close': { roles: ['manager', 'adviser'], input: { id, outcome: s() }, async run(c, i) { const t = await c.db.must('TESTER', "SELECT * FROM tester WHERE id=? AND entity=? AND state='open'", i.id, c.entity), l = await lotOf(c, t.lot); c.at(t.location, 'manager', 'adviser'); c.guard('TESTER', "EXISTS(SELECT 1 FROM tester WHERE id=? AND state='open')", t.id); move(c, t.lot, 1, [t.location, l.state === 'recalled' ? 'recall' : 'tester'], [t.location, 'disposed'], 'tester', t.id); c.add("UPDATE tester SET state='disposed',outcome=? WHERE id=?", i.outcome, t.id) } }
})
export { released, openTakedown }
