// What marketplaces may still offer after goods went missing, broke, were held or were recalled.
import type { Ctx } from './bus.ts'
import { newId } from './core.ts'

/** A marketplace is never offered more than is there. Where the shares of the shops add up to more than the units ready to sell, each keeps its part of what is left, rounded down.
 * The units that a store or our own shop keeps back are no promise to a buyer, so they stay. `skus` is SQL that picks the products, with `key` as ?2. Run after the movement. */
export function cutShares(c: Ctx, skus: string, key: string) {
  const ours = "slice NOT IN ('web','pos') AND target>0"
  const cut = `(SELECT a.sku,a.location,a.slice,a.target was,a.target*s.free/s.asked n FROM (SELECT entity,sku,location,asked,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=x.entity AND f.sku=x.sku AND f.location=x.location),0) free
    FROM (SELECT entity,sku,location,sum(target) asked FROM allocation WHERE entity=?1 AND sku IN (${skus}) AND ${ours} GROUP BY sku,location) x) s CROSS JOIN allocation a ON a.entity=s.entity AND a.sku=s.sku AND a.location=s.location AND a.${ours} WHERE s.asked>s.free)`
  const open = "op='publishAllocation' AND state IN ('queued','manual')", stop = "EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='issue' AND d.subject='poolstop:'||z.slice AND d.state<>'closed')", live = `EXISTS(SELECT 1 FROM connection y WHERE y.entity=?1 AND y.pool=z.slice AND y.mode IN ('limited','monitored') AND instr(y.ops,'"stock"')>0)`, ref = newId('q')
  c.add(`UPDATE outbox SET state='dead',receipt='superseded' WHERE entity=?1 AND ${open} AND (json_extract(payload,'$.sku'),json_extract(payload,'$.location'),json_extract(payload,'$.slice')) IN (SELECT sku,location,slice FROM ${cut})`, c.entity, key)
  // One provider pool gets one write, however many storefronts mirror it.
  c.add(`INSERT INTO outbox(id,entity,connection,op,ref,payload,state,receipt,next_at,at) SELECT 'ob_'||lower(hex(randomblob(12))),?1,connection,'publishAllocation',?3||':'||sku||':'||location,json_object('sku',sku,'location',location,'slice',slice,'item',item,'variation',variation,'qty',n),
    CASE WHEN ${stop} THEN 'blocked' WHEN ${live} THEN 'queued' ELSE 'manual' END,CASE WHEN ${stop} THEN 'conflict' ELSE '' END,CAST(?4 AS INTEGER),CAST(?4 AS INTEGER)
    FROM (SELECT x.sku,x.location,x.slice,x.n,g.connection,g.item,g.variation,min(g.connection||' '||g.item||' '||g.variation) FROM ${cut} x CROSS JOIN listing g ON g.entity=?1 AND g.sku=x.sku AND g.state='mapped' CROSS JOIN connection n ON n.id=g.connection AND n.pool=x.slice GROUP BY x.sku,x.location,x.slice) z`, c.entity, key, ref, c.now)
  c.add(`INSERT INTO audit(id,at,entity,person,op,object,detail) SELECT 'a_'||lower(hex(randomblob(12))),CAST(?3 AS INTEGER),?1,?4,'allocation.cut',sku||'/'||slice,json_object('location',location,'was',was,'now',n) FROM ${cut}`, c.entity, key, c.now, c.actor.person)
  c.add(`UPDATE allocation SET target=z.n,updated=CAST(?3 AS INTEGER) FROM ${cut} z WHERE allocation.entity=?1 AND allocation.sku=z.sku AND allocation.location=z.location AND allocation.slice=z.slice`, c.entity, key, c.now)
}
/** The product of one lot, as `skus` above. */
export const ofLot = 'SELECT sku FROM lot WHERE entity=?1 AND id=?2'
