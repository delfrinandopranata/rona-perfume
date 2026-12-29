import { useState } from 'react'
import { staff, useDo, useLong, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { useTheirs } from '../../ui/form.tsx'
import { Button, Check, Dialog, Facts, Field, Input, More, Notice, Page, Ready, State, Table, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Row2, To, whole, why } from '../parts/index.tsx'

const fits = (v: string) => /^[A-Za-z0-9 .,&'’-]{1,24}$/.test(v)
/** The front of the bottle. The lower part belongs to the warning and lot number, and the label never reaches it. */
const Bottle = ({ text }: { text: string }) => <figure className="grid w-52 justify-items-center"><div className="h-8 w-14 rounded-t-md border border-b-0 border-edge bg-wash" aria-hidden /><div className="grid h-56 w-full grid-rows-[1fr_auto] gap-3 rounded-lg border border-edge bg-surface p-3"><p className="grid min-h-0 place-items-center rounded-sm border border-dashed border-edge p-2 text-center font-display text-2xl leading-tight break-words" data-label>{text || '…'}</p><p className="rounded-sm bg-wash p-2 text-xs text-soft">{t('lb.kept')}</p></div></figure>
export function Labels() {
  const me = useMe(), d = useLong('docs', { kind: 'personal' }), [make, setMake] = useState(false), writes = me.kinds.find(k => k.kind === 'personal')?.canWrite
  return <>{writes && <><Button className="justify-self-start" onClick={() => setMake(true)}>{t('lb.new')}</Button><Dialog open={make} onClose={() => setMake(false)} title={t('lb.new')}><Make done={r => { setMake(false); go('/staff/labels/' + r.id) }} /></Dialog></>}
    <Ready of={d} empty={x => !x.items.length && t('none.of', { what: t('kind.personal') })}>{x => <Table whole caption={t('kind.personal')} rows={x.items as Row[]} id={r => r.id} cols={[{ head: t('f.label'), cell: r => <To href={'/staff/labels/' + r.id}>{r.data.label}</To> }, { head: t('or.number'), cell: r => r.named?.order ? <To href={'/staff/orders/' + r.data.order}>{r.named.order}</To> : '–' }, { head: 'Status', cell: r => <State of={r.state} /> }, { head: t('f.reprints'), cell: r => num(r.data.reprints), num: true }, { head: t('f.waste'), cell: r => num(r.data.waste), num: true }]} />}</Ready><More of={d} /></>
}
const said = { label: { t: 'text' as const } }
/** Text, proof and the customer's yes in one step. The order is named by its number, as printed on the receipt. */
function Make({ done, from }: { done: (r: Row) => void; from?: Row }) {
  const [v, set] = useState({ number: from?.number ?? '', label: from?.data.label ?? '', ok: false, clear: false }), [miss, setMiss] = useState(false), act = useDo(done), bad = !!v.label && !fits(v.label)
  // A text that someone else changed needs both checks again.
  const { base, told } = useTheirs(said, from, act.error, merge => set(x => { const { label } = merge({ label: x.label }); return label === x.label ? x : { ...x, label, ok: false, clear: false } }), (_, x) => String(x), v)
  const save = async () => {
    setMiss(false); const want = v.number.trim().toUpperCase(), order = from?.data.order ?? ((await staff.view('orders', { q: want }).catch(() => ({ items: [] }))).items as Row[]).find(o => o.number.toUpperCase() === want)?.id; if (!order) { setMiss(true); return }
    act.run('doc.save', { ...(base ? { id: base.id, rev: base.rev } : {}), kind: 'personal', subject: from?.subject ?? order, data: { order, label: v.label.trim(), covers_warning: !v.clear, customer_ok: v.ok, reprints: base?.data.reprints ?? 0, waste: base?.data.waste ?? 0 } })
  }
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); save() }}>{!from && <Field label={t('or.number')} hint={t('lb.order')} error={miss ? t('or.none') : undefined}><Input autoComplete="off" value={v.number} onChange={e => set({ ...v, number: e.target.value })} /></Field>}
    <Field label={t('f.label')} hint={t('lb.text')} error={bad ? t('err.LABEL_CHARACTERS') : undefined}><Input maxLength={24} autoComplete="off" value={v.label} onChange={e => set({ ...v, label: e.target.value, ok: false })} /></Field><div className="justify-self-center"><Bottle text={v.label} /></div>
    <Check label={t('lb.clear')} checked={v.clear} onChange={e => set({ ...v, clear: e.target.checked })} /><Check label={t('f.customer_ok')} checked={v.ok} onChange={e => set({ ...v, ok: e.target.checked })} />{told || act.error && <Notice tone="bad">{problem(act.error)}</Notice>}
    <Button type="submit" busy={act.busy} need={[!from && !v.number.trim() && t('or.number'), !fits(v.label.trim()) && t('f.label'), !v.clear && t('lb.clear'), !v.ok && t('f.customer_ok')]}>{t('save')}</Button></form>
}
/** One label: proof, approval, first print and every later print. */
export default function Label({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('doc', { id: params.id }), [edit, setEdit] = useState(false), move = useDo(d.reload), checks = me.grants.some(g => ['manager', 'safety'].includes(g.role)), writes = me.kinds.find(k => k.kind === 'personal')?.canWrite
  const first = async (r: Row) => { if (await move.run('doc.move', { id: r.id, rev: r.rev, to: 'printed', reason: 'First print' })) window.print() }
  // Right after a change the page still holds the old version for a moment. Sent with that one, the next step would be refused as out of date.
  return <Ready of={d}>{r => <><div className="no-print"><Page title={r.data.label} lead={<To href={'/staff/orders/' + r.data.order}>{t('rc.order')}</To>} action={<State of={r.state} />}><div className="flex flex-wrap items-start gap-8"><Bottle text={r.data.label} /><div className="grid max-w-md gap-4">
    <Facts items={[[t('f.customer_ok'), t(r.data.customer_ok ? 'yes' : 'no')], [t('f.reprints'), num(r.data.reprints)], [t('f.waste'), num(r.data.waste)]]} />{move.error && <Notice tone="bad">{problem(move.error)}</Notice>}<p className="text-sm text-soft">{t('lb.now.' + r.state)}</p>
    <Row2><fieldset disabled={d.busy} className="contents">{writes && r.state === 'draft' && <Act op="doc.move" label={t('lb.review')} look="primary" shapes={why} fixed={{ id: r.id, rev: r.rev, to: 'review' }} done={d.reload} />}{checks && r.state === 'review' && <Act op="doc.move" label={t('ap.yes')} look="primary" shapes={why} fixed={{ id: r.id, rev: r.rev, to: 'approved' }} about={t('lb.check')} done={d.reload} />}</fieldset>
      {writes && r.state === 'approved' && <Button busy={move.busy} onClick={() => first(r)}>{t('print')}</Button>}{r.state === 'printed' && <Act op="label.reprint" label={t('lb.again')} shapes={{ wasted: whole(0, false, 10), ...why }} initial={{ wasted: 1 }} fixed={{ id: r.id, rev: r.rev }} done={() => { d.reload(); window.print() }} />}{writes && !['printed', 'retired'].includes(r.state) && <><Button look="quiet" onClick={() => setEdit(true)}>{t('lb.edit')}</Button><Act op="doc.move" look="quiet" label={t('lb.drop')} shapes={why} fixed={{ id: r.id, rev: r.rev, to: 'retired' }} warn={t('lb.drop.what')} done={d.reload} /></>}</Row2></div></div>
    <Dialog open={edit} onClose={() => setEdit(false)} title={t('lb.edit')}><Notice tone="warn">{t('rc.again')}</Notice><Make from={r} done={() => { setEdit(false); d.reload() }} /></Dialog></Page></div>
    {r.state === 'printed' && <p className="label hidden place-items-center text-center font-display text-2xl leading-tight text-black print:grid">{r.data.label}</p>}</>}</Ready>
}
