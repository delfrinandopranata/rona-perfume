// What each way of paying costs, from the fees beside the bank lines, and how long the money takes.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Ready, Section, Table } from '../../ui/index.tsx'
import { Figures, To } from '../parts/index.tsx'
import { word } from '../office/parts.tsx'

/** Read only when somebody asks for it. */
export function PayCost({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('wc.title')}><p className="max-w-prose text-sm text-soft">{t('wc.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('wc.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('paycost', { from, to }), own = (g: Row) => g.id !== 'mixed' && g.id !== 'marketplace'
  return <Ready of={d} empty={x => !x.items.length && !x.charges.n && <>{t('wc.none')} <To href="/staff/settlement">{t('wc.match')}</To></>}>{x => { const cash = (n: number) => money(n, x.currency), items = x.items as Row[], bare = items.some(g => g.bare), some = (g: Row) => g.bare < g.lines
    return <><Figures items={[[t('wc.fees'), cash(x.total.fee)], [t('wc.rate'), x.total.rate === null ? '–' : percent(x.total.rate)], ...(x.charges.n ? [[t('wc.charges'), cash(x.charges.fee)] as [string, string]] : [])]} />
      {items.length > 0 && <Table caption={t('wc.title')} rows={items} id={g => g.id} cols={[{ at: 'lead', head: t('pm.kind'), cell: g => <>{own(g) ? word('kind', g.kind) : t('wc.' + g.id)}{own(g) && <span className="block text-sm font-normal text-soft">{g.label}</span>}{g.bare > 0 && <span className="block text-sm font-normal text-warn">{some(g) ? t('wc.bare', { n: num(g.bare), of: num(g.lines) }) : t('wc.no')}</span>}</> },
        { at: 'side', head: t('wc.rate'), num: true, cell: g => <b>{g.rate === null || !some(g) ? '–' : percent(g.rate)}</b> }, { at: 'fact', head: t('wc.fees'), num: true, cell: g => some(g) ? cash(g.fee) : '–' }, { at: 'fact', head: t('wc.amount'), num: true, cell: g => cash(g.amount) }, { at: 'fact', head: t('wc.days'), num: true, cell: g => g.days === null ? '–' : num(g.days) }, { at: 'fact', head: t('wc.longest'), num: true, cell: g => num(g.longest) }]} />}
      {bare && <p className="max-w-prose text-sm text-soft">{t('wc.why')}</p>}{x.charges.n > 0 && <p className="max-w-prose text-sm text-soft">{t('wc.charges.what')}</p>}</> }}</Ready>
}
