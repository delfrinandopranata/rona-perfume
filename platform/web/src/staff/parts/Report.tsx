// Choosing a report file and saying which of its columns is what. The first lines and the totals show what will be sent.
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { date, fromWall, homeZone, money, num, volume } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Check, Field, Input, Notice, Select, Table } from '../../ui/index.tsx'
import { amountOf, bankLines, bankMap, costs, dayOf, goodsLines, goodsMap, headerOf, named, orderLines, orderOf, packLines, priceLines, payLines, payMap, readReport, recall, remember, renamed, saleFile, saleLines, saleMap, statusOf, suggest, trackLines } from './report.ts'
import type { BankMap, Cell, Goods, GoodsMap, Left, Order, Pack, PackMap, PayMap, Priced, SaleMap, Sheet, Wish } from './report.ts'

// Each form below guesses its columns in a layout effect, so the person never sees them empty for a moment first.
export interface Loaded { rows: Cell[][]; from: number; head: string[] }
/** The file, its sheet and the row with the column names. */
export function ReportFile({ onData, what }: { onData: (d: Loaded | null) => void; what?: string }) {
  const [sheets, setSheets] = useState<Sheet[]>([]), [at, setAt] = useState(0), [top, setTop] = useState(0), [bad, setBad] = useState(false), rows = sheets[at]?.rows
  const show = (all: Sheet[], n: number, row = all[n] ? headerOf(all[n].rows) : 0) => { setSheets(all); setAt(n); setTop(row); const r = all[n]?.rows; onData(r ? { rows: r, from: row + 1, head: (r[row] ?? []).map(String) } : null) }
  const load = async (f?: File) => { setBad(false); if (!f) return show([], 0); try { const all = await readReport(await f.arrayBuffer()); show(all, all.reduce((a, s, i) => s.rows.length > all[a].rows.length ? i : a, 0)) } catch { setBad(true); show([], 0) } }
  return <><Field label={t('rp.file')} hint={what ?? t('rp.file.what')} error={bad ? t('rp.unread') : undefined}><Input type="file" accept=".csv,.txt,.tsv,.xlsx,text/csv" className="py-2" onChange={e => load(e.target.files?.[0])} /></Field>
    {rows && <div className="grid gap-4 sm:grid-cols-2">{sheets.length > 1 && <Field label={t('rp.sheet')}><Select value={at} onChange={e => show(sheets, +e.target.value)}>{sheets.map((s, i) => <option key={i} value={i}>{s.name}</option>)}</Select></Field>}
      <Field label={t('rp.head')}><Select value={top} onChange={e => show(sheets, at, +e.target.value)}>{rows.slice(0, 40).map((r, i) => <option key={i} value={i}>{i + 1}: {r.filter(c => c !== '').join(', ').slice(0, 60)}</option>)}</Select></Field></div>}</>
}
const Column = ({ label, head, value, onChange, optional }: { label: ReactNode; head: string[]; value: number; onChange: (n: number) => void; optional?: boolean }) => <Field label={label} optional={optional}><Select value={value} onChange={e => onChange(+e.target.value)}><option value={-1}>{t('choose')}</option>{head.map((h, i) => <option key={i} value={i}>{h || t('rp.column', { n: i + 1 })}</option>)}</Select></Field>
const Days = ({ value, onChange }: { value: Order; onChange: (o: Order) => void }) => <Field label={t('rp.order')}><Select value={value} onChange={e => onChange(e.target.value as Order)}><option value="dmy">{t('rp.dmy')}</option><option value="mdy">{t('rp.mdy')}</option></Select></Field>
/** The order of day and month, and whether only a person can tell. */
const dates = (rows: Cell[][], from: number, at: number, chosen: Order): [Order, boolean] => { const c = at < 0 ? [] : rows.slice(from).map(r => r[at] ?? ''), known = orderOf(c); return [known || chosen, !known && c.some(x => dayOf(x, 'dmy') !== dayOf(x, 'mdy'))] }
/** Rows that will not be sent are shown, and a person has to agree to leave them out. */
function LeftOut({ left, ok, onOk }: { left: Left[]; ok: boolean; onOk: (v: boolean) => void }) {
  if (!left.length) return null
  return <Notice tone="warn" title={t('rp.left', { n: num(left.length) })}><ul className="grid gap-1 text-sm">{left.slice(0, 5).map(l => <li key={l.row} className="break-words">{l.text}</li>)}{left.length > 5 && <li>{t('rp.others', { n: num(left.length - 5) })}</li>}</ul><Check label={t('rp.leave')} checked={ok} onChange={e => onOk(e.target.checked)} /></Notice>
}

