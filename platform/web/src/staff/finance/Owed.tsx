// Who still has to pay the company and since when, and what it still has to pay its suppliers and by when.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, scale } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Focus, csv, download } from '../office/parts.tsx'
import { To, channel } from '../parts/index.tsx'

const AGES = ['ow.30', 'ow.60', 'ow.90', 'ow.over']
export default function Owed() {
  useLang(); const me = useMe(), d = useView('owed')
  return <Page title={t('nav.owed')} lead={t('ow.lead')}><Ready of={d}>{x => {
    const cash = (n: number) => money(n, x.currency), some = (n: number) => n ? cash(n) : '–', customers = x.customers as Row[], markets = x.markets as Row[], suppliers = x.suppliers as Row[], unknown = t('ow.unknown')
    const file = () => { const row = (side: string, who: string, part: string, n: number) => n ? [{ [t('ow.side')]: side, [t('f.name')]: who, [t('ow.part')]: part, [t('ow.open')]: n / scale(x.currency), [t('pt.currency')]: x.currency }] : []
      download(`rona-owed-${me.market}-${dayAt()}.csv`, csv([...customers.flatMap(r => (r.parts as number[]).flatMap((n, i) => row(t('ow.in'), r.name ?? unknown, t(AGES[i]), n))), ...markets.flatMap(r => [...row(t('ow.in'), channel(r.id), t('ow.30'), r.owed - r.old), ...row(t('ow.in'), channel(r.id), t('ow.old'), r.old), ...row(t('ow.in'), channel(r.id), t('ow.paper'), r.paper)]), ...suppliers.flatMap(r => ['late', 'week', 'later', 'undated', 'credit', 'consigned'].flatMap(k => row(t('ow.out'), r.name ?? unknown, t('ow.' + k), r[k])))])) }
    return <><div className="grid items-start gap-x-10 gap-y-5 xl:grid-cols-2">
      <Focus label={t('ow.in')} value={cash(x.in.total)} facts={[{ label: t('ow.old'), value: cash(x.in.old), hot: x.in.old > 0 }, ...(x.dispute > 0 ? [{ label: t('ow.dispute'), value: cash(x.dispute), sub: t('ow.apart') }] : []), ...(x.ahead ? [{ label: t('ow.ahead'), value: cash(x.ahead), sub: t('ow.apart') }] : [])]} />
      <Focus label={t('ow.out')} value={cash(x.out.total)} facts={[{ label: t('ow.late'), value: cash(x.out.late), hot: x.out.late > 0 }, { label: t('ow.week'), value: cash(x.out.week) }]} /></div>
      {!customers.length && !markets.length && !suppliers.length ? <Notice>{t('ow.none')}</Notice> : <><Button look="plain" size="sm" className="justify-self-start" onClick={file}>{t('of.export')}</Button>
        <Section title={t('ow.customers')} action={<To href="/staff/trade">{t('nav.trade')}</To>}><p className="max-w-prose text-sm text-soft">{t('ow.customers.what')}</p><Table caption={t('ow.customers')} rows={customers} id={r => r.id} cols={[{ at: 'lead', head: t('ow.customer'), cell: r => <><To href={'/staff/trade/statement/' + r.id}>{r.name ?? unknown}</To>{r.oldest && <span className="block text-sm font-normal text-soft">{t('ow.since', { day: date(r.oldest) })}</span>}</> }, { at: 'side', head: t('ow.open'), num: true, cell: r => <b>{cash(r.owed)}</b> }, ...AGES.map((k, i) => ({ head: t(k), num: true, cell: (r: Row) => some(r.parts[i]) }))]} /></Section>
        <Section title={t('ow.markets')} action={<To href="/staff/settlement">{t('nav.settlement')}</To>}><p className="max-w-prose text-sm text-soft">{t('ow.markets.what')}</p><Table caption={t('ow.markets')} rows={markets} id={r => r.id} cols={[{ at: 'lead', head: t('ow.market'), cell: r => channel(r.id) }, { at: 'side', head: t('ow.open'), num: true, cell: r => <b>{cash(r.total)}</b> }, { head: t('ow.30'), num: true, cell: r => some(r.owed - r.old) }, { head: t('ow.old'), num: true, cell: r => some(r.old) }, { head: t('ow.paper'), num: true, cell: r => r.paper ? <>{cash(r.paper)}<span className="block text-soft">{t('ow.since', { day: date(r.paper_day) })}</span></> : '–' }]} /></Section>
        <Section title={t('ow.suppliers')} action={<To href="/staff/partners">{t('nav.partners')}</To>}><p className="max-w-prose text-sm text-soft">{t('ow.suppliers.what')}</p><Table caption={t('ow.suppliers')} rows={suppliers} id={r => r.id} cols={[{ at: 'lead', head: t('ow.supplier'), cell: r => <>{r.name ? <To href={'/staff/partners/account/' + r.id}>{r.name}</To> : unknown}{r.next && <span className="block text-sm font-normal text-soft">{t('ow.next', { day: date(r.next) })}</span>}</> }, { at: 'side', head: t('ow.open'), num: true, cell: r => <b>{cash(r.total)}</b> }, { head: t('ow.late'), num: true, cell: r => r.late ? <b className="text-bad">{cash(r.late)}</b> : '–' }, { head: t('ow.week'), num: true, cell: r => some(r.week) }, { head: t('ow.later'), num: true, cell: r => some(r.later) }, { head: t('ow.undated'), num: true, cell: r => some(r.undated) }, { head: t('ow.credit'), num: true, cell: r => some(r.credit) }, { head: t('ow.consigned'), num: true, cell: r => some(r.consigned) }]} /></Section></>}</> }}</Ready></Page>
}
