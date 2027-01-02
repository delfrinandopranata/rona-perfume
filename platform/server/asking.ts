// Changes to one lot, product or recall that still wait for a second person, for the page of that thing.
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'

/** Only changes that the page itself is about. An amount can reveal cost, so it stays on the page of approvals. */
const OPS = ['price.set', 'switch.set', 'lot.correct', 'lot.miscount', 'lot.cost', 'stock.move', 'recall.close', 'sku.tax', 'trade.extend']
/** `ids` are the keys of the thing, with commas between them. Anybody who works where the change would happen learns that it waits; `open` says who may also read the request. */
export async function asking(c: Ctx, ids: string, all: Role[]): Promise<Row[]> {
  const about = ids.split(',').filter(x => /^[\w-]{1,80}$/.test(x)).slice(0, 60); if (!about.length) return []
  const rows = await c.db.all(`SELECT a.id,a.op,a.input,a.summary,a.requester,a.created,a.expires,(SELECT name FROM staff t WHERE t.id=a.requester_staff) asker FROM approval a WHERE a.entity=?1 AND a.state='pending' AND a.expires>?2 AND a.op IN (SELECT value FROM json_each(?3))
    AND (EXISTS(SELECT 1 FROM json_each(a.input) v WHERE v.type='text' AND v.key IN ('id','lot','sku','target','quote') AND v.value IN (SELECT value FROM json_each(?4))) OR EXISTS(SELECT 1 FROM json_each(a.input,'$.skus') v WHERE v.value IN (SELECT value FROM json_each(?4)))) ORDER BY a.created LIMIT 50`, c.entity, c.now, JSON.stringify(OPS), JSON.stringify(about))
  return rows.flatMap(a => {
    const s = JSON.parse(a.summary), i = JSON.parse(a.input), mine = a.requester === c.actor.person; if (!mine && s.place && s.place !== '*' && !c.near(s.place, ...all)) return []
    return [{ id: a.id, op: a.op, asker: a.asker, created: a.created, expires: a.expires, mine, open: mine || c.has(...s.approvers, 'owner', 'admin'), ...(typeof i.qty === 'number' ? { qty: i.qty } : {}) }]
  })
}
