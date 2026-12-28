import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num, wall } from '../../lib/format.ts'
import { langs, t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section, State, Table, problem } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { may, useMe } from '../me.ts'
import { say } from '../office/parts.tsx'
import { Hours } from './Hours.tsx'
import { Labels } from './Label.tsx'
import { Act, Parts, Row2, list, one, partOf, ref, text, timeOf, useChoices, whole, why, yes } from '../parts/index.tsx'

export default function Visits() {
  useLang(); const [saved, setSaved] = useState(0), [finished, setFinished] = useState(0), me = useMe(), part = partOf(useUrl()), pick = useChoices(), can = (k: string) => me.kinds.some(x => x.kind === k), books = me.grants.some(g => ['adviser', 'manager', 'care'].includes(g.role)), bottles = pick.sku('bottle'), lots = useView(can('refill_job') ? 'lots' : 'me'), fills = ((lots.data?.items ?? []) as Row[]).filter(l => l.sku_kind === 'refill' && l.state === 'released').map(l => ({ value: l.id as string, label: l.code as string }))
  const tabs = [...(books ? [{ id: '', label: t('vs.slots') }] : []), ...(can('refill_job') ? [{ id: 'refills', label: t('vs.refills') }] : []), ...(can('refill') ? [{ id: 'approvals', label: t('kind.refill') }] : []), ...(can('personal') ? [{ id: 'labels', label: t('kind.personal') }] : [])], on = tabs.some(x => x.id === part) ? part : tabs[0]?.id
  return <Page title={t('nav.visits')} lead={t('vs.lead')}><Parts base="/staff/visits" on={on ?? ''} label={t('nav.visits')} items={tabs} />
    {on === '' && <Slots />}{on === 'refills' && <><Notice>{t('vs.refill.what')}</Notice><Jobs key={saved} done={() => setFinished(finished + 1)} /><Records key={'r' + finished} kind="refill_job" picks={{ sku: bottles, source_lot: fills }} after={() => setSaved(saved + 1)} /></>}
    {on === 'approvals' && <><Notice>{t('vs.approval.what')}</Notice><Records kind="refill" subjects={bottles} picks={{ location: pick.location }} /></>}{on === 'labels' && <><Notice>{t('vs.label.what')}</Notice><Labels /></>}</Page>
}
const spoken = (v: string) => v.split(',').map(x => langs.find(l => String(l.lang) === x)?.name ?? x).join(', ')
function Slots() {
  const [days, setDays] = useState(5), me = useMe(), d = useView('visits', {}, 60), o = useView('operators'), pick = useChoices(), names = ((o.data?.items ?? []) as Row[]).map(p => ({ value: p.id as string, label: p.name as string })), all = (d.data?.slots ?? []) as Row[], last = all.at(-1), now = Date.now()
  const start: Row = last ? { service: last.service, location: last.location, langs: String(last.langs).split(',').map(Number), operator: last.operator, capacity: last.capacity, starts: Math.max(last.starts + 3600000, Math.ceil(now / 3600000) * 3600000) } : { service: 'consultation', capacity: 1, langs: [me.market === 'ID' ? 0 : 1, 2], ...(names.some(n => n.value === me.staff) ? { operator: me.staff } : {}) }
  const who = { operator: ref(), langs: list(one([0, 1, 2])), capacity: whole(1, false, 50) }, when = { service: one(['consultation', 'refill']), starts: timeOf() }, form = { picks: { location: pick.places.filter(l => l.kind === 'store').map(l => ({ value: l.id, label: l.name })), operator: names }, shape: (v: Row) => ({ ...v, langs: (v.langs as number[]).join() }), done: d.reload }
  const add = <Act op="slot.save" label={t('vs.newslot')} look={all.length ? 'plain' : 'primary'} shapes={{ ...when, location: ref(), ...who }} initial={start} about={last && t('vs.like')} zone={v => pick.zone(v.location)} {...form} />
  /** Guests who booked keep their hour, so it leaves the form once someone has. */
  const change = (s: Row, at: string) => <><Act op="slot.save" where={s.location} size="sm" look="quiet" label={t('rc.edit')} submit={t('save')} title={at} shapes={s.booked ? who : { ...when, ...who }} initial={{ service: s.service, starts: s.starts, operator: s.operator, langs: String(s.langs).split(',').map(Number), capacity: s.capacity }} fixed={{ id: s.id, location: s.location, ...(s.booked ? { service: s.service, starts: s.starts } : {}) }} about={s.booked > 0 && t('vs.fixed')} zone={() => s.tz} {...form} />
    <Act op="slot.drop" where={s.location} size="sm" look="quiet" label={t('vs.drop')} title={`${t('vs.drop')}: ${at}`} shapes={why} fixed={{ id: s.id, booked: s.booked }} warn={s.booked ? t('vs.drop.guests', { n: num(s.booked) }) : t('vs.drop.what')} done={d.reload} /></>
  // A visit that is over leaves the list once nobody is still expected.
  return <Ready of={d}>{x => { const slots = (x.slots as Row[]).map(s => ({ ...s, list: (x.bookings as Row[]).filter(b => b.slot === s.id) }) as Row).filter(s => s.starts > now - 3 * 3600000 || s.list.some((b: Row) => b.state === 'confirmed')); const on = [...new Set(slots.map(s => wall(s.starts, s.tz).slice(0, 10)))], shown = slots.filter(s => on.indexOf(wall(s.starts, s.tz).slice(0, 10)) < days).length; return !slots.length ? <div className="grid justify-items-center gap-4 rounded-md border border-dashed border-edge p-6 text-center"><p><b>{t('vs.none')}</b><br /><span className="text-soft">{t('vs.none.what')}</span></p><Row2>{add}<Hours like={start} operators={names} done={d.reload} /></Row2></div> : <><Row2>{add}<Hours like={start} operators={names} done={d.reload} /></Row2>{slots.slice(0, shown).map(s => { const at = dateTime(s.starts, s.tz), off = s.state === 'withdrawn', free = !off && s.booked < s.capacity && s.starts > now - 3600000, edits = !off && s.starts > now && !s.list.some((b: Row) => b.state === 'attended')
    return <Section key={s.id} title={at} action={<Badge tone={!off && s.booked >= s.capacity ? 'warn' : 'plain'}>{off ? t('vs.off') : t('vs.taken', { n: num(s.booked), of: num(s.capacity) })}</Badge>}><p className="text-sm text-soft">{t('v.service.' + s.service)} · {s.store} · {names.find(n => n.value === s.operator)?.label ?? '–'} · {spoken(s.langs)}</p>
      {s.list.length > 0 && <ul aria-label={t('vs.bookings')} className="border-t border-line">{(s.list as Row[]).map(b => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2"><span className="flex min-w-0 items-center gap-2"><b className="break-words">{b.name}</b>{b.state !== 'confirmed' && <Badge tone={b.state === 'attended' ? 'good' : 'plain'}>{t('visit.' + b.state)}</Badge>}</span>{may(me, 'booking.attend', s.location) && b.state !== 'cancelled' ? <Arrive b={b} at={s.location} done={d.reload} /> : b.state === 'confirmed' && <Drop b={b} at={s.location} done={d.reload} />}</li>)}</ul>}
      {(free || edits) && <Row2>{free && <Act op="booking.make" where={s.location} look="primary" label={t('vs.book')} shapes={{ name: text(80) }} fixed={{ slot: s.id }} about={t('vs.book.what', { service: t('v.service.' + s.service), at, store: s.store })} done={() => { say(t('saved')); d.reload() }} />}{edits && change(s, at)}</Row2>}</Section> })}{on.length > days && <Button look="plain" className="justify-self-start" onClick={() => setDays(days + 5)}>{t('hr.later', { n: num(on.length - days) })}</Button>}</> }}</Ready>
}
const Drop = ({ b, at, done }: { b: Row; at: string; done: () => void }) => <Act op="booking.cancel" where={at} look="quiet" label={t('vs.cancel')} shapes={why} fixed={{ id: b.id }} warn={t('vs.cancel.what')} done={done} />
/** One tap when the visitor is here, and one to take it back. */
function Arrive({ b, at, done }: { b: Row; at: string; done: () => void }) {
  const act = useDo(done), here = b.state === 'attended'
  return <><Row2><Button look={here ? 'quiet' : 'plain'} busy={act.busy} onClick={() => act.run('booking.attend', { id: b.id, ...(here ? { undo: true } : {}) })}>{t(here ? 'vs.back' : 'vs.attend')}</Button>{!here && <Drop b={b} at={at} done={done} />}</Row2>{act.error && <div className="basis-full"><Notice tone="bad">{problem(act.error)}</Notice></div>}</>
}
/** Refills with a passed inspection can be finished, which takes the used liquid from stock. */
function Jobs({ done }: { done: () => void }) {
  const d = useView('docs', { kind: 'refill_job' }), pick = useChoices(), rows = ((d.data?.items ?? []) as Row[]).filter(j => ['open', 'working'].includes(j.state))
  return rows.length ? <Section title={t('vs.finish')}><Table caption={t('vs.finish')} rows={rows} id={j => j.id} cols={[{ head: t('f.sku'), cell: j => pick.skuLabel(j.data.sku) }, { head: t('f.bottle_lot'), cell: j => j.data.bottle_lot }, { head: t('f.inspection'), cell: j => j.data.inspection ? t('v.inspection.' + j.data.inspection) : '–' }, { head: 'Status', cell: j => <State of={j.state} /> }, { head: '', cell: j => <Act op="refill.finish" size="sm" label={t('vs.finish.go')} shapes={{ location: ref(), pass: yes, reason: text() }} picks={{ location: pick.location }} fixed={{ job: j.id, rev: j.rev }} about={t('vs.finish.what')} done={() => { d.reload(); done() }} /> }]} /></Section> : null
}
