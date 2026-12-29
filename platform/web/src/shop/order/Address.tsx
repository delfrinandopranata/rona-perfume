import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Field, Input, Notice, Textarea, cn } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import { sub } from '../parts.tsx'

/** An address goes straight to the packing team. The page never shows one that was given before. */
export function AddressForm({ title, about, nameHint, className, send }: { title?: ReactNode; about: string; nameHint?: string; className?: string; send: (x: { address: string; name?: string }) => Promise<unknown> }) {
  const id = useId(), [name, setName] = useState(''), [address, setAddress] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false)
  async function save() {
    setDone(false); if (address.trim().length < 12) { setError(s('e_ADDRESS')); document.getElementById(id)?.focus(); return }
    setBusy(true); setError(''); try { await send({ address: address.trim(), ...(name.trim() ? { name: name.trim() } : {}) }); setDone(true); setAddress(''); setName('') } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <form noValidate data-address className={cn('grid gap-4', className)} onSubmit={e => { e.preventDefault(); save() }}>{title && <h2 className={sub}>{title}</h2>}<p className="text-sm text-soft">{about}</p>{done && <Notice tone="good">{s('gf_saved')}</Notice>}
    <Field label={s('name')} optional hint={nameHint}><Input autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field><Field label={s('address')} error={error || undefined}><Textarea id={id} autoComplete="street-address" maxLength={400} value={address} onChange={e => { setAddress(e.target.value); setError('') }} /></Field><Button type="submit" busy={busy} className="justify-self-start">{s('gf_send')}</Button></form>
}
