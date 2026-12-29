// How new scents start: bottles sold in the first weeks of each, side by side.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Ready, Section, Table } from '../../ui/index.tsx'

/** Read only when somebody asks for it. The chosen dates do not matter here, because every scent has weeks of its own. */
export function Fresh() {
  const [open, set] = useState(false)
  return <Section title={t('fw.title')}><p className="max-w-prose text-sm text-soft">{t('fw.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('fw.show')}</Button>}</Section>
}
function List() {
  const d = useView('fresh'), so = (w: { units: number; runs: boolean } | null) => w ? <>{num(w.units)}{w.runs && <span className="font-normal text-soft"> {t('fw.runs')}</span>}</> : '–'
  return <Ready of={d} empty={x => !x.items.length && t('fw.none')}>{x => <Table caption={t('fw.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{r.name}<span className="block text-sm font-normal text-soft">{r.house}, {r.start ? t('fw.start', { day: date(r.start) }) : t('fw.unsold', { day: date(r.came) })}</span></> },
    ...(x.weeks as number[]).map((n, i) => ({ at: i ? 'fact' as const : 'side' as const, head: t('fw.first', { n }), num: true, cell: (r: Row) => i ? so(r.first[i]) : <b>{so(r.first[i])}</b> })),
    { at: 'fact', head: t('fw.units'), num: true, cell: r => num(r.units) }, { at: 'fact', head: t('pf.sales'), num: true, cell: r => money(r.sales, x.currency) }, { at: 'fact', head: t('fw.stores'), num: true, cell: r => num(r.stores) }, { at: 'fact', head: t('fw.stock'), num: true, cell: r => num(r.stock) }]} />}</Ready>
}
