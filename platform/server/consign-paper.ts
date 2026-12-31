// What was sold for the owner of goods on consignment, on paper: one settlement, or what the next one will pay. It is made to be sent out, so it names no buyer, no order and no store.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { identity } from './order-paper.ts'
import { settledItems } from './store-views.ts'

const add = (rows: Row[], k: string) => rows.reduce((a, r) => a + r[k], 0)
export async function consignPaper(c: Ctx, p: Record<string, string>) {
  const supplier = p.supplier ?? '', s = await c.db.must('SUPPLIER', "SELECT json_extract(data,'$.legal_name') name FROM doc WHERE id=? AND entity=? AND kind='supplier'", supplier, c.entity)
  const [x, us, days, here] = await Promise.all([settledItems(c, p), identity(c),
    c.db.all('SELECT id,day,at FROM consign_statement WHERE entity=? AND supplier=? ORDER BY at DESC', c.entity, supplier),
    c.db.all(`SELECT k.id,k.code,k.kind,k.volume_ul,z.name,sum(s.qty) units FROM location n CROSS JOIN stock s INDEXED BY stock_place ON s.entity=n.entity AND s.location=n.id AND s.qty>0 AND s.bucket NOT IN ('sold','consumed','disposed','supplier_return') JOIN lot l ON l.id=s.lot AND l.ownership='consignment' AND l.supplier=?2 JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE n.entity=?1 GROUP BY k.id ORDER BY z.name,k.volume_ul,k.code`, c.entity, supplier)])
  const at = p.statement ? days.findIndex(d => d.id === p.statement) + 1 : 0, items = x.items as Row[]
  return { currency: c.actor.currency, supplier: s.name, from: us, ref: p.statement ? p.statement.slice(-8).toUpperCase() : null, day: x.day, since: days[at]?.day ?? null, amount: x.amount, gross: x.gross, commission: x.commission, sold: add(items, 'sold'), back: add(items, 'back'), items, here, left: add(here, 'units') }
}
