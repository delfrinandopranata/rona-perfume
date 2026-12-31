// A purchase order as its supplier reads it. It is made to be sent out, so it holds no reason, no bill, no sales and nobody's name inside the company.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { need } from './core.ts'

/** Who the company is on paper: its approved tax identity, or else just its name. */
export async function identity(c: Ctx) {
  const [entity, tax] = await Promise.all([c.db.one('SELECT name FROM entity WHERE id=?', c.entity), c.db.one("SELECT data FROM doc WHERE entity=? AND kind='tax_profile' AND state='approved' ORDER BY updated DESC LIMIT 1", c.entity)]), who = tax ? JSON.parse(tax.data) as Row : null
  return { name: who?.legal_name ?? entity!.name, address: who ? [who.street, [who.postcode, who.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '', tax_id: who?.tax_id ?? '', phone: who?.phone ?? '' }
}
export async function orderPaper(c: Ctx, p: Record<string, string>) {
  const o = await c.db.must('PO', "SELECT p.id,p.number,p.rev,p.state,p.currency,p.terms,json_extract(d.data,'$.legal_name') supplier,d.state seller,d.expires,(SELECT min(at) FROM po_rev WHERE po=p.id) placed,(SELECT max(at) FROM po_rev WHERE po=p.id) changed FROM po p JOIN doc d ON d.id=p.supplier WHERE p.id=? AND p.entity=?", p.id, c.entity)
  // What was given up or has fully arrived is no order to send out any more.
  need(o.state === 'open', 'TRANSITION')
  const [buyer, lines, places] = await Promise.all([identity(c),
    c.db.all('SELECT l.sku id,l.ordered qty,l.unit_cost unit,l.schedule,k.code,k.kind,k.volume_ul,s.name FROM po_line l JOIN sku k ON k.id=l.sku JOIN scent s ON s.id=k.scent WHERE l.po=? ORDER BY s.name,k.code', o.id),
    c.db.all("SELECT l.id,l.name,a.street,a.phone FROM location l LEFT JOIN store_place a ON a.entity=l.entity AND a.location=l.id WHERE l.entity=? AND l.state='active' ORDER BY l.kind='warehouse' DESC,l.name", c.entity)])
  const items = lines.map((l): Row => ({ ...l, sum: l.qty * l.unit, schedule: (JSON.parse(l.schedule) as Row[]).map(s => ({ day: s.day, units: s.units })).sort((a, b) => a.day < b.day ? -1 : 1) }))
  return { currency: o.currency, number: o.number, rev: o.rev, placed: o.placed, changed: o.rev > 1 ? o.changed : null, terms: o.terms, supplier: o.supplier, lapsed: o.seller !== 'approved' || o.expires <= c.now, buyer, places, units: items.reduce((a, x) => a + x.qty, 0), total: items.reduce((a, x) => a + x.sum, 0), items }
}
