// The bills of one supplier that a bank line paid. They have to add up to the line.
import type { Row } from '../../lib/api.ts'
import { money } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Check, Notice } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

/** The bills that a line of `amount` can have paid, those of exactly that amount first. Money that came in pays back credit notes. */
export const payable = (bills: Row[], amount: number) => bills.filter(b => amount < 0 || b.amount < 0).sort((a, b) => Number(b.amount === -amount) - Number(a.amount === -amount))
export const sumOf = (bills: Row[], paid: string[]) => bills.reduce((a, b) => paid.includes(b.id) ? a + b.amount : a, 0)
/** What stays open when `amount` pays only a part of the one bill chosen, or 0 when it can't be a part. */
export const restOf = (bills: Row[], paid: string[], amount: number) => { const due = bills.filter(b => paid.includes(b.id) && b.amount > 0), rest = sumOf(bills, paid) + amount; return amount < 0 && due.length === 1 && rest > 0 && rest < due[0].amount ? rest : 0 }
export const settles = (bills: Row[], paid: string[], amount: number, part: boolean) => paid.length > 0 && (sumOf(bills, paid) === -amount || part && restOf(bills, paid, amount) > 0)
export function PickBills({ bills, amount, paid, set, part, setPart }: { bills: Row[]; amount: number; paid: string[]; set: (ids: string[]) => void; part: boolean; setPart: (on: boolean) => void }) {
  // One supplier's bills go out in one transfer, so the first one chosen leaves only that supplier's.
  const me = useMe(), side = amount < 0 ? 1 : -1, chosen = bills.find(b => paid.includes(b.id)), sum = sumOf(bills, paid), rest = restOf(bills, paid, amount), shown = chosen ? bills.filter(b => b.supplier === chosen.supplier) : bills
  return <>{bills.length > 0 && <fieldset><legend className="text-sm font-bold">{t(side > 0 ? 'bu.bills' : 'bu.credits')}</legend><div className="max-h-[40dvh] overflow-y-auto">{shown.map(b => <Check key={b.id} className="border-b border-line [&>span]:flex [&>span]:flex-1 [&>span]:flex-wrap [&>span]:justify-between [&>span]:gap-x-3" label={<><span className="min-w-0 break-words">{b.label}{b.amount < 0 && ' · ' + t('pt.credit')}</span><b>{money(b.amount, me.currency)}</b></>} checked={paid.includes(b.id)} onChange={e => set(e.target.checked ? [...paid, b.id] : paid.filter(i => i !== b.id))} />)}</div></fieldset>}
    {rest > 0 && <Check label={t('bu.part', { rest: money(rest, me.currency) })} checked={part} onChange={e => setPart(e.target.checked)} />}
    {chosen && sum !== -amount && !(part && rest > 0) && <Notice tone="warn">{t('bu.bills.gap', { sum: money(sum * side, me.currency), amount: money(Math.abs(amount), me.currency) })}</Notice>}</>
}
