// What the goods of a purchase order are worth, as parts of a query.
/** What came for an order, and what went back to the supplier, at what each lot cost. Consigned goods are paid by settlement instead. */
export const CAME = "(SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=l.entity AND m.ref=l.id AND m.lot=l.id AND m.reason='receive' AND m.from_loc IS NULL)-COALESCE((SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=l.entity AND m.ref='miscount:'||l.id),0)", WENT = "(SELECT sum(s.qty) FROM stock s WHERE s.entity=l.entity AND s.lot=l.id AND s.bucket='supplier_return')"
export const worth = (po: string, units: string) => `COALESCE((SELECT sum(l.unit_cost*(${units})) FROM lot l WHERE l.po=${po} AND l.ownership<>'consignment'),0)`
/** What the bills of an order `p` come to, less its credit notes. */
export const billedSum = 'COALESCE((SELECT sum(i.amount) FROM supplier_invoice i WHERE i.entity=p.entity AND i.supplier=p.supplier AND i.po=p.id),0)'
/** What the goods of an order `p` are worth that no bill from the supplier covers. */
export const unpaidWorth = `(${worth('p.id', CAME)}-${worth('p.id', WENT)}-${billedSum})`
/** Whether that is a bill still to come. A bill for the whole order may be a little lower than its goods, so most of what came since the last bill has to be without one. */
export const unpaidGoods = `${unpaidWorth}>0 AND 2*${unpaidWorth}>COALESCE((SELECT sum(l.unit_cost*(${CAME}-COALESCE(${WENT},0))) FROM lot l WHERE l.po=p.id AND l.ownership<>'consignment' AND l.received_at>=p.unbilled),0)`
