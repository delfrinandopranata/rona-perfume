// What a trade customer got, sent back and paid, with the balance after each line. Made to be printed and sent to the customer, so it holds nothing internal.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import { Button, Facts, Field, Input, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { csv, download } from '../office/parts.tsx'
import { Row2, skuName } from '../parts/index.tsx'

function Days({ id, from, to, today }: { id: string; from: string; to: string; today: string }) {
  const [a, setA] = useState(from), [b, setB] = useState(to), bad = !a || !b || a > b || b > today
  return <form className="no-print flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (!bad) go(`/staff/trade/statement/${id}?from=${a}&to=${b}`, true) }}><Field label={t('of.from')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" max={today} value={a} onChange={e => setA(e.target.value)} /></Field><Field label={t('of.to')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" max={today} value={b} onChange={e => setB(e.target.value)} /></Field><Button type="submit" look="plain" disabled={bad}>{t('sa.show')}</Button></form>
}
export default function Statement({ params }: { params: Record<string, string> }) {
  useLang(); const asked = new URLSearchParams(useUrl().split('?')[1] ?? ''), d = useView('trade.statement', { account: params.id, from: asked.get('from') ?? undefined, to: asked.get('to') ?? undefined })
  if (!d.data) return <Page title={t('sa.title')}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => {
    const cash = (n: number) => money(n, x.currency), items = x.items as Row[], what = (r: Row) => [t('sa.' + (r.what === 'paid' ? 'payment' : r.what)), r.sku ? `${num(r.qty)} × ${skuName(r)}` : r.paper].filter(Boolean).join(' · ')
    const file = () => download(`rona-statement-${x.from}-${x.to}.csv`, csv([{ day: x.from, what: t('sa.opening'), amount: null, balance: x.opening }, ...items.map(r => ({ day: r.day, what: what(r), amount: r.amount, balance: r.balance })), { day: x.to, what: t('sa.closing'), amount: null, balance: x.closing }].map(r => ({ [t('sa.day')]: r.day, [t('sa.what')]: r.what, [t('sa.amount')]: r.amount === null ? '' : r.amount / scale(x.currency), [t('sa.balance')]: r.balance / scale(x.currency), [t('pt.currency')]: x.currency }))))
    return <Page title={x.customer} lead={<>{t('sa.title')}, {t('sa.span', { a: date(x.from), b: date(x.to) })}<br />{t('sa.from', { who: x.seller })}</>} action={<div className="no-print"><Row2><Button look="plain" onClick={() => print()}>{t('print')}</Button><Button look="plain" onClick={file}>{t('of.export')}</Button></Row2></div>}>
      <Days key={x.from + x.to} id={params.id} from={x.from} to={x.to} today={x.today} />
      <Facts items={[[t('sa.opening'), cash(x.opening)], [t('sa.sent'), cash(x.sent)], ...(x.back ? [[t('sa.back'), cash(x.back)] as [string, string]] : []), [t('sa.paid'), cash(x.paid)], [x.closing < 0 ? t('sa.ahead') : t('sa.due'), <b key="due">{cash(Math.abs(x.closing))}</b>]]} />
      {x.more && <Notice>{t('sa.more', { n: num(x.more) })}</Notice>}
      {items.length ? <Table whole caption={t('sa.title')} rows={items} id={r => r.id} cols={[{ head: t('sa.day'), at: 'note', cell: r => date(r.day) }, { head: t('sa.what'), at: 'lead', cell: r => <>{what(r)}{r.parcels > 1 && <span className="block text-sm font-normal text-soft">{t('sa.parcels', { n: num(r.parcels) })}</span>}</> }, { head: t('sa.amount'), at: 'side', num: true, cell: r => cash(r.amount) }, { head: t('sa.balance'), num: true, cell: r => <b>{cash(r.balance)}</b> }]} /> : <Notice>{t('sa.none')}</Notice>}
      {(x.opening < 0 || items.some(r => r.balance < 0)) && <p className="text-sm text-soft">{t('sa.minus')}</p>}</Page> }}</Ready>
}
