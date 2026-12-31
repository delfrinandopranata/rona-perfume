// What each marketplace keeps of the sales: commission, service, affiliates and shipping, by shop and by month.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, money, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Facts, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { useMe } from '../me.ts'
import { Focus, csv, download } from '../office/parts.tsx'
import { shopName } from './parts.tsx'

const KINDS = ['commission', 'service', 'affiliate', 'shipping']
export function Kept() {
  const me = useMe(), d = useView('kept')
  return <Ready of={d}>{x => {
    const all = x.total as Row | null, cash = (n: number) => money(n, x.currency), some = (n: number) => n ? cash(n) : '–', share = (n: number | null) => n === null ? '–' : percent(Math.round(n / 10) * 10), unit = scale(x.currency)
    if (!all) return <Notice>{t('kp.none')}</Notice>
    const file = () => download(`rona-marketplace-fees-${me.market}-${dayAt()}.csv`, csv((x.lines as Row[]).map(r => ({ [t('ch.shop')]: shopName(r), [t('kp.month')]: r.ym, ...Object.fromEntries(['sales', ...KINDS, 'kept', 'tax', 'held', 'other'].map(k => [t('kp.' + k), r[k] / unit])), [t('pt.currency')]: x.currency }))))
    const apart = ['tax', 'held', 'other'].filter(k => all[k])
    return <div className="grid gap-6"><p className="max-w-prose text-soft">{t('kp.what')}</p>
      <Focus label={t('kp.share')} value={share(all.share)} facts={[{ label: t('kp.sales'), value: cash(all.sales) }, { label: t('kp.kept'), value: cash(all.kept) }]} />
      <Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button>
      <Section title={t('kp.shops')}><Table caption={t('kp.shops')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('ch.shop'), cell: shopName }, { at: 'side', head: t('kp.share'), num: true, cell: r => <b>{share(r.share)}</b> }, { at: 'note', head: t('kp.change'), cell: r => r.now === null || r.was === null ? '–' : <span className={r.now - r.was >= 100 ? 'font-bold text-bad' : ''}>{t('kp.change.n', { was: share(r.was), now: share(r.now) })}</span> }, { at: 'fact', head: t('kp.sales'), num: true, cell: r => cash(r.sales) }, ...KINDS.map(k => ({ at: 'fact' as const, head: t('kp.' + k), num: true, cell: (r: Row) => some(r[k]) }))]} /><p className="max-w-prose text-sm text-soft">{t('kp.change.what', { half: monthName(x.half) })}</p></Section>
      <Section title={t('kp.months')}><Table caption={t('kp.months')} rows={x.months as Row[]} id={r => r.ym} cols={[{ at: 'lead', head: t('kp.month'), cell: r => monthName(r.ym) }, { at: 'side', head: t('kp.share'), num: true, cell: r => <b>{share(r.share)}</b> }, { at: 'fact', head: t('kp.sales'), num: true, cell: r => cash(r.sales) }, { at: 'fact', head: t('kp.kept'), num: true, cell: r => cash(r.kept) }]} /></Section>
      {apart.length > 0 && <Section title={t('kp.apart')}><Facts items={apart.map(k => [t('kp.' + k), <span key="n" className="whitespace-nowrap">{cash(all[k])}</span>])} /></Section>}</div> }}</Ready>
}
