// The orders that carry a creator's code, one month at a time, with a file to settle up from. No customer is named.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Dialog, Facts, Field, Notice, Ready, Select, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { useMe } from '../me.ts'
import { csv, download, word } from '../office/parts.tsx'

/** The months of an agreement so far, the newest first. */
const monthsOf = (from: string, to: string) => { const out: string[] = [], d = new Date(to.slice(0, 7) + '-01'); while (out.length < 36 && d.toISOString().slice(0, 7) >= from.slice(0, 7)) { out.push(d.toISOString().slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1) } return out }
export function Brought({ r }: { r: Row }) {
  const [open, set] = useState(false); if (r.data.starts > dayAt()) return null
  return <><Button look="plain" size="sm" onClick={() => set(true)}>{t('pb.brought')}</Button><Dialog side open={open} onClose={() => set(false)} title={`${t('pb.brought')} · ${r.data.creator}`}>{open && <Month r={r} />}</Dialog></>
}
function Month({ r }: { r: Row }) {
  const today = dayAt(), months = monthsOf(r.data.starts, r.data.expires < today ? r.data.expires : today), [ym, set] = useState(months[0]), me = useMe(), d = useView('creator.sales', { id: r.id, ym }), cash = (n: number) => money(n, me.currency)
  if (!r.data.affiliate) return <Notice>{t('pb.brought.nocode')}</Notice>
  return <><p className="text-sm text-soft">{t('pb.brought.lead')}</p><Field label={t('f.month')}><Select value={ym} onChange={e => set(e.target.value)}>{months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}</Select></Field>
    <Ready of={d}>{x => <>{!x.promotion && <Notice tone="warn">{t('pb.brought.nopromo', { code: x.code })}</Notice>}{x.shared?.length > 0 && <Notice tone="warn">{t('pb.brought.shared', { who: x.shared.join(', ') })}</Notice>}{x.more && <Notice tone="warn">{t('pb.r.partial')}</Notice>}
      <Facts items={[[t('f.affiliate'), x.code], [t('pb.r.orders'), num(x.orders)], [t('pb.r.sales'), cash(x.sales)], [t('pb.r.returned'), num(x.returned)], ...(x.share_bp ? [[t('f.share_bp'), percent(x.share_bp)] as [string, string]] : []), ...(x.earned != null ? [[t('pb.brought.earned'), <b key="earned">{cash(x.earned)}</b>] as [string, ReactNode]] : [])]} />
      {x.orders > 0 && <><Table caption={t('pb.brought')} rows={x.items as Row[]} id={o => o.id} cols={[{ at: 'lead', head: t('pb.r.order'), cell: o => o.number }, { at: 'side', head: t('pb.r.sales'), cell: o => <b className="whitespace-nowrap">{cash(o.sales)}</b>, num: true }, { at: 'note', head: t('f.day'), cell: o => [date(o.day), word('origin', o.origin), o.returned > 0 && t('pt.items.back', { n: num(o.returned) })].filter(Boolean).join(' · ') }]} />
        <Button look="plain" className="justify-self-start" onClick={() => download(`rona-${me.market}-${t('pb.brought.name')}-${ym}.csv`, csv((x.items as Row[]).map(o => ({ [t('pb.r.order')]: o.number, [t('f.day')]: o.day, [t('f.channel')]: word('origin', o.origin), [t('f.units')]: o.units, [t('pb.r.returned')]: o.returned, [t('pb.r.sales')]: o.sales / scale(me.currency), [t('pt.currency')]: me.currency }))))}>{t('pb.brought.file')}</Button></>}</>}</Ready></>
}