export interface BankRows { rows: { day: string; reference: string; amount: number }[]; ready: boolean; head: string[]; map: unknown }
export function BankColumns({ data, currency, onRows }: { data: Loaded; currency: string; onRows: (r: BankRows) => void }) {
  const { rows, from, head } = data, [two, setTwo] = useState(false), [map, setMap] = useState<BankMap>(bankMap), [order, setOrder] = useState<Order>('dmy'), [ok, setOk] = useState(false), put = (o: Partial<BankMap>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => {
    const was = recall<{ two: boolean; map: BankMap; order: Order }>('bank', head); setOk(false); if (was) { setTwo(was.two); setMap(was.map); setOrder(was.order); return }
    const into = suggest(head, /kredit|credit|masuk|deposit/i), out = suggest(head, /debi?t|debet|keluar|withdraw/i), both = into >= 0 && out >= 0 && into !== out; setTwo(both); setOrder('dmy')
    setMap({ day: suggest(head, /\b(tgl|tanggal|tarikh|date)\b/i), ref: suggest(head, /keterangan|uraian|deskripsi|description|butiran|remark|detail|reference|referensi|rujukan/i), amount: both ? -1 : suggest(head, /^(?!.*(saldo|balance|baki)).*(mutasi|nominal|jumlah|amount|amaun)/i), mark: both ? -1 : into === out ? into : -1, into: both ? into : -1, out: both ? out : -1 })
  }, [data])
  const [use, slash] = dates(rows, from, map.day, order)
  const set = map.day >= 0 && map.ref >= 0 && (two ? map.into >= 0 && map.out >= 0 : map.amount >= 0), got = useMemo(() => set ? bankLines(rows, from, map, use, currency) : { rows: [], left: [] }, [data, map, use, set, currency]), ready = set && got.rows.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ rows: got.rows, ready, head, map: { two, map, order } }), [got, ready])
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('of.day')} head={head} value={map.day} onChange={day => put({ day })} /><Column label={t('rp.words')} head={head} value={map.ref} onChange={ref => put({ ref })} />
    <Field label={t('rp.how')} className="sm:col-span-2"><Select value={two ? 2 : 1} onChange={e => { setTwo(e.target.value === '2'); put({ amount: -1, mark: -1, into: -1, out: -1 }) }}><option value={1}>{t('rp.one')}</option><option value={2}>{t('rp.two')}</option></Select></Field>
    {two ? <><Column label={t('rp.into')} head={head} value={map.into} onChange={into => put({ into })} /><Column label={t('rp.out')} head={head} value={map.out} onChange={out => put({ out })} /></> : <><Column label={t('f.amount')} head={head} value={map.amount} onChange={amount => put({ amount })} /><Column label={t('rp.mark')} optional head={head} value={map.mark} onChange={mark => put({ mark })} /></>}
    {slash && <Days value={order} onChange={o => { setOk(false); setOrder(o) }} />}</div>
    {got.rows.length > 0 && <><Table caption={t('rp.first')} rows={got.rows.slice(0, 3).map((r, i) => ({ ...r, i }))} id={r => String(r.i)} cols={[{ at: 'lead', head: t('rp.words'), cell: r => r.reference }, { at: 'note', head: t('of.day'), cell: r => date(r.day) }, { at: 'side', head: t('f.amount'), num: true, cell: r => money(r.amount, currency) }]} />
      <p className="font-bold">{t('rp.sum', { n: num(got.rows.length), into: money(got.rows.reduce((a, r) => a + Math.max(0, r.amount), 0), currency), out: money(got.rows.reduce((a, r) => a - Math.min(0, r.amount), 0), currency) })}</p></>}
    <LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}

