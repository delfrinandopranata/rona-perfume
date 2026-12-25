import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Away } from '../office/parts.tsx'
import { Facts, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Dyed, Parts, Row2, To, one, partOf, ref, useChoices, volume, whole, why } from '../parts/index.tsx'

const leaves: Record<string, string[]> = { available: ['quarantine', 'damaged', 'disposed', 'supplier_return'], quarantine: ['damaged', 'disposed', 'supplier_return'], damaged: ['quarantine', 'disposed', 'supplier_return'], exception: ['quarantine', 'damaged', 'disposed'], recall: ['disposed', 'supplier_return'] }
export default function Lot({ params }: { params: Params }) {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('lot', { id: params.id }), pick = useChoices(), base = '/staff/lots/' + params.id, reads = (k: string) => me.kinds.some(x => x.kind === k)
  return <Ready of={d}>{x => { const file = x.ownership === 'own' ? 'lotfile' : 'authenticity', live = (x.stock as Row[]).filter(s => !['sold', 'consumed', 'disposed', 'supplier_return'].includes(s.bucket)), gone = (x.stock as Row[]).filter(s => !live.includes(s)); return <Page title={x.code} lead={<><Dyed field={x.field}><To href={'/staff/variants/' + x.sku}>{x.name} {volume(x.volume_ul)}</To></Dyed> · {t('v.ownership.' + x.ownership)}</>} action={<Row2><State of={x.state} />
    {['quarantine', 'held'].includes(x.state) && <><Act op="lot.release" label={t('lot.release')} look="primary" shapes={why} fixed={{ id: x.id }} about={t('lot.release.what', { file: t('kind.' + file) })} done={d.reload} /><Act op="lot.reject" label={t('lot.reject')} look="plain" shapes={why} fixed={{ id: x.id }} warn={t('lot.reject.what')} done={d.reload} /></>}
    {['quarantine', 'released'].includes(x.state) && <Act op="lot.hold" label={t('lot.hold')} look="plain" shapes={why} fixed={{ id: x.id }} warn={t('lot.hold.what')} done={d.reload} />}
    {x.state !== 'recalled' && <Act op="recall.open" label={t('rcl.open')} look="plain" shapes={why} fixed={{ lot: x.id }} warn={t('rcl.open.what')} done={r => me.grants.some(g => ['safety', 'owner', 'manager'].includes(g.role)) ? go('/staff/recalls/' + r.id) : d.reload()} />}</Row2>}>
    <Parts base={base} on={part} label={x.code} items={[{ id: '', label: t('lot.where') }, ...(x.deep ? [{ id: 'trace', label: t('lot.trace') }] : []), ...(reads(file) ? [{ id: 'file', label: t('kind.' + file) }] : [])]} />
    {part === '' && <>{x.state === 'quarantine' && <Notice tone="warn">{t('lot.waiting', { file: t('kind.' + file) })}</Notice>}{x.state === 'recalled' && <Notice tone="bad">{t('lot.recalled')}</Notice>}
      <Facts items={[[t('f.received'), dateTime(x.received_at)], [t('f.expiry'), date(x.expiry)], ...('unit_cost' in x ? [[t('f.unit_cost'), money(x.unit_cost, me.currency)] as [string, string]] : [])]} />
      {live.length ? <Table caption={t('lot.where')} rows={live} id={r => r.location + r.bucket} cols={[{ at: 'lead', head: t('f.location'), cell: r => r.place }, { at: 'note', head: t('f.bucket'), cell: r => t('bucket.' + r.bucket) }, { at: 'side', head: t('f.units'), cell: r => <b>{num(r.qty)}</b>, num: true }, { at: 'end', head: '', cell: r => <Row2>
        {leaves[r.bucket] && <Act op="stock.move" size="sm" label={t('lot.move')} shapes={{ to: one(leaves[r.bucket].filter(b => b !== 'supplier_return' || x.ownership !== 'own')), qty: whole(1, false, r.qty), ...why }} fixed={{ lot: x.id, location: r.location, from: r.bucket }} about={t('lot.move.what', { n: num(r.qty), bucket: t('bucket.' + r.bucket), place: r.place })} done={d.reload} />}
        {r.bucket === 'available' && x.state === 'released' && pick.targets(r.location).length > 0 && <Act op="transfer.send" size="sm" label={t('tr.send')} shapes={{ to: ref(), qty: whole(1, false, r.qty) }} picks={{ to: pick.targets(r.location) }} fixed={{ lot: x.id, from: r.location }} about={t('tr.send.what')} done={d.reload} />}
        {r.bucket === 'available' && x.state === 'released' && ['bottle', 'partner'].includes(x.sku_kind) && <Act op="tester.open" size="sm" label={t('ts.open')} shapes={{ check_days: whole(7, false, 365) }} initial={{ check_days: 90 }} fixed={{ lot: x.id, location: r.location }} about={t('ts.open.what')} done={d.reload} />}</Row2> }]} /> : <p className="text-soft">{t('lot.none')}</p>}
      <Act op="count.submit" label={t('ct.submit')} shapes={{ location: ref(), counted: whole() }} picks={{ location: pick.location }} fixed={{ lot: x.id }} about={t('ct.what')} done={d.reload} />
      {gone.length > 0 && <Section title={t('lot.gone')}><Facts items={gone.map(s => [`${t('bucket.' + s.bucket)} · ${s.place}`, num(s.qty)])} /></Section>}</>}
    {part === 'trace' && x.deep && <><Section title={t('lot.contains')}><Links rows={x.contains} /></Section><Section title={t('lot.inside')}><Links rows={x.inside} /></Section>
      <Section title={t('nav.orders')}>{x.orders.length ? <Table caption={t('nav.orders')} rows={x.orders as Row[]} id={r => r.id + r.state} cols={[{ at: 'lead', head: t('f.number'), cell: r => <To href={'/staff/orders/' + r.id}>{r.number}</To> }, { at: 'side', head: t('f.units'), cell: r => num(r.qty), num: true }, { at: 'note', head: 'Status', cell: r => t('hold.' + r.state) }]} /> : <p className="text-soft">{t('none')}</p>}</Section>
      <Section title={t('lot.ledger')}><Away of={x} /><Table caption={t('lot.ledger')} rows={x.movements as Row[]} id={r => String(r.seq)} cols={[{ at: 'note', head: t('f.at'), cell: r => dateTime(r.at) }, { at: 'side', head: t('f.units'), cell: r => num(r.qty), num: true }, { at: 'fact', head: t('lot.from'), cell: r => r.from_bucket ? `${t('bucket.' + r.from_bucket)} · ${r.from_place}` : t('lot.outside') }, { at: 'fact', head: t('lot.to'), cell: r => `${t('bucket.' + r.to_bucket)} · ${r.to_place}` }, { at: 'note', head: t('reason'), cell: r => r.reason }]} /></Section></>}
    {part === 'file' && reads(file) && <><Notice>{t(file === 'lotfile' ? 'dv.lotfile' : 'pt.auth')}</Notice><Records key={file} kind={file} subject={x.id} /></>}
  </Page> }}</Ready>
}
const Links = ({ rows }: { rows: Row[] }) => rows.length ? <Table caption={t('lot.trace')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <To href={'/staff/lots/' + r.id}>{r.code}</To> }, { at: 'side', head: t('f.units'), cell: r => num(r.units), num: true }, { at: 'note', head: 'Status', cell: r => <State of={r.state} /> }]} /> : <p className="text-soft">{t('none')}</p>
