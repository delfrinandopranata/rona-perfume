import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Begin, Parts, To, partOf, ref, skuName, useChoices } from '../parts/index.tsx'
import { channel, channelPicks, priceForm } from './Variant.tsx'

export default function Prices() {
  useLang(); const me = useMe(), reads = (k: string) => me.kinds.some(x => x.kind === k), part = partOf(useUrl()), d = useView('prices'), pick = useChoices(), form = priceForm(me, pick.location), missing = (d.data?.items as Row[] | undefined)?.filter(x => !x.live) ?? []
  return <Page title={t('nav.prices')} lead={t('price.lead', { currency: me.currency })} action={<Act op="price.set" label={t('price.new')} look="primary" {...form} shapes={{ sku: ref(), ...form.shapes }} picks={{ sku: pick.sku('bottle', 'partner', 'vial', 'kit'), ...form.picks }} about={t('price.what')} done={d.reload} />}>
    <Parts base="/staff/prices" on={part} label={t('nav.prices')} items={[{ id: '', label: t('nav.prices'), n: missing.length }, ...(reads('promotion') ? [{ id: 'promotion', label: t('kind.promotion') }] : []), ...(reads('tax') ? [{ id: 'tax', label: t('kind.tax') }] : [])]} />
    {part === '' && <Ready of={d} empty={x => !x.items.length && <Begin step="goods" />}>{x => <>{missing.length > 0 && <Notice tone="warn">{t('price.hidden', { n: missing.length })}</Notice>}<Table caption={t('nav.prices')} rows={x.items as Row[]} id={r => r.id} cols={[{ head: t('f.name'), cell: r => <To href={`/staff/variants/${r.id}?part=prices`}>{skuName(r)}</To> }, { head: 'SKU', cell: r => r.code }, { head: t('f.house'), cell: r => r.house }, { head: t('f.price'), num: true, cell: r => r.prices.length ? <span className="grid gap-1">{(r.prices as Row[]).map(p => <span key={p.id}><b>{money(p.amount, p.currency)}</b> <span className="text-xs text-soft">{[p.location !== '*' && pick.place(p.location), p.channel !== '*' && channel(p.channel), p.starts > x.now && t('price.from', { at: dateTime(p.starts) }), p.ends && t('price.until', { at: dateTime(p.ends) })].filter(Boolean).join(' · ')}</span></span>)}</span> : <Badge tone="warn">{t('price.none')}</Badge> }]} /></>}</Ready>}
    {part === 'promotion' && <><Notice>{t('price.promo')}</Notice><Records kind="promotion" picks={{ skus: pick.sku('bottle', 'partner', 'vial', 'kit'), exclude: pick.sku('bottle', 'partner', 'vial', 'kit'), channels: channelPicks(me.market) }} /></>}
    {part === 'tax' && <><Notice tone="warn">{t('price.tax')}</Notice><Records kind="tax" /></>}
  </Page>
}
