// What was taken off the price on the chosen days, by promotion and by store.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { word } from '../office/parts.tsx'

/** Read only when somebody asks for it, because it goes through every order of the chosen days. */
export function Discounts({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('gd.title')}><p className="max-w-prose text-sm text-soft">{t('gd.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('gd.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('discounts', { from, to })
  return <Ready of={d}>{x => { const cash = (n: number) => money(n, x.currency), items = x.items as Row[], places = x.places as Row[], share = (r: Row) => percent(r.full ? Math.round(r.amount / r.full * 1000) * 10 : 0)
    const name = (r: Row) => r.id === 'counter' || r.id === 'credit' ? t('gd.' + r.id) : r.code || t('gd.off', { n: r.type === 'percent' ? percent(r.value) : cash(r.value ?? 0) })
    return !items.length ? <Notice>{t('gd.none')}</Notice> : <><p>{t('gd.sum', { amount: cash(x.amount), share: share(x), n: num(x.cut), all: num(x.orders) })}</p>
      <Table caption={t('gd.title')} rows={items} id={r => r.id + r.funded_by} cols={[{ at: 'lead', head: t('gd.for'), cell: r => <>{name(r)}{r.starts && <span className="block text-sm font-normal text-soft">{r.code ? t('gd.off', { n: r.type === 'percent' ? percent(r.value) : cash(r.value) }) + ', ' : ''}{t('gd.days', { a: date(r.starts), b: date(r.expires) })}</span>}</> }, { at: 'side', head: t('gd.amount'), num: true, cell: r => <b>{cash(r.amount)}</b> }, { head: t('gd.sales'), num: true, cell: r => cash(r.sales) }, { head: t('gd.orders'), num: true, cell: r => num(r.orders) }, { head: t('gd.by'), cell: r => word('funded_by', r.funded_by) }]} />
      {places.length > 1 && <><h3 className="font-bold">{t('gd.places')}</h3><Table caption={t('gd.places')} rows={places} id={l => l.id} cols={[{ at: 'lead', head: t('f.location'), cell: l => l.name }, { at: 'side', head: t('gd.amount'), num: true, cell: l => <b>{cash(l.amount)}</b> }, { head: t('gd.share'), num: true, cell: share }, { head: t('gd.with'), num: true, cell: l => `${num(l.cut)} / ${num(l.orders)}` }]} /></>}</> }}</Ready>
}
