// Shared pieces for the trade, finance, administration and care screens.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { ShapeForm } from '../../ui/form.tsx'
import type { Picks, Shape, Shapes } from '../../ui/form.tsx'
import { Button, Dialog, Field, Notice, Outcome, Ready, Section, State, Textarea, fieldName } from '../../ui/index.tsx'
import type { Col } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

export const text = (max = 200): Shape => ({ t: 'text', max }), opt = (s: Shape): Shape => ({ ...s, optional: true }), whole = (min?: number, max?: number): Shape => ({ t: 'int', min, max }), one = (...of: (string | number)[]): Shape => ({ t: 'one', of }), key: Shape = { t: 'id' }, dayShape: Shape = { t: 'day' }, tick: Shape = { t: 'bool' }
/** The words for one fixed choice, as the forms show it. */
export const word = (field: string, v: unknown) => has(`v.${field}.${v}`) ? t(`v.${field}.${v}`) : String(v ?? '–').replaceAll('_', ' ')
const amounts = new Set(['due', 'room'])
/** Amounts inside a refusal read as money. */
export const nice = (e: ApiError | null, currency: string) => e && new ApiError(e.code, e.status, Object.fromEntries(Object.entries(e.detail).map(([k, v]) => [k, amounts.has(k) && typeof v === 'number' ? money(v, currency) : v])))
export const statusCol = <R extends Row>(): Col<R> => ({ head: t('of.status'), cell: r => <State of={r.state} /> })

interface ActProps { op: string; label: ReactNode; title?: ReactNode; lead?: ReactNode; shapes?: Shapes; initial?: Row; picks?: Picks; hints?: Record<string, ReactNode>; fixed?: Row; map?: (v: Row) => Row; look?: 'primary' | 'plain' | 'danger' | 'quiet'; size?: 'sm' | 'md'; submit?: ReactNode; after?: (r: Row) => void; done?: (r: Row) => ReactNode }
/** A button that opens one command's form, then keeps its outcome on screen until the person closes it. Hidden from anyone the server would refuse. */
export function Act({ op, label, title, lead, shapes = {}, initial, picks, hints, fixed, map = v => v, look = 'plain', size = 'sm', submit, after, done }: ActProps) {
  useLang(); const me = useMe(), act = useDo(), [open, set] = useState(false)
  if (!me.can.includes(op)) return null
  const close = () => { set(false); if (act.result) after?.(act.result); act.clear() }
  return <><Button look={look} size={size} onClick={() => set(true)}>{label}</Button>
    <Dialog open={open} onClose={close} title={title ?? label}>{act.result ? <><Outcome of={act} done={done?.(act.result)} /><Button className="justify-self-start" onClick={close}>{t('close')}</Button></> : <>{lead && <div className="grid gap-2 text-sm">{lead}</div>}<ShapeForm shapes={shapes} initial={initial} picks={picks} hints={hints} currency={me.currency} busy={act.busy} error={nice(act.error, me.currency)} submit={submit ?? label} onSubmit={v => act.run(op, map({ ...fixed, ...v }))} /></>}</Dialog></>
}
/** Moves a reviewed record along, with its history. `skip` hides moves that have their own command. */
export function Flow({ id, after, skip = [] }: { id: string; after?: () => void; skip?: string[] }) {
  useLang(); const me = useMe(), d = useView('doc', { id }), [reason, setReason] = useState(''), move = useDo(() => { setReason(''); d.reload(); after?.() })
  return <Ready of={d}>{r => { const next = (r.next as string[]).filter(x => !skip.includes(x)); return <>
    {next.length > 0 && <Section title={t('of.next')}><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field><Outcome of={{ error: nice(move.error, me.currency), result: move.result }} /><div className="flex flex-wrap gap-2">{next.map(to => <Button key={to} look={to === 'approved' || to === 'review' ? 'primary' : 'plain'} busy={move.busy} disabled={!reason.trim()} onClick={() => move.run('doc.move', { id, rev: r.rev, to, reason: reason.trim() })}>{has('to.' + to) ? t('to.' + to) : word('state', to)}</Button>)}</div></Section>}
    <Section title={t('history')}><ol className="grid gap-2 text-sm">{(r.history as Row[]).map((h, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words"><State of={h.state} /> {h.note}</span><span className="text-soft">{dateTime(h.at)}</span></li>)}</ol></Section></> }}</Ready>
}
/** Creates or edits a reviewed record in a dialog. `shapes` narrows the published fields to the ones a person fills in. */
export function Edit({ kind, label, record, subject = '', skip = [], picks, hints, look = 'plain', size = 'sm', initial, change, after }: { kind: string; label: ReactNode; record?: Row; subject?: string; skip?: string[]; picks?: Picks; hints?: Record<string, ReactNode>; look?: ActProps['look']; size?: ActProps['size']; initial?: Row; change?: (s: Shapes) => Shapes; after?: () => void }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind); if (!k?.canWrite) return null
  const own = Object.fromEntries(Object.entries(k.fields).filter(([f]) => !skip.includes(f))), shapes = change?.(own) ?? own, start = record?.data ?? initial ?? {}, kept = Object.fromEntries(skip.filter(f => start[f] !== undefined && start[f] !== '').map(f => [f, start[f]]))
  return <Act op="doc.save" label={label} look={look} size={size} submit={t('save')} shapes={shapes} initial={start} picks={picks} hints={hints} lead={record && <Notice tone="warn">{t('rc.again')}</Notice>} map={data => ({ ...(record ? { id: record.id, rev: record.rev } : {}), kind, subject: record?.subject ?? subject, data: { ...kept, ...data } })} after={() => after?.()} />
}
/** A few headline figures. */
export const Figures = ({ items }: { items: { label: ReactNode; value: ReactNode; sub?: ReactNode; hot?: boolean }[] }) => <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">{items.map((x, i) => <div key={i} className="grid min-w-0 content-start gap-1 bg-surface p-4 last:odd:col-span-2 md:last:odd:col-span-1"><dt className="text-sm text-soft">{x.label}</dt><dd className={'text-xl font-bold break-words tabular-nums' + (x.hot ? ' text-wine' : '')}>{x.value}{x.sub && <span className="block text-xs font-normal text-soft">{x.sub}</span>}</dd></div>)}</dl>
/** A share of a limit, readable without colour. Attributes only, so the style policy holds. */
export const Meter = ({ value, max, label }: { value: number; max: number; label: string }) => { const p = Math.min(100, Math.max(0, max ? value / max * 100 : 0)); return <svg role="img" aria-label={label} className="h-2.5 w-full" preserveAspectRatio="none"><title>{label}</title><rect width="100%" height="100%" rx="4" className="fill-line" /><rect width={p + '%'} height="100%" rx="4" className={p >= 90 ? 'fill-bad' : 'fill-wine'} /></svg> }
export const useQuery = () => Object.fromEntries(new URLSearchParams(location.search))
/** Saves text as a file on this device. */
export function download(name: string, body: string, type = 'text/csv') { const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
/** Quotes every cell and defuses anything a spreadsheet would run as a formula. */
export const csv = (rows: Row[]) => { if (!rows.length) return ''; const cols = Object.keys(rows[0]), cell = (v: unknown) => { const x = v == null ? '' : String(v); return '"' + (typeof v !== 'number' && /^[=+\-@\t\r]/.test(x) ? "'" + x : x).replaceAll('"', '""') + '"' }; return [cols.map(cell).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n') }
export { fieldName }
