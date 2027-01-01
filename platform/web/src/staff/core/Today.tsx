import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { staff, useLoad, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { shopName } from '../channels/parts.tsx'
import { holds, useMe } from '../me.ts'
import type { Role } from '../registry.ts'
import { To, useChoices } from '../parts/index.tsx'
import { channel } from '../products/Variant.tsx'
import { setWork } from '../work.ts'
import { homeOf } from './homes.ts'
import { MyDay } from './MyDay.tsx'
import { Notes } from './Notes.tsx'

/** One kind of work: how many, what it is, how old, and the way there. The whole row is the link. */
function Work({ items, title }: { items: Row[]; title: string }) {
  const me = useMe(), name = (x: Row) => !['review', 'returned', 'ending'].includes(x.id) ? t('todo.' + x.id) : t('td.' + x.id, { kind: has('kind.' + x.kind) ? t('kind.' + x.kind) : me.kinds.find(k => k.kind === x.kind)?.title ?? x.kind })
  return <section className="grid gap-2"><h2 className="text-base font-bold">{title}</h2><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(x => <li key={x.id + (x.kind ?? '')}>
    <Link href={(x.id !== 'review' && x.kind && homeOf(me, x.kind)?.href) || x.href} className="grid min-h-16 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 -outline-offset-4 hover:bg-wash"><span className="text-2xl font-bold text-wine tabular-nums">{num(x.n)}</span>
      <span className="grid gap-1"><span className="font-bold">{name(x)}</span>{(x.late > 0 || x.since) && <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">{x.late > 0 && <Badge tone="bad">{t('td.late', { n: num(x.late) })}</Badge>}{x.since && t('td.oldest', { at: dateTime(x.since) })}</span>}</span><ChevronRight className="size-5 text-soft" aria-hidden /></Link></li>)}</ul></section>
}
/** The jobs people start themselves, one tap away. Each shows only to someone who may do it. */
const starts: [string, string, string][] = [['pos.sale', '/staff/till', 'nav.till'], ['sample.give', '/staff/discovery', 'ds.give'], ['rma.open', '/staff/returns?do=take', 'bb.go'], ['booking.make', '/staff/visits', 'vs.slots'], ['lot.receive', '/staff/receive', 'nav.receive'], ['order.collect', '/staff/orders?do=collect', 'or.collect'], ['transfer.send', '/staff/transfers?do=send', 'tr.go'], ['count.submit', '/staff/transfers?part=sheet', 'cs.title']]
/** Where the day of a desk role starts. Each role only gets pages that it can open. */
const desks: Partial<Record<Role, [string, string][]>> = {
  care: [['/staff/care', 'nav.care'], ['/staff/customers', 'nav.customers']], marketing: [['/staff/publishing', 'nav.publishing'], ['/staff/performance', 'nav.performance']],
  buyer: [['/staff/transfers?part=reorder', 'ro.title'], ['/staff/partners', 'nav.partners']], finance: [['/staff/payments?part=bank', 'py.bank'], ['/staff/partners?part=bills', 'pt.bills']],
  safety: [['/staff/market-files', 'nav.marketfiles'], ['/staff/lots', 'nav.lots']], studio: [['/staff/development', 'nav.development'], ['/staff/fragrances', 'nav.fragrances']],
  channels: [['/staff/channels', 'nav.shops'], ['/staff/orders', 'nav.orders']], owner: [['/staff/approvals', 'nav.approvals'], ['/staff/performance', 'nav.performance']]
}
/** Who can open the marketplace page. The others have no use for its state here. */
const shops: Role[] = ['channels', 'owner', 'manager', 'finance']
function Holds({ rows }: { rows: Row[] }) {
  const pick = useChoices(), what = (r: Row) => r.scope === 'capability' ? t('ah.all.' + r.target) : r.scope === 'channel' ? channel(r.target) : pick.items.find(k => k.id === r.target)?.code ?? pick.houses.find(h => h.id === r.target)?.name ?? (pick.ready ? r.target : '…')
  return <Table caption={t('td.holds')} rows={rows} id={r => r.scope + r.target + r.channel} cols={[{ head: t('f.scope'), cell: r => t('v.scope.' + r.scope) }, { head: t('f.subject'), cell: what }, { head: t('f.channel'), cell: r => channel(r.channel) }]} />
}
export default function Today() {
  // The list of work is read every minute. The figures under it count the whole stock, so they come with the first read and then every quarter of an hour.
  const kept = useRef({ at: 0, page: {} as Row }), read = async () => {
    if (Date.now() - kept.current.at < 900000) return kept.current.page = { ...kept.current.page, ...await staff.view('work') }
    const page = await staff.view('console'); kept.current = { at: Date.now(), page }; return page
  }
  useLang(); const me = useMe(), d = useLoad<Row>(read, [], 60)
  useEffect(() => { if (d.data) setWork(d.data.work) }, [d.data])
  // On a phone a long list of jobs would push the waiting work off the screen, so the first five show and the rest open on a tap.
  const [all, show] = useState(false), nav = useRef<HTMLElement>(null)
  // The jobs are there before the figures are, and stay when those can't be read.
  const own = [...new Map((Object.keys(desks) as Role[]).filter(r => me.grants.some(g => g.role === r)).flatMap(r => desks[r]!).map(([href, label]) => [href, ['', href, label]])).values()], quick = [...own, ...starts.filter(([op]) => me.can.includes(op))], sells = me.can.includes('pos.sale'), till = useView(sells ? 'till' : 'me'), shut = sells && till.data && !till.data.shift
  return <Page title={t('nav.today')} lead={t('td.lead')}>{quick.length > 0 && <nav ref={nav} aria-label={t('td.start')} className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">{quick.map(([op, href, label], i) => <Button key={href} asChild look={i ? 'plain' : 'primary'} className={i ? all || i < 5 || quick.length < 7 ? '' : 'max-sm:hidden' : 'col-span-2'}><Link href={href}>{t(op === 'pos.sale' && shut ? 'till.open' : label)}</Link></Button>)}{quick.length > 6 && !all && <Button look="quiet" size="sm" className="col-span-2 justify-self-start px-0 sm:hidden" onClick={() => { show(true); requestAnimationFrame(() => nav.current?.querySelectorAll('a')[5]?.focus()) }}>{t('td.more', { n: num(quick.length - 5) })}</Button>}</nav>}{me.can.includes('attend.start') && <MyDay />}<Notes /><Ready of={d}>{c => {
    const work = c.work as Row[], late = work.filter(x => x.late > 0), next = work.filter(x => !x.late), facts: [string, string][] = [['td.available', num(c.stock.available ?? 0)], ['td.blocked', num(c.stock.blocked ?? 0)]]
    if (c.deposits !== null) facts.push(['td.deposits', money(c.deposits, me.currency)])
    return <>{late.length > 0 && <Work title={t('td.first')} items={late} />}{next.length > 0 && <Work title={t('td.next')} items={next} />}{!work.length && <Notice tone="good" title={t('td.clear')}>{t('td.clear.at', { at: dateTime(d.at) })}</Notice>}
      <Section title={t('td.now')}><dl className="flex flex-wrap gap-x-10 gap-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{t(k)}</dt><dd className="text-xl font-bold tabular-nums">{v}</dd></div>)}</dl></Section>
      {c.holds.length > 0 && <Section title={t('td.holds')}><Holds rows={c.holds} /></Section>}
      {c.channels.length > 0 && holds(me, shops) && <Section title={t('td.channels')}><ul className="divide-y divide-line text-sm">{(c.channels as Row[]).map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"><To href={'/staff/channels?shop=' + r.id}>{shopName(r)}</To><span className="flex flex-wrap items-center gap-2 text-soft"><State of={r.mode} />{t('td.last')}: {r.last_ok ? dateTime(r.last_ok) : t('td.never')}</span></li>)}</ul></Section>}</>
  }}</Ready></Page>
}
