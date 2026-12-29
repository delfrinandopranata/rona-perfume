// How long customers waited until their order was ready, by store and way of delivery.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'

/** Read only when somebody asks for it. */
export function Speed({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('sp.title')}><p className="max-w-prose text-sm text-soft">{t('sp.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('sp.show')}</Button>}</Section>
}
/** Hours up to two days, then whole days. */
export const wait = (h: number | null) => h === null ? '–' : h < 1 ? t('sp.under') : h < 48 ? t('sp.hours', { n: num(h) }) : t('sp.days', { n: num(Math.floor(h / 24)) })
function List({ from, to }: { from: string; to: string }) {
  const d = useView('speed', { from, to })
  return <Ready of={d}>{x => { const all = x.total as Row | null
    return !all ? <Notice>{t('sp.none')}</Notice> : <>{all.orders > 0 && <p>{t('sp.sum', { day: num(all.day), n: num(all.orders) })}</p>}{all.waiting > 0 && <p className="text-sm font-bold">{t('sp.still', { n: num(all.waiting) })}</p>}
      <Table caption={t('sp.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => `${r.name}, ${t('sp.' + r.fulfil)}` }, { at: 'side', head: t('sp.half'), num: true, cell: r => <b>{wait(r.half)}</b> }, { at: 'fact', head: t('sp.ready'), num: true, cell: r => num(r.orders) }, { at: 'fact', head: t('sp.day'), num: true, cell: r => num(r.day) }, { at: 'fact', head: t('sp.late'), num: true, cell: r => num(r.late) }, { at: 'fact', head: t('sp.waiting'), num: true, cell: r => num(r.waiting) }]} />
      <p className="max-w-prose text-sm text-soft">{t('sp.halfwhat')}</p></> }}</Ready>
}
