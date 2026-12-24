import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Field, Input, Page, Ready, Select, State, Table } from '../../ui/index.tsx'
import { Figures, To, useChoices, volume } from '../parts/index.tsx'

const shown = ['available', 'reserved', 'picked', 'transit', 'quarantine', 'damaged', 'tester', 'recall', 'exception']
export const count = (l: Row, place = '', ...buckets: string[]) => (l.stock as Row[]).filter(s => (!place || s.location === place) && (!buckets.length || buckets.includes(s.bucket))).reduce((a, s) => a + s.qty, 0)
export const bucketsOf = (l: Row, place = '') => shown.map(b => [b, count(l, place, b)] as const).filter(([, n]) => n)
export const Buckets = ({ of, place }: { of: Row; place?: string }) => { const rows = bucketsOf(of, place); return rows.length ? <span className="inline-flex flex-wrap justify-end gap-1 sm:justify-start">{rows.map(([b, n]) => <Badge key={b} tone={b === 'available' && of.state === 'released' ? 'good' : ['recall', 'exception', 'damaged'].includes(b) ? 'bad' : b === 'quarantine' ? 'warn' : 'plain'}>{t('bucket.' + b)} {num(n)}</Badge>)}</span> : <>{t('lot.none')}</> }
export default function Lots() {
  useLang(); const d = useView('lots', {}, 120), pick = useChoices(), [q, setQ] = useState(''), [place, setPlace] = useState(''), [state, setState] = useState('')
  const hit = (l: Row) => (!q || `${l.code} ${l.name} ${l.sku_code}`.toLowerCase().includes(q.toLowerCase())) && (!state || l.state === state) && (!place || count(l, place) > 0)
  return <Page title={t('nav.lots')} lead={t('lot.lead')}><Ready of={d}>{x => { const all = x.items as Row[], rows = all.filter(hit), live = all.filter(l => l.state === 'released'); return <>
    <Figures items={[[t('bucket.available'), num(live.reduce((a, l) => a + count(l, place, 'available'), 0))], [t('bucket.reserved'), num(all.reduce((a, l) => a + count(l, place, 'reserved', 'picked'), 0))], [t('lot.blocked'), num(all.reduce((a, l) => a + count(l, place, 'quarantine', 'damaged', 'recall', 'exception'), 0)), all.some(l => count(l, place, 'recall', 'exception') > 0)], [t('bucket.transit'), num(all.reduce((a, l) => a + count(l, place, 'transit'), 0))]]} />
    <div className="grid gap-3 sm:grid-cols-3"><Field label={t('search')}><Input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('lot.search')} /></Field><Field label={t('f.location')}><Select value={place} onChange={e => setPlace(e.target.value)}><option value="">{t('all')}</option>{pick.location.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field><Field label="Status"><Select value={state} onChange={e => setState(e.target.value)}><option value="">{t('all')}</option>{['quarantine', 'released', 'held', 'recalled', 'rejected'].map(s => <option key={s} value={s}>{t('state.' + s)}</option>)}</Select></Field></div>
    {rows.length ? <Table caption={t('nav.lots')} rows={rows} id={r => r.id} cols={[{ head: t('f.lot'), cell: r => <To href={'/staff/lots/' + r.id}>{r.code}</To> }, { head: t('f.name'), cell: r => `${r.name} ${volume(r.volume_ul)}` }, { head: 'Status', cell: r => <State of={r.state} /> }, { head: t('nav.lots'), cell: r => <Buckets of={r} place={place} /> }, { head: t('f.ownership'), cell: r => t('v.ownership.' + r.ownership) }, { head: t('f.expiry'), cell: r => date(r.expiry) }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{all.length ? t('lot.nohit') : t('none')}</p>}{all.length >= 100 && <p className="text-sm text-soft">{t('lot.limit')}</p>}</> }}</Ready></Page>
}
