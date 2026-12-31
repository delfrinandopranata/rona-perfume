// Shared pieces for the trade, finance, administration and care screens.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, staff, useDo, useLong, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, dayAt, money, num, percent } from '../../lib/format.ts'
import { has, langs, t, useLang } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import { ShapeForm, show } from '../../ui/form.tsx'
import type { Picks, Shape, Shapes } from '../../ui/form.tsx'
import { Button, Dialog, Facts, Field, Input, More, Notice, Outcome, Ready, Section, State, Table, Textarea, fieldName, problem } from '../../ui/index.tsx'
import type { Col } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { channel } from '../parts/index.tsx'
import type { Role } from '../registry.ts'

export const text = (max = 200): Shape => ({ t: 'text', max }), opt = (s: Shape): Shape => ({ ...s, optional: true }), whole = (min?: number, max?: number): Shape => ({ t: 'int', min, max }), one = (...of: (string | number)[]): Shape => ({ t: 'one', of }), key: Shape = { t: 'id' }, dayShape: Shape = { t: 'day' }, tick: Shape = { t: 'bool' }
/** The words for one fixed choice, as the forms show it. */
/** What a command did, in words. The raw name shows only when a new command has none yet. */
export const did = (op: string) => has('did.' + op) ? t('did.' + op) : op
export const word = (field: string, v: unknown) => has(`v.${field}.${v}`) ? t(`v.${field}.${v}`) : String(v ?? '–').replaceAll('_', ' ')
/** Where a fixed choice already has its words, when they are kept for another screen. */
const wordsAt: Record<string, string[]> = { key: ['st.'], ops: ['ch.may.'], as: ['bu.'], from: ['bucket.', 'state.'], to: ['bucket.', 'state.'], state: ['state.'], route: ['ch.route.'], kind: ['kind.'], target: ['la.cap.', 'v.origin.'] }
/** What was entered in one field, in words. `name` turns an internal number into the name people use. */
export function tell(k: string, v: unknown, currency: string, name: (s: string) => string = s => s): string {
  const say = (k: string, v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(x => say(k, x)); if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([a, b]) => [a, say(a, b)]))
    // The visitor count names its hour by the number of hours since 1970.
    if (typeof v === 'number' && k === 'hour') return dateTime(v * 3600000); if (typeof v === 'number' && v >= 1e12) return dateTime(v); if (typeof v !== 'string') return v; if (v === '*') return t('everywhere'); if (v === '[redacted]') return t('of.hidden')
    if (k === 'langs') return v.split(',').map(x => langs.find(l => String(l.lang) === x)?.name ?? x).join(', ')
    const at = [`v.${k}.`, ...wordsAt[k] ?? []].find(p => has(p + v)); return at ? t(at + v) : ['route', 'channel', 'channels', 'slice'].includes(k) ? channel(v) : name(v)
  }
  return show(k, say(k, v), {}, currency)
}
const amounts = new Set(['due', 'room'])
/** Amounts inside a refusal read as money. */
export const nice = (e: ApiError | null, currency: string) => e && new ApiError(e.code, e.status, Object.fromEntries(Object.entries(e.detail).map(([k, v]) => [k, amounts.has(k) && typeof v === 'number' ? money(v, currency) : v])))
export const statusCol = <R extends Row>(): Col<R> => ({ head: t('of.status'), cell: r => <State of={r.state} /> })

