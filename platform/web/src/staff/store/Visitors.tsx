// People who walk into the store, one tap each. Whoever leads the store sees how many of them bought something.
import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApiError, held, newKey, staff, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Notice, Page, Ready, Section, Table, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Places } from '../parts/index.tsx'

const HOUR = 3600000, nowHour = () => Math.floor(Date.now() / HOUR)
/** Taps that were not sent yet, by the hour in which they were made. They wait on this device, two days at most. */
type Bag = Record<string, number>
interface Batch { hour: number; n: number; key: string }
interface Queue { bag: Bag; way?: Batch }
const queueOf = (store: string): Queue => { try { const v = JSON.parse(localStorage.getItem(store) ?? '') as Queue, fresh = (h: number) => h > nowHour() - 48; return { bag: Object.fromEntries(Object.entries(v.bag).filter(([h, n]) => n && fresh(+h))), ...(v.way && fresh(v.way.hour) ? { way: v.way } : {}) } } catch { return { bag: {} } } }
const clock = (h: number) => String(h).padStart(2, '0') + ':00'

export default function Visitors() {
  useLang(); const [at, set] = useState(() => localStorage.getItem('rona.place') ?? ''), [lost, setLost] = useState(false), d = useView('footfall', { at: lost ? '' : at }, 300)
  // The store that this device remembers may be one the person does not work in.
  if (d.error?.code === 'LOCATION' && at && !lost) setLost(true)
  return <Page title={t('nav.visitors')} lead={t('vc.lead')}><Ready of={d}>{x => { const places = x.places as Row[]
    if (!places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{places.length > 1 && <Places of={places.map(l => ({ value: l.id, label: l.name }))} value={x.at} onChange={v => { if (v) { localStorage.setItem('rona.place', v); setLost(false); set(v) } }} />}
      <Door key={x.at} x={x} done={d.reload} />{x.leading && <Bought x={x} />}</> }}</Ready></Page>
}
/** Taps are sent together once nobody has tapped for a moment. A batch on its way keeps its key on this device until the server has answered, also over a reload, and the server records a key once. So a lost answer neither loses people nor counts them twice. */
function Door({ x, done }: { x: Row; done: () => void }) {
  const store = `rona.door.${useMe().staff}.${x.at}`, [q, put] = useState<Queue>(() => queueOf(store)), [saved, setSaved] = useState<Batch & { by: Row } | null>(null), [error, setError] = useState<ApiError | null>(null), [tries, again] = useState(0), now = useRef(q), busy = useRef(false), here = useRef(true)
  const save = (v: Queue) => { now.current = v; localStorage.setItem(store, JSON.stringify(v)); if (here.current) put(v) }, more = (bag: Bag, hour: number, n: number): Bag => { const all: Bag = { ...bag, [hour]: (bag[hour] ?? 0) + n }; if (!all[hour]) delete all[hour]; return all }
  const lost = !!error && ['OFFLINE', 'UNAVAILABLE'].includes(error.code), stuck = !!error && !lost
  const send = async () => {
    const hour = Object.keys(now.current.bag)[0]; if (busy.current || !now.current.way && !hour) return; busy.current = true
    if (!now.current.way) { const way = { hour: +hour, n: Math.max(-99, Math.min(999, now.current.bag[hour])), key: newKey() }; save({ bag: more(now.current.bag, way.hour, -way.n), way }) }
    const { key, ...batch } = now.current.way!
    try { await held(() => staff.do('door.count', { location: x.at, ...batch }, key)); save({ bag: now.current.bag }); if (here.current) { setSaved({ ...batch, key, by: x }); setError(null); done() } } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('UNAVAILABLE')
      // A refusal is an answer: nothing was recorded. Taps that are too old for the server are given up, the others wait for the next try.
      if (!['OFFLINE', 'UNAVAILABLE'].includes(err.code)) save({ bag: err.code === 'DOOR_HOUR' ? now.current.bag : more(now.current.bag, batch.hour, batch.n) })
      if (here.current) { setError(err); again(n => n + 1) }
    } finally { busy.current = false }
  }
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  // The figure on the page counts these taps until the server's own figure holds them, so it never jumps back.
  useEffect(() => { if (saved && saved.by !== x) setSaved(null) }, [x, saved])
  useEffect(() => { if (saved || stuck || !q.way && !Object.keys(q.bag).length) return; const h = setTimeout(send, lost ? 5000 : 1500); return () => clearTimeout(h) }, [q, saved, stuck, lost, tries])
  const hour = nowHour(), extra = [...Object.entries(q.bag).map(([h, n]) => ({ hour: +h, n })), ...(q.way ? [q.way] : []), ...(saved ? [saved] : [])], sum = (l: { n: number }[]) => l.reduce((a, r) => a + r.n, 0), seen = [...(x.hours as { hour: number; n: number }[]), ...extra], own = sum(seen.filter(r => r.hour === hour)), tap = (n: number) => { if (stuck) setError(null); save({ ...now.current, bag: more(now.current.bag, nowHour(), n) }) }
  return <section className="grid max-w-md gap-4" aria-label={t('vc.today')}><dl className="grid grid-cols-2 gap-4"><div><dt className="text-sm text-soft">{t('vc.today')}</dt><dd className="text-5xl font-bold tabular-nums" aria-live="polite">{num(sum(seen.filter(r => r.hour >= x.from)))}</dd></div><div><dt className="text-sm text-soft">{t('vc.hour')}</dt><dd className="text-5xl font-bold tabular-nums">{num(own)}</dd></div></dl>
    <div className="flex gap-3"><Button className="min-h-24 flex-1 touch-manipulation text-xl" look="primary" onClick={() => tap(1)}><Plus className="size-7" aria-hidden />{t('vc.add')}</Button><Button look="plain" className="min-h-24 w-20 touch-manipulation" aria-label={t('vc.less')} disabled={own < 1} onClick={() => tap(-1)}><Minus className="size-6" aria-hidden /></Button></div>
    <p className="min-h-5 text-sm text-soft" role="status">{q.way || Object.keys(q.bag).length ? t(lost ? 'vc.kept' : 'vc.waiting') : ''}</p>
    {stuck && <Notice tone="bad" action={Object.keys(q.bag).length > 0 ? <Button look="plain" size="sm" onClick={() => setError(null)}>{t('retry')}</Button> : undefined}>{problem(error)}</Notice>}</section>
}
const share = (r: Row) => r.visitors > 0 && r.receipts <= r.visitors ? new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 }).format(r.receipts / r.visitors) : '–'
function Bought({ x }: { x: Row }) {
  const cols = (head: string, name: (r: Row) => string) => [{ at: 'lead' as const, head, cell: name }, { at: 'side' as const, head: t('vc.share'), num: true, cell: (r: Row) => <b>{share(r)}</b> }, { at: 'fact' as const, head: t('vc.visitors'), num: true, cell: (r: Row) => num(r.visitors) }, { at: 'fact' as const, head: t('vc.receipts'), num: true, cell: (r: Row) => num(r.receipts) }]
  return <Section title={t('vc.bought')}><p className="max-w-prose text-sm text-soft">{t('vc.bought.what')}</p>{!x.days.length ? <Notice>{t('vc.none')}</Notice> : <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-2"><Table caption={t('vc.days')} rows={x.days as Row[]} id={r => r.day} cols={cols(t('ck.day'), r => date(r.day))} /><Table caption={t('vc.hours')} rows={x.clock as Row[]} id={r => String(r.hour)} cols={cols(t('vc.time'), r => `${clock(r.hour)}–${clock((r.hour + 1) % 24)}`)} /></div>}</Section>
}
