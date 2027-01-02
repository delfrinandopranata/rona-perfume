// Staff reads for marketplaces: the control centre, vendor payout previews and realised margin.
import { canGrow } from './shares.ts'
import { routes, transport, transports } from './adapters.ts'
import { shipment } from './commands/actions.ts'
import { Fail, day, need } from './core.ts'
import type { Market, Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { asTable, withPast } from './archive.ts'
import type { View } from './views.ts'
import { answers } from './commands/shared.ts'

/** Messages to a shop that somebody has to look at. The words match the index outbox_look. */
const stuck = "state IN ('unknown','blocked','dead','manual')"

const DAY = 86400000
/** What the handed-over units of an order line cost, as booked. Consigned goods cost what their owner is owed, which can be a share of the sale. */
export const costOf = "(SELECT COALESCE(sum(CASE WHEN t.ownership='consignment' THEN (SELECT i.amount FROM consign_item i WHERE i.ref=q.id) ELSE q.qty*t.unit_cost END),0) FROM hold q JOIN lot t ON t.id=q.lot WHERE q.line=l.id AND q.state='done')"
/** Order lines handed over, for one seller. Cost comes from the lots actually handed over, and returned goods take back their own share. */
export const sold = `SELECT l.id,l.order_id,o.origin||' / '||w.name store,h.name house,k.code sku,l.net,l.tax,l.qty,l.fulfilled,
        CASE WHEN EXISTS(SELECT 1 FROM benefit b WHERE b.used_order=o.id AND b.kind='discovery') THEN 'discovery' WHEN o.customer IS NOT NULL AND EXISTS(SELECT 1 FROM sample_event s WHERE s.entity=o.entity AND s.subject=o.customer AND s.day<=o.day AND s.ref<>o.number) THEN 'sampled' WHEN o.customer IS NULL THEN 'unknown' ELSE 'none' END cohort,
        ${costOf} cost,
        (SELECT COALESCE(sum(r.value),0) FROM rma r WHERE r.line=l.id AND r.state IN ('received','closed')) back,l.returned,o.pay='external' external,
        (SELECT COALESCE(sum(CASE WHEN t.ownership='consignment' THEN -(SELECT i.amount FROM consign_item i WHERE i.ref=r.id) ELSE r.qty*t.unit_cost END),0) FROM rma r JOIN lot t ON t.id=r.lot WHERE r.line=l.id AND r.state='closed' AND r.disposition IN ('restock','supplier')) back_cost
        FROM order_line l JOIN orders o ON o.id=l.order_id JOIN location w ON w.id=o.location JOIN sku k ON k.id=l.sku JOIN scent n ON n.id=k.scent JOIN house h ON h.id=n.house WHERE o.entity=? AND l.fulfilled>0`
/** Marketplace fees booked for each order: matched statement lines, and lines nobody could place until a person booked them as a fee. */
export const feesOf = async (c: Ctx, ids: string) => new Map((await c.db.all(`WITH x AS MATERIALIZED (SELECT x.*,s.connection||':'||s.ext||':'||x.n ref,s.id paper FROM statement_line x JOIN statement s ON s.id=x.statement WHERE s.entity=?1 AND s.state='current' AND x.order_id IN (SELECT value FROM json_each(?2)))
  SELECT order_id,sum(n) n FROM (SELECT order_id,amount n FROM x WHERE state='matched' AND kind IN ('seller_discount','carrier_fee','commission','service_fee','affiliate_fee')
    UNION ALL SELECT x.order_id,x.amount FROM x CROSS JOIN variance v ON v.entity=?1 AND v.kind='statement_line' AND v.ref=x.ref AND v.state='explained' AND v.amount=x.amount WHERE x.state='open'
      AND EXISTS(SELECT 1 FROM journal e JOIN journal_line l ON l.journal=e.id WHERE e.entity=?1 AND e.ref>='explain:'||v.id AND e.ref<'explain:'||v.id||';' AND e.at>=COALESCE((SELECT p.at FROM journal p WHERE p.entity=?1 AND p.ref='statement:'||x.paper),0) AND NOT EXISTS(SELECT 1 FROM journal r WHERE r.entity=?1 AND r.ref>='explain:'||v.id AND r.ref<'explain:'||v.id||';' AND r.reverses=e.id) AND l.account LIKE 'fees:%' AND l.amount=-x.amount)) GROUP BY order_id`, c.entity, ids)).map(x => [x.order_id as string, x.n as number]))
/** Sales without tax after returns, and the cost of the goods the customer kept. */
export const earned = (r: Row) => ({ sales: Math.floor(r.net * r.fulfilled / r.qty) - r.back - Math.floor(r.tax * r.fulfilled / r.qty) + Math.floor(r.tax * r.returned / r.qty), cost: r.cost - r.back_cost })
/** The person's stores as one SQL parameter. Null means every store. */
const stores = (p: string[] | null) => p && JSON.stringify(p)
export const channelViews: Record<string, View> = {
  channels: {
    roles: ['channels', 'owner', 'manager', 'finance'], async run(c) {
      const [conns, waiting, grants, stops, contracts, allocations, listings, outbox, oversell, batches, returns, shopreturns, looks, due] = await Promise.all([
        c.db.all('SELECT * FROM connection WHERE entity=? ORDER BY route', c.entity),
        c.db.all("SELECT i.connection,sum(i.state='new') queued,sum(i.state='review') held,min(CASE WHEN i.state='new' THEN i.at END) oldest FROM connection n CROSS JOIN inbox i INDEXED BY inbox_held ON i.connection=n.id WHERE n.entity=? AND i.state IN ('new','review') GROUP BY i.connection", c.entity),
        c.db.all('SELECT namespace,shop,access_until,refresh_until FROM channel_grant WHERE entity=?', c.entity),
        c.db.all("SELECT id,subject FROM doc WHERE entity=? AND kind='issue' AND state<>'closed' AND subject LIKE 'poolstop:%'", c.entity),
        c.db.all("SELECT json_extract(data,'$.provider') provider,expires FROM doc WHERE entity=? AND kind='contract' AND state='approved' AND expires>? AND json_extract(data,'$.market')=?", c.entity, c.now, c.actor.market),
        c.db.all(`SELECT a.*,COALESCE(${canGrow},0) back,k.code,s.name,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=a.entity AND f.sku=a.sku AND f.location=a.location),0) free FROM allocation a JOIN sku k ON k.id=a.sku JOIN scent s ON s.id=k.scent WHERE a.entity=? ORDER BY k.code,a.slice LIMIT 5000`, c.entity),
        c.db.all('SELECT g.*,k.code,k.volume_ul own_ul,s.name own FROM listing g LEFT JOIN sku k ON k.id=g.sku LEFT JOIN scent s ON s.id=k.scent WHERE g.entity=? ORDER BY g.state DESC LIMIT 2000', c.entity),
        c.db.all(`SELECT * FROM outbox WHERE (id IN (SELECT id FROM outbox INDEXED BY outbox_look WHERE entity=?1 AND ${stuck} AND receipt<>'superseded' ORDER BY at LIMIT 500) OR id IN (SELECT id FROM outbox INDEXED BY outbox_due WHERE entity=?1 AND state IN ('queued','leased') ORDER BY at DESC LIMIT 60)) AND receipt<>'superseded' ORDER BY ${stuck} DESC,at DESC`, c.entity),
        c.db.all("SELECT * FROM oversell WHERE entity=? AND state='open'", c.entity), c.db.all('SELECT * FROM import_batch WHERE entity=? ORDER BY at DESC LIMIT 20', c.entity),
        c.db.all("SELECT r.id,r.state,r.due,o.number,o.origin FROM rma r JOIN orders o ON o.id=r.order_id WHERE r.entity=? AND o.pay='external' AND r.state IN ('requested','received')", c.entity),
        c.db.all("SELECT id,subject,data,updated FROM doc WHERE entity=? AND kind='shopreturn' AND state='open' ORDER BY updated DESC LIMIT 500", c.entity), c.db.all("SELECT key,value FROM setting WHERE entity=? AND substr(key,1,8)='returns:'", c.entity),
        c.db.all("SELECT connection,sum(deadline<?1) late,sum(deadline>=?1 AND deadline<?1+86400000) due,sum(deadline IS NULL) undated FROM (SELECT e.connection,o.id,min(e.deadline) deadline FROM orders o JOIN ext_line e ON e.order_id=o.id WHERE o.entity=?2 AND o.state IN ('open','held') AND e.state='accepted' AND (o.state='held' OR EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state IN ('held','picked'))) GROUP BY e.connection,o.id) GROUP BY connection", c.now, c.entity).then(r => r.map(d => ({ connection: d.connection, late: d.late ?? 0, due: d.due ?? 0, undated: d.undated ?? 0 })))])
      const look = (id: string) => { const s = looks.find(l => l.key === 'returns:' + id); return s && JSON.parse(s.value) }
      return {
        now: c.now, due, connections: conns.map(x => {
          const q = waiting.find(w => w.connection === x.id), g = grants.find(y => y.namespace === x.namespace && y.shop === x.shop), t = transports[x.provider]
          return { ...x, ops: JSON.parse(x.ops), coverage: x.last_ok ? 'known' : 'unknown', age: x.last_ok ? c.now - x.last_ok : null, queued: q?.queued ?? 0, held: q?.held ?? 0, oldest: q?.oldest ?? null, renew_by: g?.refresh_until ?? null, contract: contracts.some(d => d.provider === x.provider), stopped: stops.find(d => d.subject === 'poolstop:' + x.pool)?.id ?? null, sign_in: !!t?.signIn, missing: t ? t.missing?.(c, routes[x.route].market) ?? [] : null, returns_read: look(x.id)?.at ?? null, returns_error: look(x.id)?.error || '' }
        }), allocations, listings, outbox, oversell, batches, returns, shopreturns: shopreturns.map(d => ({ id: d.id, connection: d.subject.split(':')[0], updated: d.updated, ...JSON.parse(d.data) }))
      }
    }
  },
  /** Every matched product of one shop with what it may still offer: ready stock, less the safety stock and what other shops hold. */
  shares: {
    roles: ['channels', 'manager'], async run(c, p) {
      need(c.near(p.at ?? '', 'channels', 'manager'), 'LOCATION', 403)
      const items = await c.db.all(`SELECT k.id sku,k.code,k.volume_ul,s.name,g.item,g.variation,COALESCE(a.target,0) target,COALESCE(a.confirmed,0) confirmed,a.was,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=?1 AND f.sku=k.id AND f.location=?3),0) free,COALESCE((SELECT sum(exposure) FROM allocation x WHERE x.entity=?1 AND x.sku=k.id AND x.location=?3 AND x.slice<>?2),0) others
        FROM (SELECT g.sku,min(g.item) item,g.variation FROM listing g JOIN connection n ON n.id=g.connection WHERE n.entity=?1 AND n.pool=?2 AND n.location=?3 AND g.state='mapped' AND g.sku IS NOT NULL GROUP BY g.sku) g JOIN sku k ON k.id=g.sku AND k.entity=?1 JOIN scent s ON s.id=k.scent LEFT JOIN allocation a ON a.entity=?1 AND a.sku=k.id AND a.location=?3 AND a.slice=?2 ORDER BY s.name,k.volume_ul LIMIT 2000`, c.entity, p.slice ?? '', p.at ?? '')
      const safety = Number((await c.db.one("SELECT value FROM setting WHERE entity=? AND key='safety_units'", c.entity))?.value ?? 0)
      return { safety, items: items.map(({ others, ...r }): Row => ({ ...r, most: Math.max(0, r.free - safety - others) })) }
    }
  },
  /** One parcel as the shop sees it. Reads the vendor, changes nothing. */
  shipment: { roles: ['warehouse', 'manager'], run: (c, p) => shipment(c, p.parcel ?? '') },
  held: { roles: ['channels', 'owner', 'manager'], run: async (c, p) => ({ items: await c.db.all("SELECT i.connection,i.event,i.ref,i.state,i.at,n.route FROM connection n CROSS JOIN inbox i INDEXED BY inbox_held ON i.connection=n.id WHERE n.entity=? AND i.state IN ('new','review') AND (?2='' OR i.connection=?2) ORDER BY i.at LIMIT 100".replace('entity=?', 'entity=?1'), c.entity, p.connection ?? '') }) },
  shoporders: {
    roles: ['channels', 'owner', 'manager', 'finance'], async run(c, p) {
      const mine = "o.entity=?1 AND (?3 IS NULL OR o.location IN (SELECT value FROM json_each(?3))) AND EXISTS(SELECT 1 FROM ext_line e WHERE e.order_id=o.id AND (?2='' OR e.connection=?2))"
      // Orders that still have to be sent come first, the soonest deadline on top. The newest hundred follow.
      const rows = await c.db.all(`WITH waiting AS (SELECT o.id FROM orders o INDEXED BY orders_open WHERE ${mine} AND o.state IN ('open','held') AND (o.state='held' OR EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state IN ('held','picked')))),
        newest AS (SELECT o.id FROM orders o INDEXED BY orders_external WHERE ${mine} AND o.pay='external' ORDER BY o.at DESC LIMIT 100)
        SELECT e.ext_order,e.origin,e.shop,o.id,o.number,o.state,o.day,min(e.deadline) deadline,count(*) lines,sum(e.state='cancelled') cancelled,group_concat(DISTINCT e.attribution) attribution,o.total,o.id IN (SELECT id FROM waiting) waiting FROM orders o JOIN ext_line e ON e.order_id=o.id WHERE o.id IN (SELECT id FROM waiting UNION SELECT id FROM newest) GROUP BY o.id ORDER BY waiting DESC,CASE WHEN o.id IN (SELECT id FROM waiting) THEN COALESCE(min(e.deadline),9e15) ELSE -o.at END LIMIT 401`, c.entity, p.connection ?? '', stores(c.places('channels', 'owner', 'manager', 'finance')))
      return { now: c.now, items: rows.slice(0, 400), more: rows.length > 400 }
    }
  },
  /** Who changed a connection, listing, slice or message, newest first. Words only, no vendor payloads. */
  channeltrail: { roles: ['channels', 'owner', 'manager', 'finance'], async run(c, p) {
    const cols = "SELECT a.seq,a.at,a.op,a.reason,a.detail,COALESCE((SELECT name FROM staff f WHERE f.person=a.person AND f.entity=a.entity LIMIT 1),a.person) name FROM", ours = "substr(a.op,1,instr(a.op,'.')-1) IN ('connection','listing','offer','allocation','outbox','oversell','statement','bank','variance','import')", id = p.id ?? ''
    const past = await withPast(c, 'audit', id, await c.db.all(`${cols} audit a WHERE a.entity=? AND a.object=? AND ${ours} ORDER BY a.seq DESC LIMIT 40`, c.entity, id), 40, r => r.object === id, json => c.db.all(`${cols} ${asTable('audit')} a WHERE ${ours}`, json))
    return { items: past.rows.map(({ seq, ...r }) => r), ...(past.away ? { away: true } : {}) }
  } },
  statement: { wide: true, roles: ['finance', 'owner', 'channels'], async run(c, p) { const x = await c.db.must('STATEMENT', 'SELECT s.*,n.route,n.shop FROM statement s JOIN connection n ON n.id=s.connection WHERE s.id=? AND s.entity=?', p.id ?? '', c.entity); return { ...x, answers: (await c.db.all(answers, c.entity, x.id, null)).map(({ id, n, amount, note, who, account }) => ({ id, n, amount, note, who, account })), lines: await c.db.all('SELECT l.*,o.number FROM statement_line l LEFT JOIN orders o ON o.id=l.order_id WHERE l.statement=? ORDER BY l.n', x.id), revisions: await c.db.all('SELECT id,rev,net,declared,day,state FROM statement WHERE entity=? AND connection=? AND ext=? ORDER BY rev DESC', c.entity, x.connection, x.ext), bank: await c.db.all("SELECT b.reference,b.day,m.amount FROM (SELECT bank,amount FROM bank_match WHERE kind='statement' AND target=?1 UNION ALL SELECT bank,-amount FROM bank_offset WHERE target=?1) m JOIN bank_entry b ON b.id=m.bank ORDER BY b.day,b.id", x.id) } } },
  /** Reads the vendor's own statements and books nothing. A person imports each one after looking at it. */
  payouts: {
    wide: true, roles: ['finance', 'channels', 'owner'], async run(c, p) {
      const x = await c.db.must('CONNECTION', 'SELECT * FROM connection WHERE id=? AND entity=?', p.connection ?? '', c.entity), from = day(p.from, 'from'), to = day(p.to, 'to')
      need(from <= to && Date.parse(to) - Date.parse(from) <= 31 * DAY, 'RANGE_TOO_LONG', 400); need(['read', 'shadow', 'limited', 'monitored'].includes(x.mode) && x.grant_state === 'verified' && JSON.parse(x.ops).includes('statement'), 'OPERATION_NOT_GRANTED')
      const t = transport(x.provider, c, routes[x.route].market as Market); need(t.statements, 'OPERATION_NOT_GRANTED')
      let r; try { r = await t.statements(x.id, from, to, p.cursor ?? '', c) } catch (e) { if (e instanceof Fail) throw e; throw new Fail('VENDOR_UNKNOWN', 503) }
      const known = new Set((await c.db.all("SELECT ext FROM statement WHERE entity=? AND connection=? AND state='current'", c.entity, x.id)).map(s => s.ext))
      return { ...r, statements: r.statements.map(s => ({ ...s, imported: known.has(s.ext), lines: s.lines.slice(0, 1200), cut: s.lines.length > 1200 })) }
    }
  },
  margin: {
    wide: true, roles: ['finance', 'owner'], async run(c, p) {
      const from = p.from ? day(p.from, 'from') : new Date(c.now - 30 * DAY).toISOString().slice(0, 10), to = p.to ? day(p.to, 'to') : new Date(c.now + DAY).toISOString().slice(0, 10), cap = 1500
      const rows = await c.db.all(sold + ' AND o.day BETWEEN ? AND ? ORDER BY o.at DESC LIMIT ?', c.entity, from, to, cap), fees = await feesOf(c, JSON.stringify([...new Set(rows.map(r => r.order_id))]))
      const left = new Map(fees), whole = new Map<string, number>(), last = new Map<string, string>(); for (const r of rows) { whole.set(r.order_id, (whole.get(r.order_id) ?? 0) + r.net); last.set(r.order_id, r.id) }
      const groups = { store: new Map<string, Row>(), house: new Map<string, Row>(), cohort: new Map<string, Row>(), sku: new Map<string, Row>() }
      for (const r of rows) {
        // Order-level fees are shared by line value. The last line takes the remainder, so the parts always add up.
        const all = fees.get(r.order_id) ?? 0, fee = last.get(r.order_id) === r.id ? left.get(r.order_id) ?? 0 : Math.trunc(all * r.net / (whole.get(r.order_id) || 1)); left.set(r.order_id, (left.get(r.order_id) ?? 0) - fee)
        const { sales, cost } = earned(r)
        for (const [k, m] of Object.entries(groups)) { const g = m.get(r[k]) ?? { key: r[k], units: 0, returned: 0, sales: 0, cost: 0, fees: 0, margin: 0, unsettled: 0 }; g.units += r.fulfilled; g.returned += r.returned; g.sales += sales; g.cost += cost; g.fees += fee; g.margin += sales - cost + fee; if (!fees.has(r.order_id) && !/^(web|pos) \//.test(r.store)) g.unsettled += r.fulfilled; m.set(r[k], g) }
      }
      return { currency: c.actor.currency, from, to, partial: rows.length === cap, ...Object.fromEntries(Object.entries(groups).map(([k, m]) => [k, [...m.values()].sort((a, b) => b.margin - a.margin)])) }
    }
  }
}
