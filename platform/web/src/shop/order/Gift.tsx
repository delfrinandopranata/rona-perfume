import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { Button, Field, Input, Notice, Textarea, cn } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { isSet } from '../lib/catalogue.ts'
import type { GiftView } from '../lib/types.ts'
import { sub } from '../parts.tsx'
import { Band, Bottle, Thumb, card, fieldOf, onField } from '../stage.tsx'
import { Link } from '../../lib/router.tsx'

export function Gift() {
  const { scents, to } = useShop(), [code, set] = useState(''), [gift, setGift] = useState<GiftView | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const at = () => document.getElementById('gift-code')?.focus()
  async function open() { const c = code.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (!c) { setError(s('gf_bad')); at(); return } setBusy(true); setError(''); try { setGift(await shop.post('gift', { code: c }) as GiftView); set(c); scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) } catch (x) { const e = asError(x); setError(e.status === 404 || e.code === 'INPUT' ? s('gf_bad') : explain(e)); at() } finally { setBusy(false) } }
  if (!gift) return <Band full field="mixed" name={s('gf_t')} lead={s('gf_b')} art={<form noValidate data-field="paper" className={card} onSubmit={e => { e.preventDefault(); open() }}><Field label={s('gf_code')} error={error || undefined}><Input id="gift-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={code} onChange={e => { set(e.target.value); setError('') }} /></Field><Button type="submit" busy={busy} className="justify-self-start">{s('gf_open')}</Button></form>} />
  // What is inside gives the page its colour. Up to three things stand as they are; more of them become a list of small pictures.
  const inside = gift.items.map(i => ({ ...i, x: scents.find(y => y.name === i.name) })), lead = inside.find(i => i.x?.own && !isSet(i.x))?.x, few = inside.length <= 3 && inside.every(i => i.x?.own)
  return <><Band full={!gift.open} field={lead ? fieldOf(lead) : inside.some(i => !i.x || i.x.own) ? 'mixed' : 'house'} name={gift.recipient ? s('gf_for', { x: gift.recipient }) : s('gf_t')}
      art={few ? <ul className="flex items-end justify-center gap-x-[6%] text-center text-lg">{inside.map(({ x, qty, name }, n) => <li key={n} className="grid min-w-0 justify-items-center gap-4"><Bottle scent={x!} eager sizes="(min-width: 1024px) 20vw, 45vw" className={cn('animate-[set-down_1s_var(--ease-pour)]', ['h-[min(30svh,48vw)] lg:h-[min(44svh,19rem)]', 'h-[min(30svh,46vw)] md:h-44 lg:h-56', 'h-[min(22svh,28vw)] md:h-28 lg:h-36'][inside.length - 1])} /><span>{qty} × {name}</span></li>)}</ul>
        : <ul className="flex flex-wrap gap-5 text-lg md:justify-end">{inside.map(({ x, qty, name }, n) => <li key={n} className="grid content-start gap-2">{x && <Thumb scent={x} className="w-32 ring-1 ring-current/25 lg:w-44" />}<span>{qty} × {name}</span></li>)}</ul>}>{gift.message && <blockquote className="max-w-[24ch] font-display text-4xl leading-tight text-(--word) lg:text-6xl">{gift.message}</blockquote>}
    <p role="status" className="font-bold">{gift.fulfil === 'pickup' ? s(gift.ready ? 'gf_ready' : 'gf_wait', { x: gift.store }) : gift.address === 'waiting' && gift.open ? s('gf_ask') : s(`gf_${gift.state}`)}</p>{!gift.open && <Button asChild className={onField}><Link href={to('collection')}>{s('see_collection')}</Link></Button>}</Band>
    {gift.open && <Address code={code} given={gift.address === 'given'} onDone={setGift} />}</>
}
/** The recipient's address goes straight to the packing team. The sender only sees that one arrived. */
function Address({ code, given, onDone }: { code: string; given: boolean; onDone: (g: GiftView) => void }) {
  const [name, setName] = useState(''), [address, setAddress] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  async function send() {
    if (address.trim().length < 12) { setError(s('e_ADDRESS')); document.getElementById('gift-address')?.focus(); return }
    setBusy(true); setError(''); try { onDone(await shop.post('gift', { code, address: address.trim(), ...(name.trim() ? { name: name.trim() } : {}) }) as GiftView); setDone(true); setAddress(''); setName('') } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <form noValidate className="grid max-w-xl gap-4 pt-12" onSubmit={e => { e.preventDefault(); send() }}><h2 className={sub}>{s(given ? 'gf_change' : 'gf_where')}</h2><p className="text-sm text-soft">{s('gf_private')}</p>{done && <Notice tone="good">{s('gf_saved')}</Notice>}
    <Field label={s('name')} optional><Input autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field><Field label={s('address')} error={error || undefined}><Textarea id="gift-address" autoComplete="street-address" maxLength={400} value={address} onChange={e => setAddress(e.target.value)} /></Field><Button type="submit" busy={busy} className="justify-self-start">{s('gf_send')}</Button></form>
}
