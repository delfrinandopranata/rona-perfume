import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { langs, t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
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
  const d = useView('visits'), o = useView('operators'), pick = useChoices(), names = ((o.data?.items ?? []) as Row[]).map(p => ({ value: p.id as string, label: p.name as string }))
  return <><Act op="slot.save" label={t('vs.newslot')} look="primary" shapes={{ service: one(['consultation', 'refill']), location: ref(), starts: timeOf(), langs: list(one([0, 1, 2])), operator: ref(), capacity: whole(1, false, 50) }} initial={{ capacity: 1 }} picks={{ location: pick.places.filter(l => l.kind === 'store').map(l => ({ value: l.id, label: l.name })), operator: names }} shape={v => ({ ...v, langs: (v.langs as number[]).join() })} done={d.reload} /><Ready of={d} empty={x => !x.slots.length && t('vs.none')}>{x => <>{(x.slots as Row[]).map(s => { const list = (x.bookings as Row[]).filter(b => b.slot === s.id), taken = list.filter(b => b.state !== 'cancelled').length; return <Section key={s.id} title={dateTime(s.starts, s.tz)} action={<Badge tone={taken >= s.capacity ? 'warn' : 'plain'}>{t('vs.taken', { n: taken, of: s.capacity })}</Badge>}><p className="text-sm text-soft">{t('v.service.' + s.service)} · {s.store} · {names.find(n => n.value === s.operator)?.label ?? '–'} · {spoken(s.langs)}</p>
    {list.length > 0 ? <Table caption={t('vs.bookings')} rows={list} id={b => b.id} cols={[{ head: t('f.name'), cell: b => b.name }, { head: 'Status', cell: b => <Badge tone={b.state === 'attended' ? 'good' : 'plain'}>{t('visit.' + b.state)}</Badge> }, { head: '', cell: b => b.state === 'confirmed' && <Row2><Act op="booking.attend" where={s.location} size="sm" label={t('vs.attend')} fixed={{ id: b.id }} about={t('vs.attend.what')} done={d.reload} /><Act op="booking.cancel" where={s.location} size="sm" look="quiet" label={t('vs.cancel')} shapes={why} fixed={{ id: b.id }} warn={t('vs.cancel.what')} done={d.reload} /></Row2> }]} /> : <p className="text-sm">{t('vs.nobooking', { n: num(s.capacity) })}</p>}</Section> })}</>}</Ready></>
}
/** Refills with a passed inspection can be finished, which takes the used liquid from stock. */
function Jobs({ done }: { done: () => void }) {
  const d = useView('docs', { kind: 'refill_job' }), pick = useChoices(), rows = ((d.data?.items ?? []) as Row[]).filter(j => ['open', 'working'].includes(j.state))
  return rows.length ? <Section title={t('vs.finish')}><Table caption={t('vs.finish')} rows={rows} id={j => j.id} cols={[{ head: t('f.sku'), cell: j => pick.skuLabel(j.data.sku) }, { head: t('f.bottle_lot'), cell: j => j.data.bottle_lot }, { head: t('f.inspection'), cell: j => j.data.inspection ? t('v.inspection.' + j.data.inspection) : '–' }, { head: 'Status', cell: j => <State of={j.state} /> }, { head: '', cell: j => <Act op="refill.finish" size="sm" label={t('vs.finish.go')} shapes={{ location: ref(), pass: yes, reason: text() }} picks={{ location: pick.location }} fixed={{ job: j.id, rev: j.rev }} about={t('vs.finish.what')} done={() => { d.reload(); done() }} /> }]} /></Section> : null
}