export interface PayRows { lines: { order: string; kind: string; amount: number }[]; ready: boolean; head: string[]; map: unknown }
export function PayColumns({ data, currency, kinds, onRows }: { data: Loaded; currency: string; kinds: [string, string][]; onRows: (r: PayRows) => void }) {
  const { rows, from, head } = data, [wide, setWide] = useState(true), [map, setMap] = useState<PayMap>(payMap), [ok, setOk] = useState(false), put = (o: Partial<PayMap>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => {
    const was = recall<{ wide: boolean; map: PayMap }>('payout', head); setOk(false); if (was) { setWide(was.wide); setMap(was.map); return }
    const type = suggest(head, /fee name|transaction type|jenis|tipe|\btype\b/i), amount = suggest(head, /^(jumlah|amount|nominal|amaun)\b/i), long = type >= 0 && amount >= 0
    setWide(!long); setMap({ ...payMap, order: suggest(head, /(pesanan|order).*(id|no|number|sn)\b|(no|nomor|nombor|id)\b.*(pesanan|order)|^pesanan$|^order$/i), ...(long ? { type, amount } : {}) })
  }, [data])
  const sums = useMemo(() => head.flatMap((h, i) => { if (i === map.order) return []; const v = rows.slice(from).map(r => r[i] ?? '').filter(c => c !== '' && c !== '-'), n = v.map(c => amountOf(c, currency)); return v.length && n.every(x => x !== null && Math.abs(x) <= 1e10) && n.some(Boolean) ? [{ i, name: h || t('rp.column', { n: i + 1 }), sum: n.reduce<number>((a, x) => a + x!, 0) }] : [] }), [data, map.order, currency])
  const types = useMemo(() => map.type < 0 ? [] : [...new Set(rows.slice(from).map(r => String(r[map.type] ?? '').trim()).filter(Boolean))].slice(0, 60), [data, map.type])
  const set = map.order >= 0 && (wide ? Object.values(map.kinds).some(Boolean) : map.type >= 0 && map.amount >= 0), got = useMemo(() => set ? payLines(rows, from, map, wide, currency) : { lines: [], left: [] }, [data, map, wide, set, currency]), ready = set && got.lines.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ lines: got.lines, ready, head, map: { wide, map } }), [got, ready])
  const Kind = ({ name, value, note, onChange }: { name: string; value: string; note?: string; onChange: (v: string) => void }) => <Field label={name} hint={note}><Select value={value} onChange={e => onChange(e.target.value)}><option value="">{t(wide ? 'rp.skip' : 'rp.unknown')}</option>{kinds.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select></Field>
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('rp.orderno')} head={head} value={map.order} onChange={order => put({ order, kinds: Object.fromEntries(Object.entries(map.kinds).filter(([k]) => +k !== order)) })} /><Field label={t('rp.shape')}><Select value={wide ? 'wide' : 'long'} onChange={e => { setWide(e.target.value === 'wide'); put({}) }}><option value="wide">{t('rp.wide')}</option><option value="long">{t('rp.long')}</option></Select></Field>
    {!wide && <><Column label={t('f.kind')} head={head} value={map.type} onChange={type => put({ type, types: {} })} /><Column label={t('f.amount')} head={head} value={map.amount} onChange={amount => put({ amount })} /></>}</div>
    {map.order >= 0 && (wide ? sums.length > 0 : types.length > 0) && <fieldset className="grid gap-3 border-t border-line pt-3"><legend className="sr-only">{t('rp.each')}</legend><p className="text-sm text-soft" aria-hidden>{t('rp.each')}</p><div className="grid gap-4 sm:grid-cols-2">{wide ? sums.map(c => <div key={c.i}>{Kind({ name: c.name, note: t('rp.colsum', { amount: money(c.sum, currency) }), value: map.kinds[c.i] ?? '', onChange: v => put({ kinds: { ...map.kinds, [c.i]: v } }) })}</div>) : types.map(x => <div key={x}>{Kind({ name: x, value: map.types[x] ?? '', onChange: v => put({ types: { ...map.types, [x]: v } }) })}</div>)}</div></fieldset>}
    {got.lines.some(l => costs.has(l.kind)) && <Check label={t('rp.minus')} checked={map.minus} onChange={e => put({ minus: e.target.checked })} />}
    <LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}

