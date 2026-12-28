// Draws a form from the input shape the server publishes for a command or a record kind.
import { ChevronRight } from 'lucide-react'
import { Fragment, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentProps, ReactNode, RefObject } from 'react'
import { staff } from '../lib/api.ts'
import type { ApiError, Row } from '../lib/api.ts'
import { date, fromWall, homeZone, money, num, parseMoney, parsePercent, percent, scale, volume, wall, zoneName } from '../lib/format.ts'
import { has, t, useLang } from '../lib/lang.ts'
import { Button, Check, Field, Input, Notice, Select, Textarea, cn, fieldName, problem, thumb } from './index.tsx'

export interface Shape { t: 'text' | 'id' | 'int' | 'time' | 'bool' | 'one' | 'list' | 'day' | 'obj' | 'any'; min?: number; max?: number; of?: any; optional?: boolean }
export type Shapes = Record<string, Shape>
export type Picks = Record<string, { value: string; label: string }[]>
/** Words already in use for a text field, offered while typing. Any other text stays possible. */
export const Known = createContext<Record<string, string[]>>({})
function Words({ known, ...p }: ComponentProps<typeof Input> & { known: string[] }) { const id = useId(); return <><Input {...p} list={id} autoComplete="off" /><datalist id={id}>{[...new Set(known)].map(x => <option key={x} value={x} />)}</datalist></> }
export const cash = new Set(['amount', 'unit_cost', 'was_cost', 'fee', 'freight', 'budget', 'credit_limit', 'deposit', 'min_basket', 'cost_target', 'float', 'price', 'expect', 'discount'])
export const word = (field: string, v: unknown) => { const k = `v.${field}.${v}`; return has(k) ? t(k) : String(v).replaceAll('_', ' ') }
const device = Intl.DateTimeFormat().resolvedOptions().timeZone
const grouped = (digits: string) => digits.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.')
/**
 * Amount entry in whole currency units. Emits the server's smallest unit, or null while the text is unclear.
 * Rupiah gets its points as it is typed, so 50.000 and 500.000 are told apart before the money is counted. A point that the person typed or pasted is left alone, because "12.50" must stay unclear.
 */
