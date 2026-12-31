// The care requests of one order or one customer, shown on their pages.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { kinds } from './kinds.ts'

/** Days without a word after which an answered question is finished. */
export const QUIET = 7
/** The last thing that happened to this question is the store's answer, so nobody at the store has anything left to do. An order, a correction, a reaction or a return can need more than words, so those stay work. */
export const rests = (d = 'd') => `${d}.state='working' AND json_extract(${d}.data,'$.topic') IN ('Customer: product','Customer: other') AND COALESCE(json_extract(${d}.data,'$.answer'),'')<>'' AND EXISTS(SELECT 1 FROM doc_rev z WHERE z.id=${d}.id AND z.rev=${d}.rev AND z.note='answered')`
/** One order, or every profile that was joined into one customer. For people who answer such requests in the store of the request. The open ones come first. Anyone else gets none. */
export async function asksOf(c: Ctx, about: 'order' | 'customer', id: string | string[]): Promise<Row[]> {
  const who = kinds.care.read!; if (!c.has(...who)) return []
  const places = c.places(...who); return c.db.all(`SELECT id,state,updated at,json_extract(data,'$.topic') topic,json_extract(data,'$.note') note,json_extract(data,'$.due') due,(${rests('doc')}) rests FROM doc INDEXED BY doc_care_${about} WHERE entity=? AND kind='care' AND json_extract(data,'$.${about}') IN (SELECT value FROM json_each(?)) AND (? IS NULL OR json_extract(data,'$.location') IN (SELECT value FROM json_each(?))) ORDER BY state='closed',CASE WHEN state<>'closed' THEN json_extract(data,'$.due') END,updated DESC LIMIT 20`, c.entity, JSON.stringify([id].flat()), places && 'x', JSON.stringify(places ?? []))
}
