import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Begin, Figures, Parts, To, dayOf, one, partOf, ref, skuName, text, useChoices } from '../parts/index.tsx'
import { channel, channelPicks, expiryTone } from './Variant.tsx'

export default function MarketFiles() {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('compliance'), pick = useChoices(), reads = (k: string) => me.kinds.some(x => x.kind === k), dossier = 'dossier.' + me.market
  const good = (r: Row, now: number) => r.state === 'approved' && r.expires > now && (r.house_kind === 'own' || (r.supplier_state === 'approved' && r.supplier_expires > now))
  const subject = (r: Row) => pick.items.find(k => k.id === r.subject)?.code ?? pick.scents.find(s => s.id === r.subject)?.name ?? pick.houses.find(h => h.id === r.subject)?.name ?? (pick.ready ? r.subject : '…')
  return <Page title={t('nav.marketfiles')} lead={t('mf.lead.' + me.market)} action={<Act op="switch.set" label={t('mf.withdraw')} look="danger" shapes={{ scope: one(['house', 'channel', 'capability']), target: ref(), channel: ref(true), reason: text(), review_day: dayOf(true) }} picks={{ target: [...pick.house, ...channelPicks(me.market).slice(1), { value: 'sales', label: t('mf.allsales') }], channel: channelPicks(me.market) }} fixed={{ state: 'held' }} warn={t('mf.withdraw.what')} done={d.reload} />}>
    <Parts base="/staff/market-files" on={part} label={t('nav.marketfiles')} items={[{ id: '', label: t('mf.coverage') }, { id: 'renewals', label: t('mf.renewals'), n: d.data?.renewals.length }, { id: 'holds', label: t('mf.holds'), n: d.data?.holds.length }, ...(reads(dossier) ? [{ id: 'dossier', label: t('kind.' + dossier) }] : []), ...(reads('claim') ? [{ id: 'claim', label: t('kind.claim') }] : [])]} />
    {part === '' && <Ready of={d} empty={x => !x.items.length && <Begin step="goods" />}>{x => { const rows = x.items as Row[], ok = rows.filter(r => good(r, x.now)).length; return <><Figures items={[[t('mf.ready'), ok], [t('mf.notready'), rows.length - ok, rows.length > ok], [t('mf.renewals'), x.renewals.length, x.renewals.length > 0], [t('mf.holds'), x.holds.length, x.holds.length > 0]]} />
      <Table caption={t('mf.coverage')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <To href={`/staff/variants/${r.id}?part=${reads(dossier) ? 'dossier' : ''}`}>{skuName(r)}</To> }, { at: 'note', head: t('f.house'), cell: r => r.house }, { at: 'side', head: t('kind.' + dossier), cell: r => r.dossier ? <State of={r.state} /> : <Badge tone="bad">{t('mf.none')}</Badge> }, { at: 'fact', head: t('f.expires'), cell: r => expiryTone(r.expires, x.now, x.soon) }, { at: 'fact', head: t('kind.supplier'), cell: r => r.house_kind === 'own' ? '–' : r.supplier_state ? <State of={r.supplier_expires <= x.now ? 'expired' : r.supplier_state} /> : <Badge tone="bad">{t('mf.none')}</Badge> }]} /></> }}</Ready>}
    {part === 'renewals' && <><Notice>{t('mf.renewals.what')}</Notice><Ready of={d} empty={x => !x.renewals.length && t('mf.norenewals')}>{x => <Table caption={t('mf.renewals')} rows={x.renewals as Row[]} id={r => r.id} cols={[{ head: t('rc.kind'), cell: r => <To href={'/staff/records/' + r.kind}>{t('kind.' + r.kind)}</To> }, { head: t('f.subject'), cell: subject }, { head: t('f.expires'), cell: r => expiryTone(r.expires, x.now, x.soon) }]} />}</Ready></>}
    {part === 'holds' && <Ready of={d} empty={x => !x.holds.length && t('mf.noholds')}>{x => <Table caption={t('mf.holds')} rows={x.holds as Row[]} id={r => r.scope + r.target + r.channel} cols={[{ head: t('f.scope'), cell: r => t('v.scope.' + r.scope) }, { head: t('f.subject'), cell: r => r.target === 'sales' ? t('mf.allsales') : r.scope === 'channel' ? channel(r.target) : pick.items.find(k => k.id === r.target)?.code ?? pick.houses.find(h => h.id === r.target)?.name ?? (pick.ready ? r.target : '…') }, { head: t('f.channel'), cell: r => channel(r.channel) }, { head: '', cell: r => <Act op="switch.set" size="sm" label={t('sku.open')} shapes={{ reason: text(), evidence: text(200, true) }} fixed={{ scope: r.scope, target: r.target, channel: r.channel, state: 'open' }} about={t('sku.open.what')} done={d.reload} /> }]} />}</Ready>}
    {part === 'dossier' && <><Notice>{t('mf.scope')}</Notice><Records key={dossier} kind={dossier} subjects={pick.sku('bottle', 'partner', 'vial', 'kit')} /></>}
    {part === 'claim' && <><Notice>{t('pr.claims')}</Notice><Records key="claim" kind="claim" subjects={pick.scent} /></>}
  </Page>
}
