// What products cost to buy now and before, and how much of today's price that takes. The largest rise stands first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Table } from '../../ui/index.tsx'
import { Figures, To, skuName } from '../parts/index.tsx'

export function Costs() {
  const d = useView('costs')
  return <><Notice>{t('cc.what')}</Notice><Ready of={d} empty={x => !x.items.length && t('cc.none')}>{x => { const cash = (n: number) => money(n, x.currency), more = (n: number) => (n > 0 ? '+' : '') + cash(n), share = (cost: number, r: Row) => percent(Math.round(cost / r.price * 10000))
    return <>{x.more && <Notice tone="warn">{t('cc.more', { n: num(5000) })}</Notice>}<Figures items={[[t('cc.up'), num(x.up)], [t('cc.down'), num(x.down)], [t('cc.extra'), more(x.extra)]]} /><Table caption={t('cc.title')} rows={x.items as Row[]} id={r => r.id} cols={[
      { at: 'lead', head: t('cc.product'), cell: r => <><To href={'/staff/variants/' + r.id}>{skuName(r)}</To>{r.supplier && <span className="block text-sm font-normal text-soft">{r.supplier}</span>}</> },
      { at: 'side', head: t('cc.now'), num: true, cell: r => <><b>{cash(r.cost)}</b>{r.rise ? <span className={'block text-sm ' + (r.rise > 0 ? 'font-bold text-bad' : 'text-good')}>{(r.rise > 0 ? '+' : '') + percent(r.rise)}</span> : null}</> },
      { head: t('cc.before'), num: true, cell: r => r.before === null ? '–' : cash(r.before) }, { head: t('cc.since'), cell: r => r.since ? date(r.since) : '–' }, { head: t('cc.extra'), num: true, cell: r => r.extra ? more(r.extra) : '–' },
      { head: t('cc.share'), num: true, cell: r => r.price ? r.before === null ? share(r.cost, r) : t('cc.fromto', { a: share(r.before, r), b: share(r.cost, r) }) : '–' }, { head: t('cc.next'), num: true, cell: r => r.next ? <>{cash(r.next.cost)}<span className="block text-soft">{r.next.order}</span></> : '–' }]} /></> }}</Ready></>
}
