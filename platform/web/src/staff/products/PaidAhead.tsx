// Suppliers that were paid before their bill came: the bill is named here, so nobody pays it a second time.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Dialog, Outcome, Section, Table, thumb } from '../../ui/index.tsx'
import { may, useMe } from '../me.ts'
import { nice } from '../office/parts.tsx'
import { PickBills, payable, restOf, settles } from '../store/PickBills.tsx'

function Name({ line, bills, done }: { line: Row; bills: Row[]; done: () => void }) {
  const me = useMe(), act = useDo(done), fits = payable(bills, line.amount), same = fits.filter(b => b.amount === -line.amount), [paid, set] = useState<string[]>(same.length === 1 ? [same[0].id] : []), [part, setPart] = useState(false)
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run('bank.bills', { bank: line.id, bills: paid, ...(part && restOf(fits, paid, line.amount) ? { part } : {}) }) }}><p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="min-w-0 break-words">{line.reference} · {date(line.day)}</span><b className="text-lg">{money(line.amount, me.currency)}</b></p>
    <p className="text-sm">{t(fits.length ? 'ph.how' : 'ph.nobill')}</p><PickBills bills={fits} amount={line.amount} paid={paid} set={set} part={part} setPart={setPart} />
    <Outcome of={{ error: nice(act.error, me.currency), result: null }} />{fits.length > 0 && <Button type="submit" className={thumb} busy={act.busy} disabled={!settles(fits, paid, line.amount, part)}>{t('ph.go')}</Button>}</form>
}
export function PaidAhead({ rows, bills, reload }: { rows: Row[]; bills: Row[]; reload: () => void }) {
  const me = useMe(), [on, setOn] = useState<Row | null>(null), mine = may(me, 'bank.bills')
  return rows.length ? <Section title={t('ph.title')}><p className="text-sm">{t('ph.what')}</p><Table caption={t('ph.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.reference'), cell: r => <span className="break-words">{r.reference}</span> }, { at: 'side', head: t('f.amount'), cell: r => <b className="whitespace-nowrap">{money(r.amount, me.currency)}</b>, num: true }, { at: 'note', head: t('f.day'), cell: r => date(r.day) }, { at: 'note', head: t('f.note'), cell: r => <span className="break-words">{r.note}</span> }, ...(mine ? [{ at: 'end' as const, head: '', cell: (r: Row) => <Button look="plain" size="sm" onClick={() => setOn(r)}>{t('ph.choose')}</Button> }] : [])]} />
    <Dialog open={!!on} onClose={() => setOn(null)} title={t('ph.choose')}>{on && <Name key={on.id} line={on} bills={bills} done={() => { setOn(null); reload() }} />}</Dialog></Section> : null
}
