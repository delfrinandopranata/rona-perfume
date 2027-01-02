// What the goods of a purchase order are worth, as parts of a query.
/** What came for an order, and what went back to the supplier, at what each lot cost. Consigned goods are paid by settlement instead. */
export const CAME = "(SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=l.entity AND m.ref=l.id AND m.lot=l.id AND m.reason='receive' AND m.from_loc IS NULL)-COALESCE((SELECT sum(m.qty) FROM movement m INDEXED BY movement_ref WHERE m.entity=l.entity AND m.ref='miscount:'||l.id),0)", WENT = "(SELECT sum(s.qty) FROM stock s WHERE s.entity=l.entity AND s.lot=l.id AND s.bucket='supplier_return')"
export const worth = (po: string, units: string) => `COALESCE((SELECT sum(l.unit_cost*(${units})) FROM lot l WHERE l.po=${po} AND l.ownership<>'consignment'),0)`
/** What the goods of an order `p` are worth that came without a bill from the supplier. */
export const unpaidWorth = `${worth('p.id', CAME)}-${worth('p.id', WENT)}`
