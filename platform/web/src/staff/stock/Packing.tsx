// A whole delivery from the supplier's packing list. Everything goes to quarantine, as with one lot.
import { useCallback, useMemo, useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Dialog, Field, Notice, Outcome, Select } from '../../ui/index.tsx'
import { Chips, useChoices } from '../parts/index.tsx'
import { PackColumns, ReportFile } from '../parts/Report.tsx'
import type { Loaded } from '../parts/Report.tsx'
import { remember } from '../parts/report.ts'
import type { Pack } from '../parts/report.ts'

type Got = { lots: Pack[]; ready: boolean; head: string[]; map: unknown }
export function Packing({ open, onClose, orders, names, place, places, done }: { open: boolean; onClose: () => void; orders: Row[]; names: Map<string, string>; place: string; places: { value: string; label: string }[]; done: () => void }) {
  const pick = useChoices(), [po, setPo] = useState(''), [own, setOwn] = useState(''), [data, setData] = useState<Loaded | null>(null), [got, setGot] = useState<Got | null>(null), [end, setEnd] = useState<Row | null>(null), take = useCallback((r: Got) => setGot(r), [])
  const order = orders.find(o => o.id === po) ?? (orders.length === 1 ? orders[0] : undefined), items = useMemo(() => ((order?.lines ?? []) as Row[]).map(l => ({ sku: l.sku as string, code: l.code as string, due: l.ordered - l.received })), [order]), act = useDo(r => { remember('pack', got!.head, got!.map); setEnd(r); done() })
  // The owner of the goods matters only where the file holds a partner's products.
  const partner = !!got?.lots.some(l => pick.items.find(k => k.id === l.sku)?.house_kind === 'partner'), last = [...new Set(((order?.lines ?? []) as Row[]).filter(l => got?.lots.some(g => g.sku === l.sku)).map(l => l.last_ownership).filter(x => x && x !== 'own'))], ownership = own || (last.length === 1 ? last[0] as string : '')
  const shut = () => { act.clear(); setData(null); setGot(null); setEnd(null); setPo(''); setOwn(''); onClose() }
  return <Dialog open={open} onClose={shut} title={t('rk.title')}>{end ? <><Notice tone={end.review.length ? 'warn' : 'good'} title={t('rk.done', { lots: num(end.lots), units: num(end.units) })}>{end.review.length > 0 && <p>{t('rk.again', { list: (end.review as string[]).slice(0, 10).join(', ') })}</p>}</Notice><Button look="plain" className="justify-self-start" onClick={shut}>{t('close')}</Button></> : <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run('lot.load', { location: place, po: order!.id, ...(partner ? { ownership } : {}), rows: got!.lots }) }}>
    <p>{t('rk.place', { place: places.find(p => p.value === place)?.label ?? '' })}</p>
    <Field label={t('rk.order')}><Select value={order?.id ?? ''} onChange={e => { setPo(e.target.value); setOwn('') }}><option value="">{t('choose')}</option>{orders.map(o => <option key={o.id} value={o.id}>{[o.number, names.get(o.supplier)].filter(Boolean).join(' · ')}</option>)}</Select></Field>
    {order && <ReportFile what={t('rk.what')} onData={setData} />}{order && data && <PackColumns data={data} items={items} onRows={take} />}
    {order && data && partner && <Chips name="pack-own" label={t('f.ownership')} value={ownership} onChange={setOwn} of={['purchased', 'consignment'].map(o => ({ value: o, label: t('v.ownership.' + o) }))} />}
    {act.error && <Outcome of={act} />}<Button type="submit" busy={act.busy} need={[!place && t('f.location'), !order && t('rk.order'), (!data || !got?.ready) && t('rp.file'), partner && !ownership && t('f.ownership')]} className="justify-self-start">{t('rv.go')}</Button></form>}</Dialog>
}
