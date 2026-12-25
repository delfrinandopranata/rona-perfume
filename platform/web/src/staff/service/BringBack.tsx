import { useState } from 'react'
import { ApiError, staff, useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, Select, problem } from '../../ui/index.tsx'
import { may, near, useMe } from '../me.ts'
import { Dyed, Row2, To, skuName, useChoices, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

/** Goods brought back to this store, whichever store sold them. The receipt number is the way in, because the order itself may belong to another store. */
export function BringBack({ done }: { done: () => void }) {
  useLang(); const me = useMe(), [open, set] = useState(false)
  if (!may(me, 'rma.open') || !may(me, 'rma.receive')) return null
  return <><Button onClick={() => set(true)}>{t('bb.go')}</Button><Dialog open={open} onClose={() => set(false)} title={t('bb.go')}><Steps done={done} close={() => set(false)} /></Dialog></>
}
function Steps({ done, close }: { done: () => void; close: () => void }) {
  const [sale, setSale] = useState<Row | null>(null), [miss, setMiss] = useState(''), [busy, setBusy] = useState(false), [took, setTook] = useState(false)
  const find = async (number: string) => { setBusy(true); setMiss(''); try { setSale(await staff.view('bringback', { number })) } catch (e) { setMiss(problem(e instanceof ApiError ? e : new ApiError('UNAVAILABLE'))) } setBusy(false) }
  if (!sale) return <><p className="text-sm">{t('bb.what')}</p><ScanBox raw busy={busy} label={t('bb.number')} onCode={find} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}</>
  if (took) return <><Notice tone="good" title={t('bb.done')}><Refund sale={sale} /></Notice><Row2><Button onClick={close}>{t('close')}</Button><Button look="plain" onClick={() => { setTook(false); setSale(null) }}>{t('bb.next')}</Button></Row2></>
  return <Take key={sale.number} sale={sale} back={() => setSale(null)} done={() => { setTook(true); done() }} />
}
function Refund({ sale }: { sale: Row }) {
  const me = useMe()
  return near(me, sale.location, 'cashier', 'manager') ? <>{t('bb.refund.here')} <To href={'/staff/orders/' + sale.order}>{sale.number}</To></> : <>{t('bb.refund', { store: sale.store })}</>
}
/** Opens the return and receives the goods. If the second half fails, the return that was opened is used again. */
function Take({ sale, back, done }: { sale: Row; back: () => void; done: () => void }) {
  const me = useMe(), pick = useChoices(), places = pick.location.filter(l => may(me, 'rma.receive', l.value)), [here, setPlace] = usePlace(places), lines = sale.lines as Row[], open = useDo(), take = useDo(done)
  // A return the customer asked for earlier is received as it was asked. Anything else is opened here.
  const choices = lines.flatMap(l => [...(l.waiting as Row[]).map(w => ({ id: w.id as string, line: l, asked: w.id as string, n: w.qty as number })), ...(l.left > 0 ? [{ id: l.id as string, line: l, asked: '', n: l.left as number }] : [])])
  const [on, setOn] = useState(choices.length === 1 ? choices[0].id : ''), [made, setMade] = useState<Record<string, string>>({}), [qty, setQty] = useState('1'), [lot, setLot] = useState(''), [seal, setSeal] = useState(''), [reason, setReason] = useState('')
  const c = choices.find(x => x.id === on), n = !c ? 0 : c.asked ? c.n : /^\d+$/.test(qty) ? +qty : 0, lots = c ? (c.line.lots as Row[]).filter(l => l.qty >= Math.max(1, n)) : [], from = lots.find(l => l.lot === lot)?.lot ?? '', form = JSON.stringify([on, n, reason.trim(), seal]), ready = c && here && n > 0 && n <= c.n && from && seal && (c.asked || reason.trim()), busy = open.busy || take.busy, error = open.error ?? take.error
  const send = async () => {
    let id = c!.asked || made[form]
    if (!id) { const r = await open.run('rma.open', { order: sale.order, line: c!.line.id, qty: n, reason: reason.trim(), seal }); if (!r) return; id = r.id; setMade({ ...made, [form]: id }) }
    await take.run('rma.receive', { id, lot: from, location: here, seal })
  }
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); if (ready && !busy) send() }}><p className="text-sm text-soft">{t('bb.sold', { number: sale.number, day: date(sale.day), store: sale.store })}</p>
    <fieldset className="grid gap-2"><legend className="pb-2 text-sm font-bold">{t('bb.which')}</legend>{choices.map(x => <label key={x.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-line bg-surface px-3 has-checked:border-wine has-checked:bg-wash"><input type="radio" name="bb" className="size-5 shrink-0 accent-wine" checked={on === x.id} onChange={() => { setOn(x.id); setQty('1'); setLot('') }} /><span className="grid min-w-0 flex-1"><Dyed field={x.line.field}><b>{skuName(x.line)}</b></Dyed><span className="text-sm text-soft">{t(x.asked ? 'bb.asked' : 'bb.left', { n: num(x.n) })}</span></span></label>)}</fieldset>
    {c && <>{!c.asked && c.n > 1 && <Field label={t('f.units')} error={n > c.n ? t('bb.left', { n: num(c.n) }) : undefined}><Input inputMode="numeric" autoComplete="off" value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>}
      <Field label={t('f.lot')} hint={t('rt.receive.what')}><Select value={from} onChange={e => setLot(e.target.value)}><option value="">{t('choose')}</option>{lots.map(l => <option key={l.lot} value={l.lot}>{l.code}</option>)}</Select></Field>
      <Field label={t('f.seal')}><Select value={seal} onChange={e => setSeal(e.target.value)}><option value="">{t('choose')}</option>{['sealed', 'opened', 'unknown'].map(s => <option key={s} value={s}>{t('v.seal.' + s)}</option>)}</Select></Field>
      {!c.asked && <Field label={t('reason')}><Input maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></Field>}
      {places.length > 1 && <Field label={t('f.location')}><Select value={here} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>}</>}
    <Notice><Refund sale={sale} /></Notice>{error && <Notice tone="bad">{problem(error)}</Notice>}
    <Row2><Button type="submit" busy={busy} disabled={!ready}>{t('rt.receive')}</Button><Button look="quiet" onClick={back}>{t('bb.other')}</Button></Row2></form>
}
