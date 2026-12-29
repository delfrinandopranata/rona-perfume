// What visitors ask about each perfume before they buy, so that the answers they need most get written once for everyone.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'

/** Read only when somebody asks for it. */
export function Wondered() {
  const [open, set] = useState(false)
  return <Section title={t('qw.title')}><p className="max-w-prose text-sm text-soft">{t('qw.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('qw.show')}</Button>}</Section>
}
function List() {
  const [days, set] = useState('90'), d = useView('wondered', { days })
  return <><Field label={t('ls.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d}>{x => !x.items.length ? <Notice>{t('qw.none')}</Notice> : <><Table caption={t('qw.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{r.name}<span className="block text-sm font-normal text-soft">{r.house}</span></> }, { at: 'side', head: t('qw.asked'), num: true, cell: r => <b>{num(r.asked)}</b> }, { at: 'fact', head: t('qw.waiting'), num: true, cell: r => r.waiting ? <Badge tone="warn">{num(r.waiting)}</Badge> : num(0) },
      { at: 'fact', head: t('qw.live'), num: true, cell: r => <>{r.live ? num(r.live) : r.coming ? '' : <Badge tone="warn">{t('qw.missing')}</Badge>}{r.coming > 0 && <> {t('qw.coming', { n: num(r.coming) })}</>}</> }, { at: 'note', head: t('qw.latest'), cell: r => r.latest.length ? <ul className="grid gap-1">{(r.latest as string[]).map((q, i) => <li key={i} className="break-words">{q}</li>)}</ul> : '–' }]} />{x.more && <Notice>{t('qw.more')}</Notice>}</>}</Ready></>
}
