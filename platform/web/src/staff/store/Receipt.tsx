import { useEffect, useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go, useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Notice, Ready, problem } from '../../ui/index.tsx'
import { Bars } from '../../ui/Bars.tsx'
import { may, useMe } from '../me.ts'
import { useChoices, volume } from '../parts/index.tsx'
import { WedgeReader } from './scan.ts'
import { JoinSale } from './Member.tsx'

const mask = (r: string | null) => r ? '•••' + r.slice(-4) : ''
/** The first print follows the sale. Every later print is recorded and marked as a copy. */
export default function Receipt({ params }: { params: Params }) {
  useLang(); const me = useMe(), pick = useChoices(), url = new URLSearchParams(useUrl().split('?')[1] ?? ''), fresh = url.has('sale'), [change] = useState(() => Math.max(0, Math.floor(+(url.get('change') ?? 0)) || 0)), d = useView('order', { id: params.id }), log = useDo(), [copy, setCopy] = useState(!fresh), [sold] = useState(fresh)
  // The next customer's first product, scanned while this receipt is still open, starts the next sale.
  useEffect(() => { if (!sold) return; const w = new WedgeReader(), f = (e: KeyboardEvent) => { if (document.querySelector('dialog[open]')) return; const code = w.key(e.key, e.timeStamp); if (code) { e.preventDefault(); go('/staff/till?scan=' + encodeURIComponent(code)) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [sold])
  const print = async () => { if (copy && !(await log.run('receipt.reprint', { id: params.id }))) return; window.print(); setCopy(true); if (fresh) go(`/staff/orders/${params.id}/receipt`, true) }
  // What was handed over is not stored, so only the first receipt can name it.
  // The sale is saved whether or not this page loads, so the outcome and the change never wait for it.
  const over = change > 0 && <p role="status" className="text-3xl font-bold tabular-nums">{t('pay.give', { amount: money(change, me.currency) })}</p>
  if (sold && !d.data) return <div className="grid max-w-sm gap-3"><Notice tone="good" title={t('rc.sold')} />{over}<Ready of={d}>{() => null}</Ready></div>
  return <Ready of={d}>{o => { const lines = o.lines as Row[], paid = (o.tenders as Row[]).filter(x => x.state === 'confirmed'), off = lines.reduce((a, l) => a + l.discount, 0), cash = paid.reduce((a, x) => a + (x.kind === 'cash' ? x.amount : 0), 0); return <div className="grid justify-items-center gap-5">
    <div className="no-print grid w-full max-w-sm gap-3">{sold && <Notice tone="good" title={t('rc.sold')}>{o.number}</Notice>}{over}{sold && o.exchange?.rest > 0 && may(me, 'refund.request', o.exchange.location) && <Notice tone="warn" title={t('rc.old', { amount: money(o.exchange.rest, o.currency) })}><p>{t('rc.old.what', { n: o.exchange_for })}</p><Button asChild className="mt-2"><Link href={`/staff/orders/${o.exchange.order}?do=refund&rma=${o.exchange.rma}`}>{t('rf.ask')}</Link></Button></Notice>}{log.error && <Notice tone="bad">{problem(log.error)}</Notice>}<div className="flex flex-wrap gap-3"><Button busy={log.busy} onClick={print}>{t(copy ? 'rc.copy' : 'print')}</Button><Button look="plain" asChild><Link href="/staff/till">{t('rc.nextsale')}</Link></Button><JoinSale o={o} done={d.reload} /><Button look="quiet" asChild><Link href={'/staff/orders/' + o.id}>{t('rc.order')}</Link></Button></div></div>
    <article className="receipt grid w-full max-w-[19rem] gap-3 bg-white p-4 text-sm text-black" aria-label={t('rc.title')}><header className="text-center"><p className="font-display text-3xl">Rona</p><p>{o.seller}</p>{pick.ready && <p>{pick.place(o.location)}</p>}{copy && <p className="font-bold uppercase">{t('rc.iscopy')}</p>}</header>
      <p className="flex flex-wrap justify-between gap-x-2"><span>{o.number}</span><span>{dateTime(o.at, pick.zone(o.location))}</span></p>{['cancelled', 'expired'].includes(o.state) && <p className="text-center font-bold uppercase">{t('state.' + o.state)}</p>}{o.exchange_for && <p>{t('rc.exchange', { n: o.exchange_for })}</p>}
      <ul className="grid gap-1 border-y border-dashed border-black py-2">{lines.map(l => <li key={l.id} className="flex break-inside-avoid justify-between gap-3"><span className="min-w-0 break-words">{num(l.qty)} × {l.name} {volume(l.volume_ul)}{l.qty > 1 && <span className="block text-xs">{t('till.each', { amount: money(l.unit, o.currency) })}</span>}{l.returned > 0 && <span className="block text-xs">{t('rc.back', { n: num(l.returned) })}</span>}</span><span className="shrink-0 tabular-nums">{money(l.unit * l.qty, o.currency)}</span></li>)}</ul>
      <dl className="grid break-inside-avoid gap-1 tabular-nums">{([[t('till.discount'), off ? -off : 0], [t('rc.delivery'), o.fee]] as [string, number][]).filter(([, n]) => n).map(([k, n]) => <div key={k} className="flex justify-between"><dt>{k}</dt><dd>{money(n, o.currency)}</dd></div>)}<div className="flex justify-between text-lg font-bold"><dt>{t('till.total')}</dt><dd>{money(o.total, o.currency)}</dd></div><div className="flex justify-between"><dt>{t('rc.tax')}</dt><dd>{money(o.tax, o.currency)}</dd></div>{paid.map(p => <div key={p.id} className="flex justify-between gap-2"><dt>{t('v.kind.' + p.kind)} {mask(p.reference)}</dt><dd>{money(p.amount, o.currency)}</dd></div>)}{sold && !copy && change > 0 && cash > 0 && [['rc.got', cash + change], ['rc.change', change]].map(([k, n]) => <div key={k} className="flex justify-between gap-2"><dt>{t(k as string)}</dt><dd>{money(n as number, o.currency)}</dd></div>)}{['unpaid', 'part', 'review'].includes(o.pay) && <div className="font-bold"><dt>{t('rc.unpaid')}</dt></div>}{o.earned > 0 && <div className="flex justify-between gap-2"><dt>{t('rc.points')}</dt><dd>+{num(o.earned)}</dd></div>}</dl>
      <div className="grid break-inside-avoid gap-2"><Bars of={o.number} label={t('rc.bars')} /><p className="border-t border-dashed border-black pt-2 text-center text-xs">{t('demo')}</p></div></article></div> }}</Ready>
}
