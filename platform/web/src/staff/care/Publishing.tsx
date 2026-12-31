// Articles, creators, takedowns and campaigns. Nothing here can send a message.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, percent } from '../../lib/format.ts'
import { pick, t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Known } from '../../ui/form.tsx'
import { Badge, Button, Dialog, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { Tab, Tabs } from '../../ui/tabs.tsx'
import { holds, useMe } from '../me.ts'
import { Brought } from './Brought.tsx'
import { Act, Files, Limited, word } from '../office/parts.tsx'
import { partOf } from '../parts/index.tsx'

const today = () => dayAt(), three = (d: Row, k: string): string[] => ['id', 'ms', 'en'].map(l => d[`${k}_${l}`] ?? '')
/** The system writes two places in English. Whatever a person typed stays as it is. */
const whereOf = (where: string) => where === 'Creator channels' || where === 'Creator content' ? t('pb.where.creator') : where === 'Marketplace and partner copies' ? t('pb.where.copies') : where
const itemOf = (r: Row) => <span className="break-words">{r.named?.item ?? r.data.item}</span>
export default function Publishing() {
  useLang(); const me = useMe(), can = (k: string) => me.kinds.some(x => x.kind === k), asked = partOf(useUrl()), tabs = ['article', 'creator', 'takedown', 'campaign'].filter(can), [tab, set] = useState(tabs.find(k => k === asked) ?? tabs[0] ?? 'article'), launch = useView('launch'), people = ((useView('choices').data?.people ?? []) as Row[]).map(p => p.name as string), promos = useView('docs', { kind: 'promotion' }, 0, can('promotion')), quiet = ((launch.data?.holds ?? []) as Row[]).some(h => h.scope === 'capability' && h.target === 'messaging'), channels = ((launch.data?.channels ?? []) as string[]).map(c => ({ value: c, label: word('origin', c) }))
  const span = (r: Row) => <>{date(r.data.starts ?? r.data.embargo)} – {date(r.data.expires)}{r.data.expires < today() && <> <Badge tone="bad">{t('state.expired')}</Badge></>}</>
  // Only a campaign that could go out now is worth the warning.
  const off = (r: Row) => { const p = ((promos.data?.items ?? []) as Row[]).find(x => x.id === r.data.promotion); return !!p && r.state === 'approved' && r.data.starts <= today() && r.data.expires >= today() && (p.state !== 'approved' || p.data.starts > today() || p.data.expires < today()) }
  return <Page title={t('nav.publishing')} lead={t('pb.lead')}><Tabs label={t('nav.publishing')} value={tab} onChange={set} items={tabs.map(k => ({ id: k, label: t('pb.' + k) }))}>
    <Tab value="article"><Files kind="article" label={t('pb.article.new')} title={r => pick(three(r.data, 'title'))} hints={{ slug: t('pb.slug.hint'), embargo: t('pb.embargo.hint'), correction_id: t('pb.correction.hint') }} cols={[{ head: t('f.type'), cell: r => word('type', r.data.type) }, { head: t('f.markets'), cell: r => r.data.markets.map((m: string) => t('v.market.' + m)).join(', ') }, { head: t('pb.span'), cell: r => <>{span(r)}{r.data.embargo > today() && <> <Badge tone="warn">{t('pb.embargoed')}</Badge></>}</> }]} extra={r => <Preview r={r} />} /></Tab>
    <Tab value="creator"><Files kind="creator" label={t('pb.creator.new')} title={r => r.data.creator} lead={t('pb.creator.lead')} picks={{ channels }} hints={{ affiliate: t('pb.affiliate.hint'), share_bp: t('pb.share.hint') }} extra={r => <Brought r={r} />} cols={[{ head: t('f.rights'), cell: r => r.data.rights }, { head: t('pb.span'), cell: span }]} /></Tab>
    <Tab value="takedown"><Files kind="takedown" label={t('pb.takedown.new')} title={r => whereOf(r.data.where)} told={{ where: r => whereOf(r.data.where), item: itemOf }} lead={t('pb.takedown.lead')} hints={{ verified: t('pb.verified.hint') }} cols={[{ head: t('f.item'), cell: itemOf }, { head: t('f.due'), cell: r => <>{date(r.data.due)}{r.data.due < today() && r.state !== 'closed' && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> }]} extra={r => r.again && <Notice>{t('pb.again', { day: date(r.again) })}</Notice>} /></Tab>
    <Tab value="campaign" className="grid gap-4">{quiet && <Notice tone="warn">{t('err.MESSAGING_HELD')}</Notice>}<Known value={{ budget_owner: people }}><Files kind="campaign" label={t('pb.campaign.new')} title={r => r.data.audience} lead={t('pb.campaign.lead')} cash={['budget']} picks={{ promotion: ((promos.data?.items ?? []) as Row[]).filter(p => p.state !== 'retired').map(p => ({ value: p.id, label: [p.data.type === 'percent' ? percent(p.data.value) : money(p.data.value, me.currency), p.data.code, date(p.data.starts) + ' – ' + date(p.data.expires)].filter(Boolean).join(' · ') })) }} hints={{ promotion: t('pb.promotion.hint'), holdout_bp: t('pb.holdout.hint'), tracking: t('pb.tracking.hint') }} cols={[{ head: t('f.channel'), cell: r => word('channel', r.data.channel) }, { head: t('pb.span'), cell: r => <>{span(r)}{off(r) && <> <Badge tone="warn">{t('pb.promo.off')}</Badge></>}</> }]} extra={r => r.state === 'approved' && <Act op="campaign.prepare" look="primary" label={t('pb.count')} lead={<p>{t('pb.count.lead')}</p>} fixed={{ id: r.id }} done={x => t('pb.count.done', { n: num(x.audience), held: num(x.holdout) }) + (x.more ? ' ' + t('pb.count.more') : '')} />} /><Results /></Known></Tab>
  </Tabs></Page>
}
/** What each campaign earned. Missing attribution is said in words, never shown as zero. */
function Results() {
  const me = useMe(); return holds(me, ['marketing', 'finance', 'owner'], true) ? <Earned /> : <Limited roles={['marketing', 'finance', 'owner']} what="campaigns" />
}
function Earned() {
  const d = useView('campaigns')
  return <Ready of={d}>{x => x.items.length > 0 && <Section title={t('pb.results')}><p className="text-sm text-soft">{t('pb.results.lead')}</p>{x.partial && <Notice tone="warn">{t('pb.r.partial')}</Notice>}
    <Table caption={t('pb.results')} rows={x.items as Row[]} id={r => r.id} cols={[{ head: t('pb.campaign'), cell: r => <><b>{r.audience}</b><span className="block text-sm text-soft">{date(r.starts)} – {date(r.expires)}</span></> }, { head: t('pb.r.orders'), cell: r => r.linked ? <>{num(r.orders)}<Gaps r={r} /></> : <span className="text-warn">{t('pb.r.nolink')}</span> },
      { head: t('pb.r.sales'), num: true, cell: r => r.linked ? money(r.sales, x.currency) : '–' }, { head: t('pb.r.returned'), num: true, cell: r => r.linked ? num(r.returned) : '–' },
      ...((x.items as Row[]).some(r => r.margin !== undefined) ? (['cost', 'fees', 'margin', 'after_budget'] as const).map(k => ({ head: t('pb.r.' + k.split('_')[0]), num: true, cell: (r: Row) => r.linked ? money(r[k], x.currency) : '–' })) : [])]} /></Section>}</Ready>
}
const Gaps = ({ r }: { r: Row }) => <span className="block text-sm text-soft">{[r.unlinked > 0 && t('pb.r.unlinked', { n: num(r.unlinked) }), r.unknown > 0 && t('pb.r.unknown', { n: num(r.unknown) }), r.unsettled > 0 && t('pb.r.unsettled', { n: num(r.unsettled) }), r.shared && t('pb.r.shared')].filter(Boolean).join(' ')}</span>
function Preview({ r }: { r: Row }) {
  const [open, set] = useState(false), title = three(r.data, 'title'), body = three(r.data, 'body'), fixed = three(r.data, 'correction')
  return <><Button look="plain" size="sm" onClick={() => set(true)}>{t('pb.preview')}</Button><Dialog open={open} onClose={() => set(false)} title={t('pb.preview')}>{['id', 'ms', 'en'].map((l, i) => <article key={l} lang={l} className="grid gap-2 border-t border-line pt-4"><p className="text-xs font-bold text-soft">{t('v.lang.' + i)}</p><h3 className="font-display text-2xl text-wine">{title[i]}</h3>{fixed[i] && <Notice title={t('f.correction')}>{fixed[i]}</Notice>}<p className="whitespace-pre-line">{body[i]}</p></article>)}</Dialog></>
}
