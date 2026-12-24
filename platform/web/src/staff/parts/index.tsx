// Pieces shared by the product, stock, store and service screens.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, volume } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { ShapeForm } from '../../ui/form.tsx'
import type { Picks, Shape, Shapes } from '../../ui/form.tsx'
import { Button, Dialog, Notice, Outcome, cn } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

export const text = (max = 200, optional = false): Shape => ({ t: 'text', min: 1, max, optional })
export const whole = (min = 0, optional = false, max = 10000000000): Shape => ({ t: 'int', min, max, optional })
export const one = (of: unknown[], optional = false): Shape => ({ t: 'one', of, optional })
export const ref = (optional = false): Shape => ({ t: 'id', optional })
export const list = (of: Shape): Shape => ({ t: 'list', of })
export const group = (of: Shapes): Shape => ({ t: 'obj', of })
export const dayOf = (optional = false): Shape => ({ t: 'day', optional })
export const timeOf = (optional = false): Shape => ({ t: 'time', optional })
export const yes: Shape = { t: 'bool' }
export const why: Shapes = { reason: text() }

/** 30000 µl reads as "30 ml". */
export { volume }
export const skuName = (k: Row) => [k.name, k.volume_ul ? volume(k.volume_ul) : '', k.kind && !['bottle', 'partner'].includes(k.kind) ? t('v.kind.' + k.kind) : ''].filter(Boolean).join(' ')
/** A name with the colour its scent has in the shop. The mark says which scent, never how it is doing, and the name always stands beside it. */
export const Dyed = ({ field = 'house', className, children }: { field?: string; className?: string; children: ReactNode }) => <span className={cn('inline-flex min-w-0 items-baseline gap-2', className)}><span aria-hidden data-field={field} className="no-print h-3.5 w-2 shrink-0 translate-y-0.5 rounded-xs bg-(--field) inset-ring inset-ring-ink/25" /><span className="min-w-0">{children}</span></span>
export const To = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="inline-flex min-h-6 items-center font-bold text-wine underline underline-offset-4">{children}</Link>
/** Page part links that keep the open part in the address, so Back works and a part can be shared. */
export const Parts = ({ base, on, items, label }: { base: string; on: string; items: { id: string; label: ReactNode; n?: number }[]; label: string }) => <nav aria-label={label} className="no-print flex flex-wrap gap-x-1 border-b border-line">{items.map(i => <Link key={i.id} href={i.id ? `${base}?part=${i.id}` : base} aria-current={on === i.id ? 'page' : undefined} className={cn('flex min-h-11 shrink-0 items-center gap-2 border-b-3 px-3 text-sm font-bold', on === i.id ? 'border-wine text-wine' : 'border-transparent text-soft hover:text-ink')}>{i.label}{!!i.n && <span className="rounded-sm bg-warn-wash px-1.5 text-xs text-warn">{num(i.n)}</span>}</Link>)}</nav>
export const partOf = (url: string) => new URLSearchParams(url.split('?')[1] ?? '').get('part') ?? ''

export interface ActProps { op: string; label: ReactNode; title?: string; shapes?: Shapes; fixed?: Row; initial?: Row; picks?: Picks; hints?: Record<string, ReactNode>; about?: ReactNode; warn?: ReactNode; look?: 'primary' | 'plain' | 'quiet' | 'danger'; size?: 'sm' | 'md'; submit?: string; /** Open straight away, for a link that asks for this job. */ start?: boolean; done?: (r: Row) => void; shape?: (v: Row) => Row; disabled?: boolean }
/** One command behind one button: what it changes, its fields, and a refusal that stays on screen. Hidden when the role cannot run it. */
export function Act({ op, label, title, shapes = {}, fixed = {}, initial, picks, hints, about, warn, look = 'plain', size, submit, start = false, done, shape, disabled }: ActProps) {
  useLang(); const me = useMe(), [open, set] = useState(start), [ended, setEnded] = useState<Row | null>(null), act = useDo(r => { if (r.pending) setEnded(r); else { set(false); done?.(r) } })
  if (!me.can.includes(op)) return null
  return <><Button look={look} size={size} disabled={disabled} onClick={() => { act.clear(); setEnded(null); set(true) }}>{label}</Button>
    <Dialog open={open} onClose={() => { set(false); if (ended) done?.(ended) }} title={title ?? label}>
      {ended ? <><Outcome of={{ error: null, result: ended }} /><Button className="justify-self-start" onClick={() => set(false)}>{t('close')}</Button></> : <>{about && <div className="text-sm">{about}</div>}{warn && <Notice tone="warn">{warn}</Notice>}<ShapeForm shapes={shapes} initial={initial} picks={picks} hints={hints} currency={me.currency} busy={act.busy} error={act.error} submit={submit ?? (typeof label === 'string' ? label : t('save'))} onSubmit={v => act.run(op, { ...fixed, ...(shape ? shape(v) : v) })} /></>}
    </Dialog></>
}
/** Choices for forms: variants, outlets, houses and scents of this seller. */
export function useChoices() {
  const c = useView('catalogue'), o = useView('organisation'), items: Row[] = c.data?.items ?? [], places: Row[] = o.data?.locations ?? []
  const sku = (...kinds: string[]) => items.filter(k => k.state === 'active' && (!kinds.length || kinds.includes(k.kind))).map(k => ({ value: k.id as string, label: `${skuName(k)} · ${k.code}` }))
  return {
    ready: !!c.data && !!o.data, items, places, tills: (o.data?.tills ?? []) as Row[], houses: (c.data?.houses ?? []) as Row[], scents: (c.data?.scents ?? []) as Row[], sku,
    location: places.map(l => ({ value: l.id as string, label: l.name as string })), house: ((c.data?.houses ?? []) as Row[]).map(h => ({ value: h.id as string, label: h.name as string })), scent: ((c.data?.scents ?? []) as Row[]).map(s => ({ value: s.id as string, label: s.name as string })),
    field: (id: string) => items.find(x => x.id === id)?.field as string | undefined,
    skuLabel: (id: string) => { const k = items.find(x => x.id === id); return k ? skuName(k) : id }, place: (id: string) => id === '*' ? t('everywhere') : places.find(l => l.id === id)?.name ?? id, zone: (id: string) => places.find(l => l.id === id)?.tz as string | undefined,
    reload: () => { c.reload(); o.reload() }
  }
}
/** The outlet a person works in. The last choice is kept on this device, since most people stay in one place all day. */
export function usePlace(places: { value: string }[]) {
  const key = 'rona.place', [place, set] = useState(() => localStorage.getItem(key) ?? ''), here = places.find(l => l.value === place)?.value ?? (places.length === 1 ? places[0].value : '')
  return [here, (v: string) => { set(v); localStorage.setItem(key, v) }] as const
}
/** A labelled figure. `hot` marks one that needs attention. */
export const Figures = ({ items }: { items: [string, ReactNode, boolean?][] }) => <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">{items.map(([k, v, hot]) => <div key={k} className="grid content-start gap-1 bg-surface p-3"><dt className="text-sm text-soft">{k}</dt><dd className={cn('text-xl font-bold tabular-nums', hot && 'text-wine')}>{v}</dd></div>)}</dl>
export const Row2 = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2">{children}</div>
