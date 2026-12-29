// How long the stock lasts, the most money beyond three months first.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Figures, To, skuName } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function Cover() {
  const [open, set] = useState(false)
  return <Section title={t('lc.title')}><p className="max-w-prose text-sm text-soft">{t('lc.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('lc.show')}</Button>}</Section>
}
function List() {
  const d = useView('cover')
  return <Ready of={d} empty={x => !x.items.length && t('lc.none')}>{x => { const cash = (n: number) => money(n, x.currency)
    const lasts = (r: Row) => r.young ? <Badge>{t('lc.young')}</Badge> : r.weeks === null ? <Badge tone="warn">{t('lc.unsold')}</Badge> : <b>{r.weeks < 1 ? t('lc.week.less') : r.weeks === 1 ? t('lc.week') : r.weeks > 104 ? t('lc.years') : t('lc.weeks', { n: num(r.weeks) })}</b>
    return <><Figures items={[[t('lc.tied'), cash(x.tied)], [t('lc.share'), x.value ? percent(Math.round(x.tied / x.value * 100) * 100) : '–'], [t('lc.products'), num(x.products)]]} />{x.due > 0 && <Notice tone="warn">{t('lc.due.n', { n: num(x.due) })}</Notice>}
      <Table caption={t('lc.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.sku'), cell: r => <><To href={'/staff/variants/' + r.id}>{skuName(r)}</To>{r.spare > 0 && r.due > 0 && <span className="block text-sm font-normal text-warn">{t('lc.due', { n: num(r.due) })}</span>}</> },
        { at: 'side', head: t('lc.lasts'), num: true, cell: lasts }, { at: 'fact', head: t('lc.tied'), num: true, cell: r => r.young ? '–' : cash(r.tied) }, { at: 'fact', head: t('sv.value'), num: true, cell: r => cash(r.value) }, { at: 'fact', head: t('sv.units'), num: true, cell: r => num(r.units) }, { at: 'fact', head: t('lc.sold'), num: true, cell: r => num(r.sold) }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lc.over', { n: num(x.over) })}</p>}</> }}</Ready>
}
