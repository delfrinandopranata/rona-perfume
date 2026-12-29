// One profile: receipts, permissions and benefits, with the few actions care may take.
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Badge, Facts, More, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Split, key, one, opt, text, useGrown, word } from '../office/parts.tsx'
import { Ask } from './Ask.tsx'
import { Asked } from './asked.tsx'
import { To, useChoices, useFound } from '../parts/index.tsx'

export default function Customer({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useGrown('customer', { id: params.id }, 'orders'), others = useFound('customers', {}, { label: t('cu.find'), none: t('cu.merge.none') }, o => o.id !== params.id && o.state === 'active' && !!o.verified, o => (o.name || t('cu.noname')) + ' · ' + o.id.slice(-5)), pick = useChoices()
  const list = <Link href="/staff/customers" className="text-wine underline underline-offset-4">{t('nav.customers')}</Link>
  const back = (b: Row) => b.kind === 'reward' && b.state === 'granted' && b.expires > Date.now()
  return <Ready of={d}>{c => { const live = c.state === 'active', wants = live ? (c.asks as Row[]).find(a => a.topic === 'Erasure request' && a.state !== 'closed') : undefined, latest = [...new Map((c.consent as Row[]).slice().reverse().map(x => [x.purpose + x.channel, x])).values()]
    return <Page title={c.name || t('cu.noname')} lead={list} action={<State of={c.state} />}>
      {c.merged_into && <Notice>{t('cu.merged')} <Link href={'/staff/customers/' + encodeURIComponent(c.merged_into)} className="underline">{t('open')}</Link></Notice>}{c.joined.length > 0 && <Notice>{t('cu.joined')} {(c.joined as Row[]).map((j, n) => <span key={j.id}>{n > 0 && ', '}<Link href={'/staff/customers/' + encodeURIComponent(j.id)} className="underline">{j.name || t('cu.noname')}</Link></span>)}</Notice>}{wants && <Notice tone="warn">{t('cu.wants', { day: date(wants.due) })} <Link href={'/staff/care?id=' + wants.id} className="underline">{t('cu.wants.open')}</Link></Notice>}{!!c.suppressed && <Notice tone="warn">{t('cu.suppressed')}</Notice>}
      <Split aside={<>
        <Section title={t('cu.about')}><Facts items={[[t('cu.checked'), c.verified ? <Badge tone="good">{t('yes')}</Badge> : <Badge tone="warn">{t('no')}</Badge>], [t('cu.contact'), c.contact_kind ? word('channel', c.contact_kind) : '–'], [t('f.lang'), t('v.lang.' + c.lang)], [t('cu.since'), date(c.at)], [t('cu.points'), <b>{num(c.balance)}</b>], [t('f.id'), <span className="break-all">{c.id}</span>]]} /></Section>
        {live && me.can.includes('customer.erase') && <Section title={t('cu.privacy')}><div><Act op="customer.erase" look="quiet" label={t('cu.erase')} lead={<Notice tone="warn">{t('cu.erase.lead')}</Notice>} shapes={{ basis: text() }} hints={{ basis: t('cu.erase.hint') }} fixed={{ id: c.id }} after={() => go('/staff/customers')} /></div></Section>}</>}>
      {live && <div className="flex flex-wrap gap-2">{!c.verified && <Act op="customer.verify" look="primary" label={t('cu.verify')} lead={<p>{t('cu.verify.lead')}</p>} shapes={{ evidence: text() }} hints={{ evidence: t('cu.verify.hint') }} fixed={{ id: c.id }} after={d.reload} />}{c.balance > 0 && <Act op="points.redeem" label={t('cu.redeem')} lead={<p>{t('cu.redeem.lead')}</p>} fixed={{ customer: c.id }} done={r => t('cu.redeem.done', { value: money(r.value, me.currency) })} after={d.reload} />}
        <Act op="customer.correct" label={t('cu.correct')} lead={<p>{t(c.verified ? 'cu.correct.lead' : 'cu.correct.first')}</p>} shapes={{ name: opt(text(80)), contact_kind: opt(one('email', 'sms', 'whatsapp')), contact: opt(text(120)), evidence: text() }} hints={{ evidence: t('cu.correct.hint') }} fixed={{ id: c.id }} after={d.reload} />
        <Act op="customer.merge" label={t('cu.merge')} lead={<><p>{t(c.verified ? 'cu.merge.lead' : 'err.NOT_VERIFIED')}</p>{!!c.verified && others.find}</>} shapes={{ into: key, evidence: { t: 'text', max: 300 } }} picks={{ into: others.options }} fixed={{ from: c.id }} after={d.reload} /><Ask customer={c.id} places={pick.location} /></div>}
      <Asked asks={c.asks} />
      <Section title={t('cu.orders')}>{c.orders.length ? <Table caption={t('cu.orders')} rows={c.orders as Row[]} id={o => o.id} cols={[{ at: 'lead', head: t('f.order'), cell: o => <To href={'/staff/orders/' + o.id}>{o.number}</To> }, { at: 'note', head: t('of.day'), cell: o => date(o.day) }, { at: 'side', head: t('of.total'), num: true, cell: o => money(o.total, o.currency) }, { at: 'note', head: t('of.status'), cell: o => <State of={o.state} /> }]} /> : <p className="text-soft">{t('none.order')}</p>}<More of={d.long} /></Section>
      <Section title={t('cu.consent')}>{latest.length ? <Table caption={t('cu.consent')} rows={latest} id={x => String(x.seq)} cols={[{ head: t('cu.purpose'), cell: x => word('purpose', x.purpose) }, { head: t('f.channel'), cell: x => word('channel', x.channel) }, { head: t('of.status'), cell: x => <State of={x.state} /> }, { head: t('of.when'), cell: x => dateTime(x.at) }, { head: t('cu.policy'), cell: x => x.policy }]} /> : <p className="text-soft">{t('cu.consent.none')}</p>}</Section>
      {c.benefits.length > 0 && <Section title={t('me.benefits')}><Table caption={t('me.benefits')} rows={c.benefits as Row[]} id={b => b.id} cols={[{ at: 'lead', head: t('f.kind'), cell: b => word('benefit', b.kind) }, { at: 'side', head: t('f.amount'), num: true, cell: b => money(b.value, b.currency) }, { at: 'note', head: t('of.status'), cell: b => <State of={b.state} /> }, { at: 'fact', head: t('f.expires'), cell: b => date(b.expires) }, ...(live && (c.benefits as Row[]).some(back) ? [{ at: 'end' as const, head: '', cell: (b: Row) => back(b) && <Act op="points.restore" look="quiet" label={t('cu.restore')} lead={<p>{t('cu.restore.lead')}</p>} shapes={{ reason: text() }} fixed={{ id: b.id }} done={r => t('cu.restore.done', { n: num(r.points) })} after={d.reload} /> }] : [])]} /></Section>}
      {c.points.length > 0 && <Section title={t('me.points')}><Table caption={t('me.points')} rows={c.points as Row[]} id={p => String(p.seq)} cols={[{ at: 'lead', head: t('f.kind'), cell: p => word('points', p.kind) }, { at: 'side', head: t('cu.points'), num: true, cell: p => (p.delta > 0 ? '+' : '') + num(p.delta) }, { at: 'note', head: t('of.when'), cell: p => dateTime(p.at) }]} /></Section>}
      </Split>
    </Page> }}</Ready>
}
