// Lots that will not sell out before they get too close to their expiry date, the most urgent first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Table } from '../../ui/index.tsx'
import { Dyed, To, skuName } from '../parts/index.tsx'

export function Outlast() {
  const d = useView('outlast')
  return <><Notice>{t('os.what')}</Notice><Ready of={d}>{x => { const items = x.items as Row[], priced = x.value !== undefined
    return !items.length ? <Notice tone="good">{t('os.none')}</Notice> : <><p className="font-bold">{priced ? t('os.sum.cost', { n: num(x.units), x: money(x.value, x.currency) }) : t('os.sum', { n: num(x.units) })}</p>
      <Table caption={t('os.title')} rows={items} id={r => r.lot} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.lot_code} · {skuName(r)}</To></Dyed> }, { at: 'side', head: t('os.left'), num: true, cell: r => <b>{num(r.left)}</b> }, { head: t('os.units'), num: true, cell: r => num(r.units) }, { head: t('os.pace'), num: true, cell: r => num(r.month) },
        { head: t('os.until'), cell: r => r.until <= Date.now() ? <span className="font-bold text-bad">{t('os.over')}</span> : date(r.until) }, ...(priced ? [{ head: t('ls.cost'), num: true, cell: (r: Row) => r.ownership === 'consignment' ? t('ls.theirs') : money(r.value, x.currency) }] : []), { head: t('os.where'), cell: r => (r.places as Row[]).map(p => `${p.name} ${num(p.units)}`).join(', ') }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('os.more', { n: num(x.over) })}</p>}</> }}</Ready></>
}
