// Taking a product out of the range. Its past stays, so whatever still moves has to be finished first.
/** What is still open for one product. ?1 company, ?2 product, ?3 now. */
const LEFT: [string, string][] = [
  ['stock', "SELECT sum(s.qty) FROM lot l INDEXED BY lot_sku CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id WHERE l.entity=?1 AND l.sku=?2 AND s.bucket NOT IN ('sold','consumed','disposed','supplier_return') AND s.qty>0"],
  ['order', "SELECT count(DISTINCT o.id) FROM orders o INDEXED BY orders_open CROSS JOIN order_line l ON l.order_id=o.id WHERE o.entity=?1 AND o.state IN ('open','held') AND l.sku=?2 AND l.qty>l.cancelled+l.fulfilled"],
  ['return', "SELECT count(*) FROM order_line l INDEXED BY line_sku CROSS JOIN rma r ON r.line=l.id WHERE l.entity=?1 AND l.sku=?2 AND r.state IN ('requested','received')"],
  ['po', "SELECT count(*) FROM po p JOIN po_line l ON l.po=p.id AND l.sku=?2 WHERE p.entity=?1 AND p.state='open' AND l.ordered>l.received"],
  ['listing', "SELECT count(*) FROM listing g JOIN connection n ON n.id=g.connection AND n.mode<>'disabled' WHERE g.entity=?1 AND g.sku=?2"],
  ['set', "SELECT count(DISTINCT r.kit) FROM recipe r JOIN sku k ON k.id=r.kit AND k.state='active' WHERE r.entity=?1 AND r.component=?2 AND r.edition=(SELECT max(x.edition) FROM recipe x WHERE x.entity=?1 AND x.kit=r.kit)"],
  ['quote', "SELECT count(*) FROM doc d INDEXED BY doc_kind WHERE d.entity=?1 AND d.kind='trade_quote' AND (d.state='accepted' OR d.state='approved' AND d.expires>?3) AND EXISTS(SELECT 1 FROM json_each(d.data,'$.lines') v WHERE substr(v.value,1,instr(v.value,'|')-1)=?2)"]
]
export const skuLeft = `SELECT ${LEFT.map(([what, sql]) => `COALESCE((${sql}),0) "${what}"`).join(',')}`
export const skuDone = LEFT.map(([, sql]) => `COALESCE((${sql}),0)=0`).join(' AND ')
/** A market file (the named row of doc) of a product that is out of the range needs no renewal. */
export const outOfRange = (d = 'doc') => `(${d}.kind IN ('dossier.ID','dossier.MY') AND EXISTS(SELECT 1 FROM sku k WHERE k.id=${d}.subject AND k.state='retired'))`
