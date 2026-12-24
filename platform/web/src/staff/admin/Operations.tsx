// Reviews that need an owner, and the routines that keep both markets honest.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Page, Tab, Tabs } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Files, word } from '../office/parts.tsx'

const every: Record<string, number> = { daily: 1, weekly: 7, monthly: 31 }, now = () => new Date().toISOString().slice(0, 10)
/** Days past the date the routine was next due. Null when it was never done. */
export const behind = (r: Row) => r.data.last_done ? Math.round((Date.parse(now()) - Date.parse(r.data.last_done)) / 86400000) - every[r.data.cadence] : null
export default function Operations() {
  useLang(); const me = useMe(), has = (k: string) => me.kinds.some(x => x.kind === k), [tab, set] = useState(new URLSearchParams(location.search).get('tab') === 'routines' && has('routine') ? 'routines' : 'issues'), people = useView('choices'), names = ((people.data?.people ?? []) as Row[]).map(p => p.name as string)
  return <Page title={t('nav.operations')} lead={t('op.lead')}><Tabs label={t('nav.operations')} value={tab} onChange={set} items={[{ id: 'issues', label: t('op.issues') }, ...(has('routine') ? [{ id: 'routines', label: t('op.routines') }] : [])]}>
    <Tab value="issues"><Files kind="issue" label={t('op.issue.new')} title={r => r.data.topic} hints={{ outcome: t('op.outcome.hint'), owner: names.length ? names.slice(0, 6).join(', ') : undefined }} cols={[{ head: t('f.owner'), cell: r => r.data.owner || <Badge tone="warn">{t('op.nobody')}</Badge> }, { head: t('f.due'), cell: r => <>{date(r.data.due)}{r.data.due && r.data.due < now() && r.state !== 'closed' && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> }]} /></Tab>
    <Tab value="routines"><Files kind="routine" label={t('op.routine.new')} title={r => r.data.name} lead={t('op.routines.lead')} cols={[{ head: t('f.cadence'), cell: r => word('cadence', r.data.cadence) }, { head: t('f.owner'), cell: r => r.data.owner }, { head: t('f.last_done'), cell: r => { const n = behind(r); return <>{date(r.data.last_done)}{r.state !== 'closed' && (n === null || n > 0) && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> } }]} extra={(r, reload) => r.state !== 'closed' && <Act op="doc.save" look="primary" label={t('op.done')} lead={<p>{t('op.done.lead')}</p>} shapes={{ result: { t: 'text', max: 300 } }} map={v => ({ id: r.id, rev: r.rev, kind: 'routine', subject: r.subject, data: { ...r.data, last_done: now(), result: v.result } })} after={reload} />} /></Tab>
  </Tabs></Page>
}
