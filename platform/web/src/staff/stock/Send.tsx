import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, Select, problem, thumb } from '../../ui/index.tsx'
import { may, useMe } from '../me.ts'
import { skuName, useChoices, useDraft, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'
import { count, tooLate } from './Lots.tsx'

/** Send stock from the place someone works in, without looking up the lot page first. */
export function Send({ start, done }: { start?: boolean; done: () => void }) {
  useLang(); const me = useMe(), [open, set] = useState(!!start)
  if (!may(me, 'transfer.send')) return null
  return <><Button onClick={() => set(true)}>{t('tr.go')}</Button><Dialog keeps open={open} onClose={() => set(false)} title={t('tr.go')}><Form done={() => { set(false); done() }} /></Dialog></>
}
function Form({ done }: { done: () => void }) {
  const me = useMe(), pick = useChoices(), places = pick.location.filter(l => may(me, 'transfer.send', l.value)), [from, setFrom] = usePlace(places), d = useView('lots', { at: from, n: 1000 }, 0, !!from), { v: { lot, goal, qty }, set, clear, note, draft } = useDraft('rona.draft.send', { lot: '', goal: '', qty: '' }, x => !!(x.lot || x.qty)), [miss, setMiss] = useState(''), act = useDo(() => { clear(); done() }, draft)
  const setLot = (lot: string) => set(x => ({ ...x, lot })), setGoal = (goal: string) => set(x => ({ ...x, goal })), setQty = (qty: string) => set(x => ({ ...x, qty }))
  const lots = ((d.data?.items ?? []) as Row[]).filter(l => l.state === 'released' && count(l, from, 'available') > 0), checking = ((d.data?.items ?? []) as Row[]).filter(l => l.state === 'quarantine').reduce((a, l) => a + count(l, from, 'quarantine'), 0), chosen = lots.find(l => l.id === lot), here = chosen ? count(chosen, from, 'available') : 0, /** What is kept for a channel stays here. */ room: number = chosen && !tooLate(chosen) ? d.data?.room?.[chosen.sku] ?? here : here, free = Math.min(here, room), says = t(free < here ? 'tr.from.room' : 'tr.from.free', { n: num(free) }), targets = pick.targets(from), to = targets.find(x => x.value === goal)?.value ?? (targets.length === 1 ? targets[0].value : ''), n = /^\d+$/.test(qty) ? +qty : 0
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); if (chosen && to && n > 0 && n <= free) act.run('transfer.send', { lot, from, to, qty: n }) }}>
    {note}{places.length > 1 && <Field label={t('lot.from')}><Select value={from} onChange={e => { setFrom(e.target.value); setLot(''); setGoal('') }}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>}
    {from && pick.ready && !targets.length ? <Notice>{t('tr.nowhere')}</Notice> : from && d.data && !lots.length ? <Notice>{t('tr.nolots')}{checking > 0 && ' ' + t('tr.checking', { n: num(checking) })}</Notice> : from && <>
      <ScanBox raw label={t('pk.lot')} onCode={c => { const hit = lots.find(l => l.code.toLowerCase() === c.toLowerCase()); setMiss(hit ? '' : t('tr.nolot')); if (hit) setLot(hit.id) }} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}
      <Field label={t('f.lot')}><Select value={lot} onChange={e => { setMiss(''); setLot(e.target.value) }}><option value="">{t('choose')}</option>{lots.map(l => <option key={l.id} value={l.id}>{skuName(l)} · {l.code}</option>)}</Select></Field>
      <Field label={t('lot.to')}><Select value={to} onChange={e => setGoal(e.target.value)}><option value="">{t('choose')}</option>{targets.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
      <Field label={t('f.units')} hint={chosen ? says : undefined} error={n > free && chosen ? says : undefined}><Input inputMode="numeric" autoComplete="off" value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, '').slice(0, 6))} /></Field></>}
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<Button type="submit" busy={act.busy} need={[!from && t('lot.from'), !chosen && t('f.lot'), !to && t('lot.to'), (n < 1 || (!!chosen && n > free)) && t('f.units')]} className={thumb}>{t('tr.go')}</Button></form>
}
