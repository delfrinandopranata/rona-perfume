import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, Table } from '../../ui/index.tsx'
import { BringBack } from './BringBack.tsx'
import { useMe } from '../me.ts'
import { Act, Parts, Row2, To, one, partOf, ref, text, useChoices, volume, whole, why } from '../parts/index.tsx'

const seals = ['sealed', 'opened', 'unknown']
export default function Returns() {
  useLang(); const me = useMe(), url = useUrl(), part = partOf(url), job = new URLSearchParams(url.split('?')[1] ?? '').get('do') ?? '', d = useView('returns'), pick = useChoices(), rows = (d.data?.items ?? []) as Row[], live = rows.filter(r => ['requested', 'received'].includes(r.state)), sells = me.can.includes('pos.sale')
  return <Page title={t('nav.returns')} lead={t('rt.lead')} action={<BringBack key={job} start={job === 'take'} done={d.reload} />}><Parts base="/staff/returns" on={part} label={t('nav.returns')} items={[{ id: '', label: t('rt.todo'), n: live.length }, { id: 'done', label: t('rt.done') }]} /><Notice>{t('rt.quarantine')}</Notice>{d.data?.more && <Notice tone="warn">{t('list.urgent', { n: num(400) })}</Notice>}
    <Ready of={d}>{x => { const list = part === 'done' ? rows.filter(r => !live.includes(r)) : live; return list.length ? <Table caption={t('rt.title')} rows={list} id={r => r.id} cols={[
      { at: 'lead', head: t('f.number'), cell: r => <span className="whitespace-nowrap"><To href={'/staff/orders/' + r.order_id}>{r.number}</To></span> }, { at: 'note', head: t('f.name'), cell: r => `${num(r.qty)} × ${r.name} ${volume(r.volume_ul)}` }, { at: 'note', head: t('reason'), cell: r => `${r.reason} · ${t('v.seal.' + r.seal)}` }, { at: 'fact', head: t('f.lot'), cell: r => r.lot ? <span className="whitespace-nowrap"><To href={'/staff/lots/' + r.lot}>{r.lot_code}</To></span> : '–' }, { at: 'fact', head: t('rt.value'), cell: r => money(r.value, r.currency), num: true },
      { at: 'fact', head: t('f.due'), cell: r => <span className={r.state === 'requested' && r.due < x.now ? 'font-bold text-bad' : ''}>{date(r.due)}</span> }, { at: 'side', head: 'Status', cell: r => <Badge tone={r.state === 'received' ? 'warn' : r.state === 'refused' ? 'bad' : 'plain'}>{t('rma.' + r.state)}{r.disposition ? ` · ${t('v.disposition.' + r.disposition)}` : ''}</Badge> },
      { at: 'end', head: '', cell: r => r.state === 'requested' ? <Row2><Act op="rma.receive" size="sm" label={t('rt.receive')} shapes={{ ...(r.qty > 1 ? { qty: whole(1, false, r.qty) } : {}), lot: ref(), location: ref(), seal: one(seals) }} picks={{ lot: (r.sold as Row[]).map(l => ({ value: l.lot, label: l.code })), location: pick.location }} initial={{ ...(r.qty > 1 ? { qty: r.qty } : {}), location: !pick.ready || pick.location.some(l => l.value === r.location) ? r.location : '' }} hints={{ lot: t('rt.lot'), qty: t('rt.part') }} fixed={{ id: r.id }} about={t('rt.receive.what')} done={d.reload} /><Act op="rma.refuse" where={r.location} size="sm" look="quiet" label={t('rt.refuse')} shapes={why} fixed={{ id: r.id }} about={t('rt.refuse.what')} done={d.reload} /></Row2>
        : r.state === 'received' ? <Row2><Act op="rma.close" size="sm" label={t('rt.close')} shapes={{ disposition: one(r.seal === 'sealed' ? ['restock', 'dispose', 'supplier'] : ['dispose', 'supplier']), reason: text() }} fixed={{ id: r.id, location: r.place ?? r.location }} about={t('rt.close.what', { place: pick.place(r.place ?? r.location) })} warn={r.seal === 'sealed' ? undefined : t('rt.opened')} done={d.reload} />{sells && <To href={'/staff/till?exchange=' + r.id}>{t('rt.exchange')}</To>}</Row2> : null }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{t('rt.none')}</p> }}</Ready></Page>
}
