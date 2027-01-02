// Reads for the product, stock, till, dispatch and care screens. Spread into `views`, so the same access checks apply.
import { uncollected } from './uncollected.ts'
import { slow, undone } from './parcels.ts'
import { CAME, WENT, billedSum, unpaidGoods, unpaidWorth, worth } from './arrived.ts'
export { CAME, WENT, worth } from './arrived.ts'
import { throttle } from './auth.ts'
import { DAY, RANGE, TAIL, Fail, cut, dayIn, ground, localDay, many, need, unsettled } from './core.ts'
import type { Row } from './core.ts'
import { RETURN_LIFE } from './books.ts'
import type { Ctx, Role } from './bus.ts'
import { asTable, withPast } from './archive.ts'
import { RELEASED, choosePrice, freeUnits, pricesFor, stages } from './policy.ts'
import { earned, sold } from './channel-views.ts'
import { handled, leftOpen } from './today.ts'
import { whyMoved } from './ledger.ts'
import { aside, readers } from './aside.ts'
import { asking } from './asking.ts'
import { outOfRange } from './sku-left.ts'
import { isMonth, marketDay } from './commands/finance.ts'
import { LOOK, before, crew, leads, dueOn } from './commands/chores.ts'
import { AGAIN, KEEP as FIXED } from './commands/faults.ts'
import { KEEP } from './commands/found.ts'
import { LONGEST } from './commands/attendance.ts'
import { monday, works } from './commands/roster.ts'
import { DAYS_BACK, aheadOf, daypage } from './daypage.ts'
import { hourly } from './hourly.ts'
import { monthHours } from './month-hours.ts'
import { skills } from './skills.ts'
import { storesNow } from './stores-now.ts'
import { guests } from './idle.ts'
import { hoursOf, openOn } from './commands/hours.ts'
import { HOUR, doors } from './commands/footfall.ts'
import { LINES } from './commands/queue.ts'
import { SHOWN } from './commands/errands.ts'
import { WAIT, unordered } from './commands/supplies.ts'
import { SLIP, askers, choosers } from './commands/wishes.ts'

/** How many days an order of supplies has taken so far when it should be in by now. */
const waited = (r: Row, now: number) => r.ordered_at && now - r.ordered_at >= WAIT ? Math.floor((now - r.ordered_at) / DAY) : null
/** How far back the count of a wish goes. */
const WISHED = 90 * DAY

type View = { wide?: boolean; roles: Role[]; run: (c: Ctx, p: Record<string, string>) => Promise<any> }
const all: Role[] = ['owner', 'admin', 'manager', 'cashier', 'adviser', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'channels', 'care', 'studio']
const costRoles: Role[] = ['finance', 'owner', 'buyer', 'studio'], sellable = "('bottle','partner','vial','kit')"
/** Outlet filter for a view's roles, as SQL plus its one JSON parameter. */
const within = (c: Ctx, roles: Role[], col: string) => { const p = c.places(...roles); return p === null ? { sql: '(1=1 OR ?=0)', arg: '' } : { sql: `${col} IN (SELECT value FROM json_each(?))`, arg: JSON.stringify(p) } }
/** Roles that follow a batch through every store, because a recall needs it. */
const chain: Role[] = ['owner', 'safety', 'studio']
/** Where a batch may be followed: everywhere for those roles, else the person's own stores. For movements (m) and orders (o). */
export const whereabouts = (c: Ctx) => ['m.from_loc', 'm.to_loc', 'o.location'].map(col => c.has(...chain) ? { sql: '(1=1 OR ?=0)', arg: '' } : within(c, ['manager', 'warehouse'], col))
const goalRoles: Role[] = ['finance', 'owner', 'manager', 'marketing'], countRoles: Role[] = ['warehouse', 'manager', 'cashier'], shelfRoles: Role[] = ['manager', 'cashier', 'adviser', 'marketing', 'owner'], planners: Role[] = ['manager', 'marketing', 'owner', 'finance', 'buyer', 'channels'], dispatchRoles: Role[] = ['warehouse', 'manager', 'cashier', 'adviser'], returnRoles: Role[] = ['cashier', 'manager', 'care', 'warehouse', 'safety', 'owner'], shiftRoles: Role[] = ['manager', 'finance', 'owner'], lossRoles: Role[] = readers, buyRoles: Role[] = ['buyer', 'finance', 'manager', 'warehouse', 'owner'], sampleRoles: Role[] = ['adviser', 'cashier', 'manager', 'warehouse', 'studio', 'buyer', 'owner', 'finance'], traceRoles: Role[] = ['safety', 'owner', 'manager', 'warehouse', 'studio']

/** Arrivals fill the earliest promised day first, so `left` is what each day still owes. */
export const awaited = (l: Row) => { let got = l.received as number; return (JSON.parse(l.schedule) as { day: string; units: number }[]).sort((a, b) => a.day < b.day ? -1 : 1).map(x => { const n = Math.min(got, x.units); got -= n; return { ...x, left: x.units - n } }) }

/** Units sold after returns in the last 90 days, what that is a day, and when the first goods came. A product that came later is measured over its own days, at least two weeks. Trade parcels belong to a quote and are left out. */
export async function paceOf(c: Ctx, skus: string[]) {
  const mine = JSON.stringify([...new Set(skus)]), [sales, first] = skus.length ? await Promise.all([
    // A vial also leaves inside a set, so the sets that were sold count for their parts.
    c.db.all(`WITH sold AS MATERIALIZED (SELECT x.sku,sum(x.fulfilled-x.returned) n FROM orders o INDEXED BY orders_recent CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.at>?2 AND x.fulfilled>0 GROUP BY 1)
      SELECT sku,sum(n) n FROM (SELECT sku,n FROM sold UNION ALL SELECT r.component,w.n*r.units FROM sold w JOIN recipe r ON r.entity=?1 AND r.kit=w.sku AND r.edition=(SELECT max(edition) FROM recipe q WHERE q.entity=r.entity AND q.kit=r.kit)) WHERE sku IN (SELECT value FROM json_each(?3)) GROUP BY 1`, c.entity, c.now - 90 * DAY, mine),
    c.db.all('SELECT sku,min(received_at) at FROM lot WHERE entity=?1 AND sku IN (SELECT value FROM json_each(?2)) GROUP BY sku', c.entity, mine)]) : [[], []]
  return new Map(first.map(f => { const sold = Math.max(0, sales.find(x => x.sku === f.sku)?.n ?? 0); return [f.sku as string, { sold, first: f.at as number, day: sold / Math.min(90, Math.max(14, (c.now - f.at) / DAY)) }] }))
}

