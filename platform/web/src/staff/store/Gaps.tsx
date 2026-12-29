// How often the drawer of each till was exact, over or short when it was counted.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'

/** Read only when somebody asks for it. */
export function Gaps() {
  const [open, set] = useState(false)
  return <Section title={t('tg.title')}><p className="max-w-prose text-sm text-soft">{t('tg.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('tg.show')}</Button>}</Section>
}
function List() {
  const [days, set] = useState('30'), d = useView('tillgaps', { days })
  return <><Field label={t('ls.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d}>{x => { const cash = (n: number) => money(n, x.currency), exact = (r: Row) => r.shifts - r.over - r.short, part = (n: number, sum: number) => n ? t('tg.of', { sum: cash(sum), n: num(n) }) : '–'
      return !x.items.length ? <Notice>{t('tg.none')}</Notice> : <><p>{t('tg.sum', { exact: num(exact(x.total)), all: num(x.total.shifts) })}</p>
        <Table caption={t('tg.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('nav.till'), cell: r => `${r.store} · ${r.till}` }, { at: 'side', head: t('tg.net'), num: true, cell: r => <b>{cash(r.over_sum - r.short_sum)}</b> }, { at: 'fact', head: t('tg.shifts'), num: true, cell: r => num(r.shifts) }, { at: 'fact', head: t('tg.exact'), num: true, cell: r => num(exact(r)) }, { at: 'fact', head: t('tg.short'), num: true, cell: r => part(r.short, r.short_sum) }, { at: 'fact', head: t('tg.over'), num: true, cell: r => part(r.over, r.over_sum) }]} /></> }}</Ready></>
}
