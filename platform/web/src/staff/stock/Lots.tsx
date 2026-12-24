import { useEffect, useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Field, Input, Page, Ready, Select, State, Table } from '../../ui/index.tsx'
import { Dyed, Figures, To, useChoices, volume } from '../parts/index.tsx'

const shown = ['available', 'reserved', 'picked', 'transit', 'quarantine', 'damaged', 'tester', 'recall', 'exception']
export const count = (l: Row, place = '', ...buckets: string[]) => (l.stock as Row[]).filter(s => (!place || s.location === place) && (!buckets.length || buckets.includes(s.bucket))).reduce((a, s) => a + s.qty, 0)
export const bucketsOf = (l: Row, place = '') => shown.map(b => [b, count(l, place, b)] as const).filter(([, n]) => n)
export const Buckets = ({ of, place }: { of: Row; place?: string }) => { const rows = bucketsOf(of, place); return rows.length ? <span className="inline-flex flex-wrap justify-end gap-1 sm:justify-start">{rows.map(([b, n]) => <Badge key={b} tone={b === 'available' && of.state === 'released' ? 'good' : ['recall', 'exception', 'damaged'].includes(b) ? 'bad' : b === 'quarantine' ? 'warn' : 'plain'}>{t('bucket.' + b)} {num(n)}</Badge>)}</span> : <>{t('lot.none')}</> }
export default function Lots() {
  useLang(); const [q, setQ] = useState(''), [ask, setAsk] = useState(''), d = useView('lots', { q: ask }, 120), pick = useChoices(), [seen, setSeen] = useState<Row | null>(null), [place, setPlace] = useState(''), [state, setState] = useState('')
  // The server searches every lot, by lot, name, SKU or product barcode. The old list stays until the answer is here.
  useEffect(() => { const h = setTimeout(() => setAsk(q.trim()), 250); return () => clearTimeout(h) }, [q]); useEffect(() => { if (d.data) setSeen(d.data) }, [d.data])
  const hit = (l: Row) => (!state || l.state === state) && (!place || count(l, place) > 0)
  return <Page title={t('nav.lots')} lead={t('lot.lead')}><Ready of={{ ...d, data: d.data ?? seen }}>{x => { const all = x.items as Row[], rows = all.filter(hit), live = all.filter(l => l.state === 'released'); return <>
    <Figures items={[[t('bucket.available'), num(live.reduce((a, l) => a + count(l, place, 'available'), 0))], [t('bucket.reserved'), num(all.reduce((a, l) => a + count(l, place, 'reserved', 'picked'), 0))], [t('lot.blocked'), num(all.reduce((a, l) => a + count(l, place, 'quarantine', 'damaged', 'recall', 'exception'), 0)), all.some(l => count(l, place, 'recall', 'exception') > 0)], [t('bucket.transit'), num(all.reduce((a, l) => a + count(l, place, 'transit'), 0))]]} />
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Field className="col-span-2 sm:col-span-1" label={t('search')}><Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('lot.search')} /></Field><Field label={t('f.location')}><Select value={place} onChange={e => setPlace(e.target.value)}><option value="">{t('all')}</option>{pick.location.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field><Field label="Status"><Select value={state} onChange={e => setState(e.target.value)}><option value="">{t('all')}</option>{['quarantine', 'released', 'held', 'recalled', 'rejected'].map(s => <option key={s} value={s}>{t('state.' + s)}</option>)}</Select></Field></div>
    {rows.length ? <Table caption={t('nav.lots')} rows={rows} id={r => r.id} cols={[{ at: 'note', head: t('f.lot'), cell: r => <To href={'/staff/lots/' + r.id}>{r.code}</To> }, { at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name} {volume(r.volume_ul)}</Dyed> }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'note', head: t('f.bucket'), cell: r => <Buckets of={r} place={place} /> }, { at: 'off', head: t('f.ownership'), cell: r => t('v.ownership.' + r.ownership) }, { at: 'fact', head: t('f.expiry'), cell: r => r.expiry && count(r, place) > 0 && r.expiry < Date.now() + 90 * 86400000 ? <Badge tone={r.expiry < Date.now() + 30 * 86400000 ? 'bad' : 'warn'}>{date(r.expiry)}</Badge> : date(r.expiry) }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{all.length ? t('lot.nohit') : t('none')}</p>}{all.length >= 100 && <p className="text-sm text-soft">{t('lot.limit')}</p>}</> }}</Ready></Page>
}
