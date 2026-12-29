// Goods that nobody bought for a while, and the store where people do buy them.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Field, Notice, Ready, Select, Table } from '../../ui/index.tsx'
import { Dyed, skuName, useChoices } from '../parts/index.tsx'
import { Ship } from './Ship.tsx'

export function Standing() {
  const [days, set] = useKept('days', '60'), pick = useChoices(), d = useView('standing', { days })
  // A store is filled only from a warehouse, so the goods go to one that supplies the store where they sell.
  const via = (r: Row) => { const from = String(pick.places.find(l => l.id === r.better?.location)?.sources ?? '').split(','); return pick.targets(r.location).find(x => from.includes(x.value)) }
  return <><Notice>{t('ns.what')}</Notice><Field label={t('ns.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d} empty={x => !x.items.length && t('ns.none')}>{x => <><Table caption={t('ns.title')} rows={x.items as Row[]} id={r => r.sku + r.location} cols={[
      { at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{skuName(r)} · {r.code}</Dyed> }, { at: 'note', head: t('f.location'), cell: r => r.store }, { at: 'side', head: t('ns.units'), cell: r => <b>{num(r.units)}</b>, num: true },
      { at: 'fact', head: t('ns.sold'), cell: r => r.sold ? date(r.sold) : t('ns.never') }, { at: 'fact', head: t('ns.came'), cell: r => r.came ? date(r.came) : t('ns.long') }, { at: 'fact', head: t('ns.expiry'), cell: r => date(r.expiry) },
      { at: 'fact', head: t('ns.better'), cell: r => r.better ? t('ns.better.n', { store: r.better.store, n: num(r.better.units) }) : t('ns.nowhere') },
      { at: 'end', head: '', cell: r => { const to = via(r); return to ? <Ship size="sm" label={t('ns.send', { place: to.label })} way={{ from: r.location, to: to.value, sku: r.sku }} done={d.reload} /> : null } }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('ns.over', { n: num(x.over) })}</p>}</>}</Ready></>
}
