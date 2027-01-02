// Staff reads. Every query is bound to the session's entity, then to the outlets its role covers.
import { undone } from './parcels.ts'
import { unasked } from './owing.ts'
import { heldUnits, recalled } from './recalled.ts'
import { skuLeft } from './sku-left.ts'
import { banked, unusedSku } from './commands/shared.ts'
import { pushState } from './push.ts'
import { DAY, dayIn, RANGE, TAIL, Fail, cut, ground, many, need, newId, shapeOf, unseal, unsettled } from './core.ts'
import type { Row } from './core.ts'
import { registry } from './bus.ts'
import type { Ctx, Role } from './bus.ts'
import { corrections, kinds } from './kinds.ts'
import { feesOpen, remains, rulesToday } from './leaves.ts'
import { homeOf, unerased } from './commands/supply.ts'
import { JOIN_LIFE, memberOf, roomAt } from './books.ts'
import { awaits, sentOf } from './sent.ts'
import { freeUnits, promoCounts, releaseReasons } from './policy.ts'
import { storeViews, whereabouts } from './store-views.ts'
import { resolveScan } from './commands/sales.ts'
import { giftValueCode, tillGift } from './gift-value.ts'
import { priceQuote, stages } from './policy.ts'
import { office } from './office.ts'
import { asTable, markOf, pastLines, withPast } from './archive.ts'
import { isMonth, marketDay, outgoing } from './commands/finance.ts'
import { channelViews } from './channel-views.ts'
import { asksOf } from './asks.ts'
import { ahead } from './ahead.ts'
import { idle } from './idle.ts'
import { shortName } from './same-hand.ts'
import { leftAt, todo, unheld, receives, fillable, shutThen, unanswered } from './today.ts'
import { rests } from './asks.ts'

/** `wide` marks company figures: a role that is limited to named stores does not open them. */
export type View = { wide?: boolean; roles: Role[]; run: (c: Ctx, p: Record<string, string>) => Promise<any> }
export const back: Role[] = ['owner', 'admin', 'manager', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'channels', 'care', 'studio']
export const all: Role[] = [...back, 'cashier', 'adviser'], costRoles: Role[] = ['finance', 'owner', 'buyer', 'studio']
/** Outlet filter for the caller's grants. Returns SQL plus the JSON parameter. */
const counted = async (c: Ctx) => !!(await c.db.one("SELECT 1 FROM setting WHERE entity=? AND key='points_unit' AND CAST(value AS INTEGER)>0", c.entity))
export const scoped = (c: Ctx, roles: Role[], col: string) => { const p = c.places(...roles); return p === null ? { sql: '1=1 OR ?=0', arg: '' } : { sql: `${col} IN (SELECT value FROM json_each(?))`, arg: JSON.stringify(p) } }
/** How far back a part of an order number is looked for. */
export const recentOrders = 2000
/** Where a bottle still is in a store or on its way. What was sold stays on record and does not count. */
/** A lot that expires within this time, or has expired, is listed as one to act on. */
const SOON = 90 * 86400000
/** Tills, shops and carriers take no lot (`l`) that ends within 30 days. The same limit as in `freeUnits`. */
const lasts = (l: string) => `(${l}.expiry IS NULL OR ${l}.expiry>unixepoch()*1000+2592000000)`
const inHand = "('available','reserved','picked','transit','quarantine','damaged','tester','recall','exception')"
const like = (q?: string) => '%' + (q ?? '').replace(/[%_]/g, '') + '%'
export function shapeDoc(c: Ctx, d: Row) {
  const k = kinds[d.kind], j = JSON.parse(d.data)
  if (k.hide && !c.has(...k.hide.unless)) for (const f of k.hide.fields) delete j[f]
  if (d.kind === 'article') { [j.correction_id, j.correction_ms, j.correction_en] = corrections(j); delete j.correction }
  return { ...d, data: j, next: (k.flow[d.state] ?? []).filter(to => { const who = k.reviewed.includes(to) ? k.review : [...k.write, ...k.review]; return k.wide ? c.wide(...who) : 'location' in k.fields && (j.location || !k.loose) ? c.near(j.location, ...who) : c.has(...who) }).filter(to => !(k.reviewed.includes(to) && d.editor === c.actor.person)) }
}
/** The lot, product, house or fragrance that a record is about, by the name people use. */
const aboutDoc = "COALESCE((SELECT code FROM lot WHERE id=doc.subject AND entity=doc.entity),(SELECT s.name||' · '||k.code FROM sku k JOIN scent s ON s.id=k.scent WHERE k.id=doc.subject AND k.entity=doc.entity),(SELECT name FROM scent WHERE id=doc.subject),(SELECT name FROM house WHERE id=doc.subject),(SELECT json_extract(x.data,'$.legal_name') FROM doc x WHERE x.id=doc.subject AND x.entity=doc.entity AND x.kind='supplier'))"
/** What a case that the system opened is about: the lot and store, or the order. Its topic alone names neither. */
const pointers: Record<string, string> = {
  transfer: "SELECT t.id,t.lot,l.code,k.name,b.name place,a.name origin FROM json_each(?2) j CROSS JOIN transfer t ON t.id=j.value AND t.entity=?1 JOIN lot l ON l.id=t.lot JOIN sku s ON s.id=l.sku JOIN scent k ON k.id=s.scent JOIN location a ON a.id=t.from_loc JOIN location b ON b.id=t.to_loc",
  count: 'SELECT t.id,t.lot,l.code,k.name,b.name place FROM json_each(?2) j CROSS JOIN stock_count t ON t.id=j.value AND t.entity=?1 JOIN lot l ON l.id=t.lot JOIN sku s ON s.id=l.sku JOIN scent k ON k.id=s.scent JOIN location b ON b.id=t.location',
  claim: "SELECT t.id,o.id 'order',o.number FROM json_each(?2) j CROSS JOIN parcel t ON t.id=j.value AND t.entity=?1 JOIN orders o ON o.id=t.order_id",
  tender: "SELECT t.id,o.id 'order',o.number FROM json_each(?2) j CROSS JOIN tender t ON t.id=j.value AND t.entity=?1 JOIN orders o ON o.id=t.order_id",
  extcancel: "SELECT t.id,o.id 'order',o.number FROM json_each(?2) j CROSS JOIN order_line t ON t.id=j.value JOIN orders o ON o.id=t.order_id AND o.entity=?1"
}
async function pointed(c: Ctx, rows: Row[]) {
  // A care request names an order and a customer by key, and a tax document or a personal label an order. The list of the newest ones does not hold an old one, so the names come with the request.
  const care = rows.filter(r => ['care', 'filing', 'personal'].includes(r.kind) && (r.data.order || r.data.customer)), keys = (f: string) => JSON.stringify([...new Set(care.map(r => r.data[f]).filter(Boolean))])
  if (care.length) {
    const [orders, people] = await Promise.all([c.db.all('SELECT o.id,o.number name FROM json_each(?2) j CROSS JOIN orders o ON o.id=j.value AND o.entity=?1', c.entity, keys('order')), c.db.all("SELECT p.id,p.name FROM json_each(?2) j CROSS JOIN customer p ON p.id=j.value AND p.entity=?1 WHERE p.state<>'erased'", c.entity, keys('customer'))]), names = new Map([...orders, ...people].map(x => [x.id as string, x.name as string]))
    for (const r of care) r.named = Object.fromEntries(['order', 'customer'].filter(f => names.get(r.data[f])).map(f => [f, names.get(r.data[f])]))
  }
  // Safety keeps what happened to itself. Care staff see only that it was handed over.
  const asked = rows.filter(r => r.kind === 'care'), told = asked.length ? new Set((await c.db.all("SELECT subject FROM json_each(?2) j CROSS JOIN doc a ON a.entity=?1 AND a.subject=j.value AND a.kind='adverse'", c.entity, JSON.stringify(asked.map(r => r.id)))).map(x => x.subject)) : null
  for (const r of asked) if (told!.has(r.id)) r.reported = true
  // A takedown that the system opened names the content by its key.
  const gone = rows.filter(r => r.kind === 'takedown' && r.subject && r.data.item === r.subject)
  if (gone.length) { const names = new Map((await c.db.all("SELECT x.id,COALESCE(json_extract(x.data,'$.creator'),json_extract(x.data,'$.path')) name,CASE WHEN x.state='approved' AND x.expires>?3 THEN json_extract(x.data,'$.expires') END again FROM json_each(?2) j CROSS JOIN doc x ON x.id=j.value AND x.entity=?1", c.entity, JSON.stringify(gone.map(r => r.subject)), c.now)).map(x => [x.id, x])); for (const r of gone) { const x = names.get(r.subject); if (x?.name) r.named = { item: x.name }; if (x?.again && r.state !== 'closed') r.again = x.again } }
  await Promise.all(Object.entries(pointers).map(async ([k, sql]) => {
    const of = rows.filter(r => r.kind === 'issue' && r.subject?.startsWith(k + ':')); if (!of.length) return
    const found = new Map((await c.db.all(sql, c.entity, JSON.stringify(of.map(r => r.subject.slice(k.length + 1))))).map(({ id, ...x }) => [id, x]))
    for (const r of of) r.point = found.get(r.subject.slice(k.length + 1))
  })); return rows
}
const readers = (kind: string) => { const k = Object.hasOwn(kinds, kind) ? kinds[kind] : null; need(k, 'KIND', 404); return k.read ?? [...new Set([...k.write, ...k.review, 'owner' as Role])] }
const canRead = (c: Ctx, kind: string) => { const who = readers(kind); return kinds[kind].wide ? c.wide(...who) : c.has(...who) }
/** Records that name a store are read by the people of that store. */
const bosses: Role[] = ['manager', 'admin', 'owner'], worksAt = (staff: string, at: string) => `EXISTS(SELECT 1 FROM staff_grant w WHERE w.staff=${staff} AND (w.location='*' OR w.location IN (SELECT value FROM json_each(${at}))))`
/** Practice is a person's own. Managers read that of the people in their stores. */
const practised = (c: Ctx) => { const who = "json_extract(data,'$.staff')", at = c.places(...bosses); return !c.has(...bosses) ? { sql: who + '=?', arg: c.actor.staff } : at === null ? { sql: "?=''", arg: '' } : { sql: worksAt(who, '?'), arg: JSON.stringify(at) } }
const placed = (c: Ctx, kind: string) => kind === 'training' ? practised(c) : kind === 'personal' ? scoped(c, readers(kind), "(SELECT location FROM orders WHERE id=json_extract(data,'$.order'))") : 'location' in kinds[kind].fields ? kinds[kind].loose ? scoped(c, readers(kind), "COALESCE(json_extract(data,'$.location'),'')='' OR json_extract(data,'$.location')") : scoped(c, readers(kind), "json_extract(data,'$.location')") : { sql: '?=\'\'', arg: '' }

