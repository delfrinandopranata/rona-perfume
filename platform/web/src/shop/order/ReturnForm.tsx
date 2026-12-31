import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { date, money } from '../../lib/format.ts'
import { Badge, Button, Field, Notice, Select, Textarea } from '../../ui/index.tsx'
import { Faults, Section, kindName } from '../parts.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { placeOf } from '../lib/catalogue.ts'
import type { Order, Refund } from '../lib/types.ts'

type Line = Order['lines'][number] & { n: number; kept: number }
const reasons = ['damaged', 'wrong', 'reaction', 'mind', 'other'] as const, seals = ['sealed', 'opened'] as const, wants = ['', 'money', 'other'] as const
/** Where the goods and the money are, as the store has booked them. */
function Moved({ of: o, tz }: { of: Pick<Order, 'returns' | 'refunds' | 'currency'>; tz: string }) {
  const paid = (x: Refund, i: number) => <p key={i} className="basis-full tabular-nums">{x.day ? s('bk_paid', { x: money(x.amount, o.currency), y: date(x.day) }) : s('bk_coming', { x: money(x.amount, o.currency) })}</p>, row = 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-2'
  return o.returns.length || o.refunds.length ? <ul className="grid max-w-2xl gap-3" data-moved>{o.returns.map((r, i) => <li key={i} className={row}><b>{r.qty} × {r.name}, {r.ml} ml</b><Badge tone={r.state === 'waiting' ? 'warn' : r.state === 'refused' ? 'bad' : 'good'}>{s(`bk_${r.state}`)}</Badge>{r.due !== null && r.due > Date.now() && <p className="basis-full">{s('bk_by', { x: date(r.due, tz) })}</p>}{r.swap && <p className="basis-full">{s('bk_swap', { x: r.swap })}</p>}{r.refunds.map(paid)}</li>)}
    {o.refunds.length > 0 && <li className={row}><b>{s('bk_money')}</b>{o.refunds.map(paid)}</li>}</ul> : null
}
/** Asks the store to take something back. The store decides, so nothing here speaks of a refund as settled. */
export function ReturnForm({ lines, asks, moved, here, tz, secret, onDone }: { lines: Line[]; /** The shop is open in the country of this order, so its products can be chosen. */ here: boolean; asks: Order['asks']; moved: Pick<Order, 'returns' | 'refunds' | 'currency'>; tz: string; secret: string; onDone: () => void }) {
  const { say, scents, store } = useShop(), [want, setWant] = useState<typeof wants[number]>(''), [other, setOther] = useState(''), [at, setAt] = useState(lines[0]?.n), [qty, setQty] = useState(1), [reason, setReason] = useState(''), [seal, setSeal] = useState(''), [note, setNote] = useState(''), [need, setNeed] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false), l = lines.find(x => x.n === at) ?? lines[0], waiting = asks.some(a => a.state !== 'closed')
  const back = asks.some(a => a.back)
  async function undo() { setBusy(true); setError(''); try { await shop.post('unreturn', { secret }); say(s('rt_undone')) } catch (e) { setError(explain(asError(e))) } finally { setBusy(false); onDone() } }
  async function send() {
    if (!reason || !seal) { setNeed(n => n + 1); return }
    setBusy(true); setError(''); try { await shop.post('return', { secret, line: l!.n, qty: Math.min(qty, l!.kept), reason, seal, ...(want ? { want } : {}), ...(want === 'other' && other ? { other } : {}), ...(note.trim() ? { note: note.trim() } : {}) }); setNote(''); setReason(''); setSeal(''); setWant(''); setOther(''); setNeed(0); onDone() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <Section title={s(moved.refunds.length || moved.returns.some(r => r.refunds.length) ? 'bk_t' : 'rt_t')}><Moved of={moved} tz={tz} />{asks.length > 0 && <ul className="grid max-w-2xl gap-2">{asks.map((a, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-2"><span>{s('rt_sent', { x: date(a.at, tz) })}</span><Badge tone={a.state === 'closed' ? 'good' : 'warn'}>{s(`q_${a.state}`)}</Badge>{a.want && <p className="basis-full break-words">{s('rt_asked', { x: a.want === 'money' || a.want === 'other' ? s(`rt_want_${a.want}`) : a.want })}</p>}{a.answer && <p className="basis-full border-l-2 border-wine pl-3 break-words whitespace-pre-line"><b className="block text-sm">{s('q_answer')}</b>{a.answer}</p>}</li>)}</ul>}
    {waiting && !asks[0]?.answer && !moved.returns.length && <p className="max-w-[60ch]">{s('rt_next')}</p>}{waiting && error && <Notice tone="bad">{error}</Notice>}{back && <div className="grid max-w-[60ch] justify-items-start gap-2"><Button look="plain" busy={busy} onClick={undo}>{s('rt_undo')}</Button><p className="text-sm text-soft">{s('rt_undo_b')}</p></div>}
    {!waiting && l && <details className="group"><summary className="min-h-11 cursor-pointer py-2 font-bold text-wine">{s('rt_open')}</summary><form noValidate className="grid max-w-2xl gap-4 pt-3" data-return onSubmit={e => { e.preventDefault(); send() }}><Faults sent={need} of={[...(reason ? [] : [['return-reason', `${s('rt_why')}: ${s('rt_need')}`]]), ...(seal ? [] : [['return-seal', `${s('rt_seal')}: ${s('rt_need')}`]])] as [string, string][]} /><p className="text-soft">{s('rt_b')}</p>
      {lines.length > 1 && <Field label={s('rt_what')}><Select value={l.n} onChange={e => { setAt(Number(e.target.value)); setQty(1) }}>{lines.map(x => <option key={x.n} value={x.n}>{x.name}, {x.ml} ml</option>)}</Select></Field>}
      {l.kept > 1 && <Field label={s('qty', { x: l.name })} className="max-w-40"><Select value={qty} onChange={e => setQty(Number(e.target.value))}>{Array.from({ length: l.kept }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</Select></Field>}
      <Field label={s('rt_why')} error={need > 0 && !reason ? s('rt_need') : undefined}><Select id="return-reason" value={reason} onChange={e => setReason(e.target.value)}><option value="">{s('rv_pick')}</option>{reasons.map(x => <option key={x} value={x}>{s(`rt_${x}`)}</option>)}</Select></Field>
      {reason === 'reaction' && <Notice tone="warn">{s('ask_b')}</Notice>}
      <Field label={s('rt_seal')} error={need > 0 && !seal ? s('rt_need') : undefined}><Select id="return-seal" value={seal} onChange={e => setSeal(e.target.value)}><option value="">{s('rv_pick')}</option>{seals.map(x => <option key={x} value={x}>{s(`rt_${x}`)}</option>)}</Select></Field>
      <Field label={s('rt_want')} optional><Select value={want} onChange={e => setWant(e.target.value as typeof want)}>{wants.map(x => <option key={x} value={x}>{s(`rt_want_${x}`)}</option>)}</Select></Field>
      {want === 'other' && here && <Field label={s('rt_for')} optional hint={s('rt_for_b')}><Select value={other} onChange={e => setOther(e.target.value)}><option value="">{s('rt_for_')}</option>{scents.map(x => ({ x, items: x.items.filter(i => placeOf(i, store)) })).filter(g => g.items.length).map(g => <optgroup key={g.x.slug} label={g.x.name}>{g.items.map(i => <option key={i.id} value={i.id}>{g.x.name}, {kindName(i)}, {money(i.price, moved.currency)}</option>)}</optgroup>)}</Select></Field>}
      <Field label={s('rt_note')} optional hint={s('chars', { n: note.length, x: 500 })}><Textarea autoComplete="off" maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field>
      {error && <Notice tone="bad">{error}</Notice>}<Button type="submit" busy={busy} className="justify-self-start">{s('rt_send')}</Button></form></details>}</Section>
}
