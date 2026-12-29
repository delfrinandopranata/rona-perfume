// Orders of the web shop that were paid, and those that never were, by store and way of delivery.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { wait } from './Speed.tsx'

/** Read only when somebody asks for it. */
export function Unpaid({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('uw.title')}><p className="max-w-prose text-sm text-soft">{t('uw.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('uw.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('unpaid', { from, to })
  return <Ready of={d}>{x => { const all = x.total as Row | null
    return !all ? <Notice>{t('uw.none')}</Notice> : <><p>{t('uw.sum', { paid: num(all.paid), n: num(all.orders) })}{all.late + all.cancelled > 0 && ' ' + t('uw.lost.sum', { n: num(all.late + all.cancelled), amount: money(all.lost, x.currency) })}</p>
      <Table caption={t('uw.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => `${r.name}, ${t('sp.' + r.fulfil)}` }, { at: 'side', head: t('uw.lost'), num: true, cell: r => <b>{money(r.lost, x.currency)}</b> }, { at: 'fact', head: t('uw.orders'), num: true, cell: r => num(r.orders) }, { at: 'fact', head: t('uw.paid'), num: true, cell: r => num(r.paid) }, { at: 'fact', head: t('uw.half'), num: true, cell: r => wait(r.half) }, { at: 'fact', head: t('uw.late'), num: true, cell: r => num(r.late) }, { at: 'fact', head: t('uw.cancelled'), num: true, cell: r => num(r.cancelled) }, { at: 'fact', head: t('uw.waiting'), num: true, cell: r => num(r.waiting) }]} />
      <p className="max-w-prose text-sm text-soft">{t('uw.halfwhat')}</p></> }}</Ready>
}
