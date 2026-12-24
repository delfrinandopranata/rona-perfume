import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { Button, Field, Input } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import type { GiftView } from '../lib/types.ts'
import { Head } from '../parts.tsx'

export function Gift() {
  const [code, set] = useState(''), [gift, setGift] = useState<GiftView | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function open() { const c = code.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!c) { setError(s('gf_bad')); return } setBusy(true); setError(''); try { setGift(await shop.post('gift', { code: c }) as GiftView) } catch (x) { const e = asError(x); setError(e.status === 404 || e.code === 'INPUT' ? s('gf_bad') : explain(e)) } finally { setBusy(false) } }
  if (gift) return <Head title={gift.recipient ? s('gf_for', { x: gift.recipient }) : s('gf_t')}><div role="status" className="grid max-w-xl gap-5 bg-wash p-6">{gift.message && <blockquote className="font-display text-3xl leading-tight text-wine">{gift.message}</blockquote>}<ul>{gift.items.map((i, n) => <li key={n}>{i.qty} × {i.name}</li>)}</ul><p className="font-bold">{s(gift.ready ? 'gf_ready' : 'gf_wait', { x: gift.store })}</p></div></Head>
  return <Head title={s('gf_t')} lead={s('gf_b')}><form noValidate className="grid max-w-md gap-4 pt-4" onSubmit={e => { e.preventDefault(); open() }}><Field label={s('pickup_code')} error={error || undefined}><Input autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} value={code} onChange={e => set(e.target.value)} /></Field><Button type="submit" busy={busy} className="justify-self-start">{s('gf_open')}</Button></form></Head>
}
