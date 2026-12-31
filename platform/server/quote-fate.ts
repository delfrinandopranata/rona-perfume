// What became of the trade quotes of twelve months: accepted, run out or taken back, after how many days and how far below the store price.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { quoteLines, unitAt } from './commands/trade.ts'
import { remains, rulesToday } from './leaves.ts'

const BACK = 365, CAP = 50
export const middle = (n: number[]) => { const s = [...n].sort((a, b) => a - b), i = s.length >> 1; return s.length ? s.length % 2 ? s[i]! : (s[i - 1]! + s[i]!) / 2 : null }
/** A quote counts once, however often it was changed, from the first day on which a buyer could say yes. One that is being changed has no answer yet. */
export const fateOf = (q: { yes: number | null; state: string; expires: number | null }, now: number) => q.yes ? 'took' : ['draft', 'review'].includes(q.state) ? 'changing' : q.state !== 'approved' ? 'back' : q.expires !== null && q.expires <= now ? 'ran' : 'waits'
export async function quoteFate(c: Ctx) {
  const since = c.now - BACK * DAY, [docs, rules] = await Promise.all([
    c.db.all(`SELECT * FROM (SELECT d.id,d.state,d.expires,d.updated,d.data,(SELECT json_extract(a.data,'$.legal_name') FROM doc a WHERE a.id=json_extract(d.data,'$.account')) name,(SELECT min(at) FROM doc_rev WHERE id=d.id AND state='approved') first,(SELECT min(at) FROM doc_rev WHERE id=d.id AND state='accepted') yes,
      (SELECT max(r.at) FROM doc_rev r WHERE r.id=d.id AND r.state='approved' AND r.at<=COALESCE((SELECT min(at) FROM doc_rev WHERE id=d.id AND state='accepted'),?2)) offered FROM doc d INDEXED BY doc_kind WHERE d.entity=?1 AND d.kind='trade_quote') WHERE first>=?3`, c.entity, c.now, since), rulesToday(c)])
  const read = docs.map(q => ({ ...q, d: JSON.parse(q.data) as Row, fate: fateOf(q as never, c.now) })) as (Row & { d: Row; fate: string })[], skus = JSON.stringify([...new Set(read.flatMap(q => quoteLines(q.d).map(l => l.sku)))])
  const prices = await c.db.all("SELECT p.id,p.sku,p.channel,p.amount,p.starts,p.ends,k.tax_class FROM price p JOIN sku k ON k.id=p.sku WHERE p.entity=?1 AND p.state IN ('approved','retired') AND p.location='*' AND p.channel IN ('*','pos') AND p.sku IN (SELECT value FROM json_each(?2))", c.entity, skus)
  // The store price of the day on which the quote went out, not the one of today.
  const shop = (sku: string, at: number) => { const p = prices.filter(x => x.sku === sku && x.starts <= at && (x.ends === null || x.ends > at)).sort((a, b) => +(b.channel === 'pos') - +(a.channel === 'pos') || b.starts - a.starts || (a.id < b.id ? 1 : -1))[0]; return p ? remains(p.amount, null, rules.get(p.tax_class)).pays : null }
  const items = read.map((q): Row => {
    let value = 0, asked = 0, usual = 0; for (const l of quoteLines(q.d)) { const pays = unitAt(q.d, l.sku, l.qty) * l.qty, s = shop(l.sku, q.offered); value += pays; if (s) { asked += pays; usual += s * l.qty } }
    return { id: q.id, account: q.d.account, name: q.name ?? '', fate: q.fate, gone: q.state === 'retired', expires: q.expires, offered: q.offered, end: q.fate === 'ran' ? q.expires : q.updated, days: q.yes ? (q.yes - q.offered) / DAY : null, value, asked, usual }
  })
  const none = (x: Row) => x.fate === 'ran' || x.fate === 'back', sum = (r: Row[], k: string) => r.reduce((a, x) => a + x[k], 0), days = (r: Row[]) => { const n = middle(r.flatMap(x => x.days === null ? [] : [x.days as number])); return n === null ? null : Math.round(n) }
  const off = (r: Row[]) => { const u = sum(r, 'usual'); return u ? Math.round((u - sum(r, 'asked')) * 10000 / u) : null }, tell = (r: Row[]) => { const took = r.filter(x => x.fate === 'took'), gone = r.filter(none); return { quotes: r.length, took: took.length, gone: gone.length, open: r.length - took.length - gone.length, rate: took.length + gone.length ? Math.round(took.length * 10000 / (took.length + gone.length)) : null, won: sum(took, 'value'), lost: sum(gone, 'value'), days: days(took), off: { took: off(took), gone: off(gone) } } }
  const short = ({ id, name, fate, gone, expires, end, value }: Row): Row => ({ id, name, fate, gone, expires, end, value }), waits = items.filter(x => x.fate === 'waits').sort((a, b) => (a.expires ?? Infinity) - (b.expires ?? Infinity) || (a.id < b.id ? -1 : 1)), gone = items.filter(none).sort((a, b) => b.end - a.end || (a.id < b.id ? -1 : 1))
  const buyers = [...new Set(items.map(x => x.account as string))].map(id => [id, items.filter(x => x.account === id)] as const).map(([id, r]): Row => ({ id, name: r[0]!.name, ...tell(r) })).sort((a, b) => b.lost - a.lost || b.won - a.won || (a.name < b.name ? -1 : 1))
  return { currency: c.actor.currency, ...tell(items), waiting: waits.length, waits: waits.slice(0, CAP).map(short), lapsed: gone.slice(0, CAP).map(short), buyers }
}
