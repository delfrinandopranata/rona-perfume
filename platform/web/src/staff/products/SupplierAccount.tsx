// What the company owes one supplier and why, with the balance after each line. Made to be printed and compared with the supplier's own list.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import { Badge, Button, Facts, Field, Notice, Page, Ready, Select, Table } from '../../ui/index.tsx'
import { Days, csv, download } from '../office/parts.tsx'
import { Row2, To } from '../parts/index.tsx'

/** Opens the account of any supplier, also one with nothing left to pay. */
export function Accounts({ suppliers }: { suppliers: Row[] }) {
  const all = [...suppliers].sort((a, b) => String(a.name).localeCompare(String(b.name))), [at, set] = useState(''), on = all.some(s => s.id === at) ? at : all[0]?.id
  return all.length ? <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); go('/staff/partners/account/' + on) }}><Field label={t('oa.of')} className="min-w-0 flex-1 sm:max-w-xs"><Select value={on} onChange={e => set(e.target.value)}>{all.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Button type="submit" look="plain">{t('oa.open')}</Button></form> : null
}
export default function SupplierAccount({ params }: { params: Record<string, string> }) {
  useLang(); const asked = new URLSearchParams(useUrl().split('?')[1] ?? ''), d = useView('purchasing.account', { supplier: params.id, from: asked.get('from') ?? undefined, to: asked.get('to') ?? undefined }), back = <span className="no-print"><To href="/staff/partners?part=bills">{t('oa.back')}</To></span>
  if (!d.data) return <Page title={t('oa.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => {
    const cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, items = x.items as Row[], what = (r: Row) => [t('oa.' + r.what), r.number].join(' · '), more = (r: Row) => r.pays ? t('oa.pays', { list: (r.pays as string[]).join(', ') }) : t('oa.order', { po: r.po }) + (r.due ? '. ' + t('oa.due', { day: date(r.due) }) : '')
    const file = () => download(`rona-supplier-${x.from}-${x.to}.csv`, csv([{ day: x.from, what: t('sa.opening'), more: '', amount: null, balance: x.opening }, ...items.map(r => ({ day: r.day, what: what(r), more: more(r), amount: r.amount, balance: r.balance })), { day: x.to, what: t('sa.closing'), more: '', amount: null, balance: x.closing }].map(r => ({ [t('sa.day')]: r.day, [t('sa.what')]: r.what, [t('oa.about')]: r.more, [t('sa.amount')]: r.amount === null ? '' : r.amount / scale(x.currency), [t('sa.balance')]: r.balance / scale(x.currency), [t('pt.currency')]: x.currency }))))
    return <Page title={x.supplier} lead={<>{t('oa.title')}, {t('sa.span', { a: date(x.from), b: date(x.to) })}<br />{t('oa.with', { who: x.buyer.name })}</>} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button><Button look="plain" onClick={file}>{t('of.export')}</Button></Row2></div>}>
      <Days key={x.from + x.to} base={'/staff/partners/account/' + params.id} from={x.from} to={x.to} today={x.today} />
      <Facts items={[[t('sa.opening'), cash(x.opening)], [t('oa.billed'), cash(x.billed)], ...(x.credit ? [[t('oa.credits'), cash(x.credit)] as [string, typeof back]] : []), [t('sa.paid'), cash(x.paid)], [x.closing < 0 ? t('oa.theirs') : t('oa.ours'), <b key="due">{cash(Math.abs(x.closing))}</b>]]} />
      {x.late > 0 && <div className="no-print"><Notice tone="warn">{t('oa.late', { amount: money(x.late, x.currency) })}</Notice></div>}{x.loose > 0 && <div className="no-print"><Notice>{t('oa.loose', { n: num(x.loose) })} <To href="/staff/partners?part=bills">{t('ph.choose')}</To></Notice></div>}{x.more && <Notice>{t('sa.more', { n: num(x.more) })}</Notice>}
      {items.length ? <Table whole caption={t('oa.title')} rows={items} id={r => r.id} cols={[{ head: t('sa.day'), at: 'note', cell: r => date(r.day) }, { head: t('sa.what'), at: 'lead', cell: r => <>{what(r)}<span className="block text-sm font-normal text-soft">{more(r)}</span>{r.open && <Badge tone={r.amount > 0 && r.due && r.due < x.today ? 'bad' : undefined}>{t(r.amount < 0 ? 'oa.unused' : r.due && r.due < x.today ? 'oa.overdue' : 'oa.unpaid')}</Badge>}</> }, { head: t('sa.amount'), at: 'side', num: true, cell: r => cash(r.amount) }, { head: t('sa.balance'), at: 'fact', num: true, cell: r => <b>{cash(r.balance)}</b> }]} /> : <Notice>{t('oa.none')}</Notice>}
      <p className="max-w-prose text-sm text-soft">{t('oa.how')}{(x.opening < 0 || items.some(r => r.balance < 0)) && ' ' + t('oa.minus')}{x.consigned && ' ' + t('oa.consigned')}</p></Page> }}</Ready>
}
