import { useRef, useState } from 'react'
import { ApiError, staff, useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Dialog, Field, Input, Notice, Select, problem } from '../../ui/index.tsx'
import { may, near, useMe } from '../me.ts'
import { Chips, Dyed, Row2, To, skuName, useChoices, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

/** Goods brought back to this store, whichever store sold them. The receipt number is the way in, because the order itself may belong to another store. */
export function BringBack({ done, start }: { done: () => void; start?: boolean }) {
  useLang(); const me = useMe(), [open, set] = useState(!!start)
  if (!may(me, 'rma.open') || !may(me, 'rma.receive')) return null
  return <><Button onClick={() => set(true)}>{t('bb.go')}</Button><Dialog open={open} onClose={() => set(false)} title={t('bb.go')}><Steps done={done} close={() => set(false)} /></Dialog></>
}
function Steps({ done, close }: { done: () => void; close: () => void }) {
  const [sale, setSale] = useState<Row | null>(null), [miss, setMiss] = useState(''), [busy, setBusy] = useState(false), [took, setTook] = useState(''), [rest, setRest] = useState(false)
  const find = async (number: string) => { setBusy(true); setMiss(''); try { setSale(await staff.view('bringback', { number })) } catch (e) { setMiss(problem(e instanceof ApiError ? e : new ApiError('UNAVAILABLE'))) } setBusy(false) }
  if (!sale) return <><p className="text-sm">{t('bb.what')}</p><ScanBox raw does={t('scan.find')} busy={busy} label={t('bb.number')} onCode={find} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}</>
  if (took) return <><Notice tone="good" title={t('bb.done')}><Refund sale={sale} /></Notice><Wish sale={sale} /><Next sale={sale} rma={took} /><Row2>{rest && <Button look="plain" onClick={() => { setTook(''); setSale(null); find(sale.number) }}>{t('bb.same')}</Button>}<Button look="plain" onClick={() => { setTook(''); setSale(null) }}>{t(rest ? 'bb.other' : 'bb.next')}</Button><Button look="quiet" onClick={close}>{t('close')}</Button></Row2></>
  return <Take key={sale.number} sale={sale} back={() => setSale(null)} done={(id, more) => { setTook(id); setRest(more); done() }} />
}
function Refund({ sale }: { sale: Row }) {
  const me = useMe()
  return near(me, sale.location, 'cashier', 'manager') ? <>{t('bb.refund.here')} <To href={'/staff/orders/' + sale.order}>{sale.number}</To></> : <>{t('bb.refund', { store: sale.store })}</>
}
/** What the customer asked for in the shop, before they came. */
function Wish({ sale }: { sale: Row }) {
  const w = sale.wish; return w ? <Notice title={t('bb.wish')}>{w.of}. {w.want === 'money' || w.want === 'other' ? t('ca.want.' + w.want) : t('ca.want.this', { x: w.want })}</Notice> : null
}
/** What the customer usually wants next: the money or another bottle. What they asked for comes first. */
function Next({ sale, rma }: { sale: Row; rma: string }) {
  const me = useMe(), pays = may(me, 'refund.request', sale.location), sells = me.can.includes('pos.sale'), swap = sells && !!sale.wish && sale.wish.want !== 'money'
  const refund = pays && <Button key="refund" asChild look={swap ? 'plain' : 'primary'}><Link href={`/staff/orders/${sale.order}?do=refund&rma=${rma}`}>{t('rf.ask')}</Link></Button>
  const sell = sells && <Button key="sell" asChild look={pays && !swap ? 'plain' : 'primary'}><Link href={'/staff/till?exchange=' + rma + (sale.wish?.scan ? '&scan=' + encodeURIComponent(sale.wish.scan) : '')}>{t('rt.exchange')}</Link></Button>
  return pays || sells ? <div className="grid gap-2 sm:grid-cols-2">{swap ? [sell, refund] : [refund, sell]}</div> : null
}
/** Opens the return and receives the goods. If the second half fails, the return that was opened is used again. */
function Take({ sale, back, done }: { sale: Row; back: () => void; done: (rma: string, more: boolean) => void }) {
  const me = useMe(), pick = useChoices(), places = pick.location.filter(l => may(me, 'rma.receive', l.value)), [here, setPlace] = usePlace(places), lines = sale.lines as Row[], open = useDo(), last = useRef(''), take = useDo(() => done(last.current, choices.reduce((a, x) => a + x.n, 0) > n))
  // A return the customer asked for earlier is received as it was asked. Anything else is opened here.
  const choices = lines.flatMap(l => [...(l.waiting as Row[]).map(w => ({ id: w.id as string, line: l, asked: w.id as string, n: w.qty as number })), ...(l.left > 0 ? [{ id: l.id as string, line: l, asked: '', n: l.left as number }] : [])])
  const [on, setOn] = useState(choices.length === 1 ? choices[0].id : ''), [made, setMade] = useState<Record<string, string>>({}), [qty, setQty] = useState(choices.length === 1 && choices[0].asked ? String(choices[0].n) : '1'), [lot, setLot] = useState(''), [seal, setSeal] = useState(''), [preset, setPreset] = useState(''), [words, setWords] = useState(''), reason = preset === 'else' ? words : preset && t('why.' + preset)
  const c = choices.find(x => x.id === on), n = c && /^\d+$/.test(qty) ? +qty : 0, lots = c ? c.line.lots as Row[] : [], at = lots.find(l => l.lot === lot), from = at?.lot ?? '', over = !!at && n > at.qty, form = JSON.stringify([on, n, reason.trim(), seal]), ready = c && here && n > 0 && n <= c.n && from && !over && seal && (c.asked || reason.trim()), busy = open.busy || take.busy, error = open.error ?? take.error
  const send = async () => {
    let id = c!.asked || made[form]
    if (!id) { const r = await open.run('rma.open', { order: sale.order, line: c!.line.id, qty: n, reason: reason.trim(), seal }); if (!r) return; id = r.id; setMade({ ...made, [form]: id }) }
    last.current = id!; await take.run('rma.receive', { id, lot: from, location: here, seal, ...(n < (c!.asked ? c!.n : n) ? { qty: n } : {}) })
  }
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); if (ready && !busy) send() }}><p className="text-sm text-soft">{t('bb.sold', { number: sale.number, day: date(sale.day), store: sale.store })}</p><Wish sale={sale} />
    <fieldset className="grid gap-2"><legend className="pb-2 text-sm font-bold">{t('bb.which')}</legend>{choices.map(x => <label key={x.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-line bg-surface px-3 has-checked:border-wine has-checked:bg-wash"><input type="radio" name="bb" className="size-5 shrink-0 accent-wine" checked={on === x.id} onChange={() => { setOn(x.id); setQty(x.asked ? String(x.n) : '1'); setLot('') }} /><span className="grid min-w-0 flex-1"><Dyed field={x.line.field}><b>{skuName(x.line)}</b></Dyed><span className="text-sm text-soft">{t(x.asked ? 'bb.asked' : 'bb.left', { n: num(x.n) })}</span></span></label>)}</fieldset>
    {c && <>{c.n > 1 && <Field label={t('f.units')} hint={c.asked ? t('rt.part') : undefined} error={n > c.n ? t('bb.left', { n: num(c.n) }) : over ? t('bb.over', { n: num(at!.qty), lot: at!.code }) : undefined}><Input inputMode="numeric" autoComplete="off" value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, '').slice(0, 3))} /></Field>}
      <Chips name="lot" label={t('f.lot')} hint={t('rt.receive.what')} value={from} onChange={setLot} of={lots.map(l => ({ value: l.lot, label: l.code }))} />
      <Chips name="seal" label={t('f.seal')} value={seal} onChange={setSeal} of={['sealed', 'opened', 'unknown'].map(s => ({ value: s, label: t('v.seal.' + s) }))} />
      {!c.asked && <><Chips name="why" label={t('reason')} value={preset} onChange={setPreset} of={['mind', 'damaged', 'wrong', 'reaction', 'else'].map(k => ({ value: k, label: t('why.' + k) }))} />{preset === 'else' && <Field label={t('why.other')}><Input autoFocus maxLength={200} value={words} onChange={e => setWords(e.target.value)} /></Field>}</>}
      {places.length > 1 && <Field label={t('f.location')}><Select value={here} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>}</>}
    {!near(me, sale.location, 'cashier', 'manager') && <Notice><Refund sale={sale} /></Notice>}{error && <Notice tone="bad">{problem(error)}</Notice>}
    <Row2><Button type="submit" className="pointer-coarse:flex-1" busy={busy} disabled={!ready}>{t('rt.receive')}</Button><Button look="quiet" onClick={back}>{t('bb.other')}</Button></Row2></form>
}
