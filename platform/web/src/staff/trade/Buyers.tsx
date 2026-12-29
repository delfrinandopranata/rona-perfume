// What each trade customer bought, and who buys less than before.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Notice, Ready, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { csv, download } from '../office/parts.tsx'
import { Figures, skuName } from '../parts/index.tsx'

export function Buyers() {
  const me = useMe(), d = useView('trade.buyers')
  return <><p className="max-w-prose text-sm text-soft">{t('wb.what')}</p><Ready of={d} empty={x => !x.items.length && t('wb.none')}>{x => {
    const cash = (n: number) => money(n, x.currency), items = x.items as Row[], quiet = (r: Row) => r.buys && r.was > 0 && r.now <= 0, share = (r: { net: number; margin: number }) => r.net > 0 ? percent(Math.round(r.margin / r.net * 1000) * 10) : '–'
    const file = () => download(`rona-trade-customers-${me.market}-${dayAt()}.csv`, csv(items.map(r => ({ [t('wb.customer')]: r.name, [t('wb.net')]: r.net / scale(x.currency), [t('wb.margin')]: r.margin / scale(x.currency), [t('wb.now')]: r.now / scale(x.currency), [t('wb.was')]: r.was / scale(x.currency), [t('wb.units')]: r.units, [t('wb.last')]: r.last ?? '', [t('wb.top')]: r.top ? skuName(r.top) : '', [t('pt.currency')]: x.currency }))))
    return <>{x.quiet > 0 && <Notice tone="warn">{t('wb.quiet.n', { n: num(x.quiet) })}</Notice>}<Figures items={[[t('wb.net'), cash(x.net)], [t('wb.margin'), share(x as Row & { net: number; margin: number })], [t('wb.now'), cash(x.now)], [t('wb.was'), cash(x.was)]]} /><Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button>
      <Table caption={t('wb.title')} rows={items} id={r => r.id} cols={[{ at: 'lead', head: t('wb.customer'), cell: r => <>{r.name}{quiet(r) && <span className="block"><Badge tone="warn">{t('wb.quiet')}</Badge></span>}</> }, { at: 'side', head: t('wb.net'), num: true, cell: r => <b>{cash(r.net)}</b> }, { head: t('wb.margin'), num: true, cell: r => share(r as Row & { net: number; margin: number }) }, { head: t('wb.now'), num: true, cell: r => r.now ? cash(r.now) : '–' }, { head: t('wb.was'), num: true, cell: r => r.was ? cash(r.was) : '–' }, { head: t('wb.last'), cell: r => r.last ? date(r.last) : t('wb.never') }, { head: t('wb.top'), cell: r => r.top ? `${num(r.top.units)} × ${skuName(r.top)}` : '–' }]} /></> }}</Ready></>
}
