import { DAY, newId } from '../core.ts'
import type { Ctx } from '../bus.ts'
/** Open one review case per reference. Repeats do not pile up. */
export async function openIssue(c: Ctx, topic: string, ref: string) {
  const id = newId('dc')
  c.add("INSERT INTO doc SELECT ?1,?2,'issue',?3,'open',1,NULL,?4,NULL,?5,NULL,?6 WHERE NOT EXISTS(SELECT 1 FROM doc WHERE entity=?2 AND kind='issue' AND subject=?3 AND state<>'closed')", id, c.entity, ref, JSON.stringify({ topic, ref, owner: '', outcome: '', due: new Date(c.now + 2 * DAY).toISOString().slice(0, 10) }), c.actor.person, c.now)
}
export function variance(c: Ctx, kind: string, ref: string, amount: number, note: string, days = 7) {
  c.add("INSERT INTO variance(id,entity,kind,ref,amount,currency,state,note,due,at) VALUES(?,?,?,?,?,?,'open',?,?,?) ON CONFLICT(entity,kind,ref) DO UPDATE SET amount=excluded.amount,state='open',note=excluded.note", newId('va'), c.entity, kind, ref, amount, c.actor.currency, note, c.now + days * DAY, c.now)
}
