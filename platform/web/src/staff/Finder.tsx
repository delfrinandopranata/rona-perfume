// One box that finds a screen, an order or a product. Screens match at once. The server is asked only after a pause in typing.
import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { staff } from '../lib/api.ts'
import type { Row } from '../lib/api.ts'
import { has, t, useLang } from '../lib/lang.ts'
import { Link, go } from '../lib/router.tsx'
import { Dialog, Input, Notice, cn } from '../ui/index.tsx'
import { holds, useMe } from './me.ts'
import { skuName } from './parts/index.tsx'
import { groups, routes } from './registry.ts'

interface Hit { href: string; label: string; note: string }
interface Found { orders: Hit[]; products: Hit[]; failed: boolean }
const PAUSE = 400, nothing: Found = { orders: [], products: [], failed: false }
export const chord = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'
/** Every word typed must start a word of the name, so "stock c" finds "Stock counts". */
const fits = (text: string, q: string) => { const words = text.toLowerCase().split(/[^\p{L}\p{N}]+/u); return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => words.some(x => x.startsWith(w))) }

export function Finder({ open, onClose }: { open: boolean; onClose: () => void }) { useLang(); return <Dialog open={open} onClose={onClose} title={t('fi.title')}><Box onClose={onClose} /></Dialog> }
function Box({ onClose }: { onClose: () => void }) {
  const me = useMe(), id = useId(), [q, setQ] = useState(''), [on, setOn] = useState(0), [last, setLast] = useState({ key: '', found: nothing }), seen = useRef(new Map<string, Found>()), list = useRef<HTMLDivElement>(null)
  const may = (path: string) => { const r = routes.find(x => x.path === path); return !!r && holds(me, r.roles, r.wide) }, text = q.trim()
  // Order numbers carry digits, so a plain word never searches the orders.
  const orders = text.length >= 3 && /\d/.test(text) && may('/staff/orders'), products = text.length >= 2 && may('/staff/variants/:id')
  // Worked out while drawing, so the box never says that nothing matches before the server has been asked.
  const key = text.toLowerCase(), answer = !(orders || products) ? nothing : seen.current.get(key) ?? (last.key === key ? last.found : undefined), found = answer ?? nothing, busy = !answer
  useEffect(() => {
    setOn(0); setLast({ key: '', found: nothing }); if (seen.current.has(key) || !(orders || products)) return
    let live = true
    const h = setTimeout(async () => {
      const [o, p] = await Promise.allSettled([orders ? staff.view('orders', { q: text }) : { items: [] }, products ? staff.view('catalogue', { q: text }) : { items: [] }]); if (!live) return
      const items = (r: PromiseSettledResult<any>) => r.status === 'fulfilled' ? (r.value.items as Row[]).slice(0, 6) : []
      const next = { orders: items(o).map(r => ({ href: '/staff/orders/' + r.id, label: r.number, note: `${r.store} · ${has('state.' + r.state) ? t('state.' + r.state) : r.state}` })), products: items(p).map(r => ({ href: '/staff/variants/' + r.id, label: skuName(r), note: `${r.house} · ${r.code}` })), failed: o.status === 'rejected' || p.status === 'rejected' }
      if (!next.failed) seen.current.set(key, next)
      setLast({ key, found: next })
    }, PAUSE)
    return () => { live = false; clearTimeout(h) }
  }, [key, text, orders, products])
  const pages: Hit[] = [...groups.flatMap(g => routes.filter(r => r.nav?.group === g && holds(me, r.roles, r.wide)).sort((a, b) => (a.nav!.order ?? 50) - (b.nav!.order ?? 50)).map(r => ({ href: r.path, label: t(r.nav!.label), note: t('group.' + g) }))),
    ...(text ? me.kinds.map(k => ({ href: '/staff/records/' + k.kind, label: has('kind.' + k.kind) ? t('kind.' + k.kind) : k.title, note: t('nav.records') })) : [])].filter(p => fits(p.label + ' ' + p.note, text))
  // Pages stand first, so an answer from the server never moves the line that Enter would open.
  const parts: [string, Hit[]][] = ([['fi.pages', text ? pages.slice(0, 8) : pages], ['fi.orders', found.orders], ['fi.products', found.products]] as [string, Hit[]][]).filter(([, h]) => h.length), hits = parts.flatMap(([, h]) => h), at = Math.min(on, hits.length - 1)
  const move = (n: number) => { if (!hits.length) return; const to = (at + n + hits.length) % hits.length; setOn(to); list.current?.querySelectorAll('[role=option]')[to]?.scrollIntoView({ block: 'nearest' }) }
  const pick = (h: Hit) => { onClose(); go(h.href) }
  return <div className="grid gap-3">
    <Input autoFocus type="search" role="combobox" autoComplete="off" spellCheck={false} aria-label={t('fi.title')} aria-describedby={id + 'h'} aria-expanded={hits.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={hits.length ? id + at : undefined} value={q} onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1) } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (hits[at] && !(busy && !hits.length)) pick(hits[at]) } }} />
    <p id={id + 'h'} className="text-sm text-soft">{t('fi.hint')}</p>
    {found.failed && <Notice tone="warn">{t('fi.failed')}</Notice>}
    <p role="status" className={cn('text-sm text-soft', !busy && hits.length > 0 && 'sr-only')}>{busy ? t('fi.busy') : hits.length ? t('fi.n', { n: hits.length }) : found.failed ? '' : t('fi.none', { q: text })}</p>
    <div id={id} ref={list} role="listbox" aria-label={t('fi.title')} className="grid max-h-[55dvh] min-h-64 content-start gap-3 overflow-y-auto">{parts.map(([name, list]) => <div key={name} role="group" aria-label={t(name)}><p aria-hidden className="px-3 pb-1 text-xs font-bold text-soft">{t(name)}</p>{list.map(h => { const n = hits.indexOf(h); return <Link key={h.href} id={id + n} role="option" aria-selected={n === at} tabIndex={-1} href={h.href} onClick={onClose} onMouseMove={() => n !== at && setOn(n)} className={cn('flex min-h-11 flex-wrap items-center justify-between gap-x-4 rounded-md px-3 py-1.5', n === at && 'bg-wine text-paper')}><span className="font-bold">{h.label}</span><span className={cn('text-sm', n === at ? 'text-paper' : 'text-soft')}>{h.note}</span></Link> })}</div>)}</div>
  </div>
}
/** The way in from the desktop menu. */
export const FindButton = ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick} aria-keyshortcuts="Control+K Meta+K" className="flex min-h-11 w-full items-center gap-2 rounded-md border border-edge bg-surface px-3 text-left text-sm text-soft hover:bg-wash"><Search className="size-4 shrink-0" aria-hidden /><span className="flex-1">{t('fi.go')}</span><kbd className="font-sans text-xs" aria-hidden>{chord}</kbd></button>
