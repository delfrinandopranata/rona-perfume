// What is left after tax, the frozen cost of the lots sold, returns and booked fees. One currency per market, never added together.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Button, Field, Input, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { Tab, Tabs } from '../../ui/tabs.tsx'
import { useMe } from '../me.ts'
import { originName } from './parts.tsx'

const day = (n: number) => dayAt(-n), by = ['store', 'house', 'cohort', 'sku']
export default function Margin() {
  useLang(); const me = useMe(), [v, set] = useKept('days', { from: day(29), to: day(0) }), [tab, setTab] = useKept('tab', 'store'), d = useView('margin', v), cash = (n: number) => money(n, me.currency)
  const name = (k: string, key: string) => k === 'cohort' ? t('mg.cohort.' + key) : k === 'store' ? key.split(' / ').map((x, i) => i ? x : originName(x)).join(' · ') : key
  return <Page title={t('nav.margin')} lead={t('mg.lead')}><div className="flex flex-wrap items-end gap-3"><Field label={t('st.from')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" value={v.from} onChange={e => e.target.value && set({ ...v, from: e.target.value })} /></Field><Field label={t('st.to')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" value={v.to} onChange={e => e.target.value && set({ ...v, to: e.target.value })} /></Field><span className="flex gap-1">{[7, 30, 90].map(n => <Button key={n} look="quiet" className="px-2" onClick={() => set({ from: day(n - 1), to: day(0) })}>{t('pf.days.n', { n })}</Button>)}</span></div>
    <Ready of={d} empty={x => !x.store.length && t('mg.none')}>{x => { const wait = (x.store as Row[]).reduce((a, r) => a + r.unsettled, 0); return <>{wait > 0 && <Notice tone="warn" title={t('mg.partial')}>{t('mg.partial.body', { n: wait })}</Notice>}{x.partial && <Notice tone="warn">{t('mg.cut')}</Notice>}<Tabs label={t('nav.margin')} value={tab} onChange={setTab} items={by.map(id => ({ id, label: t('mg.by.' + id) }))}>{by.map(k => <Tab key={k} value={k}><Table caption={t('mg.by.' + k)} rows={x[k] as Row[]} id={r => r.key} cols={[{ head: t('mg.by.' + k), cell: r => name(k, r.key) }, { head: t('f.qty'), num: true, cell: r => num(r.units) }, { head: t('mg.returned'), num: true, cell: r => num(r.returned) }, { head: t('mg.sales'), num: true, cell: r => cash(r.sales) }, { head: t('mg.cost'), num: true, cell: r => cash(-r.cost) }, { head: t('mg.fees'), num: true, cell: r => r.unsettled ? <>{cash(r.fees)}<span className="block text-xs text-soft">{t('mg.notyet')}</span></> : cash(r.fees) }, { head: t('mg.margin'), num: true, cell: r => <strong>{cash(r.margin)}</strong> }]} /></Tab>)}</Tabs></> }}</Ready></Page>
}
