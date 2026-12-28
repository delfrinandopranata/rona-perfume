import { useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go, useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Away, say, useGrown } from '../office/parts.tsx'
import { Button, Dialog, Facts, Field, Input, More, Notice, Outcome, Page, Ready, Section, State, Table, fieldName, thumb } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { show } from '../../ui/form.tsx'
import { useMe } from '../me.ts'
import { tooLate } from './Lots.tsx'
import { Act, Dyed, Parts, Row2, To, dayOf, one, partOf, ref, text, useChoices, volume, whole, why } from '../parts/index.tsx'

const leaves: Record<string, string[]> = { available: ['quarantine', 'damaged', 'disposed', 'supplier_return'], quarantine: ['available', 'damaged', 'disposed', 'supplier_return'], damaged: ['quarantine', 'disposed', 'supplier_return'], exception: ['available', 'quarantine', 'damaged', 'disposed'], recall: ['disposed', 'supplier_return'] }
export default function Lot({ params }: { params: Params }) {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useGrown('lot', { id: params.id }, 'orders'), pick = useChoices(), base = '/staff/lots/' + params.id, reads = (k: string) => me.kinds.some(x => x.kind === k)
  return <Ready of={d}>{x => { const file = x.ownership === 'own' ? 'lotfile' : 'authenticity', live = (x.stock as Row[]).filter(s => !['sold', 'consumed', 'disposed', 'supplier_return'].includes(s.bucket)), gone = (x.stock as Row[]).filter(s => !live.includes(s)); return <Page title={x.code} lead={<><Dyed field={x.field}><To href={'/staff/variants/' + x.sku}>{x.name} {volume(x.volume_ul)}</To></Dyed> · {t('v.ownership.' + x.ownership)}</>} action={<Row2><State of={x.state} />
    {x.state !== 'recalled' && <Act op="recall.open" label={t('rcl.open')} look="plain" shapes={why} fixed={{ lot: x.id }} warn={t('rcl.open.what')} done={r => me.grants.some(g => ['safety', 'owner', 'manager'].includes(g.role)) ? go('/staff/recalls/' + r.id) : d.reload()} />}</Row2>}>
    <Parts base={base} on={part} label={x.code} items={[{ id: '', label: t('lot.where') }, ...(x.deep ? [{ id: 'trace', label: t('lot.trace') }] : []), ...(reads(file) ? [{ id: 'file', label: t('kind.' + file) }] : [])]} />
    {part === '' && <><Decision x={x} file={file} reads={reads(file)} base={base} done={d.reload} />{x.state === 'recalled' && <Notice tone="bad">{t('lot.recalled')}</Notice>}{x.state === 'released' && tooLate(x) && live.some(s => s.bucket === 'available') && <Notice tone="warn">{t('lot.late')}</Notice>}
      <Facts items={[[t('f.received'), dateTime(x.received_at)], [t('f.expiry'), date(x.expiry)], ...('unit_cost' in x ? [[t('f.unit_cost'), money(x.unit_cost, me.currency)] as [string, string]] : [])]} />
      {live.length ? <Table caption={t('lot.where')} rows={live} id={r => r.location + r.bucket} cols={[{ at: 'lead', head: t('f.location'), cell: r => r.place }, { at: 'note', head: t('f.bucket'), cell: r => t(r.bucket === 'available' && tooLate(x) ? 'bucket.late' : 'bucket.' + r.bucket) }, { at: 'side', head: t('f.units'), cell: r => <b>{num(r.qty)}</b>, num: true }, { at: 'end', head: '', cell: r => <Row2>
        {leaves[r.bucket] && <Act op="stock.move" size="sm" label={t('lot.move')} shapes={{ to: one(leaves[r.bucket].filter(b => (b !== 'supplier_return' || x.ownership !== 'own') && (b !== 'available' || x.state === 'released'))), qty: whole(1, false, r.qty), ...why }} fixed={{ lot: x.id, location: r.location, from: r.bucket }} about={<>{t('lot.move.what', { n: num(r.qty), bucket: t('bucket.' + r.bucket), place: r.place })}{r.bucket === 'exception' && x.state === 'released' && ' ' + t('lot.found')}{r.bucket === 'quarantine' && x.state === 'released' && ' ' + t('lot.fine')}</>} done={d.reload} />}
        {r.bucket === 'available' && x.state === 'released' && pick.targets(r.location).length > 0 && <Act op="transfer.send" size="sm" label={t('tr.send')} shapes={{ to: ref(), qty: whole(1, false, r.qty) }} picks={{ to: pick.targets(r.location) }} fixed={{ lot: x.id, from: r.location }} about={t('tr.send.what')} done={d.reload} />}
        {r.bucket === 'available' && x.state === 'released' && ['bottle', 'partner'].includes(x.sku_kind) && <Act op="tester.open" size="sm" label={t('ts.open')} shapes={{ check_days: whole(7, false, 365) }} initial={{ check_days: 90 }} fixed={{ lot: x.id, location: r.location }} about={t('ts.open.what')} done={d.reload} />}
        {x.sku_kind === 'kit' && r.bucket === (x.state === 'released' ? 'available' : 'quarantine') && ['quarantine', 'held', 'released'].includes(x.state) && <Act op="kit.split" size="sm" label={t('ds.split')} shapes={{ units: whole(1, false, r.qty), ...why }} fixed={{ lot: x.id, location: r.location }} about={t('ds.split.what')} done={d.reload} />}</Row2> }]} /> : <p className="text-soft">{t('lot.none')}</p>}
      <Row2>{x.state === 'released' && <Act op="count.submit" size="sm" label={t('ct.submit')} shapes={{ location: ref(), counted: whole() }} picks={{ location: pick.location }} fixed={{ lot: x.id }} about={t('ct.what')} done={d.reload} />}
        {['quarantine', 'held', 'released'].includes(x.state) && <Act op="lot.correct" size="sm" label={t('lot.fix')} shapes={{ code: text(64), expiry: dayOf(!x.expiry), ...why }} initial={{ code: x.code, ...(x.expiry ? { expiry: new Date(x.expiry).toISOString().slice(0, 10) } : {}) }} fixed={{ id: x.id }} about={t(x.state === 'quarantine' ? 'lot.fix.now' : 'lot.fix.ask')} done={d.reload} />}
        {'unit_cost' in x && x.ownership !== 'consignment' && !x.po && <Act op="lot.cost" size="sm" label={t('lot.cost')} shapes={{ unit_cost: whole(), ...why }} initial={{ unit_cost: x.unit_cost }} fixed={{ id: x.id }} about={t('lot.cost.what')} done={d.reload} />}</Row2>
      {gone.length > 0 && <Section title={t('lot.gone')}><Facts items={gone.map(s => [`${t('bucket.' + s.bucket)} · ${s.place}`, num(s.qty)])} /></Section>}</>}
    {part === 'trace' && x.deep && <><Section title={t('lot.contains')}><Links rows={x.contains} /></Section><Section title={t('lot.inside')}><Links rows={x.inside} /></Section>
      <Section title={t('nav.orders')}>{x.orders.length ? <><Table whole caption={t('nav.orders')} rows={x.orders as Row[]} id={r => r.id + r.state} cols={[{ at: 'lead', head: t('f.number'), cell: r => <To href={'/staff/orders/' + r.id}>{r.number}</To> }, { at: 'side', head: t('f.units'), cell: r => num(r.qty), num: true }, { at: 'note', head: 'Status', cell: r => t('hold.' + r.state) }]} /><More of={d.long} /></> : <p className="text-soft">{t('none')}</p>}</Section>
      <Section title={t('lot.ledger')}><Away of={x} /><Table whole caption={t('lot.ledger')} rows={x.movements as Row[]} id={r => String(r.seq)} cols={[{ at: 'note', head: t('f.at'), cell: r => dateTime(r.at) }, { at: 'side', head: t('f.units'), cell: r => num(r.qty), num: true }, { at: 'fact', head: t('lot.from'), cell: r => r.from_bucket ? `${t('bucket.' + r.from_bucket)} · ${r.from_place}` : t('lot.outside') }, { at: 'fact', head: t('lot.to'), cell: r => `${t('bucket.' + r.to_bucket)} · ${r.to_place}` }, { at: 'note', head: t('reason'), cell: r => r.reason }]} /><More of={d.list('movements', 'moved')} /></Section></>}
    {part === 'file' && reads(file) && <><Notice>{t(file === 'lotfile' ? 'dv.lotfile' : 'pt.auth')}</Notice><Records key={file} kind={file} subject={x.id} /></>}
  </Page> }}</Ready>
}
/** What stands between this lot and the shelf, and the one step that is next. */
function Decision({ x, file, reads, base, done }: { x: Row; file: string; reads: boolean; base: string; done: () => void }) {
  const me = useMe(), wait = ['quarantine', 'held'].includes(x.state)
  const stop = <>{wait && <Act op="lot.reject" label={t('lot.reject')} look="plain" shapes={why} fixed={{ id: x.id }} warn={t('lot.reject.what')} done={done} />}{['quarantine', 'released'].includes(x.state) && <Act op="lot.hold" label={t('lot.hold')} look="plain" shapes={why} fixed={{ id: x.id }} warn={t('lot.hold.what')} done={done} />}</>
  if (!wait) return ['lot.hold', 'lot.reject'].some(op => me.can.includes(op)) && x.state === 'released' ? <Row2>{stop}</Row2> : null
  return reads ? <Filed x={x} file={file} base={base} done={done} stop={stop} /> : <><Notice tone="warn">{t('lot.waiting', { file: t('kind.' + file) })}</Notice><Row2><Release x={x} file={file} done={done} />{stop}</Row2></>
}
const Release = ({ x, file, done }: { x: Row; file: string; done: () => void }) => <Act op="lot.release" label={t('lot.release')} look="primary" shapes={why} fixed={{ id: x.id }} about={t('lot.release.what', { file: t('kind.' + file) })} done={done} />
function Filed({ x, file, base, done, stop }: { x: Row; file: string; base: string; done: () => void; stop: ReactNode }) {
  const me = useMe(), d = useView('docs', { kind: file, subject: x.id }), name = t('kind.' + file)
  return <Ready of={d}>{y => { const all = y.items as Row[], ok = all.find(r => r.state === 'approved'), up = all.find(r => r.state === 'review'), mine = up?.next.includes('approved') && me.can.includes('lot.release')
    return <><Notice tone={ok || mine ? 'plain' : 'warn'} title={t(ok ? 'lot.next.ok' : mine ? 'lot.next.mine' : up ? 'lot.next.review' : all.length ? 'lot.next.draft' : 'lot.next.none', { file: name })} action={!ok && !mine ? <Button asChild look="plain" size="sm"><Link href={base + '?part=file'}>{t('open')}<span className="sr-only">: {name}</span></Link></Button> : undefined}>{t('lot.release.what', { file: name })}</Notice>
      <Row2>{ok ? <Release x={x} file={file} done={done} /> : mine && <Both x={x} doc={up!} name={name} done={() => { d.reload(); done() }} />}{stop}</Row2></> }}</Ready>
}
/** Whoever may approve the file and release the lot reads the file here and does both with one reason. The two stay separate records. */
function Both({ x, doc, name, done }: { x: Row; doc: Row; name: string; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), [reason, setReason] = useState(''), move = useDo(), free = useDo(() => { set(false); say(t('saved')); done() })
  const send = async () => { if (!move.result && !await move.run('doc.move', { id: doc.id, rev: doc.rev, to: 'approved', reason })) return; await free.run('lot.release', { id: x.id, reason }) }
  return <><Button onClick={() => set(true)}>{t('lot.both')}</Button><Dialog open={open} onClose={() => { set(false); if (move.result) done() }} title={t('lot.both')}><form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (reason.trim()) send() }}><h3 className="font-bold">{name}</h3><Facts items={Object.entries(doc.data as Row).map(([k, v]) => [fieldName(k), show(k, v, {}, me.currency)])} /><Field label={t('reason')}><Input autoFocus maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></Field>{free.error && move.result && <Notice tone="warn">{t('lot.half', { file: name })}</Notice>}<Outcome of={{ error: move.error ?? free.error, result: null }} /><Button type="submit" className={thumb} busy={move.busy || free.busy} need={[!reason.trim() && t('reason')]}>{t('lot.both')}</Button></form></Dialog></>
}
const Links = ({ rows }: { rows: Row[] }) => rows.length ? <Table caption={t('lot.trace')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <To href={'/staff/lots/' + r.id}>{r.code}</To> }, { at: 'side', head: t('f.units'), cell: r => num(r.units), num: true }, { at: 'note', head: 'Status', cell: r => <State of={r.state} /> }]} /> : <p className="text-soft">{t('none')}</p>
