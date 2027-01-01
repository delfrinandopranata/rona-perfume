import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import type { ApiError } from '../../lib/api.ts'
import { date, dateTime, money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Check, cn, Dialog, Field, Input, Notice } from '../../ui/index.tsx'
import { Bars } from '../../ui/Bars.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { addTold, fromNth, loadKeys, readKey, showKey } from '../lib/device.ts'
import type { Held } from '../lib/device.ts'
import { isSet } from '../lib/catalogue.ts'
import { near } from '../lib/near.ts'
import { zone } from '../lib/money.ts'
import { remindOn, reminder } from '../lib/calendar.ts'
import { usable } from '../lib/credit.ts'
import { paidBack, reviewsAnswered, statusOf } from '../lib/status.ts'
import type { Credit, Order, Scent } from '../lib/types.ts'
import { ReturnForm } from './ReturnForm.tsx'
import { AddressForm } from './Address.tsx'
import { GiftCard } from './GiftCard.tsx'
import { ComingDay } from './Coming.tsx'
import { Sent } from './Sent.tsx'
import { NewDay } from './NewDay.tsx'
import { AddButton, Copy, Head, Opening, Section, Wait, kindName, saveCalendar, send, storeOf, sub, useTake } from '../parts.tsx'
import { Band, Thumb, card, onField, onFieldPlain } from '../stage.tsx'
import { ReviewForm } from './ReviewForm.tsx'
import { remembers } from '../../lib/storage.ts'

