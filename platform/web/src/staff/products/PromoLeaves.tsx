// Inside an opened promotion: what it leaves of each price after tax and the goods, the smallest rest first.
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { channel, skuName } from '../parts/index.tsx'

export function PromoLeaves({ r }: { r: Row }) {
  const me = useMe(); if (!holds(me, ['finance', 'owner'], true) || ['retired', 'rejected'].includes(r.state) || r.data.expires < dayAt()) return null
  return <Section title={t('pv.title')}><Left key={r.rev} id={r.id} /></Section>
}
const Usual = ({ children }: { children: ReactNode }) => <span className="block text-sm font-normal text-soft">{children}</span>
function Left({ id }: { id: string }) {
  const d = useView('promo.leaves', { id })
  return <Ready of={d} empty={x => !x.prices && t('pv.none')}>{x => { const cash = (n: number | null) => n === null ? '–' : money(n, x.currency)
    const under = (r: Row) => [r.channel === '*' ? '' : channel(r.channel), r.place ?? '', r.units > 1 ? t('pv.units', { n: num(r.units) }) : ''].filter(Boolean).join(' · ')
    return <>{x.loses > 0 ? <Notice tone="bad">{t('pv.loses', { n: num(x.loses), of: num(x.prices) })}</Notice> : x.open < x.prices && !x.already && <Notice tone="good">{t(x.open ? 'pv.fine.open' : 'pv.fine')}</Notice>}{x.already > 0 && <Notice tone="warn">{t('pv.already', { n: num(x.already) })}</Notice>}
      <p className="text-sm text-soft">{[t('pv.what', { day: date(x.day) }), x.stackable && t('pv.stack'), x.funded !== 'seller' && t('pv.funded')].filter(Boolean).join(' ')}</p>
      <Table caption={t('pv.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <>{skuName(r)}{under(r) && <Usual>{under(r)}</Usual>}</> },
        { at: 'fact', head: t('pv.now'), num: true, cell: r => <>{cash(r.pays)}<Usual>{t('pv.was', { n: cash(r.was) })}</Usual></> },
        { at: 'side', head: t('lv.left'), num: true, cell: r => r.why ? <Badge tone="warn">{t('lv.why.' + r.why)}</Badge> : <><b className={r.left <= 0 ? 'text-bad' : ''}>{cash(r.left)}</b><Usual>{t('pv.was', { n: cash(r.before) })}</Usual>{r.fees && <Usual>{t('lv.fees')}</Usual>}</> }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lv.over', { n: num(x.over) })}</p>}</> }}</Ready>
}
