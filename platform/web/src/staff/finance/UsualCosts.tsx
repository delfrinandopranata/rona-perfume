// Costs that come every month and are missing in this one, or look booked twice. Shown before the month closes, because afterwards its result is fixed.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Section } from '../../ui/index.tsx'
import { To } from '../parts/index.tsx'
import { accountName, monthName } from './accounts.ts'

export function UsualCosts({ ym }: { ym: string }) {
  const d = useView('costcheck', { ym }), x = d.data, items = (x?.items ?? []) as Row[]
  if (!x || !items.length) return null
  const cash = (n: number) => money(n, x.currency), says = (r: Row) => r.why === 'much' ? t('uc.much', { booked: cash(r.booked), usual: cash(r.usual) }) : r.usual ? t('uc.none', { usual: cash(r.usual) }) : t('uc.plan', { plan: cash(r.plan) })
  return <Section title={t('uc.title', { month: monthName(x.ym) })}><p className="max-w-prose text-sm text-soft">{t('uc.what')}</p><ul className="grid max-w-3xl">{items.map(r => <li key={r.id} className="grid gap-x-6 gap-y-1 border-b border-line py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><span className="min-w-0"><b className="block">{accountName(r.id)}</b><span className="text-sm">{says(r)}</span></span><To href={r.why === 'much' ? `/staff/books/${x.ym}/${encodeURIComponent(r.id)}` : '/staff/payments?part=bank'}>{t(r.why === 'much' ? 'uc.entries' : 'uc.bank')}<span className="sr-only">: {accountName(r.id)}</span></To></li>)}</ul></Section>
}
