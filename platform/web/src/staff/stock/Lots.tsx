import { useEffect, useState } from 'react'
import { useLong, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept, useUrl } from '../../lib/router.tsx'
import { useMe } from '../me.ts'
import { Together } from './Together.tsx'
import { Badge, Field, Input, More, Page, Ready, Select, State, Table } from '../../ui/index.tsx'
import { Chips, Dyed, Figures, To, useChoices, volume } from '../parts/index.tsx'

const shown = ['available', 'reserved', 'picked', 'transit', 'quarantine', 'damaged', 'tester', 'recall', 'exception']
export const count = (l: Row, place = '', ...buckets: string[]) => (l.stock as Row[]).filter(s => (!place || s.location === place) && (!buckets.length || buckets.includes(s.bucket))).reduce((a, s) => a + s.qty, 0)
export const bucketsOf = (l: Row, place = '') => shown.map(b => [b, count(l, place, b)] as const).filter(([, n]) => n)
/** Tills, shops and carriers take no lot that ends within 30 days. The server decides; this only says so before somebody tries. */
export const tooLate = (l: Row) => !!l.expiry && l.expiry <= Date.now() + 30 * 86400000
export default function Lots() {
  useLang(); const me = useMe(), url = useUrl(), [q, setQ] = useKept('q', ''), [ask, setAsk] = useState(q.trim()), [place, setPlace] = useKept('place', ''), [state, setState] = useKept('state', () => new URLSearchParams(url.split('?')[1] ?? '').get('state') ?? ''), d = useLong('lots', { q: ask, at: place, state }, 120), sums = useView('lotsums', { at: place }), pick = useChoices(), [seen, setSeen] = useState<Row | null>(null)
  // The server searches every lot, by lot, name, SKU or product barcode, and chooses by store and state. The old list stays until the answer is here.
  useEffect(() => { const h = setTimeout(() => setAsk(q.trim()), 250); return () => clearTimeout(h) }, [q]); useEffect(() => { if (d.data) setSeen(d.data) }, [d.data])
  const decides = ['lot.release', 'lot.reject'].some(op => me.can.includes(op)), soon = Date.now() + 90 * 86400000, sum = (...of: string[]) => ((sums.data?.stock ?? []) as Row[]).filter(r => of.includes(r.bucket)).reduce((a, r) => a + r.qty, 0), said = (n: number) => sums.data ? num(n) : '–', lots = new Map(((sums.data?.states ?? []) as Row[]).map(r => [r.state as string, r.n as number])), ready = ((sums.data?.stock ?? []) as Row[]).find(r => r.released && r.bucket === 'available')?.qty ?? 0, stuck = ((sums.data?.stock ?? []) as Row[]).find(r => !r.released && r.bucket === 'available')?.qty ?? 0
  return <Page title={t('nav.lots')} lead={t('lot.lead')}><Together done={d.reload} /><Ready of={{ ...d, data: d.data ?? seen }}>{x => { const rows = [...x.items as Row[]], states = ['quarantine', 'held', 'released', 'recalled', 'rejected'].map(s => ({ s, n: lots.get(s) ?? 0 })).filter(o => o.n || o.s === state), near = (sums.data?.soon ?? 0) as number, mixed = new Set(rows.map(l => l.ownership)).size > 1
    // For the people who release lots, the ones that wait for them come first.
    if (decides && state !== 'soon') rows.sort((a, b) => Number(waits(b)) - Number(waits(a)))
    return <>
    <Figures items={[[t('bucket.available'), said(ready)], [t('bucket.reserved'), said(sum('reserved', 'picked'))], [t('lot.blocked'), said(stuck + sum('quarantine', 'damaged', 'recall', 'exception')), sum('recall', 'exception') > 0], [t('bucket.transit'), said(sum('transit'))]]} />{stuck + sum('quarantine', 'damaged', 'recall', 'exception') > 0 && me.grants.some(g => ['buyer', 'manager', 'owner', 'warehouse', 'finance'].includes(g.role)) && <p className="text-sm"><To href="/staff/transfers?part=aside">{t('hd.open')}</To></p>}
    <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><Field label={t('search')}><Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('lot.search')} /></Field><Field label={t('f.location')}><Select value={place} onChange={e => setPlace(e.target.value)}><option value="">{t('all')}</option>{pick.location.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field></div>
    {(states.length > 1 || near > 0 || state === 'soon') && <Chips name="state" label="Status" value={state} onChange={setState} of={[{ value: '', label: `${t('all')} ${num([...lots.values()].reduce((a, n) => a + n, 0))}` }, ...(near || state === 'soon' ? [{ value: 'soon', label: `${t('lot.soon')} ${num(near)}` }] : []), ...states.map(o => ({ value: o.s, label: `${t('state.' + o.s)} ${num(o.n)}` }))]} />}
    {rows.length ? <Table whole caption={t('nav.lots')} rows={rows} id={r => r.id} cols={[{ at: 'note', head: t('f.lot'), cell: r => <span className="whitespace-nowrap"><To href={'/staff/lots/' + r.id}>{r.code}</To></span> }, { at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name} {volume(r.volume_ul)}</Dyed> }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'fact', head: t('bucket.available'), num: true, cell: r => { const n = sells(r) ? count(r, place, 'available') : 0; return n ? <b>{num(n)}</b> : '–' } }, { at: 'note', head: t('lot.others'), cell: r => { const rest = bucketsOf(r, place).filter(([b]) => b !== 'available' || !sells(r)); return rest.length ? <span className="text-ink">{rest.map(([b, n], i) => <span key={b} className={['recall', 'exception'].includes(b) ? 'font-bold text-bad' : ''}>{i > 0 && ', '}{num(n)} {t(b === 'available' && tooLate(r) ? 'bucket.late' : 'bucket.' + b).toLowerCase()}</span>)}</span> : count(r, place) ? '–' : t('lot.none') } }, ...(mixed ? [{ at: 'off' as const, head: t('f.ownership'), cell: (r: Row) => t('v.ownership.' + r.ownership) }] : []), { at: 'fact', head: t('f.expiry'), cell: r => <span className="whitespace-nowrap">{r.expiry && count(r, place) > 0 && r.expiry < soon ? <Badge tone={tooLate(r) ? 'bad' : 'warn'}>{date(r.expiry)}</Badge> : date(r.expiry)}</span> }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{t(ask || place || state ? 'lot.nohit' : 'none')}</p>}</> }}</Ready><More of={d} /></Page>
}
const waits = (l: Row) => ['quarantine', 'held'].includes(l.state)
const sells = (l: Row) => l.state === 'released' && !tooLate(l)
