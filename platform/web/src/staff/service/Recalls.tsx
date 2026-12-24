import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Parts, To, partOf } from '../parts/index.tsx'

export default function Recalls() {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('recalls'), reports = me.kinds.some(k => k.kind === 'adverse')
  return <Page title={t('nav.recalls')} lead={t('rcl.lead')}><Parts base="/staff/recalls" on={part} label={t('nav.recalls')} items={[{ id: '', label: t('rcl.title') }, ...(reports ? [{ id: 'adverse', label: t('kind.adverse') }] : [])]} />
    {part === 'adverse' && reports ? <><Notice tone="warn" title={t('ad.first')}>{t('ad.first.what')}</Notice><Records kind="adverse" /></> : <><Notice>{t('rcl.start')} <To href="/staff/lots">{t('nav.lots')}</To></Notice><Ready of={d} empty={x => !x.items.length && t('rcl.none')}>{x => <Table caption={t('rcl.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <To href={'/staff/recalls/' + r.id}>{r.lot_code}</To> }, { at: 'note', head: t('reason'), cell: r => r.reason }, { at: 'note', head: t('f.at'), cell: r => dateTime(r.at) }, { at: 'fact', head: t('rcl.affected'), cell: r => num(r.affected), num: true }, { at: 'fact', head: t('rcl.openitems'), num: true, cell: r => r.open ? <Badge tone="bad">{num(r.open)}</Badge> : num(0) }, { at: 'fact', head: t('rcl.unreachable'), cell: r => num(r.unreachable), num: true }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }]} />}</Ready></>}</Page>
}
