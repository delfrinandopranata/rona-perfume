// Tax documents prepared for Coretax or MyInvois. A person files them. Nothing here is sent.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import type { Shapes } from '../../ui/form.tsx'
import { Notice, Page, Ready, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Edit, word } from '../office/parts.tsx'

/** Only the templates of this market are offered. The answer fields are filled by recording the result. */
export const filingSkip = ['corrects', 'acknowledgement', 'rejection']
export const localTemplates = (market: string) => (s: Shapes): Shapes => ({ ...s, template: { ...s.template, of: [market === 'ID' ? 'coretax' : 'myinvois', 'internal'] } })
export default function Filings() {
  useLang(); const me = useMe(), d = useView('docs', { kind: 'filing' }), orders = useView('orders'), list = (orders.data?.items ?? []) as Row[], numbers = new Map(list.map(o => [o.id, o.number]))
  return <Page title={t('nav.filings')} lead={t('fl.lead')} action={<Edit kind="filing" label={t('fl.new')} look="primary" size="md" skip={filingSkip} change={localTemplates(me.market)} picks={{ order: list.map(o => ({ value: o.id, label: o.number })) }} hints={{ applicability: t('fl.applicability.hint'), party_fields: t('fl.party.hint'), template_version: t('fl.version.hint') }} after={d.reload} />}>
    <Notice>{t('fl.manual')}</Notice><Ready of={d} empty={x => !x.items.length && t('none')}>{x => <Table caption={t('nav.filings')} rows={x.items as Row[]} id={r => r.id} onOpen={r => go('/staff/filings/' + encodeURIComponent(r.id))} cols={[{ head: t('f.template'), cell: r => word('template', r.data.template) + ' ' + r.data.template_version }, { head: t('of.status'), cell: r => <State of={r.state} /> }, { head: t('f.order'), cell: r => r.data.order ? numbers.get(r.data.order) ?? r.data.order : '–' }, { head: t('f.reference'), cell: r => r.data.acknowledgement || '–' }, { head: t('rc.updated'), cell: r => dateTime(r.updated) }]} />}</Ready></Page>
}
