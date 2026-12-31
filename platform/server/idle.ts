// Times for visits whose host does not work then.
import type { Ctx } from './bus.ts'
import { localDay } from './core.ts'
import type { Row } from './core.ts'

/** Of these open times, the ones whose host has the day off, or is missing from a day that the store has planned. A store without a plan for the day says nothing about it. */
export async function idle(c: Ctx, slots: Row[]): Promise<Set<string>> {
  const out = new Set<string>(); if (!slots.length) return out
  // The zones of both countries are whole hours and never change their clocks, so one look at each is enough.
  const ahead = new Map([...new Set(slots.map(s => s.tz as string))].map(tz => [tz, Math.round((Date.parse(new Date(c.now).toLocaleString('sv-SE', { timeZone: tz }).replace(' ', 'T') + 'Z') - c.now) / 3600000)]))
  const at = slots.map(s => { const local = new Date(s.starts + ahead.get(s.tz)! * 3600000).toISOString(); return { s, day: local.slice(0, 10), time: local.slice(11, 16) } }), days = at.map(x => x.day).sort(), first = days[0], last = days.at(-1)!
  const [plan, off] = await Promise.all([
    c.db.all('SELECT location,staff,day,begins,until FROM roster INDEXED BY roster_place WHERE entity=? AND location IN (SELECT value FROM json_each(?)) AND day>=? AND day<=?', c.entity, JSON.stringify([...new Set(slots.map(s => s.location))]), first, last),
    c.db.all("SELECT staff,first,last FROM day_off INDEXED BY day_off_last WHERE entity=? AND last>=? AND first<=? AND state='approved'", c.entity, first, last)])
  const due = new Map<string, Row[]>(); for (const r of plan) { const k = `${r.location} ${r.day}`; due.set(k, [...due.get(k) ?? [], r]) }
  for (const { s, day, time } of at) { const here = due.get(`${s.location} ${day}`); if (off.some(o => o.staff === s.operator && o.first <= day && o.last >= day) || here && !here.some(r => r.staff === s.operator && r.begins <= time && r.until > time)) out.add(s.id) }
  return out
}
/** How many guests are booked with this person (staff) from the first to the last of these days, on the clock of this zone. */
export const guests = async (c: Ctx, asks: Row[], tz: string): Promise<Map<string, number>> => {
  if (!asks.length) return new Map(); const last = asks.map(a => a.last as string).sort().at(-1)!
  const rows = await c.db.all("SELECT s.operator,s.starts,sum(b.party) n FROM slot s INDEXED BY slot_time CROSS JOIN booking b INDEXED BY booking_slot ON b.slot=s.id WHERE s.entity=? AND s.service IN ('consultation','refill') AND s.starts>? AND s.starts<? AND s.state='open' AND b.state='confirmed' AND s.operator IN (SELECT value FROM json_each(?)) GROUP BY s.id", c.entity, c.now, Date.parse(last) + 86400000, JSON.stringify([...new Set(asks.map(a => a.staff))]))
  const at = rows.map(r => ({ ...r, day: localDay(tz, r.starts) }) as Row); return new Map(asks.map(a => [a.id as string, at.filter(r => r.operator === a.staff && r.day >= a.first && r.day <= a.last).reduce((n, r) => n + r.n, 0)]))
}
