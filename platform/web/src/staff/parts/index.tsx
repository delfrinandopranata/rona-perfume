// Pieces shared by the product, stock, store and service screens.
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useLong, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, parseMoney, volume } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import { watchDraft } from '../../lib/unsure.ts'
import { ShapeForm } from '../../ui/form.tsx'
import type { Picks, Shape, Shapes } from '../../ui/form.tsx'
import { Button, Dialog, Field, Input, More, Notice, Outcome, Ready, Select, cn } from '../../ui/index.tsx'
import { holds, may, useMe } from '../me.ts'

export const text = (max = 200, optional = false): Shape => ({ t: 'text', min: 1, max, optional })
export const whole = (min = 0, optional = false, max = 10000000000): Shape => ({ t: 'int', min, max, optional })
export const one = (of: unknown[], optional = false): Shape => ({ t: 'one', of, optional })
export const ref = (optional = false): Shape => ({ t: 'id', optional })
export const list = (of: Shape): Shape => ({ t: 'list', of })
export const group = (of: Shapes): Shape => ({ t: 'obj', of })
export const dayOf = (optional = false): Shape => ({ t: 'day', optional })
export const timeOf = (optional = false): Shape => ({ t: 'time', optional })
export const yes: Shape = { t: 'bool' }
/** A pickup code is ten characters long. Typing the last one hands the order over. */
export const wholeCode = (v: Row) => /^\S{10}$/.test(String(v.code ?? '').trim())
export const why: Shapes = { reason: text() }

/** 30000 µl reads as "30 ml". */
export { volume }
/** The channels of a market, by the names people use. */
export const channelIds = (market: string) => ['web', 'pos', 'trade', ...(market === 'ID' ? ['shopee-id', 'lazada-id', 'tokopedia-id', 'tiktok-id', 'blibli-id'] : ['shopee-my', 'lazada-my', 'tiktok-my'])]
export const channelPicks = (market: string) => [{ value: '*', label: t('everywhere') }, ...channelIds(market).map(c => ({ value: c, label: channel(c) }))]
export const channel = (c: string) => c === '*' ? t('everywhere') : ['web', 'pos', 'trade'].includes(c) ? t('channel.' + c) : ({ shopee: 'Shopee', lazada: 'Lazada', tokopedia: 'Tokopedia', tiktok: 'TikTok Shop', blibli: 'Blibli' })[c.split('-')[0]] ?? c
export const skuName = (k: Row) => [k.name, k.volume_ul ? volume(k.volume_ul) : '', k.kind && !['bottle', 'partner'].includes(k.kind) ? t('v.kind.' + k.kind) : ''].filter(Boolean).join(' ')
/** A name with the colour its scent has in the shop. The mark says which scent, never how it is doing, and the name always stands beside it. */
export const Dyed = ({ field = 'house', className, children }: { field?: string; className?: string; children: ReactNode }) => <span className={cn('inline-flex min-w-0 items-baseline gap-2', className)}><span aria-hidden data-field={field} className="no-print h-3.5 w-2 shrink-0 translate-y-0.5 rounded-xs bg-(--field) inset-ring inset-ring-ink/25" /><span className="min-w-0">{children}</span></span>
export const To = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="-my-2.5 inline-flex min-h-11 min-w-11 items-center py-2.5 font-bold text-wine underline underline-offset-4">{children}</Link>
/** What a page says while the company has none of what it works with yet: who brings it in, and the way there for those who take part in the first steps. */
export const Begin = ({ step }: { step: 'place' | 'goods' | 'vials' | 'till' }) => <span className="grid justify-items-center gap-1 text-center"><span>{t('begin.' + step)}</span>{holds(useMe(), ['owner', 'admin', 'manager', 'finance', 'safety', 'buyer', 'marketing', 'studio']) && <To href="/staff/setup">{t('nav.setup')}</To>}</span>
/** Page part links that keep the open part in the address, so Back works and a part can be shared. */
/** One part alone leaves nothing to choose, so it gets no tab. */
export function Parts({ base, on, items, label, ready = true }: { /** False while the page still loads what decides its parts. */ ready?: boolean; base: string; on: string; items: { id: string; label: ReactNode; n?: number }[]; label: string }) {
  // An old link, or one to a part this person's role does not open, shows the first part instead of an empty page.
  const lost = ready && items.length > 0 && !items.some(i => i.id === on), first = items[0]?.id
  useEffect(() => { if (lost) go(first ? `${base}?part=${first}` : base, true) }, [lost, first, base])
  return items.length < 2 && (items[0]?.id ?? '') === on ? null : <nav aria-label={label} className="no-print flex flex-wrap gap-x-1 border-b border-line">{items.map(i => <Link key={i.id} href={i.id ? `${base}?part=${i.id}` : base} aria-current={on === i.id ? 'page' : undefined} className={cn('flex min-h-11 shrink-0 items-center gap-2 border-b-3 px-3 text-sm font-bold', on === i.id ? 'border-wine text-wine' : 'border-transparent text-soft hover:text-ink')}>{i.label}{!!i.n && <span className="rounded-sm bg-warn-wash px-1.5 text-xs text-warn">{num(i.n)}</span>}</Link>)}</nav>
}
export const partOf = (url: string) => new URLSearchParams(url.split('?')[1] ?? '').get('part') ?? ''

