// How the store visits of the chosen days went, by store and by hour.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, percent } from '../../lib/format.ts'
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
  const bought = { at: 'side' as const, head: t('vd.bought'), num: true, cell: (r: Row) => r.told ? t('vd.of', { n: num(r.bought), of: num(r.told) }) : '–' }
  const rating = { at: 'side' as const, head: t('vd.rating'), num: true, cell: (r: Row) => r.rating == null ? '–' : t('vd.rated', { x: num(r.rating), n: num(r.said) }) }, better = (l: Row[] | undefined) => (l ?? []).map(b => `${t('vd.b.' + b.id)} ${num(b.n)}`).join(' · ')
  return <Ready of={d}>{x => { const all = x.total as Row | null
    return !all ? <Notice>{t('vd.none')}</Notice> : <><p>{t('vd.sum', { came: num(all.came), held: num(all.came + all.missed), empty: num(all.empty), places: num(all.places) })}</p>
      {all.unsaid > 0 && <p className="text-sm font-bold">{t('vd.unsaid', { n: num(all.unsaid) })}{marks && <> <To href="/staff/visits">{t('vd.mark')}</To></>}</p>}
      <Table caption={t('vd.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => `${r.name}, ${t('v.service.' + r.service)}` }, came, ...(all.told > 0 ? [bought] : []), ...(all.said > 0 ? [rating] : []), ...facts]} />
      {all.told > 0 && <p className="max-w-prose text-sm"><b>{t('vd.buy', { n: num(all.bought), of: num(all.told), p: percent(Math.round(all.bought / all.told * 100) * 100) })}</b>{all.held > all.told && <> {t('vd.buy.open', { n: num(all.held - all.told) })}</>}</p>}
      {all.said > 0 && <p className="max-w-prose text-sm">{t(all.rating == null ? 'vd.few' : 'vd.felt', { n: num(all.said), x: num(all.rating ?? 0) })}{all.better?.length > 0 && <> {t('vd.better')} <b>{better(all.better)}</b></>}</p>}
      <h3 className="font-bold">{t('vd.hours')}</h3><Table caption={t('vd.hours')} rows={x.hours as Row[]} id={r => String(r.hour)} cols={[{ at: 'lead', head: t('vd.hour'), cell: r => `${String(r.hour).padStart(2, '0')}:00` }, came, ...facts]} />{x.scents && <Scents of={x.scents} />}</> }}</Ready>
}
/** What guests came to smell. The units sold are everybody's, so the note says what they can't show. */
function Scents({ of: s }: { of: Row }) {
  const n = (k: string) => ({ at: 'fact' as const, head: t('vd.s.' + k), num: true, cell: (r: Row) => num(r[k]) })
  return <><h3 className="font-bold">{t('vd.s.title')}</h3>{!s.items.length ? <p className="text-sm text-soft">{t('vd.s.none')}</p> : <><p className="max-w-prose text-sm text-soft">{t('vd.s.what', { n: num(s.noted), of: num(s.visits) })}</p>
    <Table caption={t('vd.s.title')} rows={s.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.scent'), cell: r => <>{r.name}<span className="block text-xs font-normal text-soft">{r.house}</span></> }, { ...n('tried'), at: 'side' as const, cell: (r: Row) => <b>{num(r.tried)}</b> }, n('asked'), n('unmet'), n('sold')]} /></>}</>
}
