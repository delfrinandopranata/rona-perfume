import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { lang } from '../../lib/lang.ts'
import { Button, Field, Notice, Select, Textarea } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import type { Order } from '../lib/types.ts'

export function ReviewForm({ line: l, secret, onDone }: { line: Order['lines'][number]; secret: string; onDone: () => void }) {
  const was = l.review && l.review.state !== 'retired' ? l.review : null, [rating, setRating] = useState(was ? String(was.rating) : ''), [text, setText] = useState(was?.text ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function send(remove = false) {
    if (!remove && (!rating || text.trim().length < 10)) { setError(s('rv_need')); return }
    setBusy(true); setError(''); try { await shop.post('review', { secret, slug: l.slug, ...(remove ? {} : { rating: Number(rating), text: text.trim(), lang: lang() }) }); if (remove) { setRating(''); setText('') } onDone() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  return <form noValidate className="grid max-w-2xl gap-3 border-t border-line pt-4" data-review={l.slug} onSubmit={e => { e.preventDefault(); send() }}><h4 className="font-display text-3xl text-wine">{l.name}</h4>
    {was && <Notice tone={was.state === 'approved' ? 'good' : was.state === 'rejected' ? 'bad' : 'plain'}>{s(`rv_${was.state as 'review' | 'approved' | 'rejected'}`)}</Notice>}
    <Field label={s('rv_rate')} className="max-w-xs"><Select value={rating} onChange={e => setRating(e.target.value)}><option value="">{s('rv_pick')}</option>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{s('rv_of', { n })}</option>)}</Select></Field>
    <Field label={s('rv_text')} hint={s('chars', { n: text.length, x: 600 })} error={error || undefined}><Textarea rows={4} maxLength={600} value={text} onChange={e => setText(e.target.value)} /></Field>
    <div className="flex flex-wrap gap-3"><Button type="submit" busy={busy}>{s(was ? 'rv_again' : 'rv_send')}</Button>{was && <Button look="quiet" disabled={busy} onClick={() => send(true)}>{s('rv_remove')}</Button>}</div></form>
}
