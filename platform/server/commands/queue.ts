// Guests who wait for their turn when a store is busy. They get a number for the day, never a name.
import { id, int, localDay, need, newId, oneOf } from '../core.ts'
import { define } from '../bus.ts'
import { before } from './chores.ts'
import { doors } from './footfall.ts'

/** How many days of numbers a store keeps, so that its lead sees when guests wait long. */
export const LINES = 28
/** From which states a guest can be moved to the next one. A wrong tap brings them back to the line with the same number. */
const FROM = { called: ['waiting'], served: ['called'], left: ['waiting', 'called'], waiting: ['called', 'served', 'left'] } as const

define({
  'queue.join': { roles: doors, input: { location: id, want: oneOf('advice', 'gift', 'order'), party: int(1, 6) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), day = localDay(l.tz, c.now), n = newId('wt'); need(l.kind === 'store', 'DOOR_STORE', 400)
    c.guard('QUEUE_MANY', "(SELECT count(*) FROM waiting INDEXED BY waiting_number WHERE entity=? AND location=? AND day=? AND state='waiting')<99", c.entity, l.id, day)
    c.add('DELETE FROM waiting WHERE entity=? AND location=? AND day<?', c.entity, l.id, before(day, LINES)); c.object = n
    // The number is given inside the write, so two devices at once never hand out the same one.
    c.add('INSERT INTO waiting(id,entity,location,day,n,party,want,at) SELECT ?1,?2,?3,?4,COALESCE(max(n),0)+1,CAST(?5 AS INTEGER),?6,?7 FROM waiting INDEXED BY waiting_number WHERE entity=?2 AND location=?3 AND day=?4', n, c.entity, l.id, day, i.party, i.want, c.now); return { id: n }
  } },
  /** Two people may call the same guest at once. The first one has them, and the second is told. */
  'queue.move': { roles: doors, input: { id, to: oneOf('called', 'served', 'left', 'waiting') }, async run(c, i) {
    const x = await c.db.must('QUEUE_GONE', 'SELECT w.location,w.day,l.tz FROM waiting w JOIN location l ON l.id=w.location WHERE w.id=? AND w.entity=?', i.id, c.entity), to = i.to as keyof typeof FROM; c.at(x.location, ...doors); need(x.day === localDay(x.tz, c.now), 'QUEUE_GONE')
    c.object = i.id; c.guard('QUEUE_MOVED', 'EXISTS(SELECT 1 FROM waiting WHERE id=? AND state IN (SELECT value FROM json_each(?)))', i.id, JSON.stringify(FROM[to]))
    if (to === 'called') c.add("UPDATE waiting SET state='called',called_at=?,staff=? WHERE id=?", c.now, c.actor.staff, i.id)
    else if (to === 'waiting') c.add("UPDATE waiting SET state='waiting',called_at=NULL,staff=NULL,ended_at=NULL WHERE id=?", i.id)
    else c.add('UPDATE waiting SET state=?,ended_at=? WHERE id=?', to, c.now, i.id)
  } }
})
