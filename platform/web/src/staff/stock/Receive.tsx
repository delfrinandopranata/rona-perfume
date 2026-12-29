import { useEffect, useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Fold, MoneyInput } from '../../ui/form.tsx'
import { Button, Facts, Field, Input, Notice, Page, Ready, Select, Textarea, problem, thumb } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Begin, Chips, Dyed, Places, To, skuName, useChoices, useDraft, usePlace } from '../parts/index.tsx'
import { Packing } from './Packing.tsx'
import { ScanBox } from '../store/ScanBox.tsx'

const card = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 has-checked:border-wine has-checked:bg-wash'
const blank = { sku: '', code: '', expiry: '', good: '', damaged: '0', note: '', unit_cost: null as number | null, po: null as string | null, supplier: '', ownership: '' }
/** The day the next part of a line is planned for, once what came earlier is taken off. */
const nextDay = (l: Row) => { let n = 0; return ((typeof l.schedule === 'string' ? JSON.parse(l.schedule || '[]') : l.schedule ?? []) as Row[]).find(x => (n += x.units) > l.received)?.day as string | undefined }
export default function Receive() {
  useLang(); const me = useMe(), pick = useChoices(), buy = useView('purchasing'), { v, set, note, turn, draft } = useDraft('rona.draft.receive', blank, x => !!(x.sku || x.code || x.good || x.note || x.expiry || x.unit_cost !== null)), [last, setLast] = useState<Row | null>(null), [miss, setMiss] = useState(''), [all, setAll] = useState(false), odd = v.damaged !== '0' || !!v.note, [unfold, setUnfold] = useState(odd), [pack, setPack] = useState(false)
  // Once open it stays open, also when the note is cleared again.
  useEffect(() => { if (odd) setUnfold(true) }, [odd])
  // The outcome stands at the top, and the button that brought it is at the bottom.
  useEffect(() => { if (last) scrollTo(0, 0) }, [last])
  const act = useDo(r => { setLast({ ...r, code: v.code, total: units }); set({ ...blank, po: v.po || null }); setAll(false); setUnfold(false); buy.reload() }, draft), mine = me.grants.filter(g => ['warehouse', 'manager'].includes(g.role)), places = mine.some(g => g.location === '*') ? pick.location : pick.location.filter(l => mine.some(g => g.location === l.value)), [here, setPlace] = usePlace(places)
  const orders = ((buy.data?.orders ?? []) as Row[]).filter(o => o.state === 'open'), due = (o: Row) => (o.lines as Row[]).filter(l => l.received < l.ordered)
  // What only has one answer is filled in: the order that waits for this product, its last open line, and how these goods were owned last time. Each stays open to change.
  const fits = orders.filter(o => due(o).some(l => !v.sku || l.sku === v.sku)), known = v.po ? orders.find(o => o.id === v.po) : undefined, unset = v.po === null || (v.po && !known), po = unset ? fits.length === 1 ? fits[0] : undefined : known, open = po ? due(po) : [], skuId = v.sku || (open.length === 1 ? open[0].sku as string : ''), line = open.find(l => l.sku === skuId), sku = pick.items.find(k => k.id === skuId), own = sku?.house_kind === 'own', ownership = own ? 'own' : v.ownership || (line?.last_ownership !== 'own' && line?.last_ownership) || ''
  // A scan leaves only the deliveries that wait for that product. A chosen one always stays in view.
  const near = orders.filter(o => o === po || fits.includes(o)), listed = near.length ? near : orders, cards = all ? listed : listed.slice(0, 5), stray = !!(po && v.sku && !line), names = new Map(((buy.data?.suppliers ?? []) as Row[]).map(s => [s.id, s.name as string]))
  const none = !po && (v.po === '' || !fits.length), choose = (o: Row | null) => set(s => ({ ...s, po: o?.id ?? '', sku: !o || due(o).some(l => l.sku === s.sku) ? s.sku : '' }))
  const good = /^\d+$/.test(v.good) ? +v.good : NaN, damaged = /^\d+$/.test(v.damaged) ? +v.damaged : NaN, units = good + damaged, rest = line ? line.ordered - line.received - (damaged || 0) : 0, over = line && units > line.ordered - line.received, late = good > 0 && !!v.expiry && v.expiry < dayAt(), f = (k: keyof typeof blank) => ({ value: (v[k] ?? '') as string, onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value }) })
  // Goods past their date are counted as damaged, so that field comes into view.
  useEffect(() => { if (late) setUnfold(true) }, [late])
  const ready = here && skuId && !stray && (po || none) && v.code.trim() && units > 0 && !over && !late && ownership && (po || v.unit_cost !== null) && (ownership !== 'consignment' || po || v.supplier)
  return <Page title={t('nav.receive')} lead={t('rv.lead')}>
    {last && <Notice tone={last.review ? 'warn' : 'good'} title={t('rv.done', { n: num(last.total), lot: last.code })}>{last.review && <p>{t('rv.repeat')}</p>}<To href={'/staff/lots/' + last.id}>{t('rv.next')}</To></Notice>}
    {note}<Ready of={buy} empty={() => pick.ready && (!pick.location.length ? <Begin step="place" /> : !pick.items.length && <Begin step="goods" />)}>{() => <form noValidate className="grid gap-5" onSubmit={e => { e.preventDefault(); if (ready) act.run('lot.receive', { location: here, sku: skuId, code: v.code.trim(), ownership, good, damaged, ...(v.expiry ? { expiry: v.expiry } : {}), ...(v.note.trim() ? { note: v.note } : {}), ...(po ? { po: po.id } : { unit_cost: v.unit_cost, ...(v.supplier ? { supplier: v.supplier } : {}) }) }) }}>
      <Places of={places} value={here} onChange={setPlace} />
      {me.can.includes('lot.load') && orders.length > 0 && <Button look="plain" className="justify-self-start" need={[!here && t('f.location')]} onClick={() => setPack(true)}>{t('rk.title')}</Button>}
      <ScanBox does={t('scan.find')} onFound={k => { setMiss(''); set(s => ({ ...s, sku: k.id })) }} onProblem={setMiss} />{miss && <Notice tone="bad">{miss}</Notice>}
      <fieldset className="grid gap-2"><legend className="pb-2 text-sm font-bold">{t('rv.which')}</legend>{cards.map(o => <label key={o.id} className={card}><input type="radio" name="po" className="size-5 shrink-0 accent-wine" checked={po?.id === o.id} onChange={() => choose(o)} /><span className="grid min-w-0 flex-1 gap-1"><span className="text-sm text-soft">{o.number}{names.get(o.supplier) && ` · ${names.get(o.supplier)}`}</span>{due(o).slice(0, 4).map(l => <span key={l.sku} className="flex flex-wrap items-baseline justify-between gap-x-3"><Dyed field={pick.field(l.sku)}><b>{num(l.ordered - l.received)} × {skuName(l)}</b></Dyed>{nextDay(l) && <span className="text-sm text-soft">{date(nextDay(l)!)}</span>}</span>)}{due(o).length > 4 && <span className="text-sm text-soft">{t('rv.more', { n: num(due(o).length - 4) })}</span>}</span></label>)}
        {listed.length > cards.length && <Button look="plain" className="justify-self-start" onClick={() => setAll(true)}>{t('rv.all', { n: num(listed.length) })}</Button>}
        <label className={card}><input type="radio" name="po" className="size-5 shrink-0 accent-wine" checked={none} onChange={() => choose(null)} /><b>{t('rv.nopo')}</b></label></fieldset>
      {stray && <Notice tone="bad" action={<Button look="plain" size="sm" onClick={() => set(s => ({ ...s, sku: '' }))}>{t('remove')}</Button>}>{t('rv.stray', { name: sku ? skuName(sku) : '', po: po!.number })}</Notice>}
      {po ? open.length > 1 && <Chips name="sku" label={t('f.sku')} value={skuId} onChange={sku => set(s => ({ ...s, sku }))} of={open.map(l => ({ value: l.sku, label: `${skuName(l)} · ${l.code}` }))} /> : none && <Field label={t('f.sku')}><Select {...f('sku')} value={skuId}><option value="">{t('choose')}</option>{pick.goods.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>}
      {sku && !own && <Chips name="ownership" label={t('f.ownership')} hint={ownership === 'consignment' ? t('rv.owner') : undefined} value={ownership} onChange={ownership => set(s => ({ ...s, ownership }))} of={['purchased', 'consignment'].map(o => ({ value: o, label: t('v.ownership.' + o) }))} />}
      <div className="grid items-start gap-4 sm:grid-cols-2">{none && ownership === 'consignment' && <Field label={t('kind.supplier')}><Select {...f('supplier')}><option value="">{t('choose')}</option>{((buy.data?.suppliers ?? []) as Row[]).filter(s => s.state === 'approved').map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
        {none && <Field label={t('f.unit_cost')}><MoneyInput key={`${last?.id}-${turn}`} currency={me.currency} value={v.unit_cost} onChange={n => set(s => ({ ...s, unit_cost: n }))} /></Field>}
        <Field label={t('f.lot')} hint={t('rv.lot')}><Input autoCapitalize="characters" autoComplete="off" maxLength={64} {...f('code')} /></Field>
        <Field label={t('f.expiry')} optional error={late ? t('err.LOT_EXPIRED') : undefined}><Input type="date" {...f('expiry')} /></Field>
        <div className="grid gap-3"><Field label={t('rv.good')} error={over ? t('rv.over', { n: num(line.ordered - line.received) }) : undefined}><Input inputMode="numeric" {...f('good')} /></Field>{rest > 0 && v.good === '' && <Button look="plain" className="justify-self-start" onClick={() => set({ ...v, good: String(rest) })}>{t('tr.all', { n: num(rest) })}</Button>}</div></div>
      <div><Fold key={`${last?.id}-${turn}`} label={t('rv.odd')} open={unfold}><Field label={t('rv.damaged')} hint={t('rv.damaged.what')}><Input inputMode="numeric" {...f('damaged')} /></Field><Field label={t('f.note')} optional><Textarea maxLength={300} {...f('note')} /></Field></Fold></div>
      {units > 0 && <Facts items={[[t('rv.total'), num(units)], [t('bucket.quarantine'), num(good)], [t('bucket.damaged'), num(damaged)], ...(line ? [[t('pt.due'), num(line.ordered - line.received - units)] as [string, string]] : [])]} />}
      {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<div className="sticky bottom-0 grid bg-paper py-3"><Button type="submit" busy={act.busy} disabled={!ready} className={thumb}>{t('rv.go')}</Button></div></form>}</Ready><Packing open={pack} onClose={() => setPack(false)} orders={orders} names={names} place={here} places={places} done={buy.reload} /></Page>
}