export interface SaleRows { csv: string; lines: number; ready: boolean; head: string[]; map: unknown }
/** An order export. The file for the server is made here from the chosen columns, so names, phones and addresses of buyers stay on this device. */
export function SaleColumns({ data, shop, currency, onRows }: { data: Loaded; shop: { route: string; shop: string; provider: string }; currency: string; onRows: (r: SaleRows) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState<SaleMap>(saleMap), [order, setOrder] = useState<Order>('dmy'), [ok, setOk] = useState(false), put = (o: Partial<SaleMap>) => { setOk(false); setMap(m => ({ ...m, ...o })) }, pickup = shop.provider === 'blibli', use = 'orders.' + shop.provider
  const told = (at: number) => at < 0 ? [] : [...new Set(rows.slice(from).map(r => String(r[at] ?? '').trim()).filter(Boolean))].slice(0, 40), guess = (at: number, was: Record<string, string> = {}) => Object.fromEntries(told(at).map(s => [s, was[s] ?? statusOf(s)]))
  useLayoutEffect(() => {
    const was = recall<{ map: SaleMap; order: Order }>(use, head); setOk(false); if (was) { setMap({ ...was.map, statuses: guess(was.map.status, was.map.statuses) }); setOrder(was.order); return }
    const status = suggest(head, /^(order )?status|status (pesanan|order)/i); setOrder('dmy')
    setMap({ ...saleMap, status, statuses: guess(status), order: suggest(head, /(pesanan|order).*(id|no|number|sn)\b|(no|nomor|nombor|id)\b.*(pesanan|order)/i), item: suggest(head, /(product|item|produk).*(id|sku)\b|\bsku\b/i), variation: suggest(head, /(variation|variasi|sku|model).*\bid\b/i), units: suggest(head, /quantity|jumlah|kuantiti|\bqty\b/i), due: suggest(head, /ship.*(by|before|deadline)|(batas|tarikh akhir|sebelum).*(kirim|hantar)/i), pickup: pickup ? suggest(head, /pick ?up/i) : -1 })
  }, [data, shop.provider])
  const states = told(map.status), [days, slash] = dates(rows, from, map.due, order), set = map.order >= 0 && map.item >= 0 && map.units >= 0 && map.amount >= 0 && map.status >= 0 && (!pickup || map.pickup >= 0) && states.every(s => map.statuses[s])
  const got = useMemo(() => set ? saleLines(rows, from, map, days, currency, pickup, w => new Date(fromWall(w, homeZone())).toISOString()) : { lines: [], left: [], skipped: 0 }, [data, map, days, set, currency, pickup]), ready = set && got.lines.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ csv: got.lines.length ? saleFile(shop.route, shop.shop, currency, got.lines) : '', lines: got.lines.length, ready, head, map: { use, map, order } }), [got, ready])
  const col = (k: 'order' | 'item' | 'variation' | 'units' | 'amount' | 'line' | 'pickup' | 'due', label: string, optional = false) => <Column label={label} optional={optional} head={head} value={map[k]} onChange={n => put({ [k]: n })} />
  return <><div className="grid gap-4 sm:grid-cols-2">{col('order', t('rp.orderno'))}{col('item', t('rp.item'))}{col('variation', t('rp.variation'), true)}{col('units', t('rp.units'))}{col('amount', t('rp.price'))}
    <Field label={t('rp.priceof')}><Select value={map.whole ? 1 : 0} onChange={e => put({ whole: e.target.value === '1' })}><option value={0}>{t('rp.perunit')}</option><option value={1}>{t('rp.perrow')}</option></Select></Field>
    {pickup && col('pickup', t('ch.pickup'))}{col('line', t('rp.line'), true)}{col('due', t('rp.due'), true)}{slash && <Days value={order} onChange={o => { setOk(false); setOrder(o) }} />}
    <Column label={t('rp.status')} head={head} value={map.status} onChange={status => put({ status, statuses: guess(status) })} /></div>
    {states.length > 0 && <fieldset className="grid gap-3 border-t border-line pt-3"><legend className="sr-only">{t('rp.states')}</legend><p className="text-sm text-soft" aria-hidden>{t('rp.states')}</p><div className="grid gap-4 sm:grid-cols-2">{states.map(s => <Field key={s} label={s}><Select value={map.statuses[s] ?? ''} onChange={e => put({ statuses: { ...map.statuses, [s]: e.target.value } })}><option value="">{t('choose')}</option><option value="new">{t('rp.take')}</option><option value="cancelled">{t('rp.cancelled')}</option><option value="skip">{t('rp.leaveout')}</option></Select></Field>)}</div></fieldset>}
    {got.lines.length > 0 && <><Table caption={t('rp.first')} rows={got.lines.slice(0, 3)} id={l => l.order + l.line} cols={[{ at: 'lead', head: t('rp.orderno'), cell: l => l.order }, { at: 'note', head: t('rp.item'), cell: l => `${l.item}${l.variation && ' / ' + l.variation} × ${num(l.units)}` }, { at: 'side', head: t('rp.perunit'), num: true, cell: l => money(l.amount, currency) }]} />
      <p className="font-bold">{t('rp.sales', { n: num(got.lines.length), orders: num(new Set(got.lines.map(l => l.order)).size), skipped: num(got.skipped) })}</p></>}
    <LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}

