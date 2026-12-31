// Inside a quote that is not accepted yet: what each line leaves after tax and the goods, the smallest share first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { Figures, skuName } from '../parts/index.tsx'

export function QuoteLeaves({ id, state, rev }: { id: string; state: string; rev: number }) {
  const me = useMe(); if (!holds(me, ['finance', 'owner', 'buyer'], true) || !['draft', 'review', 'approved'].includes(state)) return null
  return <Section title={t('ql.title')}><Left key={rev} id={id} /></Section>
}
function Left({ id }: { id: string }) {
  const d = useView('trade.leaves', { id }), share = (bp: number | null) => bp === null ? '–' : percent(Math.round(bp / 100) * 100)
  return <Ready of={d}>{x => { const cash = (n: number | null) => n === null ? '–' : money(n, x.currency), rows = x.items as Row[], some = x.open < rows.length
    return <>{x.loses > 0 ? <Notice tone="bad">{t('ql.loses', { n: num(x.loses), of: num(rows.length) })}</Notice> : some && !x.open && <Notice tone="good">{t('ql.fine')}</Notice>}{x.open > 0 && <Notice tone="warn">{t('ql.open', { n: num(x.open) })}</Notice>}
      {some && <Figures items={[[t('ql.left'), cash(x.left)], [t('ql.share'), share(x.left > 0 ? x.share : null)], [t('ql.net'), cash(x.net)]]} />}
      <p className="max-w-prose text-sm text-soft">{t('ql.what')}{x.samples > 0 && ' ' + t('ql.samples', { n: num(x.samples) })}</p>
      <Table caption={t('ql.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal whitespace-nowrap text-soft">{t('ql.each', { n: num(r.qty), price: cash(r.unit) })}</span></> },
        { at: 'side', head: t('ql.left'), num: true, cell: r => r.why ? <Badge tone="warn">{t('lv.why.' + r.why)}</Badge> : <b className={'whitespace-nowrap' + (r.left <= 0 ? ' text-bad' : '')}>{cash(r.left)}</b> },
        { at: 'fact', head: t('ql.unit'), num: true, cell: r => <span className="whitespace-nowrap">{cash(r.each)}</span> }, { at: 'fact', head: t('ql.share'), num: true, cell: r => share(r.left > 0 ? r.share : null) }, { at: 'fact', head: t('ql.shop'), num: true, cell: r => cash(r.shop) }, { at: 'fact', head: t('ql.off'), num: true, cell: r => r.off === null ? '–' : r.off > 0 ? share(r.off) : t('ql.none') }]} /></> }}</Ready>
}
