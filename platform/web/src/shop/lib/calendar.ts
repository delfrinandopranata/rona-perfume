const DAY = 86400000
/** A day as YYYYMMDD on the clock of the country. */
const ymd = (at: number, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at).replaceAll('-', '')
const clean = (x: string) => x.replace(/[\\;,]/g, c => '\\' + c).replace(/\s+/g, ' ')
/** The day to be reminded of a credit: a week before it ends, or tomorrow when less than a week is left. Null when it ends before that. */
export function remindOn(expires: number, tz: string, now: number): string | null { const day = ymd(Math.max(expires - 7 * DAY, now + DAY), tz); return day <= ymd(expires, tz) ? day : null }
/** A whole day with no hour, for something that ends. It names no code, because calendars are shared. */
export function reminder(v: { day: string; id: string; title: string; about: string }, now: number): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RONA//Credit//EN', 'BEGIN:VEVENT', `UID:${v.id}@rona`, `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${v.day}`, `SUMMARY:${clean(v.title)}`, `DESCRIPTION:${clean(v.about)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
/** A store visit as a calendar file, made on the device. The key of the visit is not in it, because calendars are shared. The end is left open, since the store promises only a start. */
export function calendar(v: { starts: number; title: string; store: string; /** The store with its address, when it has one. */ at?: string; about: string }, now: number): string {
  const time = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, '')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RONA//Visit//EN', 'BEGIN:VEVENT', `UID:${v.starts}-${v.store.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@rona`, `DTSTAMP:${time(now)}`, `DTSTART:${time(v.starts)}`, `SUMMARY:${clean(v.title)}`, `LOCATION:${clean(v.at ?? v.store)}`, `DESCRIPTION:${clean(v.about)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
