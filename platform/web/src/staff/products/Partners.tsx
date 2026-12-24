import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Parts, Row2, dayOf, group, list, partOf, ref, skuName, text, useChoices, whole } from '../parts/index.tsx'

export default function Partners() {
  useLang(); const me = useMe(), reads = (k: string) => me.kinds.some(x => x.kind === k), part = partOf(useUrl()), d = useView('purchasing'), lots = useView('lots'), pick = useChoices()
  const live = (d.data?.suppliers as Row[] | undefined)?.filter(s => s.state === 'approved' && s.expires > d.data.now).map(s => ({ value: s.id as string, label: s.name as string })) ?? [], who = (id: string) => (d.data?.suppliers as Row[] | undefined)?.find(s => s.id === id || s.house === id)?.name ?? id
  return <Page title={t('nav.partners')} lead={t('pt.lead')} action={<Act op="po.save" label={t('pt.newpo')} look="primary" shapes={{ supplier: ref(), terms: text(300, true), lines: list(group({ sku: ref(), ordered: whole(1), unit_cost: whole() })) }} initial={{ lines: [{}] }} picks={{ supplier: live, sku: pick.sku() }} hints={{ supplier: t('pt.onlyapproved') }} done={d.reload} />}>
    <Parts base="/staff/partners" on={part} label={t('nav.partners')} items={[{ id: '', label: t('pt.orders') }, ...(reads('supplier') ? [{ id: 'suppliers', label: t('kind.supplier') }] : []), ...(reads('authenticity') ? [{ id: 'authenticity', label: t('kind.authenticity') }] : []), ...(d.data?.money ? [{ id: 'consignment', label: t('pt.consignment') }] : [])]} />
    {part === '' && <Ready of={d} empty={x => !x.orders.length && t('pt.none')}>{x => (x.orders as Row[]).map(o => <Section key={o.id} title={<>{o.number} · {who(o.supplier)} <State of={o.state} /></>} action={<Act op="po.invoice" size="sm" label={t('pt.invoice')} shapes={{ number: text(64), amount: whole(1) }} fixed={{ po: o.id }} about={t('pt.invoice.what')} done={d.reload} />}>
      {o.terms && <p className="text-sm text-soft">{o.terms}</p>}<Table caption={o.number} rows={o.lines as Row[]} id={r => r.sku} cols={[{ head: t('f.name'), cell: r => `${skuName(r)} · ${r.code}` }, { head: t('f.ordered'), cell: r => num(r.ordered), num: true }, { head: t('stock.received'), cell: r => num(r.received), num: true }, { head: t('pt.due'), cell: r => r.ordered > r.received ? <b className="text-wine">{num(r.ordered - r.received)}</b> : '0', num: true }, ...(x.money ? [{ head: t('f.unit_cost'), cell: (r: Row) => money(r.unit_cost, o.currency), num: true }] : [])]} />
      {o.invoices.length > 0 && <Row2>{(o.invoices as Row[]).map(i => <Badge key={i.number}>{i.number} · {money(i.amount, o.currency)}</Badge>)}</Row2>}</Section>)}</Ready>}
    {part === 'suppliers' && <><Notice>{t('pt.supplier')}</Notice><Records kind="supplier" subjects={pick.houses.filter(h => h.kind === 'partner').map(h => ({ value: h.id, label: h.name }))} picks={{ house: pick.house }} /></>}
    {part === 'authenticity' && <><Notice>{t('pt.auth')}</Notice><Records kind="authenticity" subjects={((lots.data?.items ?? []) as Row[]).filter(l => l.ownership !== 'own').map(l => ({ value: l.id, label: `${l.code} · ${l.name}` }))} /></>}
    {part === 'consignment' && <><Notice>{t('pt.consign')}</Notice><Ready of={d} empty={x => !x.consignment.length && t('pt.nothingowed')}>{x => <Table caption={t('pt.consignment')} rows={x.consignment as Row[]} id={r => r.supplier} cols={[{ head: t('kind.supplier'), cell: r => who(r.supplier) }, { head: t('pt.owed'), cell: r => money(r.amount, me.currency), num: true }, { head: t('pt.adjusted'), cell: r => num(r.adjustments), num: true }, { head: '', cell: r => <Act op="consign.settle" size="sm" label={t('pt.settle')} shapes={{ day: dayOf() }} initial={{ day: new Date().toISOString().slice(0, 10) }} fixed={{ supplier: r.supplier, expect: r.amount }} about={t('pt.settle.what', { amount: money(r.amount, me.currency), who: who(r.supplier) })} done={d.reload} /> }]} />}</Ready></>}
  </Page>
}
