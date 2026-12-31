// A trade quote as its buyer reads it. It is made to be sent out, so it holds no cost, no stock, no credit and nobody's name inside the company.
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { need } from './core.ts'
import { marketDay } from './commands/finance.ts'
import { quoteLines, taxIn, taxRules, unitAt } from './commands/trade.ts'

const readers: Role[] = ['manager', 'warehouse', 'buyer', 'finance', 'owner']
export async function quotePaper(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT id,rev,state,expires,data,(SELECT max(at) FROM doc_rev WHERE id=doc.id AND state='approved') approved,(SELECT min(at) FROM doc_rev WHERE id=doc.id AND state='accepted') accepted FROM doc WHERE id=? AND entity=? AND kind='trade_quote'", p.id, c.entity), d = JSON.parse(doc.data) as Row; c.at(d.location, ...readers)
  need(c.covers(['buyer', 'finance', 'owner', 'manager'], readers), 'FORBIDDEN', 403)
  // Nobody can hand out a price that a second person has not checked, or one that no longer counts.
  need(doc.state === 'accepted' || doc.state === 'approved' && doc.expires > c.now, 'TRANSITION')
  const lines = quoteLines(d), [seller, tax, buyer, skus, rules] = await Promise.all([
    c.db.one('SELECT name FROM entity WHERE id=?', c.entity),
    c.db.one("SELECT data FROM doc WHERE entity=? AND kind='tax_profile' AND state='approved' ORDER BY updated DESC LIMIT 1", c.entity),
    c.db.must('TRADE_ACCOUNT', "SELECT json_extract(data,'$.legal_name') name FROM doc WHERE id=? AND entity=? AND kind='trade_account'", d.account, c.entity),
    c.db.all('SELECT k.id,k.code,k.kind,k.volume_ul,k.tax_class,s.name FROM json_each(?2) v CROSS JOIN sku k ON k.id=v.value JOIN scent s ON s.id=k.scent WHERE k.entity=?1', c.entity, JSON.stringify(lines.map(l => l.sku))), taxRules(c, marketDay(c))])
  const items = lines.map((l): Row => { const { tax_class, ...k } = skus.find(x => x.id === l.sku) ?? {}, unit = unitAt(d, l.sku, l.qty), sum = unit * l.qty, bp = rules.get(tax_class)
    return { ...k, id: l.sku, qty: l.qty, unit, sum, tax: bp === undefined ? null : taxIn(sum, bp), steps: [{ from: 1, unit: l.unit }, ...((d.tiers ?? []) as string[]).map(x => x.split('|')).filter(x => x[0] === l.sku).map(x => ({ from: +x[1]!, unit: +x[2]! })).sort((a, b) => a.from - b.from)] } })
  const who = tax ? JSON.parse(tax.data) as Row : null
  return { currency: c.actor.currency, ref: `${String(doc.id).slice(-8).toUpperCase()}-${doc.rev}`, state: doc.state, seller: { name: who?.legal_name ?? seller!.name, address: who ? [who.street, [who.postcode, who.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '', tax_id: who?.tax_id ?? '', phone: who?.phone ?? '' }, buyer: buyer.name, approved: doc.approved, accepted: doc.accepted, expires: doc.expires, total: items.reduce((a, x) => a + x.sum, 0), tax: items.some(x => x.tax === null) ? null : items.reduce((a, x) => a + x.tax, 0), deposit: d.deposit, lead_days: d.lead_days, min_units: d.min_units, samples: d.sample_allowance, artwork: d.artwork, partial: d.partial, items }
}
