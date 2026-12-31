// What the money in stock earns, the products furthest behind the average first.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Ready, Section, Table } from '../../ui/index.tsx'
import { Figures, To, skuName } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function Earns() {
  const [open, set] = useState(false)
  return <Section title={t('er.title')}><p className="max-w-prose text-sm text-soft">{t('er.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('er.show')}</Button>}</Section>
}
function List() {
  const d = useView('earns')
  return <Ready of={d} empty={x => !x.items.length && t('er.none')}>{x => { const cash = (n: number) => money(n, x.currency), hundred = (x.currency === 'IDR' ? 100000 : 100) * scale(x.currency), rate = (r: Row) => r.share === null ? '–' : percent(Math.round(r.share / 100) * 100)
    return <><Figures items={[[t('er.share'), rate(x.total)], [t('er.earned'), cash(x.total.earned)], [t('er.stock'), cash(x.total.value)]]} />
      {x.total.share !== null && <p>{t('er.each', { a: cash(hundred), b: cash(Math.round(hundred * x.total.earned / x.total.value)) })}</p>}
      {x.houses.length > 1 && <Table caption={t('er.houses')} rows={x.houses as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.house'), cell: r => r.name }, { at: 'side', head: t('er.share'), num: true, cell: r => <b>{rate(r)}</b> }, { at: 'fact', head: t('er.earned'), num: true, cell: r => cash(r.earned) }, { at: 'fact', head: t('er.stock'), num: true, cell: r => cash(r.value) }]} />}
      <p className="text-sm text-soft">{t('er.order')}</p>
      <Table caption={t('er.items')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.sku'), cell: r => <>{r.set ? t('er.set', { n: r.house_name }) : <To href={'/staff/variants/' + r.id}>{skuName(r)}</To>}{r.behind && <span className="block text-sm font-normal text-warn">{t('er.behind')}</span>}</> },
        { at: 'side', head: t('er.share'), num: true, cell: r => !r.value ? <Badge>{t('er.gone')}</Badge> : r.young ? <Badge>{t('lc.young')}</Badge> : <b>{rate(r)}</b> }, { at: 'fact', head: t('er.earned'), num: true, cell: r => cash(r.earned) }, { at: 'fact', head: t('er.stock'), num: true, cell: r => cash(r.value) }, { at: 'fact', head: t('sv.units'), num: true, cell: r => num(r.units) }, { at: 'fact', head: t('lc.sold'), num: true, cell: r => num(r.sold) }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lc.over', { n: num(x.over) })}</p>}</> }}</Ready>
}
