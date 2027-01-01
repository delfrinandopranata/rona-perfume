import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept, useUrl } from '../../lib/router.tsx'
import { Known } from '../../ui/form.tsx'
import { Badge, Button, Field, Input, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { holds, useMe } from '../me.ts'
import { Act, Begin, Parts, To, partOf, ref, skuName, useChoices } from '../parts/index.tsx'
import { Leaves } from './Leaves.tsx'
import { TaxClasses } from './MoveTax.tsx'
import { PriceList } from './PriceList.tsx'
import { channel, channelPicks, priceForm } from './Variant.tsx'

/** The price for all outlets and channels where there is one, because a new price is for all of them unless the form says otherwise. */
function usual(prices: Row[], now: number) { const live = prices.filter(p => p.starts <= now); return (live.find(p => p.location === '*' && p.channel === '*') ?? live[0])?.amount }

export default function Prices() {
  useLang(); const [load, setLoad] = useState(false), me = useMe(), reads = (k: string) => me.kinds.some(x => x.kind === k), part = partOf(useUrl()), earns = holds(me, ['finance', 'owner', 'buyer'], true), d = useView('prices'), pick = useChoices(), form = priceForm(me, pick.location), [q, setQ] = useKept('q', ''), missing = (d.data?.items as Row[] | undefined)?.filter(x => !x.live) ?? []
  return <Page title={t('nav.prices')} lead={t('price.lead', { currency: me.currency })} action={<Act op="price.set" label={t('price.new')} look="primary" {...form} shapes={{ sku: ref(), ...form.shapes }} picks={{ sku: pick.sku('bottle', 'partner', 'vial', 'kit'), ...form.picks }} more={form.more} about={t('price.what')} done={d.reload} />}>
    <Parts base="/staff/prices" on={part} label={t('nav.prices')} items={[{ id: '', label: t('nav.prices'), n: missing.length }, ...(earns ? [{ id: 'leaves', label: t('lv.title') }] : []), ...(reads('promotion') ? [{ id: 'promotion', label: t('kind.promotion') }] : []), ...(reads('tax') ? [{ id: 'tax', label: t('kind.tax') }] : [])]} />
    {part === '' && <Ready of={d} empty={x => !x.items.length && <Begin step="goods" />}>{x => <>{me.can.includes('price.load') && x.items.length > 1 && <><Button look="plain" className="justify-self-start" onClick={() => setLoad(true)}>{t('price.load')}</Button><PriceList open={load} onClose={() => setLoad(false)} items={x.items as Row[]} now={x.now} done={d.reload} /></>}{missing.length > 0 && <Notice tone="warn">{t('price.hidden', { n: missing.length })}</Notice>}{x.items.length > 12 && <Field label={t('search')} className="max-w-xs"><Input type="search" value={q} onChange={e => setQ(e.target.value)} /></Field>}<Table caption={t('nav.prices')} rows={(x.items as Row[]).filter(r => `${skuName(r)} ${r.code} ${r.house}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(!!a.live) - Number(!!b.live))} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <To href={`/staff/variants/${r.id}?part=prices`}>{skuName(r)}</To> }, { at: 'side', head: t('f.price'), num: true, cell: r => r.prices.length ? <span className="grid gap-1">{(r.prices as Row[]).map(p => { const only = [p.location !== '*' && pick.place(p.location), p.channel !== '*' && channel(p.channel), p.starts > x.now && t('price.from', { at: dateTime(p.starts) }), p.ends && t('price.until', { at: dateTime(p.ends) })].filter(Boolean).join(' · '); return <span key={p.id}><b className="whitespace-nowrap">{money(p.amount, p.currency)}</b>{only && <span className="block text-xs text-soft">{only}</span>}</span> })}</span> : <Badge tone="warn">{t('price.none')}</Badge> }, { at: 'note', head: 'SKU', cell: r => r.code }, { at: 'note', head: t('f.house'), cell: r => r.house }, { at: 'end', head: '', cell: r => <Act op="price.set" size="sm" label={t(r.live ? 'price.change' : 'price.new')} title={skuName(r)} submit={t('price.new')} {...form} fixed={{ sku: r.id }} about={<>{r.live && <p>{t('price.now', { amount: money(usual(r.prices as Row[], x.now), me.currency) })}</p>}<p className="text-soft">{t('price.what')}</p></>} done={d.reload} /> }]} /></>}</Ready>}
    {part === 'leaves' && earns && <Leaves />}
    {part === 'promotion' && <><Notice>{t('price.promo')}</Notice><Records kind="promotion" picks={{ skus: pick.sku('bottle', 'partner', 'vial', 'kit'), exclude: pick.sku('bottle', 'partner', 'vial', 'kit'), channels: channelPicks(me.market) }} /></>}
    {part === 'tax' && <><Notice tone="warn">{t('price.tax')}</Notice><Known value={{ tax_class: pick.classes }}><Records kind="tax" /></Known><TaxClasses /></>}
  </Page>
}
