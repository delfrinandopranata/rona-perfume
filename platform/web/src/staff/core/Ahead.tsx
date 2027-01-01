// The next weeks day by day: what starts, ends and arrives. Every entry leads to the page where it is kept.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num, percent, weekday } from '../../lib/format.ts'
import { has, lang, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Notice, Page, Ready } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import type { Me } from '../me.ts'
import { word } from '../office/parts.tsx'
import { Chips, skuName, useChoices } from '../parts/index.tsx'
import { homeOf, opens } from './homes.ts'

const selling = ['promotion', 'campaign', 'creator', 'article', 'season']
const group = (x: Row) => x.of === 'price' || x.of === 'hold' || (x.of === 'doc' && selling.includes(x.kind)) ? 'sell' : x.of === 'doc' ? 'papers' : 'goods'
const pages: Record<string, (x: Row) => string[]> = {
  price: x => x.n > 1 ? ['/staff/prices'] : ['/staff/variants/' + x.id, '/staff/prices'], po: () => ['/staff/receive', '/staff/partners'], bill: () => ['/staff/partners?part=bills'], hold: () => ['/staff/launch'],
  lot: x => [...(x.what === 'sendback' ? ['/staff/partners?part=consignment'] : []), '/staff/lots/' + x.id]
}
/** The first page behind an entry that this person opens. */
const page = (me: Me, x: Row) => x.of === 'doc' ? homeOf(me, x.kind)?.href ?? '/staff/records/' + x.kind : pages[x.of](x).find(h => opens(me, h))
function Entry({ x, place }: { x: Row; place: (id: string) => string }) {
  const me = useMe(), href = page(me, x), cash = (n: number) => money(n, me.currency), off = x.value ? x.type === 'percent' ? percent(x.value) : cash(x.value) : ''
  const name = x.of === 'doc' ? (Array.isArray(x.name) ? x.name[lang()] : x.name) || off || t('kind.' + x.kind) : x.of === 'price' ? (x.n > 1 ? t('ah.others', { name: skuName(x as Parameters<typeof skuName>[0]), n: num(x.n - 1) }) : skuName(x as Parameters<typeof skuName>[0])) : x.of === 'lot' || (x.of === 'hold' && x.scope === 'sku') ? skuName(x as Parameters<typeof skuName>[0]) : x.of === 'hold' && x.scope !== 'house' ? (x.scope === 'channel' ? word('origin', x.name) : t('ah.all.' + x.name)) : x.name
  const more = x.of === 'doc' ? x.name || off ? [has('kind.' + x.kind) ? t('kind.' + x.kind) : x.kind, x.name && off] : [] : x.of === 'price' ? [t('ah.price'), ...(x.n > 1 ? [] : [cash(x.amount)]), ...(x.location === '*' ? [] : [place(x.location)]), ...(x.channel === '*' ? [] : [word('origin', x.channel)])] : x.of === 'po' ? [t('ah.po'), x.supplier, t('ah.units', { n: num(x.units) })] : x.of === 'bill' ? [t('ah.bill'), x.supplier, cash(x.amount)] : x.of === 'hold' ? [t('ah.hold'), x.channel !== '*' && word('origin', x.channel)] : [t('ah.lot', { code: x.code, n: num(x.units) })]
  return <li className="grid gap-x-4 border-t border-line py-2 sm:grid-cols-[11rem_minmax(0,1fr)]"><span className="text-sm font-bold sm:pt-2.5">{t('ah.' + x.what)}</span><span className="grid min-w-0">{href ? <Link href={href} className="flex min-h-11 items-center font-bold break-words text-wine underline-offset-4 hover:underline">{name}</Link> : <b className="py-2 break-words">{name}</b>}<span className="text-sm break-words text-soft">{more.filter(Boolean).join(' · ')}</span></span></li>
}
export default function Ahead() {
  useLang(); const [days, setDays] = useState('28'), [only, setOnly] = useState(''), d = useView('ahead', { days }), pick = useChoices(), place = (id: string) => pick.sites.find(l => l.value === id)?.label ?? ''
  return <Page title={t('nav.ahead')} lead={t('ah.lead')}><Chips name="ahead-days" label={t('ah.span')} value={days} onChange={setDays} of={['28', '56', '84'].map(value => ({ value, label: t('ah.weeks', { n: +value / 7 }) }))} />
    <Ready of={d}>{x => { const all = x.items as Row[], groups = ['sell', 'goods', 'papers'].filter(g => all.some(i => group(i) === g)), on = groups.includes(only) ? only : '', rows = all.filter(i => !on || group(i) === on), dates = [...new Set(rows.map(i => i.day as string))], away = (day: string) => Math.round((Date.parse(day) - Date.parse(x.from)) / 86400000)
      return !all.length ? <Notice>{t('ah.none')}</Notice> : <>{groups.length > 1 && <Chips name="ahead-of" label={t('ah.show')} value={on} onChange={setOnly} of={[{ value: '', label: `${t('all')} ${num(all.length)}` }, ...groups.map(g => ({ value: g, label: `${t('ah.of.' + g)} ${num(all.filter(i => group(i) === g).length)}` }))]} />}{x.more && <Notice tone="warn">{t('ah.more')}</Notice>}
        <div className="grid max-w-3xl gap-6">{dates.map(day => { const n = away(day); return <section key={day} aria-label={date(day)}><h2 className="flex flex-wrap items-baseline gap-x-3 pb-2"><span className="font-bold">{weekday((new Date(day).getUTCDay() + 6) % 7, true)}, {date(day)}</span><span className="text-sm font-normal text-soft">{n === 0 ? t('ah.today') : n === 1 ? t('ah.tomorrow') : t('ah.in', { n: num(n) })}</span></h2><ul>{rows.filter(i => i.day === day).map((i, k) => <Entry key={[i.of, i.what, i.id, i.location, i.channel, k].join()} x={i} place={place} />)}</ul></section> })}</div></> }}</Ready></Page>
}
