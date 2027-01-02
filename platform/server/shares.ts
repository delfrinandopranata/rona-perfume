// What marketplaces may still offer after goods went missing, broke, were held or were recalled.
import type { Ctx } from './bus.ts'
import { newId } from './core.ts'

/** What the share x can be at most: units ready to sell, less the safety stock and the other shares. */
const left = (x: string) => `(COALESCE((SELECT qty FROM free_stock f WHERE f.entity=${x}.entity AND f.sku=${x}.sku AND f.location=${x}.location),0)-COALESCE((SELECT CAST(value AS INTEGER) FROM setting WHERE entity=${x}.entity AND key='safety_units'),0)-COALESCE((SELECT sum(o.exposure) FROM allocation o WHERE o.entity=${x}.entity AND o.sku=${x}.sku AND o.location=${x}.location AND o.slice<>${x}.slice),0))`

/** A marketplace is never offered more than is there. Where the shares of the shops add up to more than the units ready to sell, each keeps its part of what is left. The units that rounding leaves over go to the shops that lost most by it, so none is kept from buyers.
 * The units that a store or our own shop keeps back are no promise to a buyer, so they stay. `skus` is SQL that picks the products, with `key` as ?2. Run after the movement. */
export function cutShares(c: Ctx, skus: string, key: string) {
  const ours = "slice NOT IN ('web','pos') AND target>0"
  const cut = `(SELECT * FROM (SELECT sku,location,slice,was,low+(place<=free-sum(low) OVER (PARTITION BY sku,location)) n FROM (SELECT a.sku,a.location,a.slice,a.target was,s.free,a.target*s.free/s.asked low,row_number() OVER (PARTITION BY a.sku,a.location ORDER BY a.target*s.free%s.asked DESC,COALESCE(a.was,a.target) DESC,a.slice) place FROM (SELECT entity,sku,location,asked,COALESCE((SELECT qty FROM free_stock f WHERE f.entity=x.entity AND f.sku=x.sku AND f.location=x.location),0) free
    FROM (SELECT entity,sku,location,sum(target) asked FROM allocation WHERE entity=?1 AND sku IN (${skus}) AND ${ours} GROUP BY sku,location) x) s CROSS JOIN allocation a ON a.entity=s.entity AND a.sku=s.sku AND a.location=s.location AND a.${ours} WHERE s.asked>s.free)) WHERE n<was)`
  const open = "op='publishAllocation' AND state IN ('queued','manual')", stop = "EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='issue' AND d.subject='poolstop:'||z.slice AND d.state<>'closed')", live = `EXISTS(SELECT 1 FROM connection y WHERE y.entity=?1 AND y.pool=z.slice AND y.mode IN ('limited','monitored') AND instr(y.ops,'"stock"')>0)`, ref = newId('q')
  c.add(`UPDATE outbox SET state='dead',receipt='superseded' WHERE entity=?1 AND ${open} AND (json_extract(payload,'$.sku'),json_extract(payload,'$.location'),json_extract(payload,'$.slice')) IN (SELECT sku,location,slice FROM ${cut})`, c.entity, key)
  // One provider pool gets one write, however many storefronts mirror it.
  c.add(`INSERT INTO outbox(id,entity,connection,op,ref,payload,state,receipt,next_at,at) SELECT 'ob_'||lower(hex(randomblob(12))),?1,connection,'publishAllocation',?3||':'||sku||':'||location,json_object('sku',sku,'location',location,'slice',slice,'item',item,'variation',variation,'qty',n),
    CASE WHEN ${stop} THEN 'blocked' WHEN ${live} THEN 'queued' ELSE 'manual' END,CASE WHEN ${stop} THEN 'conflict' ELSE '' END,CAST(?4 AS INTEGER),CAST(?4 AS INTEGER)
    FROM (SELECT x.sku,x.location,x.slice,x.n,g.connection,g.item,g.variation,min(g.connection||' '||g.item||' '||g.variation) FROM ${cut} x CROSS JOIN listing g ON g.entity=?1 AND g.sku=x.sku AND g.state='mapped' CROSS JOIN connection n ON n.id=g.connection AND n.pool=x.slice GROUP BY x.sku,x.location,x.slice) z`, c.entity, key, ref, c.now)
  c.add(`INSERT INTO audit(id,at,entity,person,op,object,detail) SELECT 'a_'||lower(hex(randomblob(12))),CAST(?3 AS INTEGER),?1,?4,'allocation.cut',sku||'/'||slice,json_object('location',location,'was',was,'now',n) FROM ${cut}`, c.entity, key, c.now, c.actor.person)
  c.add(`UPDATE allocation SET was=COALESCE(allocation.was,z.was),target=z.n,updated=CAST(?3 AS INTEGER) FROM ${cut} z WHERE allocation.entity=?1 AND allocation.sku=z.sku AND allocation.location=z.location AND allocation.slice=z.slice`, c.entity, key, c.now)
}
/** More than this lowered share (a) can be offered again: there is room beside the safety stock and the other shares, and the shop can take a number.
 * Setting a number that is as high as it can be keeps the note of the old share, any other number ends it (`kept`). */
export const canGrow = `(a.was>a.target AND EXISTS(SELECT 1 FROM connection n CROSS JOIN listing g ON g.connection=n.id AND g.sku=a.sku AND g.state='mapped' WHERE n.entity=a.entity AND n.pool=a.slice AND n.location=a.location)
  AND NOT EXISTS(SELECT 1 FROM connection n WHERE n.entity=a.entity AND n.pool=a.slice AND n.mode IN ('paused','disabled')) AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=a.entity AND d.kind='issue' AND d.subject='poolstop:'||a.slice AND d.state<>'closed') AND ${left('a')}>a.target)`
export const kept = `was=CASE WHEN allocation.was>excluded.target AND excluded.target>=${left('allocation')} THEN allocation.was END`
/** The product of one lot, as `skus` above. */
export const ofLot = 'SELECT sku FROM lot WHERE entity=?1 AND id=?2'
