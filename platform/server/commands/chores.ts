// The daily checklist of a store: what has to be done when it opens and closes, and who did it.
import { DAY, bool, id, list, localDay, need, newId, oneOf, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import type { Ctx, Role } from '../bus.ts'

/** Everybody who works in a store sees its list and ticks off what is done. */
export const crew: Role[] = ['owner', 'manager', 'cashier', 'adviser', 'warehouse'], leads: Role[] = ['owner', 'manager']
/** How far back a list can be looked at, in days before today. */
export const LOOK = 14
export const before = (day: string, n: number) => new Date(Date.parse(day) - n * DAY).toISOString().slice(0, 10)
/** Older ticks go with every change here, and tasks that ended before them, so the list stays small. The change log keeps its own entries. */
const tidy = (c: Ctx, location: string, today: string) => { const last = before(today, LOOK); c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day<?', c.entity, location, last).add('DELETE FROM chore WHERE entity=? AND location=? AND ended<=?', c.entity, location, last) }

/** The days of the week as a manager picks them, Monday first. */
export const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
/** Whether a task with these days (digits, or nothing for every day) is due on a date. */
export const dueOn = (days: string | null, day: string) => !days || days.includes(String((new Date(day).getUTCDay() + 6) % 7))
/** A task can point to a guide for everybody or for its own store. */
const fits = (c: Ctx, guide: string, location: string) => c.guard('GUIDE_GONE', 'EXISTS(SELECT 1 FROM guide WHERE id=? AND entity=? AND (location IS NULL OR location=?))', guide, c.entity, location)
define({
  'chore.add': { roles: leads, input: { location: id, part: oneOf('open', 'close'), task: s(160), weekdays: opt(list(oneOf(...WEEK), 7)), guide: opt(id) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now), n = newId('ch'), days = WEEK.flatMap((w, k) => i.weekdays?.includes(w) ? [k] : []).join('')
    c.guard('CHORE_MANY', '(SELECT count(*) FROM chore WHERE entity=?1 AND location=?2 AND ended IS NULL)<30', c.entity, l.id)
    if (i.guide) fits(c, i.guide, l.id)
    tidy(c, l.id, today); c.object = n; c.add('INSERT INTO chore(id,entity,location,part,task,since,staff,at,days,guide) VALUES(?,?,?,?,?,?,?,?,?,?)', n, c.entity, l.id, i.part, i.task, today, c.actor.staff, c.now, days && days.length < 7 ? days : null, i.guide ?? null); return { id: n }
  } },
  /** The list of another store, for a store that starts or wants the same. What is on the list already stays, and a guide comes along only when this store can read it. */
  'chore.copy': { roles: leads, input: { location: id, from: id }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now); need(i.from !== i.location, 'CHORE_SAME'); await c.location(i.from); c.at(i.from, ...leads)
    const rows = await c.db.all('SELECT h.part,h.task,h.days,(SELECT g.id FROM guide g WHERE g.id=h.guide AND g.location IS NULL) guide FROM chore h INDEXED BY chore_place WHERE h.entity=?1 AND h.location=?2 AND h.ended IS NULL AND NOT EXISTS(SELECT 1 FROM chore o INDEXED BY chore_place WHERE o.entity=?1 AND o.location=?3 AND o.ended IS NULL AND o.part=h.part AND lower(o.task)=lower(h.task)) ORDER BY h.at,h.id', c.entity, i.from, l.id)
    need(rows.length, 'CHORE_SAME'); c.guard('CHORE_MANY', '(SELECT count(*) FROM chore WHERE entity=?1 AND location=?2 AND ended IS NULL)<=?3', c.entity, l.id, 30 - rows.length); tidy(c, l.id, today); c.object = l.id
    // The list is read in the order of time, so each task is a moment later than the one before it.
    rows.forEach((r, n) => c.add('INSERT INTO chore(id,entity,location,part,task,since,staff,at,days,guide) VALUES(?,?,?,?,?,?,?,?,?,?)', newId('ch'), c.entity, l.id, r.part, r.task, today, c.actor.staff, c.now + n, r.days, r.guide)); return { copied: rows.length }
  } },
  /** From today on nobody is asked for it. What was done or left on earlier days stays as it was. */
  'chore.drop': { roles: leads, input: { id }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT h.location,l.tz FROM chore h JOIN location l ON l.id=h.location WHERE h.id=? AND h.entity=? AND h.ended IS NULL', i.id, c.entity), today = localDay(x.tz, c.now); c.at(x.location, ...leads)
    c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day=? AND chore=?', c.entity, x.location, today, i.id).add('UPDATE chore SET ended=? WHERE id=? AND ended IS NULL', today, i.id)
  } },
  /** Another wording, time or day. The old task ends and the new one takes its place, its guide and a tick of today, so earlier days keep what was asked then. */
  'chore.edit': { roles: leads, input: { id, part: oneOf('open', 'close'), task: s(160), weekdays: opt(list(oneOf(...WEEK), 7)) }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT h.*,l.tz FROM chore h JOIN location l ON l.id=h.location WHERE h.id=? AND h.entity=? AND h.ended IS NULL', i.id, c.entity), today = localDay(x.tz, c.now), n = newId('ch'), picked = WEEK.flatMap((w, k) => i.weekdays?.includes(w) ? [k] : []).join(''), days = picked && picked.length < 7 ? picked : null
    c.at(x.location, ...leads); need(i.part !== x.part || i.task !== x.task || days !== x.days, 'CHORE_SAME_TASK'); c.object = n; c.detail = { was: i.id }
    c.guard('CHORE_GONE', 'EXISTS(SELECT 1 FROM chore WHERE id=? AND ended IS NULL)', i.id); tidy(c, x.location, today)
    c.add('INSERT INTO chore(id,entity,location,part,task,since,staff,at,days,guide) SELECT ?,entity,location,?,?,?,?,at,?,guide FROM chore WHERE id=?', n, i.part, i.task, today, c.actor.staff, days, i.id)
    if (dueOn(days, today)) c.add('UPDATE chore_tick SET chore=? WHERE entity=? AND location=? AND day=? AND chore=?', n, c.entity, x.location, today, i.id); else c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day=? AND chore=?', c.entity, x.location, today, i.id)
    c.add('UPDATE chore SET ended=? WHERE id=?', today, i.id); return { id: n }
  } },
  /** Which guide explains the task. Without one the task stands alone again. */
  'chore.guide': { roles: leads, input: { id, guide: opt(id) }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT location FROM chore WHERE id=? AND entity=? AND ended IS NULL', i.id, c.entity); c.at(x.location, ...leads); if (i.guide) fits(c, i.guide, x.location)
    c.object = i.id; c.guard('CHORE_GONE', 'EXISTS(SELECT 1 FROM chore WHERE id=? AND ended IS NULL)', i.id).add('UPDATE chore SET guide=? WHERE id=?', i.guide ?? null, i.id)
  } },
  /** Only today can be ticked, by the store's own clock. When two people tick the same task, the first one stands. */
  'chore.tick': { roles: crew, input: { id, done: bool }, async run(c, i) {
    const x = await c.db.must('CHORE_GONE', 'SELECT h.location,h.days,l.tz FROM chore h JOIN location l ON l.id=h.location WHERE h.id=? AND h.entity=? AND h.ended IS NULL', i.id, c.entity), today = localDay(x.tz, c.now); c.at(x.location, ...crew); need(dueOn(x.days, today), 'CHORE_DAY'); tidy(c, x.location, today)
    if (i.done) c.add('INSERT INTO chore_tick(entity,location,day,chore,staff,at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING', c.entity, x.location, today, i.id, c.actor.staff, c.now)
    else c.add('DELETE FROM chore_tick WHERE entity=? AND location=? AND day=? AND chore=?', c.entity, x.location, today, i.id)
  } }
})
