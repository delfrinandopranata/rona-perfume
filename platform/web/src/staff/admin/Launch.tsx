// Launch switches. A hold takes effect at once. Opening something needs a second person.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import type { Shapes } from '../../ui/form.tsx'
import { ShapeForm } from '../../ui/form.tsx'
import { Badge, Button, Dialog, Field, Outcome, Page, Ready, Section, Select, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Files, Focus, opt, text, word } from '../office/parts.tsx'

const shapes: Shapes = { reason: text(), evidence: opt(text(200)), review_day: { t: 'day', optional: true } }, where = (h: Row) => h.channel === '*' ? t('la.everywhere') : word('origin', h.channel), what = (h: Row) => h.scope === 'channel' ? word('origin', h.target) : h.scope === 'capability' ? t('la.cap.' + h.target) : h.label
export default function Launch() {
  useLang(); const me = useMe(), d = useView('launch', {}, 60), today = new Date().toISOString().slice(0, 10), day = (at: number | null) => at ? new Date(at).toISOString().slice(0, 10) : null, gates = me.kinds.some(k => k.kind === 'gate')
  return <Page title={t('nav.launch')} lead={t('la.lead')}><Ready of={d}>{x => { const late = (x.holds as Row[]).filter(h => h.review_at && day(h.review_at)! < today).length; return <>
    <Focus label={t('la.holds')} value={num(x.holds.length)} note={late > 0 ? <span className="font-bold text-bad">{t('la.late.n', { n: num(late) })}</span> : x.holds.length ? undefined : t('la.holds.none')} action={<><Switch state="held" x={x} after={d.reload} /><Switch state="open" x={x} after={d.reload} /></>} />
    {x.holds.length > 0 && <Table caption={t('la.holds')} rows={x.holds as Row[]} id={h => String(h.seq)} cols={[{ head: t('la.target'), cell: h => <><b>{what(h)}</b><span className="block text-soft">{word('scope', h.scope)} · {where(h)}</span></> }, { head: t('reason'), cell: h => <>{h.reason}{h.evidence && <span className="block text-soft">{h.evidence}</span>}</> }, { head: t('f.owner'), cell: h => h.owner_name }, { head: t('la.since'), cell: h => dateTime(h.starts) }, { head: t('f.review_day'), cell: h => h.review_at ? <>{date(h.review_at)}{day(h.review_at)! < today && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> : '–' }, { head: t('of.actions'), cell: h => <Act op="switch.set" label={t('la.open')} lead={<p>{t('la.open.lead')}</p>} shapes={shapes} fixed={{ scope: h.scope, target: h.target, channel: h.channel, state: 'open' }} after={d.reload} /> }]} />}
    {x.history.length > 0 && <Section title={t('history')}><Table caption={t('history')} rows={x.history as Row[]} id={h => String(h.seq)} cols={[{ head: t('la.target'), cell: h => what(h) + ' · ' + where(h) }, { head: t('of.status'), cell: h => <State of={h.state === 'held' ? 'held' : 'open'} /> }, { head: t('reason'), cell: h => h.reason }, { head: t('f.owner'), cell: h => h.owner_name }, { head: t('f.starts'), cell: h => dateTime(h.starts) }]} /></Section>}
    {gates && <Section title={t('la.gates')}><Files kind="gate" label={t('la.gate.new')} title={r => r.data.scope} lead={t('la.gates.lead')} initial={{ market: me.market, smoke: 'not_run', reconciliation: 'not_run', restore: 'not_run', access: 'not_run' }} cols={[{ head: t('f.market'), cell: r => t('v.market.' + r.data.market) }, { head: t('f.revision'), cell: r => r.data.revision }, { head: t('la.passed'), cell: r => <Passed d={r.data} /> }]} /></Section>}
  </> }}</Ready></Page>
}
const Passed = ({ d }: { d: Row }) => { const all = ['smoke', 'reconciliation', 'restore', 'access'], n = all.filter(k => d[k] === 'pass').length; return <Badge tone={n === 4 ? 'good' : all.some(k => d[k] === 'fail') ? 'bad' : 'warn'}>{n}/4</Badge> }
function Switch({ state, x, after }: { state: 'held' | 'open'; x: Row; after: () => void }) {
  const me = useMe(), act = useDo(), [open, set] = useState(false), [scope, setScope] = useState('sku'), [target, setTarget] = useState(''), [channel, setChannel] = useState('*'); if (!me.can.includes('switch.set')) return null
  const shut = () => { set(false); if (act.result) after(); act.clear() }, list: { value: string; label: string }[] = scope === 'sku' ? (x.skus as Row[]).map(k => ({ value: k.id, label: k.name + ' · ' + k.code })) : scope === 'house' ? (x.houses as Row[]).map(h => ({ value: h.id, label: h.name })) : scope === 'channel' ? (x.channels as string[]).map(c => ({ value: c, label: word('origin', c) })) : ['sales', 'messaging'].map(c => ({ value: c, label: t('la.cap.' + c) }))
  return <><Button look={state === 'held' ? 'danger' : 'plain'} onClick={() => set(true)}>{t(state === 'held' ? 'la.hold' : 'la.open')}</Button><Dialog open={open} onClose={shut} title={t(state === 'held' ? 'la.hold' : 'la.open')}>{act.result ? <><Outcome of={act} /><Button className="justify-self-start" onClick={shut}>{t('close')}</Button></> : <><p className="text-sm">{t(state === 'held' ? 'la.hold.lead' : 'la.open.lead')}</p>
    <Field label={t('f.scope')}><Select value={scope} onChange={e => { setScope(e.target.value); setTarget(''); setChannel('*') }}>{['sku', 'house', 'channel', 'capability'].map(s => <option key={s} value={s}>{word('scope', s)}</option>)}</Select></Field><Field label={t('la.target')}><Select value={target} onChange={e => setTarget(e.target.value)}><option value="">{t('choose')}</option>{list.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
    {(scope === 'sku' || scope === 'house') && <Field label={t('f.channel')}><Select value={channel} onChange={e => setChannel(e.target.value)}><option value="*">{t('la.everywhere')}</option>{(x.channels as string[]).map(c => <option key={c} value={c}>{word('origin', c)}</option>)}</Select></Field>}
    <ShapeForm shapes={shapes} currency={me.currency} busy={act.busy} wants={[!target && t('la.target')]} error={act.error} submit={t(state === 'held' ? 'la.hold' : 'la.open.go')} onSubmit={v => act.run('switch.set', { scope, target, channel, state, ...v })} /></>}</Dialog></>
}
