import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { Button, Field, Input, Notice, Textarea } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import type { GiftView } from '../lib/types.ts'
import { sub } from '../parts.tsx'
import { Band } from '../stage.tsx'

export function Gift() {
  const [code, set] = useState(''), [gift, setGift] = useState<GiftView | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const at = () => document.getElementById('gift-code')?.focus()
  async function open() { const c = code.toUpperCase().replace(/[^A-Z0-9-]/g, ''); if (!c) { setError(s('gf_bad')); at(); return } setBusy(true); setError(''); try { setGift(await shop.post('gift', { code: c }) as GiftView); set(c); scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }) } catch (x) { const e = asError(x); setError(e.status === 404 || e.code === 'INPUT' ? s('gf_bad') : explain(e)); at() } finally { setBusy(false) } }
  if (!gift) return <Band field="mixed" name={s('gf_t')} lead={s('gf_b')} art={<form noValidate data-field="paper" className="grid gap-4 rounded-lg bg-(--field) p-5 text-(--on) sm:p-6" onSubmit={e => { e.preventDefault(); open() }}><Field label={s('gf_code')} error={error || undefined}><Input id="gift-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} value={code} onChange={e => { set(e.target.value); setError('') }} /></Field><Button type="submit" busy={busy} className="justify-self-start">{s('gf_open')}</Button></form>} />
  return <><Band field="mixed" name={gift.recipient ? s('gf_for', { x: gift.recipient }) : s('gf_t')}>{gift.message && <blockquote className="max-w-[24ch] font-display text-4xl leading-tight text-(--word) sm:text-6xl">{gift.message}</blockquote>}<ul className="grid gap-1 text-lg">{gift.items.map((i, n) => <li key={n}>{i.qty} × {i.name}</li>)}</ul>
    <p role="status" className="font-bold">{gift.fulfil === 'pickup' ? s(gift.ready ? 'gf_ready' : 'gf_wait', { x: gift.store }) : gift.address === 'waiting' && gift.open ? s('gf_ask') : s(`gf_${gift.state}`)}</p></Band>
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
