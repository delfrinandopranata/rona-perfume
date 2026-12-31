import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Known } from '../../ui/form.tsx'
import { Badge, Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Parts, To, partOf } from '../parts/index.tsx'

export default function Recalls() {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('recalls'), reports = me.kinds.some(k => k.kind === 'adverse'), lots = useView('lots', {}, 0, reports), people = useView('choices', {}, 0, reports)
  return <Page title={t('nav.recalls')} lead={t('rcl.lead')}><Parts base="/staff/recalls" on={part} label={t('nav.recalls')} items={[{ id: '', label: t('rcl.title') }, ...(reports ? [{ id: 'adverse', label: t('kind.adverse') }] : [])]} />
    {part === 'adverse' && reports ? <><Notice tone="warn" title={t('ad.first')}>{t('ad.first.what')}</Notice><Known value={{ lot: ((lots.data?.items ?? []) as Row[]).map(l => l.code as string), reviewer: ((people.data?.people ?? []) as Row[]).map(p => p.name as string) }}><Records kind="adverse" /></Known></> : <><Notice>{t('rcl.start')} <To href="/staff/lots">{t('nav.lots')}</To></Notice><Ready of={d} empty={x => !x.items.length && t('rcl.none')}>{x => <Table caption={t('rcl.title')} rows={[...x.items as Row[]].sort((a, b) => Number(b.state === 'open') - Number(a.state === 'open'))} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <To href={'/staff/recalls/' + r.id}>{r.lot_code}</To> }, { at: 'note', head: t('reason'), cell: r => r.reason }, { at: 'note', head: t('f.at'), cell: r => dateTime(r.at) }, { at: 'note', head: t('rcl.decision'), cell: r => <b className={r.open ? 'whitespace-nowrap text-bad' : 'whitespace-nowrap'}>{t('rcl.progress', { n: num(r.affected - r.open), of: num(r.affected) })}</b> }, { at: 'fact', head: t('rcl.unreachable'), cell: r => r.unreachable ? num(r.unreachable) : '–', num: true }, { at: 'fact', head: t('rcl.held'), cell: r => r.held ? num(r.held) : '–', num: true }, { at: 'side', head: 'Status', cell: r => <Running of={r.state} /> }]} />}</Ready></>}</Page>
}
/** A recall that still runs is the opposite of good news, whatever "open" means elsewhere. */
export const Running = ({ of }: { of: string }) => of === 'open' ? <Badge tone="bad">{t('rcl.running')}</Badge> : <State of={of} />
