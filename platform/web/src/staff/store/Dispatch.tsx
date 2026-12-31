import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, useUrl } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Table, cn } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { may, useMe } from '../me.ts'
import { Figures, Parts, To, partOf } from '../parts/index.tsx'
import { channel } from '../products/Variant.tsx'
import { ParcelAct } from './Order.tsx'
import { PackMany, Parcels } from './Parcels.tsx'
import { Round } from './Round.tsx'

const step = (o: Row) => o.state === 'held' ? 'held' : !['paid', 'external'].includes(o.pay) ? 'wait' : o.to_pick > 0 ? 'pick' : ['delivery', 'marketplace'].includes(o.fulfil) ? o.picked > 0 ? 'pack' : 'sent' : 'collect'
/** Picked, and only its personal label is missing. */
const waits = (o: Row) => o.step === 'pack' && o.label === 'waiting'
export default function Dispatch() {
  useLang(); const me = useMe(), jobs: Record<string, string> = { ...(me.can.includes('pick.confirm') ? { pick: t('pk.go') } : {}), ...(me.can.includes('parcel.pack') ? { pack: t('pa.pack') } : {}) }, url = useUrl(), part = partOf(url), was = new URLSearchParams(url.split('?')[1] ?? ''), d = useView('dispatch', {}, 60), lanes = me.kinds.some(k => k.kind === 'lane'), number = (r: Row) => <To href={'/staff/orders/' + (r.order_id ?? r.id)}>{r.number}</To>
  return <Page title={t('nav.dispatch')} lead={t('dp.lead')}><Parts base="/staff/dispatch" on={part} label={t('nav.dispatch')} items={[{ id: '', label: t('dp.work') }, { id: 'round', label: t('wl.title') }, { id: 'parcels', label: t('pa.title'), n: d.data?.parcels.length }, ...(lanes ? [{ id: 'lanes', label: t('kind.lane') }] : [])]} />
    {part === 'lanes' && lanes ? <><Notice>{t('dp.lanes')}</Notice><Records kind="lane" /></> : part === 'round' ? <Round /> : <Ready of={d}>{x => { const rows = (x.orders as Row[]).map((o): Row => ({ ...o, step: step(o) })).filter(o => o.step !== 'sent'), n = (s: string) => rows.filter(o => o.step === s).length; return <>{x.more && <Notice tone="warn">{t('list.urgent', { n: num(300) })}</Notice>}{part === 'parcels'
      ? x.parcels.length ? <><Notice>{t('dp.label')}</Notice><Parcels rows={x.parcels as Row[]} done={d.reload} /><Table caption={t('pa.title')} rows={x.parcels as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.number'), cell: r => <>{number(r)}{r.ext && <span className="block text-sm font-normal text-soft">{r.ext.replaceAll(',', ', ')}</span>}</> }, { at: 'note', head: t('f.carrier'), cell: r => r.carrier ?? channel(r.origin) }, { at: 'note', head: t('f.tracking'), cell: r => r.tracking ?? '–' }, { at: 'side', head: 'Status', cell: r => <Badge tone={['failed', 'claim', 'label_unknown'].includes(r.state) ? 'warn' : 'plain'}>{t('parcel.' + r.state)}</Badge> }, { at: 'note', head: t('f.at'), cell: r => dateTime(r.at) }, { at: 'end', head: '', cell: r => <ParcelAct p={r} at={r.location} done={d.reload} /> }]} /></> : <p className="text-soft">{t('dp.noparcels')}</p>
      : <><Next did={was.get('did')} was={was.get('order')} rows={rows} jobs={jobs} /><Figures items={[[t('dp.pick'), n('pick'), n('pick') > 0], [t('dp.pack'), n('pack'), n('pack') > 0], [t('dp.collect'), n('collect')], [t('dp.held'), n('held'), n('held') > 0]]} /><PackMany rows={rows.filter(o => o.step === 'pack')} done={d.reload} />{rows.length ? <Table caption={t('dp.work')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.number'), cell: r => <>{number(r)}{r.label && <span className="mt-1 block"><Badge tone={r.label === 'ready' ? 'plain' : 'warn'}>{t('dp.label.' + r.label)}</Badge></span>}</> }, { at: 'side', head: t('dp.next'), cell: r => <><Badge tone={r.step === 'held' ? 'bad' : r.step === 'collect' ? 'good' : r.step === 'wait' ? 'plain' : 'warn'}>{t('dp.' + r.step)}</Badge>{r.coming && <span className={cn('mt-1 block text-sm', r.missed && 'font-bold text-bad')}>{t(r.missed ? 'dp.missed' : 'dp.coming', { day: date(r.coming) })}</span>}</> }, { at: 'note', head: t('f.channel'), cell: r => channel(r.origin) }, { at: 'note', head: t('or.how'), cell: r => t('fulfil.' + r.fulfil) }, { at: 'fact', head: t('dp.left'), cell: r => num(r.to_pick || r.picked), num: true }, { at: 'note', head: t('or.deadline'), cell: r => { const at = r.deadline ?? r.expires; return at ? <span className={at < x.now ? 'font-bold text-bad' : ''}>{dateTime(at)}</span> : '–' } }, { at: 'end', head: '', cell: r => jobs[r.step] && !waits(r) && may(me, r.step === 'pick' ? 'pick.confirm' : 'parcel.pack', r.location) && <Button asChild size="sm" className="w-full sm:w-auto"><Link href={`/staff/orders/${r.id}?do=${r.step}`}>{jobs[r.step]}</Link></Button> }]} /> : <p className="rounded-md border border-dashed border-edge p-6 text-center text-soft">{t('dp.none')}</p>}</>}</> }}</Ready>}</Page>
}
/** After one order is picked or packed, the next step for it and the next order of the same kind are one press away. */
function Next({ did, was, rows, jobs }: { did: string | null; was: string | null; rows: Row[]; jobs: Record<string, string> }) {
  const me = useMe(), can = (o: Row) => !!jobs[o.step] && !waits(o) && may(me, o.step === 'pick' ? 'pick.confirm' : 'parcel.pack', o.location), pack = did === 'pick' ? rows.find(o => o.id === was && o.step === 'pack' && can(o)) : undefined, next = rows.find(o => o.id !== was && o.step === did && can(o))
  if (!was || !['pick', 'pack'].includes(did ?? '')) return null
  return <Notice tone="good" title={t('wl.did.' + did)}>{pack || next ? <div className="mt-2 flex flex-wrap gap-3">{pack && <Button asChild size="sm" look={next ? 'plain' : 'primary'}><Link href={`/staff/orders/${pack.id}?do=pack`}>{t('wl.packit')}</Link></Button>}{next && <Button asChild size="sm"><Link href={`/staff/orders/${next.id}?do=${did}`}>{t('wl.next', { number: next.number })}</Link></Button>}</div> : t('wl.last')}</Notice>
}
