// Shared pieces for the trade, finance, administration and care screens.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { ShapeForm } from '../../ui/form.tsx'
import type { Picks, Shape, Shapes } from '../../ui/form.tsx'
import { Button, Dialog, Facts, Field, Notice, Outcome, Ready, Section, State, Table, Textarea, fieldName } from '../../ui/index.tsx'
import type { Col } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

export const text = (max = 200): Shape => ({ t: 'text', max }), opt = (s: Shape): Shape => ({ ...s, optional: true }), whole = (min?: number, max?: number): Shape => ({ t: 'int', min, max }), one = (...of: (string | number)[]): Shape => ({ t: 'one', of }), key: Shape = { t: 'id' }, dayShape: Shape = { t: 'day' }, tick: Shape = { t: 'bool' }
/** The words for one fixed choice, as the forms show it. */
/** What a command did, in words. The raw name shows only when a new command has none yet. */
export const did = (op: string) => has('did.' + op) ? t('did.' + op) : op
export const word = (field: string, v: unknown) => has(`v.${field}.${v}`) ? t(`v.${field}.${v}`) : String(v ?? '–').replaceAll('_', ' ')
const amounts = new Set(['due', 'room'])
/** Amounts inside a refusal read as money. */
export const nice = (e: ApiError | null, currency: string) => e && new ApiError(e.code, e.status, Object.fromEntries(Object.entries(e.detail).map(([k, v]) => [k, amounts.has(k) && typeof v === 'number' ? money(v, currency) : v])))
export const statusCol = <R extends Row>(): Col<R> => ({ head: t('of.status'), cell: r => <State of={r.state} /> })

