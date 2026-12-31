// A person's own planned hours as a calendar file, made on the device.
/** Hours as the server sends them, with their two moments. */
export interface Duty { id: string; place: string; starts: number; ends: number }

const clean = (x: string) => x.replace(/[\\;,]/g, c => '\\' + c).replace(/\s+/g, ' '), time = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d+/g, '')
/** A line may hold 75 bytes. A longer one goes on in the next line, after a space. */
const fold = (line: string) => { const out: string[] = []; let now = '', size = 0; for (const c of line) { const n = new TextEncoder().encode(c).length; if (size + n > (out.length ? 74 : 75)) { out.push(now); now = ''; size = 0 } now += c; size += n } return [...out, now].join('\r\n ') }
/** Each entry keeps the key of its hours, so a file saved again replaces the entry instead of adding one. No colleague is named, because calendars are shared. */
export const duty = (rows: Duty[], word: { title: string; about: string }, now: number) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RONA//Work plan//EN', ...rows.flatMap(r => ['BEGIN:VEVENT', `UID:${r.id}@rona`, `DTSTAMP:${time(now)}`, `SEQUENCE:${Math.floor(now / 60000)}`, `DTSTART:${time(r.starts)}`, `DTEND:${time(r.ends)}`, `SUMMARY:${clean(`${word.title}, ${r.place}`)}`, `LOCATION:${clean(`RONA ${r.place}`)}`, `DESCRIPTION:${clean(word.about)}`, 'END:VEVENT']), 'END:VCALENDAR', ''].map(fold).join('\r\n')
