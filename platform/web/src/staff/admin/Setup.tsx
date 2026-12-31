// From an empty company to the first sale: the steps in order, who does each one, and the switch of the web shop.
import { Hourglass } from 'lucide-react'
import { useView } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Badge, Button, Notice, Page, Ready, Section } from '../../ui/index.tsx'
import { Mark } from '../finance/Path.tsx'
import { holds, useMe } from '../me.ts'
import { Act, Focus, text, word } from '../office/parts.tsx'
import type { Role } from '../registry.ts'

interface Wait { n: number; roles: Role[]; names: string[]; href: string | null }
interface Step { id: string; n: number; of: number; needed: boolean; wait?: Wait; classes?: string[] }
interface Setup { steps: Step[]; next: string | null; ready: number; open: boolean; missing: Role[]; lots?: number; more?: { id: string; on: boolean; wait?: Wait }[] }
/** Where a step is done, and by whom. A role that is not listed here would open the screen and find no button. */
const home: Record<string, { href: string; who: Role[] }> = {
  people: { href: '/staff/people', who: ['owner', 'admin'] }, place: { href: '/staff/organisation', who: ['owner', 'admin'] }, pay: { href: '/staff/organisation?tab=pay', who: ['owner', 'finance'] }, tax: { href: '/staff/records/tax', who: ['finance'] }, goods: { href: '/staff/onboarding', who: ['buyer', 'finance'] },
  words: { href: '/staff/fragrances', who: ['buyer', 'studio', 'marketing'] }, files: { href: '/staff/market-files', who: ['buyer', 'studio', 'safety'] }, price: { href: '/staff/prices', who: ['finance', 'owner', 'manager'] }, stock: { href: '/staff/onboarding', who: ['buyer', 'finance', 'safety'] }, till: { href: '/staff/shifts', who: ['manager', 'owner'] }, shop: { href: '', who: ['owner'] }
}
const extra: Record<string, { href: string; who: Role[] }> = {
  transfer: { href: '/staff/organisation?tab=pay', who: ['owner', 'finance'] }, delivery: { href: '/staff/records/lane', who: ['warehouse', 'manager'] }, visits: { href: '/staff/visits', who: ['manager', 'adviser'] }, points: { href: '/staff/organisation?tab=rules', who: ['owner', 'finance'] },
  papers: { href: '/staff/records/tax_profile', who: ['finance'] }, giftvalue: { href: '/staff/records/digital_value', who: ['finance'] }, channels: { href: '/staff/channels', who: ['channels'] }
}
/** Once the stock is in, other people take over: the studio or the warehouse writes each lot's file and product safety releases it. */
const release: { href: string; who: Role[] } = { href: '/staff/lots?state=quarantine', who: ['safety', 'studio', 'warehouse', 'buyer'] }
/** Says that a step is with a second person, and who that is. When nobody else may agree, it says which role to give away. */
const Waiting = ({ w }: { w: Wait }) => <p className="flex items-start gap-2 text-sm font-bold text-warn"><Hourglass aria-hidden className="mt-0.5 size-4 shrink-0" />{w.href ? t('su.wait.you') : w.names.length ? t('su.wait', { names: w.names.join(', ') }) : t('su.wait.none', { roles: w.roles.map(r => word('role', r)).join(', ') })}</p>
export default function Setup() {
  useLang(); const me = useMe(), d = useView<Setup>('setup', {}, 60)
  return <Page title={t('nav.setup')} lead={t('su.lead')}><Ready of={d}>{x => {
    const left = x.steps.filter(s => s.n < s.of), done = x.steps.filter(s => s.n >= s.of), next = x.steps.find(s => s.id === x.next)
    const toggle = <Act op="shop.open" look={x.open ? 'plain' : x.next === 'shop' ? 'primary' : 'plain'} label={t(x.open ? 'su.close' : 'su.open')} lead={<p>{t(x.open ? 'su.close.lead' : 'su.open.lead')}</p>} shapes={{ reason: text() }} fixed={{ open: !x.open }} after={d.reload} />
    return <><Focus label={t('su.done')} value={t('su.of', { n: num(done.length), of: num(x.steps.length) })} note={next ? <>{t('su.next')}: {t('su.' + next.id)}{next.wait && !next.wait.href && next.wait.names.length > 0 && <>. {t('su.wait', { names: next.wait.names.join(', ') })}</>}</> : t('su.all')} facts={[{ label: t('su.ready'), value: num(x.ready) }, { label: t('su.shop'), value: t(x.open ? 'su.is.open' : 'su.is.closed') }]} action={x.open ? toggle : undefined} />
      <div role="progressbar" aria-label={t('su.done')} aria-valuemin={0} aria-valuemax={x.steps.length} aria-valuenow={done.length} className="grid h-2 grid-flow-col gap-1">{x.steps.map((s, i) => <span key={s.id} className={i < done.length ? 'rounded-xs bg-good' : 'rounded-xs bg-line'} />)}</div>
      {left.length > 0 && <Section title={t('su.left')}><ol className="grid max-w-3xl">{left.map(s => { const lots = s.id === 'stock' ? x.lots ?? 0 : 0, h = lots ? release : home[s.id], mine = holds(me, h.who, s.id !== 'till'); return <li key={s.id} aria-current={s.id === x.next ? 'step' : undefined} className="flex gap-3 border-b border-line py-4 first:pt-0 last:border-0"><Mark n={x.steps.indexOf(s) + 1} state={s.wait ? 'wait' : s.id === x.next ? 'open' : 'later'} />
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3"><div className="grid min-w-0 max-w-prose gap-1"><h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 font-bold">{t('su.' + s.id)}{s.of > 1 && <Badge tone={s.n ? 'warn' : 'plain'}>{t('su.of', { n: num(s.n), of: num(s.of) })}</Badge>}</h3><p className="text-sm text-soft">{lots ? t('su.stock.lots', { n: num(lots) }) : t(has(`su.${s.id}.${me.market}`) ? `su.${s.id}.${me.market}` : `su.${s.id}.what`)}</p>
          {!!s.classes?.length && <p className="text-sm">{t('su.tax.classes', { names: s.classes.join(', ') })}</p>}{s.id === 'people' && x.missing.length > 0 && <p className="text-sm">{t('su.roles')}: {x.missing.map(r => word('role', r)).join(', ')}</p>}{s.wait ? <Waiting w={s.wait} /> : !mine && <p className="text-sm">{t('su.who')}: {h.who.map(r => word('role', r)).join(', ')}</p>}</div>
          {s.wait?.href ? <Button asChild size="sm" look="primary"><Link href={s.wait.href}>{t('su.check')}<span className="sr-only">: {t('su.' + s.id)}</span></Link></Button> : s.id === 'shop' ? !s.wait && toggle : mine && <Button asChild size="sm" look={s.id === x.next && !s.wait ? 'primary' : 'plain'}><Link href={s.id === 'stock' && !holds(me, ['buyer', 'finance'], true) ? '/staff/lots?state=quarantine' : h.href}>{t('open')}<span className="sr-only">: {t('su.' + s.id)}</span></Link></Button>}</div></li> })}</ol></Section>}
      {done.length > 0 && <Section title={t('su.ok')}><ol className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">{done.map(s => <li key={s.id} className="flex min-h-11 items-center gap-2"><Mark n={0} state="done" />{home[s.id].href && holds(me, home[s.id].who, s.id !== 'till') ? <Link href={home[s.id].href} className="-my-2.5 inline-flex min-h-11 items-center hover:underline">{t('su.' + s.id)}</Link> : t('su.' + s.id)}</li>)}</ol></Section>}
      {!!x.more?.length && <Section title={t('su.more')}><p className="max-w-prose text-sm text-soft">{t('su.more.lead')}</p><ul className="grid max-w-3xl">{x.more.map(m => { const h = extra[m.id], mine = holds(me, h.who, m.id !== 'visits' && m.id !== 'delivery'), name = t('su.x.' + m.id); return <li key={m.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-line py-4 first:pt-0 last:border-0">
        <div className="grid min-w-0 max-w-prose flex-1 basis-64 gap-1"><h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold">{name}<Badge tone={m.on ? 'good' : 'plain'}>{t(m.on ? 'su.on' : 'su.off')}</Badge></h3><p className="text-sm text-soft">{t(has(`su.x.${m.id}.${me.market}`) ? `su.x.${m.id}.${me.market}` : `su.x.${m.id}.what`)}</p>{m.wait ? <Waiting w={m.wait} /> : !mine && !m.on && <p className="text-sm">{t('su.who')}: {h.who.map(r => word('role', r)).join(', ')}</p>}</div>
        {m.wait?.href ? <Button asChild size="sm" look="primary"><Link href={m.wait.href}>{t('su.check')}<span className="sr-only">: {name}</span></Link></Button> : mine && <Button asChild size="sm" look="plain"><Link href={h.href}>{t('open')}<span className="sr-only">: {name}</span></Link></Button>}</li> })}</ul></Section>}
      <Notice>{t('su.note')}</Notice></>
  }}</Ready></Page>
}
