import { useState } from 'react'
import { shop } from '../../lib/api.ts'
import { lang, t } from '../../lib/lang.ts'
import { Button, Check, Field, Notice, Select, Textarea } from '../../ui/index.tsx'
import { asError, explain } from '../context.tsx'
import { s } from '../lang.ts'
import { Said, wears, worn } from '../browse/ReviewList.tsx'
import { Faults } from '../parts.tsx'
import type { Order, Wear } from '../lib/types.ts'

export function ReviewForm({ line: l, secret, onDone }: { line: Order['lines'][number]; secret: string; onDone: () => void }) {
  const was = l.review && l.review.state !== 'retired' ? l.review : null, [rating, setRating] = useState(was ? String(was.rating) : ''), [text, setText] = useState(was?.text ?? ''), [wear, setWear] = useState<Wear[]>(was?.wear ?? []), [busy, setBusy] = useState(false), [error, setError] = useState(''), [need, setNeed] = useState(0), short = text.trim().length < 10
  async function send(remove = false) {
    if (!remove && (!rating || short)) { setNeed(n => n + 1); return }
    setNeed(0)
    setBusy(true); setError(''); try { await shop.post('review', { secret, slug: l.slug, ...(remove ? {} : { rating: Number(rating), text: text.trim(), wear, lang: lang() }) }); if (remove) { setRating(''); setText(''); setWear([]) } onDone() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false) }
  }
  // What was sent stands as words. The form stays folded, so a long order is not a wall of empty fields above the returns.
  return <article className="grid max-w-2xl gap-3 border-t border-line pt-4"><h3 className="font-display text-3xl text-wine">{l.name}</h3>
    {was && <Notice tone={was.state === 'approved' ? 'good' : was.state === 'rejected' ? 'bad' : 'plain'}>{s(`rv_${was.state as 'review' | 'approved' | 'rejected'}`)}</Notice>}
    {was && <blockquote><b>{s('rv_of', { n: was.rating })}</b><p className="max-w-[60ch] break-words whitespace-pre-line">{was.text}</p>{was.wear.length > 0 && <p className="text-sm text-soft">{worn(was.wear)}</p>}</blockquote>}{was?.answer && <Said>{was.answer}</Said>}
    <details key={was ? was.state + was.rating + was.text + was.wear : ''}><summary className="min-h-11 cursor-pointer py-2 font-bold text-wine">{s(was ? 'rv_edit' : 'rv_open')}<span className="sr-only">, {l.name}</span></summary><form noValidate className="grid gap-3 pt-2" data-review={l.slug} onSubmit={e => { e.preventDefault(); send() }}><Faults sent={need} of={[...(rating ? [] : [[`rate-${l.slug}`, `${s('rv_rate')}: ${s('rt_need')}`]]), ...(short ? [[`text-${l.slug}`, `${s('rv_text')}: ${s('rv_need')}`]] : [])] as [string, string][]} />
    <Field label={s('rv_rate')} className="max-w-xs" error={need > 0 && !rating ? s('rt_need') : undefined}><Select id={`rate-${l.slug}`} value={rating} onChange={e => setRating(e.target.value)}><option value="">{s('rv_pick')}</option>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{s('rv_of', { n })}</option>)}</Select></Field>
    <Field label={s('rv_text')} hint={s('chars', { n: text.length, x: 600 })} error={need > 0 && short ? s('rv_need') : undefined}><Textarea autoComplete="off" id={`text-${l.slug}`} rows={4} maxLength={600} value={text} onChange={e => setText(e.target.value)} /></Field>
    <fieldset className="grid min-w-0"><legend className="text-sm font-bold">{s('rv_wear')} <span className="font-normal text-soft">({t('optional')})</span></legend><div className="flex flex-wrap gap-x-6">{wears.map(w => <Check key={w} label={s(`wear_${w}`)} checked={wear.includes(w)} onChange={e => setWear(l => e.target.checked ? [...l, w] : l.filter(x => x !== w))} />)}</div></fieldset>
    {error && <Notice tone="bad">{error}</Notice>}<div className="flex flex-wrap gap-3"><Button type="submit" busy={busy}>{s(was ? 'rv_again' : 'rv_send')}</Button>{was && <Button look="quiet" disabled={busy} onClick={() => send(true)}>{s('rv_remove')}</Button>}</div></form></details></article>
}
