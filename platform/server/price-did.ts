// What past price changes did: units and money left in the weeks before a change, beside the same number of weeks after it.
import { DAY } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { costOf } from './channel-views.ts'
import { remains, rulesToday } from './leaves.ts'

const BACK = 180, WEEK = 7 * DAY, LEAST = 2, MOST = 4, CAP = 100, OWN = ['web', 'pos']
export interface Span { at: number; end: number; amount: number | null }
/** The price for all stores in one channel through time. A price of the channel goes before the one for all channels, as in a sale. One that stood for less than a day was a slip and is left out. */
export function spans(prices: Row[], channel: string, now: number): Span[] {
  const mine = prices.filter(p => p.location === '*' && ['*', channel].includes(p.channel) && p.starts <= now && (p.ends === null || p.ends > p.starts)), marks = [...new Set(mine.flatMap(p => [p.starts, p.ends ?? now]).filter(x => x < now))].sort((a, b) => a - b), out: Span[] = []
  for (const [i, at] of marks.entries()) {
    const on = mine.filter(p => p.starts <= at && (p.ends === null || p.ends > at)).sort((a, b) => +(b.channel !== '*') - +(a.channel !== '*') || b.starts - a.starts || (a.id < b.id ? 1 : -1))[0], end = marks[i + 1] ?? now
    const last = out.at(-1), amount = on?.amount ?? null; if (last && last.amount === amount) last.end = end; else out.push({ at, end, amount })
  }
  const kept: Span[] = []; for (const s of out) { if (s.end - s.at < DAY && s.end < now) continue; const last = kept.at(-1); if (last && last.amount === s.amount) last.end = s.end; else kept.push({ ...s }) }
  return kept
}
/** Whole weeks, so that both sides have the same days of the week. Null while the time after the change is still too short, 0 when it can never be long enough. */
export function weeksOf(was: Span, is: Span, now: number) {
  const before = Math.floor((is.at - was.at) / WEEK), after = Math.floor((is.end - is.at) / WEEK); if (before < LEAST) return 0
  return after >= LEAST ? Math.min(before, after, MOST) : is.end >= now ? null : 0
}
export async function priceDid(c: Ctx) {
  const since = c.now - BACK * DAY, [skus, rules] = await Promise.all([
    c.db.all("SELECT k.id,k.code,k.kind,k.volume_ul,k.tax_class,s.name FROM sku k JOIN scent s ON s.id=k.scent WHERE k.entity=? AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit')", c.entity), rulesToday(c)])
  const prices = await c.db.all("SELECT id,sku,location,channel,amount,starts,ends FROM price WHERE entity=?1 AND state IN ('approved','retired') AND starts<=?2 AND channel IN ('*','web','pos') AND sku IN (SELECT sku FROM price WHERE entity=?1 AND starts<=?2 AND (starts>?3 OR ends>?3))", c.entity, c.now, since), of = new Map<string, Row[]>(); for (const p of prices) { const x = of.get(p.sku); if (x) x.push(p); else of.set(p.sku, [p]) }
  const found = new Map<string, Row>(), short = new Set<string>()
  for (const k of skus) for (const channel of OWN) {
    const mine = of.get(k.id) ?? [], line = spans(mine, channel, c.now)
    for (const [i, is] of line.entries()) {
      const was = line[i - 1]; if (!was || is.at <= since || was.amount === null || is.amount === null) continue
      // Web and store that changed together are one change, over the weeks that both have.
      const id = [k.id, is.at, was.amount, is.amount].join('|'), weeks = weeksOf(was, is, c.now); if (weeks === 0) { short.add(id); continue }
      const x = found.get(id), pays = (n: number) => remains(n, null, rules.get(k.tax_class)).pays
      if (x) { x.channels.push(channel); x.weeks = x.weeks === null || weeks === null ? null : Math.min(x.weeks, weeks) } else { const { tax_class: _t, id: sku, ...what } = k; found.set(id, { ...what, id, sku, at: is.at, was: pays(was.amount), now: pays(is.amount), up: is.amount > was.amount, channels: [channel], weeks }) }
    }
  }
  const all = [...found.values()].sort((a, b) => b.at - a.at || (a.id < b.id ? -1 : 1)), ready = all.filter(x => x.weeks), waits = all.filter(x => !x.weeks).map(({ weeks: _w, ...x }): Row => ({ ...x, due: x.at + LEAST * WEEK })), some = ready.slice(0, CAP)
  // A store with a price of its own did not see this change, so its sales stay out on both sides.
  const cells = some.flatMap(x => (x.channels as string[]).map(ch => { const from = x.at - x.weeks * WEEK, to = x.at + x.weeks * WEEK; return { id: x.id, sku: x.sku, channel: ch, from, at: x.at, to, out: [...new Set((of.get(x.sku) ?? []).filter(p => p.location !== '*' && ['*', ch].includes(p.channel) && p.starts < to && (p.ends === null || p.ends > from)).map(p => p.location as string))] } }))
  const sold = cells.length ? await c.db.all(`SELECT w.value->>'id' id,o.at>=w.value->>'at' later,sum(l.fulfilled) units,sum(CASE WHEN l.discount>0 THEN l.fulfilled ELSE 0 END) cut,sum((l.net-l.tax)*l.fulfilled/l.qty) net,sum(${costOf}) cost FROM json_each(?2) w CROSS JOIN order_line l INDEXED BY line_sku ON l.entity=?1 AND l.sku=w.value->>'sku' CROSS JOIN orders o ON o.id=l.order_id
    WHERE l.fulfilled>0 AND o.channel=w.value->>'channel' AND o.at>=w.value->>'from' AND o.at<w.value->>'to' AND o.location NOT IN (SELECT value FROM json_each(w.value,'$.out')) GROUP BY 1,2`, c.entity, JSON.stringify(cells)) : []
  const side = (id: string, later: number, weeks: number) => { const s = sold.find(r => r.id === id && r.later === later), left = s ? s.net - s.cost : 0; return { units: s?.units ?? 0, cut: s?.cut ?? 0, pace: Math.round((s?.units ?? 0) * 10 / weeks) / 10, left: Math.round(left / weeks) } }
  const items = some.map((x): Row => { const before = side(x.id, 0, x.weeks), after = side(x.id, 1, x.weeks); return { ...x, before, after, gain: after.left - before.left, quiet: !before.units && !after.units, out: cells.some(k => k.id === x.id && k.out.length > 0) } }).sort((a, b) => +a.quiet - +b.quiet || a.gain - b.gain || b.at - a.at || (a.id < b.id ? -1 : 1))
  return { currency: c.actor.currency, days: BACK, more: items.filter(x => !x.quiet && x.gain > 0).length, less: items.filter(x => x.gain < 0).length, items, over: ready.length - some.length, waits: waits.slice(0, CAP), waiting: waits.length, short: [...short].filter(id => !found.has(id)).length }
}
