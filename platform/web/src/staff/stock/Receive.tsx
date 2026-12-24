import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { MoneyInput } from '../../ui/form.tsx'
import { Button, Facts, Field, Input, Notice, Page, Ready, Select, Textarea, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { To, skuName, useChoices } from '../parts/index.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

/** The same person usually receives at the same place all day. */
const lastPlace = 'rona.receive.place'
const blank = { sku: '', code: '', expiry: '', good: '', damaged: '0', note: '', unit_cost: null as number | null, po: '', supplier: '', ownership: '' }
export default function Receive() {
  useLang(); const me = useMe(), pick = useChoices(), buy = useView('purchasing'), [place, setPlace] = useState(() => localStorage.getItem(lastPlace) ?? ''), [v, set] = useState(blank), [last, setLast] = useState<Row | null>(null), [miss, setMiss] = useState('')
  const act = useDo(r => { setLast({ ...r, code: v.code, total: units }); set({ ...blank, po: v.po }); buy.reload() }), mine = me.grants.filter(g => ['warehouse', 'manager'].includes(g.role)), places = mine.some(g => g.location === '*') ? pick.location : pick.location.filter(l => mine.some(g => g.location === l.value)), here = places.find(l => l.value === place)?.value ?? (places.length === 1 ? places[0].value : '')
  const orders = ((buy.data?.orders ?? []) as Row[]).filter(o => o.state === 'open'), po = orders.find(o => o.id === v.po), line = (po?.lines as Row[] | undefined)?.find(l => l.sku === v.sku), sku = pick.items.find(k => k.id === v.sku), own = sku?.house_kind === 'own', ownership = own ? 'own' : v.ownership
  const good = /^\d+$/.test(v.good) ? +v.good : NaN, damaged = /^\d+$/.test(v.damaged) ? +v.damaged : NaN, units = good + damaged, over = line && units > line.ordered - line.received, f = (k: keyof typeof blank) => ({ value: (v[k] ?? '') as string, onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }) })
  const ready = here && v.sku && v.code.trim() && units > 0 && !over && ownership && (v.po || v.unit_cost !== null) && (ownership !== 'consignment' || v.po || v.supplier)
  return <Page title={t('nav.receive')} lead={t('rv.lead')}>
    {last && <Notice tone={last.review ? 'warn' : 'good'} title={t('rv.done', { n: num(last.total), lot: last.code })}>{last.review && <p>{t('rv.repeat')}</p>}<To href={'/staff/lots/' + last.id}>{t('rv.next')}</To></Notice>}
    <Ready of={buy}>{() => <form noValidate className="grid gap-5" onSubmit={e => { e.preventDefault(); if (ready) act.run('lot.receive', { location: here, sku: v.sku, code: v.code.trim(), ownership, good, damaged, ...(v.expiry ? { expiry: v.expiry } : {}), ...(v.note.trim() ? { note: v.note } : {}), ...(v.po ? { po: v.po } : { unit_cost: v.unit_cost, ...(v.supplier ? { supplier: v.supplier } : {}) }) }) }}>
      <div className="grid gap-4 sm:grid-cols-2"><Field label={t('f.location')}><Select value={here} onChange={e => { setPlace(e.target.value); localStorage.setItem(lastPlace, e.target.value) }}><option value="">{t('choose')}</option>{places.map(l => <option key={l.value} value={l.value}>{l.label}</option>)}</Select></Field>
        <Field label={t('f.po')} optional hint={t('rv.po')}><Select {...f('po')}><option value="">{t('rv.nopo')}</option>{orders.map(o => <option key={o.id} value={o.id}>{o.number}</option>)}</Select></Field></div>
      <ScanBox onFound={k => { setMiss(''); set(s => ({ ...s, sku: k.id })) }} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2"><Field label={t('f.sku')}><Select {...f('sku')}><option value="">{t('choose')}</option>{po ? (po.lines as Row[]).filter(l => l.received < l.ordered).map(l => <option key={l.sku} value={l.sku}>{skuName(l)} · {l.code}</option>) : pick.sku().map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        <Field label={t('f.lot')} hint={t('rv.lot')}><Input autoCapitalize="characters" autoComplete="off" maxLength={64} {...f('code')} /></Field>
        {sku && !own && <Field label={t('f.ownership')} hint={t('rv.owner')}><Select {...f('ownership')}><option value="">{t('choose')}</option>{['purchased', 'consignment'].map(o => <option key={o} value={o}>{t('v.ownership.' + o)}</option>)}</Select></Field>}
        {!v.po && ownership === 'consignment' && <Field label={t('kind.supplier')}><Select {...f('supplier')}><option value="">{t('choose')}</option>{((buy.data?.suppliers ?? []) as Row[]).filter(s => s.state === 'approved').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {!v.po && <Field label={t('f.unit_cost')}><MoneyInput key={last?.id ?? 'first'} currency={me.currency} value={v.unit_cost} onChange={n => set(s => ({ ...s, unit_cost: n }))} /></Field>}
        <Field label={t('f.expiry')} optional><Input type="date" {...f('expiry')} /></Field>
        <Field label={t('rv.good')} error={over ? t('rv.over', { n: num(line.ordered - line.received) }) : undefined}><Input inputMode="numeric" {...f('good')} /></Field><Field label={t('rv.damaged')} hint={t('rv.damaged.what')}><Input inputMode="numeric" {...f('damaged')} /></Field></div>
      <Field label={t('f.note')} optional><Textarea maxLength={300} {...f('note')} /></Field>
      {units > 0 && <Facts items={[[t('rv.total'), num(units)], [t('bucket.quarantine'), num(good)], [t('bucket.damaged'), num(damaged)], ...(line ? [[t('pt.due'), num(line.ordered - line.received - units)] as [string, string]] : [])]} />}
      {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<Button type="submit" busy={act.busy} disabled={!ready} className="justify-self-start">{t('rv.go')}</Button></form>}</Ready></Page>
}
