import { useEffect, useRef, useState } from 'react'
import { ApiError, newKey, staff, useView } from '../../lib/api.ts'
import type { KeyboardEvent } from 'react'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Field, Input, Notice, Ready, Select, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Dyed, skuName, useChoices, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

const saved = (place: string): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem('rona.count.' + place) ?? '{}') } catch { return {} } }
/** Count a whole place in one go. The sheet names what should be here and never says how many. */
export function Sheet({ done }: { done: () => void }) {
  useLang(); const me = useMe(), pick = useChoices(), mine = me.grants.filter(g => ['warehouse', 'manager', 'cashier'].includes(g.role)), places = mine.some(g => g.location === '*') ? pick.location : pick.location.filter(l => mine.some(g => g.location === l.value)), [here, setPlace] = usePlace(places), d = useView('sheet', { location: here })
  return <div className="grid gap-4"><p className="max-w-prose text-sm text-soft">{t('cs.what')}</p><Field label={t('f.location')} className="max-w-sm"><Select value={here} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
    {here && <Ready of={d} empty={x => !x.items.length && t('cs.none')}>{x => <Rows key={here} place={here} lots={x.items} done={done} />}</Ready>}</div>
}
function Rows({ place, lots, done }: { place: string; lots: Row[]; done: () => void }) {
  const [n, set] = useState(() => saved(place)), [said, say] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null), [busy, setBusy] = useState(false), keys = useRef(new Map<string, string>()), filled = lots.filter(l => /^\d+$/.test(n[l.id] ?? ''))
  useEffect(() => { sessionStorage.setItem('rona.count.' + place, JSON.stringify(n)) }, [n, place])
  const scanned = (code: string) => {
    const same = lots.filter(l => l.code.toLowerCase() === code.toLowerCase()), hits = same.length ? same : lots.filter(l => (l.codes as string[]).some(c => c.replace(/^0(?=\d{12}$)/, '') === code.replace(/^0(?=\d{12}$)/, '')))
    if (hits.length !== 1) { say({ tone: 'bad', text: t(hits.length ? 'cs.which' : 'cs.absent') }); return }
    const l = hits[0]; set(x => { const next = +(x[l.id] || 0) + 1; say({ tone: 'good', text: t('cs.plus', { name: `${skuName(l)} · ${l.code}`, n: num(next) }) }); return { ...x, [l.id]: String(next) } })
  }
  const send = async () => {
    setBusy(true); let sent = 0, bad: ApiError | null = null; const left = { ...n }
    for (const l of filled) { const sig = `${l.id}:${n[l.id]}`, key = keys.current.get(sig) ?? newKey(); keys.current.set(sig, key); try { await staff.do('count.submit', { location: place, lot: l.id, counted: +n[l.id] }, key); keys.current.delete(sig); delete left[l.id]; sent++ } catch (e) { bad = e instanceof ApiError ? e : new ApiError('UNAVAILABLE'); break } }
    set(left); setBusy(false); say(bad ? { tone: 'bad', text: `${problem(bad)} ${t('cs.left', { n: num(filled.length - sent) })}` } : { tone: 'good', text: t('cs.sent', { n: num(sent) }) }); done()
  }
  // Enter goes to the next line, and after the last one to the button, so nothing is sent by accident.
  const next = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key !== 'Enter') return; e.preventDefault(); const f = [...e.currentTarget.form!.querySelectorAll<HTMLElement>('ul input, button[type=submit]')]; f[f.indexOf(e.currentTarget) + 1]?.focus() }
  const note = said && <Notice tone={said.tone}>{said.text}</Notice>
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (filled.length && !busy) send() }}><ScanBox raw many note={note} onCode={scanned} onProblem={text => say({ tone: 'bad', text })} /><div aria-live="polite">{note}</div>
    <ul className="border-t border-line">{lots.map(l => <li key={l.id} className="flex items-center justify-between gap-3 border-b border-line py-2"><label htmlFor={'n' + l.id} className="min-w-0"><Dyed field={l.field}><b>{skuName(l)}</b></Dyed><br /><span className="text-sm text-soft">{l.code}{l.expiry ? ` · ${date(l.expiry)}` : ''}</span></label><Input id={'n' + l.id} className="w-24 shrink-0 text-right tabular-nums" inputMode="numeric" enterKeyHint="next" autoComplete="off" onKeyDown={next} value={n[l.id] ?? ''} onChange={e => set({ ...n, [l.id]: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></li>)}</ul>
    <div className="sticky bottom-0 bg-paper py-3"><Button type="submit" busy={busy} disabled={!filled.length}>{t('cs.send', { n: num(filled.length) })}</Button></div></form>
}
