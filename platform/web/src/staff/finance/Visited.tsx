// How the store visits of the chosen days went, by store and by hour.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { To } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function Visited({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('vd.title')}><p className="max-w-prose text-sm text-soft">{t('vd.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('vd.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('visited', { from, to }), me = useMe(), marks = me.grants.some(g => ['adviser', 'manager'].includes(g.role))
  const facts = ['places', 'missed', 'cancelled', 'empty'].map(k => ({ at: 'fact' as const, head: t('vd.' + k), num: true, cell: (r: Row) => num(r[k]) })), came = { at: 'side' as const, head: t('vd.came'), num: true, cell: (r: Row) => <b>{num(r.came)}</b> }
  return <Ready of={d}>{x => { const all = x.total as Row | null
    return !all ? <Notice>{t('vd.none')}</Notice> : <><p>{t('vd.sum', { came: num(all.came), held: num(all.came + all.missed), empty: num(all.empty), places: num(all.places) })}</p>
      {all.unsaid > 0 && <p className="text-sm font-bold">{t('vd.unsaid', { n: num(all.unsaid) })}{marks && <> <To href="/staff/visits">{t('vd.mark')}</To></>}</p>}
      <Table caption={t('vd.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => `${r.name}, ${t('v.service.' + r.service)}` }, came, ...facts]} />
      <h3 className="font-bold">{t('vd.hours')}</h3><Table caption={t('vd.hours')} rows={x.hours as Row[]} id={r => String(r.hour)} cols={[{ at: 'lead', head: t('vd.hour'), cell: r => `${String(r.hour).padStart(2, '0')}:00` }, came, ...facts]} /></> }}</Ready>
}