export interface GoodsRows { lines: Goods[]; ready: boolean; head: string[]; map: unknown }
/** A shop's product list, with our own code beside each item. */
export function GoodsColumns({ data, provider, currency, onRows }: { data: Loaded; provider: string; currency: string; onRows: (r: GoodsRows) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState<GoodsMap>(goodsMap), [ok, setOk] = useState(false), use = 'goods.' + provider, pickup = provider === 'blibli'
  useLayoutEffect(() => {
    setOk(false); setMap(recall<GoodsMap>(use, head) ?? { ...goodsMap, item: suggest(head, /(product|produk|item).*\bid\b/i), variation: suggest(head, /(variation|variasi|\bsku|model).*\bid\b/i), title: suggest(head, /(product|produk|item).*(name|nama)|nama (produk|barang)/i), option: suggest(head, /(variation|variasi|model).*(name|nama)|nama variasi/i), code: suggest(head, /seller ?sku|sku (penjual|induk|ref)|kod(e)? variasi/i), price: suggest(head, /price|harga/i), pickup: pickup ? suggest(head, /pick ?up/i) : -1 })
  }, [data, provider])
  const set = map.item >= 0 && map.code >= 0 && map.title >= 0, got = useMemo(() => set ? goodsLines(rows, from, map, currency) : { lines: [], left: [] }, [data, map, set, currency]), ready = set && got.lines.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ lines: got.lines, ready, head, map: { use, map } }), [got, ready])
  const col = (k: keyof GoodsMap, label: string, optional = false) => <Column label={label} optional={optional} head={head} value={map[k]} onChange={n => { setOk(false); setMap(m => ({ ...m, [k]: n })) }} />
  return <><div className="grid gap-4 sm:grid-cols-2">{col('item', t('rp.item'))}{col('variation', t('rp.variation'), true)}{col('title', t('ch.title'))}{col('option', t('rp.option'), true)}{col('code', t('rp.code'))}{col('price', t('ch.price'), true)}{pickup && col('pickup', t('ch.pickup'))}</div>
    {got.lines.length > 0 && <Table caption={t('rp.first')} rows={got.lines.slice(0, 3)} id={l => l.item + '/' + l.variation} cols={[{ at: 'lead', head: t('ch.title'), cell: l => l.title ?? l.item }, { at: 'note', head: t('rp.code'), cell: l => l.code ?? '–' }, { at: 'side', head: t('rp.size'), num: true, cell: l => l.volume_ul ? volume(l.volume_ul) : t('state.unknown') }]} />}
    <LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}

