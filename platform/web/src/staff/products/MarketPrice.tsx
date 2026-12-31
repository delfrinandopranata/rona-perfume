// What to ask on a marketplace so that as much is left as in the own shop. Nothing is saved.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { csv, download } from '../office/parts.tsx'
import { Figures, To, channel, skuName } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function MarketPrice() {
  const [open, set] = useState(false)
  return <Section title={t('eq.title')}><p className="max-w-prose text-sm text-soft">{t('eq.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('eq.show')}</Button>}</Section>
}
function List() {
  const me = useMe(), [shop, pick] = useState(''), d = useView('leaves.market', shop ? { shop } : {})
  return <Ready of={d} empty={x => !x.shops.length ? t('eq.none') : !x.items.length && t('lv.none')}>{x => { const cash = (n: number | null) => n === null ? '–' : money(n, x.currency), rows = x.items as Row[], unit = scale(x.currency), part = (n: number | null) => n === null ? '' : n / unit
    const file = () => download(`rona-marketplace-prices-${me.market}-${dayAt()}.csv`, csv(rows.map(r => ({ [t('f.code')]: r.code, [t('lv.product')]: skuName(r), [t('eq.shop')]: `${channel(x.shop.route)} · ${x.shop.shop}`, [t('eq.own')]: r.own / unit, [t('eq.needs')]: part(r.needs), [t('eq.there')]: part(r.there), [t('eq.want')]: part(r.want), [t('eq.now')]: part(r.now), [t('pt.currency')]: x.currency }))))
    return <div className="grid gap-4"><Field label={t('eq.shop')} className="max-w-sm"><Select value={x.shop.id} onChange={e => pick(e.target.value)}>{(x.shops as Row[]).map(s => <option key={s.id} value={s.id}>{channel(s.route)} · {s.shop}</option>)}</Select></Field>
      <Figures items={[[t('eq.share'), percent(Math.round(x.shop.share / 10) * 10)], [t('eq.sales'), cash(x.shop.sales)], [t('eq.low'), num(x.low)]]} />
      {x.never > 0 && <Notice tone="warn">{t('eq.never.n', { n: num(x.never) })}</Notice>}
      <Table caption={t('eq.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <><To href={'/staff/variants/' + r.id}>{skuName(r)}</To><span className="block text-sm font-normal text-soft">{t('eq.own.n', { n: cash(r.own) })}</span></> },
        { at: 'side', head: t('eq.needs'), num: true, cell: r => r.why ? <Badge tone="warn">{t(r.why === 'cost' || r.why === 'tax' ? 'lv.why.' + r.why : 'eq.' + r.why)}</Badge> : <b>{cash(r.needs)}</b> },
        { at: 'fact', head: t('eq.there'), num: true, cell: r => <span className={r.why === null && r.less > 0 ? 'text-warn' : ''}>{cash(r.there)}</span> }, { at: 'fact', head: t('eq.want'), num: true, cell: r => cash(r.want) }, { at: 'fact', head: t('eq.now'), num: true, cell: r => <span className={r.now !== null && r.now <= 0 ? 'font-bold text-bad' : ''}>{cash(r.now)}</span> }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lv.over', { n: num(x.over) })}</p>}<p className="max-w-prose text-sm text-soft">{t('eq.note', { step: cash(x.step) })}</p>
      <Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button></div> }}</Ready>
}
