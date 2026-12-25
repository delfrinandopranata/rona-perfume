// Opening data: every source row gets a verdict before anything is created from it.
import { day, id, int, list, need, newId, obj, oneOf, opt, s } from '../core.ts'
import type { Check, Row } from '../core.ts'
import { define } from '../bus.ts'

const shapes: Record<string, Check> = {
  product: obj({ key: id, house: s(80), name: s(80), kind: oneOf('bottle', 'partner', 'vial', 'kit'), ml: int(1, 5000), price: int(1) }), supplier: obj({ key: id, legal_name: s(), rights: s(200) }),
  opening: obj({ key: id, sku: id, lot: s(64), qty: int(1, 1000000), unit_cost: int() }), order: obj({ key: id, total: int(1), paid: int(), promised: day })
}
define({
  'onboard.stage': {
    roles: ['buyer', 'admin', 'finance'], wide: true, input: { kind: oneOf('product', 'supplier', 'opening', 'order'), rows: list(v => v, 200, 1), exclude: opt(list(int(1, 200), 200), []) },
    async run(c, i) {
      const keys = i.rows.map((r: any) => String(r?.key ?? '').slice(0, 80)), b = newId('on'), totals: Record<string, number> = {}, here = new Set<string>()
      need(i.exclude.every((n: number) => n <= i.rows.length), 'INPUT', 400, { field: 'exclude' })
      const [seen, known] = await Promise.all([c.db.all("SELECT DISTINCT key FROM onboarding_row WHERE entity=?1 AND kind=?2 AND verdict='accepted' AND key IN (SELECT value FROM json_each(?3))", c.entity, i.kind, JSON.stringify(keys)),
        i.kind === 'opening' ? c.db.all('SELECT code FROM sku WHERE entity=?1 AND code IN (SELECT value FROM json_each(?2))', c.entity, JSON.stringify(i.rows.map((r: any) => String(r?.sku ?? '')))) : []])
      const before = new Set(seen.map(x => x.key)), codes = new Set(known.map(x => x.code)), rows: Row[] = []
      i.rows.forEach((raw: any, n: number) => {
        let verdict = 'accepted', reason = ''; const key = keys[n]
        if (i.exclude.includes(n + 1)) { verdict = 'excluded'; reason = 'Excluded by operator' }
        else try {
          const r = shapes[i.kind](raw, 'row')
          if (i.kind === 'opening' && !codes.has(r.sku)) { verdict = 'quarantined'; reason = 'Unknown SKU' }
          if (i.kind === 'order' && r.paid > r.total) { verdict = 'quarantined'; reason = 'Paid above total' }
        } catch (e: any) { verdict = 'quarantined'; reason = 'Invalid ' + String(e.detail?.field ?? 'row').replace(/^row\./, '') }
        // Only an accepted row makes a later one a repeat, so a corrected row can follow a refused one.
        if (verdict === 'accepted') { if (here.has(key) || before.has(key)) verdict = 'repeat'; here.add(key) }
        totals[verdict] = (totals[verdict] ?? 0) + 1; rows.push({ n: n + 1, key, body: JSON.stringify(raw ?? null).slice(0, 2000), verdict, reason })
      })
      c.add("INSERT INTO onboarding_row(batch,n,entity,kind,key,body,verdict,reason) SELECT ?1,json_extract(value,'$.n'),?2,?3,json_extract(value,'$.key'),json_extract(value,'$.body'),json_extract(value,'$.verdict'),json_extract(value,'$.reason') FROM json_each(?4)", b, c.entity, i.kind, JSON.stringify(rows))
      c.object = b; return { id: b, totals }
    }
  }
})
