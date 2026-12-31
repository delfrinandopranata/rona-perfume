import { useRef, useState } from 'react'
import { shop } from '../../lib/api.ts'
import { weekday, date } from '../../lib/format.ts'
import { Button, Field, Notice, Select } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import type { Order } from '../lib/types.ts'
import { Section } from '../parts.tsx'

const named = (day: string) => `${weekday((new Date(day).getUTCDay() + 6) % 7, true)}, ${date(day)}`
/** The customer says when they will collect a paid order. It helps the store and binds nobody. */
export function ComingDay({ at, store, secret, done }: { at: NonNullable<Order['coming']>; store: string; secret: string; done: () => void }) {
  const [pick, setPick] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [saved, setSaved] = useState(false), said = at.day && !at.shut ? at.day : '', now = pick ?? said
  const list = useRef<HTMLSelectElement>(null)
  async function send() {
    // Nothing was said and nothing is chosen, so there is only the choice to make.
    if (!now && !at.day) { list.current?.focus(); return }
    setBusy(true); setError(''); setSaved(false); try { await shop.post('come', { secret, ...(now ? { day: now } : {}) }); setSaved(true); setPick(null); done() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <Section title={s('co_day_t')}><p className="max-w-[60ch]" data-coming={said}>{said ? s('co_day_said', { x: named(said), y: store }) : s('co_day_b', { y: store })}</p>
    {at.shut && <Notice tone="warn">{s('co_day_shut', { x: named(at.day!) })}</Notice>}{error && <Notice tone="bad">{error}</Notice>}{saved && <Notice tone="good">{s('co_day_ok')}</Notice>}
    <div className="flex flex-wrap items-end gap-3"><Field label={s('co_day')} className="min-w-0 flex-1 basis-60 sm:max-w-sm"><Select ref={list} value={now} onChange={e => { setPick(e.target.value); setSaved(false); setError('') }}><option value="">{s('co_day_none')}</option>{at.days.map(d => <option key={d.day} value={d.day}>{named(d.day)}{d.open ? `, ${d.open[0]}–${d.open[1]}` : ''}</option>)}</Select></Field><Button look="plain" busy={busy} onClick={send}>{s('co_day_go')}</Button></div></Section>
}
