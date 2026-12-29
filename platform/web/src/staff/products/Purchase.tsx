// A purchase order as people fill it in: who, what, how many, at what cost. The rest stays folded away. What was typed survives a reload.
import { useCallback, useMemo, useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Fields, Fold, MoneyInput, tidy } from '../../ui/form.tsx'
import { Button, Dialog, Field, Input, Outcome, Select, Waiting, thumb } from '../../ui/index.tsx'
import { say } from '../office/parts.tsx'
import { useMe } from '../me.ts'
import { OrderColumns, ReportFile } from '../parts/Report.tsx'
import type { Loaded } from '../parts/Report.tsx'
import { remember } from '../parts/report.ts'
import type { Wish } from '../parts/report.ts'
import { Row2, dayOf, group, list, ref, skuName, text, useChoices, useDraft, whole } from '../parts/index.tsx'

const rest = { min_units: whole(1, true), schedule: { ...list(group({ day: dayOf(), units: whole(1) })), optional: true } }, line = { sku: ref(), ordered: whole(1), unit_cost: whole(), ...rest }, shapes = { supplier: ref(), terms: text(300, true), reason: text(200, true), lines: list(group(line)) }
type Draft = { supplier: string; terms: string; reason: string; lines: Row[] }
/** `from` is an order to change. `like` is one to repeat. Until `ready`, the form waits, because it fills in the supplier and the last cost only once, as it opens. */
export function Purchase({ label, look = 'plain', size, from, like, orders, suppliers, ready = true, done }: { label: string; ready?: boolean; look?: 'primary' | 'plain'; size?: 'sm'; from?: Row; like?: Row; orders: Row[]; suppliers: { value: string; label: string }[]; done: () => void }) {
  useLang(); const me = useMe(), [open, set] = useState(false)
  return me.can.includes('po.save') ? <><Button look={look} size={size} onClick={() => set(true)}>{label}</Button><Dialog keeps open={open} onClose={() => set(false)} title={from ? `${label} · ${from.number}` : label}>{open && (ready ? <Form from={from} like={like} orders={orders} suppliers={suppliers} done={() => { set(false); say(t('saved')); done() }} /> : <Waiting />)}</Dialog></> : null
}
const full = (l: Row) => !!l.sku && l.ordered > 0 && l.unit_cost != null
const copy = (o: Row, whole: boolean): Row[] => (o.lines as Row[]).map(l => ({ sku: l.sku, ordered: l.ordered, unit_cost: l.unit_cost, ...(l.min_units > 1 ? { min_units: l.min_units } : {}), ...(whole && l.schedule.length ? { schedule: (l.schedule as Row[]).map(s => ({ day: s.day, units: s.units })) } : {}) }))
function Form({ from, like, orders, suppliers, done }: { from?: Row; like?: Row; orders: Row[]; suppliers: { value: string; label: string }[]; done: () => void }) {
  const me = useMe(), pick = useChoices(), base = from ?? like, before = (s: string) => orders.filter(o => o.supplier === s)
  /** One supplier that sells one product leaves nothing to choose. */
  const fresh = (supplier: string): Partial<Draft> => { const mine = before(supplier), known = [...new Set(mine.flatMap(o => (o.lines as Row[]).map(l => l.sku as string)))]; return { supplier, terms: mine[0]?.terms ?? '', lines: [known.length === 1 ? { sku: known[0], unit_cost: cost(supplier, known[0]) } : {}] } }
  const cost = (supplier: string, sku: string) => before(supplier).flatMap(o => o.lines as Row[]).find(l => l.sku === sku)?.unit_cost as number | undefined
  const only = suppliers.length === 1 ? suppliers[0].value : '', [blank] = useState<Draft>(() => ({ supplier: '', terms: '', reason: '', lines: [{}], ...(base ? { supplier: base.supplier, terms: base.terms ?? '', lines: copy(base, !!from) } : only ? fresh(only) : {}) })), was = JSON.stringify(blank)
  const { v, set, note, turn, draft, clear } = useDraft<Draft>('rona.draft.po.' + (from ? from.id + '.' + from.rev : like ? 'like.' + like.id : 'new'), blank, x => JSON.stringify(x) !== was), act = useDo(() => { clear(); done() }, draft)
  const put = (i: number, n: Row) => set(x => ({ ...x, lines: x.lines.map((l, j) => j === i ? { ...l, ...n } : l) })), total = v.lines.reduce((a, l) => a + (l.ordered ?? 0) * (l.unit_cost ?? 0), 0), ready = v.supplier && v.lines.length && v.lines.every(full) && (!from || v.reason.trim()), options = pick.goods
  // A long order reads as a list. A line opens to be changed, and one that misses something is open from the start.
  const names = new Map(pick.items.map(k => [k.id, k])), short = (ls: Row[]) => new Set(ls.length > 8 ? ls.filter(full).map(l => l.sku as string) : []), [folded, fold] = useState(() => short(v.lines))
  const take = (got: Wish[]) => set(x => { const mine = new Set(got.map(l => l.sku)), next = [...x.lines.filter(l => l.sku && !mine.has(l.sku)), ...got.map(l => ({ ...x.lines.find(o => o.sku === l.sku), ...l, unit_cost: l.unit_cost ?? cost(x.supplier, l.sku) }))]; fold(short(next)); return { ...x, lines: next } })
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); if (ready) act.run('po.save', { ...tidy(shapes, v), ...(from ? { id: from.id, rev: from.rev } : {}) }) }}>{note}{from && <p className="text-sm">{t('pt.change.what', { n: num(from.rev + 1) })}</p>}
    {from || only === v.supplier && only ? <p className="font-bold">{suppliers.find(s => s.value === v.supplier)?.label}</p> : <Field label={t('kind.supplier')} hint={t('pt.onlyapproved')}><Select value={v.supplier} onChange={e => { const id = e.target.value; set(x => x.lines.some(l => l.sku || l.ordered) ? { ...x, supplier: id } : { ...x, ...fresh(id) }) }}><option value="">{t('choose')}</option>{suppliers.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></Field>}
    <Lines items={pick.items} ready={!!v.supplier} onUse={take} />
    <ol className="grid gap-4">{v.lines.map((l, i) => folded.has(l.sku) ? <li key={i} className="flex items-center justify-between gap-x-3 border-t border-line pt-3"><span className="min-w-0"><b>{num(l.ordered)} × {names.has(l.sku) ? skuName(names.get(l.sku)!) : ''}</b><span className="block text-sm text-soft">{names.get(l.sku)?.code} · {money(l.unit_cost, me.currency)}</span></span><Button look="quiet" size="sm" className="shrink-0" onClick={() => fold(f => new Set([...f].filter(k => k !== l.sku)))}>{t('pt.line')}</Button></li> : <li key={i} className="grid gap-3 border-t border-line pt-3"><Field label="SKU"><Select value={l.sku ?? ''} onChange={e => put(i, { sku: e.target.value, ...(l.unit_cost == null ? { unit_cost: cost(v.supplier, e.target.value) } : {}) })}><option value="">{t('choose')}</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <div className="grid grid-cols-2 gap-3"><Field label={t('f.ordered')}><Input inputMode="numeric" value={l.ordered ?? ''} onChange={e => { const n = e.target.value.replace(/\D/g, '').slice(0, 7); put(i, { ordered: n ? Number(n) : undefined }) }} /></Field><Field label={t('f.unit_cost')}><MoneyInput key={turn + '.' + l.sku} currency={me.currency} value={l.unit_cost} onChange={unit_cost => put(i, { unit_cost })} /></Field></div>
      <div><Fold open={!!l.min_units || !!l.schedule?.length} label={t('pt.delivery')}><p className="text-sm text-soft sm:col-span-2">{t('pt.schedule.what')}</p><Fields shapes={rest} value={l} onChange={n => put(i, n)} currency={me.currency} /></Fold>{v.lines.length > 1 && <Button look="quiet" size="sm" className="px-0" onClick={() => set(x => ({ ...x, lines: x.lines.filter((_, j) => j !== i) }))}>{t('remove')}</Button>}</div></li>)}</ol>
    <Row2><Button look="plain" size="sm" onClick={() => set(x => ({ ...x, lines: [...x.lines, {}] }))}>{t('pt.addline')}</Button></Row2>
    <Field label={t('f.terms')} optional><Input maxLength={300} value={v.terms} onChange={e => set(x => ({ ...x, terms: e.target.value }))} /></Field>
    {from && <Field label={t('reason')}><Input maxLength={200} value={v.reason} onChange={e => set(x => ({ ...x, reason: e.target.value }))} /></Field>}
    <p className="flex justify-between gap-4 border-t border-line pt-3"><span>{t('pt.total')}</span><b className="text-lg">{money(total, me.currency)}</b></p><Outcome of={act} />{names.has(act.error?.detail?.sku) && <p className="text-sm">{t('pt.about', { name: skuName(names.get(act.error!.detail.sku)!) })}</p>}<Button type="submit" className={thumb} busy={act.busy} need={ready ? [] : [!v.supplier && t('kind.supplier'), !v.lines.every(l => l.sku) && 'SKU', !v.lines.every(l => l.ordered > 0) && t('f.ordered'), !v.lines.every(l => l.unit_cost != null) && t('f.unit_cost'), from && !v.reason.trim() && t('reason')]}>{t(from ? 'save' : 'pt.place')}</Button></form>
}
/** The lines of an order, taken from a sheet. They land in the form, where each can still be changed before the order is placed. A gift set is packed here, so its row is left out. */
function Lines({ items, ready, onUse }: { items: Row[]; ready: boolean; onUse: (l: Wish[]) => void }) {
  const me = useMe(), [open, setOpen] = useState(false), [data, setData] = useState<Loaded | null>(null), [got, setGot] = useState<{ lines: Wish[]; ready: boolean; head: string[]; map: unknown } | null>(null), take = useCallback((r: NonNullable<typeof got>) => setGot(r), []), goods = useMemo(() => items.filter(k => k.kind !== 'kit'), [items])
  if (!open) return <Row2><Button look="plain" size="sm" onClick={() => setOpen(true)}>{t('pt.sheet')}</Button></Row2>
  return <div className="grid gap-4 border-t border-line pt-3"><ReportFile what={t('pt.sheet.what')} onData={setData} />{data && <OrderColumns data={data} items={goods as { id: string; code: string }[]} currency={me.currency} onRows={take} />}
    <Button look="plain" className="justify-self-start" need={[!ready && t('kind.supplier'), (!data || !got?.ready) && t('rp.file')]} onClick={() => { if (!got?.ready) return; remember('order', got.head, got.map); onUse(got.lines); setOpen(false); setData(null) }}>{t('pt.sheet.use')}</Button></div>
}
