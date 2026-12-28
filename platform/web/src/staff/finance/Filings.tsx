// Tax documents prepared for Coretax or MyInvois. A person files them. Nothing here is sent.
import { layouts, layoutsOf, monthly, taxCodes } from '../../../../server/layouts.ts'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, dayAt, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useKept, useUrl } from '../../lib/router.tsx'
import type { Picks, Shapes } from '../../ui/form.tsx'
import { Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Tab, Tabs } from '../../ui/tabs.tsx'
import { useMe } from '../me.ts'
import { Edit, Files, Focus, word } from '../office/parts.tsx'
import { partOf, useFound } from '../parts/index.tsx'
import { monthName } from './accounts.ts'
import { MonthStep } from './Path.tsx'

const answers = ['corrects', 'acknowledgement', 'rejection'], buyer = ['name', 'tin', 'id_type', 'id', 'branch', 'sst', 'address', 'city', 'postcode', 'state', 'country', 'phone', 'email'].map(x => 'buyer_' + x)
/** State codes published by LHDN. The names are the same in every language. */
export const states = ['Johor', 'Kedah', 'Kelantan', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Pulau Pinang', 'Perak', 'Perlis', 'Selangor', 'Terengganu', 'Sabah', 'Sarawak', 'WP Kuala Lumpur', 'WP Labuan', 'WP Putrajaya'].map((label, i) => ({ value: String(i + 1).padStart(2, '0'), label }))
const months = () => { const [y, m] = dayAt().split('-').map(Number); return Array.from({ length: 12 }, (_, i) => { const x = new Date(Date.UTC(y, m - i - 2, 1)).toISOString().slice(0, 7); return { value: x, label: monthName(x) } }) }
/** Only the fields this market's template uses. The answer fields are filled by recording the result. */
export function filingForm(market: string, month: boolean, picks: Picks = {}) {
  const ID = market === 'ID', main = layoutsOf(market).find(x => monthly(x) === month)!
  return {
    kind: 'filing', skip: [...answers, ...(month ? ['template', 'order', 'parcel', ...buyer] : ['month', ...(ID ? ['buyer_tin', 'buyer_sst', 'buyer_city', 'buyer_postcode', 'buyer_state', 'buyer_phone'] : ['buyer_branch'])]), ...(ID ? ['tax_exemption'] : [])],
    // The sale comes first, right under the search for it.
    change: (s: Shapes): Shapes => ({ ...(s.order && { order: s.order }), ...(s.parcel && { parcel: s.parcel }), ...s, tax_code: { ...s.tax_code, of: taxCodes[main] }, ...(s.template && { template: { ...s.template, of: layoutsOf(market).filter(x => !monthly(x)) } }), ...(s.buyer_id_type && { buyer_id_type: { ...s.buyer_id_type, of: ID ? ['TIN', 'NIK', 'PASSPORT', 'OTHER'] : ['BRN', 'NRIC', 'PASSPORT', 'ARMY'] } }), ...(s.month && { month: { ...s.month, optional: false } }) }),
    heads: month ? {} : { order: t('fl.head.sale'), template: t('fl.head.doc'), buyer_name: t('fl.head.buyer'), party_fields: t('fl.head.more') } as Row,
    picks: { ...picks, month: months(), buyer_state: states }, initial: { template: main, template_version: layouts[main] } as Row,
    hints: { applicability: t('fl.applicability.hint'), party_fields: t('fl.party.hint'), template_version: t('fl.version.hint'), tax_code: t('fl.code.hint'), buyer_branch: t('fl.branch.hint') }
  }
}
export default function Filings() {
  useLang(); const me = useMe(), [tab, setTab] = useKept('tab', partOf(useUrl()) === 'seller' ? 'seller' : 'docs'), ym = new URLSearchParams(useUrl().split('?')[1]).get('ym') ?? undefined, d = useView('docs', { kind: 'filing', n: 500 }), orders = useFound('orders', {}, { label: t('py.find'), none: t('or.none') }, () => true, o => o.number), trade = useView('trade'), ID = me.market === 'ID'
  const open = (r: Row) => r.id ? go('/staff/filings/' + encodeURIComponent(r.id)) : d.reload()
  const picks = { order: orders.options, parcel: ((trade.data?.parcels ?? []) as Row[]).filter(p => ['sent', 'purged'].includes(p.state) && p.problem !== 'RELEASED').map(p => ({ value: p.id, label: `T-${p.id.slice(-8).toUpperCase()} · ${p.name} × ${p.qty}` })) }
  // Coming from the month path, the form already names that month.
  const base = filingForm(me.market, true), forMonth = ym && (base.picks.month as { value: string }[]).some(m => m.value === ym) ? { ...base, initial: { ...base.initial, month: ym } } : base
  return <Page title={t('nav.filings')} lead={t('fl.lead')} action={tab === 'docs' && <div className="flex flex-wrap gap-2"><Edit {...forMonth} label={t('fl.new.month')} look={ym ? 'primary' : 'plain'} size="md" after={open} /><Edit {...filingForm(me.market, false, picks)} find={orders.find} label={t('fl.new')} look={ym ? 'plain' : 'primary'} size="md" after={open} /></div>}><MonthStep at="file" ym={ym}>
    <Tabs label={t('nav.filings')} value={tab} onChange={setTab} items={[{ id: 'docs', label: t('fl.tab.docs') }, ...(me.kinds.some(k => k.kind === 'tax_profile') ? [{ id: 'seller', label: t('fl.tab.seller') }] : [])]}>
      <Tab value="docs" className="grid gap-5"><Notice>{t('fl.manual')}</Notice><Ready of={d} empty={x => !x.items.length && t('none.tax')}>{x => { const n = (...s: string[]) => (x.items as Row[]).filter(r => s.includes(r.state)).length, fixed = new Set((x.items as Row[]).map(r => r.data.corrects)), refused = (x.items as Row[]).filter(r => r.state === 'rejected' && !fixed.has(r.id)).length; return <div className="grid gap-5"><Focus label={t('fl.todo')} value={num(n('draft', 'approved') + refused)} facts={[{ label: t('fl.refused'), value: num(refused), hot: refused > 0 }, { label: t('fl.answer'), value: num(n('pending')) }, { label: t('fl.done'), value: num(n('acknowledged')) }]} /><Table caption={t('nav.filings')} rows={x.items as Row[]} id={r => r.id} onOpen={r => go('/staff/filings/' + encodeURIComponent(r.id))} cols={[{ at: 'lead', head: t('f.template'), cell: r => word('template', r.data.template) }, { at: 'side', head: t('of.status'), cell: r => <State of={r.state} /> }, { at: 'note', head: t('f.order'), cell: r => r.data.month ? monthName(r.data.month) : (r.data.order ? r.named?.order ?? r.data.order : r.data.parcel ? 'T-' + r.data.parcel.slice(-8).toUpperCase() : '–') }, { head: t('f.reference'), cell: r => r.data.acknowledgement || '–' }, { at: 'note', head: t('rc.updated'), cell: r => dateTime(r.updated) }]} /></div> }}</Ready></Tab>
      <Tab value="seller"><Files kind="tax_profile" title={r => r.data.legal_name} label={t('fl.seller.new')} lead={t('fl.seller.lead')} picks={{ state_code: states }} hints={ID ? { branch_id: t('fl.branch.hint') } : undefined} change={s => Object.fromEntries(Object.entries(s).filter(([k]) => !(ID ? ['reg_no', 'sst_no', 'msic', 'activity', 'state_code'] : ['branch_id']).includes(k)))} /></Tab>
    </Tabs></MonthStep></Page>
}
