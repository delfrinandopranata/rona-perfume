// What a bank line was for when no buyer's payment and no payout stands behind it.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Check, Field, Input, Notice, Outcome, Select, thumb } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { nice } from '../office/parts.tsx'

const into = ['cash', 'supplier', 'consignment', 'owner', 'other'], out = ['supplier', 'rent', 'salary', 'utilities', 'marketing', 'delivery', 'tax', 'refund', 'consignment', 'cash', 'fee', 'owner', 'other']
/** Payments already in the books need no note, because the record says what they were. */
const told = ['cash', 'refund', 'consignment']
export function BankUse({ line, outgoing, done }: { line: Row; outgoing: Row[]; done: () => void }) {
  const me = useMe(), act = useDo(done), same = outgoing.filter(o => o.amount === -line.amount), [as, setAs] = useState(same.length === 1 ? same[0].kind as string : ''), [target, setTarget] = useState(same.length === 1 ? same[0].id as string : ''), [note, setNote] = useState(''), [paid, setPaid] = useState<string[]>(same.length === 1 && same[0].kind === 'supplier' ? [same[0].id] : [])
  // One supplier's bills go out in one transfer, so the first one chosen leaves only that supplier's.
  const side = line.amount < 0 ? 1 : -1, bills = as === 'supplier' ? outgoing.filter(o => o.kind === 'supplier' && (side > 0 || o.amount < 0)).sort((a, b) => Number(b.amount === -line.amount) - Number(a.amount === -line.amount)) : [], chosen = bills.filter(b => paid.includes(b.id)), sum = chosen.reduce((a, b) => a + b.amount, 0), shown = chosen.length ? bills.filter(b => b.supplier === chosen[0].supplier) : bills
  const booked = as === 'refund' || as === 'consignment', fits = same.filter(o => o.kind === as), pick = (v: string) => { const one = same.filter(o => o.kind === v); setAs(v); setTarget(one.length === 1 ? one[0].id : '') }, ready = as && (booked ? fits.some(o => o.id === target) : chosen.length ? sum === -line.amount : told.includes(as) || note.trim())
  const send = () => as === 'fee' ? act.run('bank.match', { bank: line.id, targets: [], fee: -line.amount, note: note.trim() }) : act.run('bank.book', { bank: line.id, as, ...(booked ? { target } : {}), ...(chosen.length ? { bills: chosen.map(b => b.id) } : {}), ...(note.trim() ? { note: note.trim() } : {}) })
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send() }}><p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="min-w-0 break-words">{line.reference} · {date(line.day)}</span><b className="text-lg">{money(line.amount, me.currency)}</b></p>
    <Field label={t(line.amount < 0 ? 'bu.out' : 'bu.in')} hint={as ? t(`bu.${as}.${line.amount < 0 ? 'out' : 'in'}`) : undefined}><Select value={as} onChange={e => pick(e.target.value)}><option value="">{t('choose')}</option>{(line.amount < 0 ? out : into).map(k => <option key={k} value={k}>{t('bu.' + k)}</option>)}</Select></Field>
    {booked && (fits.length ? <Field label={t('bu.which')}><Select value={target} onChange={e => setTarget(e.target.value)}><option value="">{t('choose')}</option>{fits.map(o => <option key={o.id} value={o.id}>{o.label} · {date(o.day)} · {money(Math.abs(o.amount), me.currency)}</option>)}</Select></Field> : <Notice tone="warn">{t('bu.none')}</Notice>)}
    {bills.length > 0 && <fieldset><legend className="text-sm font-bold">{t(side > 0 ? 'bu.bills' : 'bu.credits')}</legend><div className="max-h-[40dvh] overflow-y-auto">{shown.map(b => <Check key={b.id} className="border-b border-line [&>span]:flex [&>span]:flex-1 [&>span]:flex-wrap [&>span]:justify-between [&>span]:gap-x-3" label={<><span className="min-w-0 break-words">{b.label}{b.amount < 0 && ' · ' + t('pt.credit')}</span><b>{money(b.amount, me.currency)}</b></>} checked={paid.includes(b.id)} onChange={e => setPaid(e.target.checked ? [...paid, b.id] : paid.filter(i => i !== b.id))} />)}</div></fieldset>}
    {chosen.length > 0 && sum !== -line.amount && <Notice tone="warn">{t('bu.bills.gap', { sum: money(sum * side, me.currency), amount: money(Math.abs(line.amount), me.currency) })}</Notice>}
    {as && !booked && <Field label={t('f.note')} hint={bills.length && !chosen.length ? t('bu.bills.no') : undefined} optional={told.includes(as) || chosen.length > 0}><Input maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></Field>}
    <Outcome of={{ error: nice(act.error, me.currency), result: null }} /><Button type="submit" className={thumb} busy={act.busy} disabled={!ready}>{t('bu.go')}</Button></form>
}
