import { useRef, useState } from 'react'
import { shop } from '../../lib/api.ts'
import { Button, Check, Field, Input, Notice, Textarea } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Order } from '../lib/types.ts'

/** The card and wrapping of an order that nobody has prepared yet. It opens with what the store has now. */
export function GiftCard({ gift, secret, done }: { gift: Order['gift']; secret: string; done: () => void }) {
  const { say } = useShop(), head = useRef<HTMLElement>(null), [open, setOpen] = useState(false), [wrap, setWrap] = useState(gift?.wrap ?? true), [recipient, setRecipient] = useState(gift?.recipient ?? ''), [message, setMessage] = useState(gift?.message ?? ''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function save() {
    const to = recipient.trim(), words = message.trim(); setBusy(true); setError(''); try { await shop.post('card', { secret, wrap, ...(to ? { recipient: to } : {}), ...(words ? { message: words } : {}) }); say(s(wrap || to || words ? 'gk_ok' : 'gk_off')); setOpen(false); head.current?.focus(); done() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <details className="border-t border-line py-3" data-gift open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary ref={head} className="min-h-11 cursor-pointer content-center font-bold text-wine">{s(gift ? 'gk_edit' : 'gk_add')}</summary>
    <form noValidate className="grid max-w-xl gap-4 py-3" onSubmit={e => { e.preventDefault(); save() }}><p className="text-sm text-soft">{s('gk_b')}</p>{error && <Notice tone="bad">{error}</Notice>}<Check label={s('wrap')} checked={wrap} onChange={e => setWrap(e.target.checked)} />
      <Field label={s('recipient')} optional><Input maxLength={80} autoComplete="off" value={recipient} onChange={e => setRecipient(e.target.value)} /></Field><Field label={s('message')} optional hint={s('chars', { n: message.length, x: 160 })}><Textarea autoComplete="off" maxLength={160} value={message} onChange={e => setMessage(e.target.value)} /></Field><p className="text-sm text-soft">{s('gift_note')}</p><Button type="submit" busy={busy} className="justify-self-start">{s('save')}</Button></form></details>
}
