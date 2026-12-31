import { useEffect, useRef, useState } from 'react'
import { shop } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { Button, Notice } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import type { Order } from '../lib/types.ts'

/** The customer tells the store that the money is on its way, and how. It asks the store to look, and pays for nothing. */
export function Sent({ o, tz, secret, done }: { o: Order; tz: string; secret: string; done: () => void }) {
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), by = o.routes.find(r => r.kind === o.sent?.kind)?.label ?? ''
  // The button that was pressed goes away, so the keyboard goes on at the one that took its place.
  const box = useRef<HTMLDivElement>(null), mine = useRef(false), kind = o.sent?.kind; useEffect(() => { if (mine.current) { mine.current = false; box.current?.querySelector('button')?.focus() } }, [kind])
  async function tell(kind?: string) { setBusy(kind ?? 'no'); setError(''); try { await shop.post('sent', { secret, ...(kind ? { kind } : {}) }); mine.current = true; done() } catch (e) { setError(explain(asError(e))) } finally { setBusy('') } }
  return <div ref={box} className="grid gap-3" data-sent={o.sent?.kind ?? ''}>{error && <Notice tone="bad">{error}</Notice>}{o.sent && <Notice tone="good">{s('ps_said', { x: dateTime(o.sent.at, tz), y: by })}</Notice>}
    {o.sent ? <Button look="plain" className="justify-self-start" busy={busy === 'no'} onClick={() => tell()}>{s('ps_undo')}</Button> : <><p id="sent-ask">{s('ps_ask')}</p><div role="group" aria-labelledby="sent-ask" className="flex flex-wrap gap-2">{o.routes.map(r => <Button key={r.kind} look="plain" busy={busy === r.kind} disabled={!!busy} onClick={() => tell(r.kind)}>{s('ps_with', { x: r.label })}</Button>)}</div></>}</div>
}