/** A short confirmation that leaves by itself, so a plain save costs no extra press. */
export function say(words: string) { const e = document.createElement('p'); e.setAttribute('role', 'status'); e.className = 'fixed inset-x-4 bottom-20 z-50 mx-auto w-fit max-w-md rounded-md bg-ink px-4 py-3 text-sm font-bold text-paper shadow-xl md:bottom-6 print:hidden'; document.body.append(e); setTimeout(() => { e.textContent = words }, 30); setTimeout(() => e.remove(), 5000) }
/** The record on the left, what to do about it on the right. One column on a phone. */
export const Split = ({ children, aside }: { children: ReactNode; aside: ReactNode }) => <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8"><div className="grid min-w-0 gap-5">{children}</div><aside className="grid min-w-0 gap-5 lg:sticky lg:top-4">{aside}</aside></div>
interface ActProps { op: string; /** The saved record that the form changes. */ record?: Row; label: ReactNode; title?: ReactNode; lead?: ReactNode; /** Another value fills the open form with `initial` again. */ again?: string; shapes?: Shapes; initial?: Row; picks?: Picks; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; fixed?: Row; map?: (v: Row, base?: Row) => Row; look?: 'primary' | 'plain' | 'danger' | 'quiet'; size?: 'sm' | 'md'; submit?: ReactNode; after?: (r: Row) => void; done?: (r: Row) => ReactNode }
/** Steps that end something for a person, behind a quiet button. */
const ends = new Set(['staff.suspend', 'customer.erase', 'location.close'])
/** A button that opens one command's form. A plain save closes by itself. An outcome worth reading stays until the person closes it. Hidden from anyone the server would refuse. */
export function Act({ op, record, label, title, lead, again, shapes = {}, initial, picks, hints, heads, fixed, map = v => v, look = 'plain', size = 'sm', submit, after, done }: ActProps) {
  useLang(); const me = useMe(), act = useDo(), [open, set] = useState(false)
  if (!me.can.includes(op)) return null
  const close = () => { set(false); if (act.result) after?.(act.result); act.clear() }
  const send = async (v: Row, base?: Row) => { const r = await act.run(op, map({ ...fixed, ...v }, base)); if (r && !r.pending && !done) { set(false); act.clear(); say(t('saved')); after?.(r) } }
  return <><Button look={look} size={size} onClick={() => set(true)}>{label}</Button>
    <Dialog open={open} onClose={close} title={title ?? label}>{act.result ? <><Outcome of={act} done={done?.(act.result)} /><Button className="justify-self-start" onClick={close}>{t('close')}</Button></> : <>{lead && <div className="grid gap-2 text-sm">{lead}</div>}<ShapeForm key={again} record={record} shapes={shapes} initial={initial} picks={picks} hints={hints} heads={heads} currency={me.currency} busy={act.busy} error={nice(act.error, me.currency)} look={look === 'danger' || ends.has(op) ? 'danger' : 'primary'} submit={submit ?? label} onSubmit={send} /></>}</Dialog></>
}
/** Why a company-wide action is missing: this person's role covers named stores only. Nothing shows for anyone else. */
export function Limited({ roles, what }: { roles: Role[]; what: string }) { const me = useMe(); return holds(me, roles) && !holds(me, roles, true) ? <Notice title={t('lm.title')}>{t('lm.' + what)}</Notice> : null }
/** Steps that only pass work on, so nobody has to explain them. */
const plain = ['review', 'working', 'waiting']
/** Says so when older rows are in an archive that can't be reached. */
export const Away = ({ of }: { of: Row }) => of.away ? <Notice tone="warn">{t('of.away')}</Notice> : null
const noted = (note: string) => has('hn.' + note) ? t('hn.' + note) : note
/** Says who sent a record back and why, and to whoever may write it what comes next. */
export const Returned = ({ r, writes }: { r: Row; writes: boolean }) => r.back ? <Notice tone="warn" title={t('of.back.' + r.state, { name: r.back.name ?? t('au.by.system'), note: noted(r.back.note) })}>{writes && r.state === 'draft' ? t('of.back.next') : dateTime(r.back.at)}</Notice> : null
/** Every step of a record: its state, who took the step and the note they left. */
export const Past = ({ r }: { r: Row }) => <Section title={t('history')}><ol className="grid gap-2 text-sm">{(r.history as Row[]).map((h, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words"><State of={h.state} /> {noted(h.note)}</span><span className="text-soft">{[h.name, dateTime(h.at)].filter(Boolean).join(' · ')}</span></li>)}</ol></Section>
/** Moves a reviewed record along, with its history. `skip` hides moves that have their own command. */
export function Flow({ id, after, skip = [], live }: { id: string; after?: () => void; skip?: string[]; /** The facts of the version in force while a new one is written. */ live?: (data: Row) => ReactNode }) {
  useLang(); const me = useMe(), d = useView('doc', { id }), [reason, setReason] = useState(''), move = useDo(() => { setReason(''); say(t('saved')); d.reload(); after?.() })
  return <Ready of={d}>{r => { const next = (r.next as string[]).filter(x => !skip.includes(x)); return <>
    <Returned r={r} writes={next.includes('review')} />
    {next.length > 0 && <Section title={t('of.next')}><Field label={t('reason')} hint={next.some(x => plain.includes(x)) && !next.every(x => plain.includes(x)) ? next.includes('review') ? t('of.reason.hint') : t('of.reason.close') : undefined} optional={next.every(x => plain.includes(x))}><Textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field><Outcome of={{ error: nice(move.error, me.currency), result: move.result?.pending ? move.result : null }} /><div className="flex flex-wrap gap-2">{next.map(to => <Button key={to} look={['approved', 'review', 'working'].includes(to) ? 'primary' : 'plain'} busy={move.busy} need={[!plain.includes(to) && !reason.trim() && t('reason')]} onClick={() => move.run('doc.move', { id, rev: r.rev, to, reason: reason.trim() || (to === 'review' ? t('of.ready') : t('to.' + to)) })}>{has('to.' + to) ? t('to.' + to) : word('state', to)}</Button>)}</div></Section>}
    {!next.length && ['draft', 'review'].includes(r.state) && <Section title={t('of.next')}><p className="text-sm text-soft">{t('of.waiting')}</p></Section>}
    {r.live && live && <Section title={t('rc.live', { n: num(r.live.rev) })}><p className="text-sm text-soft">{t('rc.live.what')}</p>{live(r.live.data)}</Section>}
    <Past r={r} /></> }}</Ready>
}
/** Creates or edits a reviewed record in a dialog. `shapes` narrows the published fields to the ones a person fills in. */
export function Edit({ kind, label, record, subject = '', skip = [], picks, hints, heads, look = 'plain', size = 'sm', initial, change, after, find }: { /** A search over the choices of a new record. */ find?: ReactNode; kind: string; label: ReactNode; record?: Row; subject?: string; skip?: string[]; picks?: Picks; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; look?: ActProps['look']; size?: ActProps['size']; initial?: Row; change?: (s: Shapes) => Shapes; after?: (r: Row) => void }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind); if (!k?.canWrite) return null
  const own = Object.fromEntries(Object.entries(k.fields).filter(([f]) => !skip.includes(f))), shapes = change?.(own) ?? own, start = record?.data ?? initial ?? {}, kept = (d: Row) => Object.fromEntries(skip.filter(f => d[f] !== undefined && d[f] !== '').map(f => [f, d[f]]))
  return <Act op="doc.save" record={record} label={label} look={look} size={size} submit={t('save')} shapes={shapes} initial={start} picks={picks} hints={hints} heads={heads} lead={record ? <Notice tone="warn">{t('rc.again')}</Notice> : find} map={(data, base) => ({ ...(base ? { id: base.id, rev: base.rev } : {}), kind, subject: base?.subject ?? subject, data: { ...kept(base?.data ?? start), ...data } })} after={after} />
}
const shown = (f: string, s: Shape | undefined, v: unknown, picks: Picks): ReactNode => { const name = (x: unknown): string => picks[f]?.find(o => o.value === x)?.label ?? (s?.t === 'one' || s?.of?.t === 'one' ? word(f, x) : typeof x === 'object' ? JSON.stringify(x) : String(x)); if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '–'; if (Array.isArray(v)) return v.map(name).join(', '); if (typeof v === 'boolean') return t(v ? 'yes' : 'no'); return s?.t === 'day' ? date(String(v)) : typeof v === 'number' && s?.t === 'int' ? f.endsWith('_bp') ? percent(v) : num(v) : <span className="whitespace-pre-line">{name(v)}</span> }
export interface FilesProps { kind: string; title: (r: Row) => string; cols?: Col<Row>[]; label: ReactNode; picks?: Picks; hints?: Record<string, ReactNode>; initial?: Row; cash?: string[]; /** Fields that are shown in another way than they are stored. */ told?: Record<string, (r: Row) => ReactNode>; keep?: (r: Row) => boolean; extra?: (r: Row, reload: () => void) => ReactNode; lead?: ReactNode; tools?: ReactNode; /** Fields that stay as they are when a person edits the record. */ skip?: string[]; change?: (s: Shapes) => Shapes; focus?: (rows: Row[], sums: Row) => ReactNode; sort?: (a: Row, b: Row) => number }
/** What a record names may be older than the choices on offer, so its own name is added to them. */
const withOwn = (picks: Picks, r: Row): Picks => r.named ? { ...picks, ...Object.fromEntries(Object.entries(r.named as Record<string, string>).map(([f, label]) => [f, picks[f]?.some(o => o.value === r.data[f]) ? picks[f] : [{ value: r.data[f], label }, ...picks[f] ?? []]])) } : picks
/** One kind of record as a list. Opening a row shows every field, the next steps and the history. */
export function Files({ kind, title, cols = [], label, picks = {}, hints, initial, cash = [], told = {}, keep = () => true, extra, lead, tools, change, focus, sort, skip }: FilesProps) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind), [link] = useState(() => new URLSearchParams(location.search).get('id')), d = useLong('docs', { kind, ...(link ? { id: link } : {}) }), [on, set] = useState<string | null>(link); if (!k) return null
  return <div className="grid gap-4">{focus && d.data && focus(d.data.items as Row[], d.data.sums ?? {})}{lead && <p className="max-w-prose text-soft">{lead}</p>}<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">{tools}<Edit kind={kind} label={label} look="primary" size="md" picks={picks} hints={hints} initial={initial} skip={skip} change={change} after={r => { d.reload(); if (r.id) set(r.id) }} /></div>
    <Ready of={d} empty={x => !(x.items as Row[]).some(r => keep(r) || r.id === on) && (x.items.length ? t('none.hid', { n: num(x.items.length) }) : t('none.of', { what: has('kind.' + kind) ? t('kind.' + kind) : k.title }))}>{x => { const list = (x.items as Row[]).filter(keep), rows = sort ? list.sort(sort) : list, r = (x.items as Row[]).find(y => y.id === on); return <><Table whole caption={k.title} rows={rows} id={y => y.id} onOpen={y => set(y.id)} cols={[{ at: 'lead', head: fieldName(Object.keys(k.fields)[0]), cell: title }, { ...statusCol(), at: 'side' }, ...cols]} />
      <Dialog side open={!!r} onClose={() => set(null)} title={r ? title(r) : ''}>{r && <><p className="flex items-center gap-2"><State of={r.state} /><span className="text-sm text-soft">{t('rc.rev', { n: r.rev })}</span></p><Facts items={Object.entries(k.fields).filter(([f]) => r.data[f] !== undefined && r.data[f] !== '').map(([f, s]) => [fieldName(f), told[f] ? told[f](r) : cash.includes(f) ? money(r.data[f], me.currency) : shown(f, s, r.data[f], withOwn(picks, r))])} /><div className="flex flex-wrap gap-2">{r.state !== 'retired' && !me.kinds.find(x => x.kind === kind)?.locked?.includes(r.state) && <Edit kind={kind} label={t('rc.edit')} record={r} picks={withOwn(picks, r)} hints={hints} skip={skip} change={change} after={d.reload} />}{extra?.(r, d.reload)}</div><Flow key={r.rev + r.state} id={r.id} after={d.reload} live={x => <Facts items={Object.entries(k.fields).filter(([f]) => x[f] !== undefined && x[f] !== '').map(([f, s]) => [fieldName(f), told[f] && Array.isArray(x[f]) ? told[f]({ ...r, data: x }) : shown(f, s, x[f], withOwn(picks, r))])} />} /></>}</Dialog></> }}</Ready><More of={d} /></div>
}
export interface Fact { label: ReactNode; value: ReactNode; sub?: ReactNode; hot?: boolean }
/** The one thing a screen is about, set large, with what it means and what to do. Everything else stays small beneath it. */
export const Focus = ({ label, value, note, hot, facts = [], action }: Fact & { note?: ReactNode; facts?: Fact[]; action?: ReactNode }) => <section className="flex min-w-0 flex-wrap items-end gap-x-14 gap-y-5 py-2">
  <div className="grid min-w-0 gap-2"><h2 className="text-sm font-bold text-soft">{label}</h2><p className={'leading-none font-bold tracking-tight break-words ' + (String(value).length > 13 ? 'text-[clamp(1.75rem,8vw,3.25rem)]' : 'text-[clamp(2.5rem,10vw,4rem)]') + (hot ? ' text-bad' : '')}>{value}</p>{note && <div className="max-w-prose text-sm text-soft">{note}</div>}</div>
  {facts.length > 0 && <dl className="grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-x-6 gap-y-4 border-t border-line pt-4 sm:flex sm:w-auto sm:flex-wrap sm:gap-x-10 sm:border-0 sm:pt-0">{facts.map((x, i) => <div key={i} className="grid min-w-0 content-start gap-0.5"><dt className="text-sm text-soft">{x.label}</dt><dd className={'text-lg font-bold break-words' + (x.hot ? ' text-bad' : '')}>{x.value}{x.sub && <span className="block text-xs font-normal text-soft">{x.sub}</span>}</dd></div>)}</dl>}
  {action && <div className="flex flex-wrap gap-2 sm:ml-auto">{action}</div>}
