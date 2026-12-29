// The stores side by side in the chosen days.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { csv, download } from '../office/parts.tsx'
import { change } from './trend.ts'

/** Read only when somebody asks for it. */
export function Stores({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('sx.title')}><p className="max-w-prose text-sm text-soft">{t('sx.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('sx.show')}</Button>}</Section>
}
const whole = (n: number, of: number) => of > 0 ? percent(Math.round(n / of * 100) * 100) : '–', one = (n: number, of: number) => of ? num(Math.round(n / of * 10) / 10) : '–'
function List({ from, to }: { from: string; to: string }) {
  const me = useMe(), d = useView('stores', { from, to })
  return <Ready of={d} empty={x => !x.items.length && t('sx.none')}>{x => { const cash = (n: number) => money(n, x.currency), rows = x.items as Row[], rich = rows.some(r => r.left !== undefined)
    const moved = (r: Row) => { if (r.before === null) return null; const p = change(r.sales, r.before); return p === null ? r.sales > 0 ? t('sx.first') : null : p === 0 ? t('sx.same') : t(p > 0 ? 'sx.up' : 'sx.down', { n: num(Math.abs(p)) + '%' }) }
    return <><Table caption={t('sx.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('sx.store'), cell: r => <>{r.name}{moved(r) && <span className="block text-sm font-normal text-soft">{moved(r)}</span>}</> },
      { at: 'side', head: t('pf.sales'), num: true, cell: r => <b>{cash(r.sales)}</b> }, ...(rich ? [{ at: 'fact' as const, head: t('sx.left'), num: true, cell: (r: Row) => <span className={r.left < 0 ? 'text-bad' : ''}>{cash(r.left)}{r.net > 0 && <span className="text-soft"> ({whole(r.left, r.net)})</span>}</span> }] : []),
      { at: 'fact', head: t('sx.orders'), num: true, cell: r => num(r.orders) }, { at: 'fact', head: t('sx.average'), num: true, cell: r => r.orders ? cash(Math.round(r.sales / r.orders)) : '–' }, { at: 'fact', head: t('sx.units'), num: true, cell: r => one(r.units, r.orders) },
      { at: 'fact', head: t('sx.till'), num: true, cell: r => whole(r.till, r.sales) }, { at: 'fact', head: t('sx.back'), num: true, cell: r => r.back ? t('sx.back.of', { n: num(r.back), of: num(r.units) }) : num(0) }]} />
      <Button look="plain" size="sm" className="justify-self-start" onClick={() => download(`rona-stores-${me.market}-${x.from}-${x.to}.csv`, csv(rows.map(r => ({ [t('sx.store')]: r.name, [t('pf.sales')]: r.sales / scale(x.currency), [t('sx.before')]: r.before === null ? '' : r.before / scale(x.currency), ...(rich ? { [t('sx.left')]: r.left / scale(x.currency) } : {}), [t('sx.orders')]: r.orders, [t('sx.sold')]: r.units, [t('sx.back')]: r.back, [t('pt.currency')]: x.currency }))))}>{t('of.export')}</Button></> }}</Ready>
}