export function MoneyInput({ value, onChange, currency, ...p }: { value: number | null | undefined; onChange: (n: number | null) => void; currency: string; id?: string }) {
  const rupiah = currency === 'IDR', [{ text }, show] = useState(() => ({ text: value == null ? '' : rupiah && value >= 0 ? grouped(String(value)) : rupiah ? String(value) : (value / scale(currency)).toFixed(2) })), caret = useRef<[HTMLInputElement, number] | null>(null)
  const type = (box: HTMLInputElement, { inputType: how = '', data }: InputEvent) => {
    // A digit typed or taken away in a well-grouped amount moves the points. Anything pasted keeps the points it came with.
    const now = box.value, key = how.startsWith('delete') || /^insert(Composition)?Text$/.test(how) && /^\d+$/.test(data ?? ''), ours = rupiah && (/^\d*$/.test(now) || key && text === grouped(text) && /^[\d.]*$/.test(now)), next = ours ? grouped(now) : now
    if (ours) {
      // The caret keeps the digits that stood to its right, and rests before a point. The Delete key passes over it.
      let left = now.slice(box.selectionEnd ?? now.length).replace(/\D/g, '').length, at = next.length; while (left > 0 && at > 0) if (next[--at] !== '.') left--
      caret.current = [box, next[at - 1] === '.' && how !== 'deleteContentForward' ? at - 1 : at]
    }
    show({ text: next }); onChange(parseMoney(next, currency))
  }
  useLayoutEffect(() => { const c = caret.current; caret.current = null; if (c && document.activeElement === c[0]) c[0].setSelectionRange(c[1], c[1]) })
  return <div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-soft" aria-hidden>{currency === 'MYR' ? 'RM' : 'Rp'}</span><Input {...p} inputMode={currency === 'MYR' ? 'decimal' : 'numeric'} className="pl-10" value={text} onChange={e => type(e.target, e.nativeEvent as InputEvent)} onBlur={() => { const n = parseMoney(text, currency); if (n != null) show({ text: money(n, currency).replace(/[^\d.,-]/g, '') }) }} /></div>
}
/** Volume in millilitres, with a comma or a point. Emits whole microlitres, or null while the text is unclear. */
export function VolumeInput({ value, onChange, ...p }: { value: number | null | undefined; onChange: (n: number | null) => void; id?: string }) {
  const [text, set] = useState(value == null ? '' : String(value / 1000))
  return <Input {...p} inputMode="decimal" value={text} onChange={e => { set(e.target.value); const s = e.target.value.trim().replace(',', '.'); onChange(/^\d{1,5}(\.\d{1,3})?$/.test(s) ? Math.round(Number(s) * 1000) : null) }} />
}
/** A rate as people say it, "11" or "11,5" percent. Emits hundredths of a percent, or null while the text is unclear. */
export function PercentInput({ value, onChange, ...p }: { value: number | null | undefined; onChange: (n: number | null) => void; id?: string }) {
  const [text, set] = useState(value == null ? '' : String(value / 100))
  return <div className="relative"><Input {...p} inputMode="decimal" className="pr-10" value={text} onChange={e => { set(e.target.value); onChange(parsePercent(e.target.value)) }} /><span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-soft" aria-hidden>%</span></div>
}
/** The figure of a rule that is either a rate or an amount, by the type chosen above it. */
export const figure = (name: string, v: Row) => name === 'value' && (v.type === 'percent' || v.type === 'amount') ? v.type as 'percent' | 'amount' : name.endsWith('_bp') ? 'percent' : cash.has(name) ? 'amount' : undefined
/** One part of a product: how many go into a unit, what each costs and how much of it survives the work. The server keeps it as one line of text. */
export const part = (line: string) => { const [name = '', qty = '', cost = '', kept = ''] = line.split('|'); return { name, qty: Number(qty), cost: Number(cost), kept: Number(kept) } }
/** What the parts of one unit cost, with the loss counted in. */
export const partsCost = (lines: string[]) => Math.round(lines.map(part).reduce((a, x) => a + (x.kept > 0 ? x.qty * x.cost * 10000 / x.kept : 0), 0))
interface PartRow { id: number; name: string; qty: string; cost: number | null; kept: number | null }
function PartsInput({ value, onChange, currency }: { value: string[]; onChange: (v: string[]) => void; currency: string }) {
  const last = useRef(0), blank = (): PartRow => ({ id: ++last.current, name: '', qty: '1', cost: null, kept: 10000 }), [rows, set] = useState<PartRow[]>(() => value.length ? value.map(l => { const x = part(l); return { id: ++last.current, name: x.name, qty: String(x.qty), cost: x.cost, kept: x.kept } }) : [blank()])
  // A figure that is missing or unclear goes out as "?", which the server refuses. Left empty it would count as nothing.
  const lines = (to: PartRow[]) => to.map(x => !x.name.trim() && x.cost === null ? '' : [x.name.replaceAll('|', ' ').trim(), x.qty || '?', x.cost ?? '?', x.kept ?? '?'].join('|')), put = (to: PartRow[]) => { set(to); onChange(lines(to)) }, change = (id: number, v: Partial<PartRow>) => put(rows.map(x => x.id === id ? { ...x, ...v } : x)), full = rows.filter(x => x.name.trim() && x.qty && x.cost !== null && x.kept)
  return <>{rows.map(x => <div key={x.id} className="grid grid-cols-2 gap-3 border-b border-line pb-3 sm:grid-cols-4"><Field label={t('f.name')} className="col-span-2 sm:col-span-4"><Input maxLength={60} value={x.name} onChange={e => change(x.id, { name: e.target.value })} /></Field><Field label={t('f.qty')}><Input type="number" inputMode="numeric" min={1} step={1} value={x.qty} onChange={e => change(x.id, { qty: e.target.value })} /></Field><Field label={t('f.unit_cost')}><MoneyInput value={x.cost} currency={currency} onChange={cost => change(x.id, { cost })} /></Field><Field label={t('bm.kept')} className="col-span-2" hint={t('bm.kept.hint')}><PercentInput value={x.kept} onChange={kept => change(x.id, { kept })} /></Field>{rows.length > 1 && <Button look="quiet" size="sm" className="justify-self-start px-0" onClick={() => put(rows.filter(y => y.id !== x.id))}>{t('remove')}</Button>}</div>)}
    <div className="flex flex-wrap items-center justify-between gap-3"><Button look="plain" size="sm" onClick={() => put([...rows, blank()])}>{t('add')}</Button>{full.length > 0 && <p className="text-sm">{t('bm.sum')} <b>{money(partsCost(lines(full)), currency)}</b></p>}</div></>
}
function One({ name, unit, shape, value, onChange, picks, currency, error, hint: said, zone }: { zone?: string; name: string; unit?: 'percent' | 'amount'; shape: Shape; value: any; onChange: (v: any) => void; picks: Picks; currency: string; error?: string; hint?: ReactNode }) {
  const known = useContext(Known)[name], wrong = useId(), hint = said ?? (has('fh.' + name) ? t('fh.' + name) : undefined), f = { name, label: fieldName(name), optional: shape.optional, error, hint }, tied = { 'data-at': name, 'data-bad': error ? '' : undefined }, says = error ? wrong : undefined, why = error && <p id={wrong} className="text-sm font-bold text-bad">{error}</p>
  if (picks[name] && shape.t !== 'list') return <Field {...f}><Select value={value ?? ''} onChange={e => onChange(e.target.value)}><option value="">{t('choose')}</option>{picks[name].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
  if (shape.t === 'bool') return <div {...tied} className="grid content-end"><Check label={fieldName(name)} checked={!!value} aria-invalid={error ? true : undefined} aria-describedby={says} onChange={e => onChange(e.target.checked)} />{why}</div>
  if (shape.t === 'one') return <Field {...f}><Select value={value === undefined ? '' : String(value)} onChange={e => onChange(shape.of.find((x: unknown) => String(x) === e.target.value))}><option value="">{t('choose')}</option>{shape.of.map((o: unknown) => <option key={String(o)} value={String(o)}>{word(name, o)}</option>)}</Select></Field>
  if (shape.t === 'day') return <Field {...f}><Input type="date" value={value ?? ''} onChange={e => onChange(e.target.value)} /></Field>
  if (shape.t === 'time') return <Field {...f} hint={zone || homeZone() !== device ? <>{t('f.zone', { zone: zoneName(zone ?? homeZone()) })}{hint && <> {hint}</>}</> : hint}><Input type="datetime-local" value={value ? wall(value, zone ?? homeZone()) : ''} onChange={e => onChange(e.target.value ? fromWall(e.target.value, zone ?? homeZone()) : undefined)} /></Field>
  if (shape.t === 'int' && unit === 'percent') return <Field {...f}><PercentInput value={value} onChange={onChange} /></Field>
  if (shape.t === 'int' && unit === 'amount') return <Field {...f}><MoneyInput value={value} onChange={onChange} currency={currency} /></Field>
  if (shape.t === 'int' && name.endsWith('_ul')) return <Field {...f}><VolumeInput value={value} onChange={onChange} /></Field>
  if (shape.t === 'int') return <Field {...f}><Input type="number" inputMode="numeric" step={1} min={shape.min} max={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))} /></Field>
  if (shape.t === 'list') {
    const options = shape.of?.t === 'one' ? shape.of.of.map((x: string) => ({ value: x, label: word(name, x) })) : picks[name], now: any[] = value ?? []
    if (options) return <fieldset {...tied} aria-describedby={says} className="grid content-start gap-1"><legend className="text-sm font-bold">{fieldName(name)}</legend><div className="flex flex-wrap gap-x-5">{options.map((o: { value: string; label: string }) => <Check key={o.value} label={o.label} checked={now.includes(o.value)} onChange={e => onChange(e.target.checked ? [...now, o.value] : now.filter(x => x !== o.value))} />)}</div>{why}</fieldset>
    if (shape.of?.t === 'obj') return <fieldset {...tied} aria-describedby={says} className="grid gap-3 rounded-md border border-line p-3 sm:col-span-2"><legend className="px-1 text-sm font-bold">{fieldName(name)}</legend>{now.map((row, i) => <div key={i} className="grid gap-3 border-b border-line pb-3 sm:grid-cols-2"><Fields shapes={shape.of.of} value={row} onChange={v => onChange(now.map((x, j) => j === i ? v : x))} picks={picks} currency={currency} /><Button look="quiet" size="sm" className="justify-self-start" onClick={() => onChange(now.filter((_, j) => j !== i))}>{t('remove')}</Button></div>)}<Button look="plain" size="sm" className="justify-self-start" onClick={() => onChange([...now, {}])}>{t('add')}</Button>{why}</fieldset>
    if (name === 'components') return <fieldset {...tied} aria-describedby={says} className="grid gap-3 rounded-md border border-line p-3 sm:col-span-2"><legend className="px-1 text-sm font-bold">{fieldName(name)}</legend><PartsInput value={now} onChange={onChange} currency={currency} />{why}</fieldset>
    return <Field {...f} hint={hint ?? t('one.per.line')}><Textarea value={now.join('\n')} onChange={e => onChange(e.target.value === '' ? [] : e.target.value.split('\n'))} /></Field>
  }
  if (shape.t === 'text' && (shape.max ?? 0) >= 300) return <Field {...f} className="sm:col-span-2"><Textarea rows={(shape.max ?? 0) > 2000 ? 8 : 3} maxLength={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value)} /></Field>
  return <Field {...f}>{known ? <Words known={known} maxLength={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value)} /> : <Input maxLength={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value)} />}</Field>
}
export function Fields({ shapes, value, onChange, picks = {}, currency, error, need = [], hints = {}, heads = {}, zone }: { /** Fields that must be filled in and are not. */ need?: string[]; zone?: string; shapes: Shapes; value: Row; onChange: (v: Row) => void; picks?: Picks; currency: string; error?: ApiError | null; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode> }) {
  const at = error?.code === 'INPUT' ? String(error.detail.field ?? '').replace(/^data\./, '').split('.')[0] : ''
  // A figure that is a rate or an amount is asked for once its type is known, and starts empty when the type changes.
  const either = shapes.type?.t === 'one' && shapes.type.of.includes('percent') && 'value' in shapes
  return <>{Object.entries(shapes).filter(([k]) => !(either && k === 'value' && !value.type)).map(([k, s]) => <Fragment key={either && k === 'value' ? k + value.type : k}>{heads[k] && <h3 className="border-t border-line pt-4 font-bold sm:col-span-2">{heads[k]}</h3>}<One name={k} unit={figure(k, value)} shape={s} value={value[k]} onChange={v => onChange({ ...value, [k]: v, ...(either && k === 'type' && v !== value.type ? { value: undefined } : {}) })} picks={picks} currency={currency} hint={hints[k]} zone={zone} error={need.includes(k) ? value[k] === null ? t('err.field', { field: fieldName(k) }) : t('f.need') : k === at ? problem(error!) : undefined} /></Fragment>)}</>
}
/** Rarely used fields behind one line, so the usual ones stand alone. */
export const Fold = ({ open, label, children }: { open?: boolean; label?: ReactNode; children: ReactNode }) => <details open={open || undefined} className="group border-t border-line pt-1 sm:col-span-2"><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold text-wine"><ChevronRight className="size-4 shrink-0 group-open:rotate-90" aria-hidden />{label ?? t('more')}</summary><div className="grid gap-4 pt-2 sm:grid-cols-2">{children}</div></details>
/** Blank lines dropped, empty lists and unchecked boxes made explicit, so the server sees what the person saw. */
export const tidy = (shapes: Shapes, v: Row): Row => Object.fromEntries(Object.entries(shapes).flatMap(([k, s]) => { let x = v[k]; if (s.t === 'bool') x = !!x; if (s.t === 'list') { x = (x ?? []).filter((y: unknown) => y !== ''); if (s.of?.t === 'obj') x = x.map((y: Row) => tidy(s.of.of, y)); if (s.optional && !x.length) x = undefined } return x === undefined || x === null || x === '' ? [] : [[k, x]] }))
/** What the server would refuse as empty. A figure that is unclear counts too. */
const missing = (shapes: Shapes, v: Row) => { const sent = tidy(shapes, v); return Object.entries(shapes).filter(([k, s]) => !s.optional && !['bool', 'any'].includes(s.t) && !(s.t === 'text' && s.min === 0) && (s.t === 'list' ? !sent[k]?.length && (s.min ?? 0) > 0 : sent[k] === undefined)).map(([k]) => k) }
/** Names every empty field at once, before anything is sent, and takes the person to the first one that is wrong, also when the server found it. */
export function useNeeds(shapes: Shapes, v: Row, error?: ApiError | null) {
  const form = useRef<HTMLFormElement>(null), [tried, set] = useState(0), need = tried ? missing(shapes, v) : []
  const show = () => { const to = form.current?.querySelector<HTMLElement>('[aria-invalid=true],[data-bad] :is(input,select,textarea,button)'); to?.focus({ preventScroll: true }); to?.scrollIntoView({ block: 'center' }) }
  useEffect(() => { if (tried) show() }, [tried]); useEffect(() => { if (error?.code === 'INPUT') show() }, [error])
  return { form, need, /** True when nothing is missing, so the form can go. */ whole: () => { const ok = !missing(shapes, v).length; set(ok ? 0 : tried + 1); return ok } }
}
/** Above a form that was sent with gaps: every answer that is missing, each leading to its place. One gap needs no list, because the focus is on it. */
export const Missing = ({ need, form }: { need: string[]; form: RefObject<HTMLFormElement | null> }) => need.length < 2 ? null : <div className="grid gap-1 rounded-md bg-bad-wash p-3 text-sm text-bad sm:col-span-2"><p className="font-bold">{t('need.many', { n: num(need.length) })}</p><ul className="flex flex-wrap gap-x-5">{need.map(k => <li key={k}><button type="button" className="min-h-9 text-left font-bold underline underline-offset-4 pointer-coarse:min-h-11" onClick={() => { const to = form.current?.querySelector<HTMLElement>(`[data-at="${k}"] :is(input,select,textarea,button)`); to?.focus({ preventScroll: true }); to?.scrollIntoView({ block: 'center' }) }}>{fieldName(k)}</button></li>)}</ul></div>
/** A stored value as people read it: names for ids, words for codes, money and volume in everyday units. */
/** An internal number, such as a store's. People never see one: until its name is here, dots stand in. */
export const inside = /^[a-z]{1,2}_[0-9a-f]{18}$/
export function show(k: string, v: unknown, picks: Picks, currency: string, all: Row = {}): string {
  if (k === 'components' && Array.isArray(v) && v.every(x => typeof x === 'string')) return v.map(l => { const x = part(l); return `${x.name} ${num(x.qty)} × ${money(x.cost, currency)}${x.kept < 10000 ? ` (${t('bm.kept').toLowerCase()} ${percent(x.kept)})` : ''}` }).join('; ') + `. ${t('bm.sum')} ${money(partsCost(v), currency)}`
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ') : show(k, x, picks, currency)).join('; ') || '–'
  if (typeof v === 'boolean') return t(v ? 'yes' : 'no')
  if (v === undefined || v === null || v === '') return '–'
  if (typeof v === 'number') return figure(k, all) === 'percent' ? percent(v) : figure(k, all) ? money(v, currency) : k.endsWith('_ul') ? volume(v) : String(v)
  if (typeof v === 'object') return Object.entries(v).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ')
  return picks[k]?.find(o => o.value === v)?.label ?? (has(`v.${k}.${v}`) ? t(`v.${k}.${v}`) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? date(String(v)) : picks[k] && inside.test(String(v)) ? '…' : String(v))
}
const inView = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'center' })
/** Someone else saved the record while this form was open. What both changed stays as typed here, the rest takes their values, and the list says what they changed. */
export interface Outside { /** The values as they would be saved. */ mine: Row; take: (now: Row) => void; show: (k: string, x: unknown) => string }
/** `outside` holds fields that a form draws itself. They belong together: the other person's are taken only while none was changed here. */
export function useTheirs(shapes: Shapes, record: Row | undefined, error: ApiError | null | undefined, take: (merge: (mine: Row) => Row) => void, value: (k: string, x: unknown) => string, v: Row, outside?: Outside) {
  const [base, set] = useState(record), [news, tell] = useState<{ k: string; was: unknown; now: unknown }[] | null>(null), stale = !!record && error?.code === 'STALE', flat = (x: unknown) => JSON.stringify(Array.isArray(x) && !x.length ? '' : x ?? ''), same = (a: unknown, b: unknown) => flat(a) === flat(b), all = { ...v, ...outside?.mine }
  useEffect(() => { if (!stale || !base) return; let on = true
    staff.view('doc', { id: base.id }).then((next: Row) => { if (!on || next.rev === base.rev) return; const was = base.data as Row, now = next.data as Row, keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(k => !same(was[k], now[k]))
      take(mine => ({ ...mine, ...Object.fromEntries(keys.filter(k => same(mine[k], was[k])).map(k => [k, now[k]])) })); if (outside && Object.entries(outside.mine).every(([k, x]) => same(x, was[k]))) outside.take(now); set(next); tell([...keys.filter(k => k in shapes || outside && k in outside.mine).map(k => ({ k, was: was[k], now: now[k] })), ...(next.state === base.state ? [] : [{ k: 'state', was: base.state, now: next.state }])]) }, () => {})
    return () => { on = false } }, [stale])
  const said = (k: string, x: unknown) => k === 'state' ? has('state.' + x) ? t('state.' + x) : String(x) : outside && k in outside.mine ? outside.show(k, x) : value(k, x)
  return { base, told: stale && news && <div role="alert" ref={inView}><Notice tone="warn" title={t('theirs.title')}>{t('theirs.body')}{news.length > 0 && <ul className="mt-2 grid gap-1">{news.map(({ k, was, now }) => <li key={k} className="break-words"><b>{k === 'state' ? 'Status' : fieldName(k)}</b>: {said(k, was)} → {said(k, now)}{k !== 'state' && !same(all[k], now) && ` (${t('theirs.kept')})`}</li>)}</ul>}</Notice></div> }
}
export function ShapeForm({ record, outside, shapes, initial = {}, given, picks, currency, busy, error, submit, onSubmit, onEdit, hints, heads, full, look, zone, more, wants, children }: { /** The saved record that is being changed. A later version saved by someone else is merged in. */ record?: Row; outside?: Outside; /** What is still missing outside these fields, by name. */ wants?: unknown[]; /** The time zone that times are meant in, which can depend on the store chosen. The device's own otherwise. */ zone?: (v: Row) => string | undefined; /** Fields few people need, folded away until one is filled in or refused. */ more?: string[]; shapes: Shapes; initial?: Row; /** Answers that may only be known once lists have loaded. Whatever was chosen in the form comes first. */ given?: Row; picks?: Picks; currency: string; busy?: boolean; error?: ApiError | null; submit: ReactNode; /** `base` is the newest version of `record` that this form has seen. */ onSubmit: (v: Row, base?: Row) => void; onEdit?: (v: Row) => void; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; /** Sends the form by itself once this holds, for a code that is complete with its last character. */ full?: (v: Row) => boolean; look?: 'primary' | 'plain' | 'danger'; children?: ReactNode }) {
  useLang(); const [own, set] = useState<Row>(initial), v: Row = { ...given, ...own }, at = zone?.(v), bad = error?.code === 'INPUT' ? String(error.detail.field ?? '').split('.')[0] : '', [first, rest] = [false, true].map(m => Object.fromEntries(Object.entries(shapes).filter(([k]) => !!more?.includes(k) === m))), [unfold] = useState(() => !!more?.some(k => { const x = initial[k]; return x !== undefined && x !== null && x !== '' })), change = (to: Row) => { const next = zone?.(to), n = next === at ? to : Object.fromEntries(Object.entries(to).map(([k, x]) => [k, shapes[k]?.t === 'time' && x && x === v[k] ? fromWall(wall(x, at ?? device), next ?? device) : x])); set(n); onEdit?.(n); if (full && !busy && full(n)) onSubmit(tidy(shapes, n), base) }, { form, need, whole } = useNeeds(shapes, v, error), { base, told } = useTheirs(shapes, record, error, set, (k, x) => show(k, x, picks ?? {}, currency, v), v, outside)
  return <form ref={form} noValidate className={cn('grid gap-4', Object.keys(shapes).length > 1 && 'sm:grid-cols-2 [&>:last-child]:sm:col-span-2')} onSubmit={e => { e.preventDefault(); if (whole()) onSubmit(tidy(shapes, v), base) }}><Missing need={need} form={form} /><Fields key={base?.rev} need={need} shapes={first} value={v} onChange={change} picks={picks} currency={currency} error={error} hints={hints} heads={heads} zone={at} />{more && <Fold open={unfold || more.includes(bad) || more.some(k => need.includes(k))}><Fields key={base?.rev} need={need} shapes={rest} value={v} onChange={change} picks={picks} currency={currency} error={error} hints={hints} heads={heads} zone={at} /></Fold>}<div className="grid gap-3">{children}{told}{error && !told && !(error.code === 'INPUT' && String(error.detail.field ?? '').replace(/^data\./, '').split('.')[0] in shapes) && <p role="alert" className="text-sm font-bold text-bad">{problem(error)}</p>}<Button type="submit" look={look} busy={busy} need={wants} onNeed={whole} className={thumb}>{submit}</Button></div></form>
}
