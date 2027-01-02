// Shared controls in the shadcn/ui manner. Dialogs use the native element, which keeps focus trapping, Escape and focus return without injected styles, so the strict style policy holds.
import { cva } from 'class-variance-authority'
import type { VariantProps } from 'class-variance-authority'
import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { AlertTriangle, CheckCircle2, Info, LoaderCircle, OctagonX, X } from 'lucide-react'
import { Slot } from 'radix-ui'
import { useEffect, useId, useRef, useState } from 'react'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { cloneElement, isValidElement } from 'react'
import { flushSync } from 'react-dom'
import { twMerge } from 'tailwind-merge'
import type { ApiError, Loaded, Long, Row } from '../lib/api.ts'
import { dateTime, num } from '../lib/format.ts'
import { has, t, useLang } from '../lib/lang.ts'
import { useKept } from '../lib/router.tsx'

export const cn = (...c: ClassValue[]) => twMerge(clsx(c))
const button = cva('inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-center text-sm font-bold transition-[color,background-color,scale] duration-150 motion-safe:enabled:active:scale-[.97] motion-safe:[a]:active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:opacity-55 aria-busy:cursor-progress', {
  variants: { look: { primary: 'bg-wine text-paper hover:bg-wine-deep active:bg-wine-deep', plain: 'border border-edge bg-surface text-ink hover:bg-wash active:bg-line', quiet: 'text-wine underline-offset-4 hover:underline', danger: 'bg-bad text-white hover:bg-bad/90' }, size: { md: '', sm: 'min-h-9 px-3 pointer-coarse:min-h-11', icon: 'w-11 px-0', wide: 'w-full' } }, defaultVariants: { look: 'primary', size: 'md' }
})
const into = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'nearest' })
/** A busy button refuses the press but keeps the focus, which a disabled one would drop. `need` names what is still missing: until then a press says so instead of doing nothing. */
export function Button({ look, size, busy, asChild, className, children, disabled, onClick, need, onNeed, ...p }: ComponentProps<'button'> & VariantProps<typeof button> & { busy?: boolean; asChild?: boolean; need?: unknown[]; onNeed?: () => void }) {
  const own = useId(), [asked, ask] = useState(false), left = [...new Set(need?.filter(Boolean) as string[] | undefined)], says = asked && !busy && left.length > 0
  const [slow, late] = useState(false); useEffect(() => { if (!busy) { late(false); return } const h = setTimeout(() => late(true), 4000); return () => clearTimeout(h) }, [busy])
  if (asChild) return <Slot.Root className={cn(button({ look, size }), className)} onClick={onClick} {...p}>{children}</Slot.Root>
  return <><button type="button" className={cn(button({ look, size }), className)} disabled={disabled} aria-disabled={busy || left.length > 0 || undefined} aria-busy={busy || undefined} aria-describedby={says ? own : undefined} onClick={e => { if (busy) e.preventDefault(); else if (left.length) { e.preventDefault(); ask(true); onNeed?.() } else onClick?.(e) }} {...p}>{busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}{slow && size !== 'icon' ? <span role="status">{t('waiting')}</span> : children}</button>{says && <p id={own} ref={into} role="alert" className="basis-full text-sm font-bold text-bad">{t('need', { list: left.join(', ') })}</p>}</>
}
/** The button that finishes a job runs the full width on a touch screen, so either thumb reaches it. */
export const thumb = 'justify-self-start pointer-coarse:w-full pointer-coarse:justify-self-stretch'
const control = 'min-h-11 w-full min-w-0 rounded-md border border-edge bg-surface px-3 text-base text-ink placeholder:text-soft aria-invalid:border-bad aria-invalid:border-2 disabled:bg-wash'
/** A dialog moves focus when it opens and only heeds the attribute, which React leaves out. */
const first = (e: HTMLInputElement | null) => { e?.setAttribute('autofocus', '') }
export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input ref={p.autoFocus ? first : undefined} className={cn(control, className)} {...p} />
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => <textarea rows={3} className={cn(control, 'py-2', className)} {...p} />
export const Select = ({ className, ...p }: ComponentProps<'select'>) => <select className={cn(control, 'pr-8', className)} {...p} />
export const Check = ({ label, className, ...p }: ComponentProps<'input'> & { label: ReactNode }) => <label className={cn('flex min-h-11 items-center gap-3 text-sm', className)}><input type="checkbox" className="size-5 shrink-0 accent-wine" {...p} /><span>{label}</span></label>
/** Label, hint and error tied to the one control inside. */
export function Field({ name, label, hint, error, optional, className, children }: { /** The answer it asks for, so that a list of what is missing can lead here. */ name?: string; label: ReactNode; hint?: ReactNode; error?: ReactNode; optional?: boolean; className?: string; children: ReactElement<any> }) {
  const own = useId(), id = children.props.id ?? own, notes = [hint && id + 'h', error && id + 'e'].filter(Boolean).join(' ') || undefined
  return <div data-at={name} className={cn('grid min-w-0 content-start gap-1.5', className)}>
    <label htmlFor={id} className="text-sm font-bold">{label}{optional && <span className="font-normal text-soft"> ({t('optional')})</span>}</label>
    {cloneElement(children, { id, 'aria-describedby': notes, 'aria-invalid': error ? true : undefined })}
    {hint && <p id={id + 'h'} className="text-sm text-soft">{hint}</p>}{error && <p id={id + 'e'} role="alert" className="text-sm font-bold text-bad">{error}</p>}
  </div>
}
const tones = { plain: 'bg-wash text-ink', good: 'bg-good-wash text-good', warn: 'bg-warn-wash text-warn', bad: 'bg-bad-wash text-bad', wine: 'bg-wine text-paper' }
export type Tone = keyof typeof tones
export const Badge = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => <span className={cn('inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-bold whitespace-nowrap tight:whitespace-normal', tones[tone])}>{children}</span>
const good = 'open approved confirmed paid released published active done delivered resolved matched current closed sealed used ready monitored attended'.split(' '), bad = 'held rejected failed blocked unreachable suspended recall recalled expired exception variance dead'.split(' '), wait = 'pending review unpaid draft unknown quarantine partial waiting working paused stale limited shadow invited'.split(' ')
/** A state in words with a tone. Packs may name one with `state.<name>`. */
export const State = ({ of }: { of: string }) => <Badge tone={good.includes(of) ? 'good' : bad.includes(of) ? 'bad' : wait.includes(of) ? 'warn' : 'plain'}>{has('state.' + of) ? t('state.' + of) : of.replaceAll('_', ' ')}</Badge>
export function Notice({ tone = 'plain', title, children, action }: { tone?: 'plain' | 'good' | 'warn' | 'bad'; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const Icon = { plain: Info, good: CheckCircle2, warn: AlertTriangle, bad: OctagonX }[tone]
  return <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-md p-3 text-sm', tones[tone])}><Icon className="mt-0.5 size-5 shrink-0" aria-hidden /><div className="grid min-w-0 flex-1 gap-1">{title && <p className="font-bold">{title}</p>}{children && <div className="break-words">{children}</div>}</div>{action}</div>
}
/** Plain words for a refusal. A pack names one with `err.<CODE>`. */
/** What went wrong, in words. A page that could not be read has lost nothing, so it never speaks of saving. */
export function problem(e: ApiError) { const d = e.detail, k = 'err.' + (e.code === 'OFFLINE' && d.read ? 'LOST' : e.code); return has(k) ? t(k, d) : e.code === 'INPUT' ? t(d.least ? 'err.short' : d.signs ? 'err.signs' : 'err.field', { least: d.least, field: fieldName(String(d.field ?? '').split('.').filter(x => !/^\d+$/.test(x)).at(-1) ?? '') }) : e.status === 404 ? t('err.gone') : e.status >= 500 ? t('err.server', { ref: d.ref ?? '–' }) : t('err.other', { code: e.code }) }
export const fieldName = (k: string) => has('f.' + k) ? t('f.' + k) : k.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())
/** Lasting outcome of a useDo() action: refused, waiting for a second person, or saved. */
export function Outcome({ of, done }: { of: { error: ApiError | null; result: Row | null }; done?: ReactNode }) {
  useLang()
  if (of.error) return <Notice tone="bad">{problem(of.error)}</Notice>
  if (of.result?.pending) return <Notice tone="warn" title={t('pending.title')}>{t('pending.body')}</Notice>
  return of.result ? <Notice tone="good">{done ?? t('saved')}</Notice> : null
}
/** Grey rows that hold the place of a screen or a list while it loads. */
export function Waiting() { return <div role="status" className="grid gap-3" aria-label={t('loading')}>{[0, 1, 2].map(i => <div key={i} className="h-12 animate-pulse rounded-md bg-wash" />)}</div> }
/** Loading, refused, empty and stale states around a useView() result. */
export function Ready<X>({ of, empty, children }: { of: Loaded<X>; empty?: (d: X) => ReactNode | false; children: (d: X) => ReactNode }) {
  useLang()
  if (!of.data) return of.error ? <Notice tone="bad" action={of.error.status === 404 ? <Button look="plain" size="sm" onClick={() => history.back()}>{t('back')}</Button> : <Button look="plain" size="sm" onClick={of.reload}>{t('retry')}</Button>}>{problem(of.error)}</Notice> : <Waiting />
  const none = empty?.(of.data)
  return <>{of.error && <Notice tone="warn" title={t('stale', { at: dateTime(of.at) })} action={<Button look="plain" size="sm" onClick={of.reload}>{t('retry')}</Button>}>{problem(of.error)}</Notice>}{none ? <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{none}</p> : children(of.data)}</>
}
/** Under a list that goes on: how many rows are here, and a button for more. */
export const More = ({ of }: { of: Long }) => of.data?.more ? <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p role="status" className="text-sm text-soft">{t(of.grow ? 'more.some' : 'more.most', { n: num(of.data.items.length) })}</p>{of.grow && <Button look="plain" size="sm" busy={of.growing} onClick={of.grow}>{t('more.go')}</Button>}</div> : null
/** Modal dialog. `side` docks it as a sheet. */
/** With a single field to fill in, typing can start at once. */
const grab = (e: HTMLElement | null) => e?.focus()
/** Whether closing now would throw away work: two fields filled in, or one longer text. One short word is quickly typed again. */
const filled = (touched: Set<Element>) => { const l = [...touched].filter((e): e is HTMLInputElement => e.isConnected && !!e.closest('form') && ('value' in e) && ((e as HTMLInputElement).type === 'checkbox' || !!(e as HTMLInputElement).value)); return l.length > 1 || l.some(e => e.type !== 'file' && e.value.trim().length > 15) }
/** A window with a half-filled form asks before it closes. `keeps` is for a form that still has its entries when it is opened again. */
/** What was last pressed on the page itself. A window opened from another window, or by a link, has nothing of its own to go back to. */
let pressed: Element | null = null
const goBack = () => { const at = document.activeElement; if ((at && at !== document.body) || document.querySelector('dialog[open]')) return; const to = pressed?.isConnected ? pressed : document.getElementById('main'); (to as HTMLElement | null)?.focus({ preventScroll: true }) }
export function Dialog({ open, onClose, title, side, keeps, children }: { keeps?: boolean; open: boolean; onClose: () => void; title: ReactNode; side?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), touched = useRef(new Set<Element>()), [asks, ask] = useState(false), leave = () => { if (!keeps && filled(touched.current)) ask(true); else ref.current?.close() }
  useEffect(() => { touched.current.clear(); ask(false) }, [open])
  useEffect(() => { const d = ref.current!; if (open && !d.open) { const at = document.activeElement; if (at && at !== document.body && !at.closest('dialog')) pressed = at; d.showModal(); if (side) return
      // A small form with one field is ready to type in. The menu holds a field too, far below what it was opened for.
      const f = d.querySelectorAll<HTMLElement>('input:not([type=checkbox],[type=radio]),select,textarea'); if (f.length === 1 && !d.querySelector('[data-quick]')) f[0].focus() }
    if (!open && d.open) d.close() }, [open])
  // The browser reports a close a moment later. A dialog opened again in that moment must stay open.
  return <dialog ref={ref} aria-labelledby={id} onClose={() => { if (!ref.current?.open) { onClose(); setTimeout(goBack) } }} onInput={e => { touched.current.add(e.target as Element); ask(false) }} onCancel={e => { if (e.target === ref.current && !keeps && filled(touched.current)) { e.preventDefault(); ask(true) } }} onClick={e => { if (e.target === ref.current) leave() }} className={cn('bg-paper p-0 text-left whitespace-normal text-ink shadow-xl', side ? 'm-0 ml-auto h-dvh max-h-none w-full max-w-md' : 'm-auto max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg rounded-lg')}>
    {open && <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5"><div className="flex items-start justify-between gap-4"><h2 id={id} className="min-w-0 text-lg font-bold wrap-anywhere">{title}</h2><Button look="quiet" size="icon" className="-mt-2 -mr-2 shrink-0 text-ink" aria-label={t('close')} onClick={leave}><X className="size-5" aria-hidden /></Button></div>{children}
      {asks && <div role="alertdialog" aria-labelledby={id + 'q'} className="sticky bottom-0 -mx-5 -mb-5 grid gap-3 border-t border-line bg-warn-wash p-5"><p id={id + 'q'} className="font-bold">{t('leave.ask')}</p><div className="flex flex-wrap gap-3"><Button ref={grab} onClick={() => ask(false)}>{t('leave.stay')}</Button><Button look="plain" onClick={() => ref.current?.close()}>{t('leave.go')}</Button></div></div>}</div>}
  </dialog>
}
export interface Col<R> { head: ReactNode; cell: (r: R) => ReactNode; num?: boolean; key?: string; at?: Spot }
/** Where a column sits in the compact phone row: the name, the figure or state beside it, a plain value, a value with its label, the action, or nowhere. */
export type Spot = 'lead' | 'side' | 'note' | 'fact' | 'end' | 'off'
const spots: Record<Spot, string> = { lead: 'order-1 flex-1 basis-1/2 text-base font-bold', side: 'order-2 shrink-0 font-bold', note: 'order-4 text-soft', fact: 'order-4', end: 'order-5 ml-auto', off: 'hidden' }
/** Rows drawn at once. More would make a phone slow. */
const DRAWN = 200
/** A table from 640 px up and cards below, so nothing scrolls sideways on a phone. Safari forgets that a table is one once it is drawn as cards, so every part names its role. The first cell heads its card. Columns that name their spot make a compact row instead of a card. */
export function Table<R>({ rows: all, whole, cols, id, caption, onOpen }: { rows: R[]; /** Draws every row, for a list that already grows on request. */ whole?: boolean; cols: Col<R>[]; id: (r: R) => string; caption: string; onOpen?: (r: R) => void }) {
  const name = useId(), tight = cols.some(c => c.at), [most, set] = useKept('rows.' + caption, DRAWN), [paper, print] = useState(false), rows = whole || paper ? all : all.slice(0, most)
  // On paper nobody can ask for more, so every row is drawn before the page prints.
  useEffect(() => { const on = () => flushSync(() => print(true)), off = () => print(false); addEventListener('beforeprint', on); addEventListener('afterprint', off); return () => { removeEventListener('beforeprint', on); removeEventListener('afterprint', off) } }, [])
  if (!rows.length) return <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{t('none')}</p>
  return <><table role="table" aria-labelledby={name} className="block w-full text-sm sm:table"><caption id={name} className="sr-only">{caption}</caption>
    <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group"><tr role="row" className="border-b border-edge text-left">{cols.map((c, i) => c.head ? <th key={i} role="columnheader" scope="col" className={cn('px-3 py-2 text-xs text-soft', (c.num || c.at === 'end') && 'text-right')}>{c.head}</th> : <td key={i} role="cell" />)}</tr></thead>
    <tbody role="rowgroup" className="block sm:table-row-group">{rows.map(r => <tr key={id(r)} role="row" className={cn('border-b border-line py-3 sm:table-row sm:py-0 sm:hover:bg-wash/60', tight ? "flex flex-wrap items-baseline gap-x-3 gap-y-0.5 before:order-3 before:basis-full before:content-[''] sm:before:hidden" : 'grid gap-1')}>{cols.map((c, i) => { const cell = c.cell(r), at = tight ? c.at ?? 'fact' : null, none = !!at && (cell === '–' || cell === false || cell == null); return <td key={i} role="cell" className={cn('min-w-0 break-words', at ? cn('flex max-w-full flex-wrap items-baseline gap-x-1.5 sm:text-sm sm:font-normal sm:text-ink', spots[at], none && 'hidden') : 'flex items-start justify-between gap-4', 'sm:table-cell sm:px-3 sm:py-2.5 sm:align-baseline', (c.num || at === 'end' || !c.head) && 'sm:text-right', at === 'end' && 'sm:[&_:is(a,button)]:whitespace-nowrap')}>{((!at && i > 0) || at === 'fact' || (at === 'side' && c.num)) && <span className="max-w-full min-w-0 text-soft sm:hidden" aria-hidden>{c.head}</span>}{i === 0 && onOpen ? <button type="button" className="-my-2.5 min-h-11 py-2.5 text-left text-base font-bold sm:text-sm text-wine underline underline-offset-4" onClick={() => onOpen(r)}>{cell}</button> : <span className={cn('min-w-0', at ? 'text-left' : i ? 'text-right' : 'pb-1 text-left text-base font-bold [&_.text-soft]:font-normal [&_.text-soft]:text-sm sm:pb-0 sm:text-sm sm:font-normal', at === 'end' && 'sm:[&>div]:justify-end', c.num || at === 'end' ? 'sm:text-right' : 'sm:text-left')}>{cell}</span>}</td> })}</tr>)}</tbody></table>{rows.length < all.length && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p role="status" className="text-sm text-soft">{t('more.of', { n: num(rows.length), of: num(all.length) })}</p><Button look="plain" size="sm" onClick={() => set(most + DRAWN)}>{t('more.go')}</Button></div>}</>
}
/** Page heading with its main action. */
export const Page = ({ title, lead, action, children }: { title: ReactNode; lead?: ReactNode; action?: ReactNode; children: ReactNode }) => <div className="grid min-w-0 gap-5"><header className="flex flex-wrap items-end justify-between gap-3"><div className="grid gap-1"><h1 className="font-display text-3xl leading-tight lining-nums text-wine sm:text-4xl">{title}</h1>{lead && <p className="max-w-prose text-soft">{lead}</p>}</div>{action}</header>{children}</div>
export const Section = ({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) => <section className="grid min-w-0 gap-3 border-t border-line pt-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-bold">{title}</h2>{action}</div>{children}</section>
/** Name and value pairs. A longer text stands under its name on a phone, so it reads from the left. */
const long = (v: ReactNode) => (typeof v === 'string' ? v : isValidElement<{ children?: unknown }>(v) && typeof v.props.children === 'string' ? v.props.children : '').length > 80
export const Facts = ({ items }: { items: [ReactNode, ReactNode][] }) => <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">{items.map(([k, v], i) => <div key={i} className={long(v) ? 'grid gap-0.5 sm:contents' : 'flex justify-between gap-4 sm:contents'}><dt className="text-soft">{k}</dt><dd className={cn('min-w-0 break-words has-[>.whitespace-nowrap]:shrink-0 sm:text-left', !long(v) && 'text-right')}>{v}</dd></div>)}</dl>
