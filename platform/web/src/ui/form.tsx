// Draws a form from the input shape the server publishes for a command or a record kind.
import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'
import type { ApiError, Row } from '../lib/api.ts'
import { money, parseMoney, scale } from '../lib/format.ts'
import { has, t, useLang } from '../lib/lang.ts'
import { Button, Check, Field, Input, Select, Textarea, cn, fieldName, problem, thumb } from './index.tsx'

export interface Shape { t: 'text' | 'id' | 'int' | 'time' | 'bool' | 'one' | 'list' | 'day' | 'obj' | 'any'; min?: number; max?: number; of?: any; optional?: boolean }
export type Shapes = Record<string, Shape>
export type Picks = Record<string, { value: string; label: string }[]>
export const cash = new Set(['amount', 'unit_cost', 'fee', 'freight', 'budget', 'credit_limit', 'deposit', 'min_basket', 'cost_target', 'float', 'price', 'worth'])
export const word = (field: string, v: unknown) => { const k = `v.${field}.${v}`; return has(k) ? t(k) : String(v).replaceAll('_', ' ') }
const pad = (n: number) => String(n).padStart(2, '0')
/** Amount entry in whole currency units. Emits the server's smallest unit, or null while the text is unclear. */
export function MoneyInput({ value, onChange, currency, ...p }: { value: number | null | undefined; onChange: (n: number | null) => void; currency: string; id?: string }) {
  const [text, set] = useState(value == null ? '' : currency === 'MYR' ? (value / scale(currency)).toFixed(2) : String(value))
  return <div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-soft" aria-hidden>{currency === 'MYR' ? 'RM' : 'Rp'}</span><Input {...p} inputMode={currency === 'MYR' ? 'decimal' : 'numeric'} className="pl-10" value={text} onChange={e => { set(e.target.value); onChange(parseMoney(e.target.value, currency)) }} onBlur={() => { const n = parseMoney(text, currency); if (n != null) set(money(n, currency).replace(/[^\d.,-]/g, '')) }} /></div>
}
/** Volume in millilitres, with a comma or a point. Emits whole microlitres, or null while the text is unclear. */
export function VolumeInput({ value, onChange, ...p }: { value: number | null | undefined; onChange: (n: number | null) => void; id?: string }) {
  const [text, set] = useState(value == null ? '' : String(value / 1000))
  return <Input {...p} inputMode="decimal" value={text} onChange={e => { set(e.target.value); const s = e.target.value.trim().replace(',', '.'); onChange(/^\d{1,5}(\.\d{1,3})?$/.test(s) ? Math.round(Number(s) * 1000) : null) }} />
}
function One({ name, shape, value, onChange, picks, currency, error, hint }: { name: string; shape: Shape; value: any; onChange: (v: any) => void; picks: Picks; currency: string; error?: string; hint?: ReactNode }) {
  const f = { label: fieldName(name), optional: shape.optional, error, hint }
  if (picks[name] && shape.t !== 'list') return <Field {...f}><Select value={value ?? ''} onChange={e => onChange(e.target.value)}><option value="">{t('choose')}</option>{picks[name].map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
  if (shape.t === 'bool') return <div className="grid content-end"><Check label={fieldName(name)} checked={!!value} onChange={e => onChange(e.target.checked)} />{error && <p className="text-sm font-bold text-bad">{error}</p>}</div>
  if (shape.t === 'one') return <Field {...f}><Select value={value === undefined ? '' : String(value)} onChange={e => onChange(shape.of.find((x: unknown) => String(x) === e.target.value))}><option value="">{t('choose')}</option>{shape.of.map((o: unknown) => <option key={String(o)} value={String(o)}>{word(name, o)}</option>)}</Select></Field>
  if (shape.t === 'day') return <Field {...f}><Input type="date" value={value ?? ''} onChange={e => onChange(e.target.value)} /></Field>
  if (shape.t === 'time') { const d = value ? new Date(value) : null; return <Field {...f}><Input type="datetime-local" value={d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : ''} onChange={e => onChange(e.target.value ? new Date(e.target.value).getTime() : undefined)} /></Field> }
  if (shape.t === 'int' && cash.has(name)) return <Field {...f}><MoneyInput value={value} onChange={onChange} currency={currency} /></Field>
  if (shape.t === 'int' && name.endsWith('_ul')) return <Field {...f}><VolumeInput value={value} onChange={onChange} /></Field>
  if (shape.t === 'int') return <Field {...f}><Input type="number" inputMode="numeric" step={1} min={shape.min} max={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value === '' ? undefined : Number(e.target.value))} /></Field>
  if (shape.t === 'list') {
    const options = shape.of?.t === 'one' ? shape.of.of.map((x: string) => ({ value: x, label: word(name, x) })) : picks[name], now: any[] = value ?? []
    if (options) return <fieldset className="grid content-start gap-1"><legend className="text-sm font-bold">{fieldName(name)}</legend><div className="flex flex-wrap gap-x-5">{options.map((o: { value: string; label: string }) => <Check key={o.value} label={o.label} checked={now.includes(o.value)} onChange={e => onChange(e.target.checked ? [...now, o.value] : now.filter(x => x !== o.value))} />)}</div>{error && <p className="text-sm font-bold text-bad">{error}</p>}</fieldset>
    if (shape.of?.t === 'obj') return <fieldset className="grid gap-3 rounded-md border border-line p-3 sm:col-span-2"><legend className="px-1 text-sm font-bold">{fieldName(name)}</legend>{now.map((row, i) => <div key={i} className="grid gap-3 border-b border-line pb-3 sm:grid-cols-2"><Fields shapes={shape.of.of} value={row} onChange={v => onChange(now.map((x, j) => j === i ? v : x))} picks={picks} currency={currency} /><Button look="quiet" size="sm" className="justify-self-start" onClick={() => onChange(now.filter((_, j) => j !== i))}>{t('remove')}</Button></div>)}<Button look="plain" size="sm" className="justify-self-start" onClick={() => onChange([...now, {}])}>{t('add')}</Button>{error && <p className="text-sm font-bold text-bad">{error}</p>}</fieldset>
    return <Field {...f} hint={hint ?? t('one.per.line')}><Textarea value={now.join('\n')} onChange={e => onChange(e.target.value === '' ? [] : e.target.value.split('\n'))} /></Field>
  }
  if (shape.t === 'text' && (shape.max ?? 0) >= 300) return <Field {...f} className="sm:col-span-2"><Textarea rows={(shape.max ?? 0) > 2000 ? 8 : 3} maxLength={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value)} /></Field>
  return <Field {...f}><Input maxLength={shape.max} value={value ?? ''} onChange={e => onChange(e.target.value)} /></Field>
}
export function Fields({ shapes, value, onChange, picks = {}, currency, error, hints = {}, heads = {} }: { shapes: Shapes; value: Row; onChange: (v: Row) => void; picks?: Picks; currency: string; error?: ApiError | null; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode> }) {
  const at = error?.code === 'INPUT' ? String(error.detail.field ?? '').replace(/^data\./, '').split('.')[0] : ''
  return <>{Object.entries(shapes).map(([k, s]) => <Fragment key={k}>{heads[k] && <h3 className="border-t border-line pt-4 font-bold sm:col-span-2">{heads[k]}</h3>}<One name={k} shape={s} value={value[k]} onChange={v => onChange({ ...value, [k]: v })} picks={picks} currency={currency} hint={hints[k]} error={k === at ? problem(error!) : undefined} /></Fragment>)}</>
}
/** Blank lines dropped, empty lists and unchecked boxes made explicit, so the server sees what the person saw. */
export const tidy = (shapes: Shapes, v: Row): Row => Object.fromEntries(Object.entries(shapes).flatMap(([k, s]) => { let x = v[k]; if (s.t === 'bool') x = !!x; if (s.t === 'list') { x = (x ?? []).filter((y: unknown) => y !== ''); if (s.of?.t === 'obj') x = x.map((y: Row) => tidy(s.of.of, y)); if (s.optional && !x.length) x = undefined } return x === undefined || x === null || x === '' ? [] : [[k, x]] }))
export function ShapeForm({ shapes, initial = {}, given, picks, currency, busy, error, submit, onSubmit, onEdit, hints, heads, full, look, children }: { shapes: Shapes; initial?: Row; /** Answers that may only be known once lists have loaded. Whatever was chosen in the form comes first. */ given?: Row; picks?: Picks; currency: string; busy?: boolean; error?: ApiError | null; submit: ReactNode; onSubmit: (v: Row) => void; onEdit?: (v: Row) => void; hints?: Record<string, ReactNode>; heads?: Record<string, ReactNode>; /** Sends the form by itself once this holds, for a code that is complete with its last character. */ full?: (v: Row) => boolean; look?: 'primary' | 'plain'; children?: ReactNode }) {
  useLang(); const [own, set] = useState<Row>(initial), v: Row = { ...given, ...own }, change = (n: Row) => { set(n); onEdit?.(n); if (full && !busy && full(n)) onSubmit(tidy(shapes, n)) }
  return <form noValidate className={cn('grid gap-4', Object.keys(shapes).length > 1 && 'sm:grid-cols-2 [&>:last-child]:sm:col-span-2')} onSubmit={e => { e.preventDefault(); onSubmit(tidy(shapes, v)) }}><Fields shapes={shapes} value={v} onChange={change} picks={picks} currency={currency} error={error} hints={hints} heads={heads} /><div className="grid gap-3">{children}{error && !(error.code === 'INPUT' && String(error.detail.field ?? '').replace(/^data\./, '').split('.')[0] in shapes) && <p role="alert" className="text-sm font-bold text-bad">{problem(error)}</p>}<Button type="submit" look={look} busy={busy} className={thumb}>{submit}</Button></div></form>
}
