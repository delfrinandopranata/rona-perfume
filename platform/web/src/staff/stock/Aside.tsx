// Units that are here and not for sale: what each one waits for, the longest wait first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Chips, Dyed, To, skuName, useChoices } from '../parts/index.tsx'

export function Aside() {
  const [why, set] = useKept('why', ''), [place, go] = useKept('place', ''), d = useView('aside'), pick = useChoices()
  return <><p className="max-w-prose text-sm text-soft">{t('hd.what')}</p><Ready of={d} empty={x => !x.items.length && t('hd.none')}>{x => { const groups = x.groups as Row[], all = x.items as Row[], priced = all.some(r => r.value !== undefined), cash = (r: Row) => r.ownership === 'consignment' ? t('ls.theirs') : money(r.value, x.currency)
    const places = [...new Set(all.map(r => r.location as string))], on = groups.some(g => g.id === why) ? why : '', at = places.includes(place) ? place : '', rows = all.filter(r => (!on || r.next === on) && (!at || r.location === at))
    return <><Section title={t('hd.reasons')}><Table caption={t('hd.reasons')} rows={groups} id={g => g.id} cols={[{ at: 'lead', head: t('hd.why'), cell: g => t('hd.n.' + g.id) }, { at: 'note', head: t('hd.do'), cell: g => t('hd.do.' + g.id) }, { at: 'side', head: t('f.units'), num: true, cell: g => <b>{num(g.units)}</b> }, ...(priced ? [{ at: 'fact' as const, head: t('ls.cost'), num: true, cell: (g: Row) => money(g.value, x.currency) }] : [])]} /></Section>
      <Section title={t('hd.list')}>{groups.length > 1 && <Chips name="why" label={t('hd.why')} value={on} onChange={set} of={[{ value: '', label: t('all') }, ...groups.map(g => ({ value: g.id as string, label: t('hd.n.' + g.id) }))]} />}
        {places.length > 1 && <Chips name="place" label={t('f.location')} value={at} onChange={go} of={[{ value: '', label: t('all') }, ...places.map(p => ({ value: p, label: pick.place(p) }))]} />}
        {rows.length ? <Table caption={t('hd.list')} rows={rows} id={r => [r.lot, r.location, r.bucket].join()} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.code} · {skuName(r)}</To></Dyed> }, { at: 'note', head: t('hd.why'), cell: r => t('hd.n.' + r.next) }, { at: 'fact', head: t('f.location'), cell: r => r.store }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.qty)}</b> }, { at: 'fact', head: t('hd.since'), cell: r => r.since ? date(r.since) : '–' }, ...(priced ? [{ at: 'fact' as const, head: t('ls.cost'), num: true, cell: cash }] : [])]} /> : <Notice>{t('lot.nohit')}</Notice>}
        {x.over > 0 && <p className="text-sm text-soft">{t('hd.over', { n: num(x.over) })}</p>}</Section></> }}</Ready></>
}
