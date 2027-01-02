// Business accounts, quotes and the parcels that still need a hand.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useKept, useUrl } from '../../lib/router.tsx'
import { Badge, Dialog, Facts, Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Tab, Tabs } from '../../ui/tabs.tsx'
import { holds, useMe } from '../me.ts'
import { Edit, Flow, Focus, lastDay } from '../office/parts.tsx'
import { opens } from '../core/homes.ts'
import { To, partOf } from '../parts/index.tsx'
import { Until, soonest } from '../core/Records.tsx'
import { Buyers } from './Buyers.tsx'
import { Parcels } from './Quote.tsx'
import { QuoteFate } from './QuoteFate.tsx'
import { QuoteForm } from './QuoteForm.tsx'

/** Whether an account may still order. Without that there is no credit to use. */
const buys = (a: Row) => a.state === 'approved' && !a.expired
export default function Trade() {
  useLang(); const me = useMe(), d = useView('trade', {}, 60), places = useView('organisation'), rich = me.kinds.some(k => k.kind === 'trade_account'), [tab, setTab] = useKept('tab', rich && partOf(useUrl()) === 'accounts' ? 'accounts' : 'quotes'), [on, set] = useState<string | null>(null)
  const open = (id: string) => go('/staff/trade/quotes/' + encodeURIComponent(id))
  return <Page title={t('nav.trade')} lead={t('tr.intro')}><Ready of={d}>{x => {
    const waiting = (x.parcels as Row[]).filter(p => ['held', 'reserved'].includes(p.state) || (p.problem !== 'RELEASED' && !p.delivered && p.back < p.qty)), accounts = x.accounts as Row[], account = accounts.find(a => a.id === on), skus = (x.skus as Row[]).map(k => ({ value: k.id, label: k.name + ' · ' + k.code })), due = (x.quotes as Row[]).filter(q => ['accepted', 'closed'].includes(q.state)).reduce((a, q) => a + Math.max(0, q.total - q.paid), 0), toSend = { label: t('tr.waiting'), value: num(waiting.length) }
    return <>{rich ? <Focus label={t('tr.due')} value={money(due, me.currency)} facts={[toSend, { label: t('tr.owed.sent'), value: money(accounts.reduce((a, r) => a + r.owed, 0), me.currency) }, { label: t('tr.reviewing'), value: num(x.quotes.filter((q: Row) => q.state === 'review').length) }]} /> : <Focus {...toSend} />}<Tabs label={t('nav.trade')} value={tab} onChange={setTab} items={[{ id: 'quotes', label: t('tr.quotes') }, ...(rich ? [{ id: 'accounts', label: t('tr.accounts') }, ...(holds(me, ['manager', 'buyer', 'finance', 'owner'], true) ? [{ id: 'buyers', label: t('wb.title') }] : [])] : []), { id: 'parcels', label: `${t('tr.parcels')} (${num(waiting.length)})` }]}>
      <Tab value="quotes" className="grid gap-4"><div><QuoteForm label={t('tr.quote.new')} skus={skus} picks={{ account: accounts.filter(buys).map(a => ({ value: a.id, label: a.legal_name })), location: ((places.data?.locations ?? []) as Row[]).filter(l => l.state === 'active').map(l => ({ value: l.id, label: l.name })) }} after={id => id ? open(id) : d.reload()} /></div>
        {x.quotes.length ? <Table caption={t('tr.quotes')} rows={[...x.quotes as Row[]].sort((a, b) => Number(unmade(b) > 0) - Number(unmade(a) > 0))} id={q => q.id} onOpen={q => open(q.id)} cols={[{ at: 'lead', head: t('tr.account'), cell: q => q.account_name }, { at: 'side', head: t('of.status'), cell: q => <span className="inline-flex flex-wrap justify-end gap-1 sm:justify-start"><State of={q.state} />{q.expired && q.state !== 'closed' && <Badge tone="bad">{t('state.expired')}</Badge>}{unmade(q) > 0 && <Badge tone="warn">{q.unpaid ? t('tr.undeposited') : t('tr.unmade', { n: num(unmade(q)) })}</Badge>}</span> }, { head: t('tr.progress'), num: true, cell: q => num(q.lines.reduce((a: number, l: Row) => a + l.sent, 0)) + ' / ' + num(q.lines.reduce((a: number, l: Row) => a + l.qty, 0)) }, ...(rich ? [{ head: t('of.total'), num: true, cell: (q: Row) => money(q.total, me.currency) }, { head: t('tr.paid'), num: true, cell: (q: Row) => money(q.paid, me.currency) }] : []), { head: t('f.expires'), cell: q => lastDay(q.expires) }]} /> : <p className="text-soft">{t('none.quote')}</p>}</Tab>
      <Tab value="accounts" className="grid gap-4"><div><Edit kind="trade_account" label={t('tr.account.new')} look="primary" size="md" after={d.reload} hints={{ rights: t('tr.rights.hint') }} /></div>
        {accounts.length ? <Table caption={t('tr.accounts')} rows={[...accounts].sort(soonest)} id={a => a.id} onOpen={a => set(a.id)} cols={[{ at: 'lead', head: t('f.legal_name'), cell: a => a.legal_name }, { at: 'side', head: t('of.status'), cell: a => a.expired ? <Badge tone="bad">{t('state.expired')}</Badge> : <State of={a.state} /> }, { head: t('tr.owed'), num: true, cell: a => money(a.owed, me.currency) }, { head: t('tr.prepaid'), num: true, cell: a => money(a.prepaid, me.currency) }, { head: t('tr.room'), num: true, cell: a => buys(a) ? <span className={a.room < 0 ? 'font-bold text-bad' : ''}>{money(a.room, me.currency)}</span> : '–' }, { head: t('f.expires'), cell: a => <Until at={a.expires} on={a.state === 'approved'} /> }]} /> : <p className="text-soft">{t('none.account')}</p>}</Tab>
      <Tab value="buyers" className="grid gap-4">{tab === 'buyers' && <><Buyers /><QuoteFate /></>}</Tab>
      <Tab value="parcels" className="grid gap-4">{waiting.some(p => p.state === 'reserved') && <div><To href="/staff/trade/gather">{t('gp.open')}</To></div>}{waiting.length ? <Parcels rows={waiting} places={(places.data?.locations ?? []) as Row[]} after={d.reload} showQuote /> : <p className="text-soft">{t('tr.parcels.none')}</p>}</Tab>
      <Dialog side open={!!account} onClose={() => set(null)} title={account?.legal_name ?? ''}>{account && <Account a={account} after={d.reload} />}</Dialog>
    </Tabs></> }}</Ready></Page>
}
/** Units of an accepted quote that are in no parcel yet. An expired quote takes no more parcels. */
const unmade = (q: Row) => q.state === 'accepted' && !q.expired ? (q.lines as Row[]).reduce((a, l) => a + l.qty - l.held - l.reserved - l.sent, 0) : 0
function Account({ a, after }: { a: Row; after: () => void }) {
  const me = useMe(), d = useView('doc', { id: a.id })
  return <>{a.expired && <Notice tone="bad">{t('tr.account.expired')}</Notice>}<Facts items={[[t('of.status'), <State of={a.state} />], [t('f.rights'), a.rights], [t('f.contact'), a.contact], [t('f.addresses'), a.addresses.length ? <span className="whitespace-pre-line">{a.addresses.join('\n')}</span> : '–'], [t('f.territories'), a.territories.map((m: string) => t('v.market.' + m)).join(', ')], [t('f.credit_limit'), money(a.credit_limit, me.currency)], [t('tr.owed'), money(a.owed, me.currency)], [t('tr.prepaid'), money(a.prepaid, me.currency)], [t('tr.reserved'), money(a.reserved, me.currency)], [t('tr.room'), buys(a) ? <b>{money(a.room, me.currency)}</b> : '–'], [t('f.expires'), lastDay(a.expires)]]} />
    {opens(me, '/staff/trade/statement/' + a.id) && <div><To href={'/staff/trade/statement/' + a.id}>{t('sa.open')}</To></div>}
    {d.data && <div><Edit kind="trade_account" label={t('rc.edit')} record={d.data} after={() => { d.reload(); after() }} /></div>}<Flow key={d.data?.rev} id={a.id} after={after} /></>
}
