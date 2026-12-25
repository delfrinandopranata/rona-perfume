import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { MoneyInput } from '../../ui/form.tsx'
import { Button, Facts, Field, Input, Notice, Page, Ready, Select, Textarea, problem, thumb } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Begin, To, skuName, useChoices, useDraft, usePlace } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

const blank = { sku: '', code: '', expiry: '', good: '', damaged: '0', note: '', unit_cost: null as number | null, po: null as string | null, supplier: '', ownership: '' }
export default function Receive() {
  useLang(); const me = useMe(), pick = useChoices(), buy = useView('purchasing'), { v, set, note, turn, draft } = useDraft('rona.draft.receive', blank, x => !!(x.sku || x.code || x.good || x.note || x.expiry || x.unit_cost !== null)), [last, setLast] = useState<Row | null>(null), [miss, setMiss] = useState('')
  const act = useDo(r => { setLast({ ...r, code: v.code, total: units }); set({ ...blank, po: v.po || null }); buy.reload() }, draft), mine = me.grants.filter(g => ['warehouse', 'manager'].includes(g.role)), places = mine.some(g => g.location === '*') ? pick.location : pick.location.filter(l => mine.some(g => g.location === l.value)), [here, setPlace] = usePlace(places)
  const orders = ((buy.data?.orders ?? []) as Row[]).filter(o => o.state === 'open'), due = (o: Row) => (o.lines as Row[]).filter(l => l.received < l.ordered)
  // What only has one answer is filled in: the order that waits for this product, its last open line, and how these goods were owned last time. Each stays open to change.
  const fits = orders.filter(o => due(o).some(l => !v.sku || l.sku === v.sku)), po = v.po === null ? fits.length === 1 ? fits[0] : undefined : orders.find(o => o.id === v.po), open = po ? due(po) : [], skuId = v.sku || (open.length === 1 ? open[0].sku as string : ''), line = open.find(l => l.sku === skuId), sku = pick.items.find(k => k.id === skuId), own = sku?.house_kind === 'own', ownership = own ? 'own' : v.ownership || (line?.last_ownership !== 'own' && line?.last_ownership) || ''
  const good = /^\d+$/.test(v.good) ? +v.good : NaN, damaged = /^\d+$/.test(v.damaged) ? +v.damaged : NaN, units = good + damaged, rest = line ? line.ordered - line.received - (damaged || 0) : 0, over = line && units > line.ordered - line.received, f = (k: keyof typeof blank) => ({ value: (v[k] ?? '') as string, onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }) })
  const ready = here && skuId && v.code.trim() && units > 0 && !over && ownership && (po || v.unit_cost !== null) && (ownership !== 'consignment' || po || v.supplier)
  return <Page title={t('nav.receive')} lead={t('rv.lead')}>
    {last && <Notice tone={last.review ? 'warn' : 'good'} title={t('rv.done', { n: num(last.total), lot: last.code })}>{last.review && <p>{t('rv.repeat')}</p>}<To href={'/staff/lots/' + last.id}>{t('rv.next')}</To></Notice>}
    {note}<Ready of={buy} empty={() => pick.ready && (!pick.location.length ? <Begin step="place" /> : !pick.items.length && <Begin step="goods" />)}>{() => <form noValidate className="grid gap-5" onSubmit={e => { e.preventDefault(); if (ready) act.run('lot.receive', { location: here, sku: skuId, code: v.code.trim(), ownership, good, damaged, ...(v.expiry ? { expiry: v.expiry } : {}), ...(v.note.trim() ? { note: v.note } : {}), ...(po ? { po: po.id } : { unit_cost: v.unit_cost, ...(v.supplier ? { supplier: v.supplier } : {}) }) }) }}>
      <div className="grid gap-4 sm:grid-cols-2"><Field label={t('f.location')}><Select value={here} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
        <Field label={t('f.po')} optional hint={t('rv.po')}><Select {...f('po')} value={po?.id ?? ''}><option value="">{t('rv.nopo')}</option>{orders.map(o => <option key={o.id} value={o.id}>{o.number}</option>)}</Select></Field></div>
      <ScanBox onFound={k => { setMiss(''); set(s => ({ ...s, sku: k.id })) }} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2"><Field label={t('f.sku')}><Select {...f('sku')} value={skuId}><option value="">{t('choose')}</option>{po ? open.map(l => <option key={l.sku} value={l.sku}>{skuName(l)} · {l.code}</option>) : pick.sku().map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        <Field label={t('f.lot')} hint={t('rv.lot')}><Input autoCapitalize="characters" autoComplete="off" maxLength={64} {...f('code')} /></Field>
        {sku && !own && <Field label={t('f.ownership')} hint={t('rv.owner')}><Select {...f('ownership')} value={ownership}><option value="">{t('choose')}</option>{['purchased', 'consignment'].map(o => <option key={o} value={o}>{t('v.ownership.' + o)}</option>)}</Select></Field>}
        {!po && ownership === 'consignment' && <Field label={t('kind.supplier')}><Select {...f('supplier')}><option value="">{t('choose')}</option>{((buy.data?.suppliers ?? []) as Row[]).filter(s => s.state === 'approved').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {!po && <Field label={t('f.unit_cost')}><MoneyInput key={`${last?.id}-${turn}`} currency={me.currency} value={v.unit_cost} onChange={n => set(s => ({ ...s, unit_cost: n }))} /></Field>}
        <Field label={t('f.expiry')} optional><Input type="date" {...f('expiry')} /></Field>
        <Field label={t('rv.good')} error={over ? t('rv.over', { n: num(line.ordered - line.received) }) : undefined}><Input inputMode="numeric" {...f('good')} /></Field>{rest > 0 && v.good === '' && <Button look="plain" className="self-end justify-self-start" onClick={() => set({ ...v, good: String(rest) })}>{t('tr.all', { n: num(rest) })}</Button>}<Field label={t('rv.damaged')} hint={t('rv.damaged.what')}><Input inputMode="numeric" {...f('damaged')} /></Field></div>
      <Field label={t('f.note')} optional><Textarea maxLength={300} {...f('note')} /></Field>
      {units > 0 && <Facts items={[[t('rv.total'), num(units)], [t('bucket.quarantine'), num(good)], [t('bucket.damaged'), num(damaged)], ...(line ? [[t('pt.due'), num(line.ordered - line.received - units)] as [string, string]] : [])]} />}
      {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<div className="sticky bottom-0 grid bg-paper py-3"><Button type="submit" busy={act.busy} disabled={!ready} className={thumb}>{t('rv.go')}</Button></div></form>}</Ready></Page>
}
