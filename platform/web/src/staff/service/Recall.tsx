import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import type { Params } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Act, Figures, Row2, To, one, text, useChoices } from '../parts/index.tsx'
import { channel } from '../products/Variant.tsx'

const parts = ['lot', 'order', 'transfer', 'listing', 'contact']
export default function Recall({ params }: { params: Params }) {
  useLang(); const d = useView('recall', { id: params.id }), pick = useChoices()
  const what = (i: Row) => { if (i.number) return <To href={'/staff/orders/' + i.target}>{i.number}</To>; if (i.lot_code) { const [, place, bucket] = /@(.*)#(.*)$/.exec(i.target) ?? []; return `${i.lot_code} · ${pick.place(place)} · ${t('bucket.' + bucket)}` } if (i.origin) return `${channel(i.origin)} · ${i.shop} · ${i.target.split('/').slice(1).filter(Boolean).join(' / ')}`; const m = /^(sample|refill|trade):(.*)$/.exec(i.target); return m ? `${t('rcl.' + m[1])} ${m[2]}` : i.target }
  return <Ready of={d}>{r => { const items = r.items as Row[], open = items.filter(i => i.state === 'open'), missed = items.filter(i => i.state === 'unreachable'), undecided = items.filter(i => i.state === 'open' || !i.decision)
    return <Page title={t('rcl.of', { lot: r.lot_code })} lead={r.reason} action={<Row2><State of={r.state} /><Button look="plain" onClick={() => window.print()}>{t('print')}</Button></Row2>}><p className="text-sm text-soft">{t('rcl.opened', { at: dateTime(r.at) })} · <To href={'/staff/lots/' + r.lot}>{t('rcl.trace')}</To></p>
      <Figures items={[[t('rcl.affected'), num(items.length)], [t('rcl.openitems'), num(open.length), open.length > 0], [t('rcl.unreachable'), num(missed.length), missed.length > 0], [t('rcl.resolved'), num(items.filter(i => i.state === 'resolved').length)]]} /><Notice tone="warn">{t('rcl.nocontact')}</Notice>
      {parts.map(kind => { const rows = items.filter(i => i.kind === kind); return rows.length > 0 && <Section key={kind} title={t('rcl.k.' + kind)}><Table caption={t('rcl.k.' + kind)} rows={rows} id={i => i.target} cols={[{ head: t('rcl.item'), cell: what }, { head: t('f.units'), cell: i => i.qty ? num(i.qty) : '–', num: true }, { head: 'Status', cell: i => <Badge tone={i.state === 'resolved' ? 'good' : i.state === 'open' ? 'bad' : 'warn'}>{t('rcl.s.' + i.state)}</Badge> }, { head: t('rcl.decision'), cell: i => i.decision || '–' }, { head: '', cell: i => r.state === 'open' && <Act op="recall.resolve" size="sm" label={t('rcl.decide')} shapes={{ state: one(kind === 'contact' ? ['resolved', 'unreachable'] : ['resolved']), decision: text(300) }} fixed={{ recall: r.id, kind, target: i.target }} about={t('rcl.decide.' + (kind === 'contact' ? 'contact' : 'item'))} done={d.reload} /> }]} /></Section> })}
      {r.state === 'open' && <Section title={t('rcl.finish')}>{undecided.length ? <p className="text-sm text-soft">{t('rcl.notyet', { n: undecided.length })}</p> : <Act op="recall.close" label={t('rcl.close')} look="primary" shapes={{ preventive: text(400) }} fixed={{ id: r.id }} about={t('rcl.close.what')} done={d.reload} />}</Section>}</Page> }}</Ready>
}