/** A short confirmation that leaves by itself, so a plain save costs no extra press. */
export function say(words: string) { const e = document.createElement('p'); e.setAttribute('role', 'status'); e.className = 'fixed inset-x-4 bottom-20 z-50 mx-auto w-fit max-w-md rounded-md bg-ink px-4 py-3 text-sm font-bold text-paper shadow-xl md:bottom-6 print:hidden'; document.body.append(e); setTimeout(() => { e.textContent = words }, 30); setTimeout(() => e.remove(), 5000) }
/** The record on the left, what to do about it on the right. One column on a phone. */
export const Split = ({ children, aside }: { children: ReactNode; aside: ReactNode }) => <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8"><div className="grid min-w-0 gap-5">{children}</div><aside className="grid min-w-0 gap-5 lg:sticky lg:top-4">{aside}</aside></div>
interface ActProps { op: string; label: ReactNode; title?: ReactNode; lead?: ReactNode; shapes?: Shapes; initial?: Row; picks?: Picks; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; fixed?: Row; map?: (v: Row) => Row; look?: 'primary' | 'plain' | 'danger' | 'quiet'; size?: 'sm' | 'md'; submit?: ReactNode; after?: (r: Row) => void; done?: (r: Row) => ReactNode }
/** A button that opens one command's form. A plain save closes by itself. An outcome worth reading stays until the person closes it. Hidden from anyone the server would refuse. */
export function Act({ op, label, title, lead, shapes = {}, initial, picks, hints, heads, fixed, map = v => v, look = 'plain', size = 'sm', submit, after, done }: ActProps) {
  useLang(); const me = useMe(), act = useDo(), [open, set] = useState(false)
  if (!me.can.includes(op)) return null
  const close = () => { set(false); if (act.result) after?.(act.result); act.clear() }
  const send = async (v: Row) => { const r = await act.run(op, map({ ...fixed, ...v })); if (r && !r.pending && !done) { set(false); act.clear(); say(t('saved')); after?.(r) } }
  return <><Button look={look} size={size} onClick={() => set(true)}>{label}</Button>
    <Dialog open={open} onClose={close} title={title ?? label}>{act.result ? <><Outcome of={act} done={done?.(act.result)} /><Button className="justify-self-start" onClick={close}>{t('close')}</Button></> : <>{lead && <div className="grid gap-2 text-sm">{lead}</div>}<ShapeForm shapes={shapes} initial={initial} picks={picks} hints={hints} heads={heads} currency={me.currency} busy={act.busy} error={nice(act.error, me.currency)} submit={submit ?? label} onSubmit={send} /></>}</Dialog></>
}
/** Moves a reviewed record along, with its history. `skip` hides moves that have their own command. */
export function Flow({ id, after, skip = [] }: { id: string; after?: () => void; skip?: string[] }) {
  useLang(); const me = useMe(), d = useView('doc', { id }), [reason, setReason] = useState(''), move = useDo(() => { setReason(''); say(t('saved')); d.reload(); after?.() })
  return <Ready of={d}>{r => { const next = (r.next as string[]).filter(x => !skip.includes(x)); return <>
    {next.length > 0 && <Section title={t('of.next')}><Field label={t('reason')} hint={next.includes('review') ? t('of.reason.hint') : undefined} optional={next.length === 1 && next[0] === 'review'}><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field><Outcome of={{ error: nice(move.error, me.currency), result: move.result?.pending ? move.result : null }} /><div className="flex flex-wrap gap-2">{next.map(to => <Button key={to} look={to === 'approved' || to === 'review' ? 'primary' : 'plain'} busy={move.busy} disabled={to !== 'review' && !reason.trim()} onClick={() => move.run('doc.move', { id, rev: r.rev, to, reason: reason.trim() || t('of.ready') })}>{has('to.' + to) ? t('to.' + to) : word('state', to)}</Button>)}</div></Section>}
    {!next.length && ['draft', 'review'].includes(r.state) && <Section title={t('of.next')}><p className="text-sm text-soft">{t('of.waiting')}</p></Section>}
    <Section title={t('history')}><ol className="grid gap-2 text-sm">{(r.history as Row[]).map((h, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words"><State of={h.state} /> {h.note}</span><span className="text-soft">{dateTime(h.at)}</span></li>)}</ol></Section></> }}</Ready>
}
/** Creates or edits a reviewed record in a dialog. `shapes` narrows the published fields to the ones a person fills in. */
export function Edit({ kind, label, record, subject = '', skip = [], picks, hints, heads, look = 'plain', size = 'sm', initial, change, after }: { kind: string; label: ReactNode; record?: Row; subject?: string; skip?: string[]; picks?: Picks; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; look?: ActProps['look']; size?: ActProps['size']; initial?: Row; change?: (s: Shapes) => Shapes; after?: (r: Row) => void }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind); if (!k?.canWrite) return null
  const own = Object.fromEntries(Object.entries(k.fields).filter(([f]) => !skip.includes(f))), shapes = change?.(own) ?? own, start = record?.data ?? initial ?? {}, kept = Object.fromEntries(skip.filter(f => start[f] !== undefined && start[f] !== '').map(f => [f, start[f]]))
  return <Act op="doc.save" label={label} look={look} size={size} submit={t('save')} shapes={shapes} initial={start} picks={picks} hints={hints} heads={heads} lead={record && <Notice tone="warn">{t('rc.again')}</Notice>} map={data => ({ ...(record ? { id: record.id, rev: record.rev } : {}), kind, subject: record?.subject ?? subject, data: { ...kept, ...data } })} after={after} />
}
const shown = (f: string, s: Shape | undefined, v: unknown, picks: Picks): ReactNode => { const name = (x: unknown): string => picks[f]?.find(o => o.value === x)?.label ?? (s?.t === 'one' || s?.of?.t === 'one' ? word(f, x) : typeof x === 'object' ? JSON.stringify(x) : String(x)); if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '–'; if (Array.isArray(v)) return v.map(name).join(', '); if (typeof v === 'boolean') return t(v ? 'yes' : 'no'); return s?.t === 'day' ? date(String(v)) : typeof v === 'number' && s?.t === 'int' ? num(v) : <span className="whitespace-pre-line">{name(v)}</span> }
export interface FilesProps { kind: string; title: (r: Row) => string; cols?: Col<Row>[]; label: ReactNode; picks?: Picks; hints?: Record<string, ReactNode>; initial?: Row; cash?: string[]; keep?: (r: Row) => boolean; extra?: (r: Row, reload: () => void) => ReactNode; lead?: ReactNode; tools?: ReactNode; change?: (s: Shapes) => Shapes }
/** One kind of record as a list. Opening a row shows every field, the next steps and the history. */
export function Files({ kind, title, cols = [], label, picks = {}, hints, initial, cash = [], keep = () => true, extra, lead, tools, change }: FilesProps) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind), d = useView('docs', { kind }), [on, set] = useState<string | null>(null); if (!k) return null
  return <div className="grid gap-4">{lead && <p className="max-w-prose text-soft">{lead}</p>}<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">{tools}<Edit kind={kind} label={label} look="primary" size="md" picks={picks} hints={hints} initial={initial} change={change} after={r => { d.reload(); if (r.id) set(r.id) }} /></div>
    <Ready of={d} empty={x => !(x.items as Row[]).some(keep) && t('none')}>{x => { const rows = (x.items as Row[]).filter(keep), r = rows.find(y => y.id === on); return <><Table caption={k.title} rows={rows} id={y => y.id} onOpen={y => set(y.id)} cols={[{ head: fieldName(Object.keys(k.fields)[0]), cell: title }, statusCol(), ...cols]} />
      <Dialog side open={!!r} onClose={() => set(null)} title={r ? title(r) : ''}>{r && <><p className="flex items-center gap-2"><State of={r.state} /><span className="text-sm text-soft">{t('rc.rev', { n: r.rev })}</span></p><Facts items={Object.entries(k.fields).filter(([f]) => r.data[f] !== undefined && r.data[f] !== '').map(([f, s]) => [fieldName(f), cash.includes(f) ? money(r.data[f], me.currency) : shown(f, s, r.data[f], picks)])} /><div className="flex flex-wrap gap-2">{r.state !== 'retired' && <Edit kind={kind} label={t('rc.edit')} record={r} picks={picks} hints={hints} change={change} after={d.reload} />}{extra?.(r, d.reload)}</div><Flow key={r.rev + r.state} id={r.id} after={d.reload} /></>}</Dialog></> }}</Ready></div>
}
/** A few headline figures. */
export const Figures = ({ items }: { items: { label: ReactNode; value: ReactNode; sub?: ReactNode; hot?: boolean }[] }) => <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4">{items.map((x, i) => <div key={i} className="-mr-px -mb-px grid min-w-0 content-start gap-1 border-r border-b border-line p-4"><dt className="text-sm text-soft">{x.label}</dt><dd className={'text-xl font-bold break-words tabular-nums' + (x.hot ? ' text-wine' : '')}>{x.value}{x.sub && <span className="block text-xs font-normal text-soft">{x.sub}</span>}</dd></div>)}</dl>
/** A share of a limit, readable without colour. Attributes only, so the style policy holds. */
export const Meter = ({ value, max, label }: { value: number; max: number; label: string }) => { const p = Math.min(100, Math.max(0, max ? value / max * 100 : 0)); return <svg role="img" aria-label={label} className="h-2.5 w-full" preserveAspectRatio="none"><title>{label}</title><rect width="100%" height="100%" rx="4" className="fill-line" /><rect width={p + '%'} height="100%" rx="4" className={p >= 90 ? 'fill-bad' : 'fill-wine'} /></svg> }
export const useQuery = () => Object.fromEntries(new URLSearchParams(location.search))
/** Saves text as a file on this device. */
export function download(name: string, body: string, type = 'text/csv') { const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
/** Quotes every cell and defuses anything a spreadsheet would run as a formula. */
export const csv = (rows: Row[]) => { if (!rows.length) return ''; const cols = Object.keys(rows[0]), cell = (v: unknown) => { const x = v == null ? '' : String(v); return '"' + (typeof v !== 'number' && /^[=+\-@\t\r]/.test(x) ? "'" + x : x).replaceAll('"', '""') + '"' }; return [cols.map(cell).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n') }
export { fieldName }
