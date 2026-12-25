// Month end as one road: tills, payouts, bank, close, tax file. Every screen on it shows the same road and the next step.
import { Check, Clock } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Loaded } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { has, t } from '../../lib/lang.ts'
import { Link, useUrl } from '../../lib/router.tsx'
import { Button, cn } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { useWork } from '../work.ts'
import { monthName } from './accounts.ts'

export interface Item { code: string; n?: number; id?: string }
export interface Step { id: string; state: 'open' | 'wait' | 'later' | 'done'; items: Item[] }
export interface Road { ym: string; running: boolean; closed: boolean; months: { ym: string; closed: number }[]; steps: Step[]; next: string | null }

/** Reads the road again when the menu counts move, which happens shortly after a change saved here. */
export function useRoad(ym?: string): Loaded<Road> {
  const d = useView<Road>('month', { ym }), work = useWork(true, true), was = useRef(work), { reload } = d
  useEffect(() => { if (was.current !== work) { was.current = work; reload() } }, [work, reload])
  return d
}
const home: Record<string, string> = { tills: '/staff/payments', payouts: '/staff/settlement', bank: '/staff/payments?part=bank', close: '/staff/books', file: '/staff/filings' }
/** Where one open item is dealt with. */
export function placeOf(step: string, ym: string, i?: Item) {
  const c = i?.code ?? ''
  if (c === 'SHIFT_OPEN' || c === 'TILL_GAP') return '/staff/shifts'
  if (c === 'REFUND_PENDING') return '/staff/payments?part=refunds'
  if (c === 'PAYOUT_GAP') return '/staff/settlement?tab=gaps'
  if (c === 'NO_SELLER') return '/staff/records/tax_profile'
  if (c === 'CLOSE_ASKED') return '/staff/approvals'
  if (step === 'file') return i?.id ? '/staff/filings/' + encodeURIComponent(i.id) : '/staff/filings?ym=' + ym
  return step === 'close' ? '/staff/books?ym=' + ym : home[step]
}
export const itemText = (i: Item, market: string) => { const k = 'mo.' + i.code; return t(has(k + '.' + market) ? k + '.' + market : k, { n: num(i.n ?? 0) }) }
/** The step's mark: a tick when done, a clock when somebody else is next, otherwise its number. */
export const Mark = ({ n, state }: { n: number; state: Step['state'] }) => <span aria-hidden className={cn('grid size-7 shrink-0 place-items-center rounded-full text-sm leading-none font-bold', state === 'open' ? 'bg-wine text-paper' : state === 'done' ? 'bg-good-wash text-good' : state === 'wait' ? 'bg-warn-wash text-warn' : 'border border-edge text-soft')}>{state === 'done' ? <Check className="size-4" /> : state === 'wait' ? <Clock className="size-4" /> : n}</span>

/** Wraps a screen that is one step of the month. People who do not work on the company's books see the screen alone. */
export function MonthStep({ at, ym, children }: { at: string; ym?: string; children: ReactNode }) {
  const me = useMe(); return holds(me, ['finance', 'owner'], true) ? <Along at={at} ym={ym}>{children}</Along> : <>{children}</>
}
/** The last road read, so moving from step to step does not make the page jump. */
let seen: { key: string; road: Road } | null = null
function Along({ at, ym, children }: { at: string; ym?: string; children: ReactNode }) {
  const me = useMe(), d = useRoad(ym), url = useUrl(), key = me.staff + (ym ?? '')
  if (d.data) seen = { key, road: d.data }
  const r = d.data ?? (seen?.key === key ? seen.road : null)
  const steps = r?.steps ?? [], here = steps.findIndex(s => s.id === at), next = steps.find(s => s.id === r?.next), first = next?.items[0], to = next && r ? placeOf(next.id, r.ym, first) : ''
  // A flex column, so the bar can stay at the foot of the window while the page scrolls.
  return <div className="flex min-w-0 flex-col gap-5">
    {!r && !d.error && <div className="no-print h-32 animate-pulse border-y border-line bg-wash/40" />}{r && <nav aria-label={t('mo.path')} className="no-print grid gap-3 border-y border-line py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><Link href={'/staff/month?ym=' + r.ym} className="flex min-h-11 items-center font-bold text-wine underline underline-offset-4 sm:min-h-9">{t('mo.of', { month: monthName(r.ym) })}</Link>{here >= 0 && <p className="text-sm text-soft lg:hidden">{t('mo.step', { n: here + 1, of: steps.length })} · {t('mo.' + at)}</p>}</div>
      <ol className="flex justify-between gap-1 lg:grid lg:grid-cols-5 lg:gap-3">{steps.map((s: Step, i) => <li key={s.id} className="min-w-0"><Link href={placeOf(s.id, r.ym, s.items[0])} aria-current={s.id === at ? 'step' : undefined} className={cn('flex min-h-11 min-w-11 items-center justify-center gap-2 border-b-3 pb-1 lg:items-start lg:justify-start lg:pt-1 lg:pb-2', s.id === at ? 'border-wine' : 'border-transparent hover:border-line')}><Mark n={i + 1} state={s.state} /><span className="sr-only min-w-0 text-sm lg:not-sr-only"><b className="block">{t('mo.' + s.id)}</b><span className="block text-soft">{s.items.length > 1 ? t('mo.items', { n: s.items.length }) : s.items[0] ? itemText(s.items[0], me.market) : t('mo.done')}</span></span></Link></li>)}</ol>
    </nav>}
    <div className="grid min-w-0 gap-5">{children}</div>
    {r && next && !r.running && <aside aria-label={t('mo.next')} className="no-print sticky bottom-0 z-4 -mx-4 flex items-center justify-between gap-3 border-t border-line bg-surface px-4 py-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-t-lg lg:border-x">
      <p className="min-w-0 text-sm"><b>{t(next.state === 'wait' ? 'mo.waiting' : next.id === at ? 'mo.now' : 'mo.next')}: {t('mo.' + next.id)}</b>{first && <span className="block text-soft">{itemText(first, me.market)}</span>}</p>{to !== url && <Button asChild size="sm" className="shrink-0"><Link href={to}>{t('open')}<span className="sr-only"> {t('mo.' + next.id)}</span></Link></Button>}</aside>}
  </div>
}
