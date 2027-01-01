// What a store notes about its own trade: products asked for and not there, and what it wants to sell in a month.
import { DAY, bool, day, id, int, need, newId, opt, s, time } from '../core.ts'
import { define, roles } from '../bus.ts'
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
  } },
  /** Without a place it is for everyone, which only a person for the whole company may write. Notes that ended a month ago are cleared here, so old words don't pile up. */
  'note.post': { roles: ['owner', 'manager'], input: { location: opt(id), note: s(300), expires: day, confirm: opt(bool) }, place: i => i.location, async run(c, i) {
    const today = marketDay(c), last = (n: number) => new Date(Date.parse(today) + n * DAY).toISOString().slice(0, 10), n = newId('nt')
    if (i.location) need((await c.location(i.location)).state === 'active', 'LOCATION'); else need(c.wide('owner', 'manager'), 'LOCATION', 403)
    need(i.expires >= today && i.expires <= last(60), 'NOTE_DAY', 400, { field: 'expires' })
    c.add('DELETE FROM note_seen WHERE note IN (SELECT id FROM team_note INDEXED BY team_note_until WHERE entity=? AND until<?)', c.entity, last(-30)).add('DELETE FROM team_note WHERE entity=? AND until<?', c.entity, last(-30)); c.guard('NOTE_MANY', '(SELECT count(*) FROM team_note WHERE entity=?1 AND until>=?2 AND location IS ?3)<10', c.entity, today, i.location ?? null)
    c.object = n; c.add('INSERT INTO team_note(id,entity,location,text,until,staff,at,confirm) VALUES(?,?,?,?,?,?,?,?)', n, c.entity, i.location ?? null, i.note.trim(), i.expires, c.actor.staff, c.now, i.confirm ? 1 : 0); return { id: n }
  } },
  /** Other words are a new note to its readers: whoever confirmed the old ones is asked again, and the person who changed them is the writer. Another last day asks nobody again. */
  'note.edit': { roles: ['owner', 'manager'], input: { id, note: s(300), expires: day, confirm: opt(bool) }, async run(c, i) {
    const today = marketDay(c), n = await c.db.must('NOTE_GONE', 'SELECT * FROM team_note WHERE id=? AND entity=? AND until>=?', i.id, c.entity, today), text = i.note.trim(), confirm = i.confirm ? 1 : 0, fresh = text !== n.text
    if (n.location) c.at(n.location, 'owner', 'manager'); else need(c.wide('owner', 'manager'), 'LOCATION', 403)
    need(i.expires >= today && i.expires <= new Date(Date.parse(today) + 60 * DAY).toISOString().slice(0, 10), 'NOTE_DAY', 400, { field: 'expires' }); need(fresh || i.expires !== n.until || confirm !== n.confirm, 'NOTE_SAME')
    c.guard('STALE', 'EXISTS(SELECT 1 FROM team_note WHERE id=? AND text=? AND at=?)', i.id, n.text, n.at); if (fresh) c.add('DELETE FROM note_seen WHERE note=?', i.id)
    c.add('UPDATE team_note SET text=?,until=?,confirm=?,staff=?,at=? WHERE id=?', text, i.expires, confirm, fresh ? c.actor.staff : n.staff, fresh ? c.now : n.at, i.id)
  } },
  'note.drop': { roles: ['owner', 'manager'], input: { id }, async run(c, i) {
    const n = await c.db.must('NOTE_GONE', 'SELECT location FROM team_note WHERE id=? AND entity=?', i.id, c.entity); if (n.location) c.at(n.location, 'owner', 'manager'); else need(c.wide('owner', 'manager'), 'LOCATION', 403)
    c.add('DELETE FROM note_seen WHERE note=?', i.id).add('DELETE FROM team_note WHERE id=? AND entity=?', i.id, c.entity)
  } },
  /** Somebody confirms that they have read a note. A second time changes nothing, so the first moment stays. With the moment of writing, words that changed since are not taken as read. */
  'note.seen': { roles, input: { id, at: opt(time) }, async run(c, i) {
    const n = await c.db.must('NOTE_GONE', 'SELECT location,at FROM team_note WHERE id=? AND entity=? AND until>=? AND confirm=1', i.id, c.entity, marketDay(c)); if (n.location) c.at(n.location, ...roles)
    need(i.at === undefined || i.at === n.at, 'NOTE_NEW'); c.guard('NOTE_GONE', 'EXISTS(SELECT 1 FROM team_note WHERE id=? AND at=?)', i.id, n.at).add('INSERT OR IGNORE INTO note_seen(note,staff,at) VALUES(?,?,?)', i.id, c.actor.staff, c.now)
  } }
})