export interface Wanted { name: string; label: string; needed: boolean; form?: 'cash' | 'day'; like?: RegExp }
/** Any sheet, with its columns under our names. */
export function AnyColumns({ data, use, wanted, currency, onText }: { data: Loaded; use: string; wanted: Wanted[]; currency: string; onText: (text: string, map: unknown) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState<Record<string, number>>({}), [order, setOrder] = useState<Order>('dmy'), plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\d]+/gu, '_')
  useLayoutEffect(() => {
    const was = recall<Record<string, number>>(use, head); if (was) return setMap(was); const taken = new Set<number>(), take = (i: number) => { const n = taken.has(i) ? -1 : i; taken.add(n); return n }
    // Our own names and labels first, so that a likeness never takes a column that is named exactly.
    const exact = Object.fromEntries(wanted.map(w => [w.name, take(head.findIndex(h => [w.name, plain(w.label)].includes(plain(h))))])); setMap(Object.fromEntries(wanted.map(w => [w.name, exact[w.name] >= 0 || !w.like ? exact[w.name] : take(suggest(head, w.like))])))
  }, [data, use])
  const dated = wanted.find(w => w.form === 'day'), [days, slash] = dates(rows, from, dated ? map[dated.name] ?? -1 : -1, order), text = useMemo(() => renamed(rows, from, map, Object.fromEntries(wanted.flatMap(w => w.form ? [[w.name, w.form]] : [])), days, currency), [data, map, days, currency, use])
  useEffect(() => onText(text, map), [text])
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{wanted.map(w => <Column key={w.name} label={w.label} optional={!w.needed} head={head} value={map[w.name] ?? -1} onChange={n => setMap(m => ({ ...m, [w.name]: n }))} />)}{slash && <Days value={order} onChange={setOrder} />}</div>
}

/** A payment provider's report ticks the payments that it names. */
export function PaidColumns({ data, paid, currency, onIds }: { data: Loaded; paid: { id: string; reference: string; amount: number }[]; currency: string; onIds: (ids: string[]) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState({ ref: -1, amount: -1 }), got = useMemo(() => map.ref < 0 ? null : named(rows, from, map, paid, currency), [data, map, currency])
  useLayoutEffect(() => setMap(recall<typeof map>('paid', head) ?? { ref: suggest(head, /\b(rrn|reference|referensi|rujukan|ref)\b/i), amount: suggest(head, /^(?!.*(net|bersih|fee|mdr|biaya)).*(amount|nominal|jumlah|amaun|gross)/i) }), [data])
  useEffect(() => { if (got) { onIds(got.ids); if (got.ids.length) remember('paid', head, map) } }, [got])
  const some = (xs: string[]) => xs.slice(0, 8).join(', ') + (xs.length > 8 ? ' ' + t('rp.others', { n: num(xs.length - 8) }) : '')
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('rp.payref')} head={head} value={map.ref} onChange={ref => setMap(m => ({ ...m, ref }))} /><Column label={t('rp.paygross')} optional head={head} value={map.amount} onChange={amount => setMap(m => ({ ...m, amount }))} /></div>
    {got && <Notice tone={got.unknown.length || got.differ.length ? 'warn' : 'good'} title={t('rp.ticked', { n: num(got.ids.length) })}>{got.unknown.length > 0 && <p className="break-words">{t('rp.payunknown', { list: some(got.unknown) })}</p>}{got.differ.length > 0 && <p className="break-words">{t('rp.paydiffer', { list: some(got.differ) })}</p>}</Notice>}</>
}