/** What an open request can still come to: `gone` when whoever asked lost the access to it, `nobody` when no other person can answer it. The same rules as approval.decide, so the screen says it before a press is refused. */
async function outlook(c: Ctx, rows: Row[]): Promise<Row[]> {
  const open = rows.filter(a => a.state === 'pending'); if (!open.length) return rows
  const crew = await c.db.all("SELECT t.id,t.person,g.role,g.location FROM staff t JOIN staff_grant g ON g.staff=t.id WHERE t.entity=? AND t.state='active'", c.entity), decide = registry['approval.decide'].roles as string[]
  // A change for every store ('*') runs only for someone who works for all of them, though a person of one store may answer it.
  const reaches = (g: Row, wide: boolean, place?: string) => g.location === '*' || !wide && (!place || g.location === place)
  for (const a of open) {
    const cmd = registry[a.op]; if (!cmd) continue
    a.gone = !crew.some(g => g.id === a.requester_staff && (cmd.roles as string[]).includes(g.role) && reaches(g, !!cmd.wide, a.place))
    a.nobody = !crew.some(g => g.person !== a.requester && a.approvers.includes(g.role) && decide.includes(g.role) && reaches(g, cmd.wide === true, a.place === '*' ? undefined : a.place))
  }
  return rows
}
/** Requests the caller made or may decide. Owners and administrators see all. Amounts in a request can reveal cost, so nobody else gets a row. */
async function approvalsFor(c: Ctx): Promise<Row[]> {
  const rows = (await c.db.all("SELECT id,op,object,summary,requester,requester_staff,(SELECT name FROM staff t WHERE t.id=requester_staff) asker,state,created,expires,approver FROM approval WHERE id IN (SELECT id FROM approval WHERE entity=?1 AND state='pending' AND expires>?2 LIMIT 500) OR id IN (SELECT id FROM approval WHERE entity=?1 ORDER BY created DESC LIMIT 60) OR id IN (SELECT id FROM approval INDEXED BY approval_recent WHERE entity=?1 AND created>?3 AND requester=?4 ORDER BY created DESC LIMIT 100) ORDER BY created DESC", c.entity, c.now, c.now - 5 * DAY, c.actor.person)).flatMap(a => {
    const s = JSON.parse(a.summary), mine = a.requester === c.actor.person, places = c.places(...s.approvers), covers = c.has(...s.approvers) && (places === null || registry[a.op]?.wide !== true && (!s.place || s.place === '*' || places.includes(s.place)))
    return mine || covers || c.has('owner', 'admin') ? [{ ...a, summary: s.input, place: s.place, approvers: s.approvers, mine, can: a.state === 'pending' && a.expires > c.now && !mine && covers }] : []
  })
  // Whoever asked learns who answered, when and why. The trail keeps that. Without an answer in time a request has ended, also before the nightly run marks it.
  const answers = new Map((await c.db.all("SELECT a.correlation id,a.at,a.reason,(SELECT name FROM staff t WHERE t.person=a.person AND t.entity=a.entity LIMIT 1) name FROM audit a WHERE a.entity=?1 AND a.correlation IN (SELECT value FROM json_each(?2)) AND a.op='approval.decide'", c.entity, JSON.stringify(rows.filter((a: Row) => a.approver).map((a: Row) => a.id)))).map(({ id, ...x }) => [id, x]))
  for (const a of rows as Row[]) { if (answers.has(a.id)) a.answer = answers.get(a.id); if (a.state === 'pending' && a.expires <= c.now) a.state = 'expired'; if (a.state === 'rejected' && !a.approver) a.state = 'withdrawn' }
  // Some requests name only a row. Whoever decides needs what stands in it: the amount, the lot, the shop as it is now.
  const facts: Record<string, [string, string]> = {
    'tender.return': ['id', "x.order_id 'order',x.amount,x.kind FROM json_each(?2) v JOIN tender x ON x.id=v.value AND x.entity=?1"], 'gift_value.cancel': ['id', 'g.value amount,t.kind FROM json_each(?2) v JOIN gift_value g ON g.id=v.value AND g.entity=?1 JOIN tender t ON t.id=g.tender'],
    'lot.correct': ['id', "x.id lot,x.code was_code,date(x.expiry/1000,'unixepoch') was_expiry FROM json_each(?2) v JOIN lot x ON x.id=v.value AND x.entity=?1"], 'lot.cost': ['id', 'x.id lot,x.unit_cost was_cost FROM json_each(?2) v JOIN lot x ON x.id=v.value AND x.entity=?1'], 'lot.miscount': ['id', 'x.id lot FROM json_each(?2) v JOIN lot x ON x.id=v.value AND x.entity=?1'],
    'recall.close': ['id', `r.lot,r.affected,${heldUnits('r.entity', 'r.lot')} still_held FROM json_each(?2) v JOIN recall r ON r.id=v.value AND r.entity=?1`], 'connection.mode': ['id', "x.id 'connection',x.mode 'from' FROM json_each(?2) v JOIN connection x ON x.id=v.value AND x.entity=?1"], 'customer.merge': ['from', 'COALESCE((SELECT sum(delta) FROM points WHERE customer=v.value AND entity=?1),0) points FROM json_each(?2) v']
  }
  // One read for each kind of request. One for each request would pass the 50 reads of the free plan on a busy day.
  await Promise.all(Object.entries(facts).map(async ([op, [field, sql]]) => {
    const of = (rows as Row[]).filter(a => a.op === op); if (!of.length) return
    const found = new Map((await c.db.all('SELECT v.value about,' + sql, c.entity, JSON.stringify([...new Set(of.map(a => a.summary[field]))]))).map(({ about, ...x }) => [about, x as Row]))
    for (const a of of) { const x = found.get(a.summary[field]); if (!x) continue; const { id, ...rest } = a.summary; a.summary = { ...x, ...rest }; a.said = Object.keys(x) }
  }))
  // Once a shop or lot has moved on, what it is today says nothing about what was asked.
  for (const a of rows as Row[]) if (a.state !== 'pending') { if (a.op === 'connection.mode') delete a.summary.from; for (const k of ['was_code', 'was_expiry', 'was_cost', 'still_held']) delete a.summary[k] }
  // The person deciding sees an order number and a product, not the key of a row.
  // Only fields that hold a key count, so a key written as a reason stays text, and an order of another store stays a key.
  const own = (a: Row): string[] => Object.entries(a.summary ?? {}).flatMap(([k, v]) => Array.isArray(v) && registry[a.op]?.input[k]?.shape?.of?.t === 'id' ? v.filter(x => typeof x === 'string') : typeof v === 'string' && /^[a-z]{2,4}_\w+$/.test(v) && (registry[a.op]?.input[k]?.shape?.t === 'id' || a.said?.includes(k)) ? [v] : [])
  const keys = [...new Set(rows.flatMap(own))], at = c.places(...new Set(c.actor.grants.map(g => g.role))), near = (order: string) => `(?3 IS NULL OR EXISTS(SELECT 1 FROM orders x WHERE x.id=${order} AND x.location IN (SELECT value FROM json_each(?3))))`; if (!keys.length) return rows
  // One lookup per kind of row in one SELECT, because D1 refuses a UNION of more than five.
  const names = Object.fromEntries((await c.db.all(`SELECT k.value id,COALESCE((SELECT number FROM orders o WHERE id=k.value AND entity=?1 AND ${near('o.id')}),(SELECT 'kind:'||kind FROM tender p WHERE id=k.value AND entity=?1 AND ${near('p.order_id')}),
    (SELECT r.qty||' × '||s.name||' · '||r.reason FROM rma r JOIN order_line l ON l.id=r.line JOIN sku u ON u.id=l.sku JOIN scent s ON s.id=u.scent WHERE r.id=k.value AND r.entity=?1 AND ${near('r.order_id')}),(SELECT s.name||' · '||u.code FROM sku u JOIN scent s ON s.id=u.scent WHERE u.id=k.value AND u.entity=?1),
    (SELECT name FROM location WHERE id=k.value AND entity=?1),(SELECT code FROM lot WHERE id=k.value AND entity=?1),
    (SELECT 'route:'||route||':'||shop FROM connection WHERE id=k.value AND entity=?1),(SELECT name FROM house WHERE id=k.value AND entity=?1),(SELECT json_extract(data,'$.legal_name') FROM doc WHERE id=k.value AND entity=?1 AND kind='supplier'),
    (SELECT t.name||' · '||x.day FROM shift x JOIN till t ON t.id=x.till WHERE x.id=k.value AND x.entity=?1),(SELECT name FROM customer WHERE id=k.value AND entity=?1 AND ?4 AND name<>'')) name FROM json_each(?2) k`, c.entity, JSON.stringify(keys), at && JSON.stringify(at), c.has('care', 'manager') ? 1 : 0)).filter(x => x.name).map(x => [x.id, x.name]))
  const priced = (rows as Row[]).filter(a => a.op === 'price.set' && a.state === 'pending'), was = new Map(priced.length ? (await c.db.all("SELECT v.value->>'id' id,(SELECT amount FROM price WHERE entity=?1 AND sku=v.value->>'sku' AND location IN ('*',v.value->>'location') AND channel IN ('*',v.value->>'channel') AND state='approved' AND starts<=?3 AND (ends IS NULL OR ends>?3) ORDER BY (location<>'*')*2+(channel<>'*') DESC,starts DESC,id DESC LIMIT 1) was FROM json_each(?2) v", c.entity, JSON.stringify(priced.map(a => ({ id: a.id, sku: a.summary.sku, location: a.summary.location ?? '*', channel: a.summary.channel ?? '*' }))), c.now)).map(x => [x.id, x.was]) : [])
  return (rows as Row[]).map(a => ({ ...a, ...(was.has(a.id) ? { was: was.get(a.id) } : {}), names: Object.fromEntries(own(a).filter(v => v in names).map(v => [v, names[v]])) }))
}
/** What this person's commands reach, so a screen never offers a step that is then refused. `at` names the stores of a command that is limited to some, `company` the ones that need the role for the whole company. */
const reach = (c: Ctx) => {
  const held = Object.keys(registry).filter(op => c.has(...registry[op].roles)), kept = held.filter(op => registry[op].wide && !c.wide(...registry[op].roles)), can = held.filter(op => !kept.includes(op))
  return { can, company: kept, at: Object.fromEntries(can.flatMap(op => { const p = c.places(...registry[op].roles); return p === null ? [] : [[op, [...new Set(p)]]] })) }
}
/** One store's own clock for a person who works only there, and the capital's for everyone else. */
async function clockOf(c: Ctx) {
  const at = c.actor.grants.map(g => g.location), own = at.includes('*') ? [] : await c.db.all('SELECT DISTINCT tz FROM location WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(at))
  return own.length === 1 ? own[0].tz as string : c.actor.market === 'ID' ? 'Asia/Jakarta' : 'Asia/Kuala_Lumpur'
}
export const views: Record<string, View> = {
  ...storeViews,
  me: { roles: all, run: async c => ({ name: c.actor.name, entity: c.entity, entityName: (await c.db.one('SELECT name FROM entity WHERE id=?', c.entity))!.name, market: c.actor.market, tz: await clockOf(c), currency: c.actor.currency, grants: c.actor.grants, stepUp: c.actor.stepUp, person: c.actor.person, staff: c.actor.staff, lang: c.actor.lang, push: await pushState(c), ...reach(c), kinds: Object.entries(kinds).filter(([k]) => canRead(c, k)).map(([k, v]) => ({ kind: k, title: v.title, module: v.module, fields: shapeOf(v.fields), subject: v.subject, first: v.first, locked: v.locked, canWrite: v.wide ? c.wide(...v.write) : c.has(...v.write), ...('location' in v.fields && c.has(...v.write) && !c.wide(...v.write) ? { at: c.places(...v.write)! } : {}), ...(v.loose ? { loose: true } : {}) })) }) },
  console: {
    roles: all, async run(c) {
      const f = scoped(c, all, 'o.location'), g = scoped(c, all, 'l.id')
      const [orders, stock, holds, dep, conns, cases, over, ap] = await Promise.all([
        c.db.one(`SELECT count(*) n,sum(o.state='held') held,sum(o.ready_at IS NULL) waiting,min(o.at) oldest FROM orders o WHERE o.entity=? AND o.state IN ('open','held') AND (${f.sql})`, c.entity, f.arg),
// The same two figures as above the lot list: what can be sold, and what is on a shelf or set aside and can't.
        c.db.one(`SELECT sum(CASE WHEN good THEN qty END) available,sum(CASE WHEN NOT good THEN qty END) blocked FROM (SELECT s.qty,s.bucket='available' AND y.state='released' AND ${lasts('y')} good FROM location l CROSS JOIN stock s INDEXED BY stock_place ON s.entity=l.entity AND s.location=l.id AND s.bucket IN ('available','quarantine','damaged','recall','exception') AND s.qty>0 CROSS JOIN lot y ON y.id=s.lot WHERE l.entity=?1 AND (${g.sql.replace('?', '?2')}))`, c.entity, g.arg),
        c.has(...back) ? c.db.all('SELECT scope,target,channel FROM held_scope WHERE entity=? LIMIT 50', c.entity) : [],
        c.wide('finance', 'owner', 'manager') ? c.db.one("SELECT -COALESCE(sum(amount),0) n FROM running WHERE entity=? AND kind='ledger' AND key='deposits'", c.entity) : null,
        c.has(...back) ? c.db.all('SELECT id,route,shop,mode,last_ok,last_error FROM connection WHERE entity=? ORDER BY route', c.entity) : [],
        c.has(...back) ? c.db.all("SELECT kind,count(*) n FROM doc WHERE entity=? AND kind IN ('issue','takedown') AND state<>'closed' GROUP BY kind", c.entity) : [],
        c.has(...back) ? c.db.one("SELECT count(*) n FROM oversell WHERE entity=? AND state='open'", c.entity) : null,
        approvalsFor(c)])
      return { work: await todo(c, ap), orders, stock, holds, deposits: dep?.n ?? null, channels: conns.map(x => ({ ...x, coverage: x.last_ok ? 'known' : 'unknown' })), cases, oversell: over?.n ?? null, approvals: ap.filter(a => a.can || (a.mine && a.state === 'pending' && a.expires > c.now)).length }
    }
  },
  /** What somebody still has to finish comes first, so no number of newer records can push it off the list. */
  docs: {
    roles: all, async run(c, p) {
      need(canRead(c, p.kind), 'FORBIDDEN', 403)
      // Work with a date starts with what is due first, so that the oldest of a long list is never the part left out. `id` puts one record on top.
      const f = placed(c, p.kind), n = many(p, 100), due = 'due' in kinds[p.kind].fields, held = p.kind === 'care' || p.kind === 'issue' || p.kind === 'routine' ? unheld(p.kind, 'doc') : null
      const [rows, sums] = await Promise.all([
        c.db.all(`SELECT *,${aboutDoc} about${held ? `,${held} unheld` : ''}${p.kind === 'care' ? `,(${rests('doc')}) rests` : ''} FROM doc WHERE entity=? AND kind=? AND (?='' OR subject=?) AND (${f.sql}) ORDER BY id=? DESC,state IN ('open','review','pending','working','waiting','draft') DESC,${due ? "CASE WHEN state<>'closed' THEN COALESCE(nullif(json_extract(data,'$.due'),''),'9') END," : ''}updated DESC LIMIT ${n + 1}`, c.entity, p.kind, p.subject ?? '', p.subject ?? '', f.arg, p.id ?? ''),
        held ? c.db.one(`SELECT count(*) open,COALESCE(sum(json_extract(data,'$.due')<?${p.kind === 'care' ? ` AND NOT (${rests('doc')})` : ''}),0) late,COALESCE(sum(${held}),0) unheld FROM doc WHERE entity=? AND kind=? AND state<>'closed' AND (${f.sql})`, dayIn(c.actor.market, c.now), c.entity, p.kind, f.arg) : null])
      const page = cut(rows.map(d => shapeDoc(c, d)), n); await pointed(c, page.items); return { ...page, ...(sums ? { sums } : {}) }
    }
  },
  /** How many records of each kind wait for a review or run out soon, so the list of records starts with the work. */
  records: { roles: all, async run(c) {
    const mine = Object.keys(kinds).filter(k => canRead(c, k)), counted = "kind,sum(state='review') review,sum(state='approved' AND expires IS NOT NULL AND expires<=?1+60*86400000) expiring,count(*) n"
    const near = mine.filter(k => placed(c, k).arg !== ''), wide = mine.filter(k => !near.includes(k))
    const rows = [...await c.db.all(`SELECT ${counted} FROM doc WHERE entity=?2 AND kind IN (SELECT value FROM json_each(?3)) GROUP BY kind`, c.now, c.entity, JSON.stringify(wide)), ...(await Promise.all(near.map(k => { const f = placed(c, k); return c.db.all(`SELECT ${counted.replace('?1', '?')} FROM doc WHERE entity=? AND kind=? AND (${f.sql}) GROUP BY kind`, c.now, c.entity, k, f.arg) }))).flat()]
    return { items: rows }
  } },
  doc: { roles: all, async run(c, p) { const d = await c.db.must('DOC', `SELECT *,${aboutDoc} about FROM doc WHERE id=? AND entity=?`, p.id, c.entity); need(canRead(c, d.kind), 'FORBIDDEN', 403); const x = shapeDoc(c, d), at = await homeOf(c, d.kind, x.data); need(at === undefined || c.near(at, ...readers(d.kind)), 'FORBIDDEN', 403); if (d.kind === 'training') { const f = practised(c); need(await c.db.one(`SELECT 1 FROM doc WHERE id=? AND (${f.sql})`, d.id, f.arg), 'FORBIDDEN', 403) } const history = await c.db.all('SELECT h.rev,h.state,h.person,(SELECT name FROM staff t WHERE t.person=h.person AND t.entity=?2 LIMIT 1) name,h.note,h.at FROM doc_rev h WHERE h.id=?1 ORDER BY h.at DESC LIMIT 50', d.id, c.entity), last = history.find(h => h.rev === d.rev && h.state === d.state)
    // Closing is left out while it would be refused.
    if (d.kind === 'care' && await unerased(c, x.data)) x.next = x.next.filter(s => s !== 'closed')
    // While a new version is written, the approved one stays in force, so both can be read.
    const kept = kinds[d.kind].keepLive && d.live_rev && d.live_rev !== d.rev ? await c.db.one("SELECT data FROM doc_rev WHERE id=? AND rev=? AND state='approved' ORDER BY at DESC LIMIT 1", d.id, d.live_rev) : null, live = kept ? { live: { rev: d.live_rev, data: shapeDoc(c, { ...d, data: kept.data }).data } } : {}
    // Someone else sent it back, turned it down or stopped it. Whoever wrote it reads that first.
    return { ...x, ...live, history, ...(last && ['draft', 'rejected', 'suspended'].includes(d.state) && last.person !== d.editor ? { back: { name: last.name, note: last.note, at: last.at } } : {}) } } },
  /** Everyone who holds a role with practice scenes, and when they last finished it. Who still has to practise comes first. */
  practice: { roles: bosses, async run(c) {
    const at = c.places(...bosses), rows = await c.db.all(`WITH did AS MATERIALIZED (SELECT json_extract(data,'$.staff') staff,json_extract(data,'$.role') role,max(CASE WHEN state='closed' THEN updated END) done,max(updated) tried FROM doc WHERE entity=?1 AND kind='training' GROUP BY 1,2)
      SELECT t.id staff,t.name,g.role,d.done,d.tried FROM staff t JOIN (SELECT DISTINCT staff,role FROM staff_grant WHERE role IN ('cashier','adviser','warehouse','manager') AND (?2 IS NULL OR location='*' OR location IN (SELECT value FROM json_each(?2)))) g ON g.staff=t.id LEFT JOIN did d ON d.staff=t.id AND d.role=g.role
      WHERE t.entity=?1 AND t.state='active' ORDER BY d.done IS NOT NULL,t.name,g.role LIMIT ${RANGE}`, c.entity, at && JSON.stringify(at))
    return { items: rows, waiting: rows.filter(r => !r.done).length }
  } },
  /** The list of the start page alone, for the counts in the menu. */
  work: { roles: all, run: async c => ({ work: await todo(c, await approvalsFor(c)) }) },
  /** What starts, ends or arrives in the next 4, 8 or 12 weeks, for the roles this person holds. */
  ahead: { roles: all, run: (c, p) => ahead(c, p, { may: canRead, placed, about: aboutDoc }) },
  approvals: { roles: all, run: async c => ({ items: await outlook(c, await approvalsFor(c)) }) },
  // A session goes a day after it ends, so an older sign-in is read from the audit trail.
  staff: { roles: ['owner', 'admin'], run: async c => ({ items: await c.db.all("SELECT t.id,t.person,t.handle,t.name,t.state,(SELECT group_concat(role||'@'||location,', ') FROM staff_grant g WHERE g.staff=t.id) grants,nullif(max(COALESCE((SELECT max(seen) FROM session s WHERE s.staff=t.id),0),COALESCE((SELECT a.at FROM audit a INDEXED BY audit_object WHERE a.entity=t.entity AND a.object=t.id AND a.op='session.start' ORDER BY a.seq DESC LIMIT 1),0)),0) used,CASE WHEN t.state IN ('invited','recovering') THEN (SELECT max(expires) FROM invite i WHERE i.staff=t.id AND i.used=0) END link FROM staff t WHERE t.entity=? ORDER BY t.name", c.entity) }) },
  /** What still has to be finished before a place can close. */
  closing: { roles: ['owner', 'admin'], async run(c, p) { const l = await c.location(p.id); return { items: Object.entries((await c.db.one(leftAt, c.entity, l.id, c.now))!).filter(([, n]) => (n as number) > 0).map(([what, n]) => ({ what, n })) } } },
  /** What still has to be finished before a product can leave the range. */
  skuleft: { roles: ['buyer', 'owner'], run: async (c, p) => ({ items: Object.entries((await c.db.one(skuLeft, c.entity, String(p.id ?? ''), c.now))!).filter(([, n]) => (n as number) > 0).map(([what, n]) => ({ what, n })) }) },
  organisation: { roles: all, run: async c => ({ locations: await c.db.all('SELECT l.*,(SELECT group_concat(warehouse) FROM store_source s WHERE s.store=l.id) sources FROM location l WHERE entity=?', c.entity), switches: c.has(...back) ? await c.db.all('SELECT * FROM launch_switch WHERE entity=? ORDER BY seq DESC LIMIT 40', c.entity) : [], settings: c.has('owner', 'finance', 'manager') ? await c.db.all('SELECT key,value FROM setting WHERE entity=?', c.entity) : [], merchants: c.has('owner', 'finance', 'manager') ? await c.db.all('SELECT id,kind,label,reference,state FROM merchant WHERE entity=?', c.entity) : [], tills: await c.db.all('SELECT * FROM till WHERE entity=?', c.entity) }) },
  catalogue: { roles: all, async run(c, p) { const items = await c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,k.edition,k.state,k.tax_class,${ground('c')},c.name,c.id scent,c.state scent_state,h.name house,h.id house_id,h.kind house_kind FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.entity=? AND (c.name LIKE ? OR k.code LIKE ?) ORDER BY h.kind,c.name,k.volume_ul LIMIT ${RANGE}`, c.entity, like(p.q), like(p.q)); return { items, scents: await c.db.all(`SELECT s.*,EXISTS(SELECT 1 FROM scent_next n WHERE n.scent=s.id) next FROM scent s WHERE s.entity=? ORDER BY s.name LIMIT ${RANGE}`, c.entity), houses: await c.db.all('SELECT * FROM house WHERE entity=?', c.entity), /** Tax classes that have a rule, for the form of a product. */ taxed: (await c.db.all("SELECT DISTINCT json_extract(data,'$.tax_class') v FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected') ORDER BY v", c.entity)).map(x => x.v) } } },
  sku: { roles: all, async run(c, p) { const k = await c.db.must('SKU', 'SELECT k.*,c.name,h.name house,h.kind house_kind FROM sku k JOIN scent c ON c.id=k.scent JOIN house h ON h.id=c.house WHERE k.id=? AND k.entity=?', p.id, c.entity), channel = p.channel ?? 'web'; return { ...k, channel, fresh: !!(await c.db.one(`SELECT ${unusedSku} ok`, c.entity, k.id))!.ok, blockers: [...await releaseReasons(c.db, k.id, c.entity, channel, c.actor.market, c.now), ...await taxStop(c, k)], aliases: await c.db.all('SELECT * FROM alias WHERE entity=? AND target=?', c.entity, k.id), prices: stages(await c.db.all('SELECT * FROM price WHERE entity=? AND sku=? ORDER BY starts DESC,id DESC LIMIT 30', c.entity, k.id), c.now), recipe: await c.db.all('SELECT r.edition,r.units,x.code,s.name FROM recipe r JOIN sku x ON x.id=r.component JOIN scent s ON s.id=x.scent WHERE r.entity=? AND r.kit=? ORDER BY r.edition DESC', c.entity, k.id), margin: c.has(...costRoles) ? await margin(c, k) : undefined } } },
  /** `released` means that units on the shelf can be sold: the lot is released and does not end too soon. What is in the stores in all, so the figures above the list count every lot and not only the ones on screen. */
  lotsums: { roles: all, async run(c, p) {
    if (p.at) need(c.near(p.at, ...all), 'LOCATION', 403)
    const f = scoped(c, all, 'id'), x = `x AS MATERIALIZED (SELECT lot,bucket,qty FROM stock INDEXED BY stock_place WHERE entity=?1 AND location IN (SELECT id FROM location WHERE entity=?1 AND (?2='' OR id=?2) AND (${f.sql.replace('?', '?3')})) AND bucket IN ${inHand} AND qty>0)`
    const [soon, stock, states] = await Promise.all([c.db.one(`WITH ${x} SELECT count(*) n FROM lot l WHERE l.id IN (SELECT lot FROM x) AND l.state<>'rejected' AND l.expiry<${c.now + SOON}`, c.entity, p.at ?? '', f.arg), c.db.all(`WITH ${x} SELECT x.bucket,l.state='released' AND ${lasts('l')} released,sum(x.qty) qty FROM x CROSS JOIN lot l ON l.id=x.lot GROUP BY 1,2`, c.entity, p.at ?? '', f.arg), p.at ? c.db.all(`WITH ${x} SELECT l.state,count(DISTINCT l.id) n FROM x CROSS JOIN lot l ON l.id=x.lot GROUP BY 1`, c.entity, p.at, f.arg) : c.db.all('SELECT state,count(*) n FROM lot WHERE entity=? GROUP BY 1', c.entity)])
    return { soon: soon!.n, stock, states }
  } },
  /** The lots that wait for a decision and the newest ones, or the ones in one store (`at`), in one state, or found by a search. */
  lots: { roles: all, async run(c, p) { if (p.at) need(c.near(p.at, ...all), 'LOCATION', 403); const n = many(p, 100), soon = p.state === 'soon', plain = !p.q && !p.sku && !p.at && !p.state, only = soon ? `l.id IN (SELECT lot FROM stock INDEXED BY stock_place WHERE entity=?1 AND location IN (SELECT id FROM location WHERE entity=?1 AND (?2='' OR id=?2) AND (${scoped(c, all, 'id').sql.replace('?', '?3')})) AND bucket IN ${inHand} AND qty>0) AND l.state<>'rejected' AND l.expiry<${c.now + SOON} AND ` : plain ? "l.id IN (SELECT id FROM lot INDEXED BY lot_quarantine WHERE entity=?1 AND state='quarantine' UNION SELECT id FROM (SELECT id FROM lot WHERE entity=?1 ORDER BY received_at DESC LIMIT ?2)) AND " : p.at ? `l.id IN (SELECT lot FROM stock INDEXED BY stock_place WHERE entity=?1 AND location=?2 AND bucket IN ${inHand} AND qty>0) AND ` : '', g = scoped(c, all, 's.location'), from = scoped(c, all, 't.from_loc'), to = scoped(c, all, 't.to_loc'), mine = scoped(c, ['manager', 'finance'], 'x.location'), rows = await c.db.all(`SELECT l.id,l.code,l.sku,l.ownership,l.expiry,l.received_at,l.state,l.rev,l.unit_cost,k.code sku_code,k.kind sku_kind,c.name,${ground('c')},k.volume_ul,(SELECT json_group_array(json_object('location',s.location,'bucket',s.bucket,'qty',s.qty)) FROM stock s WHERE s.lot=l.id AND s.entity=l.entity AND s.qty>0 AND (${g.sql.replace('?', '?3')})) stock FROM lot l JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE ${only}l.entity=?1 AND (?4='' OR l.sku=?4) AND (?5='' OR l.state=?5) AND (l.code LIKE ?6 OR c.name LIKE ?6 OR k.code LIKE ?6 OR EXISTS(SELECT 1 FROM alias a WHERE a.entity=l.entity AND a.kind='barcode' AND a.state='active' AND a.target=k.id AND a.value=?7)) ORDER BY ${soon ? 'l.expiry,' : plain ? "l.state='quarantine' DESC," : ''}l.received_at DESC LIMIT ${n + 1}`, c.entity, plain ? n + 1 : p.at ?? '', g.arg, p.sku ?? '', soon ? '' : p.state ?? '', like(p.q), p.q ?? ''); return { ...cut(rows.map(({ unit_cost, ...r }) => ({ ...r, stock: JSON.parse(r.stock), ...(c.has(...costRoles) ? { unit_cost } : {}) })), n), ...(p.at ? { room: await roomAt(c, p.at) } : {}), transfers: await c.db.all(`SELECT t.*,l.code lot_code,s.name,${ground('s')} FROM transfer t JOIN lot l ON l.id=t.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE t.entity=? AND t.state<>'received' AND (t.state='sent' OR EXISTS(SELECT 1 FROM stock x WHERE x.entity=t.entity AND x.lot=t.lot AND x.location=t.to_loc AND x.bucket='exception' AND x.qty>0)) AND ((${from.sql}) OR (${to.sql})) LIMIT 500`, c.entity, from.arg, to.arg), counts: c.has('manager', 'finance') ? await c.db.all(`SELECT x.*,(SELECT t.name FROM staff t WHERE t.entity=x.entity AND t.person=x.person LIMIT 1) who,l.code lot_code,l.state lot_state,s.name,${ground('s')} FROM stock_count x JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE x.entity=? AND x.state='open' AND (${mine.sql}) ORDER BY x.at LIMIT 201`, c.entity, mine.arg) : [], pos: c.has('buyer', 'warehouse', 'finance', 'manager') ? (await c.db.all('SELECT p.id,p.number,p.state,l.sku,l.ordered,l.received,l.ordered-l.received due FROM po p JOIN po_line l ON l.po=p.id WHERE p.entity=? ORDER BY p.state=\'open\' DESC,p.number DESC LIMIT 200', c.entity)) : [] } } },
  trace: { roles: ['safety', 'owner', 'manager', 'warehouse', 'studio'], async run(c, p) { const l = await c.db.must('LOT', 'SELECT id,code,sku,state,ownership FROM lot WHERE id=? AND entity=?', p.lot, c.entity), [from, to, at] = whereabouts(c), n = many(p, 100), here = await c.db.all(`SELECT m.* FROM movement m WHERE m.entity=? AND m.lot=? AND ((${from.sql}) OR (${to.sql})) ORDER BY m.seq DESC LIMIT ${n + 1}`, c.entity, l.id, from.arg, to.arg), past = await withPast(c, 'movement', l.id, here, n + 1, m => m.lot === l.id, json => c.db.all(`SELECT m.* FROM ${asTable('movement')} m WHERE (${from.sql}) OR (${to.sql})`, json, from.arg, to.arg)), sold = await c.db.all(`SELECT o.id,o.number,o.channel,sum(h.qty) qty,h.state FROM hold h JOIN orders o ON o.id=h.order_id WHERE h.entity=? AND h.lot=? AND (${at.sql}) GROUP BY o.id,h.state ORDER BY o.at DESC,o.id,h.state LIMIT ${n + 1}`, c.entity, l.id, at.arg); return { lot: l, ...(past.away ? { away: true } : {}), contains: await c.db.all('SELECT l.id,l.code,l.state,x.units FROM lot_component x JOIN lot l ON l.id=x.child WHERE x.parent=?', l.id), inside: await c.db.all('SELECT l.id,l.code,l.state,x.units FROM lot_component x JOIN lot l ON l.id=x.parent WHERE x.child=?', l.id), movements: past.rows.slice(0, n), moved: past.rows.length > n, more: sold.length > n, orders: sold.slice(0, n) } } },
  reorder: {
    roles: ['buyer', 'manager', 'owner', 'warehouse'], async run(c, p) {
      const lead = Math.min(120, +(p.lead ?? 21)), since = c.now - 28 * 86400000
      // A refill sells no line, so the liquid it used up is read from the stock ledger, one unit for each ml.
      // Each source is read once and then joined. Asking per product and store reads the same sales hundreds of times.
      const range = await c.db.all(`WITH free AS MATERIALIZED (SELECT sku,location,qty n FROM free_stock WHERE entity=?2),
        moving AS MATERIALIZED (SELECT y.sku,s.location,sum(s.qty) n FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id AND s.bucket='transit' JOIN lot y ON y.id=s.lot WHERE p.entity=?2 AND y.state='released' AND ${lasts('y')} GROUP BY 1,2),
        checking AS MATERIALIZED (SELECT y.sku,sum(s.qty) n FROM lot y INDEXED BY lot_quarantine CROSS JOIN stock s ON s.entity=y.entity AND s.lot=y.id AND s.bucket IN ('quarantine','transit') WHERE y.entity=?2 AND y.state='quarantine' AND ${lasts('y')} GROUP BY 1),
        sold AS MATERIALIZED (SELECT x.sku,o.location,sum(CASE WHEN x.discount=0 THEN x.fulfilled-x.returned ELSE 0 END) n,sum(CASE WHEN x.discount=0 THEN 0 ELSE x.fulfilled-x.returned END) cut FROM orders o CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?2 AND o.at>?1 GROUP BY 1,2),
        poured AS MATERIALIZED (SELECT y.sku,m.from_loc location,sum(m.qty) n FROM movement m INDEXED BY movement_poured JOIN lot y ON y.id=m.lot WHERE m.entity=?2 AND m.at>?1 AND m.reason='refill' GROUP BY 1,2),
        due AS MATERIALIZED (SELECT i.sku,sum(i.ordered-i.received) n FROM po q CROSS JOIN po_line i ON i.po=q.id WHERE q.entity=?2 AND q.state='open' GROUP BY 1),
        missed AS MATERIALIZED (SELECT sku,location,sum(qty) n FROM wanted WHERE entity=?2 AND at>?1 GROUP BY 1,2)
        SELECT k.id sku,COALESCE(w.n,0) asked,COALESCE(d.cut,0) cut,k.kind,k.code,k.volume_ul,c.name,${ground('c')},l.id location,l.name store,l.kind='warehouse' depot,COALESCE(f.n,0) free,COALESCE(m.n,0) transit,COALESCE(d.n,0)+COALESCE(z.n,0) demand,COALESCE(u.n,0)+COALESCE(q.n,0) incoming FROM sku k JOIN scent c ON c.id=k.scent JOIN location l ON l.entity=k.entity AND l.state='active'
        LEFT JOIN free f ON f.sku=k.id AND f.location=l.id LEFT JOIN moving m ON m.sku=k.id AND m.location=l.id LEFT JOIN sold d ON d.sku=k.id AND d.location=l.id LEFT JOIN poured z ON z.sku=k.id AND z.location=l.id LEFT JOIN due u ON u.sku=k.id LEFT JOIN checking q ON q.sku=k.id LEFT JOIN missed w ON w.sku=k.id AND w.location=l.id WHERE k.entity=?2 AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit','packaging','refill') ORDER BY k.id,l.id LIMIT ${RANGE * 10}`, since, c.entity)
      // A purchase order names no store, so its units are shared out once, largest shortage first. They stay in that share while they wait for their check and while a warehouse keeps them, or the same units would be bought again.
      const reach = (n: number) => Math.ceil(n / 28 * (lead + 7)), sets = new Map<Row, number>(), out = new Map<Row, number>()
      const short = (r: Row) => Math.max(0, reach(r.demand) + (sets.get(r) ?? 0) - r.free - r.transit)
      const share = (of: Row[]) => {
        const left = new Map(of.map(r => [r.sku, r.incoming as number]))
        for (const r of of) if (r.depot) left.set(r.sku, left.get(r.sku)! + Math.max(0, r.free + r.transit - reach(r.demand) - (sets.get(r) ?? 0)))
        for (const r of [...of].sort((a, b) => short(b) - short(a) || (a.location < b.location ? -1 : 1))) { const n = Math.min(short(r), left.get(r.sku)!); left.set(r.sku, left.get(r.sku)! - n); out.set(r, short(r) - n) }
      }
      // Nobody buys a set. The sets that a store will run short of are made there, so it needs their parts, the vials and the box.
      const kits = range.filter(r => r.kind === 'kit' && (r.demand || r.asked || r.cut)), rows = range.filter(r => r.kind !== 'kit'); share(range.filter(r => r.kind === 'kit'))
      if (kits.length) {
        const at = new Map(rows.map(r => [r.sku + r.location, r])), parts = await c.db.all('SELECT r.kit,r.component,r.units FROM recipe r WHERE r.entity=?1 AND r.kit IN (SELECT value FROM json_each(?2)) AND r.edition=(SELECT max(edition) FROM recipe q WHERE q.entity=r.entity AND q.kit=r.kit)', c.entity, JSON.stringify([...new Set(kits.map(r => r.sku))]))
        const own = new Map(rows.map(r => [r, r.demand as number]))
        for (const k of kits) for (const x of parts) { const r = x.kit === k.sku && at.get(x.component + k.location); if (r) { sets.set(r, (sets.get(r) ?? 0) + out.get(k)! * x.units); own.set(r, own.get(r)! + k.demand * x.units); r.asked += k.asked * x.units; r.cut += k.cut * x.units } }
        share(rows); for (const [r, n] of own) r.demand = n
      } else share(rows)
      const mine = c.places('buyer', 'manager', 'owner', 'warehouse')
      // Everything to buy is on the list. Units sold at a discount never change the suggestion, but they are shown, or a shelf that a promotion emptied would be missed. Of the rest only what customers asked for in vain and the fastest sellers, or a large range would send a phone a megabyte.
      const seen = rows.filter(r => (r.demand || r.free || r.asked || r.cut) && (!mine || mine.includes(r.location))), buy = seen.filter(r => out.get(r)), rest = seen.filter(r => !out.get(r)).sort((a, b) => b.asked - a.asked || b.demand + b.cut - a.demand - a.cut)
      // Goods that are already bought follow every sale, also one at a discount. Only what to buy leaves those out.
      const pace = (r: Row) => r.demand + r.cut
      // What a warehouse has and a store it supplies will run short of within three weeks, the same sum as in the shipment form. Two stores can wait for the same units.
      // What is kept for a channel can't leave, so nobody is asked to send it.
      const kept = new Map((await c.db.all('SELECT sku,location,sum(exposure) n FROM allocation WHERE entity=? GROUP BY 1,2', c.entity)).map(a => [a.sku + a.location, a.n as number])), spareAt = new Map(rows.map(r => [r.sku + r.location, Math.max(0, r.free - (kept.get(r.sku + r.location) ?? 0))])), links = await c.db.all('SELECT store,warehouse FROM store_source WHERE entity=? ORDER BY store,warehouse', c.entity), send = links.filter(v => !mine || mine.includes(v.store) || mine.includes(v.warehouse)).map(v => {
        const lines = rows.filter(r => r.location === v.store).map(r => ({ sku: r.sku as string, units: Math.min(spareAt.get(r.sku + v.warehouse) ?? 0, Math.max(0, Math.ceil(pace(r) / 28 * 21) - r.free - r.transit)) })).filter(l => l.units > 0)
        return { from: v.warehouse as string, to: v.store as string, units: lines.reduce((a, l) => a + l.units, 0), lines }
      }).filter(x => x.units)
      // What no warehouse has, but another store has too much of. A store is only supplied by its warehouse, so the goods go back there first. The store that gives keeps eight weeks of its own sales, at least two units, and what other channels can still sell from it.
      const pool = new Map<string, number>(), spare = new Map<Row, number>(), givers = new Map<string, Row[]>(), /** What a short store could get that way. */ near = new Map<Row, number>(), ways = new Map<string, Row>()
      for (const r of rows) if (r.depot) pool.set(r.sku + r.location, spareAt.get(r.sku + r.location)! + r.transit); else { const n = r.asked ? 0 : r.free - Math.max(2, pace(r) * 2, kept.get(r.sku + r.location) ?? 0); if (n > 0) { spare.set(r, n); givers.set(r.sku, [...givers.get(r.sku) ?? [], r]) } }
      const lack = (r: Row) => Math.ceil(pace(r) / 28 * 21) - r.free - r.transit
      for (const r of rows.filter(r => !r.depot && lack(r) > 0).sort((a, b) => lack(b) - lack(a) || (a.sku + a.location < b.sku + b.location ? -1 : 1))) {
        const from = links.filter(v => v.store === r.location).map(v => v.warehouse as string); let n = lack(r); if (!from.length) continue
        for (const v of from) { const has = Math.min(n, pool.get(r.sku + v) ?? 0); n -= has; pool.set(r.sku + v, (pool.get(r.sku + v) ?? 0) - has) }
        for (const g of [...givers.get(r.sku) ?? []].sort((a, b) => spare.get(b)! - spare.get(a)!)) {
          const has = Math.min(n, spare.get(g)!); if (g === r || has < 1) continue
          n -= has; spare.set(g, spare.get(g)! - has); near.set(r, (near.get(r) ?? 0) + has); const id = g.location + ' ' + from[0], w = ways.get(id) ?? { from: g.location, to: from[0], units: 0, lines: [], stores: [] }, l = w.lines.find((x: Row) => x.sku === r.sku); ways.set(id, w)
          w.units += has; if (l) l.units += has; else w.lines.push({ sku: r.sku, units: has }); if (!w.stores.includes(r.store)) w.stores.push(r.store)
        }
      }
      const back = [...ways.values()].filter(v => !mine || mine.includes(v.from) || mine.includes(v.to)).sort((a, b) => b.units - a.units)
      return { send, back, basis: '28 days of full-price demand, released stock only', enough: Math.max(0, rest.length - 300), items: [...buy, ...rest.slice(0, 300)].map(r => { const { depot: _d, ...x } = r; return { ...x, incoming: r.incoming + r.transit, suggest: out.get(r)!, elsewhere: Math.min(near.get(r) ?? 0, out.get(r)!) } as Row }) }
    }
  },
  till: { roles: ['cashier', 'manager'], async run(c) { const sh = await c.db.one("SELECT s.id,s.location,s.day,s.opened,s.float_amount,t.name till,l.name store FROM shift s JOIN till t ON t.id=s.till JOIN location l ON l.id=s.location WHERE s.entity=? AND s.staff=? AND s.state='open'", c.entity, c.actor.staff), pl = c.places('cashier', 'manager'), mine = (await c.db.all("SELECT t.*,l.name store,EXISTS(SELECT 1 FROM shift s WHERE s.till=t.id AND s.state='open') busy FROM till t JOIN location l ON l.id=t.location AND l.state='active' WHERE t.entity=?", c.entity)).filter(t => !pl || pl.includes(t.location)); return { shift: sh, /** Points are counted here, so a sale can name a membership. */ club: await counted(c), /** Approved, and waiting for cash out of a drawer. */ refunds: sh ? await c.db.all("SELECT r.id,r.amount,r.reason,o.id order_id,o.number FROM refund r JOIN orders o ON o.id=r.order_id JOIN tender t ON t.id=r.tender WHERE r.entity=? AND r.state='pending' AND t.kind='cash' AND o.location=? ORDER BY r.at LIMIT 20", c.entity, sh.location) : [], tills: mine.filter(t => !t.busy), none: !mine.length, baskets: sh ? await c.db.all('SELECT id,body,expires FROM basket WHERE shift=? AND expires>?', sh.id, c.now) : [], variance: c.has('manager', 'finance') ? (await c.db.all("SELECT id,till,location,counted,expected,day FROM shift WHERE entity=? AND state='variance'", c.entity)).filter(v => { const at = c.places('manager', 'finance'); return !at || at.includes(v.location) }) : [], kinds: (await c.db.all("SELECT kind,label FROM merchant WHERE entity=? AND state='active'", c.entity)), gift: await tillGift(c.db, c.entity, c.now) } } },
  // Shown to the person who sold it, on their own open shift, while nothing was spent.
  gift_code: { roles: ['cashier', 'manager'], async run(c, p) { const g = await c.db.must('GIFT_CODE', "SELECT g.id,g.value,g.currency,g.expires,n.name seller FROM gift_value g JOIN shift s ON s.id=g.shift JOIN entity n ON n.id=g.entity WHERE g.id=? AND g.entity=? AND s.staff=? AND s.state='open' AND (SELECT count(*) FROM gift_value_entry e WHERE e.gift=g.id)=1", p.id, c.entity, c.actor.staff); return { ...g, code: await giftValueCode(c.env, g.id) } } },
  /** Whose membership an earlier order belongs to. The customer names the order, so nobody looks through names, and the screen shows only enough of the name to ask whether it is right. */
  member: { roles: ['cashier', 'manager'], async run(c, p) {
    const typed = (p.number ?? '').trim().toUpperCase(), digits = /^(?:R-?)?(\d{1,12})$/.exec(typed)?.[1], o = await c.db.must('ORDER', 'SELECT customer FROM orders WHERE entity=? AND number=?', c.entity, digits ? 'R-' + digits.padStart(6, '0') : typed)
    const id = o.customer ? await memberOf(c, o.customer) : null; need(id, 'NO_MEMBER', 404); const x = (await c.db.one('SELECT m.name,(SELECT COALESCE(sum(delta),0) FROM points WHERE entity=m.entity AND customer=m.id) points FROM customer m WHERE m.id=?', id))!
    return { id, name: shortName(x.name), points: x.points as number }
  } },
  scan: { roles: ['cashier', 'manager', 'warehouse', 'adviser'], async run(c, p) { const k = await resolveScan(c, p.code ?? ''); return { id: k.id, code: k.code, volume_ul: k.volume_ul, name: (await c.db.one('SELECT name FROM scent WHERE id=?', k.scent))!.name } } },
  price: { roles: ['cashier', 'manager'], async run(c, p) { const sh = await c.db.must('SHIFT', "SELECT * FROM shift WHERE entity=? AND staff=? AND state='open'", c.entity, c.actor.staff), asked = JSON.parse(p.lines ?? '[]'); let benefit = null; if (p.credit) { const { sha } = await import('./core.ts'); benefit = await c.db.must('CREDIT', "SELECT * FROM benefit WHERE entity=? AND code_hash=? AND state='granted' AND expires>?", c.entity, await sha(p.credit.trim().toUpperCase()), c.now) } const q = await priceQuote(c.db, { entity: c.entity, market: c.actor.market, currency: c.actor.currency, location: sh.location, channel: 'pos', lines: asked, counterDiscount: +(p.discount ?? 0), benefit, promo: p.promo, now: c.now, day: await c.day(sh.location) }); if (p.promo) await promoCounts(c.db, c.entity, p.promo, q.lines); const free = await c.db.all(`SELECT w.value sku,${freeUnits('?1', '?2', 'w.value')} qty FROM json_each(?3) w`, c.entity, sh.location, JSON.stringify(q.lines.map(l => l.sku))); const lines = q.lines.map(({ price, taxRule, parts, ...l }) => ({ ...l, free: (free.find(f => f.sku === l.sku)?.qty ?? 0) as number })), short = lines.filter(l => l.free < l.qty)
    // Which other stores hold what is missing here. Only their names, because how much they have is not the cashier's to read.
    const near = short.length ? await c.db.all(`SELECT w.value->>'sku' sku,o.name FROM json_each(?2) w CROSS JOIN location o WHERE o.entity=?1 AND o.kind='store' AND o.state='active' AND o.id<>?3 AND coalesce(${freeUnits('?1', 'o.id', "(w.value->>'sku')")},0)>=w.value->>'need' ORDER BY o.name`, c.entity, JSON.stringify(short.map(l => ({ sku: l.sku, need: l.qty - l.free }))), sh.location) : []
    return { total: q.total, tax: q.tax, lines: lines.map(l => ({ ...l, near: near.filter(n => n.sku === l.sku).map(n => n.name as string) })) } } },
  orders: { roles: all, async run(c, p) {
    const f = scoped(c, all, 'o.location'), day = (v?: string) => /^\d{4}-\d\d-\d\d$/.test(v ?? '') ? v! : ''; if (p.at) need(c.near(p.at, ...all), 'LOCATION', 403)
    // A whole order number is one row in an index. A part of one is looked up in the newest orders only, or each search would read every order ever taken.
    // Without a number the newest orders come off an index in order. The state is only named when it is asked for, so that its own index can serve it.
    const from = day(p.from), to = day(p.to), n = many(p, 80), digits = /^(?:r-?)?(\d{1,12})$/i.exec((p.q ?? '').trim())?.[1], find = (number: string) => c.db.all(`SELECT o.id,o.number,o.channel,o.origin,o.location,l.name store,o.fulfil,o.day,o.currency,o.total,o.state,o.pay,o.ready_at,o.expires,o.at FROM ${number.includes('%') && p.q ? `(SELECT * FROM orders WHERE entity=?1 ORDER BY at DESC LIMIT ${recentOrders})` : 'orders'} o JOIN location l ON l.id=o.location WHERE o.entity=?1 AND ${p.state ? 'o.state=?2' : "?2=''"} AND (?3='' OR o.channel=?3) AND ${number.includes('%') ? 'o.number LIKE ?4' : 'o.number=?4'} AND (${f.sql.replace('?', '?5')}) AND (?6='' OR o.location=?6) AND (?7='' OR o.pay=?7 OR (?7='due' AND o.pay IN ('unpaid','part','review'))) AND ${from || to ? 'o.day BETWEEN ?8 AND ?9' : '?8<=?9'} ORDER BY o.at DESC LIMIT ${n + 1}`, c.entity, p.state ?? '', p.channel ?? '', number, f.arg, p.at ?? '', p.pay ?? '', from, to || '9')
    const whole = digits ? await find('R-' + digits.padStart(6, '0')) : []; return cut(whole.length ? whole : await find(like(p.q)), n)
  } },
  order: {
    roles: all, async run(c, p) {
      const o = await c.db.must('ORDER', 'SELECT * FROM orders WHERE id=? AND entity=?', p.id, c.entity); c.at(o.location, ...all); const { gift, lookup_hash, ...rest } = o, g = JSON.parse(gift ?? '{}'), pays = c.near(o.location, 'cashier', 'manager', 'finance', 'owner', 'care')
      const [lines, holds, tenders, refunds, parcels, rmas, ext, labels, swap] = await Promise.all([c.db.all(`SELECT l.*,k.code,k.volume_ul,c.name,${ground('c')} FROM order_line l JOIN sku k ON k.id=l.sku JOIN scent c ON c.id=k.scent WHERE l.order_id=?`, o.id), c.db.all('SELECT h.*,l.code lot_code,l.state lot_state FROM hold h JOIN lot l ON l.id=h.lot WHERE h.order_id=?', o.id), pays ? c.db.all('SELECT id,kind,amount,reference,state,note,day FROM tender WHERE order_id=?', o.id) : [], pays ? c.db.all('SELECT * FROM refund WHERE order_id=?', o.id) : [], c.db.all(`SELECT p.*,${undone} undo FROM parcel p WHERE p.order_id=?`, o.id), c.db.all('SELECT * FROM rma WHERE order_id=?', o.id), c.db.all('SELECT ext_order,ext_line,origin,shop,attribution,deadline,state FROM ext_line WHERE order_id=?', o.id),
        c.db.all("SELECT id,json_extract(data,'$.label') label,state FROM doc INDEXED BY doc_subject WHERE entity=? AND subject=? AND kind='personal' AND state<>'retired' ORDER BY updated", c.entity, o.id),
        // The goods an exchange replaces, and what is still to be paid back for them once refunds and requests are taken off.
        o.exchange_of ? c.db.one("SELECT r.id rma,x.id 'order',x.number,x.location,r.value-COALESCE((SELECT sum(f.amount) FROM refund f WHERE f.order_id=r.order_id AND f.rma=r.id AND f.state<>'failed'),0)-COALESCE((SELECT sum(json_extract(a.input,'$.amount')) FROM approval a WHERE a.entity=r.entity AND a.op='refund.request' AND a.state='pending' AND a.expires>? AND json_extract(a.input,'$.rma')=r.id),0) rest FROM rma r JOIN orders x ON x.id=r.order_id WHERE r.id=? AND r.entity=?", c.now, o.exchange_of, c.entity) : null])
      return { ...rest, /** A store sale that can still be added to a membership. */ joins: o.channel === 'pos' && o.state === 'done' && !o.customer && o.at > c.now - JOIN_LIFE && await counted(c), /** Points that this order brought. */ earned: o.customer ? ((await c.db.one("SELECT delta FROM points WHERE kind='earned' AND ref=?", o.id))?.delta ?? 0) as number : 0, notes: (await c.db.all('SELECT n.id,n.text,n.at,n.staff=? own,(SELECT name FROM staff t WHERE t.id=n.staff) by FROM order_note n WHERE n.order_id=? ORDER BY n.at', c.actor.staff, o.id)).map(n => ({ ...n, own: !!n.own })), gift: { wrap: g.wrap, message: g.message, recipient: g.recipient, promise: g.promise, sets: g.sets ?? [] }, coming: g.coming ?? null, addressed: o.fulfil === 'delivery' && !!g.address, /** When the address last changed. A label written before then is wrong. */ address_moved: (g.moved ?? null) as number | null, /** When the customer last changed the gift card. A card written before then is wrong. */ card_changed: (g.carded ?? null) as number | null, /** The customer says that they paid. Nobody has seen the money yet. */ sent: sentOf(o), seller: (await c.db.one('SELECT name FROM entity WHERE id=?', c.entity))!.name, exchange_for: swap?.number, exchange: pays ? swap : undefined, lines: lines.map(l => ({ ...l, snapshot: JSON.parse(l.snapshot) })), holds, tenders, refunds, parcels: parcels.map(x => ({ ...x, evidence: JSON.parse(x.evidence) })), returns: rmas, asks: await asksOf(c, 'order', o.id), external: ext, labels, /** Asked for, and waiting for a second person. */ asked: pays ? await c.db.all("SELECT json_extract(input,'$.amount') amount,json_extract(input,'$.rma') rma,json_extract(input,'$.tender') tender FROM approval WHERE entity=? AND op='refund.request' AND state='pending' AND expires>? AND json_extract(input,'$.order')=?", c.entity, c.now, o.id) : [] }
    }
  },
  tenders: {
    roles: ['finance', 'owner', 'manager'], async run(c, p) {
      // Money that names no order belongs to no store, so only people who work for the whole company see it.
      const n = many(p, 60), f = scoped(c, ['finance', 'owner', 'manager'], 'o.location'), review = await c.db.all(`SELECT t.*,o.number,o.total FROM tender t LEFT JOIN orders o ON o.id=t.order_id WHERE t.entity=? AND t.state='review' AND t.note<>'returned' AND (${f.sql}) ORDER BY t.at LIMIT ${n + 1}`, c.entity, f.arg), asked = new Set((await c.db.all("SELECT object FROM approval WHERE entity=? AND op='tender.return' AND state='pending' AND expires>?", c.entity, c.now)).map(a => a.object))
      return {
        ...(review.length > n ? { more: true } : {}), /** `asked`: someone asked to send it back, and a second person has not answered yet. */ review: review.slice(0, n).map((r): Row => ({ ...r, asked: asked.has(r.id) })),
        /** Open orders that the customer says are paid, the first to lose its stock on top. */ said: await c.db.all(`SELECT o.id,o.number,l.name store,l.tz,o.total-COALESCE((SELECT sum(t.amount) FROM tender t WHERE t.order_id=o.id AND t.state='confirmed'),0) due,o.expires,json_extract(o.gift,'$.sent.kind') kind,json_extract(o.gift,'$.sent.at') at FROM orders o INDEXED BY orders_open JOIN location l ON l.id=o.location WHERE o.entity=? AND ${awaits('o')} AND json_extract(o.gift,'$.sent.at') IS NOT NULL AND (${f.sql}) ORDER BY o.expires LIMIT 100`, c.entity, f.arg),
        refunds: await c.db.all(`SELECT r.*,o.number,o.location,t.kind FROM refund r JOIN orders o ON o.id=r.order_id JOIN tender t ON t.id=r.tender WHERE r.entity=? AND r.state='pending' AND (${f.sql})`, c.entity, f.arg),
        /** Money that has to go back and that nobody has asked a refund for, the longest wait first. */ unasked: await c.db.all(`SELECT * FROM (SELECT o.id,o.number,l.name store,l.tz,${unasked('?2')} amount,o.owing_at at,CASE WHEN o.state IN ('cancelled','expired') THEN 'cancelled' WHEN EXISTS(SELECT 1 FROM rma r WHERE r.order_id=o.id AND r.state IN ('received','closed')) THEN 'return' ELSE 'units' END why FROM orders o INDEXED BY orders_owing JOIN location l ON l.id=o.location WHERE o.entity=?1 AND o.owing>0 AND (${f.sql.replace('?', '?3')}) ORDER BY o.owing_at LIMIT 200) WHERE amount>0`, c.entity, c.now, f.arg),
        unbanked: await c.db.all(`SELECT t.id,t.kind,t.amount-t.banked amount,t.reference,t.day FROM tender t LEFT JOIN orders o ON o.id=t.order_id WHERE t.entity=? AND t.state='confirmed' AND t.kind NOT IN ('cash','gift_value') AND t.banked<t.amount AND (${f.sql}) ORDER BY t.at LIMIT ${p.all === '1' ? 2000 : 300}`, c.entity, f.arg)
      }
    }
  },
  ...channelViews,
  batch: { roles: ['channels', 'owner', 'finance'], async run(c, p) { const b = await c.db.must('IMPORT', 'SELECT * FROM import_batch WHERE id=? AND entity=?', p.id, c.entity); return { ...b, items: (await c.db.all('SELECT * FROM import_row WHERE batch=? ORDER BY n', b.id)).map(r => ({ ...r, body: JSON.parse(r.body) })) } } },
  settlements: {
    wide: true, roles: ['finance', 'owner', 'channels'], async run(c) {
      // A payout that has not reached the bank stays listed, however many newer ones came after it.
      const statements = await c.db.all(`SELECT s.*,n.route,${banked} banked FROM statement s JOIN connection n ON n.id=s.connection WHERE s.id IN (SELECT s.id FROM statement s WHERE s.entity=?1 AND s.state='current' AND s.net<>${banked} ORDER BY s.day LIMIT 500) OR s.id IN (SELECT id FROM statement WHERE entity=?1 ORDER BY day DESC LIMIT 60) ORDER BY s.day DESC,s.rev DESC`, c.entity)
      // What trade customers owe stands under the same first word, and it is no marketplace's debt.
      const owed = (await c.db.one("SELECT COALESCE(sum(amount),0) n FROM running WHERE entity=? AND kind='ledger' AND key LIKE 'receivable:%' AND key NOT LIKE 'receivable:trade:%'", c.entity))!.n
      const past = (await c.db.one('SELECT (SELECT count(*) FROM (SELECT 1 FROM bank_entry WHERE entity=?1 LIMIT 61))>60 bank,(SELECT count(*) FROM (SELECT 1 FROM statement WHERE entity=?1 LIMIT 61))>60 statement', c.entity))!
      return { past: { bank: !!past.bank, statement: !!past.statement }, statements, owed, bank: (await c.db.all("SELECT * FROM bank_entry WHERE id IN (SELECT id FROM bank_entry INDEXED BY bank_open WHERE entity=?1 AND state='open' LIMIT 500) OR id IN (SELECT id FROM bank_entry WHERE entity=?1 ORDER BY day DESC LIMIT 60) ORDER BY state DESC,day DESC", c.entity)).map(b => ({ ...b, reference: b.reference.split(TAIL)[0] })), outgoing: c.has('finance', 'owner') ? await outgoing(c.db, c.entity) : [], variances: await c.db.all("SELECT * FROM variance WHERE entity=? AND state='open' ORDER BY at LIMIT 500", c.entity), consignment: await c.db.all(`SELECT i.supplier,sum(i.amount) amount FROM ${unsettled} i GROUP BY i.supplier`, c.entity) }
    }
  },
  /** Marketplace orders against their payouts, newest first. `open` keeps those of the last 90 days that do not add up yet, oldest first. */
  /** Every payout statement or bank line, newest first, also those that `settlements` no longer lists. Found by a part of the number, or by the exact amount. */
  payouts_past: {
    wide: true, roles: ['finance', 'owner', 'channels'], async run(c, p) {
      const n = many(p, 100), q = (p.q ?? '').trim(), amount = /^\d{1,15}$/.test(p.amount ?? '') ? Number(p.amount) : -1, bank = p.kind === 'bank'
      const ref = "substr(x.reference,1,instr(x.reference||char(31),char(31))-1)", asked = (name: string, sum: string) => `(?2='' OR ${name} LIKE ?3 OR abs(${sum})=?4)`
      const rows = await c.db.all(bank ? `SELECT x.id,${ref} reference,x.amount,x.day,x.state FROM bank_entry x WHERE x.entity=?1 AND ${asked(ref, 'x.amount')} AND (?5='' OR x.state='matched') ORDER BY x.day DESC,x.id LIMIT ${n + 1}`
        : `SELECT s.*,n.route,${banked} banked FROM statement s JOIN connection n ON n.id=s.connection WHERE s.entity=?1 AND s.state='current' AND ${asked('s.ext', 's.net')} AND ?5=?5 ORDER BY s.day DESC,s.id LIMIT ${n + 1}`, c.entity, q, like(q), amount, p.done === '1' ? '1' : '')
      return { items: rows.slice(0, n), more: rows.length > n }
    }
  },
  payoutorders: {
    wide: true, roles: ['finance', 'owner', 'channels'], async run(c, p) {
      const n = many(p, 100), open = p.open === '1', from = open ? c.now - 90 * DAY : 0
      const rows = await c.db.all(`SELECT * FROM (SELECT o.id,o.number,o.origin,o.at,COALESCE((SELECT sum(l.net*(l.qty-l.cancelled)/l.qty) FROM order_line l WHERE l.order_id=o.id),0) due,COALESCE((SELECT sum(CASE WHEN x.kind='refund' THEN x.back ELSE x.amount END) FROM statement_line x JOIN statement s ON s.id=x.statement WHERE x.order_id=o.id AND s.state='current' AND x.kind IN ('item_gross','platform_reimbursement','refund')),0) settled FROM orders o INDEXED BY orders_external WHERE o.entity=? AND o.pay='external' AND o.at>=?) ${open ? 'WHERE due<>settled' : ''} ORDER BY at ${open ? '' : 'DESC'} LIMIT ?`, c.entity, from, n + 1)
      return cut(rows.map(o => ({ ...o, open: o.due - o.settled, closed: o.due === o.settled })), n)
    }
  },
  recalls: { roles: ['safety', 'owner', 'manager'], run: async c => ({ items: await c.db.all(`SELECT r.*,(SELECT code FROM lot WHERE id=r.lot) lot_code,(SELECT count(*) FROM recall_item WHERE recall=r.id AND (state='open' OR decision='')) open,(SELECT count(*) FROM recall_item WHERE recall=r.id AND state='unreachable') unreachable,${heldUnits('r.entity', 'r.lot')} held FROM recall r WHERE entity=? ORDER BY at DESC`, c.entity) }) },
  recall: { roles: ['safety', 'owner', 'manager'], async run(c, p) { const r = await c.db.must('RECALL', 'SELECT r.*,l.code lot_code FROM recall r JOIN lot l ON l.id=r.lot WHERE r.id=? AND r.entity=?', p.id, c.entity); return { ...r, now: await recalled(c, r), items: await c.db.all(`SELECT i.*,o.number,o.id order_id,l.code lot_code,n.origin,n.shop,json_extract(f.data,'$.bottle_lot') bottle,(SELECT s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.id=json_extract(f.data,'$.sku')) name,
    COALESCE((SELECT m.at FROM movement m INDEXED BY movement_ref WHERE m.entity=?2 AND m.ref=substr(i.target,8) AND m.reason='refill' LIMIT 1),f.updated) at,COALESCE(e.location,(SELECT m.from_loc FROM movement m INDEXED BY movement_ref WHERE m.entity=?2 AND m.ref=substr(i.target,8) AND m.reason='refill' LIMIT 1)) place,
    e.day,e.ref visit,(SELECT json_extract(a.data,'$.legal_name') FROM trade_parcel p JOIN doc q ON q.id=p.quote JOIN doc a ON a.id=json_extract(q.data,'$.account') WHERE i.kind IN ('order','contact') AND i.target LIKE 'trade:%' AND p.id=substr(i.target,7)) buyer FROM recall_item i
    LEFT JOIN doc f ON i.kind='contact' AND i.target LIKE 'refill:%' AND f.id=substr(i.target,8) LEFT JOIN sample_event e ON i.kind='contact' AND i.target LIKE 'sample:%' AND e.id=substr(i.target,8) LEFT JOIN connection n ON i.kind='listing' AND n.id=substr(i.target,1,instr(i.target,'/')-1) LEFT JOIN orders o ON i.kind IN ('order','contact') AND o.id=CASE WHEN e.id IS NOT NULL THEN (SELECT x.id FROM orders x WHERE x.entity=?2 AND x.number=e.ref) WHEN f.id IS NULL THEN i.target ELSE (SELECT x.id FROM orders x WHERE x.entity=?2 AND x.number=json_extract(f.data,'$.receipt')) END LEFT JOIN lot l ON i.kind='lot' AND l.id=substr(i.target,1,instr(i.target,'@')-1) WHERE i.recall=?1 ORDER BY i.kind,i.target`, r.id, c.entity) } } },
  /** Store visits from yesterday on, older ones of this week that still wait for an answer, or those of one chosen day, however long ago. A schedule too full for one answer ends before the first time whose guests are missing, and says so. */
  visits: {
    roles: ['adviser', 'manager', 'care'], async run(c, p) {
      const f = scoped(c, ['adviser', 'manager', 'care'], 's.location'), day = /^\d{4}-\d\d-\d\d$/.test(p.day ?? '') ? Date.parse(p.day!) || 0 : 0, from = day ? day - 9 * 3600000 : c.now - unanswered + 1, whole = day ? from : c.now - DAY + 1, to = day ? day + 17 * 3600000 : Number.MAX_SAFE_INTEGER
      // Naming both services lets the index find the times. Without it every visit ever held would be read.
      const where = `s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>=?2 AND s.starts<?3 AND (?4='' OR s.location=?4) AND (${f.sql.replace('?', '?5')}) AND (s.starts>=?6 OR EXISTS(SELECT 1 FROM booking b WHERE b.slot=s.id AND b.state='confirmed'))`, args = [c.entity, from, to, p.at ?? '', f.arg, whole]
      const [slots, guests] = await Promise.all([c.db.all(`SELECT s.*,l.name store,l.tz,(SELECT name FROM staff w WHERE w.id=s.operator) host,s.state='open' AND s.starts>?7 AND NOT ${receives('s.operator', 's.location')} unheld,s.state='open' AND s.starts>?7 AND NOT ${fillable} unfit,s.state='open' AND s.starts>?7 AND ${shutThen} shut FROM slot s INDEXED BY slot_time CROSS JOIN location l ON l.id=s.location WHERE ${where} AND (s.state='open' OR EXISTS(SELECT 1 FROM booking b WHERE b.slot=s.id)) ORDER BY s.starts LIMIT 1000`, ...args, c.now),
        c.db.all(`SELECT b.id,b.slot,b.name,b.party,b.smell,b.tried,b.bought,CASE WHEN b.missed=1 THEN 'missed' ELSE b.state END state,s.starts FROM slot s INDEXED BY slot_time CROSS JOIN booking b INDEXED BY booking_slot ON b.slot=s.id WHERE ${where} ORDER BY s.starts,b.at LIMIT 401`, ...args)])
      const end = Math.min(guests.length > 400 ? guests[400]!.starts : Infinity, slots.length === 1000 ? slots[999]!.starts : Infinity)
      const shown = slots.filter(s => s.starts < end), away = await idle(c, shown.filter(s => s.state === 'open' && s.starts > c.now && !s.unheld))
      const come = guests.filter(b => b.starts < end), ask = [...new Set(come.flatMap(b => [...JSON.parse(b.smell), ...JSON.parse(b.tried)] as string[]))], place = new Map(shown.map(s => [s.id, s.location]))
      // What guests want to smell, and whether a tester that may be used is open in that store. A schedule without such wishes reads nothing more.
      const [names, open] = ask.length ? await Promise.all([c.db.all('SELECT id,name FROM scent WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(ask)), c.db.all("SELECT DISTINCT x.location||':'||k.scent at FROM tester x INDEXED BY tester_open JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku WHERE x.entity=? AND x.state='open' AND l.state='released'", c.entity)]) : [[], []]
      const out = new Set(open.map(x => x.at as string)), smell = (b: Row, of: string) => (JSON.parse(of) as string[]).flatMap(x => { const n = names.find(y => y.id === x); return n ? [{ id: x, name: n.name, tester: out.has(`${place.get(b.slot)}:${x}`) }] : [] })
      return { slots: shown.map(s => away.has(s.id) ? { ...s, away: true } : s), bookings: await Promise.all(come.map(async ({ starts, ...b }) => ({ ...b, smell: smell(b, b.smell), tried: smell(b, b.tried).map(({ id, name }) => ({ id, name })), name: b.name && await unseal(c.env, 'contact', b.name) }))), cut: end < Infinity }
    }
  },
  // Refused for a suspended entity or a role without export rights. Customer contacts are never part of it.
  /** One month of orders or journal lines, a page at a time. Ask again with `next` until it is null. */
  export: {
    roles: ['owner', 'finance'], async run(c, p) {
      need(c.actor.stepUp > c.now, 'STEP_UP', 403); need(['orders', 'journal'].includes(p.table ?? ''), 'TABLE', 400); need(p.table !== 'journal' || c.wide('owner', 'finance'), 'COMPANY_ONLY', 403)
      const ym = p.month || marketDay(c).slice(0, 7); need(isMonth(ym), 'INPUT', 400, { field: 'month' }); const upto = async () => p.table === 'journal' ? await markOf(c.db, c.entity, 'journal') ?? '' : '', token = /^(past|here):([^@]*)@(.*)$/.exec(p.after ?? ''); need(token || !p.after, 'INPUT', 400, { field: 'after' }); const from = token ?? ['', p.table === 'journal' ? 'past' : 'here', '', await upto()], [day, last] = from[2].includes('|') ? from[2].split('|') : [ym, '']; need(day.startsWith(ym), 'INPUT', 400, { field: 'after' })
      let rows: Row[], next: string | null = null, away = false
      if (from[1] === 'past') { const x = await pastLines(c, ym, +from[2] || 0); rows = x.rows; away = !!x.away; next = x.next ? 'past:' + x.next : 'here:' }
      else if (p.table === 'orders') {
        const f = scoped(c, ['owner', 'finance'], 'o.location'), got = await c.db.all(`SELECT o.id,o.number,o.origin,o.day,o.currency,o.total,o.tax,o.state,o.pay FROM orders o INDEXED BY orders_day WHERE o.entity=?1 AND o.day>=?2 AND o.day<=?3 AND (o.day>?2 OR o.id>?4) AND (${f.sql.replace('?', '?5')}) ORDER BY o.day,o.id LIMIT 1000`, c.entity, day, ym + '-99', last, f.arg)
        if (got.length === 1000) next = `here:${got.at(-1)!.day}|${got.at(-1)!.id}`; rows = got.map(({ id: _, ...r }) => r)
      } else {
        const got = await c.db.all('SELECT id,day,ref,memo FROM journal INDEXED BY journal_day WHERE entity=?1 AND day>=?2 AND day<=?3 AND (day>?2 OR id>?4) ORDER BY day,id LIMIT 500', c.entity, day, ym + '-99', last), of = new Map(got.map(r => [r.id, r]))
        if (got.length === 500) next = `here:${got.at(-1)!.day}|${got.at(-1)!.id}`
        rows = got.length ? (await c.db.all('SELECT l.journal,l.account,l.amount,l.currency FROM json_each(?) v CROSS JOIN journal_line l ON l.journal=v.value ORDER BY v.key,l.n', JSON.stringify(got.map(r => r.id)))).map(l => { const r = of.get(l.journal)!; return { day: r.day, ref: r.ref, memo: r.memo, account: l.account, amount: l.amount, currency: l.currency } }) : []
      }
      // Lines of this month that moved to the archive since the first page would be in neither part, so the download has to start again.
      const end = await upto(); need(end === from[3] || from[3].slice(0, 7) > ym || end.slice(0, 7) < ym, 'EXPORT_MOVED')
      await c.db.batch([c.db.q('INSERT INTO audit(id,at,entity,person,op,correlation,object,detail) VALUES(?,?,?,?,?,?,?,?)', newId('a'), c.now, c.entity, c.actor.person, 'data.export', c.correlation, p.table, JSON.stringify({ month: ym, rows: rows.length }))])
      return { rows, next: next && next + '@' + from[3], ...(away ? { away: true } : {}) }
    }
  }
}
/** Why the till would refuse this product for its tax, by the same rules as a quote. */
async function taxStop(c: Ctx, k: Row) {
  if (!['bottle', 'partner', 'vial', 'kit'].includes(k.kind)) return []
  const x = (await c.db.one("SELECT sum(state='approved') ok,sum(state<>'approved') waits FROM doc WHERE entity=? AND kind='tax' AND state NOT IN ('retired','rejected') AND json_extract(data,'$.tax_class')=? AND json_extract(data,'$.starts')<=?", c.entity, k.tax_class, marketDay(c)))!
  return x.waits ? ['TAX_WAITS'] : x.ok ? [] : ['TAX_NONE']
}
async function margin(c: Ctx, k: Row) {
  const sku = k.id as string, rule = (await rulesToday(c)).get(k.tax_class), lot = await c.db.one("SELECT unit_cost,commission_bp FROM lot WHERE entity=? AND sku=? AND state<>'rejected' ORDER BY received_at DESC LIMIT 1", c.entity, sku), out: Row[] = []
  const rows = stages(await c.db.all("SELECT location,channel,amount,starts,ends,state FROM price WHERE entity=?1 AND sku=?2 AND state='approved' AND starts<=?3 AND (ends IS NULL OR ends>?3) ORDER BY starts DESC,id DESC", c.entity, sku, c.now), c.now)
  for (const p of rows.filter(r => r.stage === 'now').slice(0, 12)) {
    const open = feesOpen(p.channel), x = remains(p.amount, lot, rule)
    out.push({ location: p.location, channel: p.channel, price: p.amount, tax: x.tax, landed: x.cost, fee: open ? null : 0, fee_status: open ? 'missing' : 'none', contribution: open ? null : x.left, status: 'estimate before returns and packaging' })
  }
  return out
}
Object.assign(views, office)
export async function view(c: Ctx, name: string, p: Record<string, string>) { const v = Object.hasOwn(views, name) ? views[name] : undefined; if (!v) throw new Fail('UNKNOWN_VIEW', 404); need(c.has(...v.roles), 'FORBIDDEN', 403); need(!v.wide || c.wide(...v.roles), 'COMPANY_ONLY', 403); return v.run(c, p) }
