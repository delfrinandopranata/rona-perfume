// Units that left stock without a sale, with the cause, and units that are missing now.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Dyed, To, skuName } from '../parts/index.tsx'

export function Losses() {
  const [days, set] = useKept('days', '30'), d = useView('losses', { days })
  return <><Notice>{t('ls.what')}</Notice><Field label={t('ls.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d}>{x => { const items = x.items as Row[], missing = x.missing as Row[], places = x.places as Row[]
      const priced = [...items, ...missing].some(r => r.value !== undefined), cash = (r: Row) => r.ownership === 'consignment' ? t('ls.theirs') : money(r.value, x.currency), cause = (id: string) => t('ls.c.' + id)
      const lead = { at: 'lead' as const, head: t('f.name'), cell: (r: Row) => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.lot_code} · {skuName(r)}</To></Dyed> }, units = { at: 'side' as const, head: t('f.units'), num: true, cell: (r: Row) => <b>{num(r.qty)}</b> }, cost = priced ? [{ at: 'fact' as const, head: t('ls.cost'), num: true, cell: cash }] : []
      const sums = (title: string, rows: Row[], name: (r: Row) => string) => <Section title={title}><Table caption={title} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: title === t('ls.causes') ? t('ls.cause') : t('f.location'), cell: name }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.units)}</b> }, ...(priced ? [{ head: t('ls.cost'), num: true, cell: (r: Row) => money(r.value, x.currency) }] : [])]} /></Section>
      return <>{missing.length > 0 && <Section title={t('ls.now')}><p className="max-w-prose text-sm text-soft">{t('ls.now.what')}</p><Table caption={t('ls.now')} rows={missing} id={r => r.lot + r.location} cols={[lead, { at: 'note', head: t('f.location'), cell: r => r.store }, units, ...cost]} /></Section>}
        {!items.length ? <Notice tone="good">{t('ls.none')}</Notice> : <>{x.more && <Notice tone="warn">{t('ls.more', { n: num(2000) })}</Notice>}<div className="grid items-start gap-x-10 gap-y-5 xl:grid-cols-2">{sums(t('ls.causes'), x.causes, r => cause(r.id))}{places.length > 1 && sums(t('ls.places'), places, r => r.name)}</div>
          <Section title={t('ls.list')}><Table caption={t('ls.list')} rows={items} id={r => String(r.id)} cols={[lead, { at: 'note', head: t('f.location'), cell: r => r.store }, units, { at: 'fact', head: t('ls.cause'), cell: r => cause(r.cause) }, ...cost, { at: 'fact', head: t('ls.when'), cell: r => date(r.at) }, { at: 'fact', head: t('ls.note'), cell: r => r.reason || '–' }]} />{x.over > 0 && <p className="text-sm text-soft">{t('ls.over', { n: num(x.over) })}</p>}</Section></>}</> }}</Ready></>
}
