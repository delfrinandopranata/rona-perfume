import { useEffect, useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { useMe } from '../me.ts'
import { Badge, Field, Input, Page, Ready, Select, State, Table } from '../../ui/index.tsx'
import { Chips, Dyed, Figures, To, useChoices, volume } from '../parts/index.tsx'

const shown = ['available', 'reserved', 'picked', 'transit', 'quarantine', 'damaged', 'tester', 'recall', 'exception']
export const count = (l: Row, place = '', ...buckets: string[]) => (l.stock as Row[]).filter(s => (!place || s.location === place) && (!buckets.length || buckets.includes(s.bucket))).reduce((a, s) => a + s.qty, 0)
export const bucketsOf = (l: Row, place = '') => shown.map(b => [b, count(l, place, b)] as const).filter(([, n]) => n)
export default function Lots() {
  useLang(); const me = useMe(), url = useUrl(), [q, setQ] = useState(''), [ask, setAsk] = useState(''), d = useView('lots', { q: ask }, 120), pick = useChoices(), [seen, setSeen] = useState<Row | null>(null), [place, setPlace] = useState(''), [state, setState] = useState(() => new URLSearchParams(url.split('?')[1] ?? '').get('state') ?? '')
  // The server searches every lot, by lot, name, SKU or product barcode. The old list stays until the answer is here.
  useEffect(() => { const h = setTimeout(() => setAsk(q.trim()), 250); return () => clearTimeout(h) }, [q]); useEffect(() => { if (d.data) setSeen(d.data) }, [d.data])
  const hit = (l: Row) => (!state || l.state === state) && (!place || count(l, place) > 0), decides = ['lot.release', 'lot.reject'].some(op => me.can.includes(op)), soon = Date.now() + 90 * 86400000
  return <Page title={t('nav.lots')} lead={t('lot.lead')}><Ready of={{ ...d, data: d.data ?? seen }}>{x => { const all = x.items as Row[], here = all.filter(l => !place || count(l, place) > 0), rows = all.filter(hit), live = all.filter(l => l.state === 'released'), states = ['quarantine', 'held', 'released', 'recalled', 'rejected'].map(s => ({ s, n: here.filter(l => l.state === s).length })).filter(o => o.n || o.s === state), mixed = new Set(rows.map(l => l.ownership)).size > 1
    // For the people who release lots, the ones that wait for them come first.
    if (decides) rows.sort((a, b) => Number(waits(b)) - Number(waits(a)))
    return <>
    <Figures items={[[t('bucket.available'), num(live.reduce((a, l) => a + count(l, place, 'available'), 0))], [t('bucket.reserved'), num(all.reduce((a, l) => a + count(l, place, 'reserved', 'picked'), 0))], [t('lot.blocked'), num(all.reduce((a, l) => a + count(l, place, 'quarantine', 'damaged', 'recall', 'exception'), 0)), all.some(l => count(l, place, 'recall', 'exception') > 0)], [t('bucket.transit'), num(all.reduce((a, l) => a + count(l, place, 'transit'), 0))]]} />
    <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><Field label={t('search')}><Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('lot.search')} /></Field><Field label={t('f.location')}><Select value={place} onChange={e => setPlace(e.target.value)}><option value="">{t('all')}</option>{pick.location.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field></div>
    {states.length > 1 && <Chips name="state" label="Status" value={state} onChange={setState} of={[{ value: '', label: `${t('all')} ${num(here.length)}` }, ...states.map(o => ({ value: o.s, label: `${t('state.' + o.s)} ${num(o.n)}` }))]} />}
    {rows.length ? <Table caption={t('nav.lots')} rows={rows} id={r => r.id} cols={[{ at: 'note', head: t('f.lot'), cell: r => <span className="whitespace-nowrap"><To href={'/staff/lots/' + r.id}>{r.code}</To></span> }, { at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name} {volume(r.volume_ul)}</Dyed> }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'fact', head: t('bucket.available'), num: true, cell: r => { const n = r.state === 'released' ? count(r, place, 'available') : 0; return n ? <b>{num(n)}</b> : '–' } }, { at: 'note', head: t('lot.others'), cell: r => { const rest = bucketsOf(r, place).filter(([b]) => b !== 'available' || r.state !== 'released'); return rest.length ? <span className="text-ink">{rest.map(([b, n], i) => <span key={b} className={['recall', 'exception'].includes(b) ? 'font-bold text-bad' : ''}>{i > 0 && ', '}{num(n)} {t('bucket.' + b).toLowerCase()}</span>)}</span> : count(r, place) ? '–' : t('lot.none') } }, ...(mixed ? [{ at: 'off' as const, head: t('f.ownership'), cell: (r: Row) => t('v.ownership.' + r.ownership) }] : []), { at: 'fact', head: t('f.expiry'), cell: r => <span className="whitespace-nowrap">{r.expiry && count(r, place) > 0 && r.expiry < soon ? <Badge tone={r.expiry < Date.now() + 30 * 86400000 ? 'bad' : 'warn'}>{date(r.expiry)}</Badge> : date(r.expiry)}</span> }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{all.length ? t('lot.nohit') : t('none')}</p>}{all.length >= 100 && <p className="text-sm text-soft">{t('lot.limit')}</p>}</> }}</Ready></Page>
}
const waits = (l: Row) => ['quarantine', 'held'].includes(l.state)
