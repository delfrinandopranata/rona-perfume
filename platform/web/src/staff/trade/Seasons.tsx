// Lebaran, Hari Raya and other gift seasons: capacity, cutoffs and the promise shown to customers.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Dialog, Facts, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Edit, Flow, Focus, daysTo } from '../office/parts.tsx'

export default function Seasons() {
  useLang(); const d = useView('docs', { kind: 'season' }), media = useView('choices'), skus = useView('catalogue'), [on, set] = useState<string | null>(null), today = new Date().toISOString().slice(0, 10)
  const pictures = ((media.data?.pictures ?? []) as Row[]).map(m => ({ value: m.id as string, label: m.path + ' · ' + date(m.expires) })), picks = { imagery: pictures, sku: ((skus.data?.items ?? []) as Row[]).filter(k => k.kind === 'kit' || k.kind === 'bottle').map(k => ({ value: k.id, label: k.name + ' · ' + k.code })) }, hints = { imagery: t('se.imagery.hint'), promise_note: t('se.promise.hint') }
  return <Page title={t('nav.seasons')} lead={t('se.lead')} action={<Edit kind="season" label={t('se.new')} look="primary" size="md" picks={picks} hints={hints} after={d.reload} />}><Ready of={d} empty={x => !x.items.length && t('none')}>{x => { const s = (x.items as Row[]).find(r => r.id === on), next = (x.items as Row[]).filter(r => r.state !== 'retired' && r.data.cutoff >= today).sort((a, b) => a.data.cutoff.localeCompare(b.data.cutoff))[0]; return <>
    {next && <Focus label={t('se.next', { event: next.data.event })} value={t('se.days', { n: num(daysTo(next.data.cutoff)) })} facts={[{ label: t('f.cutoff'), value: date(next.data.cutoff) }, { label: t('f.promise'), value: date(next.data.promise) }, { label: t('f.pack_capacity'), value: num(next.data.pack_capacity) }]} />}
    <Table caption={t('nav.seasons')} rows={x.items as Row[]} id={r => r.id} onOpen={r => set(r.id)} cols={[{ at: 'lead', head: t('f.event'), cell: r => r.data.event }, { at: 'side', head: t('of.status'), cell: r => <State of={r.state} /> }, { head: t('f.event_day'), cell: r => date(r.data.event_day) }, { head: t('f.cutoff'), cell: r => <>{date(r.data.cutoff)}{r.data.cutoff < today && <> <Badge tone="warn">{t('se.passed')}</Badge></>}</> }, { head: t('f.promise'), cell: r => date(r.data.promise) }, { head: t('f.pack_capacity'), num: true, cell: r => num(r.data.pack_capacity) }]} />
    <Dialog side open={!!s} onClose={() => set(null)} title={s?.data.event ?? ''}>{s && <><Facts items={[[t('of.status'), <State of={s.state} />], ...['event_day', 'cutoff', 'promise'].map(f => [t('f.' + f), date(s.data[f])] as [string, string]), [t('f.promise_note'), s.data.promise_note], [t('f.pack_capacity'), num(s.data.pack_capacity)], [t('f.fallback'), s.data.fallback], [t('f.imagery'), pictures.find(p => p.value === s.data.imagery)?.label ?? s.data.imagery]]} /><div><Edit kind="season" label={t('rc.edit')} record={s} picks={picks} hints={hints} after={d.reload} /></div><Flow key={s.rev + s.state} id={s.id} after={d.reload} /></>}</Dialog></> }}</Ready></Page>
}
