// How long customers of the shop wait for a first answer, by store and by what they asked.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { fieldName } from '../office/parts.tsx'
import { topicOf } from './asked.tsx'

/** Minutes, then hours, then days. Nobody plans by a finer number. */
const long = (ms: number | null) => ms === null ? '–' : ms < 3600000 ? t('wt.minutes', { n: num(Math.max(1, Math.round(ms / 60000))) }) : ms < 172800000 ? t('wt.hours', { n: num(Math.round(ms / 3600000)) }) : t('wt.days', { n: num(Math.round(ms / 86400000)) })
/** Read only when somebody asks for it. */
export function Replies() {
  const [open, set] = useState(false)
  return <Section title={t('wt.title')}><p className="max-w-prose text-sm text-soft">{t('wt.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('wt.show')}</Button>}</Section>
}
function List() {
  const [days, set] = useState('30'), d = useView('replies', { days })
  const table = (head: string, first: string, rows: Row[], name: (r: Row) => string) => <div className="grid gap-2"><h3 className="font-bold">{head}</h3><Table caption={head} rows={rows} id={r => r.id || '-'} cols={[{ at: 'lead', head: first, cell: name }, { at: 'side', head: t('wt.waiting'), num: true, cell: r => r.waiting ? <Badge tone="warn">{num(r.waiting)}</Badge> : num(0) }, { at: 'fact', head: t('wt.oldest'), num: true, cell: r => long(r.oldest) }, { at: 'fact', head: t('wt.usual'), num: true, cell: r => long(r.usual) }, { at: 'fact', head: t('wt.asked'), num: true, cell: r => num(r.asked) }, { at: 'fact', head: t('wt.told'), num: true, cell: r => num(r.answered) }, { at: 'fact', head: t('wt.quick'), num: true, cell: r => num(r.quick) }, { at: 'fact', head: t('wt.silent'), num: true, cell: r => num(r.silent) }]} /></div>
  return <><Field label={t('ls.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d}>{x => !x.stores.length ? <Notice>{t('wt.none')}</Notice> : <><p>{t('wt.sum', { told: num(x.total.answered), all: num(x.total.asked), quick: num(x.total.quick) })}{x.total.waiting > 0 && <> <b>{t('wt.wait', { n: num(x.total.waiting) })}</b></>}</p>
      {table(t('wt.stores'), t('f.location'), x.stores, r => r.name || t('wt.nostore'))}{table(t('wt.topics'), fieldName('topic'), x.topics, r => topicOf(r.id))}{x.more && <Notice>{t('wt.more')}</Notice>}</>}</Ready></>
}
