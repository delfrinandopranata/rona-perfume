// Articles, creators, takedowns and campaigns. Nothing here can send a message.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { pick, t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Dialog, Notice, Page, Tab, Tabs } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Files, word } from '../office/parts.tsx'

const today = () => new Date().toISOString().slice(0, 10), three = (d: Row, k: string): string[] => ['id', 'ms', 'en'].map(l => d[`${k}_${l}`] ?? '')
export default function Publishing() {
  useLang(); const me = useMe(), can = (k: string) => me.kinds.some(x => x.kind === k), tabs = ['article', 'creator', 'takedown', 'campaign'].filter(can), [tab, set] = useState(tabs[0] ?? 'article'), launch = useView('launch'), quiet = ((launch.data?.holds ?? []) as Row[]).some(h => h.scope === 'capability' && h.target === 'messaging'), channels = ((launch.data?.channels ?? []) as string[]).map(c => ({ value: c, label: word('origin', c) }))
  const span = (r: Row) => <>{date(r.data.starts ?? r.data.embargo)} – {date(r.data.expires)}{r.data.expires < today() && <> <Badge tone="bad">{t('state.expired')}</Badge></>}</>
  return <Page title={t('nav.publishing')} lead={t('pb.lead')}><Tabs label={t('nav.publishing')} value={tab} onChange={set} items={tabs.map(k => ({ id: k, label: t('pb.' + k) }))}>
    <Tab value="article"><Files kind="article" label={t('pb.article.new')} title={r => pick(three(r.data, 'title'))} hints={{ slug: t('pb.slug.hint'), embargo: t('pb.embargo.hint'), correction: t('pb.correction.hint') }} cols={[{ head: t('f.type'), cell: r => word('type', r.data.type) }, { head: t('f.markets'), cell: r => r.data.markets.map((m: string) => t('v.market.' + m)).join(', ') }, { head: t('pb.span'), cell: r => <>{span(r)}{r.data.embargo > today() && <> <Badge tone="warn">{t('pb.embargoed')}</Badge></>}</> }]} extra={r => <Preview r={r} />} /></Tab>
    <Tab value="creator"><Files kind="creator" label={t('pb.creator.new')} title={r => r.data.creator} lead={t('pb.creator.lead')} picks={{ channels }} cols={[{ head: t('f.rights'), cell: r => r.data.rights }, { head: t('pb.span'), cell: span }]} /></Tab>
    <Tab value="takedown"><Files kind="takedown" label={t('pb.takedown.new')} title={r => r.data.where} lead={t('pb.takedown.lead')} hints={{ verified: t('pb.verified.hint') }} cols={[{ head: t('f.item'), cell: r => r.data.item }, { head: t('f.due'), cell: r => <>{date(r.data.due)}{r.data.due < today() && r.state !== 'closed' && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> }]} /></Tab>
    <Tab value="campaign" className="grid gap-4">{quiet && <Notice tone="warn">{t('err.MESSAGING_HELD')}</Notice>}<Files kind="campaign" label={t('pb.campaign.new')} title={r => r.data.audience} lead={t('pb.campaign.lead')} cash={['budget']} hints={{ holdout_bp: t('pb.holdout.hint'), tracking: t('pb.tracking.hint') }} cols={[{ head: t('f.channel'), cell: r => word('channel', r.data.channel) }, { head: t('pb.span'), cell: span }]} extra={r => r.state === 'approved' && <Act op="campaign.prepare" look="primary" label={t('pb.count')} lead={<p>{t('pb.count.lead')}</p>} fixed={{ id: r.id }} done={x => t('pb.count.done', { n: num(x.audience), held: num(x.holdout) })} />} /></Tab>
  </Tabs></Page>
}
function Preview({ r }: { r: Row }) {
  const [open, set] = useState(false), title = three(r.data, 'title'), body = three(r.data, 'body')
  return <><Button look="plain" size="sm" onClick={() => set(true)}>{t('pb.preview')}</Button><Dialog open={open} onClose={() => set(false)} title={t('pb.preview')}>{['id', 'ms', 'en'].map((l, i) => <article key={l} lang={l} className="grid gap-2 border-t border-line pt-4"><p className="text-xs font-bold text-soft">{t('v.lang.' + i)}</p><h3 className="font-display text-2xl text-wine">{title[i]}</h3><p className="whitespace-pre-line">{body[i]}</p></article>)}{r.data.correction && <Notice title={t('f.correction')}>{r.data.correction}</Notice>}</Dialog></>
}
