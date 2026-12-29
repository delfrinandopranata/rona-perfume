// The care requests of one order or one customer, shown on their pages.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { kinds } from './kinds.ts'

/** One order, or every profile that was joined into one customer. For people who answer such requests in the store of the request. The open ones come first. Anyone else gets none. */
export async function asksOf(c: Ctx, about: 'order' | 'customer', id: string | string[]): Promise<Row[]> {
  const who = kinds.care.read!; if (!c.has(...who)) return []
  const places = c.places(...who); return c.db.all(`SELECT id,state,updated at,json_extract(data,'$.topic') topic,json_extract(data,'$.note') note,json_extract(data,'$.due') due FROM doc INDEXED BY doc_care_${about} WHERE entity=? AND kind='care' AND json_extract(data,'$.${about}') IN (SELECT value FROM json_each(?)) AND (? IS NULL OR json_extract(data,'$.location') IN (SELECT value FROM json_each(?))) ORDER BY state='closed',CASE WHEN state<>'closed' THEN json_extract(data,'$.due') END,updated DESC LIMIT 20`, c.entity, JSON.stringify([id].flat()), places && 'x', JSON.stringify(places ?? []))
}
