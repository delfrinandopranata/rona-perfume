// When each store is open: the usual week, and single days that differ from it.
import { bool, day, id, list, localDay, need, opt, s } from '../core.ts'
import { define } from '../bus.ts'
import { claimProblem } from '../kinds.ts'
import type { Row } from '../core.ts'
import { before, leads } from './chores.ts'

/** From and until, or nothing for a day on which the store is closed. */
export type Span = [string, string] | null
export interface Hours { week: Span[]; days: { day: string; open: Span }[] }
const half = /^([01]\d|2[0-3]):[03]0$/, span = (r?: Row): Span => r?.begins ? [r.begins, r.until] : null
const fair = (begins: string, until: string) => need(half.test(begins) && (half.test(until) || until === '24:00') && until > begins, 'HOURS_ORDER')
/** The rows of one store as a week and its special days from `today` on, or null when nobody has said when it is open. */
export function hoursOf(rows: Row[], today: string): Hours | null {
  if (!rows.some(r => r.day.length === 1)) return null
  return { week: Array.from({ length: 7 }, (_, n) => span(rows.find(r => r.day === String(n)))), days: rows.filter(r => r.day.length === 10 && r.day >= today).map(r => ({ day: r.day, open: span(r) })).sort((a, b) => a.day < b.day ? -1 : 1) }
}
/** The hours of one date: its own when it has some, else those of its weekday. */
export const openOn = (h: Hours, on: string): Span => { const own = h.days.find(d => d.day === on); return own ? own.open : h.week[(new Date(on).getUTCDay() + 6) % 7] }

/** A number that a telephone can call. */
export const callable = (phone: string) => /^\+?[\d ()-]{6,23}$/.test(phone) && phone.replace(/\D/g, '').length >= 6

define({
  /** The whole week at once, Monday first, each day as "10:00-22:00" or empty. */
  'hours.week': { roles: leads, input: { location: id, week: list(s(11, 0), 7, 7) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), week = (i.week as string[]).map(d => d ? d.split('-') : null); for (const d of week) if (d) { need(d.length === 2, 'HOURS_ORDER'); fair(d[0], d[1]) } need(week.some(Boolean), 'HOURS_NONE')
    c.object = l.id; week.forEach((d, n) => c.add('INSERT INTO open_hours(entity,location,day,begins,until,staff,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET begins=excluded.begins,until=excluded.until,staff=excluded.staff,at=excluded.at', c.entity, l.id, String(n), d?.[0] ?? null, d?.[1] ?? null, c.actor.staff, c.now))
  } },
  /** A holiday, a day of counting or a longer evening. It needs a usual week to differ from. */
  'hours.day': { roles: leads, input: { location: id, day, shut: bool, begins: opt(s(5)), until: opt(s(5)) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location), today = localDay(l.tz, c.now); need(i.day >= today && i.day <= before(today, -366), 'HOURS_DAY'); if (!i.shut) { need(i.begins && i.until, 'HOURS_ORDER'); fair(i.begins, i.until) }
    c.guard('HOURS_WEEK', "EXISTS(SELECT 1 FROM open_hours WHERE entity=? AND location=? AND day='0')", c.entity, l.id).add('DELETE FROM open_hours WHERE entity=? AND location=? AND length(day)=10 AND day<?', c.entity, l.id, before(today, 31))
    c.object = l.id; c.add('INSERT INTO open_hours(entity,location,day,begins,until,staff,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET begins=excluded.begins,until=excluded.until,staff=excluded.staff,at=excluded.at', c.entity, l.id, i.day, i.shut ? null : i.begins, i.shut ? null : i.until, c.actor.staff, c.now)
  } },
  /** What customers read to find the store. It goes to the shop at once, so it may not promise anything about a scent. */
  'hours.place': { roles: leads, input: { location: id, street: s(200), near: opt(s(160)), phone: opt(s(24)) }, place: i => i.location, async run(c, i) {
    const l = await c.location(i.location); need(!i.phone || callable(i.phone), 'PLACE_PHONE'); need(!claimProblem(`${i.street} | ${i.near ?? ''}`), 'CLAIM_REFUSED')
    c.object = l.id; c.add('INSERT INTO store_place(entity,location,street,near,phone,staff,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET street=excluded.street,near=excluded.near,phone=excluded.phone,staff=excluded.staff,at=excluded.at', c.entity, l.id, i.street, i.near ?? null, i.phone ?? null, c.actor.staff, c.now)
  } },
  'hours.drop': { roles: leads, input: { location: id, day }, place: i => i.location, async run(c, i) { const l = await c.location(i.location); c.object = l.id; c.add('DELETE FROM open_hours WHERE entity=? AND location=? AND day=?', c.entity, l.id, i.day) } }
})
