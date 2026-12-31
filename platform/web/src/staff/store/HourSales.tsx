// What an hour of work sells in this store, week by week and for each day of the week.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, weekday } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'

/** Read only when somebody asks for it. */
export function HourSales({ at }: { at: string }) {
  const [open, set] = useState(false)
  return <Section title={t('ew.title')}><p className="max-w-prose text-sm text-soft">{t('ew.what')}</p>{open ? <Found at={at} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('ew.show')}</Button>}</Section>
}
function Found({ at }: { at: string }) {
  return <Ready of={useView('hourly', { at })}>{x => {
    const cols = (head: string, cell: (r: Row) => string) => [{ at: 'lead' as const, head, cell }, { at: 'side' as const, head: t('ew.each'), num: true, cell: (r: Row) => <b>{money(Math.round(r.sales * 60 / r.minutes), x.currency)}</b> }, { at: 'fact' as const, head: t('ew.sales'), num: true, cell: (r: Row) => money(r.sales, x.currency) }, { at: 'fact' as const, head: t('ew.hours'), num: true, cell: (r: Row) => num(Math.round(r.minutes / 6) / 10) }, { at: 'fact' as const, head: t('ew.receipts'), num: true, cell: (r: Row) => num(r.receipts) }, { at: 'fact' as const, head: t('ew.days'), num: true, cell: (r: Row) => num(r.days) }]
    return <>{x.days ? <><Table caption={t('ew.weeks')} rows={x.weeks as Row[]} id={r => r.week} cols={cols(t('ew.week'), r => date(r.week))} />
      <h3 className="mt-2 font-bold">{t('ew.weekdays')}</h3><Table caption={t('ew.weekdays')} rows={x.weekdays as Row[]} id={r => String(r.day)} cols={cols(t('ew.day'), r => weekday(r.day, true))} /></> : <Notice>{t('ew.none')}</Notice>}
      {x.skipped > 0 && <p className="text-sm text-soft">{t('ew.skipped', { n: num(x.skipped) })}</p>}</> }}</Ready>
}
