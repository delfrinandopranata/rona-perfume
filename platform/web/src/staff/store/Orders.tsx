import { staff, useLong } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useKept, useUrl } from '../../lib/router.tsx'
import { Field, Input, More, Page, Ready, Select, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, To, text, useChoices, wholeCode } from '../parts/index.tsx'
import { ScanButton } from './ScanBox.tsx'
import { channel, channelIds } from '../products/Variant.tsx'

export default function Orders() {
  useLang(); const me = useMe(), asked = new URLSearchParams(useUrl().split('?')[1] ?? '').get('do') ?? '', pick = useChoices(), [f, set] = useKept('find', { state: '', channel: '', q: '' }), d = useLong('orders', f, 60)
  return <Page title={t('nav.orders')} lead={t('or.lead')} action={<Act key={asked} op="order.collect" start={asked === 'collect'} label={t('or.collect')} look="primary" shapes={{ code: text(40) }} keep="pickup" full={wholeCode} about={t('or.collect.what')} extra={fill => <ScanButton label={t('or.scan')} onCode={code => fill({ code })} />} done={r => r.id && go('/staff/orders/' + r.id + '?handed=1')} />}>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Field className="col-span-2 sm:col-span-1" label={t('or.number')} hint={f.q.trim() ? t('or.part') : undefined}><Input type="search" value={f.q} onChange={e => set({ ...f, q: e.target.value })} onKeyDown={async e => { if (e.key !== 'Enter' || !f.q.trim()) return; const q = f.q.trim().toUpperCase(), hit = ((await staff.view('orders', { q }).catch(() => ({ items: [] }))).items as Row[]).find(o => o.number.toUpperCase() === q); if (hit) go('/staff/orders/' + hit.id) }} /></Field><Field label="Status"><Select value={f.state} onChange={e => set({ ...f, state: e.target.value })}><option value="">{t('all')}</option>{['open', 'held', 'done', 'cancelled', 'expired'].map(s => <option key={s} value={s}>{t('state.' + s)}</option>)}</Select></Field><Field label={t('f.channel')}><Select value={f.channel} onChange={e => set({ ...f, channel: e.target.value })}><option value="">{t('all')}</option>{channelIds(me.market).map(c => <option key={c} value={c}>{channel(c)}</option>)}</Select></Field></div>
    <Ready of={d} empty={x => !x.items.length && t(f.q.trim() || f.state || f.channel ? 'or.none' : 'or.noneyet')}>{x => <Table whole caption={t('nav.orders')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.number'), cell: r => <To href={'/staff/orders/' + r.id}>{r.number}</To> }, { at: 'note', head: t('f.at'), cell: r => dateTime(r.at, pick.zone(r.location)) }, { at: 'note', head: t('f.channel'), cell: r => channel(r.channel) }, { at: 'note', head: t('f.location'), cell: r => r.store }, { at: 'note', head: t('or.how'), cell: r => r.fulfil === 'counter' ? '–' : t('fulfil.' + r.fulfil) }, { at: 'side', head: t('till.total'), cell: r => money(r.total, r.currency), num: true }, { at: 'note', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'note', head: t('nav.payments'), cell: r => <span className={r.state === 'done' && r.pay === 'paid' ? 'max-sm:hidden' : undefined}><State of={r.pay} /></span> }]} />}</Ready><More of={d} /></Page>
}
