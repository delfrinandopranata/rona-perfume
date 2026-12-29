// What became of the discovery sets: how many led to a bottle, how soon, and which scent it was.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { Figures } from '../parts/index.tsx'

/** Of all sets handed over. Leaving the open credits out would show a young month far too high. */
const share = (r: Row) => percent(Math.round(r.bottle / r.sold * 100) * 100)
export function Sets() {
  const d = useView('sets')
  return <><p className="max-w-prose text-sm text-soft">{t('sb.what')}</p><Ready of={d} empty={x => !x.sold && t('sb.none')}>{x => {
    const cash = (n: number) => money(n, x.currency), n = (k: string, head = t('sb.' + k)) => ({ head, num: true, cell: (r: Row) => r[k] ? num(r[k]) : '–' })
    const cols = [{ at: 'side' as const, head: t('sb.share'), num: true, cell: (r: Row) => <b>{share(r)}</b> }, n('sold'), n('bottle'), n('coming'), n('open'), n('lapsed'), n('back')]
    return <>{x.more && <Notice>{t('sb.more', { n: num(x.sold) })}</Notice>}<Figures items={[[t('sb.sold'), num(x.sold)], [t('sb.share'), share(x)], [t('sb.days'), x.days === null ? '–' : t('sb.days.n', { n: num(x.days) })], [t('sb.sales'), cash(x.sales)]]} />
      {x.scents.length > 0 && <Section title={t('sb.scents')}><Table caption={t('sb.scents')} rows={x.scents as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => r.name }, { at: 'side', head: t('sb.bottle'), num: true, cell: r => <b>{num(r.n)}</b> }, { head: t('sb.sales'), num: true, cell: r => cash(r.sales) }]} /></Section>}
      <Section title={t('sb.months')}><Table caption={t('sb.months')} rows={x.months as Row[]} id={r => r.ym} cols={[{ at: 'lead', head: t('sb.month'), cell: r => monthName(r.ym) }, ...cols]} /></Section>
      {x.kits.length > 1 && <Section title={t('sb.kits')}><Table caption={t('sb.kits')} rows={x.kits as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => `${r.name} · ${r.code}` }, ...cols]} /></Section>}</> }}</Ready></>
}
