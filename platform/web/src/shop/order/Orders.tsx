import { useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import type { ApiError } from '../../lib/api.ts'
import { date, dateTime, money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Check, Dialog, Field, Input, Notice, Section } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Key } from '../lang.ts'
import { loadKeys, readKey, showKey } from '../lib/device.ts'
import type { Held } from '../lib/device.ts'
import { zone } from '../lib/money.ts'
import type { Credit, Order } from '../lib/types.ts'
import { Copy, Head } from '../parts.tsx'
import { Thumb } from '../stage.tsx'
import { ReviewForm } from './ReviewForm.tsx'

export function statusOf(o: Order): Key {
  if (o.state === 'cancelled') return 's_cancelled'; if (o.state === 'expired') return 's_expired'; if (o.state === 'held') return 's_held'; if (o.state === 'done') return 's_done'
  if (o.pay === 'review') return 's_review'; if (o.pay === 'part') return 's_part'; if (o.pay === 'unpaid') return 's_unpaid'
  if (o.parcels.some(p => ['accepted', 'labelled'].includes(p.state))) return 's_sent'
  return o.ready && o.fulfil === 'pickup' ? 's_ready' : 's_paid'
}
/** Opens an order from a typed key. The key is never put in the address. */
export function KeyForm({ onOpen }: { onOpen: (key: string) => void }) {
  const { hold } = useShop(), [text, set] = useState(''), [keep, setKeep] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function open() {
    const key = readKey(text); if (!key) { setError(s('key_bad')); document.getElementById('order-key')?.focus(); return }
    setBusy(true); setError('')
    try { const o = await shop.post('lookup', { secret: key }) as Order; hold(key, o.market, keep); set(''); onOpen(key) } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <form noValidate className="grid max-w-2xl gap-3" onSubmit={e => { e.preventDefault(); open() }}><Field label={s('key')} error={error || undefined}><Input id="order-key" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={80} value={text} onChange={e => set(e.target.value)} /></Field><Check label={<>{s('key_keep')}. <span className="text-soft">{s('key_shared')}</span></>} checked={keep} onChange={e => setKeep(e.target.checked)} /><Button type="submit" busy={busy} className="justify-self-start">{s('key_open')}</Button></form>
}
export function KeyPick({ keys, value, onPick, label }: { keys: Held[]; value: string; onPick: (k: string) => void; label: string }) {
  return keys.length < 2 ? null : <Field label={label} className="max-w-sm"><select className="min-h-11 rounded-md border border-edge bg-surface px-3" value={value} onChange={e => onPick(e.target.value)}>{keys.map(k => <option key={k.key} value={k.key}>{dateTime(k.at, zone[k.market])}, {s(k.market)}</option>)}</select></Field>
}
export function Forget() {
  const { forgetAll } = useShop(), [ask, setAsk] = useState(false), [done, setDone] = useState(false)
  return <div className="grid gap-3 border-t border-line pt-6"><Button look="plain" className="justify-self-start" onClick={() => setAsk(true)}>{s('forget')}</Button>{done && <Notice tone="good">{s('forgot')}</Notice>}<Dialog open={ask} onClose={() => setAsk(false)} title={s('forget')}><p>{s('forget_b')}</p><div className="flex flex-wrap gap-3"><Button look="danger" onClick={() => { forgetAll(); setAsk(false); setDone(true) }}>{s('forget')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog></div>
}
export function Credits({ items, currency, tz }: { items: Credit[]; currency: string; tz: string }) {
  return <ul className="grid gap-3">{items.map((c, i) => <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1"><b className="text-lg tabular-nums">{money(c.value, currency)}</b><span className="text-sm">{s(`c_${c.state}`, { x: date(c.expires, tz) })}</span>{c.code && <span className="flex items-center gap-2"><code className="font-sans font-bold tracking-wider break-all">{c.code}</code><Copy text={c.code} label={s('credit_code')} /></span>}</li>)}</ul>
}
export function Orders() {
  const { keys, market } = useShop(), [pick, setPick] = useState(''), key = keys.find(k => k.key === pick)?.key ?? keys.find(k => k.market === market)?.key ?? keys[0]?.key ?? ''
  return <><Head title={s('or_t')} lead={s('or_b')} /><div className="grid gap-10">
    <KeyPick keys={keys} value={key} onPick={setPick} label={s('or_t')} />{key && <Detail key={key} secret={key} />}
    <details open={!key} className="border-t border-line pt-5"><summary className="min-h-11 cursor-pointer font-bold text-wine">{s('key_open')}</summary><div className="pt-3"><KeyForm onOpen={setPick} /></div></details><Forget /></div></>
}
function Detail({ secret }: { secret: string }) {
  const { to, cat, hold, scents } = useShop(), got = useLoad<Order>(() => shop.post('lookup', { secret }) as Promise<Order>, [secret], 60), [ask, setAsk] = useState(false), [error, setError] = useState<ApiError | null>(null), [busy, setBusy] = useState(false), o = got.data
  const remembered = loadKeys({ getItem: () => null, setItem() {}, removeItem() {} }, localStorage).some(k => k.key === secret)
  if (!o) return got.error ? <Notice tone="bad" action={<Button look="plain" size="sm" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice> : <p role="status">{s('loading')}</p>
  const tz = zone[o.market], cancel = async () => { setBusy(true); setError(null); try { await shop.post('cancel', { secret }); got.reload() } catch (e) { setError(asError(e)) } finally { setBusy(false); setAsk(false) } }
  const open = o.state === 'open', due = open && ['unpaid', 'part'].includes(o.pay)
  return <article className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]"><div className="grid min-w-0 content-start gap-7">
    <header className="grid gap-3"><div role="status"><h2 className="font-display text-5xl leading-[.95] text-wine sm:text-6xl">{s(statusOf(o))}</h2></div><p>{s('number', { x: o.number })}. {s('sold_by', { x: o.seller })}, {o.store}.</p>{got.error && <Notice tone="warn">{explain(got.error)}</Notice>}</header>
    {o.pickup && <div className="grid gap-2 bg-wine p-6 text-paper sm:p-8"><b>{s('pickup_code')}</b><code className="font-sans text-4xl font-bold tracking-[.12em] text-[#e0a69b] sm:text-5xl break-all">{o.pickup}</code><p className="text-sm">{s('pickup_code_b', { x: o.store })}</p></div>}
    {o.gift_code && <div className="grid gap-2 bg-wash p-5"><b>{s('gc_t')}</b><span className="flex flex-wrap items-center gap-3"><code className="font-sans text-xl font-bold tracking-wider break-all">{o.gift_code}</code><Copy text={o.gift_code} label={s('gc_t')} /></span><p className="text-sm">{s(o.gift_address === 'given' ? 'gc_given' : 'gc_wait')}</p></div>}
    {due && <Section title={s('pay_t')}>{cat.synthetic && <Notice tone="warn">{s('pay_demo')}</Notice>}<p>{s('pay_b', { x: money(o.total, o.currency), y: dateTime(o.expires, tz), n: o.number })}</p><ul className="grid gap-2">{o.routes.map(r => <li key={r.kind} className="flex flex-wrap items-center gap-3"><b>{r.label}</b><span className="break-all">{r.reference}</span><Copy text={r.reference} label={r.label} /></li>)}</ul></Section>}
    <Section title={s('summary')}><ul className="grid gap-3">{o.lines.map((l, i) => { const left = l.qty - l.fulfilled - l.cancelled; const x = scents.find(y => y.slug === l.slug); return <li key={i} className="flex items-center gap-4">{x && <Thumb scent={x} kind={l.ml <= 2 && x.own ? 'vial' : undefined} className="w-16 shrink-0" />}<span className="min-w-0 flex-1">{l.qty} × {l.name}, {l.ml} ml<span className="block text-sm text-soft">{[left > 0 && open && !due && s('l_open'), l.fulfilled > 0 && s('l_done', { n: l.fulfilled }), l.cancelled > 0 && s('l_cancelled', { n: l.cancelled }), l.returned > 0 && s('l_returned', { n: l.returned })].filter(Boolean).join(', ')}</span></span><span className="tabular-nums">{money(l.net, o.currency)}</span></li> })}</ul>
      <dl className="grid gap-1 border-t border-line pt-3">{o.fee > 0 && <div className="flex justify-between"><dt>{s('shipping')}</dt><dd className="tabular-nums">{money(o.fee, o.currency)}</dd></div>}<div className="flex justify-between text-lg font-bold"><dt>{s('total')}</dt><dd className="tabular-nums">{money(o.total, o.currency)}</dd></div></dl>{o.promise && open && <p className="text-sm">{s(o.fulfil)}, {date(o.promise)}</p>}{o.sets.map((x, i) => <p key={i} className="text-sm">{s('own_set', { x: x.join(', ') })}</p>)}{o.parcels.filter(p => p.tracking).map(p => <p key={p.tracking}>{s('tracking', { x: p.tracking! })}</p>)}</Section>
    {o.credits.length > 0 && <Section title={s('credits')}><Credits items={o.credits} currency={o.currency} tz={tz} /></Section>}
    {o.lines.some(l => l.reviewable) && <Section title={s('rv_t')}><p className="max-w-[60ch] text-soft">{s('rv_b')}</p>{o.lines.filter((l, i) => l.reviewable && o.lines.findIndex(x => x.slug === l.slug && x.reviewable) === i).map(l => <ReviewForm key={l.slug} line={l} secret={secret} onDone={got.reload} />)}</Section>}
    {error && <Notice tone="bad">{explain(error)}</Notice>}{open && o.pay === 'unpaid' && <Button look="plain" className="justify-self-start" onClick={() => setAsk(true)}>{s('cancel')}</Button>}
    <Dialog open={ask} onClose={() => setAsk(false)} title={s('cancel')}><p>{s('cancel_sure')}</p><div className="flex flex-wrap gap-3"><Button look="danger" busy={busy} onClick={cancel}>{s('cancel')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog>
  </div>
  <aside className="grid content-start gap-3 self-start bg-wash p-5"><h3 className="font-bold">{s('key_t')}</h3><p className="text-sm">{s('key_b')}</p><code className="font-sans text-lg leading-relaxed font-bold tracking-wider break-words" data-key>{showKey(secret)}</code><div className="flex flex-wrap gap-2"><Copy text={showKey(secret)} label={s('key')} />{remembered ? <span className="self-center text-sm">{s('key_kept')}</span> : <Button look="plain" size="sm" onClick={() => hold(secret, o.market, true)}>{s('key_keep')}</Button>}</div><p className="text-sm text-soft">{s('key_shared')}</p><Link href={to('member')} className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{s('nav_member')}</Link></aside></article>
}
