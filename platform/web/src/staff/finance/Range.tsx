// What kind of scent sells in the chosen days, beside the stock that is ready to sell.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent, volume } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Chips } from '../parts/index.tsx'

const kinds = ['family', 'size', 'strength', 'house']
const named = (by: string, id: string) => by === 'family' ? t('v.family.' + id) : by === 'size' ? volume(Number(id)) : by === 'strength' ? `${id} / 5` : t(id === 'own' ? 'v.kind.own' : 'rg.partner')
const part = (n: number, all: number) => all ? percent(Math.round(n / all * 1000) * 10) : '–'
/** Read only when somebody asks for it, because it goes through every order of the chosen days. */
export function Range({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('rg.title')}><p className="max-w-prose text-sm text-soft">{t('rg.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('rg.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('range', { from, to }), [by, set] = useState('family')
  return <Ready of={d}>{x => { const rows = x.by[by] as Row[]
    // The pace of the chosen days, carried on. A decimal only helps while little is left.
    const lasts = (r: Row) => { if (!r.stock) return t('rg.out'); if (!r.units) return t('rg.still'); const w = r.stock / (r.units / x.days * 7); return t('rg.weeks', { n: num(w < 10 ? Math.round(w * 10) / 10 : Math.round(w)) }) }
    return !rows.length ? <Notice>{t('rg.none')}</Notice> : <><Chips name="range" label={t('rg.by')} value={by} onChange={set} of={kinds.map(v => ({ value: v, label: t('rg.' + v) }))} />
      <Table caption={t('rg.title')} rows={rows} id={r => by + r.id} cols={[{ at: 'lead', head: t('rg.' + by), cell: r => named(by, r.id) }, { at: 'side', head: t('rg.units'), num: true, cell: r => <b>{num(r.units)}</b> }, { at: 'fact', head: t('rg.share'), num: true, cell: r => part(r.units, x.units) }, { at: 'fact', head: t('pf.sales'), num: true, cell: r => money(r.sales, x.currency) }, { at: 'fact', head: t('rg.stock'), num: true, cell: r => num(r.stock) }, { at: 'fact', head: t('rg.held'), num: true, cell: r => part(r.stock, x.stock) }, { at: 'fact', head: t('rg.lasts'), num: true, cell: lasts }]} /></> }}</Ready>
}
