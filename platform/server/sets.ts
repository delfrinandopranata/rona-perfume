// What became of the discovery sets of the last twelve months: each set carries a credit, and the order that used it names the bottle.
// A customer who bought a bottle without the credit is not counted, because nothing ties that order to the set.
import { DAY, dayIn } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { CREDIT_LIFE } from './books.ts'

const SETS = 5000
type End = 'bottle' | 'coming' | 'back' | 'open' | 'lapsed'
/** Where one set stands. A bottle that came back does not count, and its credit stays spent. So does the credit of a bottle that was taken off its order. */
export const endOf = (b: Row, now: number): End => b.state === 'redeemed' ? b.fulfilled > b.returned ? 'bottle' : b.fulfilled ? 'back' : b.cancelled && b.cancelled >= b.qty ? 'lapsed' : 'coming' : b.state === 'granted' && b.expires > now ? 'open' : 'lapsed'
const middle = (x: number[]) => { const s = x.toSorted((a, b) => a - b), n = s.length >> 1; return !s.length ? null : s.length % 2 ? s[n]! : Math.round((s[n - 1]! + s[n]!) / 2) }
export async function sets(c: Ctx) {
  // A set that came back unused has a void credit and is not counted as sold. Only one line of an order carries the credit.
  const rows = await c.db.all(`SELECT b.state,b.expires,k.id kit,k.code kit_code,ks.name kit_name,o.at used,u.fulfilled,u.returned,u.cancelled,u.qty,u.net,z.id scent,z.name
    FROM sku k CROSS JOIN order_line l INDEXED BY line_sku ON l.entity=k.entity AND l.sku=k.id CROSS JOIN benefit b INDEXED BY benefit_source ON b.source_order=l.order_id AND b.source_line=l.id JOIN scent ks ON ks.id=k.scent
    LEFT JOIN orders o ON b.state='redeemed' AND o.id=b.used_order LEFT JOIN order_line u ON u.order_id=o.id AND u.snapshot->>'credit'>0 LEFT JOIN sku uk ON uk.id=u.sku LEFT JOIN scent z ON z.id=uk.scent
    WHERE k.entity=?1 AND k.kind='kit' AND b.kind='discovery' AND b.state<>'void' AND b.expires>?2 ORDER BY b.expires DESC,b.id LIMIT ${SETS + 1}`, c.entity, c.now - 365 * DAY + CREDIT_LIFE)
  const all = rows.slice(0, SETS).map((r): Row => ({ ...r, end: endOf(r, c.now), ym: dayIn(c.actor.market, r.expires - CREDIT_LIFE).slice(0, 7), days: r.used ? Math.max(0, Math.floor((r.used - r.expires + CREDIT_LIFE) / DAY)) : null, sales: r.fulfilled ? Math.round(r.net * (r.fulfilled - r.returned) / r.qty) : 0 }))
  const sum = (x: Row[]) => { const n = (e: End) => x.filter(r => r.end === e).length, won = x.filter(r => r.end === 'bottle'); return { sold: x.length, bottle: won.length, coming: n('coming'), back: n('back'), open: n('open'), lapsed: n('lapsed'), sales: won.reduce((a, r) => a + r.sales, 0) } }
  const by = (x: Row[], k: string) => { const m = new Map<string, Row[]>(); for (const r of x) m.set(r[k], [...(m.get(r[k]) ?? []), r]); return [...m] }, won = all.filter(r => r.end === 'bottle')
  return {
    currency: c.actor.currency, ...sum(all), days: middle(won.map(r => r.days)),
    months: by(all, 'ym').map(([ym, x]): Row => ({ ym, ...sum(x) })).sort((a, b) => a.ym < b.ym ? 1 : -1),
    kits: by(all, 'kit').map(([id, x]): Row => ({ id, name: x[0]!.kit_name, code: x[0]!.kit_code, ...sum(x) })).sort((a, b) => b.sold - a.sold || (a.code < b.code ? -1 : 1)),
    scents: by(won, 'scent').map(([id, x]): Row => ({ id, name: x[0]!.name, n: x.length, sales: sum(x).sales })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)),
    ...(rows.length > SETS ? { more: true } : {})
  }
}
