// Memberships that one person at the till gave many sales. Points for a friend look like this, and so does a good regular, so the list only names and a manager asks.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'

const DAYS = 30, OFTEN = 3, readers: Role[] = ['manager', 'finance', 'owner']
/** Enough of a name to ask whether it is right. */
export const shortName = (name: string) => { const [first = '', ...more] = name.trim().split(/\s+/); return more.length ? `${first} ${[...more.at(-1)!][0]}.` : first }
/** The most sales first. Whoever added a finished sale answers for it, otherwise whoever sold it. Nothing for people who do not lead. */
export async function sameHand(c: Ctx): Promise<Row[] | undefined> {
  if (!c.has(...readers)) return undefined
  const at = c.places(...readers), rows = await c.db.all(`SELECT s.customer,s.by who,count(*) sales,sum(s.later) later,sum(s.points) points,max(s.at) last FROM (
    SELECT o.at,a.person IS NOT NULL later,COALESCE(a.person,o.person) by,COALESCE((SELECT delta FROM points WHERE kind='earned' AND ref=o.id),0) points,
      CASE WHEN k.merged_into IS NULL THEN k.id ELSE (WITH RECURSIVE m(id,next,n) AS (SELECT k.id,k.merged_into,0 UNION ALL SELECT x.id,x.merged_into,n+1 FROM m JOIN customer x ON x.id=m.next WHERE n<20) SELECT id FROM m ORDER BY n DESC LIMIT 1) END customer
    FROM orders o INDEXED BY orders_recent CROSS JOIN customer k ON k.id=o.customer LEFT JOIN audit a INDEXED BY audit_object ON a.entity=o.entity AND a.object=o.id AND a.op='order.member'
    WHERE o.entity=?1 AND o.at>?2 AND o.channel='pos' AND (?3 IS NULL OR o.location IN (SELECT value FROM json_each(?3)))) s
    GROUP BY s.customer,s.by HAVING count(*)>=${OFTEN} ORDER BY sales DESC,last DESC LIMIT 50`, c.entity, c.now - DAYS * DAY, at ? JSON.stringify(at) : null)
  if (!rows.length) return []
  const names = new Map((await c.db.all('SELECT id,name FROM customer WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(rows.map(r => r.customer)))).map(x => [x.id, x.name as string])), people = new Map((await c.db.all('SELECT person,name FROM staff WHERE entity=? AND person IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(rows.map(r => r.who)))).map(x => [x.person, x.name as string]))
  return rows.map(({ who, customer, ...r }) => ({ ...r, customer, name: shortName(names.get(customer) ?? ''), by: people.get(who) ?? '' }) as Row)
}
