// What each price in force leaves after tax and the goods, the smallest rest first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Table } from '../../ui/index.tsx'
import { Figures, To, channel, skuName } from '../parts/index.tsx'
import { MarketPrice } from './MarketPrice.tsx'
import { PriceDid } from './PriceDid.tsx'
import { TryPrice } from './TryPrice.tsx'
import { holds, useMe } from '../me.ts'

export function Leaves() {
  const me = useMe(), d = useView('leaves')
  return <><p className="max-w-prose text-sm text-soft">{t('lv.what')}</p><Ready of={d} empty={x => !x.prices && t('lv.none')}>{x => { const cash = (n: number | null) => n === null ? '–' : money(n, x.currency), share = (bp: number) => percent(Math.round(bp / 100) * 100)
    const where = (r: Row) => [r.channel === '*' ? '' : channel(r.channel), r.place ?? ''].filter(Boolean).join(' · ') || t('everywhere')
    return <>{x.loses > 0 && <Notice tone="bad">{t('lv.loses.n', { n: num(x.loses) })}</Notice>}<Figures items={[[t('lv.prices'), num(x.prices)], [t('lv.thin'), num(x.thin)], [t('lv.middle'), x.middle === null ? '–' : share(x.middle)], [t('lv.open'), num(x.open)]]} />
      <Table caption={t('lv.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <><To href={'/staff/variants/' + r.sku}>{skuName(r)}</To><span className="block text-sm font-normal text-soft">{where(r)}</span></> },
        { at: 'side', head: t('lv.left'), num: true, cell: r => r.why ? <Badge tone="warn">{t('lv.why.' + r.why)}</Badge> : <><b className={r.left <= 0 ? 'text-bad' : ''}>{cash(r.left)}</b>{r.fees && <span className="block text-sm font-normal text-soft">{t('lv.fees')}</span>}</> },
        { at: 'fact', head: t('lv.share'), num: true, cell: r => r.share === null ? '–' : share(r.share) }, { at: 'fact', head: t('lv.price'), num: true, cell: r => cash(r.pays) }, { at: 'fact', head: t('lv.tax'), num: true, cell: r => cash(r.tax) }, { at: 'fact', head: t('lv.cost'), num: true, cell: r => cash(r.cost) }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lv.over', { n: num(x.over) })}</p>}<TryPrice /><PriceDid />{holds(me, ['finance', 'owner']) && <MarketPrice />}</> }}</Ready></>
}
