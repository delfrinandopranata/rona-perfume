// What a store notes about its own trade: products asked for and not there, and what it wants to sell in a month.
import { id, int, need, newId, s } from '../core.ts'
import { define } from '../bus.ts'
import { freeUnits } from '../policy.ts'
import { marketDay } from './finance.ts'
import { openShift } from './sales.ts'

define({
  /** `qty` is what the customer wanted. Counts only what the store could not hand over, so the figure never holds a sale that went through. */
  'wanted.add': { roles: ['cashier', 'manager'], input: { shift: id, sku: id, qty: int(1, 99) }, async run(c, i) {
    const sh = await openShift(c, i.shift), w = newId('wt'); await c.db.must('SKU', "SELECT 1 FROM sku WHERE id=? AND entity=? AND state='active' AND kind IN ('bottle','partner','vial','kit')", i.sku, c.entity)
    const units = i.qty - Math.max(0, (await c.db.one(`SELECT ${freeUnits('?1', '?2', '?3')} n`, c.entity, sh.location, i.sku))?.n ?? 0); need(units > 0, 'IN_STOCK')
    c.object = i.sku; c.add('INSERT INTO wanted(id,entity,shift,location,sku,qty,at) VALUES(?,?,?,?,?,?,?)', w, c.entity, sh.id, sh.location, i.sku, units, c.now); return { id: w, units }
  } },
  /** Takes back a slip of the finger, by the same person while the till is open. */
  'wanted.drop': { roles: ['cashier', 'manager'], input: { id }, async run(c, i) {
    await c.db.must('WANTED', "SELECT 1 FROM wanted w JOIN shift s ON s.id=w.shift WHERE w.id=? AND w.entity=? AND s.staff=? AND s.state='open'", i.id, c.entity, c.actor.staff); c.add('DELETE FROM wanted WHERE id=? AND entity=?', i.id, c.entity)
  } },
  /** Nought takes the target away. A month that is over keeps the target it had, or every month could be made a good one. */
  'goal.set': { roles: ['owner', 'manager'], input: { location: id, ym: s(7, 7), amount: int(0) }, place: i => i.location, async run(c, i) {
    need(/^20\d\d-(0[1-9]|1[0-2])$/.test(i.ym), 'INPUT', 400, { field: 'ym' }); const l = await c.location(i.location); need(l.kind === 'store', 'GOAL_STORE', 400); need(i.ym >= marketDay(c).slice(0, 7), 'GOAL_PAST')
    c.object = i.location
    if (i.amount) c.add('INSERT INTO goal(entity,location,ym,amount,person,at) VALUES(?,?,?,?,?,?) ON CONFLICT(entity,ym,location) DO UPDATE SET amount=excluded.amount,person=excluded.person,at=excluded.at', c.entity, i.location, i.ym, i.amount, c.actor.person, c.now)
    else c.add('DELETE FROM goal WHERE entity=? AND location=? AND ym=?', c.entity, i.location, i.ym)
  } }
})
