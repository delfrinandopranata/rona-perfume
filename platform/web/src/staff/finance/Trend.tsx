// Whether business grows: sales by day, the same number of days before, and the products behind the change.
import { useState } from 'react'
import type { PointerEvent } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Chips, To, skuName } from '../parts/index.tsx'
import { Scent } from '../office/parts.tsx'
import { bars, change } from './trend.ts'
import type { Bar } from './trend.ts'

const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n)) + '%', named = (b: Bar) => b.from === b.to ? date(b.from) : `${date(b.from)} – ${date(b.to)}`
export function Trend({ from, to }: { from: string; to: string }) {
  const d = useView('trend', { from, to })
  return <Ready of={d}>{r => <><Days r={r} />{(r.best.length > 0 || r.fell.length > 0) && <Goods r={r} />}</>}</Ready>
}
function Days({ r }: { r: Row }) {
  const all = bars(r.days), cash = (n: number) => money(n, r.currency), p = change(r.sales, r.sales_before), days = num(r.days.length), was = cash(r.sales_before), weeks = all.some(b => b.from !== b.to); if (!r.days.length) return null
  return <Section title={t(weeks ? 'pf.tr.weeks' : 'pf.tr.title')}><p className="font-bold">{p === null ? t('pf.tr.first', { days }) : t(p > 0 ? 'pf.tr.more' : p < 0 ? 'pf.tr.less' : 'pf.tr.same', { n: num(Math.abs(p)) + '%', days, was })}</p>{r.open && <p className="text-sm text-soft">{t('pf.tr.open')}</p>}
    {r.sales > 0 ? <><Chart all={all} cash={cash} label={t(weeks ? 'pf.tr.weeks' : 'pf.tr.title')} /><details><summary className="min-h-11 cursor-pointer content-center font-bold text-wine">{t('pf.tr.list')}</summary><Table caption={t(weeks ? 'pf.tr.weeks' : 'pf.tr.title')} rows={[...all].reverse()} id={b => b.from} cols={[{ at: 'lead', head: t('of.day'), cell: named }, { at: 'fact', head: t('f.qty'), num: true, cell: b => num(b.units) }, { at: 'side', head: t('pf.sales'), num: true, cell: b => cash(b.sales) }]} /></details></> : <Notice>{t('pf.tr.none')}</Notice>}</Section>
}
/** The bars are drawn in percent of the width, so the same picture fits a phone and a desk. A finger or pointer anywhere above a day names it. */
function Chart({ all, cash, label }: { all: Bar[]; cash: (n: number) => string; label: string }) {
  const top = Math.max(1, ...all.map(b => b.sales)), best = all.findIndex(b => b.sales === top), [at, set] = useState<number | null>(null), w = 100 / all.length, on = all[at ?? best], find = (e: PointerEvent<SVGSVGElement>) => { const box = e.currentTarget.getBoundingClientRect(); set(Math.max(0, Math.min(all.length - 1, Math.floor((e.clientX - box.left) / box.width * all.length)))) }
  return <div className="grid gap-1"><p className="text-sm tabular-nums"><b>{at === null ? t('pf.tr.top', { n: cash(on.sales) }) : cash(on.sales)}</b> · {named(on)} · {t('tr.units', { n: num(on.units) })}</p>
    <svg role="img" aria-label={`${label}: ${date(all[0].from)} – ${date(all.at(-1)!.to)}. ${t('pf.tr.top', { n: cash(all[best].sales) })}, ${named(all[best])}`} className="h-40 w-full touch-pan-y" onPointerMove={find} onPointerDown={find} onPointerLeave={() => set(null)}>
      {[0, 50].map(y => <line key={y} x1="0" x2="100%" y1={y + '%'} y2={y + '%'} className="stroke-line" strokeWidth="1" />)}
      {at !== null && <rect x={at * w + '%'} width={w + '%'} height="100%" className="fill-wash" />}
      {all.map((b, i) => b.sales > 0 && <rect key={b.from} x={(i + 0.12) * w + '%'} width={w * 0.76 + '%'} y={100 - b.sales / top * 100 + '%'} height={b.sales / top * 100 + '%'} rx="2" className={at === null || at === i ? 'fill-wine' : 'fill-wine/60'} />)}
      <line x1="0" x2="100%" y1="100%" y2="100%" className="stroke-edge" strokeWidth="2" /></svg>
    <p aria-hidden className="flex justify-between text-sm text-soft"><span>{date(all[0].from)}</span><span>{date(all.at(-1)!.to)}</span></p></div>
}
function Goods({ r }: { r: Row }) {
  const [on, set] = useState('best'), list = (r[on] ?? []) as Row[], cash = (n: number) => money(n, r.currency), told = (x: Row) => { const p = change(x.sales, x.sales_before); return p === null ? t('pf.tr.new') : signed(p) }
  return <Section title={t('pf.tr.goods')}>{r.fell.length > 0 && <Chips name="goods" label={t('pf.tr.goods')} value={on} onChange={set} of={['best', 'fell'].map(v => ({ value: v, label: t('pf.tr.' + v) }))} />}{list.length ? <Table caption={t('pf.tr.' + on)} rows={list} id={x => x.id} cols={[{ at: 'lead', head: t('f.sku'), cell: x => <Scent field={x.field}><To href={'/staff/variants/' + x.id}>{skuName(x)}</To></Scent> }, { at: 'fact', head: t('f.qty'), num: true, cell: x => num(x.units) }, { at: 'side', head: t('pf.sales'), num: true, cell: x => cash(x.sales) }, ...(r.before ? [{ at: 'fact' as const, head: t('pf.tr.was'), num: true, cell: (x: Row) => cash(x.sales_before) }, { at: 'fact' as const, head: t('pf.tr.change'), num: true, cell: (x: Row) => <b className={x.sales < x.sales_before ? 'text-bad' : ''}>{told(x)}</b> }] : [])]} /> : <Notice>{t('pf.tr.none')}</Notice>}</Section>
}