</section>
/** A scent's own colour beside its name. The name always says which scent it is. */
export const Scent = ({ field, children }: { field?: string; children: ReactNode }) => <span className="inline-flex max-w-full items-baseline gap-2">{field && <span aria-hidden data-field={field} className="size-3 shrink-0 translate-y-px rounded-full border border-edge bg-(--field)" />}<span className="min-w-0">{children}</span></span>
/** One press that changes a record the person can change back. A refusal stays in view beside it. */
export function Quick({ op, label, fixed, after }: { op: string; label: ReactNode; fixed: Row; after?: (r: Row) => void }) {
  useLang(); const me = useMe(), act = useDo(r => { say(t('saved')); after?.(r) }); if (!me.can.includes(op)) return null
  return <div className="grid gap-2"><Outcome of={{ error: nice(act.error, me.currency), result: null }} /><Button look="plain" size="sm" busy={act.busy} className="justify-self-start" onClick={() => act.run(op, fixed)}>{label}</Button></div>
}
/** The last day a paper is valid. It ends when that day is over, so the moment itself already falls on the next one. */
export const lastDay = (ends: number) => date(ends - 86400000)
/** Days between today and a date. Negative once it has passed. */
export const daysTo = (day: string) => Math.round((Date.parse(day) - Date.parse(dayAt())) / 86400000)
/** A few headline figures. */
export const Figures = ({ items }: { items: { label: ReactNode; value: ReactNode; sub?: ReactNode; hot?: boolean }[] }) => <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface max-[22rem]:grid-cols-1 md:grid-cols-4">{items.map((x, i) => <div key={i} className="-mr-px -mb-px grid min-w-0 content-start gap-1 border-r border-b border-line p-4"><dt className="text-sm text-soft">{x.label}</dt><dd className={'text-lg font-bold break-words tabular-nums sm:text-xl' + (x.hot ? ' text-wine' : '')}>{x.value}{x.sub && <span className="block text-xs font-normal text-soft">{x.sub}</span>}</dd></div>)}</dl>
/** A share of a limit, readable without colour. Attributes only, so the style policy holds. */
export const Meter = ({ value, max, label }: { value: number; max: number; label: string }) => { const p = Math.min(100, Math.max(0, max ? value / max * 100 : 0)); return <svg role="img" aria-label={label} className="h-2.5 w-full" preserveAspectRatio="none"><title>{label}</title><rect width="100%" height="100%" rx="4" className="fill-line" /><rect width={p + '%'} height="100%" rx="4" className={p >= 90 ? 'fill-bad' : 'fill-wine'} /></svg> }
export const useQuery = () => Object.fromEntries(new URLSearchParams(location.search))
/** Saves text as a file on this device. */
export function download(name: string, body: string, type = 'text/csv') { const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000) }
/** Quotes every cell and defuses anything a spreadsheet would run as a formula. */
export const csv = (rows: Row[]) => { if (!rows.length) return ''; const cols = Object.keys(rows[0]), cell = (v: unknown) => { const x = v == null ? '' : String(v); return '"' + (typeof v !== 'number' && /^[=+\-@\t\r]/.test(x) ? "'" + x : x).replaceAll('"', '""') + '"' }; return [cols.map(cell).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n') }
/** A page with one long list among its other facts: `rows` names the list, and `long` goes to <More>, which asks for a hundred rows more. */
export function useGrown(name: string, q: Row, rows: string) {
  const [n, set] = useState(0), d = useView(name, n ? { ...q, n } : q), last = useRef<Row | null>(null); if (d.data) last.current = d.data
  const data = d.data ?? (n ? last.current : null), list = (rows: string, more: string) => { const have = (data?.[rows] as Row[] | undefined)?.length ?? 0; return { ...d, data: data && { items: data[rows], more: data[more] }, growing: n > 0 && !d.data && !d.error, ...(data?.[more] && have < 1000 ? { grow: () => set(Math.max(n, have + 100)) } : {}) } }
  // `list` is for a second list that the same view sends, with its own word for "there is more".
  return { ...d, data, long: list(rows, 'more'), list }
}
/** A list as a file, with every row of it. The page itself shows only the first ones, so the file is loaded in parts. */
export function Export({ view, q, name, row }: { view: string; q: Record<string, string>; name: string; row: (r: Row) => Row }) {
  const [busy, set] = useState(false), [error, fail] = useState<ApiError | null>(null)
  const go = async () => { set(true); fail(null); try { const rows = new Map<string, Row>(); for (let skip = 0, more = true; more;) { const x = await staff.view(view, { ...q, n: 500, skip }); /* A sale made meanwhile pushes a row to the next part, where it comes again. */ for (const r of x.items as Row[]) rows.set(r.id, r); skip += x.items.length; more = !!x.more && x.items.length > 0 } download(name, csv([...rows.values()].map(row))) } catch (e) { fail(e as ApiError) } set(false) }
  return <div className="grid justify-items-start gap-2"><Button look="plain" busy={busy} onClick={go}>{t('of.export')}</Button>{error && <p role="alert" className="text-sm font-bold text-bad">{problem(error)}</p>}</div>
}
export { fieldName }
/** Stands on top of the next request or record once the one before was answered. It takes the focus, so the new one is read from the start. */
export function Follow({ was, left }: { was: string; left: number }) {
  const at = useRef<HTMLDivElement>(null); useEffect(() => { if (was) { at.current?.focus(); at.current?.scrollIntoView({ block: 'end' }) } }, [was])
  return was ? <div ref={at} tabIndex={-1} className="outline-none"><Notice tone={was === 'approved' ? 'good' : undefined} title={t('ap.was.' + was)}>{t('ap.left', { n: num(left) })}</Notice></div> : null
}
/** The days that an account covers. They stand in the address, so a link keeps them. */
export function Days({ base, from, to, today }: { base: string; from: string; to: string; today: string }) {
  const [a, setA] = useState(from), [b, setB] = useState(to), bad = !a || !b || a > b || b > today
  return <form className="no-print flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (!bad) go(`${base}?from=${a}&to=${b}`, true) }}><Field label={t('of.from')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" max={today} value={a} onChange={e => setA(e.target.value)} /></Field><Field label={t('of.to')} className="min-w-36 flex-1 sm:w-44 sm:flex-none"><Input type="date" max={today} value={b} onChange={e => setB(e.target.value)} /></Field><Button type="submit" look="plain" disabled={bad}>{t('sa.show')}</Button></form>
}
