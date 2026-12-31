// What became of the trade quotes: how many buyers accepted, which wait for an answer and which ran out.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { lastDay } from '../office/parts.tsx'
import { Figures, To } from '../parts/index.tsx'

export function QuoteFate() {
  const [on, set] = useState(false)
  return <Section title={t('qf.title')}><p className="max-w-prose text-sm text-soft">{t('qf.what')}</p>{on ? <Fate /> : <Button look="plain" size="sm" className="justify-self-start" onClick={() => set(true)}>{t('qf.show')}</Button>}</Section>
}
function Fate() {
  const d = useView('trade.fate'), who = (r: Row) => r.gone ? r.name : <To href={'/staff/trade/quotes/' + encodeURIComponent(r.id)}>{r.name}</To>
  return <Ready of={d} empty={x => !x.quotes && t('qf.none')}>{x => { const cash = (n: number) => money(n, x.currency), below = (n: number | null) => n === null ? '–' : percent(n), waits = x.waits as Row[], lapsed = x.lapsed as Row[]
    return <><Figures items={[[t('qf.rate'), x.rate === null ? '–' : percent(x.rate)], [t('qf.days'), x.days === null ? '–' : num(x.days)], [t('qf.won'), cash(x.won)], [t('qf.lost'), cash(x.lost)]]} />
      {x.off.took !== null && x.off.gone !== null && <Notice>{t('qf.off', { took: below(x.off.took), gone: below(x.off.gone) })}</Notice>}
      <Table caption={t('qf.title')} rows={x.buyers as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('wb.customer'), cell: r => r.name }, { at: 'side', head: t('qf.took'), num: true, cell: r => <b>{num(r.took)}</b> }, { at: 'fact', head: t('qf.gone'), num: true, cell: r => num(r.gone) }, { at: 'fact', head: t('qf.open'), num: true, cell: r => num(r.open) }, { at: 'fact', head: t('qf.days'), num: true, cell: r => r.days === null ? '–' : num(r.days) }, { at: 'fact', head: t('qf.won'), num: true, cell: r => cash(r.won) }, { at: 'fact', head: t('qf.lost'), num: true, cell: r => cash(r.lost) }]} />
      {waits.length > 0 && <><h3 className="font-bold">{t('qf.waits', { n: num(x.waiting) })}</h3><Table caption={t('qf.waits', { n: num(x.waiting) })} rows={waits} id={r => r.id} cols={[{ at: 'lead', head: t('wb.customer'), cell: who }, { at: 'side', head: t('of.total'), num: true, cell: r => cash(r.value) }, { at: 'fact', head: t('qf.until'), cell: r => lastDay(r.expires) }]} /></>}
      {lapsed.length > 0 && <><h3 className="font-bold">{t('qf.lapsed', { n: num(x.gone) })}</h3><Table caption={t('qf.lapsed', { n: num(x.gone) })} rows={lapsed} id={r => r.id} cols={[{ at: 'lead', head: t('wb.customer'), cell: who }, { at: 'side', head: t('of.total'), num: true, cell: r => cash(r.value) }, { at: 'fact', head: t('of.status'), cell: r => r.fate === 'ran' ? t('qf.ran', { day: lastDay(r.expires) }) : t('qf.back', { day: date(r.end) }) }]} /></>}
      <p className="max-w-prose text-sm text-soft">{t('qf.how')}</p></> }}</Ready>
}
