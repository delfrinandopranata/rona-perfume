import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept, useUrl } from '../../lib/router.tsx'
import { Badge, Field, Notice, Page, Ready, Section, Select, State, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { Purchase } from '../products/Purchase.tsx'
import { Checked } from './Checked.tsx'
import { Losses } from './Losses.tsx'
import { Outlast } from './Outlast.tsx'
import { Send } from './Send.tsx'
import { Arrived, Ship } from './Ship.tsx'
import { Sheet } from './Sheet.tsx'
import { Standing } from './Standing.tsx'
import { Act, Dyed, Parts, Row2, To, partOf, ref, skuName, useChoices, useLots, whole, why } from '../parts/index.tsx'

export default function Work() {
  useLang(); const me = useMe(), url = useUrl(), part = partOf(url), asked = new URLSearchParams(url.split('?')[1] ?? '').get('do'), d = useView('lots'), lots = useLots(), pick = useChoices(), name = (r: Row) => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.lot_code} · {r.name}</To></Dyed>, counts = me.can.includes('count.submit'), sees = me.grants.some(g => ['manager', 'finance'].includes(g.role)), plans = me.grants.some(g => ['buyer', 'manager', 'owner', 'warehouse'].includes(g.role))
  const company = holds(me, ['buyer', 'manager', 'owner', 'warehouse', 'finance'], true)
  return <Page title={t(part === 'sheet' ? 'cs.title' : 'nav.transfers')} lead={part === 'sheet' ? undefined : t('tr.lead')} action={<Row2>{part !== 'sheet' && <Send start={asked === 'send'} done={d.reload} />}{part === '' && <Ship done={d.reload} />}<Act op="count.submit" label={t('ct.submit')} shapes={{ location: ref(), lot: ref(), counted: whole() }} picks={{ location: pick.location, lot: lots.options }} extra={() => lots.find} about={t('ct.what')} done={d.reload} /></Row2>}>
    <Parts base="/staff/transfers" on={part} label={t('nav.transfers')} items={[{ id: '', label: t('tr.title'), n: d.data?.transfers.length }, ...(counts ? [{ id: 'sheet', label: t('cs.title') }] : []), ...(sees ? [{ id: 'counts', label: t('ct.title'), n: d.data?.counts.length }] : []), ...(plans ? [{ id: 'reorder', label: t('ro.title') }, { id: 'standing', label: t('ns.title') }] : []), ...(company ? [{ id: 'outlast', label: t('os.title') }] : []), ...(plans || sees ? [{ id: 'losses', label: t('ls.title') }] : [])]} />
    {part === '' && <Ready of={d} empty={x => !x.transfers.length && t('tr.none')}>{x => <><Arrived rows={x.transfers as Row[]} done={d.reload} /><Table caption={t('tr.title')} rows={x.transfers as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => name(r) }, { at: 'fact', head: t('lot.from'), cell: r => pick.place(r.from_loc) }, { at: 'fact', head: t('lot.to'), cell: r => pick.place(r.to_loc) }, { at: 'fact', head: t('tr.sent'), cell: r => num(r.sent), num: true }, { at: 'fact', head: t('stock.received'), cell: r => num(r.received), num: true }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'end', head: '', cell: r => r.state === 'sent' ? <Row2><Act op="transfer.receive" where={r.to_loc} size="sm" label={t('tr.receive')} quick={{ label: t('tr.all', { n: num(r.sent) }), values: { received: r.sent } }} shapes={{ received: whole(0, false, r.sent) }} fixed={{ id: r.id }} about={t('tr.receive.what')} done={d.reload} /><Act op="transfer.cancel" where={r.from_loc} size="sm" look="plain" label={t('tr.cancel')} shapes={why} fixed={{ id: r.id }} about={t('tr.cancel.what', { n: num(r.sent), place: pick.place(r.from_loc) })} done={d.reload} /></Row2> : <span className="text-sm text-bad">{t('tr.short', { n: num(r.sent - r.received) })}</span> }]} /></>}</Ready>}
    {part === 'sheet' && counts && <Sheet done={d.reload} />}
    {part === 'counts' && sees && <><Notice>{t('ct.review')}</Notice><Ready of={d} empty={x => !x.counts.length && t('ct.none')}>{x => <>{x.counts.length > 200 && <Notice tone="warn">{t('ct.over', { n: num(200) })}</Notice>}<Checked rows={x.counts.slice(0, 200) as Row[]} place={pick.place} done={d.reload} /><Table caption={t('ct.title')} rows={x.counts.slice(0, 200) as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => name(r) }, { at: 'note', head: t('f.location'), cell: r => pick.place(r.location) }, { at: 'fact', head: t('ct.counted'), cell: r => num(r.counted), num: true }, { at: 'fact', head: t('ct.book'), cell: r => num(r.book), num: true }, { at: 'side', head: t('ct.diff'), cell: r => <b className={r.counted !== r.book ? 'text-bad' : ''}>{r.counted > r.book ? '+' : ''}{num(r.counted - r.book)}</b>, num: true }, { at: 'note', head: t('ct.who'), cell: r => <>{r.who && r.who + ' · '}{dateTime(r.at)}</> }, { at: 'end', head: '', cell: r => r.person === me.person ? <Badge>{t('ct.mine')}</Badge> : <Row2>{r.lot_state === 'released' ? <Act op="count.approve" where={r.location} size="sm" label={t('ap.yes')} shapes={why} fixed={{ id: r.id, accept: true }} about={t('ct.yes', { n: num(r.counted - r.book) })} done={d.reload} /> : <span className="text-sm text-bad">{t('ct.held')}</span>}<Act op="count.approve" where={r.location} size="sm" label={t('ap.no')} shapes={why} fixed={{ id: r.id, accept: false }} about={t('ct.no')} done={d.reload} /></Row2> }]} /></>}</Ready></>}
    {part === 'reorder' && plans && <Reorder />}
    {part === 'standing' && plans && <Standing />}
    {part === 'outlast' && company && <Outlast />}
    {part === 'losses' && (plans || sees) && <Losses />}
  </Page>
}
/** What each supplier would be asked for: the shortages of all stores together, from whoever sold it last. Never less than the supplier's minimum. */
function baskets(items: Row[], bought: Row[], live: { value: string; label: string }[]) {
  const need = new Map<string, Row>(), out = new Map<string, Row>()
  for (const r of items) if (r.suggest > 0) need.set(r.sku, { ...r, ordered: (need.get(r.sku)?.ordered ?? 0) + r.suggest })
  for (const r of need.values()) {
    const last = bought.find(l => l.sku === r.sku && live.some(s => s.value === l.supplier)), id = last?.supplier ?? '', b = out.get(id) ?? { id: 'buy.' + id, supplier: id, terms: last?.terms ?? '', lines: [] }
    b.lines.push({ sku: r.sku, name: r.name, code: r.code, volume_ul: r.volume_ul, ordered: Math.max(r.ordered, last?.min_units ?? 1), min_units: last?.min_units ?? 1, unit_cost: last?.unit_cost }); out.set(id, b)
  }
  return [...out.values()].sort((a, b) => Number(!a.supplier) - Number(!b.supplier))
}
function Orders({ items, reload }: { items: Row[]; reload: () => void }) {
  const me = useMe(), d = useView('purchasing'), skus = [...new Set(items.filter(r => r.suggest > 0).map(r => r.sku as string))].sort().join(','), past = useView('bought', { skus }, 0, !!skus)
  if (!items.some(r => r.suggest > 0)) return <Notice tone="good">{t('ro.enough')}</Notice>
  return <Section title={t('ro.orders')}><Ready of={d}>{x => <Ready of={past}>{y => { const live = (x.suppliers as Row[]).filter(s => s.state === 'approved' && s.expires > x.now).map(s => ({ value: s.id as string, label: s.name as string })), list = baskets(items, y.items as Row[], live)
    return <Table caption={t('ro.orders')} rows={list} id={b => b.id} cols={[{ at: 'lead', head: t('kind.supplier'), cell: b => live.find(s => s.value === b.supplier)?.label ?? t('ro.nosupplier') }, { at: 'side', head: t('pt.total'), cell: b => (b.lines as Row[]).every(l => l.unit_cost != null) ? <span className="whitespace-nowrap">{money((b.lines as Row[]).reduce((a, l) => a + l.ordered * l.unit_cost, 0), me.currency)}</span> : '–', num: true }, { at: 'note', head: t('f.lines'), cell: b => <span className="grid">{(b.lines as Row[]).map(l => <span key={l.sku}>{num(l.ordered)} × {skuName(l)} <span className="text-soft">{l.code}</span></span>)}</span> }, { at: 'end', head: '', cell: b => <Purchase size="sm" look="primary" label={t('ro.order')} like={b} orders={x.orders as Row[]} suppliers={live} done={() => { d.reload(); past.reload(); reload() }} /> }]} /> }}</Ready>}</Ready></Section>
}
function Reorder() {
  const me = useMe(), pick = useChoices(), [lead, set] = useKept('lead', '21'), d = useView('reorder', { lead })
  return <><Notice>{t('ro.what')}</Notice><Field label={t('ro.lead')} className="max-w-xs"><Select value={lead} onChange={e => set(e.target.value)}>{[7, 14, 21, 30, 45, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field><Ready of={d} empty={x => !x.items.length && !x.send.length && t('ro.none')}>{x => <>{x.send.length > 0 && <Section title={t('ro.send')}><p className="text-sm text-soft">{t('ro.send.what')}</p><Table caption={t('ro.send')} rows={x.send as Row[]} id={r => r.from + r.to} cols={[{ at: 'lead', head: t('lot.to'), cell: r => pick.place(r.to) }, { at: 'note', head: t('lot.from'), cell: r => pick.place(r.from) }, { at: 'fact', head: t('ro.send.n'), cell: r => num(r.lines.length), num: true }, { at: 'side', head: t('f.units'), cell: r => <b>{num(r.units)}</b>, num: true }, { at: 'end', head: '', cell: r => <Ship size="sm" way={{ from: r.from, to: r.to }} done={d.reload} /> }]} /></Section>}{me.can.includes('po.save') && <Orders items={x.items as Row[]} reload={d.reload} />}<Table caption={t('ro.title')} rows={[...(x.items as Row[])].sort((a, b) => b.suggest - a.suggest || b.asked - a.asked)} id={r => r.sku + r.location} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{skuName(r)} · {r.code}</Dyed> }, { at: 'note', head: t('f.location'), cell: r => r.store }, { at: 'fact', head: t('ro.free'), cell: r => num(r.free), num: true }, { at: 'fact', head: t('ro.demand'), cell: r => num(r.demand), num: true }, { at: 'fact', head: t('ro.asked'), cell: r => num(r.asked), num: true }, { at: 'fact', head: t('ro.incoming'), cell: r => num(r.incoming), num: true }, { at: 'side', head: t('ro.suggest'), cell: r => <b className={r.suggest ? 'text-wine' : ''}>{num(r.suggest)}</b>, num: true }]} />{x.enough > 0 && <p className="text-sm text-soft">{t('ro.rest', { n: num(x.enough) })}</p>}</>}</Ready></>
}
