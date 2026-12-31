// The hours of a month in one store, added up for each person. Everybody finds their own, and whoever leads the store finds everybody's.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { csv, download } from '../office/parts.tsx'

export const long = (m: number) => m < 60 ? t('hw.min', { m }) : m % 60 ? t('hw.time', { h: num(Math.floor(m / 60)), m: m % 60 }) : t('hw.hour', { h: num(m / 60) })

/** Read only when somebody asks for it. */
export function MonthHours({ at, leading }: { at: string; leading: boolean }) {
  const [open, set] = useState(false)
  return <Section title={t('mh.title')}><p className="max-w-prose text-sm text-soft">{t(leading ? 'mh.what' : 'mh.own')}</p>{open ? <Found at={at} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('mh.show')}</Button>}</Section>
}
function Found({ at }: { at: string }) {
  const [ym, go] = useState(''), d = useView('monthhours', { at, ym })
  return <Ready of={d}>{x => { const items = x.items as Row[], n = (k: string) => (r: Row) => num(r[k]), some = (k: string) => items.some(r => r[k] > 0)
    const file = () => download(`rona-hours-${x.ym}.csv`, csv(items.map(r => ({ [t('mh.name')]: r.name, [t('mh.days')]: r.days, [t('hw.minutes')]: r.minutes, [t('mh.plan.minutes')]: r.planned, [t('mh.missing')]: r.missing, [t('mh.open')]: r.open, [t('mh.fixed')]: r.fixed }))))
    return <><div className="flex flex-wrap items-center gap-2">{x.older && <Button size="sm" look="plain" onClick={() => go(x.older)}><ChevronLeft aria-hidden className="size-4" />{t('mh.older')}</Button>}{x.newer && <Button size="sm" look="plain" onClick={() => go(x.newer)}>{t('mh.newer')}<ChevronRight aria-hidden className="size-4" /></Button>}</div>
      <div role="status"><h3 className="font-bold">{monthName(x.ym)}</h3><p className="text-sm text-soft">{t('mh.span', { a: date(x.from), b: date(x.to) })}</p></div>
      {items.length ? <>{(some('missing') || some('open')) && <Notice tone="warn">{t('mh.gaps')}</Notice>}
        <Table caption={t('mh.title')} rows={items} id={r => r.staff} cols={[{ at: 'lead', head: t('mh.name'), cell: r => r.name }, { at: 'side', head: t('mh.worked'), num: true, cell: r => <b>{long(r.minutes)}</b> }, { at: 'fact', head: t('mh.planned'), num: true, cell: r => long(r.planned) }, { at: 'fact', head: t('mh.days'), num: true, cell: n('days') }, { at: 'fact', head: t('mh.missing'), num: true, cell: n('missing') }, { at: 'fact', head: t('mh.open'), num: true, cell: n('open') }, { at: 'fact', head: t('mh.fixed'), num: true, cell: n('fixed') }]} />
        <Button look="plain" className="justify-self-start" onClick={file}>{t('mh.file')}</Button></> : <p className="text-soft">{t('mh.none')}</p>}</> }}</Ready>
}
