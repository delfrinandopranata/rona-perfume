/** A store visit as a calendar file, made on the device. The key of the visit is not in it, because calendars are shared. The end is left open, since the store promises only a start. */
export function calendar(v: { starts: number; title: string; store: string; about: string }, now: number): string {
  const time = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, ''), text = (x: string) => x.replace(/[\\;,]/g, c => '\\' + c).replace(/\s+/g, ' ')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RONA//Visit//EN', 'BEGIN:VEVENT', `UID:${v.starts}-${v.store.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@rona`, `DTSTAMP:${time(now)}`, `DTSTART:${time(v.starts)}`, `SUMMARY:${text(v.title)}`, `LOCATION:${text(v.store)}`, `DESCRIPTION:${text(v.about)}`, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
