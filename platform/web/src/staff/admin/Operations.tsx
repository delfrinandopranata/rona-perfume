// Reviews that need an owner, and the routines that keep both markets honest.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Known } from '../../ui/form.tsx'
import { Badge, Page } from '../../ui/index.tsx'
import { Tab, Tabs } from '../../ui/tabs.tsx'
import { Hint, Where, caseTitle } from './cases.tsx'
import { useMe } from '../me.ts'
import { Act, Files, Focus, Quick, word } from '../office/parts.tsx'

const every: Record<string, number> = { daily: 1, weekly: 7, monthly: 31 }, now = () => dayAt()
/** Days past the date the routine was next due. Null when it was never done. */
export const behind = (r: Row) => r.data.last_done ? Math.round((Date.parse(now()) - Date.parse(r.data.last_done)) / 86400000) - every[r.data.cadence] : null
/** Open work first, the oldest promise on top. */
export const soonest = (a: Row, b: Row) => Number(a.state === 'closed') - Number(b.state === 'closed') || String(a.data.due || '9').localeCompare(String(b.data.due || '9'))
/** What is past its date, then what is open and what nobody has taken. */
export const Late = ({ sums }: { sums: Row }) => <Focus label={t('op.late')} value={num(sums.late)} hot={sums.late > 0} facts={[{ label: t('op.open'), value: num(sums.open) }, { label: t('op.free'), value: num(sums.unheld) }]} />
/** Who sees to it. A name that no longer works here, or no name, is nobody. */
const held = (r: Row) => r.unheld && r.state !== 'closed' ? <>{r.data.owner} <Badge tone="warn">{t('op.nobody')}</Badge></> : r.data.owner || '–'
/** Overdue first, the longest wait on top. One that was never done comes before all. */
export const overdue = (a: Row, b: Row) => Number(a.state === 'closed') - Number(b.state === 'closed') || (behind(b) ?? Infinity) - (behind(a) ?? Infinity) || 0
export default function Operations() {
  useLang(); const me = useMe(), has = (k: string) => me.kinds.some(x => x.kind === k), [tab, set] = useState(new URLSearchParams(location.search).get('tab') === 'routines' && has('routine') ? 'routines' : 'issues'), people = useView('choices'), names = ((people.data?.people ?? []) as Row[]).map(p => p.name as string)
  const take = (kind: string, r: Row, reload: () => void) => !!r.unheld && r.state !== 'closed' && <Quick op="doc.save" label={t('op.take')} fixed={{ id: r.id, rev: r.rev, kind, subject: r.subject, data: { ...r.data, owner: me.name } }} after={reload} />
  return <Known value={{ owner: names, escalation: names }}><Page title={t('nav.operations')} lead={t('op.lead')}><Tabs label={t('nav.operations')} value={tab} onChange={set} items={[{ id: 'issues', label: t('op.issues') }, ...(has('routine') ? [{ id: 'routines', label: t('op.routines') }] : [])]}>
    <Tab value="issues"><Files kind="issue" sort={soonest} focus={(_, sums) => <Late sums={sums} />} extra={(r, reload) => <><Hint r={r} />{take('issue', r, reload)}</>} label={t('op.issue.new')} title={caseTitle} told={{ topic: caseTitle, ref: r => <Where r={r} /> }} hints={{ outcome: t('op.outcome.hint') }} cols={[{ head: t('f.owner'), cell: held }, { head: t('f.due'), cell: r => <>{date(r.data.due)}{r.data.due && r.data.due < now() && r.state !== 'closed' && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> }]} /></Tab>
    <Tab value="routines"><Files kind="routine" sort={overdue} label={t('op.routine.new')} title={r => r.data.name} lead={t('op.routines.lead')} cols={[{ head: t('f.cadence'), cell: r => word('cadence', r.data.cadence) }, { head: t('f.owner'), cell: held }, { head: t('f.last_done'), cell: r => { const n = behind(r); return <>{date(r.data.last_done)}{r.state !== 'closed' && (n === null || n > 0) && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> } }]} extra={(r, reload) => <>{r.state !== 'closed' && <Act op="doc.save" look="primary" label={t('op.done')} lead={<p>{t('op.done.lead')}</p>} shapes={{ result: { t: 'text', max: 300 } }} map={v => ({ id: r.id, rev: r.rev, kind: 'routine', subject: r.subject, data: { ...r.data, last_done: now(), result: v.result } })} after={reload} />}{take('routine', r, reload)}</>} /></Tab>
  </Tabs></Page></Known>
}
