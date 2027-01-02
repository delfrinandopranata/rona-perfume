// The bills of one supplier that a bank line paid. They have to add up to the line.
import type { Row } from '../../lib/api.ts'
import { money } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Check, Notice } from '../../ui/index.tsx'
import { useMe } from '../me.ts'

/** The bills that a line of `amount` can have paid, those of exactly that amount first. Money that came in pays back credit notes. */
export const payable = (bills: Row[], amount: number) => bills.filter(b => amount < 0 || b.amount < 0).sort((a, b) => Number(b.amount === -amount) - Number(a.amount === -amount))
export const sumOf = (bills: Row[], paid: string[]) => bills.reduce((a, b) => paid.includes(b.id) ? a + b.amount : a, 0)
export function PickBills({ bills, amount, paid, set }: { bills: Row[]; amount: number; paid: string[]; set: (ids: string[]) => void }) {
  // One supplier's bills go out in one transfer, so the first one chosen leaves only that supplier's.
  const me = useMe(), side = amount < 0 ? 1 : -1, chosen = bills.find(b => paid.includes(b.id)), sum = sumOf(bills, paid), shown = chosen ? bills.filter(b => b.supplier === chosen.supplier) : bills
  return <>{bills.length > 0 && <fieldset><legend className="text-sm font-bold">{t(side > 0 ? 'bu.bills' : 'bu.credits')}</legend><div className="max-h-[40dvh] overflow-y-auto">{shown.map(b => <Check key={b.id} className="border-b border-line [&>span]:flex [&>span]:flex-1 [&>span]:flex-wrap [&>span]:justify-between [&>span]:gap-x-3" label={<><span className="min-w-0 break-words">{b.label}{b.amount < 0 && ' · ' + t('pt.credit')}</span><b>{money(b.amount, me.currency)}</b></>} checked={paid.includes(b.id)} onChange={e => set(e.target.checked ? [...paid, b.id] : paid.filter(i => i !== b.id))} />)}</div></fieldset>}
    {chosen && sum !== -amount && <Notice tone="warn">{t('bu.bills.gap', { sum: money(sum * side, me.currency), amount: money(Math.abs(amount), me.currency) })}</Notice>}</>
}
