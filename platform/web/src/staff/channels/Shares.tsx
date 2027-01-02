// Many stock shares of one shop together, and the numbers that a person has typed into the seller centre.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Check, Dialog, Field, Input, Notice, Outcome, Ready, Select, thumb } from '../../ui/index.tsx'
import { csv, download, say } from '../office/parts.tsx'
import { may, useMe } from '../me.ts'
import { skuName } from '../parts/index.tsx'
import { shopName } from './parts.tsx'

const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)
/** The server takes this many products at a time. */
const step = 300
export function Shares({ rows, done }: { rows: Row[]; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), pools = new Map<string, Row[]>(); for (const r of rows) if (!['paused', 'disabled'].includes(r.mode) && !r.stopped && may(me, 'allocation.load', r.location)) pools.set(r.pool + ' ' + r.location, [...pools.get(r.pool + ' ' + r.location) ?? [], r])
  return pools.size ? <><Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('sq.go')}</Button><Dialog open={open} onClose={() => set(false)} title={t('sq.go')}>{open && <Pools pools={[...pools.values()]} done={() => { set(false); done() }} />}</Dialog></> : null
}
/** Shares that were lowered because stock went down and that can grow again, with the old number filled in. */
export function Back({ rows, shares, done }: { rows: Row[]; shares: Row[]; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), low = shares.filter(a => a.back && may(me, 'allocation.load', a.location) && rows.some(r => r.pool === a.slice)), pools = [...new Set(low.map(a => a.slice as string))].map(s => rows.filter(r => r.pool === s))
  const shut = () => { set(false); done() }
  return low.length ? <><Notice tone="warn" title={t('sq.back', { n: num(low.length) })}><p>{t('sq.back.lead')}</p><Button size="sm" className="mt-2" onClick={() => set(true)}>{t('sq.back.go')}</Button></Notice><Dialog open={open} onClose={() => set(false)} title={t('sq.back.go')}>{open && <Pools back pools={pools} done={shut} />}</Dialog></> : null
}
function Pools({ pools, back, done }: { pools: Row[][]; back?: boolean; done: () => void }) {
  const [at, set] = useState(pools.length === 1 ? '0' : ''), one = pools[Number(at || -1)]?.[0]
  return <div className="grid gap-4">{pools.length > 1 && <Field label={t('ch.shop')}><Select value={at} onChange={e => set(e.target.value)}><option value="">{t('choose')}</option>{pools.map((p, i) => <option key={i} value={i}>{p.map(shopName).join(' + ')}</option>)}</Select></Field>}{one && <Load key={at} back={back} slice={one.pool} location={one.location} done={done} />}</div>
}
function Load({ slice, location, back, done }: { slice: string; location: string; back?: boolean; done: () => void }) {
  const d = useView('shares', { slice, at: location }), act = useDo(), [typed, type] = useState<Record<string, string>>({}), [cap, setCap] = useState(''), [reason, setReason] = useState(back ? t('sq.back.reason') : '')
  const items = ((d.data?.items ?? []) as Row[]).filter(r => !back || r.was > r.target && r.most > r.target), asked = (r: Row) => typed[r.sku] ?? String(back ? Math.min(r.was, r.most) : r.target)
  // A number that stays low here is a choice, so it is saved too and nobody is asked about it again.
  const changed = items.filter(r => asked(r) !== '' && (back || Number(asked(r)) !== r.target)), over = changed.filter(r => Number(asked(r)) > r.most && Number(asked(r)) >= r.confirmed)
  const save = async () => { for (let i = 0; i < changed.length; i += step) if (!await act.run('allocation.load', { slice, location, reason: reason.trim(), rows: changed.slice(i, i + step).map(r => ({ sku: r.sku, target: Number(asked(r)) })) })) { d.reload(); return } say(t('sq.saved', { n: num(changed.length) })); done() }
  return <Ready of={d} empty={() => !items.length && t(back ? 'sq.back.none' : 'sq.none')}>{() => <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); save() }}><p className="text-sm text-soft">{t(back ? 'sq.back.what' : 'sq.what')}</p>
    {!back && <><div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3"><Field label={t('sq.cap')}><Input inputMode="numeric" autoComplete="off" value={cap} onChange={e => setCap(digits(e.target.value))} /></Field><Button look="plain" disabled={cap === ''} onClick={() => type(Object.fromEntries(items.map(r => [r.sku, String(Math.min(r.most, Number(cap)))])))}>{t('sq.fill')}</Button></div><p className="text-sm text-soft">{t('sq.cap.what')}</p></>}
    <ul className="grid">{items.map(r => { const bad = over.includes(r); return <li key={r.sku} className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3 border-t border-line py-2"><span className="min-w-0"><b>{skuName(r)}</b><span className="block text-sm text-soft">{t('sq.most', { n: num(r.most), now: num(r.target) })}{back && ` · ${t('sq.was', { n: num(r.was) })}`}</span></span><Input aria-label={`${t('ch.wanted')}: ${skuName(r)}`} aria-invalid={bad || undefined} inputMode="numeric" autoComplete="off" value={asked(r)} onChange={e => type(x => ({ ...x, [r.sku]: digits(e.target.value) }))} /></li> })}</ul>
    {over.length > 0 && <Notice tone="bad">{t('sq.over', { list: over.slice(0, 5).map(skuName).join(', ') })}</Notice>}<Field label={t('reason')}><Input value={reason} maxLength={300} onChange={e => setReason(e.target.value)} /></Field>
    {act.error && <Outcome of={act} />}<Button type="submit" busy={act.busy} className={thumb} need={[(!changed.length || over.length > 0) && t('ch.wanted'), !reason.trim() && t('reason')]}>{t('sq.save', { n: num(changed.length) })}</Button></form>}</Ready>
}
/** Shops on files show a number only after somebody typed it there. Nothing is ticked beforehand, because each tick says that the shop was looked at. */
export function Typed({ rows, listings, done }: { rows: Row[]; listings: Row[]; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), mine = me.can.includes('outbox.confirm') ? rows : []
  return mine.length > 1 ? <><Notice title={t('sq.typed', { n: num(mine.length) })} action={<Button size="sm" onClick={() => set(true)}>{t('sq.typed.go')}</Button>} /><Dialog open={open} onClose={() => { set(false); done() }} title={t('sq.typed.go')}>{open && <Seen first={mine} listings={listings} close={() => { set(false); done() }} />}</Dialog></> : null
}
function Seen({ first, listings, close }: { first: Row[]; listings: Row[]; close: () => void }) {
  const act = useDo(), [saved, setSaved] = useState<Set<string>>(new Set()), [on, setOn] = useState<Set<string>>(new Set()), [proof, setProof] = useState(''), [busy, setBusy] = useState(false)
  // The list stays as it was opened, so nothing moves under the finger while it is saved.
  const [list] = useState(() => { const names = new Map(listings.map(l => [l.connection + ' ' + l.item + ' ' + l.variation, l])); return first.map(b => { const p = JSON.parse(b.payload) as Row, l = names.get(b.connection + ' ' + p.item + ' ' + p.variation); return { id: b.id as string, shop: b.shop as string, item: p.item as string, variation: (p.variation ?? '') as string, qty: p.qty as number, name: (l?.own ? `${l.own} · ${l.code}` : l?.title || p.item) as string } }) })
  const left = list.filter(r => !saved.has(r.id)), chosen = left.filter(r => on.has(r.id)), flip = (id: string) => setOn(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const send = async () => { setBusy(true); const now = new Set(saved); for (const r of chosen) { if (!await act.run('outbox.confirm', { id: r.id, observed: r.qty, evidence: proof.trim() })) { setBusy(false); return } now.add(r.id); setSaved(new Set(now)) } setBusy(false); say(t('sq.typed.done', { n: num(now.size) })); close() }
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!busy) send() }}><p>{t('sq.typed.what')}</p><Button look="plain" className="justify-self-start" onClick={() => download('rona-stock.csv', csv(left.map(r => ({ [t('ch.shop')]: r.shop, [t('ch.itemid')]: r.item, [t('ch.variation')]: r.variation, [t('f.name')]: r.name, [t('ch.wanted')]: r.qty }))))}>{t('sq.file')}</Button>
    <fieldset disabled={busy} className="grid min-w-0"><legend className="sr-only">{t('ch.wanted')}</legend><div role="group" tabIndex={0} aria-label={t('ch.wanted')} className="max-h-72 overflow-y-auto rounded-md border border-line px-3">{left.map(r => <Check key={r.id} checked={on.has(r.id)} onChange={() => flip(r.id)} label={<><b>{num(r.qty)}</b> · {r.name}<span className="block text-soft">{r.shop} · {[r.item, r.variation].filter(Boolean).join(' / ')}</span></>} />)}</div></fieldset>
    <Field label={t('ch.proof')} hint={t('ch.proof.hint')}><Input value={proof} maxLength={200} onChange={e => setProof(e.target.value)} /></Field>{act.error && <Outcome of={act} />}
    <Button type="submit" busy={busy} className={thumb} need={[!chosen.length && t('ch.wanted'), !proof.trim() && t('ch.proof')]}>{t('sq.typed.save', { n: num(chosen.length) })}</Button></form>
}