/** Choices for a field that can name far more than a list holds: the newest at first, then whatever is searched for. What was found stays on offer, so a choice made earlier never disappears behind a new search. */
export function useFound(view: string, q: Record<string, string>, words: { label: string; none: string }, keep: (r: Row) => boolean, name: (r: Row) => string) {
  const [typed, type] = useState(''), [ask, setAsk] = useState(''), d = useView(view, { ...q, q: ask }), all = useRef(new Map<string, { value: string; label: string }>())
  useEffect(() => { const h = setTimeout(() => setAsk(typed.trim()), 300); return () => clearTimeout(h) }, [typed])
  const now = ((d.data?.items ?? []) as Row[]).filter(keep).map(r => ({ value: r.id as string, label: name(r) })), ids = new Set(now.map(o => o.value)); for (const o of now) all.current.set(o.value, o)
  return { options: [...now, ...[...all.current.values()].filter(o => !ids.has(o.value))], find: <><Field label={words.label}><Input type="search" autoComplete="off" value={typed} onChange={e => type(e.target.value)} /></Field><p role="status" className="text-sm text-soft empty:hidden">{ask && d.data ? !now.length ? words.none : t(d.data.more ? 'find.many' : 'find.found', { n: num(now.length) }) : ''}</p></> }
}
/** Payouts and bank lines that are done go on beyond the newest ones a page brings along. A number or an amount finds any of them, and older ones load on request. */
export function Past({ kind, done, more, at, rows, children }: { kind: 'bank' | 'statement'; done?: boolean; /** There are older ones than these rows. */ more: boolean; /** When the page last loaded, so what was found is asked for again after a change. */ at: number; rows: Row[]; children: (rows: Row[], whole: boolean) => ReactNode }) {
  const me = useMe(), [typed, type] = useState(''), [ask, setAsk] = useState(''), [older, all] = useState(false)
  useEffect(() => { const h = setTimeout(() => setAsk(typed.trim()), 300); return () => clearTimeout(h) }, [typed])
  const sum = parseMoney(ask, me.currency), q = { kind, ...(done ? { done: '1' } : {}), ...(ask ? { q: ask } : {}), ...(ask && sum !== null ? { amount: Math.abs(sum) } : {}) }
  return <div className="grid min-w-0 gap-4"><Field label={t('past.find')} className="max-w-sm"><Input type="search" autoComplete="off" value={typed} onChange={e => type(e.target.value)} /></Field>{ask || older ? <Hits key={at} q={q}>{r => children(r, true)}</Hits> : <>{children(rows, false)}{more && <Button look="plain" size="sm" className="justify-self-start" onClick={() => all(true)}>{t('more.go')}</Button>}</>}</div>
}
function Hits({ q, children }: { q: Record<string, string | number>; children: (rows: Row[]) => ReactNode }) {
  const d = useLong('payouts_past', q); return <Ready of={d} empty={x => !x.items.length && t('past.none')}>{x => <>{children(x.items as Row[])}<More of={d} /></>}</Ready>
}
/** Any lot by its number, product or barcode, for a form that asks for one. */
export const useLots = (keep: (l: Row) => boolean = () => true) => useFound('lots', {}, { label: t('lot.find'), none: t('lot.nofind') }, keep, l => `${l.code} · ${l.name}`)
export interface ActProps { op: string; label: ReactNode; title?: string; shapes?: Shapes; fixed?: Row; initial?: Row; picks?: Picks; hints?: Record<string, ReactNode>; about?: ReactNode; warn?: ReactNode; look?: 'primary' | 'plain' | 'quiet' | 'danger'; size?: 'sm' | 'md'; submit?: string; /** Open straight away, for a link that asks for this job. */ start?: boolean; /** The usual answer as one button above the form. */ quick?: { label: string; values: Row }; /** Keeps the typed answers under this name until they are saved or the dialog is closed, also through a reload. */ keep?: string; /** Sends the form once this holds. */ full?: (v: Row) => boolean; zone?: (v: Row) => string | undefined; more?: string[]; /** The store it acts in, when the server finds that out from the record. Taken from `fixed` otherwise. */ where?: string; done?: (r: Row) => void; shape?: (v: Row) => Row; disabled?: boolean; /** Runs when the form opens, for choices worth reading only then. */ opened?: () => void; /** Another way to fill the form in, such as a camera. What it hands over is sent at once and stays in the form if that fails. */ extra?: (fill: (v: Row) => void) => ReactNode }
/** One command behind one button: what it changes, its fields, and a refusal that stays on screen. Hidden when the role cannot run it. */
/** These warn about a detail but stop or remove nothing, so their last button is not red. */
const mild = /^(rma\.close|order\.collect|alias\.resolve)$/
export function Act({ op, label, title, shapes = {}, fixed = {}, initial, picks, hints, about, warn, look = 'plain', size, submit, start = false, quick, keep, full, zone, more, where, done, shape, disabled, opened, extra }: ActProps) {
  useLang(); const me = useMe(), store = keep && 'rona.draft.' + keep, [was] = useState<Row | undefined>(() => { try { return store ? JSON.parse(sessionStorage.getItem(store) ?? 'null') ?? undefined : undefined } catch { return undefined } }), [open, set] = useState(start || !!was), first = useRef(was), [ended, setEnded] = useState<Row | null>(null), [turn, next] = useState(0), forget = () => { first.current = undefined; if (store) sessionStorage.removeItem(store) }, act = useDo(r => { forget(); if (r.pending) setEnded(r); else { set(false); done?.(r) } }, store ? { store } : undefined)
  // Leaving the page ends the job. Only a reload brings the answers back.
  useEffect(() => { if (!store) return; const stop = watchDraft(store, () => { first.current = undefined; set(false) }); return () => { stop(); sessionStorage.removeItem(store) } }, [store])
  if (!may(me, op, where ?? fixed.location ?? fixed.from)) return null
  // A form offers only the stores this person's role reaches, and fills in the store when there is one.
  const mine = picks?.location?.filter(l => may(me, op, l.value)), given = mine?.length === 1 && shapes.location && !shapes.location.optional ? { location: mine[0].value } : undefined
  return <><Button look={look} size={size} disabled={disabled} onClick={() => { act.clear(); setEnded(null); set(true); opened?.() }}>{label}</Button>
    <Dialog open={open} onClose={() => { set(false); forget(); if (ended) done?.(ended) }} title={title ?? label}>
      {ended ? <><Outcome of={{ error: null, result: ended }} /><Button className="justify-self-start" onClick={() => set(false)}>{t('close')}</Button></> : <>{about && <div className="text-sm">{about}</div>}{warn && <Notice tone="warn">{warn}</Notice>}{quick && <Button data-quick size="wide" busy={act.busy} onClick={() => act.run(op, { ...fixed, ...quick.values })}>{quick.label}</Button>}{extra?.(v => { first.current = v; if (store) sessionStorage.setItem(store, JSON.stringify(v)); next(n => n + 1); act.run(op, { ...fixed, ...v }) })}<ShapeForm key={turn} full={full} zone={zone} more={more} look={quick ? 'plain' : warn && !mild.test(op) ? 'danger' : 'primary'} shapes={shapes} initial={first.current ? { ...initial, ...first.current } : initial} onEdit={store ? v => sessionStorage.setItem(store, JSON.stringify(v)) : undefined} given={given} picks={mine ? { ...picks, location: mine } : picks} hints={hints} currency={me.currency} busy={act.busy} error={act.error} submit={submit ?? (typeof label === 'string' ? label : t('save'))} onSubmit={v => act.run(op, { ...fixed, ...(shape ? shape(v) : v) })} /></>}
    </Dialog></>
}
/** Names the steps on this page that belong to someone who works for the whole company, for a person whose role covers them in some stores only. */
export function Company({ ops }: { ops: Record<string, string> }) {
  useLang(); const me = useMe(), kept = [...new Set(Object.entries(ops).filter(([op]) => me.company.includes(op)).map(([, label]) => t(label)))]
  return kept.length ? <Notice>{t('co.what', { steps: kept.join(', ') })}</Notice> : null
}
/** Choices for forms: variants, outlets, houses and scents of this seller. */
export function useChoices() {
  const c = useView('catalogue'), o = useView('organisation'), items: Row[] = c.data?.items ?? [], places: Row[] = o.data?.locations ?? []
  const sku = (...kinds: string[]) => items.filter(k => k.state === 'active' && (!kinds.length || kinds.includes(k.kind))).map(k => ({ value: k.id as string, label: `${skuName(k)} · ${k.code}` }))
  return {
    /** What a product may be: classes that have a tax rule. Before the first rule, those in use. */
    taxed: (c.data?.taxed?.length ? c.data.taxed : [...new Set(items.map(k => k.tax_class))].filter(Boolean).sort()) as string[],
    /** The classes products have, also those that still need a rule. */
    classes: [...new Set(items.map(k => k.tax_class as string).filter(Boolean))].sort(),
    ready: !!c.data && !!o.data, items, places, tills: (o.data?.tills ?? []) as Row[], houses: (c.data?.houses ?? []) as Row[], scents: (c.data?.scents ?? []) as Row[], sku,
    /** What can be bought. A gift set is packed here from its parts. */
    goods: sku('bottle', 'partner', 'vial', 'tester', 'refill', 'packaging'),
    /** Where stock at one place may go: a store only takes from the places it lists as its source. */
    targets: (from: string) => places.filter(l => l.id !== from && l.state === 'active' && (l.kind !== 'store' || String(l.sources ?? '').split(',').includes(from))).map(l => ({ value: l.id as string, label: l.name as string })),
    /** Every place, also one that closed, for lists that look back. */
    sites: places.map(l => ({ value: l.id as string, label: l.name as string })),
    location: places.filter(l => l.state === 'active').map(l => ({ value: l.id as string, label: l.name as string })), house: ((c.data?.houses ?? []) as Row[]).map(h => ({ value: h.id as string, label: h.name as string })), scent: ((c.data?.scents ?? []) as Row[]).map(s => ({ value: s.id as string, label: s.name as string })),
    field: (id: string) => items.find(x => x.id === id)?.field as string | undefined,
    // Until the names are here a dot stands in. An internal number tells nobody anything and is wide enough to push a table off the screen.
    skuLabel: (id: string) => { const k = items.find(x => x.id === id); return k ? skuName(k) : c.data ? id : '…' }, place: (id: string) => id === '*' ? t('everywhere') : places.find(l => l.id === id)?.name ?? (o.data ? id : '…'), zone: (id: string) => places.find(l => l.id === id)?.tz as string | undefined,
    reload: () => { c.reload(); o.reload() }
  }
}
/** A short choice as buttons: one tap, and every answer in view. */
export function Chips({ label, hint, of, value, onChange, name }: { label: ReactNode; hint?: ReactNode; of: { value: string; label: ReactNode }[]; value: string; onChange: (v: string) => void; name: string }) {
  return <fieldset className="grid min-w-0 gap-1.5"><legend className="pb-1.5 text-sm font-bold">{label}</legend><div className="flex flex-wrap gap-2">{of.map(o => <label key={o.value} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-edge bg-surface px-3 text-center text-sm font-bold hover:bg-wash has-checked:border-wine has-checked:bg-wine has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"><input type="radio" name={name} value={o.value} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />{o.label}</label>)}</div>{hint && <p className="text-sm text-soft">{hint}</p>}</fieldset>
}
/** Where the work happens: every place in view while there are few, a list once there are many. */
export const Places = ({ of, value, onChange }: { of: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) => of.length > 6 ? <Field label={t('f.location')} className="max-w-sm"><Select value={value} onChange={e => onChange(e.target.value)}><option value="">{t('choose')}</option>{of.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field> : <Chips name="place" label={t('f.location')} of={[...of].sort((a, b) => a.label.localeCompare(b.label))} value={value} onChange={onChange} />
/** Typed entries that survive a reload in this tab. `kept` is true while entries from before the page was loaded are on screen. They are cleared here when a change whose answer got lost turns out to be saved. */
export function useDraft<T extends object>(key: string, blank: T, begun: (v: T) => boolean) {
  const [v, put] = useState<T>(() => { try { return { ...blank, ...JSON.parse(sessionStorage.getItem(key) ?? '{}') } } catch { return blank } }), [kept, keep] = useState(() => begun(v)), [turn, next] = useState(0), some = begun(v)
  const clear = () => { sessionStorage.removeItem(key); keep(false); put(blank); next(n => n + 1) }, end = useRef(clear); end.current = clear
  useEffect(() => { if (some) sessionStorage.setItem(key, JSON.stringify(v)); else { sessionStorage.removeItem(key); keep(false) } }, [v, some, key])
  useEffect(() => watchDraft(key, () => end.current()), [key])
  return { v, set: put, clear, turn, draft: { store: key }, note: kept && some ? <Notice action={<Button look="plain" size="sm" onClick={clear}>{t('kept.clear')}</Button>}>{t('kept.draft')}</Notice> : null }
}
/** The outlet a person works in. The last choice is kept on this device, since most people stay in one place all day. */
export function usePlace(places: { value: string }[]) {
  const key = 'rona.place', [place, set] = useState(() => localStorage.getItem(key) ?? ''), here = places.find(l => l.value === place)?.value ?? (places.length === 1 ? places[0].value : '')
  return [here, (v: string) => { set(v); localStorage.setItem(key, v) }] as const
}
/** A labelled figure. `hot` marks one that needs attention. */
export const Figures = ({ items }: { items: [string, ReactNode, boolean?][] }) => <dl className={cn('flex flex-wrap gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid', items.length > 4 ? 'sm:grid-cols-4' : 'sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none')}>{items.map(([k, v, hot]) => <div key={k} className="grid grow basis-34 content-start gap-1 bg-surface p-3"><dt className="text-sm text-soft">{k}</dt><dd className={cn('text-xl font-bold tabular-nums', hot && 'text-wine')}>{v}</dd></div>)}</dl>
export const Row2 = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2 empty:hidden">{children}</div>
