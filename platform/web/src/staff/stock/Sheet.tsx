import { useEffect, useRef, useState } from 'react'
import { ApiError, newKey, useView } from '../../lib/api.ts'
import type { KeyboardEvent } from 'react'
import type { Row } from '../../lib/api.ts'
import { commit, drop, hold, release, watchDraft } from '../../lib/unsure.ts'
import type { Slot } from '../../lib/unsure.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Field, Input, Notice, Ready, problem, thumb } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Dyed, Places, skuName, useChoices, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

const saved = (place: string): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem('rona.count.' + place) ?? '{}') } catch { return {} } }
/** What this tab has already sent for a place, so half a store is not counted twice. A new day starts empty. */
const counted = (place: string): Record<string, string> => { try { const x = JSON.parse(sessionStorage.getItem('rona.counted.' + place) ?? '{}'); return Date.now() - x.at < 12 * 3600000 ? x.n : {} } catch { return {} } }
/** Count a whole place in one go. The sheet names what should be here and never says how many. */
export function Sheet({ done }: { done: () => void }) {
  useLang(); const me = useMe(), pick = useChoices(), mine = me.grants.filter(g => ['warehouse', 'manager', 'cashier'].includes(g.role)), places = mine.some(g => g.location === '*') ? pick.location : pick.location.filter(l => mine.some(g => g.location === l.value)), [here, setPlace] = usePlace(places), d = useView('sheet', { location: here })
  return <div className="grid gap-4"><p className="max-w-prose text-sm text-soft">{t('cs.what')}</p><Places of={places} value={here} onChange={setPlace} />
    {here && <Ready of={d} empty={x => !x.items.length && t('cs.none')}>{x => <Rows key={here} place={here} lots={x.items} done={done} />}</Ready>}</div>
}
function Rows({ place, lots, done }: { place: string; lots: Row[]; done: () => void }) {
  const [n, set] = useState(() => saved(place)), [q, setQ] = useState(''), [most, setMost] = useState(100), [was, mark] = useState(() => counted(place)), [said, say] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null), [busy, setBusy] = useState(false), slots = useRef(new Map<string, Slot>()), filled = lots.filter(l => /^\d+$/.test(n[l.id] ?? ''))
  useEffect(() => { sessionStorage.setItem('rona.count.' + place, JSON.stringify(n)) }, [n, place])
  useEffect(() => { sessionStorage.setItem('rona.counted.' + place, JSON.stringify({ at: Date.now(), n: was })) }, [was, place])
  // A line whose answer got lost leaves the sheet once it turns out to be saved.
  useEffect(() => watchDraft('rona.count.' + place, () => set(saved(place))), [place])
  useEffect(() => { const all = slots.current; return () => { for (const s of all.values()) release(s.key) } }, [])
  const scanned = (code: string) => {
    const same = lots.filter(l => l.code.toLowerCase() === code.toLowerCase()), hits = same.length ? same : lots.filter(l => (l.codes as string[]).some(c => c.replace(/^0(?=\d{12}$)/, '') === code.replace(/^0(?=\d{12}$)/, '')))
    if (hits.length !== 1) { say({ tone: 'bad', text: t(hits.length ? 'cs.which' : 'cs.absent') }); return }
    const l = hits[0]; set(x => { const next = +(x[l.id] || 0) + 1; say({ tone: 'good', text: t('cs.plus', { name: `${skuName(l)} · ${l.code}`, n: num(next) }) }); return { ...x, [l.id]: String(next) } })
  }
  const send = async () => {
    setBusy(true); say(null); let sent = 0, bad: ApiError | null = null
    for (const l of filled) {
      const sig = `${l.id}:${n[l.id]}`, slot = slots.current.get(sig) ?? { key: newKey() }; slots.current.set(sig, slot)
      try { await commit('count.submit', { location: place, lot: l.id, counted: +n[l.id] }, slot, { about: `${place}:${l.id}`, draft: { store: 'rona.count.' + place, field: l.id }, same: true }); slots.current.delete(sig); set(({ [l.id]: _, ...rest }) => rest); mark(m => ({ ...m, [l.id]: n[l.id] })); sent++ } catch (e) {
        bad = e instanceof ApiError ? e : new ApiError('UNAVAILABLE')
        if (bad.code === 'UNSURE') { const key = slot.key; hold(key, x => { release(key); slots.current.delete(sig); if (x.state === 'saved') { drop(key); mark(m => ({ ...m, [l.id]: n[l.id] })); done() } say(x.state === 'saved' ? { tone: 'good', text: t('cs.sent', { n: num(1) }) } : { tone: 'bad', text: t('err.NOT_SAVED') }) }) }
        break
      }
    }
    setBusy(false); say(bad ? { tone: 'bad', text: `${problem(bad)} ${t('cs.left', { n: num(filled.length - sent) })}` } : { tone: 'good', text: t('cs.sent', { n: num(sent) }) }); done()
  }
  // Enter goes to the next line, and after the last one to the button, so nothing is sent by accident.
  const next = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key !== 'Enter') return; e.preventDefault(); const f = [...e.currentTarget.form!.querySelectorAll<HTMLElement>('ul input, button[type=submit]')]; f[f.indexOf(e.currentTarget) + 1]?.focus() }
  // Drawing every line of a large store would make typing slow on a phone.
  const word = q.trim().toLowerCase(), hits = word ? lots.filter(l => `${skuName(l)} ${l.code} ${l.sku_code}`.toLowerCase().includes(word)) : lots, drawn = hits.slice(0, most)
  const note = said && <Notice tone={said.tone}>{said.text}</Notice>
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (filled.length && !busy) send() }}><ScanBox raw many note={note} onCode={scanned} onProblem={text => say({ tone: 'bad', text })} /><div aria-live="polite">{note}</div>
    {lots.length > 30 && <Field label={t('lot.search')}><Input type="search" value={q} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} onChange={e => setQ(e.target.value)} /></Field>}{!hits.length && <p className="text-soft">{t('lot.nohit')}</p>}
    <ul className="border-t border-line">{drawn.map(l => <li key={l.id} className="flex items-center justify-between gap-3 border-b border-line py-2"><label htmlFor={'n' + l.id} className="min-w-0"><Dyed field={l.field}><b>{skuName(l)}</b></Dyed><br /><span className="text-sm text-soft">{l.code}{l.expiry ? ` · ${date(l.expiry)}` : ''}</span></label><span className="ml-auto">{was[l.id] !== undefined && <Badge tone="good">{t('cs.was', { n: num(+was[l.id]) })}</Badge>}</span><Input id={'n' + l.id} className="w-24 shrink-0 text-right tabular-nums" inputMode="numeric" enterKeyHint="next" autoComplete="off" onKeyDown={next} value={n[l.id] ?? ''} onChange={e => set({ ...n, [l.id]: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></li>)}</ul>
    {hits.length > drawn.length && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p role="status" className="text-sm text-soft">{t('more.of', { n: num(drawn.length), of: num(hits.length) })}</p><Button look="plain" size="sm" onClick={() => setMost(most + 100)}>{t('more.go')}</Button></div>}
    <div className="sticky bottom-0 grid bg-paper py-3"><Button type="submit" className={thumb} busy={busy} disabled={!filled.length}>{t('cs.send', { n: num(filled.length) })}</Button></div></form>
}
