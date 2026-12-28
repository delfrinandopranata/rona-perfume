// A whole price list from one file. Nothing changes before the person has seen the largest differences.
import { useCallback, useMemo, useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { fromWall, homeZone, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, Outcome, Select } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { PriceColumns, ReportFile } from '../parts/Report.tsx'
import type { Loaded, PriceRows } from '../parts/Report.tsx'
import { skuName, useChoices } from '../parts/index.tsx'
import { remember } from '../parts/report.ts'
import { priceForm } from './Variant.tsx'

export function PriceList({ open, onClose, items, now, done }: { open: boolean; onClose: () => void; items: Row[]; now: number; done: () => void }) {
  const me = useMe(), picks = priceForm(me, useChoices().location).picks, act = useDo(), [data, setData] = useState<Loaded | null>(null), [got, setGot] = useState<PriceRows | null>(null), [v, set] = useState({ location: '', channel: '*', starts: '', reason: '' }), [end, setEnd] = useState<{ set: number; low: string[] } | null>(null), take = useCallback((r: PriceRows) => setGot(r), [])
  const location = v.location || picks.location[0]?.value || '', byId = useMemo(() => new Map(items.map(k => [k.id as string, k])), [items]), name = (id: string) => { const k = byId.get(id); return k ? `${skuName(k)} · ${k.code}` : id }
  // The price that counts now for the same outlet and channel. Another scope has a price of its own.
  const priced = useMemo(() => items.map(k => ({ id: k.id as string, code: k.code as string, now: ((k.prices as Row[]).find(p => p.location === location && p.channel === v.channel && p.starts <= now)?.amount ?? null) as number | null })), [items, location, v.channel, now])
  const shut = () => { act.clear(); setData(null); setEnd(null); onClose() }
  const send = async () => {
    const sum = { set: 0, low: [] as string[] }, rows = got!.changes.map(c => ({ sku: c.id, amount: c.amount }))
    for (let i = 0; i < rows.length; i += 500) { const x = await act.run('price.load', { ...(location !== '*' ? { location } : {}), ...(v.channel !== '*' ? { channel: v.channel } : {}), ...(v.starts ? { starts: fromWall(v.starts, homeZone()) } : {}), reason: v.reason.trim(), rows: rows.slice(i, i + 500) }); if (!x) return done(); sum.set += x.set; sum.low.push(...x.low) }
    remember('prices', got!.head, got!.map); setEnd(sum); done()
  }
  return <Dialog open={open} onClose={shut} title={t('price.load')}>{end ? <><Notice tone={end.low.length ? 'warn' : 'good'} title={t('price.load.done', { n: num(end.set) })}>{end.low.length > 0 && <><p>{t('price.load.low')}</p><ul>{end.low.slice(0, 20).map(id => <li key={id}>{name(id)}</li>)}{end.low.length > 20 && <li>{t('rp.others', { n: num(end.low.length - 20) })}</li>}</ul></>}</Notice><Button look="plain" className="justify-self-start" onClick={shut}>{t('close')}</Button></> : <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send() }}>
    <div className="grid gap-4 sm:grid-cols-2"><Field label={t('f.location')}><Select value={location} onChange={e => set({ ...v, location: e.target.value })}>{picks.location.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field><Field label={t('f.channel')}><Select value={v.channel} onChange={e => set({ ...v, channel: e.target.value })}><option value="*">{t('price.allchannels')}</option>{picks.channel.filter(p => p.value !== '*').map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field></div>
    <ReportFile what={t('price.load.what')} onData={setData} />{data && <PriceColumns data={data} items={priced} currency={me.currency} name={name} onRows={take} />}
    <Field label={t('price.starts')} hint={t('price.starts.what')} optional><Input type="datetime-local" value={v.starts} onChange={e => set({ ...v, starts: e.target.value })} /></Field><Field label={t('reason')}><Input maxLength={200} value={v.reason} onChange={e => set({ ...v, reason: e.target.value })} /></Field>
    {act.error && <Outcome of={act} />}<Button type="submit" busy={act.busy} need={[(!data || !got?.ready) && t('rp.file'), !v.reason.trim() && t('reason')]} className="justify-self-start">{t('price.load')}</Button></form>}</Dialog>
}