export const storeViews: Record<string, View> = {
  /** Goods a till could sell that nobody bought for 30, 60 or 90 days, though they were there all that time. A warehouse sells nothing itself, so its goods stand still when no store sold them. */
  standing: {
    roles: ['buyer', 'manager', 'owner', 'warehouse'], async run(c, p) {
      const days = [30, 60, 90].includes(+(p.days ?? 60)) ? +(p.days ?? 60) : 60, since = c.now - days * DAY, mine = c.places('buyer', 'manager', 'owner', 'warehouse'), sees = (id: string) => !mine || mine.includes(id)
      const [here, went] = await Promise.all([
        c.db.all(`SELECT f.sku,f.location,f.qty units,l.name store,l.kind='warehouse' depot,k.code,k.kind,k.volume_ul,z.name,${ground('z')} FROM free_stock f JOIN sku k ON k.id=f.sku JOIN scent z ON z.id=k.scent JOIN location l ON l.id=f.location WHERE f.entity=? AND f.qty>0 AND k.kind IN ${sellable}`, c.entity),
        c.db.all('SELECT x.sku,o.location,l.name store,sum(x.fulfilled) n FROM orders o INDEXED BY orders_recent CROSS JOIN order_line x ON x.order_id=o.id JOIN location l ON l.id=o.location WHERE o.entity=? AND o.at>? AND x.fulfilled>0 GROUP BY 1,2', c.entity, since)])
      const by = new Map<string, Row[]>(); for (const r of went) by.set(r.sku, [...by.get(r.sku) ?? [], r])
      const quiet = here.filter(r => sees(r.location) && !(by.get(r.sku) ?? []).some(s => r.depot || s.location === r.location)); if (!quiet.length) return { days, over: 0, items: [] }
      // Only what is left is followed through its lots: when units last came to be sold there, and whether sets were made of them.
      const facts = await c.db.all(`SELECT v.value->>0 sku,v.value->>1 location,
        (SELECT max(m.at) FROM lot y CROSS JOIN movement m INDEXED BY movement_lot ON m.entity=y.entity AND m.lot=y.id WHERE y.entity=?1 AND y.sku=v.value->>0 AND ((m.to_loc=v.value->>1 AND m.to_bucket='available' AND m.reason<>'count' AND COALESCE(m.from_bucket,'') NOT IN ('reserved','picked','exception')) OR (m.from_loc=v.value->>1 AND m.reason='assemble'))) came,
        (SELECT min(y.expiry) FROM lot y CROSS JOIN stock s ON s.entity=y.entity AND s.lot=y.id AND s.location=v.value->>1 AND s.bucket='available' AND s.qty>0 WHERE y.entity=?1 AND y.sku=v.value->>0 AND y.state='released' AND y.expiry>?3) expiry,
        (SELECT max(o.at) FROM order_line x INDEXED BY line_sku CROSS JOIN orders o ON o.id=x.order_id WHERE x.entity=?1 AND x.sku=v.value->>0 AND x.fulfilled>0 AND o.location=v.value->>1) sold FROM json_each(?2) v`, c.entity, JSON.stringify(quiet.map(r => [r.sku, r.location])), c.now + 30 * DAY)
      // Old movements can lie in the archive, so an arrival over a year ago is only said to be long ago, moved or not.
      const at = new Map(facts.map(f => [f.sku + f.location, f]))
      const items = quiet.map((r): Row => { const f = at.get(r.sku + r.location)!, best = (by.get(r.sku) ?? []).filter(s => sees(s.location)).sort((a, b) => b.n - a.n || (a.location < b.location ? -1 : 1))[0]; return { ...r, came: f.came > c.now - 365 * DAY ? f.came : null, expiry: f.expiry, sold: f.sold, better: best ? { location: best.location, store: best.store, units: best.n } : null } })
        .filter(r => r.came === null || r.came <= since).sort((a, b) => b.units - a.units || (a.sku + a.location < b.sku + b.location ? -1 : 1))
      return { days, over: Math.max(0, items.length - 300), items: items.slice(0, 300) }
    }
  },
  /** Lots that will not sell out in time: a unit leaves the shelf 30 days before it expires, and the one that expires first is sold first. The pace is that of all stores and channels together over the last 90 days, less for goods that are newer. */
  outlast: {
    wide: true, roles: lossRoles, async run(c) {
      const cost = c.has(...costRoles)
      const rows = await c.db.all(`SELECT l.id lot,l.code lot_code,l.sku,l.expiry,l.ownership,l.unit_cost,k.kind,k.volume_ul,z.name,${ground('z')},sum(s.qty) units,json_group_array(json_object('name',p.name,'units',s.qty)) places FROM location p CROSS JOIN stock s INDEXED BY stock_place ON s.entity=p.entity AND s.location=p.id AND s.bucket='available' AND s.qty>0 JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE p.entity=?1 AND l.state='released' AND l.expiry<?2 AND k.kind IN ${sellable} GROUP BY l.id ORDER BY l.expiry,l.id LIMIT ${RANGE}`, c.entity, c.now + 365 * DAY)
      const pace = await paceOf(c, rows.map(r => r.sku)), gone = new Map<string, number>()
      const items = rows.map(({ unit_cost, places, ...r }): Row => {
        const until = r.expiry - 30 * DAY, day = pace.get(r.sku)?.day ?? 0, used = gone.get(r.sku) ?? 0, sells = Math.min(r.units, Math.max(0, Math.floor(day * Math.max(0, until - c.now) / DAY) - used)), left = r.units - sells
        gone.set(r.sku, used + sells); return { ...r, places: JSON.parse(places), until, month: Math.round(day * 30), left, ...(cost ? { value: r.ownership === 'consignment' ? 0 : left * unit_cost } : {}) }
      }).filter(r => r.left > 0)
      return { currency: c.actor.currency, units: items.reduce((a, r) => a + r.left, 0), ...(cost ? { value: items.reduce((a, r) => a + r.value, 0) } : {}), over: Math.max(0, items.length - 300), items: items.slice(0, 300) }
    }
  },
  /** Units on hold, by what they wait for. */
  asking: { roles: all, run: async (c, p) => ({ items: await asking(c, String(p.id ?? ''), all) }) },
  aside: { roles: readers, run: c => aside(c, within(c, readers, 's.location'), c.has(...costRoles)) },
  /** Units that left stock without a sale in the last 30, 60 or 90 days, with the cause, and units that are missing now. Longer ago is not offered, because old movements can lie in the archive. A receipt that was typed wrong is no loss. */
  losses: {
    roles: lossRoles, async run(c, p) {
      const days = [30, 60, 90].includes(+(p.days ?? 30)) ? +(p.days ?? 30) : 30, cost = c.has(...costRoles), at = within(c, lossRoles, 'm.to_loc'), here = within(c, lossRoles, 's.location'), what = `l.code lot_code,l.ownership,l.unit_cost,k.kind,k.volume_ul,z.name,${ground('z')}`, CAP = 2000
      const [gone, missing, places] = await Promise.all([
        c.db.all(`SELECT m.seq id,m.lot,m.qty,m.to_loc location,m.at,m.reason,m.ref,m.from_bucket,l.expiry,(SELECT b.state FROM trade_back b WHERE b.id=m.ref) trade,${what} FROM movement m INDEXED BY movement_lost JOIN lot l ON l.id=m.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE m.entity=?1 AND m.to_bucket='disposed' AND m.at>?2 AND m.ref NOT LIKE 'miscount:%' AND ${at.sql.replace('?', '?3')} ORDER BY m.at DESC,m.seq DESC LIMIT ${CAP + 1}`, c.entity, c.now - days * DAY, at.arg),
        c.db.all(`SELECT s.lot,s.location,s.qty,${what} FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.bucket='exception' JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE n.entity=?1 AND s.qty>0 AND ${here.sql.replace('?', '?2')} ORDER BY s.qty DESC,s.lot,s.location LIMIT 200`, c.entity, here.arg),
        c.db.all('SELECT id,name FROM location WHERE entity=?', c.entity)])
      const names = new Map(places.map(l => [l.id, l.name]))
      // The bucket the units came from says why. What people typed as a reason is shown as it is and never read as a cause.
      const why = (r: Row) => r.from_bucket === 'sold' ? r.trade && r.trade !== 'lost' ? 'back' : 'parcel' : r.ref !== r.lot ? 'back' : r.from_bucket === 'exception' ? 'missing' : r.from_bucket === 'recall' ? 'recall' : r.expiry <= r.at ? 'expired' : r.from_bucket === 'damaged' ? 'damaged' : 'other'
      // Consigned goods belong to the supplier, so they carry no cost here.
      const seen = ({ unit_cost, from_bucket: _f, trade: _t, expiry: _e, ...r }: Row): Row => ({ ...r, ...(r.ref ? { reason: r.ref === r.lot ? r.reason : '' } : {}), store: names.get(r.location), ...(cost ? { value: r.ownership === 'consignment' ? 0 : unit_cost * r.qty } : {}) })
      const items = gone.slice(0, CAP).map(r => ({ ...seen(r), cause: why(r) } as Row)).map(({ ref: _r, ...r }): Row => r), sum = (key: string) => { const m = new Map<string, Row>(); for (const r of items) { const x = m.get(r[key]) ?? { id: r[key], units: 0, ...(cost ? { value: 0 } : {}) }; x.units += r.qty; if (cost) x.value += r.value; m.set(r[key], x) } return [...m.values()].sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.units - a.units || (a.id < b.id ? -1 : 1)) }
      return { currency: c.actor.currency, days, more: gone.length > CAP, causes: sum('cause'), places: sum('location').map(x => ({ ...x, name: names.get(x.id) })), items: items.slice(0, 200), over: Math.max(0, items.length - 200), missing: missing.map(seen) }
    }
  },
  /** The month's target of each open store beside what it sold, counted as in the report: by the day of the order, tax included, refunds left in. Trade orders belong to no store. */
  /** What an owner or manager wrote for the people of a store, or for everyone. A person sees the notes of the places where they work. */
  notes: { roles: all, async run(c) {
    const at = within(c, all, 'n.location'), mine = c.places('owner', 'manager'), own = within(c, ['owner', 'manager'], 'id')
    const items = (await c.db.all(`SELECT n.id,n.location,l.name store,n.text,n.until,n.at,s.name author,n.staff=?4 own,n.confirm,(SELECT k.at FROM note_seen k WHERE k.note=n.id AND k.staff=?4) seen FROM team_note n INDEXED BY team_note_until JOIN staff s ON s.id=n.staff LEFT JOIN location l ON l.id=n.location WHERE n.entity=?1 AND n.until>=?2 AND (n.location IS NULL OR ${at.sql.replace('?', '?3')}) ORDER BY n.at DESC,n.id`, c.entity, marketDay(c), at.arg, c.actor.staff)).map((n): Row => ({ ...n, own: !!n.own, confirm: !!n.confirm, mine: mine === null || !!n.location && mine.includes(n.location) }))
    // Whoever may remove a note sees who has not confirmed it. Somebody invited who never signed in can't have read it, and the writer has.
    const asked = items.filter(n => n.confirm && n.mine).map(n => n.id), of = asked.length ? await c.db.all(`SELECT n.id note,x.name,EXISTS(SELECT 1 FROM note_seen k WHERE k.note=n.id AND k.staff=x.id) seen FROM team_note n CROSS JOIN staff x WHERE n.id IN (SELECT value FROM json_each(?2)) AND x.entity=?1 AND x.state='active' AND x.id<>n.staff AND (n.location IS NULL OR EXISTS(SELECT 1 FROM staff_grant g WHERE g.staff=x.id AND g.location IN ('*',n.location))) ORDER BY x.name,x.id`, c.entity, JSON.stringify(asked)) : []
    return { items: items.map(n => { const all = of.filter(r => r.note === n.id); return n.confirm && n.mine ? { ...n, readers: all.length, waiting: all.filter(r => !r.seen).map(r => r.name) } : n }), everyone: mine === null, places: mine?.length === 0 ? [] : await c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND ${own.sql} ORDER BY name,id`, c.entity, own.arg) }
  } },
  /** How the team does each job: the guides for everybody and for the places where this person works. A search goes through the steps as well. */
  guides: { roles: all, async run(c, p) {
    const at = within(c, all, 'g.location'), own = within(c, leads, 'id'), everyone = c.wide(...leads), ask = (p.q ?? '').trim().toLowerCase().slice(0, 80).split(/\s+/).filter(Boolean)
    const [rows, places] = await Promise.all([
      c.db.all(`SELECT g.id,g.title,g.steps,l.name store,CASE WHEN k.rev=g.rev THEN 'now' WHEN k.rev IS NOT NULL THEN 'old' END known FROM guide g INDEXED BY guide_place LEFT JOIN location l ON l.id=g.location LEFT JOIN guide_known k ON k.guide=g.id AND k.staff=? WHERE g.entity=? AND (g.location IS NULL OR ${at.sql}) ORDER BY g.title COLLATE NOCASE,g.id`, c.actor.staff, c.entity, at.arg),
      c.has(...leads) ? c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND ${own.sql} ORDER BY name,id`, c.entity, own.arg) : []])
    return { items: rows.filter(g => ask.every(w => `${g.title}\n${g.steps}`.toLowerCase().includes(w))).map(({ steps, ...g }) => ({ ...g, n: steps.split('\n').length })), everyone, places }
  } },
  guide: { roles: all, async run(c, p) {
    const g = await c.db.must('GUIDE_GONE', 'SELECT g.id,g.location,g.title,g.steps,g.rev,g.at,s.name author,l.name store FROM guide g JOIN staff s ON s.id=g.staff LEFT JOIN location l ON l.id=g.location WHERE g.id=? AND g.entity=?', p.id ?? '', c.entity), lead = c.places(...leads)
    if (g.location) c.at(g.location, ...all); const mine = g.location ? lead === null || lead.includes(g.location) : c.wide(...leads), /* Whoever leads one store sees the people of that store, also for a guide that is for everybody. */ of = g.location ? mine ? [g.location] : [] : lead
    const known = await c.db.one('SELECT rev,at FROM guide_known WHERE guide=? AND staff=?', g.id, c.actor.staff)
    const people = of && !of.length ? [] : await c.db.all(`SELECT x.name,CASE WHEN k.rev=?3 THEN 'now' WHEN k.rev IS NOT NULL THEN 'old' ELSE 'no' END known FROM staff x LEFT JOIN guide_known k ON k.guide=?2 AND k.staff=x.id WHERE x.entity=?1 AND x.state='active' AND x.id<>?4 AND EXISTS(SELECT 1 FROM staff_grant r WHERE r.staff=x.id AND (?5 IS NULL OR r.location IN (SELECT value FROM json_each(?5)) OR r.location='*' AND r.role IN ('cashier','adviser','warehouse'))) ORDER BY x.name,x.id LIMIT 500`, c.entity, g.id, g.rev, c.actor.staff, of && JSON.stringify(of))
    return { ...g, mine, known: known && { now: known.rev === g.rev, at: known.at }, people }
  } },
  /** What the people of one store can do, guide by guide, for whoever leads it. */
  skills: { roles: leads, async run(c, p) {
    const at = within(c, leads, 'id'), places = await c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    return on ? { at: on.id, places, ...await skills(c, on.id) } : { places: [], guides: [], people: [] }
  } },
  /** The checklist of one store for today, and for those who lead it what was left on the days before. Without a place it is the first one the person works in. */
  chores: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [], others: [], past: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), today = localDay(on.tz, c.now), first = before(today, LOOK)
    const [all, ticks, guides, fix] = await Promise.all([
      c.db.all('SELECT id,part,task,since,ended,days,(SELECT g.id FROM guide g WHERE g.id=chore.guide) guide FROM chore INDEXED BY chore_place WHERE entity=? AND location=? AND (ended IS NULL OR ended>?) ORDER BY at,id', c.entity, on.id, first),
      c.db.all('SELECT k.day,k.chore,k.at,s.name FROM chore_tick k JOIN staff s ON s.id=k.staff WHERE k.entity=? AND k.location=? AND k.day>=?', c.entity, on.id, leading ? first : today),
      leading ? c.db.all('SELECT id,title FROM guide INDEXED BY guide_place WHERE entity=? AND (location IS NULL OR location=?) ORDER BY title COLLATE NOCASE,id', c.entity, on.id) : [],
      // What the last check found stays for a day after it was put right, so that a wrong tap can be taken back.
      c.db.all('SELECT f.id,f.point,f.note,f.times,f.righted,s.name by FROM check_poor f LEFT JOIN staff s ON s.id=f.staff WHERE f.entity=? AND f.location=? AND (f.righted IS NULL OR f.righted>?) ORDER BY f.righted IS NOT NULL,f.times DESC,f.point,f.id', c.entity, on.id, c.now - DAY)])
    const did = new Map(ticks.map(k => [k.day + k.chore, k])), past = !leading ? [] : Array.from({ length: LOOK }, (_, n) => before(today, n + 1)).flatMap(day => { const due = all.filter(h => h.since <= day && (!h.ended || h.ended > day) && dueOn(h.days, day)), left = due.filter(h => !did.has(day + h.id)); return due.length ? [{ day, due: due.length, left: left.map(h => ({ part: h.part, task: h.task })) }] : [] })
    // What stays undone most often, among the tasks that are still on the list.
    const often = !leading ? [] : all.filter(h => !h.ended).map(h => { const due = Array.from({ length: LOOK }, (_, n) => before(today, n + 1)).filter(day => h.since <= day && dueOn(h.days, day)); return { id: h.id, part: h.part, task: h.task, due: due.length, left: due.filter(day => !did.has(day + h.id)).length } }).filter(h => h.left > 1).sort((a, b) => b.left / b.due - a.left / a.due || b.left - a.left).slice(0, 5)
    const near = places.filter(l => leading && l.id !== on.id && (lead === null || lead.includes(l.id))), full = near.length ? new Set((await c.db.all('SELECT DISTINCT location FROM chore INDEXED BY chore_place WHERE entity=? AND location IN (SELECT value FROM json_each(?)) AND ended IS NULL', c.entity, JSON.stringify(near.map(l => l.id)))).map(r => r.location)) : new Set()
    return { at: on.id, tz: on.tz, day: today, fix, leading, places: places.map(({ id, name }) => ({ id, name })), any: all.some(h => !h.ended), others: leading ? all.filter(h => !h.ended && !dueOn(h.days, today)).map(({ id, part, task, days, guide }) => ({ id, part, task, days, guide })) : [], guides, often, sources: near.filter(l => full.has(l.id)).map(({ id, name }) => ({ id, name })), items: all.filter(h => !h.ended && dueOn(h.days, today)).map(h => { const k = did.get(today + h.id); return { id: h.id, part: h.part, task: h.task, days: h.days, guide: h.guide, done: k ? { at: k.at, by: k.name } : null } }), past }
  } },
  /** What customers left in one store: everything still there, and what left it in the last 90 days. */
  found: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [] }
    return { at: on.id, tz: on.tz, places: places.map(({ id, name }) => ({ id, name })), items: await c.db.all('SELECT f.id,f.thing,f.kept,f.at,s.name by,f.ended,f.ended_at,e.name ended_by FROM found_item f INDEXED BY found_item_place JOIN staff s ON s.id=f.staff LEFT JOIN staff e ON e.id=f.ended_by WHERE f.entity=?1 AND f.location=?2 AND (f.ended_at IS NULL OR f.ended_at>=?3) ORDER BY f.ended_at IS NOT NULL,COALESCE(f.ended_at,f.at) DESC,f.id LIMIT 400', c.entity, on.id, c.now - KEEP) }
  } },
  /** What is broken in one store, and what was repaired in the last 12 months. Each of the person's stores says how much is broken there. */
  faults: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'l.id'), places = await c.db.all(`SELECT l.id,l.name,l.tz,(SELECT count(*) FROM fault f INDEXED BY fault_place WHERE f.entity=l.entity AND f.location=l.id AND f.fixed_at IS NULL) n FROM location l WHERE l.entity=? AND l.state='active' AND ${at.sql} ORDER BY l.kind<>'store',l.name,l.id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [] }
    const lead = c.places(...leads), rows = await c.db.all('SELECT f.id,f.thing,f.wrong,f.stops,f.at,s.name by,f.repair,f.ready,f.fixed_at,e.name fixed_by FROM fault f INDEXED BY fault_place JOIN staff s ON s.id=f.staff LEFT JOIN staff e ON e.id=f.fixed_by WHERE f.entity=?1 AND f.location=?2 AND (f.fixed_at IS NULL OR f.fixed_at>=?3) ORDER BY f.fixed_at IS NOT NULL,f.fixed_at DESC,f.stops DESC,f.at,f.id LIMIT 300', c.entity, on.id, c.now - FIXED)
    return { at: on.id, tz: on.tz, day: localDay(on.tz, c.now), leading: lead === null || lead.includes(on.id), places: places.map(({ id, name, n }) => ({ id, name, n })), items: rows.map(r => ({ ...r, again: !!r.fixed_at && r.fixed_at >= c.now - AGAIN, days: r.fixed_at ? Math.round((Date.parse(localDay(on.tz, r.fixed_at)) - Date.parse(localDay(on.tz, r.at))) / DAY) : null })) }
  } },
  /** Whom one store calls when it needs help. The whole team reads it; whoever leads the store keeps it. */
  helpers: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [] }
    const lead = c.places(...leads)
    return { at: on.id, leading: lead === null || lead.includes(on.id), places, items: await c.db.all('SELECT id,helps,name,phone,note FROM helper INDEXED BY helper_place WHERE entity=? AND location=? ORDER BY helps COLLATE NOCASE,name,id', c.entity, on.id) }
  } },
  /** What one store uses up besides its goods: what ran out first, then what runs low. Each of the person's stores says how much still has to be ordered there. */
  supplies: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'l.id'), places = await c.db.all(`SELECT l.id,l.name,l.tz,(SELECT count(*) FROM store_supply u INDEXED BY store_supply_place WHERE u.entity=l.entity AND u.location=l.id AND u.level<>'enough' AND ${unordered('u.', c.now)}) n FROM location l WHERE l.entity=? AND l.state='active' AND ${at.sql} ORDER BY l.kind<>'store',l.name,l.id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [] }
    const lead = c.places(...leads)
    return { at: on.id, tz: on.tz, wait: WAIT / DAY, leading: lead === null || lead.includes(on.id), many: places.filter(l => lead === null || lead.includes(l.id)).length > 1, places: places.map(({ id, name, n }) => ({ id, name, n })), items: (await c.db.all("SELECT u.id,u.thing,u.level,u.at,s.name by,u.ordered_at,o.name ordered_by FROM store_supply u INDEXED BY store_supply_place JOIN staff s ON s.id=u.staff LEFT JOIN staff o ON o.id=u.ordered_by WHERE u.entity=? AND u.location=? ORDER BY CASE u.level WHEN 'out' THEN 0 WHEN 'low' THEN 1 ELSE 2 END,u.thing,u.id", c.entity, on.id)).map(r => ({ ...r, waited: waited(r, c.now) })) }
  } },
  /** What every store of a lead is short of, the same thing in one row. Stores write their lists themselves, so only the case of the letters and the spaces are overlooked. */
  needs: { roles: leads, async run(c) {
    const at = within(c, leads, 'l.id'), rows = await c.db.all(`SELECT u.id,u.thing,u.level,u.ordered_at,l.name store FROM location l CROSS JOIN store_supply u INDEXED BY store_supply_place ON u.entity=l.entity AND u.location=l.id WHERE l.entity=? AND l.state='active' AND ${at.sql} AND u.level<>'enough' ORDER BY u.thing COLLATE NOCASE,l.name,u.id`, c.entity, at.arg), of = new Map<string, Row>()
    for (const { thing, ...r } of rows) { const k = thing.trim().replace(/\s+/g, ' ').toLowerCase(), g = of.get(k) ?? { thing, stores: [] }; g.stores.push({ ...r, waited: waited(r, c.now) }); of.set(k, g) }
    const items = [...of.values()], left = (g: Row) => g.stores.filter((r: Row) => !r.ordered_at || r.waited), rank = (g: Row) => !left(g).length ? 2 : left(g).some((r: Row) => r.level === 'out') ? 0 : 1
    return { items: items.sort((a, b) => rank(a) - rank(b)) }
  } },
  /** When one store is open: its usual week and the days ahead that differ. */
  hours: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz,kind FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [] }
    const lead = c.places(...leads), today = localDay(on.tz, c.now), hours = hoursOf(await c.db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', c.entity, on.id), today), shut = (hours?.days ?? []).filter(d => !d.open).map(d => d.day)
    // Who still counts on a day that is closed now: guests with a booked visit, customers who said they would collect their order, and people who are planned to work.
    const [visits, orders, planned] = shut.length ? await Promise.all([
      c.db.all("SELECT starts,booked FROM slot INDEXED BY slot_time WHERE entity=? AND service IN ('consultation','refill') AND starts>? AND starts<? AND location=? AND state='open' AND booked>0", c.entity, c.now, Date.parse(shut.at(-1)!) + DAY, on.id),
      c.db.all("SELECT json_extract(gift,'$.coming') day FROM orders INDEXED BY orders_open WHERE entity=? AND state='open' AND location=? AND fulfil='pickup' AND json_extract(gift,'$.coming') IN (SELECT value FROM json_each(?))", c.entity, on.id, JSON.stringify(shut)),
      c.db.all('SELECT day,count(DISTINCT staff) n FROM roster INDEXED BY roster_place WHERE entity=? AND location=? AND day>=? AND day<=? GROUP BY day', c.entity, on.id, shut[0], shut.at(-1))]) : [[], [], []]
    const meets = shut.map(day => ({ day, guests: visits.filter(v => localDay(on.tz, v.starts) === day).reduce((n, v) => n + v.booked, 0), orders: orders.filter(o => o.day === day).length, ...Object.fromEntries(planned.filter(r => r.day === day).map(r => ['staff', r.n as number])) }) as Row).filter(d => d.guests || d.orders || d.staff)
    return { at: on.id, day: today, store: on.kind === 'store', leading: lead === null || lead.includes(on.id), places: places.map(({ id, name }) => ({ id, name })), hours, meets, place: await c.db.one('SELECT street,near,phone FROM store_place WHERE entity=? AND location=?', c.entity, on.id) }
  } },
  /** Who works in one store in one week, and when this person works next in any store. Those who lead the store also get the people they can plan, who asks for days off and who is away. Days off are nobody else's business. */
  roster: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz,kind FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [], mine: [], off: [], offers: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), today = localDay(on.tz, c.now), first = monday(/^2[01]\d\d-\d\d-\d\d$/.test(p.week ?? '') && Date.parse(p.week!) ? p.week! : today)
    const last = before(first, -6), [items, mine, offers, off, people, asks, away, open, changes, answers] = await Promise.all([
      c.db.all('SELECT r.id,r.staff,s.name,r.day,r.begins,r.until,r.staff=?5 own,r.offered_at IS NOT NULL offered FROM roster r INDEXED BY roster_place JOIN staff s ON s.id=r.staff WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<=?4 ORDER BY r.day,r.begins,s.name,r.id', c.entity, on.id, first, last, c.actor.staff),
      c.db.all('SELECT r.id,r.day,r.begins,r.until,l.name place,l.tz,r.offered_at IS NOT NULL offered,k.name taker FROM roster r INDEXED BY roster_staff JOIN location l ON l.id=r.location LEFT JOIN staff k ON k.id=r.taker WHERE r.staff=? AND r.day>=? AND r.day<=? ORDER BY r.day,r.begins', c.actor.staff, today, before(today, -13)),
      c.db.all('SELECT r.id,r.day,r.begins,r.until,s.name,r.taker,k.name taker_name,r.taker=?4 taking,r.taker<>?4 decide FROM roster r INDEXED BY roster_offered JOIN staff s ON s.id=r.staff LEFT JOIN staff k ON k.id=r.taker WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.offered_at IS NOT NULL AND r.staff<>?4 ORDER BY r.day,r.begins,r.id LIMIT 100', c.entity, on.id, today, c.actor.staff),
      c.db.all('SELECT id,first,last,state FROM day_off INDEXED BY day_off_staff WHERE staff=? AND last>=? ORDER BY first,id', c.actor.staff, today),
      leading ? c.db.all(`SELECT x.id,x.name FROM staff x WHERE x.entity=?1 AND ${works('x.id', '?2')} ORDER BY x.name,x.id LIMIT 300`, c.entity, on.id) : [],
      leading ? c.db.all(`SELECT f.id,f.staff,s.name,f.first,f.last,f.at,(SELECT count(*) FROM roster r WHERE r.staff=f.staff AND r.day>=f.first AND r.day<=f.last) planned FROM day_off f INDEXED BY day_off_open JOIN staff s ON s.id=f.staff WHERE f.entity=?1 AND f.state='pending' AND f.staff<>?3 AND ${works('f.staff', '?2')} ORDER BY f.first,f.at LIMIT 100`, c.entity, on.id, c.actor.staff) : [],
      leading ? c.db.all(`SELECT f.id,s.name,f.first,f.last FROM day_off f INDEXED BY day_off_last JOIN staff s ON s.id=f.staff WHERE f.entity=?1 AND f.last>=?3 AND f.first<=?4 AND f.state='approved' AND ${works('f.staff', '?2')} ORDER BY s.name,f.id`, c.entity, on.id, first, last) : [],
      c.db.all('SELECT day,begins,until FROM open_hours WHERE entity=? AND location=?', c.entity, on.id),
      c.db.all('SELECT n.id,n.kind,n.day,n.begins,n.until,l.name place FROM roster_news n INDEXED BY roster_news_staff JOIN location l ON l.id=n.location WHERE n.staff=? AND n.day>=? ORDER BY n.day,n.begins,n.id LIMIT 200', c.actor.staff, dayIn(c.actor.market, c.now)),
      c.db.all("SELECT id,CASE state WHEN 'approved' THEN 'off_yes' ELSE 'off_no' END kind,first day,last FROM day_off INDEXED BY day_off_told WHERE staff=? AND told=0 AND last>=? ORDER BY first,id LIMIT 200", c.actor.staff, dayIn(c.actor.market, c.now))])
    const news = [...changes, ...answers].sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0).slice(0, 200)
    const hours = hoursOf(open, first), booked = await guests(c, asks, on.tz)
    return { at: on.id, store: on.kind === 'store', day: today, week: first, leading, places: places.map(({ id, name }) => ({ id, name })), name: on.name, items, mine: mine.map(({ tz, ...r }) => ({ ...r, starts: Date.parse(`${r.day}T${r.begins}Z`) - aheadOf(c, tz) * 1000, ends: Date.parse(`${r.day}T${r.until}Z`) - aheadOf(c, tz) * 1000 })), offers: offers.map(r => ({ ...r, taking: !!r.taking, decide: leading && !!r.decide })), off, people, asks: asks.map(({ staff, ...a }) => ({ ...a, guests: booked.get(a.id) ?? 0 })), away, ...(news.length ? { news } : {}), open: hours && hours.week.map((_, n) => openOn(hours, before(first, -n))) }
  } },
  /** This person's own working day for the start page: whether they are at work, what is planned for today and with whom, or else when they work next. */
  myday: { roles: crew, async run(c) {
    const day = localDay('UTC', c.now), [now, mine] = await Promise.all([
      c.db.one('SELECT a.id,a.came,l.name place,l.tz FROM attendance a INDEXED BY attendance_staff JOIN location l ON l.id=a.location WHERE a.staff=? AND a.came>? AND a.left_at IS NULL', c.actor.staff, c.now - LONGEST),
      c.db.all("SELECT r.location,l.name place,l.tz,r.day,r.begins,r.until FROM roster r INDEXED BY roster_staff JOIN location l ON l.id=r.location AND l.state='active' WHERE r.staff=? AND r.day>=? AND r.day<=? ORDER BY r.day,r.begins LIMIT 60", c.actor.staff, before(day, 1), before(day, -14))])
    // Each store has its own clock, so what is still ahead is decided there.
    const ahead = mine.map((r): Row => { const at = new Date(c.now + aheadOf(c, r.tz) * 1000).toISOString(); return { ...r, today: r.day === at.slice(0, 10), over: r.day < at.slice(0, 10) || r.day === at.slice(0, 10) && r.until <= at.slice(11, 16) } }).filter(r => !r.over), first = ahead[0]
    const same = first?.today ? await c.db.all('SELECT DISTINCT s.name FROM roster r INDEXED BY roster_place JOIN staff s ON s.id=r.staff WHERE r.entity=? AND r.location=? AND r.day=? AND r.staff<>? AND r.begins<? AND r.until>? ORDER BY s.name', c.entity, first.location, first.day, c.actor.staff, first.until, first.begins) : []
    return { now, next: first ? { location: first.location, place: first.place, day: first.day, begins: first.begins, until: first.until, today: first.today, beside: same.map(s => s.name) } : null }
  } },
  /** Who worked in one store in one week, beside the plan. Everybody sees their own hours, and those who lead the store see everybody's and the starts that nobody stopped. */
  attendance: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz,kind FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [], planned: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), today = localDay(on.tz, c.now), first = monday(/^2[01]\d\d-\d\d-\d\d$/.test(p.week ?? '') && Date.parse(p.week!) ? p.week! : today), last = before(first, -6), only = leading ? null : c.actor.staff
    const [now, items, planned, forgotten, people, gone] = await Promise.all([
      c.db.one('SELECT a.id,a.came,l.name place,l.tz FROM attendance a INDEXED BY attendance_staff JOIN location l ON l.id=a.location WHERE a.staff=? AND a.came>? AND a.left_at IS NULL', c.actor.staff, c.now - LONGEST),
      c.db.all('SELECT a.id,a.staff,s.name,a.day,a.came,a.left_at,a.first_came,a.first_left,f.name fixed_by,a.staff=?5 own FROM attendance a INDEXED BY attendance_place JOIN staff s ON s.id=a.staff LEFT JOIN staff f ON f.id=a.fixed_by WHERE a.entity=?1 AND a.location=?2 AND a.day>=?3 AND a.day<=?4 AND (?6 IS NULL OR a.staff=?6) ORDER BY s.name,a.staff,a.came', c.entity, on.id, first, last, c.actor.staff, only),
      c.db.all('SELECT r.staff,s.name,r.day,r.begins,r.until FROM roster r INDEXED BY roster_place JOIN staff s ON s.id=r.staff WHERE r.entity=?1 AND r.location=?2 AND r.day>=?3 AND r.day<=?4 AND (?5 IS NULL OR r.staff=?5) ORDER BY s.name,r.staff,r.day,r.begins', c.entity, on.id, first, last, only),
      leading ? c.db.all('SELECT a.id,a.staff,s.name,a.day,a.came FROM attendance a INDEXED BY attendance_open JOIN staff s ON s.id=a.staff WHERE a.entity=?1 AND a.location=?2 AND a.left_at IS NULL AND a.came<=?3 AND a.staff<>?4 ORDER BY a.came LIMIT 100', c.entity, on.id, c.now - LONGEST, c.actor.staff) : [],
      leading ? c.db.all(`SELECT x.id,x.name FROM staff x WHERE x.entity=?1 AND x.id<>?3 AND ${works('x.id', '?2')} ORDER BY x.name,x.id LIMIT 300`, c.entity, on.id, c.actor.staff) : [],
      c.db.all('SELECT g.id,s.name,g.day,g.came,g.left_at,g.reason,b.name by FROM attendance_gone g INDEXED BY attendance_gone_place JOIN staff s ON s.id=g.staff JOIN staff b ON b.id=g.gone_by WHERE g.entity=?1 AND g.location=?2 AND g.day>=?3 AND g.day<=?4 AND (?5 IS NULL OR g.staff=?5) ORDER BY g.came,g.id LIMIT 200', c.entity, on.id, first, last, only)])
    return { at: on.id, tz: on.tz, day: today, week: first, leading, shop: on.kind === 'store', places: places.map(({ id, name }) => ({ id, name })), now, items, planned, forgotten, people, gone }
  } },
  /** One day of one store on a page, for whoever leads it. */
  daypage: { roles: leads, async run(c, p) {
    const at = within(c, leads, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [] }
    const today = localDay(on.tz, c.now), first = before(today, DAYS_BACK), day = /^2[01]\d\d-\d\d-\d\d$/.test(p.day ?? '') && Date.parse(p.day!) && p.day! >= first && p.day! <= today ? p.day! : today
    return { ...await daypage(c, on.id, on.tz, day, today), first, name: on.name, places: places.map(({ id, name }) => ({ id, name })) }
  } },
  /** What to look at in a store, and what was found there in the last checks. */
  inspect: { roles: leads, async run(c, p) {
    const at = within(c, leads, 'id'), places = await c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], points: [], past: [] }
    const [points, right, past] = await Promise.all([c.db.all('SELECT id,point FROM check_point INDEXED BY check_point_entity WHERE entity=? ORDER BY at,id', c.entity), c.db.all('SELECT f.id,f.times,f.righted,s.name by FROM check_poor f LEFT JOIN staff s ON s.id=f.staff WHERE f.entity=? AND f.location=?', c.entity, on.id), c.db.all('SELECT k.id,k.day,s.name by,k.fine,k.points,k.marks FROM store_check k INDEXED BY store_check_place JOIN staff s ON s.id=k.staff WHERE k.entity=? AND k.location=? ORDER BY k.at DESC,k.id LIMIT 20', c.entity, on.id)])
    const read = past.map(({ marks, ...k }): Row => ({ ...k, poor: (JSON.parse(marks) as Row[]).filter(m => !m.fine).map(({ id, point, note }) => ({ id, point, note })) })), last = new Map((read[0]?.poor as Row[] ?? []).map(m => [m.id, m.note]))
    return { at: on.id, places, everyone: c.wide(...leads), points: points.map(q => { const f = right.find(r => r.id === q.id); return { ...q, last: last.get(q.id) ?? null, times: f?.times ?? 0, right: f?.righted ? { at: f.righted, by: f.by } : null } }), past: read }
  } },
  /** Every store that this person leads, as it is right now. */
  storesnow: { roles: leads, async run(c) {
    const at = within(c, leads, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg)
    return places.length ? storesNow(c, places) : { items: [] }
  } },
  /** Till sales for each hour worked in one store. It names nobody: it is about the store's days, not about a person. */
  hourly: { roles: leads, async run(c, p) {
    const at = within(c, leads, 'id'), l = await c.db.one(`SELECT id,tz FROM location WHERE id=? AND entity=? AND kind='store' AND ${at.sql}`, p.at, c.entity, at.arg); need(l, 'LOCATION', 403)
    return hourly(c, l!.id, l!.tz)
  } },
  /** The hours of one store in one month, for each person. Everybody sees their own, and whoever leads the store sees everybody's. */
  monthhours: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), l = await c.db.one(`SELECT id,tz FROM location WHERE id=? AND entity=? AND state='active' AND ${at.sql}`, p.at, c.entity, at.arg); need(l, 'LOCATION', 403)
    const lead = c.places(...leads); return monthHours(c, l!.id, l!.tz, p.ym, lead === null || lead.includes(l!.id) ? null : c.actor.staff)
  } },
  /** What customers asked for in vain, most asked first, counted over 90 days in every store of the company. Only whoever chooses the range sees in which stores. A person who works in no store can read it and count nothing. */
  wishes: { roles: [...askers, 'buyer'], async run(c, p) {
    const at = within(c, askers, 'id'), choosing = c.wide(...choosers), places = c.has(...askers) ? await c.db.all(`SELECT id,name FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg) : [], on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    const [all, asks, mine] = await Promise.all([
      c.db.all('SELECT w.id,w.thing,w.at,w.answer,w.said,w.answered_at,s.name answered_by FROM wish w LEFT JOIN staff s ON s.id=w.answered_by WHERE w.entity=?', c.entity),
      c.db.all('SELECT a.wish,l.name,count(*) n,max(a.at) last FROM wish_ask a INDEXED BY wish_ask_at JOIN location l ON l.id=a.location AND l.entity=a.entity WHERE a.entity=? AND a.at>? GROUP BY a.wish,a.location ORDER BY n DESC,l.name', c.entity, c.now - WISHED),
      c.db.all('SELECT DISTINCT wish FROM wish_ask INDEXED BY wish_ask_at WHERE entity=? AND at>? AND staff=?', c.entity, c.now - SLIP, c.actor.staff)])
    const by = new Map<string, Row[]>(); for (const a of asks) by.set(a.wish, [...by.get(a.wish) ?? [], a]); const slip = new Set(mine.map(m => m.wish))
    return { at: on?.id, choosing, places, items: all.map((w): Row => { const of = by.get(w.id) ?? []; return { ...w, n: of.reduce((s, a) => s + a.n, 0), last: Math.max(0, ...of.map(a => a.last)) || null, back: slip.has(w.id), ...(choosing ? { stores: of.map(({ name, n }) => ({ name, n })) } : {}) } }).sort((a, b) => b.n - a.n || (b.last ?? 0) - (a.last ?? 0) || (a.thing < b.thing ? -1 : 1)) }
  } },
  /** Visitors of one store today, and for those who lead it how many bought in the last four weeks. Receipts count only in hours in which visitors were counted, so a morning without a count does not make the share look better. */
  footfall: { roles: doors, async run(c, p) {
    const at = within(c, doors, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], hours: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), today = localDay(on.tz, c.now), off = Math.round((Date.parse(new Date(c.now).toLocaleString('sv-SE', { timeZone: on.tz }).replace(' ', 'T') + 'Z') - c.now) / HOUR), start = Date.parse(today) / HOUR - off, first = leading ? start - 27 * 24 : start
    const [seen, sold] = await Promise.all([
      c.db.all('SELECT hour,n FROM footfall WHERE entity=? AND location=? AND hour>=? AND n>0 ORDER BY hour', c.entity, on.id, first),
      leading ? c.db.all("SELECT o.at/3600000 hour,count(*) n FROM orders o INDEXED BY orders_day WHERE o.entity=? AND o.day>=? AND o.location=? AND o.origin='pos' AND EXISTS(SELECT 1 FROM order_line l WHERE l.order_id=o.id AND l.fulfilled>0) GROUP BY 1", c.entity, before(today, 28), on.id) : []])
    const receipts = new Map(sold.map(r => [r.hour, r.n])), by = (key: (h: number) => string | number, name: string) => { const m = new Map<string | number, Row>(); for (const r of seen) { const k = key(r.hour), x = m.get(k) ?? { [name]: k, visitors: 0, receipts: 0 }; x.visitors += r.n; x.receipts += receipts.get(r.hour) ?? 0; m.set(k, x) } return [...m.values()] }
    return { at: on.id, leading, from: start, places: places.map(({ id, name }) => ({ id, name })), hours: seen.filter(r => r.hour >= start), ...(leading ? { days: by(h => new Date((h + off) * HOUR).toISOString().slice(0, 10), 'day').reverse(), clock: by(h => (h + off) % 24, 'hour').sort((a, b) => a.hour - b.hour) } : {}) }
  } },
  /** Tasks for one day in one store: what is open, and what was done in the last week. */
  errands: { roles: crew, async run(c, p) {
    const at = within(c, crew, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND ${at.sql} ORDER BY kind<>'store',name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [], people: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), pick = 'SELECT e.id,e.task,e.due,e.staff,s.name,e.staff=?3 own,e.done_at,k.name done_name FROM errand e INDEXED BY errand_place LEFT JOIN staff s ON s.id=e.staff LEFT JOIN staff k ON k.id=e.done_by WHERE e.entity=?1 AND e.location=?2 AND e.done_at'
    const [open, done, people] = await Promise.all([c.db.all(`${pick} IS NULL ORDER BY e.due,e.staff IS ?3 DESC,e.at,e.id`, c.entity, on.id, c.actor.staff), c.db.all(`${pick}>?4 ORDER BY e.done_at DESC,e.id LIMIT 60`, c.entity, on.id, c.actor.staff, c.now - SHOWN), leading ? c.db.all(`SELECT x.id,x.name FROM staff x WHERE x.entity=?1 AND ${works('x.id', '?2')} ORDER BY x.name,x.id LIMIT 300`, c.entity, on.id) : []])
    return { at: on.id, tz: on.tz, day: localDay(on.tz, c.now), leading, places: places.map(({ id, name }) => ({ id, name })), people, items: [...open, ...done].map(r => ({ ...r, own: !!r.own })) }
  } },
  /** Who waits in one store now, and for its lead how long guests waited on the days before. */
  queue: { roles: doors, async run(c, p) {
    const at = within(c, doors, 'id'), places = await c.db.all(`SELECT id,name,tz FROM location WHERE entity=? AND state='active' AND kind='store' AND ${at.sql} ORDER BY name,id`, c.entity, at.arg), on = p.at ? places.find(l => l.id === p.at) : places[0]; need(on || !p.at, 'LOCATION', 403)
    if (!on) return { places: [], items: [] }
    const lead = c.places(...leads), leading = lead === null || lead.includes(on.id), today = localDay(on.tz, c.now)
    const [items, days] = await Promise.all([
      c.db.all('SELECT w.id,w.n,w.party,w.want,w.at,w.state,w.called_at,w.ended_at,s.name by FROM waiting w INDEXED BY waiting_number LEFT JOIN staff s ON s.id=w.staff WHERE w.entity=? AND w.location=? AND w.day=? ORDER BY w.n', c.entity, on.id, today),
      // Whoever was never called by the end of the day has left as well.
      leading ? c.db.all("SELECT day,count(*) n,avg(CASE WHEN called_at IS NOT NULL THEN called_at-at END) wait,sum(state IN ('waiting','left')) gone FROM waiting INDEXED BY waiting_number WHERE entity=? AND location=? AND day<? AND day>=? GROUP BY day ORDER BY day DESC", c.entity, on.id, today, before(today, LINES)) : []])
    // What the last guests waited says more about now than the whole day does.
    const last = items.filter(r => r.called_at).sort((a, b) => b.called_at - a.called_at).slice(0, 5), mins = (ms: number) => Math.round(ms / 60000)
    return { at: on.id, tz: on.tz, now: c.now, places: places.map(({ id, name }) => ({ id, name })), items, usual: last.length ? mins(last.reduce((a, r) => a + r.called_at - r.at, 0) / last.length) : null, ...(leading ? { days: days.map(r => ({ ...r, wait: r.wait === null ? null : mins(r.wait) })) } : {}) }
  } },
  goals: { roles: goalRoles, async run(c, p) {
    const today = marketDay(c), ym = isMonth(p.ym) ? p.ym! : today.slice(0, 7), days = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate(), at = within(c, goalRoles, 'l.id')
    const items = await c.db.all(`WITH won AS MATERIALIZED (SELECT o.location,sum(x.net*x.fulfilled/x.qty) n FROM orders o INDEXED BY orders_day CROSS JOIN order_line x ON x.order_id=o.id WHERE o.entity=?1 AND o.day BETWEEN ?2||'-01' AND ?2||'-31' AND x.fulfilled>0 GROUP BY 1)
      SELECT l.id,l.name,g.amount goal,COALESCE(w.n,0) sales FROM location l LEFT JOIN goal g ON g.entity=l.entity AND g.location=l.id AND g.ym=?2 LEFT JOIN won w ON w.location=l.id WHERE l.entity=?1 AND l.kind='store' AND (l.state='active' OR g.amount IS NOT NULL) AND (${at.sql.replace('?', '?3')}) ORDER BY l.name,l.id`, c.entity, ym, at.arg)
    // Today still counts as a day to sell on.
    const left = ym > today.slice(0, 7) ? days : ym < today.slice(0, 7) ? 0 : days - +today.slice(8) + 1
    return { currency: c.actor.currency, ym, days, left, open: ym >= today.slice(0, 7), items }
  } },
  /** The orders of one month that carry a creator's code: the promotion with that code, or the name a marketplace gave the line. Only days of the agreement count, and what came back is taken off. */
  'creator.sales': { wide: true, roles: ['marketing', 'owner'], async run(c, p) {
    const d = await c.db.must('CREATOR', "SELECT id,data FROM doc WHERE id=? AND entity=? AND kind='creator'", p.id, c.entity), x = JSON.parse(d.data), code = String(x.affiliate ?? '').trim().toUpperCase(), ym = isMonth(p.ym) ? p.ym! : marketDay(c).slice(0, 7), base = { currency: c.actor.currency, ym, linked: !!code }
    if (!code) return base
    const from = x.starts > ym + '-01' ? x.starts : ym + '-01', to = x.expires < ym + '-31' ? x.expires : ym + '-31', cap = 1000
    const [promos, others] = await Promise.all([
      c.db.all("SELECT id FROM doc WHERE entity=? AND kind='promotion' AND upper(trim(json_extract(data,'$.code')))=?", c.entity, code),
      c.db.all("SELECT DISTINCT json_extract(data,'$.creator') name FROM doc WHERE entity=?1 AND kind='creator' AND id<>?2 AND state NOT IN ('retired','rejected') AND upper(trim(json_extract(data,'$.affiliate')))=?3 AND json_extract(data,'$.starts')<=?5 AND json_extract(data,'$.expires')>=?4 ORDER BY 1 LIMIT 10", c.entity, d.id, code, x.starts, x.expires)])
    const found = from > to ? [] : await c.db.all(`SELECT o.id,o.number,o.day,o.origin FROM orders o INDEXED BY orders_day WHERE o.entity=?1 AND o.day BETWEEN ?2 AND ?3 AND (EXISTS(SELECT 1 FROM ext_line e WHERE e.order_id=o.id AND upper(trim(e.attribution))=?4)
      OR EXISTS(SELECT 1 FROM order_line l JOIN json_each(l.snapshot,'$.parts') e WHERE l.order_id=o.id AND json_extract(e.value,'$.id') IN (SELECT value FROM json_each(?5)))) AND EXISTS(SELECT 1 FROM order_line l WHERE l.order_id=o.id AND l.fulfilled>0) ORDER BY o.day DESC,o.at DESC LIMIT ${cap + 1}`, c.entity, from, to, code, JSON.stringify(promos.map(r => r.id)))
    // A month is paid at the share that was agreed to last by its end, so a new version neither counts before it is approved nor changes earlier months.
    const terms = await c.db.all("SELECT at,json_extract(data,'$.share_bp') share FROM doc_rev WHERE id=? AND state='approved' ORDER BY at,rev", d.id), share = (terms.filter(r => dayIn(c.actor.market, r.at).slice(0, 7) <= ym).at(-1) ?? terms[0])?.share as number | null | undefined
    const { items: orders, more } = cut(found, cap), sums = new Map(orders.map((o): [string, Row] => [o.id, { ...o, units: 0, returned: 0, sales: 0 }]))
    if (orders.length) for (const r of await c.db.all(sold + ' AND o.id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(orders.map(o => o.id)))) { const s = sums.get(r.order_id)!; s.units += r.fulfilled; s.returned += r.returned; s.sales += earned(r).sales }
    const items = [...sums.values()], sum = (k: string) => items.reduce((a, r) => a + r[k], 0)
    return { ...base, code, promotion: promos.length > 0, shared: others.map(r => r.name), orders: items.length, units: sum('units'), returned: sum('returned'), sales: sum('sales'), ...(share ? { share_bp: share, ...(more ? {} : { earned: Math.max(0, Math.floor(sum('sales') * share / 10000)) }) } : {}), items, more }
  } },
  scent: {
    roles: all, async run(c, p) {
      const x = await c.db.must('SCENT', 'SELECT s.*,h.name house_name,h.kind house_kind FROM scent s JOIN house h ON h.id=s.house WHERE s.id=? AND s.entity=?', p.id, c.entity)
      const next = c.has('buyer', 'studio', 'marketing', 'safety', 'owner') ? await c.db.one('SELECT n.id,n.data,n.at,s.name by FROM scent_next n LEFT JOIN staff s ON s.id=n.staff WHERE n.scent=?', x.id) : null
      return { ...x, /** A change that waits to be published. */ next: next && { ...next, data: JSON.parse(next.data) }, copy: await c.db.all('SELECT lang,opening,heart,drydown,story,warning,synonyms FROM scent_copy WHERE scent=? ORDER BY lang', x.id), skus: await c.db.all('SELECT id,code,kind,volume_ul,edition,state FROM sku WHERE scent=? AND entity=? ORDER BY kind,volume_ul', x.id, c.entity) }
    }
  },
  /** What stands on the shelves of one store: every scent it can sell today, with the price of its till. `web` says that the shop shows the scent too, so a code on the card leads somewhere. */
  shelf: {
    roles: shelfRoles, async run(c, p) {
      // A price to come is read by those who read the price list. A till shows today's.
      const today = marketDay(c), asked = p.day && p.day !== today ? p.day : ''; if (asked) { need(c.has(...planners), 'FORBIDDEN', 403); need(/^\d{4}-\d\d-\d\d$/.test(asked) && Date.parse(asked) > Date.parse(today) && Date.parse(asked) <= Date.parse(today) + 84 * DAY, 'INPUT', 400, { field: 'day' }) }
      if (p.location) c.at(p.location, ...shelfRoles)
      const at = within(c, shelfRoles, 'l.id'), stores = await c.db.all(`SELECT l.id,l.name,l.tz FROM location l WHERE l.entity=? AND l.kind='store' AND l.state='active' AND ${at.sql} ORDER BY l.name,l.id`, c.entity, at.arg), store = stores.find(x => x.id === p.location) ?? stores[0]
      if (!store) return { stores, store: null, day: today, today, currency: c.actor.currency, items: [] }
      // The last moment of that day on the store's clock. What differs from today needs a new card, and today what differs from a week ago.
      const ends = asked ? [7, 8, 9].map(h => Date.parse(asked) + DAY - 1 - h * 3600000).find(x => localDay(store.tz, x) === asked && localDay(store.tz, x + 1) !== asked)! : c.now, before = asked ? c.now : c.now - 7 * DAY
      const may = (channel: string) => RELEASED.replaceAll('?1', 'k0.id').replaceAll('?3', `'${channel}'`)
      const rows = await c.db.all(`SELECT k0.id,k0.kind,k0.volume_ul,s0.id scent,s0.name,s0.slug,s0.concentration,s0.family,s0.intensity,s0.brightness,s0.warmth,h0.name house,${ground('s0')},(${may('web')}) web FROM sku k0 JOIN scent s0 ON s0.id=k0.scent JOIN house h0 ON h0.id=s0.house WHERE k0.entity=?2 AND k0.state='active' AND k0.kind IN ${sellable} AND ${freeUnits('?2', '?1', 'k0.id')}>0 AND (${may('pos')}) ORDER BY h0.kind,s0.name,k0.volume_ul LIMIT ${RANGE}`.replaceAll('?4', '?3').replaceAll('?5', '?4'), store.id, c.entity, c.actor.market, c.now)
      const [prices, open, copy] = await Promise.all([pricesFor(c.db, c.entity, rows.map(r => r.id)), c.db.all("SELECT DISTINCT k.scent FROM tester x INDEXED BY tester_open JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku WHERE x.entity=? AND x.state='open' AND x.location=? AND l.state='released'", c.entity, store.id), c.db.all('SELECT scent,lang,opening,heart,drydown FROM scent_copy WHERE scent IN (SELECT value FROM json_each(?)) ORDER BY scent,lang', JSON.stringify([...new Set(rows.map(r => r.scent))]))]), of = new Map<string, Row[]>(), items = new Map<string, Row>()
      for (const x of prices) of.set(x.sku, [...of.get(x.sku) ?? [], x])
      for (const r of rows) {
        const mine = of.get(r.id) ?? [], price = choosePrice(mine, r.id, store.id, 'pos', ends); if (!price) continue
        const x = items.get(r.scent) ?? { id: r.scent, name: r.name, slug: r.slug, house: r.house, concentration: r.concentration, family: r.family, intensity: r.intensity, brightness: r.brightness, warmth: r.warmth, tester: open.some(y => y.scent === r.scent), field: r.field, web: false, copy: copy.filter(y => y.scent === r.scent).map(({ scent, lang, ...y }) => y), sizes: [] }
        x.sizes.push({ id: r.id, kind: r.kind, volume_ul: r.volume_ul, price: price.amount, changed: choosePrice(mine, r.id, store.id, 'pos', before)?.amount !== price.amount }); x.web ||= !!r.web && x.copy.length === 3 && !!choosePrice(mine, r.id, '*', 'web', c.now); items.set(r.scent, x)
      }
      return { stores, store: store.id, day: asked || today, today, currency: c.actor.currency, items: [...items.values()] }
    }
  },
  /** Every sellable variant with the prices in force or planned, without those that a later one replaced. What counts today comes first, then what is planned, soonest first. A variant with none is hidden from sale. */
  prices: {
    roles: ['finance', 'owner', 'manager', 'marketing', 'buyer', 'channels'], async run(c) {
      const [skus, rows] = await Promise.all([
        c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,s.name,h.name house FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house WHERE k.entity=? AND k.state='active' AND k.kind IN ${sellable} ORDER BY h.kind,s.name,k.volume_ul LIMIT ${RANGE}`, c.entity),
        c.db.all("SELECT id,sku,location,channel,amount,currency,starts,ends,state FROM price WHERE entity=? AND state='approved' AND (ends IS NULL OR ends>?) ORDER BY starts DESC,id DESC", c.entity, c.now)])
      const of = new Map<string, Row[]>(); for (const r of rows) of.set(r.sku, [...of.get(r.sku) ?? [], r])
      return { now: c.now, items: skus.map((k): Row => { const all = stages(of.get(k.id) ?? [], c.now), mine = [...all.filter(r => r.stage === 'now'), ...all.filter(r => r.stage === 'later').reverse()]; return { ...k, prices: mine, live: mine.some(r => r.stage === 'now') } }) }
    }
  },
  /** Market evidence per sellable variant, with what runs out soon. */
  compliance: {
    roles: ['safety', 'studio', 'buyer', 'owner', 'manager', 'marketing'], async run(c) {
      const items = await c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,s.name,s.state scent_state,h.name house,h.kind house_kind,d.id dossier,d.state,d.expires,p.state supplier_state,p.expires supplier_expires
        FROM sku k JOIN scent s ON s.id=k.scent JOIN house h ON h.id=s.house
        LEFT JOIN doc d ON d.id=(SELECT id FROM doc WHERE entity=k.entity AND kind=?2 AND subject=k.id ORDER BY (state='approved') DESC,updated DESC LIMIT 1)
        LEFT JOIN doc p ON h.kind='partner' AND p.id=(SELECT id FROM doc WHERE entity=k.entity AND kind='supplier' AND subject=h.id ORDER BY (state='approved') DESC,updated DESC LIMIT 1)
        WHERE k.entity=?1 AND k.state='active' AND k.kind IN ${sellable} ORDER BY h.kind,s.name,k.volume_ul LIMIT ${RANGE}`, c.entity, 'dossier.' + c.actor.market)
      return { soon: c.now + 60 * DAY, now: c.now, items, renewals: await c.db.all(`SELECT id,kind,subject,state,expires FROM doc WHERE entity=? AND kind IN ('dossier.ID','dossier.MY','claim','media','supplier','lane','refill') AND state='approved' AND expires<? AND NOT ${outOfRange()} ORDER BY expires LIMIT 300`, c.entity, c.now + 60 * DAY), holds: await c.db.all('SELECT scope,target,channel FROM held_scope WHERE entity=? LIMIT 100', c.entity) }
    }
  },
  /** Partner lots that wait for their check, with the paper that each has so far. Lots of one delivery are read together. */
  lotpapers: {
    roles: ['warehouse', 'buyer', 'safety'], async run(c) {
      const rows = await c.db.all(`SELECT l.id,l.code,l.rev,l.expiry,l.supplier,p.number po,s.name,k.volume_ul,k.code sku_code,(SELECT sum(qty) FROM stock WHERE entity=l.entity AND lot=l.id AND bucket='quarantine') units,EXISTS(SELECT 1 FROM movement m WHERE m.entity=l.entity AND m.lot=l.id AND m.reason='receive' AND m.person=?2) received,d.id doc,d.rev doc_rev,d.state,d.data,d.editor=?2 mine,(SELECT json_extract(x.data,'$.legal_name') FROM doc x WHERE x.id=l.supplier AND x.entity=l.entity) who
        FROM lot l INDEXED BY lot_quarantine JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent LEFT JOIN po p ON p.id=l.po LEFT JOIN doc d ON d.id=(SELECT id FROM doc WHERE entity=l.entity AND subject=l.id AND kind='authenticity' AND state IN ('draft','review','approved','suspended') ORDER BY updated DESC LIMIT 1)
        WHERE l.entity=?1 AND l.state='quarantine' AND l.ownership<>'own' ORDER BY l.received_at DESC,l.code LIMIT 300`, c.entity, c.actor.person)
      return { items: rows.map((r): Row => ({ ...r, data: r.data ? JSON.parse(r.data) : null })) }
    }
  },
  purchasing: {
    roles: buyRoles, async run(c, p) {
      // Orders that still wait for goods stay on the list, however many newer ones there are.
      const n = many(p, 100), money = c.has(...costRoles), chosen = `SELECT id FROM (SELECT id FROM po WHERE entity=? ORDER BY state='open' DESC,number DESC LIMIT ${n})`
      const [orders, lines, suppliers, invoices, owed, versions, statements, bills, unpaid, claims, goods, ahead, next] = await Promise.all([
        c.db.all(`SELECT id,number,supplier,state,rev,currency,terms FROM po WHERE id IN (${chosen}) ORDER BY number DESC`, c.entity),
        c.db.all(`SELECT l.po,l.sku,l.ordered,l.received,l.unit_cost,l.min_units,l.schedule,k.code,k.volume_ul,s.name,(SELECT t.ownership FROM lot t WHERE t.entity=p.entity AND t.sku=l.sku AND (t.supplier=p.supplier OR t.supplier=(SELECT d.subject FROM doc d WHERE d.id=p.supplier AND d.entity=p.entity)) ORDER BY t.received_at DESC LIMIT 1) last_ownership FROM po_line l JOIN po p ON p.id=l.po JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE p.id IN (${chosen}) ORDER BY p.number DESC`, c.entity),
        c.db.all("SELECT d.id,d.state,d.expires,json_extract(d.data,'$.legal_name') name,d.subject house FROM doc d WHERE d.entity=? AND d.kind='supplier' ORDER BY d.updated DESC LIMIT 500", c.entity),
        money ? c.db.all(`SELECT i.po,i.number,i.amount,i.supplier,i.paid IS NOT NULL paid FROM supplier_invoice i WHERE i.po IN (${chosen}) AND i.amount<>0 ORDER BY i.at DESC`, c.entity) : [],
        money ? c.db.all(`SELECT i.supplier,sum(i.amount) amount,sum(i.gross) gross,sum(i.commission) commission,sum(i.adjusts IS NOT NULL) adjustments FROM ${unsettled} i GROUP BY i.supplier`, c.entity) : [],
        c.db.all(`SELECT v.po,v.rev,v.state,v.body,v.reason,v.at FROM po_rev v JOIN po p ON p.id=v.po WHERE p.id IN (${chosen}) AND p.rev>1 ORDER BY p.number DESC,v.rev DESC LIMIT ${n * 4}`, c.entity),
        money ? c.db.all('SELECT id,supplier,amount,gross,commission,day FROM consign_statement WHERE entity=? ORDER BY at DESC LIMIT 60', c.entity) : [],
        // Next to each bill stands what arrived on its order and what all its bills ask for, so a difference is seen before the money goes.
        money ? c.db.all(`WITH asked AS (SELECT po,sum(amount) sum FROM supplier_invoice WHERE entity=?1 GROUP BY po) SELECT b.id,b.number,b.amount,b.due,b.supplier,p.number po,b.amount+COALESCE((SELECT sum(x.amount) FROM supplier_invoice x INDEXED BY supplier_invoice_part WHERE x.part_of=b.id),0) whole,a.sum asked,${worth('b.po', CAME)} arrived,${worth('b.po', WENT)} back FROM supplier_invoice b JOIN po p ON p.id=b.po JOIN asked a ON a.po=b.po WHERE b.entity=?1 AND b.paid IS NULL AND b.amount<>0 ORDER BY b.amount>0,COALESCE(b.due,?2),b.at LIMIT 300`, c.entity, marketDay(c)) : [],
        money ? c.db.one('SELECT count(*) n,COALESCE(sum(amount),0) amount,COALESCE(sum(CASE WHEN due<?2 THEN amount END),0) late FROM supplier_invoice WHERE entity=?1 AND paid IS NULL AND amount<>0', c.entity, marketDay(c)) : null,
        // Goods sent back after their bill was paid: the supplier still has to credit them. A bill not paid yet is put right itself.
        money ? c.db.all(`SELECT * FROM (SELECT x.id,x.number,x.supplier,min(x.back,x.asked-x.arrived+x.back) amount FROM (SELECT p.id,p.number,p.supplier,(SELECT COALESCE(sum(amount),0) FROM supplier_invoice i WHERE i.entity=p.entity AND i.supplier=p.supplier AND i.po=p.id) asked,${worth('p.id', CAME)} arrived,${worth('p.id', WENT)} back FROM po p WHERE p.id IN (SELECT l.po FROM location n CROSS JOIN stock s ON s.entity=n.entity AND s.location=n.id AND s.bucket='supplier_return' AND s.qty>0 JOIN lot l ON l.id=s.lot WHERE n.entity=?1 AND l.ownership<>'consignment') AND NOT EXISTS(SELECT 1 FROM supplier_invoice i WHERE i.entity=p.entity AND i.supplier=p.supplier AND i.po=p.id AND i.paid IS NULL AND i.amount>0)) x) WHERE amount>0 ORDER BY number DESC LIMIT 100`, c.entity) : [],
        money ? c.db.all(`SELECT p.id,p.number,p.supplier,p.unbilled since,${unpaidWorth} amount,${billedSum} billed FROM po p INDEXED BY po_unbilled WHERE p.entity=? AND p.unbilled IS NOT NULL AND ${unpaidGoods} ORDER BY since LIMIT 300`, c.entity) : [],
        money ? c.db.all('SELECT id,reference,amount,day,loose note FROM bank_entry INDEXED BY bank_loose WHERE entity=? AND loose IS NOT NULL ORDER BY day DESC,id LIMIT 300', c.entity) : [],
        c.db.one(`SELECT 1 FROM po WHERE entity=? LIMIT 1 OFFSET ${n}`, c.entity)])
      return { now: c.now, today: marketDay(c), ...(next ? { more: true } : {}), bills, unpaid, claims, goods, ahead: ahead.map((a): Row => ({ ...a, reference: a.reference.split(TAIL)[0] })), orders: orders.map((o): Row => ({ ...o, lines: lines.filter(l => l.po === o.id).map(({ unit_cost, ...l }) => ({ ...l, schedule: awaited(l), ...(money ? { unit_cost } : {}) })), invoices: invoices.filter(i => i.po === o.id), versions: versions.filter(v => v.po === o.id).map(({ po, body, ...v }) => ({ ...v, lines: (JSON.parse(body).lines as Row[]).map(({ unit_cost, ...l }) => ({ ...l, ...(money ? { unit_cost } : {}) })) })) })), suppliers, consignment: owed, statements, money }
    }
  },
  /** How each supplier kept the days that its orders promise, over the last twelve months. A promise counts once its day has passed or its goods are here. Orders without a day promise nothing, and are counted apart. An order given up before anything came is left out. */
  delivery: {
    roles: buyRoles, async run(c) {
      const today = marketDay(c), from = dayIn(c.actor.market, c.now - 365 * DAY), LINES = 5000
      const [lines, came, names] = await Promise.all([
        c.db.all(`SELECT p.id po,p.supplier,l.sku,l.schedule FROM po p CROSS JOIN po_line l ON l.po=p.id WHERE p.entity=? AND p.state<>'cancelled' ORDER BY p.number DESC LIMIT ${LINES + 1}`, c.entity),
        c.db.all(`SELECT l.po,l.sku,l.received_at at,${CAME} units,COALESCE((SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=l.entity AND m.ref=l.id AND m.lot=l.id AND m.reason='receive' AND m.to_bucket='damaged'),0) damaged FROM lot l INDEXED BY lot_order WHERE l.entity=?1 AND l.po IN (SELECT y.po FROM lot y INDEXED BY lot_recent WHERE y.entity=?1 AND y.received_at>?2 AND y.po IS NOT NULL UNION SELECT q.id FROM po q CROSS JOIN po_line z ON z.po=q.id CROSS JOIN json_each(z.schedule) d WHERE q.entity=?1 AND d.value->>'day'>=?3) ORDER BY l.received_at`, c.entity, c.now - 366 * DAY, from),
        c.db.all("SELECT id,json_extract(data,'$.legal_name') name FROM doc WHERE entity=? AND kind='supplier'", c.entity)])
      const by = new Map<string, Row>(), lots = new Map<string, Row[]>(); for (const l of came) lots.set(l.po + l.sku, [...lots.get(l.po + l.sku) ?? [], { ...l, day: dayIn(c.actor.market, l.at) }])
      for (const l of lines.slice(0, LINES)) {
        const x = by.get(l.supplier) ?? { id: l.supplier, name: names.find(n => n.id === l.supplier)?.name ?? '', orders: new Set<string>(), promised: 0, ontime: 0, late: 0, missing: 0, wait: 0, came: 0, damaged: 0, undated: 0 }, here = (lots.get(l.po + l.sku) ?? []).map(a => ({ day: a.day as string, left: Math.max(0, a.units), units: Math.max(0, a.units), damaged: a.damaged })), steps = (JSON.parse(l.schedule) as { day: string; units: number }[]).sort((a, b) => a.day < b.day ? -1 : 1)
        const fresh = here.filter(a => a.day >= from); let counts = fresh.length > 0
        for (const a of fresh) { x.came += a.units; x.damaged += a.damaged; if (!steps.length) x.undated += a.units }
        // Every arrival of the order is read, however old, because arrivals fill the earliest promise first, the same rule as in the list of orders.
        for (const s of steps) {
          let need = s.units, ontime = 0, late = 0, wait = 0
          for (const a of here) { const n = Math.min(need, a.left); if (!n) continue; a.left -= n; need -= n; if (a.day <= s.day) ontime += n; else { late += n; wait += n * Math.round((Date.parse(a.day) - Date.parse(s.day)) / DAY) } }
          if (s.day < from) continue
          const missing = s.day < today ? need : 0; if (!ontime && !late && !missing) continue
          counts = true; x.promised += ontime + late + missing; x.ontime += ontime; x.late += late; x.missing += missing; x.wait += wait
        }
        if (counts) { x.orders.add(l.po); by.set(l.supplier, x) }
      }
      return { from, to: today, ...(lines.length > LINES ? { more: true } : {}), items: [...by.values()].map(({ orders, wait, ...x }): Row => ({ ...x, orders: orders.size, days: x.late ? Math.round(wait / x.late) : 0 })).sort((a, b) => (a.promised ? a.ontime / a.promised : 2) - (b.promised ? b.ontime / b.promised : 2) || b.came - a.came || (a.id < b.id ? -1 : 1)) }
    }
  },
  /** Goods of a supplier that are still here and nobody has bought, at the stores this person works for. The first that can no longer go back comes first. */
  consigned: {
    roles: buyRoles, async run(c) {
      const f = within(c, buyRoles, 'n.id'), rows = await c.db.all(`SELECT l.id,l.code,l.supplier,l.return_by,l.received_at,l.terms IS NOT NULL agreed,z.name,k.volume_ul,json_group_array(json_object('id',x.location,'name',x.place,'units',x.units)) places,sum(x.units) units
        FROM (SELECT s.lot,s.location,n.name place,sum(s.qty) units FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.bucket IN ('available','quarantine','damaged') AND s.qty>0 JOIN lot o ON o.id=s.lot AND o.ownership='consignment' WHERE n.entity=?1 AND ${f.sql.replace('?', '?2')} GROUP BY s.lot,s.location) x
        JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent GROUP BY l.id ORDER BY COALESCE(l.return_by<=?3,1),l.return_by,l.received_at,l.code LIMIT 501`, c.entity, f.arg, c.now)
      return { now: c.now, items: rows.slice(0, 500).map((r): Row => ({ ...r, agreed: !!r.agreed, places: JSON.parse(r.places) })), ...(rows.length > 500 ? { more: true } : {}) }
    }
  },
  /** What one settlement with a supplier paid for, or what the next one will. Without a word about who bought it, so it can be sent to them. */
  'consign.items': {
    roles: ['finance', 'owner', 'buyer'], async run(c, p) {
      const st = p.statement ? await c.db.must('STATEMENT', 'SELECT id,day,amount,gross,commission FROM consign_statement WHERE id=? AND entity=? AND supplier=?', p.statement, c.entity, p.supplier ?? '') : null
      const items = await c.db.all(`SELECT i.lot,l.code,k.code sku_code,k.volume_ul,z.name,a.day corrects,sum(COALESCE(h.qty,t.qty,0)) sold,sum(COALESCE(r.qty,b.qty,0)) back,sum(i.gross) gross,sum(i.commission) commission,sum(i.amount) amount
        FROM consign_item i INDEXED BY consign_due JOIN lot l ON l.id=i.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent LEFT JOIN hold h ON h.id=i.ref LEFT JOIN trade_parcel t ON t.id=i.ref LEFT JOIN rma r ON r.id=i.ref LEFT JOIN trade_back b ON b.id=i.ref LEFT JOIN consign_statement a ON a.id=i.adjusts
        WHERE i.entity=?1 AND i.supplier=?2 AND i.statement IS ?3 GROUP BY i.lot,i.adjusts ORDER BY a.day IS NOT NULL,z.name,k.volume_ul,l.code,a.day LIMIT 2000`, c.entity, p.supplier ?? '', st?.id ?? null), sum = (k: string) => items.reduce((n, r) => n + (r[k] as number), 0)
      return { items, day: st?.day ?? null, amount: st?.amount ?? sum('amount'), gross: st?.gross ?? sum('gross'), commission: st?.commission ?? sum('commission') }
    }
  },
  // The last order of each product from a supplier that may still sell, however old it is.
  bought: {
    roles: buyRoles, async run(c, p) {
      const money = c.has(...costRoles), rows = await c.db.all(`SELECT l.sku,l.min_units,l.unit_cost,o.supplier,o.terms FROM json_each(?2) w JOIN po o ON o.id=(SELECT p.id FROM po_line x INDEXED BY po_line_sku CROSS JOIN po p ON p.id=x.po AND p.entity=?1 JOIN doc d ON d.id=p.supplier AND d.kind='supplier' AND d.state='approved' AND d.expires>?3 WHERE x.sku=w.value ORDER BY p.number DESC LIMIT 1) JOIN po_line l ON l.po=o.id AND l.sku=w.value`, c.entity, JSON.stringify([...new Set((p.skus ?? '').split(','))].slice(0, 500)), c.now)
      return { items: rows.map(({ unit_cost, ...r }) => ({ ...r, ...(money ? { unit_cost } : {}) })) }
    }
  },
  lot: {
    roles: all, async run(c, p) {
      const f = within(c, all, 's.location'), { unit_cost, commission_bp, terms, held_by: _by, ...l } = await c.db.must('LOT', `SELECT l.*,(SELECT name FROM staff w WHERE w.entity=l.entity AND w.person=l.held_by LIMIT 1) held_name,k.code sku_code,k.kind sku_kind,k.volume_ul,s.name,${ground('s')} FROM lot l JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.id=? AND l.entity=?`, p.id, c.entity), deep = c.has(...traceRoles), [from, to, at] = whereabouts(c), n = many(p, 100)
      const [stock, movements, contains, inside, orders] = await Promise.all([
        c.db.all(`SELECT s.location,n.name place,s.bucket,s.qty FROM stock s JOIN location n ON n.id=s.location WHERE s.entity=? AND s.lot=? AND s.qty>0 AND ${f.sql} ORDER BY n.name,s.bucket`, c.entity, p.id, f.arg).then(async r => { /** `room`: what may leave, where some of it is kept for a channel. */ const kept = new Map((await c.db.all('SELECT a.location,max(0,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=a.entity AND f.location=a.location AND f.sku=a.sku),0)-sum(a.exposure)) n FROM allocation a WHERE a.entity=? AND a.sku=? AND a.exposure>0 GROUP BY a.location', c.entity, l.sku)).map(a => [a.location, a.n])); return r.map((s): Row => s.bucket === 'available' && kept.has(s.location) ? { ...s, room: Math.min(s.qty, kept.get(s.location)!) } : s) }),
        deep ? c.db.all('SELECT m.seq,m.lot,m.qty,m.from_bucket,m.to_bucket,m.reason,m.ref,m.at,a.name from_place,b.name to_place FROM movement m LEFT JOIN location a ON a.id=m.from_loc JOIN location b ON b.id=m.to_loc WHERE m.entity=? AND m.lot=? AND ((' + from.sql + ') OR (' + to.sql + ')) ORDER BY m.seq DESC LIMIT ' + (n + 1), c.entity, p.id, from.arg, to.arg) : [],
        deep ? c.db.all('SELECT l.id,l.code,l.state,x.units FROM lot_component x JOIN lot l ON l.id=x.child WHERE x.parent=? AND l.entity=?', p.id, c.entity) : [],
        deep ? c.db.all('SELECT l.id,l.code,l.state,x.units FROM lot_component x JOIN lot l ON l.id=x.parent WHERE x.child=? AND l.entity=?', p.id, c.entity) : [],
        deep ? c.db.all('SELECT o.id,o.number,o.channel,sum(h.qty) qty,h.state FROM hold h JOIN orders o ON o.id=h.order_id WHERE h.entity=? AND h.lot=? AND (' + at.sql + ') GROUP BY o.id,h.state ORDER BY o.at DESC,o.id,h.state LIMIT ' + (n + 1), c.entity, p.id, at.arg) : []])
      const past = deep ? await withPast(c, 'movement', p.id, movements, n + 1, m => m.lot === p.id, json => c.db.all(`SELECT m.seq,m.lot,m.qty,m.from_bucket,m.to_bucket,m.reason,m.ref,m.at,a.name from_place,b.name to_place FROM ${asTable('movement')} m LEFT JOIN location a ON a.id=m.from_loc JOIN location b ON b.id=m.to_loc WHERE (${from.sql}) OR (${to.sql})`, json, from.arg, to.arg)) : { rows: movements }
      // Units that never came left the books by the same door as thrown-away ones, but nobody threw them away.
      if (stock.some(s => s.bucket === 'disposed')) for (const x of await c.db.all('SELECT to_loc location,sum(qty) qty FROM movement INDEXED BY movement_ref WHERE entity=? AND ref=? GROUP BY to_loc', c.entity, 'miscount:' + p.id)) { const at = stock.findIndex(s => s.location === x.location && s.bucket === 'disposed'); if (at < 0) continue; const s = stock[at]; stock.splice(at, 1, ...(s.qty > x.qty ? [{ ...s, qty: s.qty - x.qty }] : []), { ...s, bucket: 'never', qty: x.qty }) }
      // A movement belongs to an order, or to a return of one. The number is only given to those who may open that order.
      const shown = past.rows.slice(0, n), refs = JSON.stringify([...new Set(shown.map(m => m.ref).filter(x => x && x !== p.id))]), found = new Map((refs === '[]' ? [] : await c.db.all(`SELECT x.value ref,o.id,o.number FROM json_each(?) x LEFT JOIN rma r ON r.id=x.value JOIN orders o ON o.id=COALESCE(r.order_id,x.value) WHERE o.entity=? AND ${at.sql}`, refs, c.entity, at.arg)).map(o => [o.ref, { id: o.id, number: o.number }]))
      return { ...l, ...(c.has(...costRoles) ? { unit_cost, commission_bp, terms } : {}), stock, movements: shown.map(({ lot: _l, ...m }) => ({ ...m, ...whyMoved({ ...m, lot: p.id }), ...(found.has(m.ref) ? { order: found.get(m.ref) } : {}) })), moved: past.rows.length > n, ...(past.away ? { away: true } : {}), contains, inside, orders: orders.slice(0, n), more: orders.length > n, deep }
    }
  },
  /** Lots whose liquid may go into a customer's bottle today. */
  liquids: { roles: all, run: async c => ({ items: await c.db.all("SELECT l.id,l.code,s.name FROM sku k JOIN scent s ON s.id=k.scent CROSS JOIN lot l ON l.entity=k.entity AND l.sku=k.id WHERE k.entity=? AND k.kind='refill' AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?) AND EXISTS(SELECT 1 FROM stock x WHERE x.entity=l.entity AND x.lot=l.id AND x.bucket='available' AND x.qty>0) ORDER BY l.expiry,l.code LIMIT 500", c.entity, c.now) }) },
  /** Kits, what can be assembled where, and the sample giveaways of the last 28 days. */
  discovery: {
    roles: sampleRoles, async run(c) {
      const f = within(c, sampleRoles, 'n.id'), money = c.has(...costRoles), since = new Date(c.now - 28 * DAY).toISOString().slice(0, 10)
      const t = within(c, sampleRoles, 'x.location'), /** A sample without a store is from before and can't be placed, so only who sees every store sees it. */ g = within(c, sampleRoles, 'e.location')
      const [kits, parts, places, free, given, testers, vials, kept] = await Promise.all([
        c.db.all("SELECT k.id,k.code,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? AND k.kind='kit' AND k.state='active' ORDER BY k.code LIMIT 60", c.entity),
        c.db.all(`SELECT r.kit,r.edition,r.component,r.units,k.code,s.name,${ground('s')} FROM recipe r JOIN sku k ON k.id=r.component JOIN scent s ON s.id=k.scent WHERE r.entity=?1 AND r.edition=(SELECT max(edition) FROM recipe q WHERE q.entity=r.entity AND q.kit=r.kit) ORDER BY k.code`, c.entity),
        c.db.all(`SELECT n.id,n.name FROM location n WHERE n.entity=? AND n.state='active' AND ${f.sql} ORDER BY n.name`, c.entity, f.arg),
        c.db.all("SELECT s.location,l.sku,sum(s.qty) qty,sum(CASE WHEN l.ownership='own' THEN s.qty ELSE 0 END) own FROM sku k CROSS JOIN lot l ON l.entity=k.entity AND l.sku=k.id AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000) CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id AND s.bucket='available' WHERE k.entity=? AND k.kind IN ('vial','packaging') GROUP BY 1,2", c.entity),
        c.db.all(`SELECT e.day,e.location,e.campaign,k.code,s.name,count(*) units,sum(e.cost) cost FROM sample_event e JOIN lot l ON l.id=e.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE e.entity=? AND e.day>=? AND ${g.sql} GROUP BY e.day,e.location,e.campaign,k.id ORDER BY e.day DESC,e.location,k.code LIMIT 301`, c.entity, since, g.arg),
        c.db.all(`SELECT x.id,x.lot,x.location,x.opened,x.check_at,l.state,l.code lot_code,s.name,${ground('s')} FROM tester x JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE x.entity=? AND x.state='open' AND ${t.sql} ORDER BY l.state<>'released' DESC,x.check_at LIMIT 100`, c.entity, t.arg),
        c.db.all(`SELECT k.id,k.code,k.kind,s.name,${ground('s')} FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? AND k.kind IN ('vial','packaging') AND k.state='active' ORDER BY k.code`, c.entity),
        c.db.all("SELECT a.location,a.sku,sum(a.exposure) every,sum(CASE WHEN a.slice<>'pos' THEN a.exposure ELSE 0 END) n FROM allocation a JOIN sku k ON k.id=a.sku WHERE a.entity=? AND k.kind IN ('vial','packaging') GROUP BY 1,2", c.entity)])
      return {
        testers, places, /** `left`: what each store can still give away. Units kept for a marketplace are not among them. */ vials: vials.map((k): Row => ({ ...k, left: Object.fromEntries(places.map(n => [n.id, Math.max(0, (free.find(q => q.location === n.id && q.sku === k.id)?.qty ?? 0) - (kept.find(q => q.location === n.id && q.sku === k.id)?.n ?? 0))])) })),
        kits: kits.map((k): Row => {
          const need = parts.filter(x => x.kit === k.id), /** As `kit.assemble` counts: no goods of a supplier, and what is kept for any channel stays. */ makes = (at: string, x: Row) => { const of = (q: Row) => q.location === at && q.sku === x.component, f = free.find(of); return Math.max(0, Math.floor(Math.min(f?.own ?? 0, (f?.qty ?? 0) - (kept.find(of)?.every ?? 0)) / x.units)) }
          return { ...k, recipe: need, edition: need[0]?.edition ?? null, possible: places.map(n => { const all = need.map(x => makes(n.id, x)), units = need.length ? Math.min(...all) : 0, first = need.filter((_, i) => all[i] === units); return { location: n.id, name: n.name, units, /** The parts that run out first, unless all do together. */ first: first.length < need.length ? first.map(x => `${x.name} · ${x.code}`) : [] } }) }
        }),
        given_more: given.length > 300, given: given.slice(0, 300).map(({ cost, ...g }) => ({ ...g, ...(money ? { cost } : {}) }))
      }
    }
  },
  /** Scents a store has ready to sell that nobody can smell there. A tester of a held or recalled lot has to come off the shelf, so it does not count. The smallest bottle comes first, because one is opened. A scent that a guest is coming to smell stands in front, the next visit first, and is also named when the store has no bottle to open. */
  untested: {
    roles: sampleRoles, async run(c) {
      const f = within(c, sampleRoles, 'n.id'), CAP = 200
      const lots = await c.db.all(`SELECT n.id location,n.name store,s.qty,l.id,l.code,k.volume_ul,z.id scent,z.name,${ground('z')} FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.bucket='available' JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent
        WHERE n.entity=?1 AND n.kind='store' AND n.state='active' AND ${f.sql.replace('?', '?2')} AND s.qty>0 AND l.state='released' AND (l.expiry IS NULL OR l.expiry>?3) AND k.kind IN ('bottle','partner') ORDER BY n.name,n.id,k.volume_ul,l.expiry IS NULL,l.expiry,l.id`, c.entity, f.arg, c.now + 30 * DAY)
      const out = new Set((await c.db.all("SELECT DISTINCT x.location||':'||k.scent at FROM tester x INDEXED BY tester_open JOIN lot l ON l.id=x.lot JOIN sku k ON k.id=l.sku WHERE x.entity=? AND x.state='open' AND l.state='released'", c.entity)).map(x => x.at as string)), items = new Map<string, Row>()
      for (const l of lots) { const id = l.location + ':' + l.scent; if (out.has(id)) continue; const x = items.get(id) ?? { id, location: l.location, store: l.store, name: l.name, field: l.field, units: 0, lots: [] }; x.units += l.qty; x.lots.push({ id: l.id, code: l.code, volume_ul: l.volume_ul, units: l.qty }); items.set(id, x) }
      const wishes = await c.db.all(`SELECT n.id location,n.name store,n.tz,z.id scent,z.name,count(*) guests,min(s.starts) first FROM slot s INDEXED BY slot_time CROSS JOIN location n ON n.id=s.location CROSS JOIN booking b INDEXED BY booking_slot ON b.slot=s.id CROSS JOIN json_each(b.smell) w CROSS JOIN scent z ON z.id=w.value
        WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>?3 AND s.state='open' AND b.state='confirmed' AND n.state='active' AND ${f.sql.replace('?', '?2')} GROUP BY n.id,z.id ORDER BY first,n.name,z.name`, c.entity, f.arg, c.now), bare: Row[] = []
      for (const w of wishes) { const id = w.location + ':' + w.scent, x = items.get(id); if (out.has(id)) continue; if (x) Object.assign(x, { guests: w.guests, first: w.first, tz: w.tz }); else bare.push({ id, store: w.store, name: w.name, guests: w.guests, first: w.first, tz: w.tz }) }
      const all = [...items.values()].sort((a, b) => (a.first ?? Infinity) < (b.first ?? Infinity) ? -1 : (a.first ?? Infinity) > (b.first ?? Infinity) ? 1 : (a.store < b.store ? -1 : a.store > b.store ? 1 : b.units - a.units || (a.name < b.name ? -1 : 1)))
      return { items: all.slice(0, CAP), over: Math.max(0, all.length - CAP), bare: bare.slice(0, 20) }
    }
  },
  /** What to fetch for all orders that can be picked now: one line for each lot, with the orders it is for. */
  round: {
    roles: dispatchRoles, async run(c) {
      const f = within(c, dispatchRoles, 'o.location')
      const rows = await c.db.all(`SELECT h.location,n.name place,h.lot,l.code,l.expiry,l.state,k.code sku_code,k.volume_ul,s.name,${ground('s')},sum(h.qty) units,json_group_array(json_object('id',o.id,'number',o.number,'qty',h.qty)) orders FROM orders o INDEXED BY orders_open CROSS JOIN hold h ON h.order_id=o.id AND h.state='held' JOIN location n ON n.id=h.location JOIN lot l ON l.id=h.lot JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE o.entity=? AND o.state='open' AND o.pay IN ('paid','external') AND ${f.sql} GROUP BY h.location,h.lot ORDER BY n.name,s.name,k.volume_ul,l.expiry LIMIT 1000`, c.entity, f.arg)
      return { items: rows.map((r): Row => ({ ...r, orders: JSON.parse(r.orders) })) }
    }
  },
  dispatch: {
    roles: dispatchRoles, async run(c) {
      const f = within(c, dispatchRoles, 'o.location')
      // The soonest deadline comes first. An order without one is due two days after it was placed.
      const [orders, parcels, lanes] = await Promise.all([
        c.db.all(`SELECT o.id,o.number,o.location,o.origin,o.fulfil,o.state,o.pay,o.ready_at,o.expires,o.at,n.name store,json_extract(o.gift,'$.coming') coming,${uncollected(String(c.now), `'${marketDay(c)}'`)} uncollected,n.tz,COALESCE(sum(CASE WHEN h.state='held' THEN h.qty END),0) to_pick,COALESCE(sum(CASE WHEN h.state='picked' AND h.parcel IS NULL THEN h.qty END),0) picked,json_group_array(h.id) FILTER (WHERE h.state='picked' AND h.parcel IS NULL) loose,(SELECT count(*) FROM order_note w WHERE w.order_id=o.id) notes,(SELECT min(deadline) FROM ext_line x WHERE x.order_id=o.id) deadline,(SELECT CASE WHEN sum(d.state<>'printed')>0 THEN 'waiting' WHEN count(*)>0 THEN 'ready' END FROM doc d INDEXED BY doc_subject WHERE d.entity=o.entity AND d.subject=o.id AND d.kind='personal' AND d.state<>'retired') label FROM orders o JOIN location n ON n.id=o.location LEFT JOIN hold h ON h.order_id=o.id WHERE o.entity=? AND o.state IN ('open','held') AND ${f.sql} GROUP BY o.id ORDER BY COALESCE(deadline,o.expires,o.at+172800000),o.at LIMIT 301`, c.entity, f.arg),
        // Parcels that wait for someone here come first. Those on their way only wait for the carrier, unless that takes too long.
        c.db.all(`SELECT p.id,p.order_id,p.state,p.tracking,p.at,p.moved_at,${slow(String(c.now))} slow,${undone} undo,o.number,o.location,o.origin,(SELECT group_concat(DISTINCT x.ext_order) FROM ext_line x WHERE x.order_id=o.id) ext,json_extract(d.data,'$.carrier') carrier FROM parcel p JOIN orders o ON o.id=p.order_id LEFT JOIN doc d ON d.id=p.lane WHERE p.entity=? AND p.state NOT IN ('cancelled','delivered') AND json_extract(p.evidence,'$.lost') IS NULL AND json_extract(p.evidence,'$.back') IS NULL AND ${f.sql} ORDER BY undo DESC,CASE p.state WHEN 'accepted' THEN NOT slow WHEN 'claim' THEN 2 ELSE 0 END,p.at LIMIT 301`, c.entity, f.arg),
        c.db.all("SELECT id,expires,json_extract(data,'$.carrier') carrier,json_extract(data,'$.service') service,json_extract(data,'$.mode') mode,json_extract(data,'$.from') origin,json_extract(data,'$.to') destination FROM doc WHERE entity=? AND kind='lane' AND state='approved' AND expires>? AND json_extract(data,'$.direction')='outward' LIMIT 60", c.entity, c.now)])
      return { now: c.now, orders: orders.slice(0, 300).map(({ tz, ...o }): Row => ({ ...o, missed: !!o.coming && o.coming < localDay(tz, c.now), loose: JSON.parse(o.loose) })), parcels: parcels.slice(0, 300), more: orders.length > 300 || parcels.length > 300, lanes }
    }
  },
  returns: {
    roles: returnRoles, async run(c) {
      // Goods may come back to any store. The one that sold them and the one that holds them both see the return.
      const f = within(c, returnRoles, 'o.location'), g = within(c, returnRoles, "(SELECT m.to_loc FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' LIMIT 1)")
      // Every return that still waits, then the newest hundred that are done.
      const live = "r.state IN ('requested','received')", mine = `((${f.sql.replace('?', '?2')}) OR (${g.sql.replace('?', '?3')}))`
      const rows = await c.db.all(`SELECT r.id,r.qty,r.reason,r.seal,r.state,r.disposition,r.value,r.due,r.at,r.lot,r.line,o.pay,(SELECT tz FROM location z WHERE z.id=o.location) tz,o.id order_id,o.number,o.origin,o.currency,o.location,k.code,k.volume_ul,s.name,l.code lot_code,(SELECT m.to_loc FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' LIMIT 1) place,(SELECT json_group_array(json_object('lot',t.id,'code',t.code)) FROM (SELECT DISTINCT t.id,t.code FROM hold h JOIN lot t ON t.id=h.lot WHERE h.line=r.line AND h.state='done') t) sold FROM rma r JOIN orders o ON o.id=r.order_id JOIN order_line x ON x.id=r.line JOIN sku k ON k.id=x.sku JOIN scent s ON s.id=k.scent LEFT JOIN lot l ON l.id=r.lot WHERE r.id IN (SELECT id FROM rma r INDEXED BY rma_open WHERE r.entity=?1 AND ${live} UNION SELECT id FROM (SELECT r.id FROM rma r INDEXED BY rma_recent JOIN orders o ON o.id=r.order_id WHERE r.entity=?1 AND NOT ${live} AND ${mine} ORDER BY r.due DESC LIMIT 100)) AND ${mine} ORDER BY CASE r.state WHEN 'requested' THEN 0 WHEN 'received' THEN 1 ELSE 2 END,CASE WHEN ${live} THEN r.due ELSE -r.due END LIMIT 401`, c.entity, f.arg, g.arg)
      return { now: c.now, items: rows.slice(0, 400).map(({ pay, tz, ...r }) => ({ ...r, /** Whether it can get a later day, and the last one. */ movable: r.state === 'requested' && pay !== 'external' && r.at + RETURN_LIFE > Math.max(r.due, c.now), last: localDay(tz, r.at + RETURN_LIFE), sold: JSON.parse(r.sold) }) as Row), more: rows.length > 400 }
    }
  },
  /**
   * What can still come back from one sale, for a store that did not make it. It takes a complete receipt number, gives the same answer for an
   * unknown number as for a sale with nothing left to return, and names no customer, contact, price or payment.
   */
  bringback: {
    roles: ['cashier', 'manager'], async run(c, p) {
      await throttle(c.db, 'bringback:' + c.actor.staff, 30, 15 * 60000, c.now)
      const o = await c.db.one('SELECT o.id,o.number,o.day,o.location,n.name store FROM orders o JOIN location n ON n.id=o.location WHERE o.entity=? AND o.number=?', c.entity, (p.number ?? '').trim().toUpperCase())
      const [rows, lots, asked] = o ? await Promise.all([
        c.db.all(`SELECT l.id,l.fulfilled-l.returned "left",k.volume_ul,k.kind,s.name,${ground('s')} FROM order_line l JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.order_id=? AND l.fulfilled>l.returned ORDER BY s.name`, o.id),
        c.db.all("SELECT h.line,t.id lot,t.code,sum(h.qty)-COALESCE((SELECT sum(r.qty) FROM rma r WHERE r.line=h.line AND r.lot=h.lot AND r.state IN ('received','closed')),0) qty FROM hold h JOIN lot t ON t.id=h.lot WHERE h.order_id=? AND h.state='done' GROUP BY h.line,h.lot", o.id),
        c.db.all("SELECT id,line,qty FROM rma WHERE order_id=? AND state='requested' ORDER BY at", o.id)]) : [[], [], []]
      const lines = rows.map((l): Row => { const waiting = asked.filter(r => r.line === l.id).map(({ id, qty }) => ({ id, qty })); return { ...l, left: l.left - waiting.reduce((a, r) => a + r.qty, 0), waiting, lots: lots.filter(x => x.line === l.id && x.qty > 0).map(({ lot, code, qty }) => ({ lot, code, qty })) } }).filter(l => l.lots.length && (l.left > 0 || l.waiting.length))
      if (!o || !lines.length) throw new Fail('NO_RETURN', 404)
      // What the customer asked for in the shop. The reason and their own words stay with the store that sold it.
      const ask = await c.db.one("SELECT json_extract(data,'$.note') note FROM doc WHERE entity=? AND kind='care' AND json_extract(data,'$.order')=? AND json_extract(data,'$.topic')='Customer: return' AND json_extract(data,'$.note') NOT LIKE 'withdrawn. %' ORDER BY updated DESC LIMIT 1", c.entity, o.id)
      const m = /^(.+?ml)\. (?:sealed|opened)\. \w+\. \{wants: ([^}]+)\}/.exec(ask?.note ?? ''), of = m && /^(.+), ([\d.]+) ml$/.exec(m[2]!)
      const goods = of ? await c.db.all(`SELECT (SELECT a.value FROM alias a INDEXED BY alias_target WHERE a.entity=k.entity AND a.target=k.id AND a.kind='barcode' AND a.state='active' LIMIT 1) barcode FROM scent s JOIN sku k ON k.scent=s.id WHERE s.entity=? AND s.name=? AND k.volume_ul=? AND k.state='active' AND k.kind IN ${sellable} LIMIT 2`, c.entity, of[1], Math.round(Number(of[2]) * 1000)) : []
      return { order: o.id, number: o.number, day: o.day, location: o.location, store: o.store, lines, ...(m ? { wish: { of: m[1], want: m[2], ...(goods.length === 1 && goods[0]!.barcode ? { scan: goods[0]!.barcode } : {}) } } : {}) }
    }
  },
  /** What to count at one place. It names the lots and leaves the quantities out, so the count stays blind. */
  sheet: {
    roles: countRoles, async run(c, p) {
      if (!p.location) return { items: [] }
      c.at(p.location, ...countRoles)
      const rows = await c.db.all(`SELECT l.id,l.code,l.expiry,k.id sku,k.code sku_code,k.kind,k.volume_ul,n.name,${ground('n')},(SELECT json_group_array(value) FROM alias a INDEXED BY alias_target WHERE a.entity=l.entity AND a.kind='barcode' AND a.state='active' AND a.target=k.id) codes FROM stock s INDEXED BY stock_place JOIN lot l ON l.id=s.lot JOIN sku k ON k.id=l.sku JOIN scent n ON n.id=k.scent WHERE s.entity=? AND s.location=? AND s.bucket='available' AND s.qty>0 ORDER BY n.name,k.volume_ul,l.code LIMIT ${RANGE}`, c.entity, p.location)
      return { items: rows.map(r => ({ ...r, codes: JSON.parse(r.codes) })) }
    }
  },
  /** How often the drawers of each till held what they should when they were counted. An amount that finance corrected later stays, because the count itself was off. No cashier is named here. */
  tillgaps: {
    roles: shiftRoles, async run(c, p) {
      const days = [30, 60, 90].includes(+(p.days ?? 30)) ? +(p.days ?? 30) : 30, f = within(c, shiftRoles, 's.location')
      const items = await c.db.all(`SELECT t.id,t.name till,n.name store,x.shifts,x.over,x.over_sum,x.short,x.short_sum FROM (SELECT s.till,count(*) shifts,sum(s.counted>s.expected) over,sum(max(s.counted-s.expected,0)) over_sum,sum(s.counted<s.expected) short,sum(max(s.expected-s.counted,0)) short_sum
        FROM shift s INDEXED BY shift_recent WHERE s.entity=?1 AND s.opened>?2 AND s.state<>'open' AND ${f.sql.replace('?', '?3')} GROUP BY 1) x JOIN till t ON t.id=x.till JOIN location n ON n.id=t.location ORDER BY x.short_sum DESC,x.over_sum DESC,n.name,t.name,t.id`, c.entity, c.now - days * DAY, f.arg)
      const sum = (k: string) => items.reduce((a, r) => a + r[k], 0)
      return { currency: c.actor.currency, days, items, total: Object.fromEntries(['shifts', 'over', 'over_sum', 'short', 'short_sum'].map(k => [k, sum(k)])) }
    }
  },
  /** What one closed shift took, paid back and moved, up to the cash that should have been in the drawer. An open shift has no slip, so nobody counts towards a known figure. */
  slip: {
    roles: shiftRoles, async run(c, p) {
      const f = within(c, shiftRoles, 's.location'), s = await c.db.must('SHIFT', `SELECT s.id,s.day,s.state,s.float_amount,s.counted,s.expected,s.note,s.opened,s.closed,t.name till,l.name store,l.tz,e.name seller,p.name cashier,CASE WHEN s.closer<>s.staff THEN (SELECT name FROM staff WHERE id=s.closer) END closer
        FROM shift s JOIN till t ON t.id=s.till JOIN location l ON l.id=s.location JOIN entity e ON e.id=s.entity JOIN staff p ON p.id=s.staff WHERE s.id=? AND s.entity=? AND s.state<>'open' AND ${f.sql}`, p.id, c.entity, f.arg)
      const [took, back, moves] = await Promise.all([
        c.db.all("SELECT kind,order_id IS NULL gift,count(*) n,sum(amount) amount FROM tender INDEXED BY tender_shift WHERE shift=? AND state='confirmed' GROUP BY 1,2 ORDER BY kind='cash' DESC,1,2", s.id),
        c.db.all("SELECT t.kind,count(*) n,sum(r.amount) amount FROM refund r INDEXED BY refund_shift JOIN tender t ON t.id=r.tender WHERE r.shift=? AND r.state='confirmed' GROUP BY 1 ORDER BY t.kind='cash' DESC,1", s.id),
        c.db.all('SELECT id,kind,amount,reason,at FROM cash_move INDEXED BY cash_move_shift WHERE shift=? ORDER BY at,id', s.id)])
      return { ...s, currency: c.actor.currency, receipts: (await c.db.one("SELECT count(DISTINCT order_id) n FROM tender INDEXED BY tender_shift WHERE shift=? AND state='confirmed'", s.id))!.n, took, back, moves: moves.filter(m => m.kind !== 'late_adjust'), later: moves.filter(m => m.kind === 'late_adjust') }
    }
  },
  shifts: {
    roles: shiftRoles, async run(c, p) {
      // Unsealed shifts are always here. Of the sealed ones the newest come first, and older ones on request.
      const f = within(c, shiftRoles, 's.location'), n = many(p, 60), day = /^\d{4}-\d\d-\d\d$/.test(p.until ?? '') ? p.until! : '', end = day && Date.parse(day) + DAY - (c.actor.market === 'ID' ? 7 : 8) * 3600000 || Number.MAX_SAFE_INTEGER
      const old = await c.db.all(`SELECT s.id FROM shift s INDEXED BY shift_recent WHERE s.entity=?1 AND s.opened<?2 AND (?3='' OR s.location=?3) AND (${f.sql.replace('?', '?4')}) ORDER BY s.opened DESC LIMIT ${n + 1}`, c.entity, end, p.at ?? '', f.arg), more = old.length > n
      return { more, tills: await c.db.all(`SELECT s.id,s.name,s.location,n.name store FROM till s JOIN location n ON n.id=s.location WHERE s.entity=? AND ${f.sql} ORDER BY n.name,s.name`, c.entity, f.arg), items: await c.db.all(`SELECT s.id,s.state,s.day,s.float_amount,s.counted,s.expected,s.note,s.opened,s.closed,t.name till,n.name store,p.name cashier,CASE WHEN s.closer<>s.staff THEN (SELECT name FROM staff WHERE id=s.closer) END closer,${handled('?1')} mine,(s.state='open' AND s.staff<>?7 AND ${leftOpen('?8')} AND EXISTS(SELECT 1 FROM json_each(?9) WHERE value IN ('*',s.location))) left_open,COALESCE((SELECT sum(amount) FROM cash_move m WHERE m.shift=s.id AND m.kind='late_adjust'),0) adjusted FROM shift s JOIN till t ON t.id=s.till JOIN location n ON n.id=s.location JOIN staff p ON p.id=s.staff WHERE s.entity=?2 AND (${f.sql.replace('?', '?3')}) AND s.opened<?5 AND (?6='' OR s.location=?6) AND (s.id IN (SELECT id FROM shift INDEXED BY shift_unsealed WHERE entity=?2 AND state<>'sealed') OR s.id IN (SELECT value FROM json_each(?4))) ORDER BY s.state='variance' DESC,s.opened DESC LIMIT ${n + 400}`, c.actor.person, c.entity, f.arg, JSON.stringify(old.slice(0, n).map(x => x.id)), end, p.at ?? '', c.actor.staff, dayIn(c.actor.market, c.now), JSON.stringify(c.places('manager') ?? ['*'])) }
    }
  },
  /** Who can run a visit. Names only. */
  operators: { roles: ['adviser', 'manager', 'care'], run: async c => ({ items: (await c.db.all("SELECT t.id,t.name,json_group_array(DISTINCT g.location) at FROM staff t JOIN staff_grant g ON g.staff=t.id WHERE t.entity=? AND t.state='active' AND g.role IN ('adviser','manager') GROUP BY t.id ORDER BY t.name", c.entity)).map(x => ({ ...x, at: JSON.parse(x.at) })) }) }
}
