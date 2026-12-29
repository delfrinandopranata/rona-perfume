// The closing slip of one shift, on the paper of the receipt printer.
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Ready } from '../../ui/index.tsx'

const Line = ({ name, value, bold }: { name: ReactNode; value: ReactNode; bold?: boolean }) => <div className={'flex justify-between gap-3' + (bold ? ' font-bold' : '')}><dt className="min-w-0 break-words">{name}</dt><dd className="shrink-0">{value}</dd></div>
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="grid gap-1 border-t border-dashed border-black pt-2"><h2 className="font-bold">{title}</h2><dl className="grid gap-1 tabular-nums">{children}</dl></section>
export default function Slip({ params }: { params: Params }) {
  useLang(); const d = useView('slip', { id: params.id })
  return <Ready of={d}>{s => { const cash = (n: number) => money(n, s.currency), took = s.took as Row[], back = s.back as Row[], moves = s.moves as Row[], later = s.later as Row[], sum = (l: Row[]) => l.reduce((a, r) => a + r.amount, 0), inCash = sum(took.filter(r => r.kind === 'cash')), outCash = sum(back.filter(r => r.kind === 'cash')), kind = (r: Row) => t('v.kind.' + r.kind)
    return <div className="grid justify-items-center gap-5"><div className="no-print flex w-full max-w-sm flex-wrap gap-3"><Button onClick={() => window.print()}>{t('print')}</Button><Button look="quiet" asChild><Link href="/staff/shifts">{t('cl.back')}</Link></Button></div>
      <article className="receipt grid w-full max-w-[19rem] gap-3 bg-white p-4 text-sm text-black" aria-label={t('cl.open')}><header className="text-center"><h1 className="font-display text-2xl">{t('cl.open')}</h1><p>{s.seller}</p><p className="font-bold">{s.store} · {s.till}</p><p>{date(s.day)}</p></header>
        <dl className="grid gap-1"><Line name={t('sh.cashier')} value={s.cashier} />{s.closer && <Line name={t('sh.by', { name: s.closer })} value="" />}<Line name={t('cl.from')} value={dateTime(s.opened, s.tz)} /><Line name={t('sh.closed')} value={dateTime(s.closed, s.tz)} /></dl>
        <Part title={t('cl.took')}>{took.map(r => <Line key={r.kind + r.gift} name={`${r.gift ? t('cl.gift', { kind: kind(r) }) : kind(r)} × ${num(r.n)}`} value={cash(r.amount)} />)}<Line bold name={t('till.total')} value={cash(sum(took))} /><Line name={t('cl.receipts')} value={num(s.receipts)} /></Part>
        <Part title={t('cl.refunds')}>{back.length ? back.map(r => <Line key={r.kind} name={`${kind(r)} × ${num(r.n)}`} value={cash(r.amount)} />) : <Line name={t('cl.none')} value={cash(0)} />}</Part>
        <Part title={t('cl.drawer')}><Line name={t('cl.float')} value={cash(s.float_amount)} /><Line name={t('cl.cash')} value={cash(inCash)} />{outCash > 0 && <Line name={t('cl.cashback')} value={cash(-outCash)} />}{moves.map(m => <Line key={m.id} name={<>{kind(m)}<span className="block text-xs">{m.reason}</span></>} value={cash(m.kind === 'paid_in' ? m.amount : -m.amount)} />)}
          <Line bold name={t('sh.expected')} value={cash(s.expected)} /><Line bold name={t('ct.counted')} value={cash(s.counted)} /><Line bold name={t('ct.diff')} value={cash(s.counted - s.expected)} />{s.note && <Line name={s.note} value="" />}</Part>
        {later.length > 0 && <Part title={t('cl.later')}>{later.map(m => <Line key={m.id} name={<>{date(m.at, s.tz)}<span className="block text-xs">{m.reason}</span></>} value={cash(m.amount)} />)}</Part>}
        <p className="mt-8 border-t border-black pt-1 text-xs">{t('cl.sign')}</p></article></div> }}</Ready>
}
