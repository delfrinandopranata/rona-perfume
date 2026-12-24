import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go, useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Notice, Ready, problem } from '../../ui/index.tsx'
import { volume } from '../parts/index.tsx'

const mask = (r: string | null) => r ? '•••' + r.slice(-4) : ''
/** The first print follows the sale. Every later print is recorded and marked as a copy. */
export default function Receipt({ params }: { params: Params }) {
  useLang(); const fresh = useUrl().includes('sale=1'), d = useView('order', { id: params.id }), log = useDo(), [copy, setCopy] = useState(!fresh)
  const print = async () => { if (copy && !(await log.run('receipt.reprint', { id: params.id }))) return; window.print(); setCopy(true); if (fresh) go(`/staff/orders/${params.id}/receipt`, true) }
  return <Ready of={d}>{o => { const lines = o.lines as Row[], paid = (o.tenders as Row[]).filter(x => x.state === 'confirmed'), off = lines.reduce((a, l) => a + l.discount, 0); return <div className="grid justify-items-center gap-5">
    <div className="no-print flex w-full max-w-sm flex-wrap gap-3">{fresh && <Notice tone="good" title={t('rc.sold')}>{o.number}</Notice>}{log.error && <Notice tone="bad">{problem(log.error)}</Notice>}<Button busy={log.busy} onClick={print}>{t(copy ? 'rc.copy' : 'print')}</Button><Button look="plain" asChild><Link href="/staff/till">{t('rc.nextsale')}</Link></Button><Button look="quiet" asChild><Link href={'/staff/orders/' + o.id}>{t('rc.order')}</Link></Button></div>
    <article className="grid w-full max-w-[19rem] gap-3 bg-white p-4 text-sm text-black print:max-w-[72mm] print:p-0" aria-label={t('rc.title')}><header className="text-center"><p className="font-display text-3xl">Rona</p><p>{o.seller}</p>{copy && <p className="font-bold uppercase">{t('rc.iscopy')}</p>}</header>
      <p className="flex justify-between gap-2"><span>{o.number}</span><span>{date(o.day)}</span></p><ul className="grid gap-1 border-y border-dashed border-black py-2">{lines.map(l => <li key={l.id} className="flex justify-between gap-3"><span>{num(l.qty)} × {l.name} {volume(l.volume_ul)}</span><span className="tabular-nums">{money(l.unit * l.qty, o.currency)}</span></li>)}</ul>
      <dl className="grid gap-1 tabular-nums">{([[t('till.discount'), off ? -off : 0], [t('rc.delivery'), o.fee]] as [string, number][]).filter(([, n]) => n).map(([k, n]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{money(n, o.currency)}</dd></div>)}<div className="flex justify-between text-lg font-bold"><dt>{t('till.total')}</dt><dd>{money(o.total, o.currency)}</dd></div><div className="flex justify-between"><dt>{t('rc.tax')}</dt><dd>{money(o.tax, o.currency)}</dd></div>{paid.map(p => <div key={p.id} className="flex justify-between"><dt>{t('v.kind.' + p.kind)} {mask(p.reference)}</dt><dd>{money(p.amount, o.currency)}</dd></div>)}</dl>
      <p className="border-t border-dashed border-black pt-2 text-center text-xs">{t('demo')}</p></article></div> }}</Ready>
}