export interface PriceRows { changes: (Priced & { amount: number })[]; ready: boolean; head: string[]; map: unknown }
/** A price list. The largest changes come first, because a slip in a column or a zero shows there. */
export function PriceColumns({ data, items, currency, name, onRows }: { data: Loaded; items: Priced[]; currency: string; name: (id: string) => string; onRows: (r: PriceRows) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState({ code: -1, price: -1 }), [ok, setOk] = useState(false), put = (o: Partial<typeof map>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => { setOk(false); setMap(recall<typeof map>('prices', head) ?? { code: suggest(head, /\b(sku|kode|kod|code)\b/i), price: suggest(head, /harga|price/i) }) }, [data])
  const set = map.code >= 0 && map.price >= 0, got = useMemo(() => set ? priceLines(rows, from, map, items, currency) : { changes: [], same: 0, left: [] }, [data, map, set, items, currency]), ready = set && got.changes.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ changes: got.changes, ready, head, map }), [got, ready])
  const far = (c: Priced & { amount: number }) => c.now ? Math.abs(Math.log(c.amount / c.now)) : Infinity
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('rp.code')} head={head} value={map.code} onChange={code => put({ code })} /><Column label={t('f.price')} head={head} value={map.price} onChange={price => put({ price })} /></div>
    {set && <p className="font-bold">{t('rp.prices', { n: num(got.changes.length), same: num(got.same) })}</p>}
    {got.changes.length > 0 && <Table caption={t('rp.far')} rows={[...got.changes].sort((a, b) => far(b) - far(a)).slice(0, 10)} id={c => c.id} cols={[{ at: 'lead', head: t('f.name'), cell: c => name(c.id) }, { at: 'note', head: t('rp.was'), cell: c => c.now ? money(c.now, currency) : t('none') }, { at: 'side', head: t('f.price'), num: true, cell: c => <b>{money(c.amount, currency)}</b> }]} />}
    <LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}
