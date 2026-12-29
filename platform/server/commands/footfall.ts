// People who walk into a store, counted by the team at the door.
import { id, int, need } from '../core.ts'
import { define } from '../bus.ts'
import type { Role } from '../bus.ts'

export const HOUR = 3600000
export const doors: Role[] = ['owner', 'manager', 'cashier', 'adviser']

define({
  /** Several taps come in one change, for the hour in which they were made. A device that was offline may bring them up to two days later. Less than nought takes back taps that were too many. */
  'door.count': { roles: doors, input: { location: id, hour: int(), n: int(-99, 999) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), now = Math.floor(c.now / HOUR); need(l.kind === 'store', 'DOOR_STORE', 400); need(i.n !== 0, 'INPUT', 400, { field: 'n' }); need(i.hour <= now && i.hour > now - 48, 'DOOR_HOUR')
    c.object = l.id; c.guard('DOOR_LOW', 'COALESCE((SELECT n FROM footfall WHERE entity=?1 AND location=?2 AND hour=?3),0)+?4 BETWEEN 0 AND 9999', c.entity, l.id, i.hour, i.n)
    c.add('INSERT INTO footfall(entity,location,hour,n) VALUES(?1,?2,CAST(?3 AS INTEGER),max(0,CAST(?4 AS INTEGER))) ON CONFLICT DO UPDATE SET n=n+CAST(?4 AS INTEGER)', c.entity, l.id, i.hour, i.n)
  } }
})
