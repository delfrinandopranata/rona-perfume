// Which guides the people of one store say they know: what each person still has to learn, and what only one person can do.
import type { Ctx } from './bus.ts'
import type { Row } from './core.ts'

/** Counts the guides for everybody and those of the store. A person who confirmed an older version is told apart from one who never did. */
export async function skills(c: Ctx, at: string) {
  const here = `x.entity=?1 AND x.state='active' AND EXISTS(SELECT 1 FROM staff_grant r WHERE r.staff=x.id AND (r.location=?2 OR r.location='*' AND r.role IN ('cashier','adviser','warehouse')))`
  const [guides, staff, known] = await Promise.all([
    c.db.all('SELECT id,title FROM guide INDEXED BY guide_place WHERE entity=? AND (location IS NULL OR location=?) ORDER BY title COLLATE NOCASE,id', c.entity, at),
    c.db.all(`SELECT x.id,x.name FROM staff x WHERE ${here} ORDER BY x.name,x.id LIMIT 300`, c.entity, at),
    c.db.all(`SELECT k.guide,k.staff,k.rev=g.rev now FROM guide g INDEXED BY guide_place CROSS JOIN guide_known k ON k.guide=g.id CROSS JOIN staff x ON x.id=k.staff WHERE g.entity=?1 AND (g.location IS NULL OR g.location=?2) AND ${here}`, c.entity, at)])
  const mark = new Map(known.map(k => [k.staff + ' ' + k.guide, k.now ? 'now' : 'old']))
  return { guides: guides.map((g): Row => { const can = staff.filter(s => mark.get(s.id + ' ' + g.id) === 'now'); return { ...g, n: can.length, only: can.length === 1 ? can[0]!.name : null } }),
    people: staff.map((s): Row => { const of = (state?: string) => guides.filter(g => mark.get(s.id + ' ' + g.id) === state).map(g => g.id); return { ...s, now: of('now'), old: of('old'), no: of() } }) }
}
