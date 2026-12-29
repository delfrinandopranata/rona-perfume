// What each store wants to sell in a month, how far it is, and what every day that is left has to bring.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Ready, Section } from '../../ui/index.tsx'
import { Act, text, whole } from '../parts/index.tsx'
import { monthName as month } from './accounts.ts'

const next = (ym: string, n: number) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)).toISOString().slice(0, 7)
export function Goals({ ym }: { ym: string }) {
  const d = useView('goals', { ym })
  return <Section title={t('go.title', { month: month(ym) })}><Ready of={d}>{x => <><p className="max-w-prose text-sm text-soft">{t('go.what')}</p><ul className="grid border-t border-line">{(x.items as Row[]).map(l => <Store key={l.id} l={l} x={x} done={d.reload} />)}</ul></>}</Ready></Section>
}
function Store({ l, x, done }: { l: Row; x: Row; done: () => void }) {
  const cash = (n: number) => money(n, x.currency), short = Math.max(0, (l.goal ?? 0) - l.sales), day = x.left ? Math.ceil(short / x.left) : 0
  const says = !l.goal ? t('go.none', { sales: cash(l.sales) }) : !short ? t('go.done') : !x.open ? t('go.missed', { amount: cash(short) }) : x.left === x.days ? t('go.start', { amount: cash(day) }) : x.left === 1 ? t('go.last', { amount: cash(day) }) : t('go.need', { amount: cash(day), n: num(x.left) })
  return <li className="grid gap-x-6 gap-y-2 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><div className="grid min-w-0 gap-1.5"><span className="flex flex-wrap items-baseline justify-between gap-x-4"><b>{l.name}</b>{l.goal > 0 && <span className="text-sm tabular-nums">{t('go.of', { sales: cash(l.sales), goal: cash(l.goal) })}</span>}</span>
    {l.goal > 0 && <svg aria-hidden className="h-3 w-full"><rect width="100%" height="100%" rx="4" className="fill-line" /><rect width={Math.min(100, l.sales / l.goal * 100) + '%'} height="100%" rx="4" className="fill-wine" /></svg>}<p className="text-sm text-soft">{says}</p></div>
    {x.open && <Act op="goal.set" size="sm" label={t('go.set')} title={t('go.for', { store: l.name })} shapes={{ ym: text(7), amount: whole(0) }} picks={{ ym: [0, 1, 2].map(n => ({ value: next(x.ym, n), label: month(next(x.ym, n)) })) }} initial={{ ym: x.ym, ...(l.goal ? { amount: l.goal } : {}) }} hints={{ amount: t('go.zero') }} fixed={{ location: l.id }} done={done} />}</li>
}
