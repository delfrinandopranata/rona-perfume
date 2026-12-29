// How the orders of the chosen days were paid, by method and by store.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { word } from '../office/parts.tsx'

const method = (kind: string) => kind === 'external' ? t('pm.external') : word('kind', kind)
/** Read only when somebody asks for it, because it goes through every order of the chosen days. */
export function PaidBy({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('pm.title')}><p className="max-w-prose text-sm text-soft">{t('pm.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('pm.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('paidby', { from, to })
  return <Ready of={d}>{x => { const cash = (n: number) => money(n, x.currency), kinds = x.kinds as Row[], places = x.places as Row[]
    return !kinds.length ? <Notice>{t('pm.none')}</Notice> : <><Table caption={t('pm.title')} rows={kinds} id={k => k.id} cols={[{ at: 'lead', head: t('pm.kind'), cell: k => method(k.id) }, { at: 'side', head: t('pm.amount'), num: true, cell: k => <b>{cash(k.amount)}</b> }, { head: t('pm.share'), num: true, cell: k => percent(Math.round(k.amount / x.amount * 1000) * 10) }, { head: t('pm.orders'), num: true, cell: k => num(k.orders) }, { head: t('pm.back'), num: true, cell: k => k.id === 'external' ? '–' : cash(k.back) }]} />
      {places.length > 1 && <><h3 className="font-bold">{t('pm.places')}</h3><Table caption={t('pm.places')} rows={places} id={l => l.id} cols={[{ at: 'lead', head: t('f.location'), cell: l => l.name }, { at: 'side', head: t('pm.amount'), num: true, cell: l => <b>{cash(l.amount)}</b> }, ...kinds.map(k => ({ head: method(k.id), num: true, cell: (l: Row) => l.of[k.id] ? cash(l.of[k.id]) : '–' }))]} /></>}</> }}</Ready>
}
