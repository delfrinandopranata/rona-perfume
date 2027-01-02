// What each way of paying costs: the fees that finance noted beside bank lines, and how long the money took to arrive.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { bankRefs } from './commands/shared.ts'

const MIXED = 'mixed', MARKET = 'marketplace'
/** Bank lines of these days that were matched. One line has one fee, so a line behind which several accounts stand is a group of its own: how its fee splits is not known. */
export async function payCost(c: Ctx, { from, to }: { from: string; to: string }) {
  const fee = `COALESCE((SELECT sum(l.amount) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=b.entity AND ${bankRefs('b.id')} AND l.account='fees:merchant'),0)`, when = "b.entity=?1 AND b.day BETWEEN ?2 AND ?3 AND b.state='matched'"
  const [lines, bare] = await Promise.all([
    c.db.all(`SELECT b.id,${fee} fee,count(DISTINCT COALESCE(t.merchant,'')) ways,max(t.merchant) merchant,count(t.id) payments,sum(m.amount)-COALESCE((SELECT sum(o.amount) FROM bank_offset o WHERE o.bank=b.id),0) amount,
      sum(CASE WHEN t.id IS NULL THEN 0 ELSE m.amount*max(0,julianday(b.day)-julianday(t.day)) END) waited,max(CASE WHEN t.id IS NOT NULL THEN max(0,julianday(b.day)-julianday(t.day)) END) longest
      FROM bank_entry b INDEXED BY bank_day CROSS JOIN bank_match m ON m.bank=b.id LEFT JOIN tender t ON m.kind='tender' AND t.id=m.target WHERE ${when} GROUP BY b.id`, c.entity, from, to),
    // Money the bank took by itself, such as a monthly fee. No payment stands behind it.
    c.db.one(`SELECT count(*) n,COALESCE(sum(fee),0) fee FROM (SELECT ${fee} fee FROM bank_entry b INDEXED BY bank_day WHERE ${when} AND b.amount<0 AND NOT EXISTS(SELECT 1 FROM bank_match m WHERE m.bank=b.id)) WHERE fee<>0`, c.entity, from, to)])
  const names = new Map((await c.db.all('SELECT id,kind,label FROM merchant WHERE entity=?', c.entity)).map(m => [m.id as string, m])), groups = new Map<string, Row>()
  for (const l of lines) {
    const id = l.ways > 1 ? MIXED : l.merchant ?? MARKET, g = groups.get(id) ?? { id, kind: names.get(id)?.kind ?? id, label: names.get(id)?.label ?? '', lines: 0, bare: 0, payments: 0, amount: 0, fee: 0, waited: 0, longest: null }
    g.lines++; if (!l.fee) g.bare++; g.payments += l.payments; g.amount += l.amount; g.fee += l.fee; g.waited += l.waited; if (l.longest !== null) g.longest = Math.max(g.longest ?? 0, l.longest); groups.set(id, g)
  }
  const last = (g: Row) => g.id === MIXED ? 2 : g.id === MARKET ? 1 : 0, rate = (g: { fee: number; amount: number }) => g.amount > 0 ? Math.round(g.fee * 10000 / g.amount) : null
  const items = [...groups.values()].sort((a, b) => last(a) - last(b) || b.fee - a.fee || b.amount - a.amount || (a.id < b.id ? -1 : 1)).map(({ waited, ...g }): Row => ({ ...g, rate: rate(g as never), days: g.longest === null || g.amount <= 0 || last(g) ? null : Math.round(waited * 10 / g.amount) / 10, longest: last(g) ? null : g.longest }))
  const total = { amount: items.reduce((a, g) => a + g.amount, 0), fee: items.reduce((a, g) => a + g.fee, 0) }
  return { currency: c.actor.currency, from, to, items, total: { ...total, rate: rate(total) }, charges: { n: bare!.n, fee: bare!.fee } }
}
