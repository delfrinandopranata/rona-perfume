// What a store uses up besides its goods: bags, paper, ribbon, printer rolls.
import { DAY, id, list, need, newId, oneOf, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { crew, leads } from './chores.ts'

const one = (c: Ctx, n: string) => c.db.must('SUPPLY_GONE', 'SELECT location,level FROM store_supply WHERE id=? AND entity=?', n, c.entity)

/** An order that is not in after this long is asked about again. Nobody types in when supplies will come. */
export const WAIT = 14 * DAY
/** Whether a supply has to be ordered: nobody did, or the order never came. `now` is the time, or its place in the query. */
export const unordered = (x: string, now: string | number) => `(${x}ordered_at IS NULL OR ${x}ordered_at<=${now}-${WAIT})`

define({
  'supplies.add': { roles: leads, input: { location: id, thing: s(80) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), n = newId('su'); c.guard('SUPPLY_MANY', '(SELECT count(*) FROM store_supply INDEXED BY store_supply_place WHERE entity=?1 AND location=?2)<60', c.entity, l.id)
    c.object = n; c.add("INSERT INTO store_supply(id,entity,location,thing,level,staff,at) VALUES(?,?,?,?,'enough',?,?)", n, c.entity, l.id, i.thing, c.actor.staff, c.now); return { id: n }
  } },
  /** The same thing under a better name. What was said about it and its order stay. */
  'supplies.rename': { roles: leads, input: { id, thing: s(80) }, async run(c, i) {
    const x = await one(c, i.id); c.at(x.location, ...leads); c.guard('SUPPLY_GONE', 'EXISTS(SELECT 1 FROM store_supply WHERE id=?)', i.id).add('UPDATE store_supply SET thing=? WHERE id=?', i.thing, i.id)
  } },
  'supplies.drop': { roles: leads, input: { id }, async run(c, i) { const x = await one(c, i.id); c.at(x.location, ...leads); c.add('DELETE FROM store_supply WHERE id=?', i.id) } },
  /** Enough again means that the order has arrived. Going from low to out leaves the order as it is. */
  'supplies.level': { roles: crew, input: { id, level: oneOf('enough', 'low', 'out') }, async run(c, i) {
    const x = await one(c, i.id); c.at(x.location, ...crew)
    c.add("UPDATE store_supply SET level=?1,staff=?2,at=?3,ordered_by=CASE WHEN ?1='enough' THEN NULL ELSE ordered_by END,ordered_at=CASE WHEN ?1='enough' THEN NULL ELSE ordered_at END WHERE id=?4", i.level, c.actor.staff, c.now, i.id)
  } },
  /** Ordered, or an order that is late is still expected or was placed once more. Its time starts anew. */
  'supplies.order': { roles: leads, input: { id }, async run(c, i) {
    const x = await one(c, i.id); c.at(x.location, ...leads)
    c.guard('SUPPLY_ORDERED', `EXISTS(SELECT 1 FROM store_supply WHERE id=? AND level<>'enough' AND ${unordered('', c.now)})`, i.id).add('UPDATE store_supply SET ordered_by=?,ordered_at=? WHERE id=?', c.actor.staff, c.now, i.id)
  } },
  /** Noted by mistake, or it never came. What is left stays as it was said, so the thing is needed again. */
  'supplies.unorder': { roles: leads, input: { id }, async run(c, i) {
    const x = await one(c, i.id); c.at(x.location, ...leads)
    c.guard('SUPPLY_UNORDERED', 'EXISTS(SELECT 1 FROM store_supply WHERE id=? AND ordered_at IS NOT NULL)', i.id).add('UPDATE store_supply SET ordered_by=NULL,ordered_at=NULL WHERE id=?', i.id)
  } },
  /** The same thing for several stores in one order. It is noted for all of them or for none. */
  'supplies.bulk': { roles: leads, input: { ids: list(id, 100, 1) }, async run(c, i) {
    const ids = [...new Set(i.ids as string[])], rows = await c.db.all('SELECT id,location FROM store_supply WHERE entity=? AND id IN (SELECT value FROM json_each(?))', c.entity, JSON.stringify(ids)); need(rows.length === ids.length, 'SUPPLY_GONE'); for (const r of rows) c.at(r.location, ...leads)
    c.guard('SUPPLY_ORDERED', `(SELECT count(*) FROM store_supply WHERE id IN (SELECT value FROM json_each(?)) AND level<>'enough' AND ${unordered('', c.now)})=?`, JSON.stringify(ids), ids.length).add('UPDATE store_supply SET ordered_by=?,ordered_at=? WHERE id IN (SELECT value FROM json_each(?))', c.actor.staff, c.now, JSON.stringify(ids)); return { ordered: ids.length }
  } }
})
