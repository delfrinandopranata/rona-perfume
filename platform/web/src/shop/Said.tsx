import { useRef, useState } from 'react'
import { shop } from '../lib/api.ts'
import { Button, Field, Notice, Textarea } from '../ui/index.tsx'
import { asError, explain, useShop } from './context.tsx'
import { s } from './lang.ts'
import type { Talk } from './lib/types.ts'

const Words = ({ by, children }: { by: 'store' | 'me'; children: string }) => <p className={'break-words whitespace-pre-line ' + (by === 'store' ? 'border-l-2 border-wine pl-3' : '')}><b className="block text-sm">{s(by === 'store' ? 'q_answer' : 'wb_you')}</b>{children}</p>
/** Everything said after the question, in order. The customer can write back while an answer stands. */
export function Said({ of, id, secret, about, done }: { of: Talk; /** Which request of an order or a customer. A question about a perfume has a key of its own. */ id?: string; secret: string; /** Tells the buttons of several requests apart. */ about: string; done: () => void }) {
  const { say } = useShop(), [open, setOpen] = useState(false), [note, setNote] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), first = useRef<HTMLButtonElement>(null), all = useRef<HTMLDivElement>(null)
  async function post(act: 'again' | 'helped', told: string) { setBusy(act); setError(''); try { await shop.post(act, { secret, ...(id ? { id } : {}), ...(act === 'again' ? { note: note.trim() } : {}) }); setNote(''); setOpen(false); say(told); all.current?.focus({ preventScroll: true }) } catch (e) { setError(explain(asError(e))) } finally { setBusy(''); done() } }
  if (!of.answer && !of.talk.length) return null
  return <div ref={all} tabIndex={-1} className="grid min-w-0 basis-full justify-items-start gap-3">{of.talk.map((x, i) => <Words key={i} by={i % 2 ? 'me' : 'store'}>{x}</Words>)}{of.answer && <Words by="store">{of.answer}</Words>}
    {!open && (of.more || of.ends) && <div className="flex flex-wrap gap-3">{of.ends && <Button look="plain" size="sm" className="min-h-11" busy={busy === 'helped'} aria-label={`${s('wb_helped')}: ${about}`} onClick={() => post('helped', s('wb_done'))}>{s('wb_helped')}</Button>}{of.more && <Button ref={first} look="plain" size="sm" className="min-h-11" aria-label={`${s('wb_open')}: ${about}`} onClick={() => setOpen(true)}>{s('wb_open')}</Button>}</div>}{!open && error && <Notice tone="bad">{error}</Notice>}
    {open && <form className="grid w-full max-w-2xl gap-3" onSubmit={e => { e.preventDefault(); if (note.trim()) post('again', s('wb_sent')) }}><Field label={s('wb_note')} hint={s('chars', { n: note.length, x: 500 })}><Textarea autoFocus autoComplete="off" rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field>{error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-3"><Button type="submit" busy={busy === 'again'} disabled={!note.trim()}>{s('send')}</Button><Button look="plain" onClick={() => { setOpen(false); setError(''); requestAnimationFrame(() => first.current?.focus()) }}>{s('wb_no')}</Button></div></form>}</div>
}