/** Opens an order from a typed key. The key is never put in the address. */
export function KeyForm({ onOpen }: { onOpen: (key: string) => void }) {
  const { hold } = useShop(), [text, set] = useState(''), [keep, setKeep] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function open() {
    const key = readKey(text); if (!key) { setError(s('key_bad')); document.getElementById('order-key')?.focus(); return }
    setBusy(true); setError('')
    try { const o = await shop.post('lookup', { secret: key }) as Order; hold(key, o.market, keep); set(''); onOpen(key) } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <form noValidate className="grid max-w-2xl gap-3" onSubmit={e => { e.preventDefault(); open() }}><Field label={s('key')} hint={text ? s('chars', { n: text.replace(/[^A-Za-z0-9]/g, '').length, x: 40 }) : s('key_hint')} error={error || undefined}><Input id="order-key" onBlur={() => { if (text.trim() && !readKey(text)) setError(s('key_bad')) }} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={80} value={text} onChange={e => { set(e.target.value); setError('') }} /></Field>{remembers && <Check label={<>{s('key_keep')}. <span className="text-soft">{s('key_shared')}</span></>} checked={keep} onChange={e => setKeep(e.target.checked)} />}<Button type="submit" busy={busy} className="justify-self-start">{s('key_open')}</Button></form>
}
export function KeyPick({ keys, value, onPick, label }: { keys: Held[]; value: string; onPick: (k: string) => void; label: string }) {
  return keys.length < 2 ? null : <Field label={label} className="max-w-sm"><select className="min-h-11 rounded-md border border-edge bg-surface px-3" value={value} onChange={e => onPick(e.target.value)}>{keys.map(k => <option key={k.key} value={k.key}>{dateTime(k.at, zone[k.market])}, {s(k.market)}</option>)}</select></Field>
}
export function Forget() {
  const { forgetAll, say } = useShop(), [ask, setAsk] = useState(false)
  return <div className="grid w-full gap-3 border-t border-current/20 pt-6"><Button look="plain" className="justify-self-start" onClick={() => setAsk(true)}>{s('forget')}</Button><Dialog open={ask} onClose={() => setAsk(false)} title={s('forget')}><p>{s('forget_b')}</p><div className="flex flex-wrap gap-3"><Button look="danger" onClick={() => { forgetAll(); setAsk(false); say(s('forgot')) }}>{s('forget')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog></div>
}
export function Credits({ items, currency, tz }: { items: Credit[]; currency: string; tz: string }) {
  const now = Date.now(), note = (c: Credit, day: string) => saveCalendar(reminder({ day, id: `credit-${c.expires}-${c.value}`, title: s('cr_cal_t', { x: money(c.value, currency), y: date(c.expires, tz) }), about: s('cr_cal_b') }, now), 'rona-credit.ics')
  return <ul className="grid gap-3">{items.map((c, i) => { const day = c.state === 'granted' && c.code ? remindOn(c.expires, tz, now) : null; return <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1"><b className="text-lg tabular-nums">{money(c.value, currency)}</b><span className="text-sm">{s(`c_${c.state}`, { x: date(c.expires, tz) })}</span>{c.code && <span className="flex items-center gap-2"><code className="font-sans font-bold tracking-wider break-all">{c.code}</code><Copy text={c.code} label={s('credit_code')} /></span>}{day && <Button look="plain" size="sm" className="min-h-11" onClick={() => note(c, day)}>{s('cr_cal')}</Button>}</li> })}</ul>
}
export function Orders() {
  const { keys, market, route } = useShop(), [pick, setPick] = useState(() => fromNth(route.query, keys.filter(k => k.market === market))), key = keys.find(k => k.key === pick)?.key ?? keys.find(k => k.market === market)?.key ?? keys[0]?.key ?? ''
  if (!key) return <><Band full field="house" name={s('or_t')} lead={s('or_b')} art={<div className="grid gap-6"><div data-field="paper" className={card}><KeyForm onOpen={setPick} /></div><Forget /></div>} /></>
  return <><Detail key={key} secret={key} /><div className="grid gap-6 pt-10"><KeyPick keys={keys} value={key} onPick={setPick} label={s('or_t')} />
    <details className="border-t border-line pt-5"><summary className="min-h-11 cursor-pointer font-bold text-wine">{s('key_open')}</summary><div className="pt-3"><KeyForm onOpen={setPick} /></div></details><Forget /></div></>
}
function Detail({ secret }: { secret: string }) {
  const { to, cat, hold, scents, market, say } = useShop(), take = useTake(), got = useLoad<Order>(() => shop.post('lookup', { secret }) as Promise<Order>, [secret], 60), [ask, setAsk] = useState(false), [error, setError] = useState<ApiError | null>(null), [busy, setBusy] = useState(false), o = got.data
  // The answer to a cancelled order stands at the top, so the page goes there instead of leaving the customer at the old button.
  const ended = useRef(false); useEffect(() => { if (!ended.current || o?.state !== 'cancelled') return; ended.current = false; scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) }, [o?.state])
  // An answer to a return request is read here. Any other answer stands on the membership page.
  const read = o?.asks.some(a => a.answer && a.at === o.answered) ? o.answered : null; useEffect(() => addTold(localStorage, read), [read])
  const shown = o ? [...paidBack(o).map(r => r.at), ...reviewsAnswered(o)] : []; useEffect(() => { for (const at of shown) addTold(localStorage, at) }, [shown.join()])
  const remembered = loadKeys({ getItem: () => null, setItem() {}, removeItem() {} }, localStorage).some(k => k.key === secret)
  if (!o) return <><Head title={s('or_t')} />{got.error ? <Notice tone="bad" action={<Button look="plain" size="sm" className="min-h-11" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice> : <Wait />}</>
  const tz = zone[o.market], cancel = async () => { setBusy(true); setError(null); try { await shop.post('cancel', { secret }); ended.current = true; got.reload() } catch (e) { setError(asError(e)) } finally { setBusy(false); setAsk(false) } }
  const open = o.state === 'open', due = open && ['unpaid', 'part'].includes(o.pay), over = !open && o.state !== 'held' && o.market === market
  const same = o.lines.flatMap(l => { const i = scents.find(x => x.slug === l.slug)?.items.find(x => x.ml === l.ml); return i ? [{ sku: i.id, qty: Math.min(9, l.qty) }] : [] }), back = o.lines.map((l, n) => ({ ...l, n, kept: l.fulfilled - l.returned })).filter(l => l.reviewable && l.kept > 0)
  const credit = usable([{ ...o, spare: [] }]), tried = o.lines.flatMap(l => { const x = scents.find(y => y.slug === l.slug); return !x ? [] : isSet(x) ? near(scents, x, 3) : [x] }).filter((x, i, all) => x.own && x.items.some(y => y.kind === 'bottle') && all.indexOf(x) === i)
  // The code stands in the text and never in the address, so no server or history keeps it.
  const pass = () => { const text = s('gf_text', { u: location.origin + to('gift'), c: (o.gift_code ?? o.pickup)! }); return send({ text }, text, () => say(s('gf_copied')), () => say(s('gf_uncopied'))) }
  const loose = open && !remembered
  const pick = !!credit && o.market === market && tried.length > 0
  // The answer to "where is my order" stands first, on colour. An order that came to nothing stays plain.
  const ground = ['cancelled', 'expired'].includes(o.state) ? 'house' : 'mixed', again = over && same.length > 0
  return <article><Band live field={ground} name={s(statusOf(o))} lead={<>{s('number', { x: o.number })}. {s('sold_by', { x: o.seller })}, {o.store}.</>}
      art={o.pickup && <div data-field="paper" className={card}><b>{s('pickup_code')}</b><code className="font-sans text-4xl font-bold tracking-[.12em] break-all text-(--word) lg:text-5xl">{o.pickup}</code><div className="bg-white py-3 text-black"><Bars of={o.pickup} label={s('pickup_bars')} className="h-16" /></div><p className="text-sm">{s('pickup_code_b', { x: o.store })}</p></div>}>
      {['open', 'done'].includes(o.state) && <Steps o={o} />}{open && o.gift && (o.gift_code ?? o.pickup) && <Button look="plain" className={onFieldPlain} onClick={pass}>{s('gf_pass')}</Button>}{open && o.pay === 'paid' && !o.ready && !o.parcels.length && <p>{s('nx_wait')}</p>}{loose && <div className="grid justify-items-start gap-3"><p className="max-w-[46ch] text-sm">{remembers ? <>{s('keep_b')} {s('key_shared')}</> : s('keep_no')}</p>{remembers && <Button look="plain" className={onFieldPlain} onClick={() => { hold(secret, o.market, true); say(s('key_kept')) }}>{s('key_keep')}</Button>}</div>}{again && <Button className={onField} onClick={() => take(same, o.lines.length - same.length)}>{s('again')}</Button>}</Band>
    <div className="grid gap-x-14 gap-y-8 pt-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:pt-14"><div className="grid min-w-0 content-start gap-8 empty:hidden">{got.error && <Notice tone="warn">{explain(got.error)}</Notice>}
    {o.gift_code && <div className="grid gap-2 bg-wash p-5"><b>{s('gc_t')}</b><span className="flex flex-wrap items-center gap-3"><code className="font-sans text-xl font-bold tracking-wider break-all">{o.gift_code}</code><Copy text={o.gift_code} label={s('gc_t')} /></span><p className="text-sm">{s(o.gift_address === 'given' ? 'gc_given' : 'gc_wait')}</p></div>}
    {o.delay && !o.ready && o.promise && <NewDay o={o} />}
    {o.coming && <ComingDay at={o.coming} store={o.store} secret={secret} done={got.reload} />}
    {due && <Section title={s('pay_t')}>{cat.synthetic && <Notice tone="warn">{s('pay_demo')}</Notice>}{o.expires && <p className="text-lg font-bold">{s('pay_by', { x: dateTime(o.expires, tz) })}</p>}
      <ol className="grid gap-6">{([
        [s('pay_1'), <><span className="flex flex-wrap items-center gap-x-4 gap-y-2"><b className="font-display text-5xl leading-none text-wine sm:text-6xl">{money(o.total, o.currency)}</b><Copy text={o.currency === 'MYR' ? (o.total / 100).toFixed(2) : String(o.total)} label={s('amount_is')} /></span><p className="pt-2 text-sm text-soft">{s('pay_to')}</p>
          <ul className="grid">{o.routes.map(r => <li key={r.kind} className="grid grid-cols-[minmax(0,1fr)_auto] tight:grid-cols-1 tight:gap-2 tight:justify-items-start items-center gap-x-4 border-t border-line py-3"><span><b className="block">{r.label}</b><span className="break-all">{r.reference}</span></span><Copy text={r.reference} label={r.label} /></li>)}</ul></>],
        [s('pay_2'), <span className="flex flex-wrap items-center gap-x-4 gap-y-2"><b className="text-2xl tabular-nums">{o.number}</b><Copy text={o.number} label={s('number_is')} /></span>],
        [s('pay_3'), <><p>{s('pay_3b')}</p>{o.routes.length > 0 && <Sent o={o} tz={tz} secret={secret} done={got.reload} />}</>],
      ] as [string, ReactNode][]).map(([head, body], i) => <li key={i} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-3 tight:grid-cols-1"><span aria-hidden className="grid size-8 place-items-center rounded-full bg-wine font-bold text-paper tabular-nums">{i + 1}</span><h3 className="self-center font-bold">{head}</h3><div className="col-start-2 grid min-w-0 gap-2 tight:col-start-1">{body}</div></li>)}</ol></Section>}
    {open && o.fulfil === 'pickup' && o.market === market && (at => at && (at.place || at.hours) && <Section title={s('oh_at', { x: at.name })}><Opening at={at} bare /></Section>)(storeOf(cat.stores, o.store))}
  </div>
  <aside className="grid content-start gap-3 self-start lg:col-start-2 lg:row-span-2 lg:row-start-1 bg-wash p-5"><h2 className={sub}>{s('key_t')}</h2><p className="text-sm">{s('key_b')}</p><code className="font-sans text-lg leading-relaxed font-bold tracking-wider break-words" data-key>{showKey(secret)}</code><div className="flex flex-wrap gap-2"><Copy text={showKey(secret)} label={s('key')} />{remembered ? <span className="self-center text-sm">{s('key_kept')}</span> : !loose && remembers && <Button look="plain" size="sm" className="min-h-11" onClick={() => hold(secret, o.market, true)}>{s('key_keep')}</Button>}</div>{!loose && remembers && <p className="text-sm text-soft">{s('key_shared')}</p>}<Link href={to('member')} className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{s('nav_member')}</Link></aside>
  <div className="grid min-w-0 content-start gap-8 lg:col-start-1"><Section title={s('summary')}><ul className="grid gap-3">{o.lines.map((l, i) => { const left = l.qty - l.fulfilled - l.cancelled; const x = scents.find(y => y.slug === l.slug); return <li key={i} className="flex items-center gap-4 tight:flex-wrap">{x && <Thumb scent={x} kind={l.ml <= 2 && x.own ? 'vial' : undefined} className="w-16 shrink-0" />}<span className="min-w-0 flex-1 tight:basis-1/2">{l.qty} × {l.name}, {l.ml} ml<span className="block text-sm text-soft">{[left > 0 && open && !due && s(o.ready ? 's_ready' : 'l_open'), l.fulfilled > 0 && s('l_done', { n: l.fulfilled }), l.cancelled > 0 && s('l_cancelled', { n: l.cancelled }), l.returned > 0 && s('l_returned', { n: l.returned })].filter(Boolean).join(', ')}</span></span><span className="tabular-nums">{money(l.net, o.currency)}</span></li> })}</ul>
      <dl className="grid gap-1 border-t border-line pt-3">{o.fee > 0 && <div className="flex justify-between"><dt>{s('shipping')}</dt><dd className="tabular-nums">{money(o.fee, o.currency)}</dd></div>}<div className="flex justify-between text-lg font-bold"><dt>{s('total')}</dt><dd className="tabular-nums">{money(o.total, o.currency)}</dd></div></dl>{o.promise && open && <p className="text-sm">{s(o.fulfil)}, {date(o.promise)}</p>}{o.sets.map((x, i) => <p key={i} className="text-sm">{s('own_set', { x: x.join(', ') })}</p>)}{o.parcels.filter(p => p.tracking).map(p => <p key={p.tracking}>{s('tracking', { x: p.tracking! })}</p>)}</Section>
    {o.cardable && <GiftCard gift={o.gift} secret={secret} done={got.reload} />}
    {o.movable && <details className="border-y border-line py-3"><summary className="min-h-11 cursor-pointer content-center font-bold text-wine">{s('gf_change')}</summary><AddressForm className="max-w-xl py-3" about={s('ad_b')} nameHint={s('ad_name')} send={x => shop.post('readdress', { secret, ...x })} /></details>}
    {pick && <Choose credit={credit!} from={tried} tz={tz} />}
    {o.credits.length > 0 && <Section title={s('credits')}><Credits items={o.credits} currency={o.currency} tz={tz} />{!pick && o.credits.some(c => c.code) && <Button asChild look="plain" className="justify-self-start"><Link href={to('collection', '', 'format=bottle')}>{s('credit_use')}</Link></Button>}</Section>}
    {o.lines.some(l => l.reviewable) && <Section title={s('rv_t')}><p className="max-w-[60ch] text-soft">{s('rv_b')}</p>{o.lines.filter((l, i) => l.reviewable && o.lines.findIndex(x => x.slug === l.slug && x.reviewable) === i).map(l => <ReviewForm key={l.slug} line={l} secret={secret} onDone={got.reload} />)}</Section>}
    {(back.length > 0 || o.asks.length > 0 || o.returns.length > 0 || o.refunds.length > 0) && <ReturnForm lines={back} asks={o.asks} moved={o} here={o.market === market} tz={tz} secret={secret} onDone={got.reload} />}
    {error && <Notice tone="bad">{explain(error)}</Notice>}{open && o.pay === 'unpaid' && !o.sent && <Button look="plain" className="justify-self-start" onClick={() => setAsk(true)}>{s('cancel')}</Button>}
    <Dialog open={ask} onClose={() => setAsk(false)} title={s('cancel')}><p>{s('cancel_sure')}</p><div className="flex flex-wrap gap-3"><Button look="danger" busy={busy} onClick={cancel}>{s('cancel')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog>
  </div></div></article>
}
/** The set has been worn, so the next step is one bottle: the scents that were in it, at the price the credit leaves. */
function Choose({ credit, from, tz }: { credit: Credit; from: Scent[]; tz: string }) {
  const { to, currency } = useShop()
  return <Section title={s('cr_t')}><p className="max-w-[60ch]">{s('cr_b', { x: money(credit.value, currency), y: date(credit.expires, tz) })}</p>
    <ul className="grid gap-x-4 gap-y-6 sm:grid-cols-3">{from.slice(0, 3).map(x => { const i = x.items.find(y => y.kind === 'bottle')!; return <li key={x.slug} className="grid grid-cols-[6rem_minmax(0,1fr)] content-start gap-x-4 gap-y-2 sm:grid-cols-1"><Thumb scent={x} className="sm:w-full" />
      <div className="grid content-start justify-items-start gap-2"><Link href={to('scent', x.slug)} className="inline-flex min-h-11 items-center font-display text-4xl leading-none text-wine underline-offset-4 hover:underline">{x.name}</Link><p className="text-sm">{kindName(i)}, <s className="tabular-nums">{money(i.price, currency)}</s><b className="block text-base tabular-nums">{s('cr_with', { x: money(Math.max(0, i.price - credit.value), currency) })}</b></p><AddButton item={i} /></div></li> })}</ul></Section>
}
/** Where the order stands: what is behind it, what is next and what is left. */
function Steps({ o }: { o: Order }) {
  const names = [s('st_placed'), s('st_paid'), s(o.fulfil === 'pickup' ? 's_ready' : 's_sent'), s('s_done')], at = o.state === 'done' ? 4 : o.pay !== 'paid' ? 1 : statusOf(o) === 's_paid' ? 2 : 3
  return <ol className="grid w-full max-w-xl grid-cols-4 gap-1.5 tight:grid-cols-1" data-step={at}>{names.map((x, i) => <li key={i} aria-current={i === at ? 'step' : undefined} className={cn('border-t-4 pt-2 pr-1 text-xs break-words hyphens-auto sm:text-sm', i < at ? 'border-(--word)' : i === at ? 'border-(--word)/50 font-bold' : 'border-current/25')}>{i < at ? <><span aria-hidden>✓ </span>{x}<span className="sr-only">, {s('st_done')}</span></> : i === at ? s('st_next', { x }) : x}</li>)}</ol>
}
