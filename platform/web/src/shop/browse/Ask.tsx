import { useEffect, useRef, useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import { lang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Badge, Button, Field, Notice, Textarea } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { addTold, loadAsks, newKey, saveAsks } from '../lib/device.ts'
import type { Asked } from '../lib/device.ts'
import { href } from '../lib/route.ts'
import type { Question, Scent } from '../lib/types.ts'
import { sub } from '../parts.tsx'

/** A question to the chosen store before buying. The key to the answer stays on this device, so nobody has to give a name or a contact. */
export function Ask({ scent }: { scent: Scent }) {
  const { market, store, storeName, route, say, scents } = useShop(), [all, setAll] = useState(() => loadAsks(localStorage)), mine = all.filter(a => a.market === market && a.slug === scent.slug), head = useRef<HTMLHeadingElement>(null)
  const got = useLoad<{ a: Asked; q: Question | null }[]>(async () => { if (!mine.length) return []; const { items } = await shop.post('asked', { secrets: mine.map(a => a.key) }) as { items: (Question | null)[] }; return mine.map((a, i) => ({ a, q: items[i] ?? null })) }, [mine.map(a => a.key).join()], 60)
  const [note, setNote] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(''), [key, setKey] = useState(newKey), rows = (got.data ?? []).flatMap(({ a, q }) => q && mine.some(x => x.key === a.key) ? [{ a, q }] : []), lost = (got.data ?? []).filter(x => !x.q).map(x => x.a.key), full = all.length >= 10
  useEffect(() => { for (const { q } of rows) addTold(localStorage, q.answered) }, [rows.map(x => x.q.answered).join()])
  // The front page leads here once there is an answer.
  const led = route.query === 'ask', there = rows.length > 0; useEffect(() => { if (led && there) { head.current?.focus({ preventScroll: true }); head.current?.scrollIntoView() } }, [led, there])
  // What another tab asked meanwhile stays.
  const keep = (change: (l: Asked[]) => Asked[]) => { const next = change(loadAsks(localStorage)); saveAsks(localStorage, next); setAll(next) }
  // A question that the store no longer keeps gives its place back.
  useEffect(() => { if (lost.length) keep(l => l.filter(a => !lost.includes(a.key))) }, [lost.join()])
  // The same key goes along when an attempt is repeated, so a lost answer never sends a question twice.
  const send = async () => { if (!note.trim()) return; setBusy('send'); setError(''); try { await shop.post('ask', { market, location: store, slug: scent.slug, note: note.trim(), lang: lang(), secret: key }); keep(l => [{ key, market, slug: scent.slug }, ...l]); setKey(newKey()); setNote(''); say(s('qa_sent', { x: storeName })) } catch (e) { setError(explain(asError(e))) } finally { setBusy('') } }
  const drop = async (a: Asked) => { setBusy(a.key); setError(''); try { await shop.post('unask', { secret: a.key }); keep(l => l.filter(x => x.key !== a.key)); say(s('qa_gone')) } catch (e) { setError(explain(asError(e))) } finally { setBusy('') } }
  return <section className="mt-12 grid gap-x-16 gap-y-6 border-t border-line pt-6 lg:grid-cols-2"><div className="grid content-start gap-4"><h2 ref={head} tabIndex={-1} className={`scroll-mt-20 ${sub}`}>{s('qa_t', { x: scent.name })}</h2><p className="max-w-[60ch]">{s('qa_b', { x: storeName })}</p>
      {full ? <><p>{s('qa_full')}</p><ul className="flex flex-wrap gap-x-5">{[...new Map(all.map(a => [a.market + a.slug, a])).values()].map(a => <li key={a.market + a.slug}><Link href={href({ market: a.market, lang: lang() }, 'scent', a.slug, 'ask')} className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{scents.find(x => x.slug === a.slug)?.name ?? a.slug}{a.market !== market && `, ${s(a.market)}`}</Link></li>)}</ul></> : <form className="grid max-w-2xl gap-4" onSubmit={e => { e.preventDefault(); send() }}><Field label={s('question')}><Textarea autoComplete="off" rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field><Button type="submit" className="justify-self-start" disabled={!note.trim() || !store} busy={busy === 'send'}>{s('send')}</Button></form>}
      {error && <Notice tone="bad">{error}</Notice>}{got.error && <Notice tone="warn">{explain(got.error)}</Notice>}</div>
    {rows.length > 0 && <ul className="grid content-start gap-4">{rows.map(({ a, q }) => <li key={a.key} className="grid gap-2 border-t border-line pt-3 lg:first:border-0 lg:first:pt-0"><div className="flex flex-wrap items-start justify-between gap-3"><p className="min-w-0 flex-1 break-words whitespace-pre-line">{q.note.slice(scent.name.length + 2)}</p><Badge tone={q.answer || q.state === 'closed' ? 'good' : 'warn'}>{s(q.answer ? 'qa_done' : `q_${q.state}`)}</Badge></div>
      {q.answer && <p className="border-l-2 border-wine pl-3 break-words whitespace-pre-line"><b className="block text-sm">{s('q_answer')}</b>{q.answer}</p>}<Button look="plain" size="sm" className="min-h-11 justify-self-start" busy={busy === a.key} onClick={() => drop(a)}>{s('qa_drop')}</Button></li>)}</ul>}</section>
}
