// What past price changes did to the sales and to the money that is left, the largest fall first.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { csv, download } from '../office/parts.tsx'
import { Figures, To, channel, skuName } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function PriceDid() {
  const [open, set] = useState(false)
  return <Section title={t('pd.title')}><p className="max-w-prose text-sm text-soft">{t('pd.what')}</p>{open ? <List /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('pd.show')}</Button>}</Section>
}
function List() {
  const me = useMe(), d = useView('leaves.did')
  return <Ready of={d} empty={x => !x.items.length && !x.waiting && t(x.short ? 'pd.short.only' : 'pd.none')}>{x => { const cash = (n: number) => money(n, x.currency), more = (n: number) => (n > 0 ? '+' : '') + cash(n), rows = x.items as Row[], waits = x.waits as Row[], unit = scale(x.currency), where = (r: Row) => (r.channels as string[]).map(channel).join(', ')
    const lead = (r: Row) => <><To href={'/staff/variants/' + r.sku}>{skuName(r)}</To><span className="block text-sm font-normal text-soft">{t('pd.step', { a: cash(r.was), b: cash(r.now) })}</span><span className="block text-sm font-normal text-soft">{date(r.at)} · {where(r)}</span></>
    const file = () => download(`rona-price-changes-${me.market}-${dayAt()}.csv`, csv(rows.map(r => ({ [t('f.code')]: r.code, [t('lv.product')]: skuName(r), [t('pd.day')]: date(r.at), [t('pd.where')]: where(r), [t('pd.old')]: r.was / unit, [t('pd.new')]: r.now / unit, [t('pd.weeks')]: r.weeks, [t('pd.units.before')]: r.before.pace, [t('pd.units.after')]: r.after.pace, [t('pd.left.before')]: r.before.left / unit, [t('pd.left.after')]: r.after.left / unit, [t('pd.gain')]: r.gain / unit, [t('pt.currency')]: x.currency }))))
    return <div className="grid gap-4"><Figures items={[[t('pd.more'), num(x.more)], [t('pd.less'), num(x.less)], [t('pd.waiting'), num(x.waiting)]]} />
      {rows.length > 0 && <Table caption={t('pd.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <>{lead(r)}{(r.before.cut > 0 || r.after.cut > 0) && <span className="block text-sm font-normal text-warn">{t('pd.cut', { a: num(r.before.cut), b: num(r.after.cut) })}</span>}{r.out && <span className="block text-sm font-normal text-soft">{t('pd.out')}</span>}</> },
        { at: 'side', head: t('pd.gain'), num: true, cell: r => r.quiet ? t('pd.quiet') : <b className={r.gain < 0 ? 'text-bad' : ''}>{more(r.gain)}</b> },
        { at: 'fact', head: t('pd.units'), num: true, cell: r => t('pd.step', { a: num(r.before.pace), b: num(r.after.pace) }) }, { at: 'fact', head: t('pd.left'), num: true, cell: r => t('pd.step', { a: cash(r.before.left), b: cash(r.after.left) }) }, { at: 'fact', head: t('pd.weeks'), num: true, cell: r => num(r.weeks) }]} />}
      {x.over > 0 && <p className="text-sm text-soft">{t('lv.over', { n: num(x.over) })}</p>}
      {waits.length > 0 && <><h3 className="font-bold">{t('pd.waiting')}</h3><Table caption={t('pd.waiting')} rows={waits} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: lead }, { at: 'side', head: t('pd.due'), num: true, cell: r => date(r.due) }]} /></>}
      {x.short > 0 && <p className="max-w-prose text-sm text-soft">{t('pd.short', { n: num(x.short) })}</p>}
      {rows.length > 0 && <><p className="max-w-prose text-sm text-soft">{t('pd.note')}</p><Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button></>}</div> }}</Ready>
}
