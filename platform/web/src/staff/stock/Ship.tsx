// One shipment with many products. Quantities start at what the store will run short of. The lot that ends first goes first, but none that no till can sell any more.
import { useMemo, useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, Outcome, Select, Waiting, thumb } from '../../ui/index.tsx'
import { say } from '../office/parts.tsx'
import { may, useMe } from '../me.ts'
import { skuName, useChoices, usePlace } from '../parts/index.tsx'
import { count, tooLate } from './Lots.tsx'
import { shares } from './shares.ts'

type Way = { from: string; to: string; /** Only this product. */ sku?: string; /** For another store, by way of the warehouse. */ back?: boolean }
export function Ship({ done, way, size, label = t('fs.go') }: { done: () => void; label?: string; /** From one place to another, already chosen. */ way?: Way; size?: 'sm' }) {
  const me = useMe(), [open, set] = useState(false)
  return may(me, 'transfer.load', way?.from) ? <><Button look="plain" size={size} onClick={() => set(true)}>{label}</Button><Dialog open={open} onClose={() => set(false)} title={label}>{open && <Form way={way} done={() => { set(false); say(t('saved')); done() }} />}</Dialog></> : null
}
function Form({ done, way }: { done: () => void; way?: Way }) {
  const me = useMe(), pick = useChoices(), places = pick.location.filter(l => may(me, 'transfer.load', l.value)), [usual, setFrom] = usePlace(places), [first, setFirst] = useState(way?.from ?? ''), from = first || usual, [goal, setGoal] = useState(way?.to ?? ''), lots = useView('lots', { at: from, state: 'released', n: 1000 }, 0, !!from), short = useView('reorder', { lead: 14 }), [typed, type] = useState<Record<string, string>>({}), act = useDo(done)
  const targets = pick.targets(from), to = targets.find(x => x.value === goal)?.value ?? (targets.length === 1 ? targets[0].value : '')
  const goods = useMemo(() => { const by = new Map<string, { sku: Row; lots: { id: string; code: string; expiry: number | null; free: number }[]; free: number; kept?: boolean }>(); for (const l of (lots.data?.items ?? []) as Row[]) { const free = count(l, from, 'available'); if (!free || tooLate(l) || way?.sku && l.sku !== way.sku) continue; const g = by.get(l.sku) ?? { sku: l, lots: [], free: 0 }; g.lots.push({ id: l.id, code: l.code, expiry: l.expiry, free }); g.free += free; by.set(l.sku, g) } /* What is kept for a channel stays here, and one such product would stop the whole shipment. */ for (const [id, g] of by) { const room = lots.data?.room?.[id]; if (room < g.free) { g.free = room; g.kept = true } } return by }, [lots.data, from, way?.sku])
  // Two weeks until the next shipment and one week to spare, the same sum as on the reorder page.
  // Someone who works in the warehouse only does not read the store's own row, so the sum for this way comes first.
  const wish = useMemo(() => new Map<string, number>(([...short.data?.send ?? [], ...short.data?.back ?? []] as Row[]).find(r => r.from === from && r.to === to)?.lines.map((l: Row) => [l.sku as string, l.units as number]) ?? ((short.data?.items ?? []) as Row[]).filter(r => r.location === to).map(r => [r.sku as string, Math.max(0, Math.ceil((r.demand + (r.cut ?? 0)) / 28 * 21) - r.free - r.transit)])), [short.data, from, to])
  const rows = [...goods].map(([id, g]) => ({ id, ...g, want: Math.min(g.free, wish.get(id) ?? 0) })).sort((a, b) => b.want - a.want || skuName(a.sku).localeCompare(skuName(b.sku))), asked = (r: typeof rows[number]) => typed[r.id] ?? (r.want ? String(r.want) : ''), over = rows.filter(r => +asked(r) > r.free), sent = rows.flatMap(r => +asked(r) > 0 ? shares(r.lots, +asked(r)) : []), units = sent.reduce((a, l) => a + l.qty, 0)
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run('transfer.load', { from, to, rows: sent.map(l => ({ lot: l.id, qty: l.qty })) }) }}>
    <div className="grid gap-4 sm:grid-cols-2">{places.length > 1 && <Field label={t('lot.from')}><Select value={from} onChange={e => { setFirst(''); setFrom(e.target.value); setGoal(''); type({}) }}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>}
      {from && targets.length > 0 && <Field label={t('lot.to')}><Select value={to} onChange={e => { setGoal(e.target.value); type({}) }}><option value="">{t('choose')}</option>{targets.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>}</div>
    {from && pick.ready && !targets.length ? <Notice>{t('tr.nowhere')}</Notice> : from && to && (!lots.data || !short.data && !short.error ? <Waiting /> : !rows.length ? <Notice>{t('tr.nolots')}</Notice> : <>{!way?.sku && <p className="text-sm text-soft">{t(way?.back ? 'ro.back.form' : 'fs.what')}</p>}<ul className="grid">{rows.map(r => { const n = +asked(r) || 0, take = n > 0 && n <= r.free ? shares(r.lots, n) : []
      return <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_6rem] items-start gap-3 border-t border-line py-2"><span className="min-w-0"><b>{skuName(r.sku)}</b><span className="block text-sm text-soft">{t(r.kept ? 'tr.from.room' : 'tr.from.free', { n: num(r.free) })}</span>{take.map(l => <span key={l.id} className="block text-sm">{num(l.qty)} × {l.code}{l.expiry ? ` · ${date(l.expiry)}` : ''}</span>)}</span><Input aria-label={`${t('f.units')}: ${skuName(r.sku)}`} aria-invalid={n > r.free || undefined} inputMode="numeric" autoComplete="off" value={asked(r)} onChange={e => type(x => ({ ...x, [r.id]: e.target.value.replace(/\D/g, '').slice(0, 6) }))} /></li> })}</ul>
      {over.length > 0 && <Notice tone="bad">{t('fs.over', { list: over.slice(0, 5).map(r => skuName(r.sku)).join(', ') })}</Notice>}{sent.length > 300 && <Notice tone="bad">{t('fs.max', { max: num(300) })}</Notice>}<p className="font-bold">{t('fs.sum', { lots: num(sent.length), units: num(units) })}</p></>)}
    {act.error && <Outcome of={act} />}<Button type="submit" busy={act.busy} className={thumb} need={[!from && t('lot.from'), !to && t('lot.to'), (!sent.length || over.length > 0 || sent.length > 300) && t('f.units')]}>{t('fs.send')}</Button></form>
}
/** Everything under way to one place that arrived in full, in one press after the goods were counted. */
export function Arrived({ rows, done }: { rows: Row[]; done: () => void }) {
  const me = useMe(), pick = useChoices(), [at, set] = useState<string | null>(null), act = useDo(() => { set(null); say(t('saved')); done() }), by = new Map<string, Row[]>()
  for (const r of rows) if (r.state === 'sent' && may(me, 'transfer.take', r.to_loc)) by.set(r.to_loc, [...by.get(r.to_loc) ?? [], r])
  const now = (at ? by.get(at) ?? [] : []).slice(0, 300)
  return <>{[...by].filter(([, l]) => l.length > 1).map(([to, l]) => <Notice key={to} title={t('fs.under', { n: num(l.length), place: pick.place(to) })} action={<Button size="sm" onClick={() => { act.clear(); set(to) }}>{t('fs.all')}</Button>} />)}
    <Dialog open={!!at} onClose={() => set(null)} title={t('fs.all')}><p>{t('fs.all.what')}</p><ul className="max-h-80 overflow-y-auto rounded-md border border-line px-3" tabIndex={0} aria-label={t('tr.title')}>{now.map(r => <li key={r.id} className="flex justify-between gap-3 border-b border-line py-2 last:border-0"><span className="min-w-0">{r.name} · {r.lot_code}</span><b>{num(r.sent)}</b></li>)}</ul>{act.error && <Outcome of={act} />}<Button className={thumb} busy={act.busy} onClick={() => act.run('transfer.take', { location: at, ids: now.map(r => r.id) })}>{t('fs.all.go', { n: num(now.reduce((a, r) => a + r.sent, 0)) })}</Button></Dialog></>
}
