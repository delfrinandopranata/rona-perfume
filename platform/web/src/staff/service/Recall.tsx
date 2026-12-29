import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import type { Params } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { Act, Figures, Row2, To, one, text, useChoices } from '../parts/index.tsx'
import { Running } from './Recalls.tsx'
import { channel } from '../products/Variant.tsx'

const parts = ['lot', 'order', 'transfer', 'listing', 'contact']
/** Someone who can not be reached still needs a written decision. */
const due = (i: Row) => i.state === 'open' || !i.decision
export default function Recall({ params }: { params: Params }) {
  useLang(); const d = useView('recall', { id: params.id }), pick = useChoices()
  const what = (i: Row) => { if (i.bottle !== null && i.bottle !== undefined) return <><b>{t('rcl.refill')} · {i.name}</b><span className="block">{[i.bottle, pick.place(i.place), dateTime(i.at)].join(' · ')}</span>{i.number ? <To href={'/staff/orders/' + i.order_id}>{t('rcl.owner', { number: i.number })}</To> : <span className="block text-sm text-soft">{t('rcl.noowner')}</span>}</>
    if (i.visit) return `${t('rcl.sample')} · ${i.visit} · ${date(i.day)}`; if (i.buyer) return `${t('rcl.trade')} · ${i.buyer}`; if (i.number) return <To href={'/staff/orders/' + i.target}>{i.number}</To>; if (i.lot_code) { const [, place, bucket] = /@(.*)#(.*)$/.exec(i.target) ?? []; return `${i.lot_code} · ${pick.place(place)} · ${t('bucket.' + bucket)}` } if (i.origin) return `${channel(i.origin)} · ${i.shop} · ${i.target.split('/').slice(1).filter(Boolean).join(' / ')}`; const m = /^(sample|refill|trade):(.*)$/.exec(i.target); return m ? `${t('rcl.' + m[1])} ${m[2]}` : i.target }
  return <Ready of={d}>{r => { const items = r.items as Row[], open = items.filter(due), missed = items.filter(i => i.state === 'unreachable')
    return <Page title={t('rcl.of', { lot: r.lot_code })} lead={r.reason} action={<Row2><Running of={r.state} /><Button look="plain" onClick={() => window.print()}>{t('print')}</Button></Row2>}><p className="text-sm text-soft">{t('rcl.opened', { at: dateTime(r.at) })} · <To href={'/staff/lots/' + r.lot}>{t('rcl.trace')}</To></p>
      <Figures items={[[t('rcl.affected'), num(items.length)], [t('rcl.openitems'), num(open.length), open.length > 0], [t('rcl.unreachable'), num(missed.length), missed.length > 0], [t('rcl.resolved'), num(items.filter(i => i.state === 'resolved').length)]]} />{items.some(i => i.kind === 'contact') && <Notice tone="warn">{t('rcl.nocontact')}</Notice>}
      {parts.map(kind => { const rows = items.filter(i => i.kind === kind).sort((a, b) => Number(due(b)) - Number(due(a))), left = rows.filter(due).length; return rows.length > 0 && <Section key={kind} title={t('rcl.k.' + kind)} action={<span className={left ? 'text-sm font-bold text-bad' : 'text-sm text-soft'}>{t('rcl.progress', { n: num(rows.length - left), of: num(rows.length) })}</span>}><Table caption={t('rcl.k.' + kind)} rows={rows} id={i => i.target} cols={[{ at: 'lead', head: t('rcl.item'), cell: what }, { at: 'fact', head: t('f.units'), cell: i => i.qty ? num(i.qty) : '–', num: true }, { at: 'side', head: 'Status', cell: i => <Badge tone={i.state === 'resolved' ? 'good' : i.state === 'open' ? 'bad' : 'warn'}>{t('rcl.s.' + i.state)}</Badge> }, { at: 'note', head: t('rcl.decision'), cell: i => i.decision || '–' }, { at: 'end', head: '', cell: i => r.state === 'open' && <Act op="recall.resolve" size="sm" look={due(i) ? 'plain' : 'quiet'} label={t(due(i) ? 'rcl.decide' : 'rcl.redo')} shapes={{ state: one(kind === 'contact' ? ['resolved', 'unreachable'] : ['resolved']), decision: text(300) }} fixed={{ recall: r.id, kind, target: i.target }} about={t('rcl.decide.' + (kind === 'contact' ? 'contact' : 'item'))} done={d.reload} /> }]} /></Section> })}
      {r.state === 'open' && <Section title={t('rcl.finish')}>{open.length ? <p className="text-sm text-soft">{t('rcl.notyet', { n: open.length })}</p> : <Act op="recall.close" label={t('rcl.close')} look="primary" shapes={{ preventive: text(400) }} fixed={{ id: r.id }} about={t('rcl.close.what')} done={d.reload} />}</Section>}</Page> }}</Ready>
}
