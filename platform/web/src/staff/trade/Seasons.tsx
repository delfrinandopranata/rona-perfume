// Lebaran, Hari Raya and other gift seasons: capacity, cutoffs and the promise shown to customers.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Dialog, Facts, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Edit, Flow } from '../office/parts.tsx'

export default function Seasons() {
  useLang(); const d = useView('docs', { kind: 'season' }), media = useView('docs', { kind: 'media' }), skus = useView('catalogue'), [on, set] = useState<string | null>(null), today = new Date().toISOString().slice(0, 10)
  const pictures = ((media.data?.items ?? []) as Row[]).filter(m => m.state === 'approved').map(m => ({ value: m.id, label: m.data.path + ' · ' + date(m.data.expires) })), picks = { ...(media.data ? { imagery: pictures } : {}), sku: ((skus.data?.items ?? []) as Row[]).filter(k => k.kind === 'kit' || k.kind === 'bottle').map(k => ({ value: k.id, label: k.name + ' · ' + k.code })) }, hints = { imagery: t('se.imagery.hint'), promise_note: t('se.promise.hint') }
  return <Page title={t('nav.seasons')} lead={t('se.lead')} action={<Edit kind="season" label={t('se.new')} look="primary" size="md" picks={picks} hints={hints} after={d.reload} />}><Ready of={d} empty={x => !x.items.length && t('none')}>{x => { const s = (x.items as Row[]).find(r => r.id === on); return <>
    <Table caption={t('nav.seasons')} rows={x.items as Row[]} id={r => r.id} onOpen={r => set(r.id)} cols={[{ head: t('f.event'), cell: r => r.data.event }, { head: t('of.status'), cell: r => <State of={r.state} /> }, { head: t('f.event_day'), cell: r => date(r.data.event_day) }, { head: t('f.cutoff'), cell: r => <>{date(r.data.cutoff)}{r.data.cutoff < today && <> <Badge tone="warn">{t('se.passed')}</Badge></>}</> }, { head: t('f.promise'), cell: r => date(r.data.promise) }, { head: t('f.pack_capacity'), num: true, cell: r => num(r.data.pack_capacity) }]} />
    <Dialog side open={!!s} onClose={() => set(null)} title={s?.data.event ?? ''}>{s && <><Facts items={[[t('of.status'), <State of={s.state} />], ...['event_day', 'cutoff', 'promise'].map(f => [t('f.' + f), date(s.data[f])] as [string, string]), [t('f.promise_note'), s.data.promise_note], [t('f.pack_capacity'), num(s.data.pack_capacity)], [t('f.fallback'), s.data.fallback], [t('f.imagery'), pictures.find(p => p.value === s.data.imagery)?.label ?? s.data.imagery]]} /><div><Edit kind="season" label={t('rc.edit')} record={s} picks={picks} hints={hints} after={d.reload} /></div><Flow key={s.rev + s.state} id={s.id} after={d.reload} /></>}</Dialog></> }}</Ready></Page>
}