/** An order sheet: product, quantity and, where it has one, the cost. */
export function OrderColumns({ data, items, currency, onRows }: { data: Loaded; items: { id: string; code: string }[]; currency: string; onRows: (r: { lines: Wish[]; ready: boolean; head: string[]; map: unknown }) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState({ code: -1, units: -1, cost: -1 }), [ok, setOk] = useState(false), put = (o: Partial<typeof map>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => { setOk(false); setMap(recall<typeof map>('order', head) ?? { code: suggest(head, /\b(sku|kode|kod|code)\b/i), units: suggest(head, /qty|jumlah|bilangan|kuantiti|quantity|units/i), cost: suggest(head, /biaya|modal|kos|cost|harga|price/i) }) }, [data])
  const set = map.code >= 0 && map.units >= 0, got = useMemo(() => set ? orderLines(rows, from, map, items, currency) : { lines: [], left: [], skipped: 0 }, [data, map, set, items, currency]), many = got.lines.length > 300, ready = set && got.lines.length > 0 && !many && (ok || !got.left.length)
  useEffect(() => onRows({ lines: got.lines, ready, head, map }), [got, ready])
  return <><div className="grid gap-4 sm:grid-cols-3"><Column label={t('rp.code')} head={head} value={map.code} onChange={code => put({ code })} /><Column label={t('f.ordered')} head={head} value={map.units} onChange={units => put({ units })} /><Column label={t('f.unit_cost')} head={head} value={map.cost} onChange={cost => put({ cost })} optional /></div>
    {set && <p className="font-bold">{t('rp.wishes', { n: num(got.lines.length), units: num(got.lines.reduce((a, l) => a + l.ordered, 0)), skipped: num(got.skipped) })}</p>}
    {many && <Notice tone="bad">{t('rp.toolong', { max: num(300) })}</Notice>}<LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}
/** A packing list for one order. More than the order waits for is never received. */
export function PackColumns({ data, items, onRows }: { data: Loaded; items: { sku: string; code: string; due: number }[]; onRows: (r: { lots: Pack[]; ready: boolean; head: string[]; map: unknown }) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState<PackMap>({ code: -1, lot: -1, good: -1, damaged: -1, expiry: -1 }), [order, setOrder] = useState<Order>('dmy'), [ok, setOk] = useState(false), put = (o: Partial<PackMap>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => { setOk(false); setMap(recall<PackMap>('pack', head) ?? { code: suggest(head, /\bsku\b|(kode|kod|code).*(produk|product|item|barang)|(produk|product|item|barang).*(kode|kod|code)/i), lot: suggest(head, /\b(lot|batch|bets|kelompok)\b/i), damaged: suggest(head, /rusak|rosak|damage/i), good: head.findIndex(h => /qty|jumlah|bilangan|kuantiti|quantity|units|baik|good/i.test(h) && !/rusak|rosak|damage/i.test(h)), expiry: suggest(head, /expir|kedaluwarsa|kadaluarsa|luput|\bexp\b/i) }) }, [data])
  const [days, slash] = dates(rows, from, map.expiry, order), set = map.code >= 0 && map.lot >= 0 && map.good >= 0, got = useMemo(() => set ? packLines(rows, from, map, days, items) : null, [data, map, days, set, items]), many = !!got && got.lots.length > 300, ready = !!got?.lots.length && !many && !got.over.length && (ok || !got.left.length)
  useEffect(() => onRows({ lots: got?.lots ?? [], ready, head, map }), [got, ready])
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('rp.code')} head={head} value={map.code} onChange={code => put({ code })} /><Column label={t('f.lot')} head={head} value={map.lot} onChange={lot => put({ lot })} /><Column label={t('rp.good')} head={head} value={map.good} onChange={good => put({ good })} /><Column label={t('rp.damaged')} head={head} value={map.damaged} onChange={damaged => put({ damaged })} optional /><Column label={t('f.expiry')} head={head} value={map.expiry} onChange={expiry => put({ expiry })} optional />{slash && <Days value={order} onChange={setOrder} />}</div>
    {got && <p className="font-bold">{t('rp.packed', { lots: num(got.lots.length), units: num(got.units), waits: num(Math.max(0, got.waits)) })}</p>}
    {got && got.over.length > 0 && <Notice tone="bad">{t('rp.over', { list: got.over.slice(0, 10).join(', ') })}</Notice>}{many && <Notice tone="bad">{t('rp.lotsmax', { max: num(300) })}</Notice>}{got && <LeftOut left={got.left} ok={ok} onOk={setOk} />}</>
}
/** Tracking numbers. A shop's report usually lists every order, so rows without a waiting parcel are told but do not stop the rest. */
export function TrackColumns({ data, parcels, onRows }: { data: Loaded; parcels: { id: string; number: string; ext?: string | null }[]; onRows: (r: { lines: { id: string; number: string; tracking: string }[]; ready: boolean; head: string[]; map: unknown }) => void }) {
  const { rows, from, head } = data, [map, setMap] = useState({ order: -1, tracking: -1 }), [ok, setOk] = useState(false), put = (o: Partial<typeof map>) => { setOk(false); setMap(m => ({ ...m, ...o })) }
  useLayoutEffect(() => { setOk(false); setMap(recall<typeof map>('track', head) ?? { order: suggest(head, /order|pesanan/i), tracking: suggest(head, /resi|tracking|awb|consignment|penjejakan/i) }) }, [data])
  const set = map.order >= 0 && map.tracking >= 0, got = useMemo(() => set ? trackLines(rows, from, map, parcels) : { lines: [], left: [] }, [data, map, set, parcels]), ready = set && got.lines.length > 0 && (ok || !got.left.length)
  useEffect(() => onRows({ lines: got.lines, ready, head, map }), [got, ready])
  return <><div className="grid gap-4 sm:grid-cols-2"><Column label={t('rp.orderno')} head={head} value={map.order} onChange={order => put({ order })} /><Column label={t('f.tracking')} head={head} value={map.tracking} onChange={tracking => put({ tracking })} /></div>
    {set && <p className="font-bold">{t('rp.tracked', { n: num(got.lines.length) })}</p>}<LeftOut left={got.left} ok={ok} onOk={setOk} /></>
}
