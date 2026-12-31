import { useEffect, useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'
import { shop } from '../../lib/api.ts'
import type { ApiError, Row } from '../../lib/api.ts'
import { date, dateTime, money } from '../../lib/format.ts'
import { openOn } from '../../lib/hours.ts'
import { Link, go } from '../../lib/router.tsx'
import { Button, Check, Field, Input, Notice, Select, Textarea } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { quoteChanges } from '../lib/basket.ts'
import * as device from '../lib/device.ts'
import { zone } from '../lib/money.ts'
import { findItem } from '../lib/catalogue.ts'
import { takesCredit, usable } from '../lib/credit.ts'
import { useHeld } from '../lib/held.ts'
import type { ContactKind, Lane, Quote } from '../lib/types.ts'
import { EmptyBag } from './Bag.tsx'
import { Faults, Head, Instead, Seasons, StorePick, kindName, sub } from '../parts.tsx'
import { Thumb } from '../stage.tsx'
import { remembers } from '../../lib/storage.ts'

/** Something in the bag can no longer be had here. */
const gone = (e: ApiError) => ['SHORT', 'NOT_AVAILABLE'].includes(e.code)
const unsure = (e: ApiError) => e.code === 'OFFLINE' || e.status >= 500
/** Height in pixels of the totals in the summary, kept free while the price is on its way. */
const SUMS = 130
export function Checkout() {
  const { bags, market, scents, store, storeName, currency, route, to, hold, clearBag, cat, sets, draft, reload, refuse } = useShop(), lines = bags[market], here = cat.stores.find(x => x.id === store), tz = here?.tz ?? zone[market]
  // The catalogue already names the ways to deliver, so they stand before the first price. The quote has the last word.
  const units = lines.reduce((a, l) => a + l.qty, 0), biggest = Math.max(0, ...lines.map(l => findItem(scents, l.sku)?.ml ?? 0)), lanesNow: Lane[] = (cat.lanes ?? []).filter(l => biggest <= l.max_ml && units <= l.max_units)
  const [quote, setQuote] = useState<Quote | null>(null), [read, setRead] = useState<Quote | null>(null), [error, setError] = useState<ApiError | null>(null), [busy, setBusy] = useState(false), [late, setLate] = useState(false)
  const [way, setWay] = useState<{ fulfil: 'pickup' | 'delivery'; lane?: string }>(() => { const was = draft.current.way; return lanesNow.some(l => l.id === was?.lane) ? was : { fulfil: 'pickup' } }), [used, setUsed] = useState<{ promo: string; credit: string }>(draft.current.used?.[market] ?? { promo: '', credit: '' }), [codes, setCodes] = useState(used)
  const [who, setWho] = useState<{ name: string; kind: ContactKind | ''; contact: string; marketing: boolean }>(draft.current.who ?? { name: '', kind: '', contact: '', marketing: false }), [address, setAddress] = useState<string>(draft.current.address ?? ''), [gift, setGift] = useState<{ on: boolean; wrap: boolean; recipient: string; message: string; ask: boolean }>(draft.current.gift ?? { on: false, wrap: true, recipient: '', message: '', ask: false })
  const theirs = way.fulfil === 'delivery' && gift.on && gift.ask
  const [bad, setBad] = useState<Record<string, string>>({}), [tried, setTried] = useState(0), [sending, setSending] = useState(false), [open, setOpen] = useState<Row | null>(null), [keep, setKeep] = useState(false), turn = useRef(0)

  // An order was sent and its answer never came: 'ask' while the shop looks for it, 'lost' while nobody answers. Until it is found or ruled out, no other order can be sent.
  const [sent, setSent] = useState<'' | 'ask' | 'lost'>(() => (device.loadPending(sessionStorage, localStorage)?.market === market ? 'ask' : ''))

  async function price(mine: boolean) {
    const n = ++turn.current; setBusy(true); setError(null)
    try {
      const q = await shop.post('quote', { market, location: store, lines, ...(sets.length ? { sets } : {}), fulfil: way.fulfil, ...(way.lane ? { lane: way.lane } : {}), ...(used.promo ? { promo: used.promo } : {}), ...(used.credit ? { credit: used.credit } : {}) }) as Quote
      if (n !== turn.current) return
      // A change the customer made themselves is already read. Anything else has to be accepted.
      setQuote(q); setLate(false); setRead(r => (mine || !r || !quoteChanges(r, q).length ? q : r)); return true
    } catch (e) { if (n === turn.current) { const x = asError(e); setError(x); setQuote(null); if (['NOT_AVAILABLE', 'LOCATION', 'TAX_REVIEW'].includes(x.code)) reload(); if (x.code === 'SHORT') refuse(x.detail.sku, store, lines.find(l => l.sku === x.detail.sku)?.qty === 1) } } finally { if (n === turn.current) setBusy(false) }
  }
  useEffect(() => { if (lines.length && !open) price(true); return () => { turn.current++ } }, [store, way, used, JSON.stringify(lines)])
  useEffect(() => { if (!quote) return; const h = setTimeout(() => setLate(true), Math.max(0, quote.expires - Date.now())); return () => clearTimeout(h) }, [quote])
  // The bag can be changed on the way and in another tab. The choices made here stay, codes with their own country.
  useEffect(() => { draft.current = { ...draft.current, who, address, gift, way, used: { ...draft.current.used, [market]: used } } }, [who, address, gift, way, used])
  // A reload can happen between sending an order and hearing back. The key tells whether it was placed.
  useEffect(() => {
    if (sent !== 'ask') return; let on = true, h: ReturnType<typeof setTimeout> | undefined
    const ask = async () => {
      const p = device.loadPending(sessionStorage, localStorage); if (!p || p.market !== market) { setSent(''); return }
      try { await shop.post('lookup', { secret: p.key }); if (on) finish(p.key, p.keep === true) } catch (e) {
        if (!on) return; if (asError(e).code !== 'ORDER') { setSent('lost'); return }
        // The order may still be on its way to the shop, so a young one is asked for again.
        const age = Date.now() - (p.at ?? 0), wait = age < 0 ? 0 : device.landing - age; if (wait > 0) { h = setTimeout(ask, Math.min(wait, 3000)); return }
        device.savePending(sessionStorage, localStorage, null); setSent('')
      }
    }; ask(); return () => { on = false; clearTimeout(h) }
  }, [sent])
  useEffect(() => { if (sent !== 'lost') return; const f = () => setSent('ask'); addEventListener('online', f); return () => removeEventListener('online', f) }, [sent])
  function finish(key: string, kept: boolean) { device.savePending(sessionStorage, localStorage, null); draft.current = {}; hold(key, market, kept); clearBag(); go(to('order'), true, true) }

  const lanes = quote?.options.lanes ?? lanesNow
  // What is in the bag stands in the summary from the start. Only the amounts wait for the price.
  const place = (sku: string) => lines.findIndex(l => l.sku === sku), rows = quote ? [...quote.lines].sort((a, b) => place(a.sku) - place(b.sku)) : lines.map(l => ({ ...l, name: findItem(scents, l.sku)?.name ?? s('gone'), unit: null }))
  const changes = quote && read ? quoteChanges(read, quote) : []
  async function send(body: Row) {
    setSending(true); setError(null); setOpen(body); device.savePending(sessionStorage, localStorage, { key: body.secret, market, keep, at: Date.now() })
    try { await shop.post('order', body); finish(body.secret, keep) } catch (x) {
      const e = asError(x); setError(e); setSending(false)
      if (unsure(e) && e.code !== 'CHECKOUT_PAUSED') return
      setOpen(null); device.savePending(sessionStorage, localStorage, null)
      if (['PRICE_CHANGED', 'QUOTE_EXPIRED', 'SHORT', 'NOT_RELEASED', 'LOCATION'].includes(e.code)) { if (await price(false)) setError(e) }
    }
  }
  const wrong = (w = who, a = address) => ({
    ...(w.kind && !(w.kind === 'email' ? /^\S+@\S+\.\S+$/.test(w.contact.trim()) : w.contact.replace(/\D/g, '').length >= 8) ? { contact: s('e_CONTACT') } : {}),
    ...(way.fulfil === 'delivery' && !theirs && a.trim().length < 12 ? { address: s('e_ADDRESS') } : {}),
  }) as Record<string, string>
  // A mistake shows when the field is left, and goes as soon as it is put right. Pressing the order button checks everything itself.
  const left = (k: string, v: string) => (e: FocusEvent<HTMLElement>) => { if (v.trim() && (e.relatedTarget as HTMLButtonElement | null)?.type !== 'submit') setBad(b => ({ ...b, [k]: wrong()[k] ?? '' })) }, mend = (k: string, now: Record<string, string>) => { if (bad[k] && !now[k]) setBad(b => ({ ...b, [k]: '' })) }
  const typed = { promo: codes.promo.trim(), credit: codes.credit.trim().toUpperCase() }, unused = typed.promo !== used.promo || typed.credit !== used.credit
  const enter = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); setUsed(typed) } }, refused = !busy && error && !open ? (error.code === 'PROMO' ? 'promo' : error.code.startsWith('CREDIT') ? 'credit' : '') : ''
  function submit() {
    if (sent) return
    if (open) { send(open); return }
    // A code that was typed but not applied would be lost, so it is applied and the new total is shown first.
    if (unused) { setUsed(typed); document.getElementById(typed.credit !== used.credit ? 'co-credit' : 'co-promo')?.focus(); return }
    const w = wrong(); setBad(w); setTried(n => n + 1); if (Object.keys(w).length) return
    if (!quote || late || changes.length) return
    send({
      quote: quote.id, secret: device.newKey(), total: quote.total, lang: route.lang, ...(who.name.trim() ? { name: who.name.trim() } : {}),
      ...(who.kind ? { contact: who.contact.trim(), contact_kind: who.kind, marketing: who.marketing } : {}), ...(way.fulfil === 'delivery' && !theirs ? { address: address.trim() } : {}),
      ...(gift.on ? { gift: { wrap: gift.wrap, ...(theirs ? { ask_address: true } : {}), ...(gift.message.trim() ? { message: gift.message.trim() } : {}), ...(gift.recipient.trim() ? { recipient: gift.recipient.trim() } : {}) } } : {}),
    })
  }
  const mine = usable(useHeld()), offer = mine && !used.credit && !codes.credit && takesCredit(scents, lines.map(l => l.sku)) ? mine : null
  if (!lines.length && !sending) return <EmptyBag />
  const found = Object.entries(bad).filter(x => x[1]), locked = sending || !!open, out = error && !open && gone(error) ? lines.find(l => l.sku === error.detail.sku) : undefined, box = 'grid min-w-0 gap-4 border-t border-line pt-6 disabled:opacity-60', h = `float-left w-full pb-1 ${sub}`, less = quote?.lines.reduce((a, l) => a + l.discount, 0) ?? 0, credit = quote?.lines.reduce((a, l) => a + l.credit, 0) ?? 0
  const then = quote && here?.hours && openOn(here.hours, quote.promise)
  const option = 'flex min-h-14 cursor-pointer items-start gap-3 rounded-md border border-edge bg-surface p-3 has-checked:border-wine has-checked:ring-1 has-checked:ring-wine has-disabled:cursor-not-allowed has-disabled:bg-wash', radio = 'mt-0.5 size-5 shrink-0 accent-wine'
  return <><Head title={s('co_t')} />
    {/* On a phone the summary is below the form, so the total also stands above it. It keeps its own place and covers nothing. */}
    <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-line py-2 lg:hidden"><span>{s('total')} <b className="text-lg tabular-nums">{quote ? money(quote.total, currency) : '–'}</b></span><Button look="plain" onClick={() => document.getElementById('sum')?.focus()}>{s('see_sum')}</Button></div>
    <p role="status" className="sr-only">{quote && !busy && !used.promo && !used.credit ? `${s('total')} ${money(quote.total, currency)}` : ''}</p>
    <form noValidate className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_24rem]" onSubmit={e => { e.preventDefault(); submit() }}>
      <div className="grid min-w-0 gap-8">
        <Faults sent={tried} of={found.map(([k, v]) => ['co-' + k, v])} />
        <fieldset disabled={locked} className={box}><legend className={h}>{s('co_how')}</legend><StorePick />
          <label className={option}><input type="radio" name="way" className={radio} checked={way.fulfil === 'pickup'} onChange={() => setWay({ fulfil: 'pickup' })} /><span><b className="block">{s('pickup')}, {storeName}</b>{way.fulfil === 'pickup' && <span className="block text-sm">{quote ? s('pickup_b', { x: date(quote.promise) }) : '\u00a0'}{quote && then && ' ' + s('oh_on', { a: then[0], b: then[1] })}{here?.place && <span className="block break-words">{here.place.street}</span>}</span>}</span></label>
          {lanes.length ? lanes.map(l => <label key={l.id} className={option}><input type="radio" name="way" className={radio} checked={way.lane === l.id} onChange={() => setWay({ fulfil: 'delivery', lane: l.id })} /><span><b className="block">{s('delivery')}</b><span className="text-sm">{s('delivery_b', { x: `${l.carrier} ${l.service}`, n: l.days, y: money(l.fee, currency) })}</span></span></label>)
            : way.fulfil === 'pickup' && <label className={option}><input type="radio" name="way" className={radio} disabled /><span><b className="block">{s('delivery')}</b><span className="text-sm">{s('no_delivery')}</span></span></label>}
          {quote && <Seasons skus={lines.map(l => l.sku)} by={quote.promise} />}
          {theirs && <p className="text-sm">{s('ask_on')}</p>}{way.fulfil === 'delivery' && !theirs && <Field label={s('address')} error={bad.address || undefined}><Textarea id="co-address" onBlur={left('address', address)} autoComplete="street-address" maxLength={400} value={address} onChange={e => { setAddress(e.target.value); mend('address', wrong(who, e.target.value)) }} /></Field>}
        </fieldset>
        <fieldset disabled={locked} className={box}><legend className={h}>{s('co_who')}</legend><p className="text-soft">{s('co_who_b')}</p>
          <Field label={s('name')} optional><Input autoComplete="name" maxLength={80} value={who.name} onChange={e => setWho({ ...who, name: e.target.value })} /></Field>
          <Field label={s('contact_by')}><Select value={who.kind} onChange={e => { setWho({ ...who, kind: e.target.value as ContactKind | '', contact: '', marketing: false }); setBad(b => ({ ...b, contact: '' })) }}><option value="">{s('no_contact')}</option><option value="email">{s('email')}</option><option value="whatsapp">{s('whatsapp')}</option><option value="sms">{s('sms')}</option></Select></Field>
          {who.kind && <><Field label={s(who.kind === 'email' ? 'email' : 'phone')} error={bad.contact || undefined}><Input id="co-contact" onBlur={left('contact', who.contact)} type={who.kind === 'email' ? 'email' : 'tel'} autoComplete={who.kind === 'email' ? 'email' : 'tel'} maxLength={120} value={who.contact} onChange={e => { const w = { ...who, contact: e.target.value }; setWho(w); mend('contact', wrong(w)) }} /></Field>
            <Check label={s('marketing', { x: s(who.kind) })} checked={who.marketing} onChange={e => setWho({ ...who, marketing: e.target.checked })} /></>}
        </fieldset>
        <fieldset disabled={locked} className={box}><legend className="sr-only">{s('co_gift')}</legend><Check label={<b>{s('co_gift')}</b>} checked={gift.on} onChange={e => setGift({ ...gift, on: e.target.checked })} />
          {gift.on && <>{way.fulfil === 'delivery' && <Check label={s('ask_address')} checked={gift.ask} onChange={e => setGift({ ...gift, ask: e.target.checked })} />}<Check label={s('wrap')} checked={gift.wrap} onChange={e => setGift({ ...gift, wrap: e.target.checked })} /><Field label={s('recipient')} optional><Input maxLength={80} autoComplete="off" value={gift.recipient} onChange={e => setGift({ ...gift, recipient: e.target.value })} /></Field><Field label={s('message')} optional hint={s('chars', { n: gift.message.length, x: 160 })}><Textarea autoComplete="off" maxLength={160} value={gift.message} onChange={e => setGift({ ...gift, message: e.target.value })} /></Field><p className="text-sm text-soft">{s('gift_note')}</p></>}
        </fieldset>
        {/* Most buyers have no code, so the fields stay folded and an empty one costs nobody a thought. */}
        <fieldset disabled={locked} className={box}><legend className="sr-only">{s('codes')}</legend>
          {offer && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-wash p-4"><p><b className="block">{s('cr_have', { x: money(offer.value, currency) })}</b><span className="text-sm">{s('cr_until', { x: date(offer.expires, tz) })}</span></p><Button onClick={() => { const c = { ...typed, credit: offer.code! }; setCodes(c); setUsed(c); document.getElementById('co-codes')?.focus() }}>{s('cr_use')}</Button></div>}
          <details className="group"><summary id="co-codes" className="flex min-h-11 cursor-pointer items-center gap-2 font-bold text-wine"><span aria-hidden className="text-xl group-open:rotate-45">+</span>{s('codes')}</summary><div className="grid pt-3 items-start gap-4 sm:grid-cols-[1fr_1fr_auto]"><Field label={s('promo')} optional error={refused === 'promo' ? explain(error!) : undefined}><Input id="co-promo" onKeyDown={enter} autoComplete="off" maxLength={40} value={codes.promo} onChange={e => setCodes({ ...codes, promo: e.target.value })} /></Field><Field label={s('credit_code')} optional error={refused === 'credit' ? explain(error!) : undefined}><Input id="co-credit" onKeyDown={enter} autoComplete="off" maxLength={40} value={codes.credit} onChange={e => setCodes({ ...codes, credit: e.target.value })} /></Field><Button look="plain" className="sm:mt-[1.625rem]" onClick={() => setUsed(typed)}>{s('apply')}</Button></div></details><p role="status" className="empty:hidden font-bold text-good">{quote && !busy && !unused && (used.promo || used.credit) ? s('code_on', { x: money(quote.total, currency) }) : ''}</p></fieldset>
      </div>
      <section aria-labelledby="sum" className="grid min-w-0 gap-4 bg-wash p-5 sm:p-6 lg:sticky lg:top-4"><h2 id="sum" tabIndex={-1} className={`scroll-mt-6 ${sub}`}>{s('summary')}</h2>
        <div aria-busy={busy} className="grid gap-4">
          <ul className="grid gap-2">{rows.map(l => { const i = findItem(scents, l.sku); const x = i && scents.find(y => y.slug === i.slug); return <li key={l.sku} className="flex items-center gap-3 tight:flex-wrap">{x && <Thumb scent={x} kind={i.kind} className="w-14 shrink-0" />}<span className="min-w-0 flex-1 tight:basis-1/2">{l.qty} × {l.name}{i && `, ${kindName(i)}`}</span><span className="min-w-24 text-right tabular-nums">{l.unit === null ? <span aria-hidden className="inline-block h-3 w-20 rounded-sm bg-line" /> : money(l.unit * l.qty, currency)}</span></li> })}</ul>
          {quote ? <><dl className="grid gap-1 border-t border-line pt-3">{([[s('discount'), -less], [s('credit'), -credit], [s('shipping'), quote.fee]] as [string, number][]).filter(x => x[1]).map(([k, v]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd className="tabular-nums">{money(v, currency)}</dd></div>)}<div className="flex flex-wrap justify-between gap-x-3 text-xl font-bold"><dt>{s('total')}</dt><dd className="tabular-nums">{money(quote.total, currency)}</dd></div>{quote.tax > 0 && <div className="flex flex-wrap justify-between gap-x-3 text-sm text-soft"><dt>{s('tax_in')}</dt><dd className="tabular-nums">{money(quote.tax, currency)}</dd></div>}</dl>
            {sets.map((x, n) => <p key={n} className="text-sm">{s('own_set', { x: x.map(k => findItem(scents, k)?.name ?? '').join(', ') })}</p>)}{!late && <p className="text-sm text-soft">{s('valid', { x: dateTime(quote.expires, tz) })}</p>}</> : !error && <p role="status" className="border-t border-line pt-3" style={{ minHeight: SUMS }}>{busy && s('loading')}</p>}
        </div>
        {sent ? <Notice tone="warn" title={s('sent_t')} action={sent === 'lost' && <Button look="plain" size="sm" className="min-h-11" onClick={() => setSent('ask')}>{s('retry')}</Button>}>{s(sent === 'ask' ? 'sent_ask' : 'sent_lost')}</Notice>
          : out ? <Instead line={out} withdrawn={error!.code === 'NOT_AVAILABLE'} /> : error && <Notice tone={open ? 'warn' : 'bad'}>{open ? s('unknown') : explain(error)}</Notice>}
        {late && !open && <Notice tone="warn">{s('e_QUOTE_EXPIRED')}</Notice>}
        {changes.length > 0 && !open && <Notice tone="warn" title={s('changed_t')}><ul>{changes.map(c => <li key={c.sku}>{s('changed', { x: c.name || s('total'), a: money(c.from, currency), b: money(c.to, currency) })}</li>)}</ul></Notice>}
        {remembers && quote && !error && <Check label={<>{s('keep_o')}. <span className="text-soft">{s('key_shared')}</span></>} checked={keep} disabled={locked} onChange={e => setKeep(e.target.checked)} />}
        {sent ? <Button type="submit" disabled className="min-h-13 text-base">{s('sent_wait')}</Button> : refused ? <Button look="plain" onClick={() => { const c = { ...typed, [refused]: '' }; setCodes(c); setUsed(c) }}>{s('code_off')}</Button> : !open && (late || !quote) && !busy ? <Button look="plain" onClick={() => price(false)}>{s('refresh')}</Button> : changes.length > 0 && !open ? <Button look="plain" onClick={() => { setRead(quote); setError(null) }}>{s('accept')}</Button>
          : <Button type="submit" busy={sending || busy} className="min-h-13 text-base">{sending ? s('placing') : quote ? s('place', { x: money(quote.total, currency) }) : s('place', { x: '' }).replace(/, *$/, '')}</Button>}
        <p className="text-sm text-soft">{s('place_note')}</p>{!locked && <Link href={to('bag')} className="inline-flex min-h-11 items-center justify-self-start font-bold text-wine underline underline-offset-4">{s('co_edit')}</Link>}
      </section>
    </form>
  </>
}
