// Any reviewed record or case, drawn from the field shapes the server publishes. Areas can embed <Records kind="…" subject="…">.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num, percent, volume } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Known, ShapeForm, figure, part, partsCost } from '../../ui/form.tsx'
import type { Picks } from '../../ui/form.tsx'
import { Badge, Button, Dialog, Facts, Field, Input, Notice, Outcome, Page, Ready, Section, Select, State, Table, Textarea, fieldName } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { Chips, channelPicks, useChoices } from '../parts/index.tsx'
import { routes } from '../registry.ts'

const kindName = (k: { kind: string; title: string }) => has('kind.' + k.kind) ? t('kind.' + k.kind) : k.title
/** A stored value as people read it: names for ids, words for codes, money and volume in everyday units. */
export function show(k: string, v: unknown, picks: Picks, currency: string, all: Row = {}): string {
  if (k === 'components' && Array.isArray(v) && v.every(x => typeof x === 'string')) return v.map(l => { const x = part(l); return `${x.name} ${num(x.qty)} × ${money(x.cost, currency)}${x.kept < 10000 ? ` (${t('bm.kept').toLowerCase()} ${percent(x.kept)})` : ''}` }).join('; ') + `. ${t('bm.sum')} ${money(partsCost(v), currency)}`
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ') : show(k, x, picks, currency)).join('; ') || '–'
  if (typeof v === 'boolean') return t(v ? 'yes' : 'no')
  if (v === undefined || v === null || v === '') return '–'
  if (typeof v === 'number') return figure(k, all) === 'percent' ? percent(v) : figure(k, all) ? money(v, currency) : k.endsWith('_ul') ? volume(v) : String(v)
  if (typeof v === 'object') return Object.entries(v).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ')
  return picks[k]?.find(o => o.value === v)?.label ?? (has(`v.${k}.${v}`) ? t(`v.${k}.${v}`) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? date(String(v)) : String(v))
}
/** What a row is about, in the first few meaningful fields. */
const gist = (d: Row, picks: Picks, currency: string) => Object.entries(d.data as Row).filter(([, v]) => typeof v === 'string' && v && !/^\d{4}-\d\d-\d\d$/.test(v)).slice(0, 2).map(([k, v]) => show(k, v, picks, currency)).join(' · ').slice(0, 90) || d.id
/** What waits for somebody stands above what is finished. */
const order = ['open', 'review', 'pending', 'working', 'waiting', 'draft', 'suspended', 'approved'], rank = (s: string) => { const i = order.indexOf(s); return i < 0 ? order.length : i }
/** A day of expiry that is near or past shows it. */
const Until = ({ at, on }: { at: number; on: boolean }) => on && at < Date.now() + 60 * 86400000 ? <Badge tone={at < Date.now() ? 'bad' : 'warn'}>{date(at)}</Badge> : <span className="whitespace-nowrap">{date(at)}</span>
/** `after` runs once a record was saved or moved, for a page that shows the same records elsewhere. `home` is the page with the full form of this kind: there it is written, here it is read and reviewed. */
export function Records({ kind, subject = '', picks = {}, subjects, after, home }: { after?: () => void; home?: { href: string; label: string }; kind: string; subject?: string; picks?: Picks; subjects?: { value: string; label: string }[] }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind), writes = (r: Row) => !home && !!k?.canWrite && (!k.at || k.at.includes(r.data.location)), own = k?.at && picks.location ? { ...picks, location: picks.location.filter(l => k.at!.includes(l.value)) } : picks, d = useView('docs', { kind, subject }), save = useDo(() => { d.reload(); set(null); after?.() }), move = useDo(() => { d.reload(); setOpen(null); after?.() }), [edit, set] = useState<Row | null>(null), [open, setOpen] = useState<string | null>(null), [about, setAbout] = useState(subject), [only, setOnly] = useState('')
  if (!k) return <Notice tone="warn">{t('nav.missing')}</Notice>
  const needs = k.subject && k.subject !== 'free' && !subject
  return <div className="grid gap-4">{home ? <Button asChild look="plain" className="justify-self-start"><Link href={home.href}>{t('rc.home', { page: home.label })}</Link></Button> : k.canWrite && <Button className="justify-self-start" onClick={() => { save.clear(); setAbout(subject); set({}) }}>{t('rc.new')}</Button>}<Outcome of={{ error: null, result: save.result ?? move.result }} />
    <Ready of={d} empty={x => !x.items.length && t('none')}>{x => { const all = x.items as Row[], states = [...new Set(all.map(r => r.state as string))].sort((a, b) => rank(a) - rank(b)), rows = all.filter(r => !only || r.state === only).sort((a, b) => rank(a.state) - rank(b.state)), named = !subject && rows.some(r => r.about)
      return <>{all.length > 6 && states.length > 1 && <Chips name={'state-' + kind} label="Status" value={only} onChange={setOnly} of={[{ value: '', label: `${t('all')} ${num(all.length)}` }, ...states.map(s => ({ value: s, label: `${has('state.' + s) ? t('state.' + s) : s} ${num(all.filter(r => r.state === s).length)}` }))]} />}<Table caption={kindName(k)} rows={rows} id={r => r.id} onOpen={r => { move.clear(); setOpen(r.id) }} cols={[{ at: 'lead', head: kindName(k), cell: r => named && r.about ? r.about : gist(r, picks, me.currency) }, ...(named ? [{ at: 'note' as const, head: t('f.note'), cell: (r: Row) => r.about ? gist(r, picks, me.currency) : '–' }] : []), { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, ...(rows.some(r => r.expires) ? [{ at: 'fact' as const, head: t('f.expires'), cell: (r: Row) => r.expires ? <Until at={r.expires} on={r.state === 'approved'} /> : '–' }] : []), { at: 'note', head: t('rc.updated'), cell: r => dateTime(r.updated) }]} /></> }}</Ready>
    <Dialog open={!!edit} onClose={() => set(null)} title={edit?.id ? t('rc.edit') : t('rc.new')}>{edit && <>{edit.id && <Notice tone="warn">{t('rc.again')}</Notice>}{needs && !edit.id && <Field label={t('f.subject')}>{subjects ? <Select value={about} onChange={e => setAbout(e.target.value)}><option value="">{t('choose')}</option>{subjects.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select> : <Input value={about} onChange={e => setAbout(e.target.value)} />}</Field>}<ShapeForm shapes={k.fields} initial={edit.data} given={own.location?.length === 1 && k.fields.location && !k.fields.location.optional ? { location: own.location[0].value } : undefined} picks={own} currency={me.currency} busy={save.busy} error={save.error} submit={t('save')} onSubmit={data => save.run('doc.save', { ...(edit.id ? { id: edit.id, rev: edit.rev } : {}), kind, subject: edit.id ? edit.subject : about, data })} /></>}</Dialog>
    <Dialog side open={!!open} onClose={() => setOpen(null)} title={kindName(k)}>{open && <One id={open} picks={picks} subjects={subjects} writes={writes} move={move} onEdit={r => { setOpen(null); save.clear(); set(r) }} />}</Dialog></div>
}
function One({ id, picks, subjects, writes, move, onEdit }: { id: string; picks: Picks; subjects?: { value: string; label: string }[]; writes: (r: Row) => boolean; move: ReturnType<typeof useDo>; onEdit: (r: Row) => void }) {
  const d = useView('doc', { id }), [reason, setReason] = useState(''), { currency } = useMe()
  return <Ready of={d}>{r => <><p className="flex items-center gap-2"><State of={r.state} /><span className="text-sm text-soft">{t('rc.rev', { n: r.rev })}</span></p><Facts items={[...(r.subject ? [[t('f.subject'), subjects?.find(o => o.value === r.subject)?.label ?? r.about ?? r.subject] as [string, string]] : []), ...Object.entries(r.data as Row).map(([k, v]) => [fieldName(k), show(k, v, picks, currency, r.data)] as [string, string])]} />{writes(r) && <Button look="plain" className="justify-self-start" onClick={() => onEdit(r)}>{t('rc.edit')}</Button>}
    {r.next.length > 0 && <Section title={t('rc.to')}><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>{move.error && <Outcome of={move} />}<div className="flex flex-wrap gap-2">{(r.next as string[]).map(to => <Button key={to} look={to === 'approved' ? 'primary' : 'plain'} need={[!reason.trim() && t('reason')]} busy={move.busy} onClick={() => move.run('doc.move', { id, rev: r.rev, to, reason })}>{has('to.' + to) ? t('to.' + to) : has('state.' + to) ? t('state.' + to) : to}</Button>)}</div></Section>}
    <Section title={t('history')}><ol className="grid gap-2 text-sm">{(r.history as Row[]).map((h, i) => <li key={i} className="flex justify-between gap-3"><span><State of={h.state} /> {has('hn.' + h.note) ? t('hn.' + h.note) : h.note}</span><span className="shrink-0 text-soft">{dateTime(h.at)}</span></li>)}</ol></Section></>}</Ready>
}
/** Kinds whose own page offers products, channels and people to choose from. */
const homes: Record<string, string> = {
  brief: '/staff/development?part=brief', spec: '/staff/development?part=spec', bom: '/staff/development?part=bom', lotfile: '/staff/development?part=lotfile', promotion: '/staff/prices?part=promotion', supplier: '/staff/partners?part=suppliers', authenticity: '/staff/partners?part=authenticity', consignment: '/staff/partners?part=terms',
  article: '/staff/publishing?part=article', creator: '/staff/publishing?part=creator', campaign: '/staff/publishing?part=campaign', season: '/staff/seasons', trade_quote: '/staff/trade', trade_account: '/staff/trade?part=accounts', care: '/staff/care', filing: '/staff/filings', tax_profile: '/staff/filings?part=seller',
  refill: '/staff/visits?part=approvals', refill_job: '/staff/visits?part=refills', personal: '/staff/visits?part=labels', training: '/staff/practice'
}
export default function RecordsPage({ params }: { params: Params }) {
  useLang(); const me = useMe(), pick = useChoices(), k = me.kinds.find(x => x.kind === params.kind), href = homes[params.kind ?? ''], route = href && routes.find(r => r.path === href.split('?')[0]), home = href && route && route.nav && holds(me, route.roles, route.wide) ? { href, label: t(route.nav.label) } : undefined
  if (params.kind) return <Page title={k ? kindName(k) : t('nav.records')} lead={<Link href="/staff/records" className="text-wine underline underline-offset-4">{t('nav.records')}</Link>}><Known value={{ tax_class: pick.classes }}><Records key={params.kind} kind={params.kind} home={home} picks={{ sku: pick.sku(), skus: pick.sku(), exclude: pick.sku(), location: pick.location, house: pick.house, channels: channelPicks(me.market) }} subjects={k?.subject === 'sku' ? pick.sku() : k?.subject === 'scent' ? pick.scent : undefined} /></Known></Page>
  return <Index />
}
/** The area each kind belongs to, in the words of the menu. */
const areas: [string, string[]][] = [['products', ['dossier.ID', 'dossier.MY', 'claim', 'media', 'brief', 'spec', 'bom', 'supplier', 'consignment', 'authenticity']], ['stock', ['lotfile', 'refill', 'adverse', 'personal']], ['channels', ['lane', 'contract']], ['customers', ['promotion', 'season', 'campaign', 'article', 'creator', 'takedown', 'review', 'care', 'trade', 'quote', 'tradequote']], ['finance', ['tax', 'filing', 'giftvalue']]]
/** The kinds with something to do come first, then all of them by area. The product file of the other country shows only when this market holds one. */
function Index() {
  const me = useMe(), d = useView('records', {}, 60), n = new Map(((d.data?.items ?? []) as Row[]).map(r => [r.kind as string, r])), mine = me.kinds.filter(k => !k.kind.startsWith('dossier.') || k.kind.endsWith('.' + me.market) || n.get(k.kind)?.n), busy = mine.filter(k => n.get(k.kind)?.review || n.get(k.kind)?.expiring), placed = new Set(areas.flatMap(([, k]) => k)), groups = [...areas.map(([a, ks]) => [a, mine.filter(k => ks.includes(k.kind))] as const), ['settings', mine.filter(k => !placed.has(k.kind))] as const].filter(([, ks]) => ks.length)
  return <Page title={t('nav.records')} lead={t('rc.lead')}><Ready of={d}>{() => busy.length ? <Section title={t('rc.now')}><ul className="grid max-w-3xl">{busy.map(k => { const c = n.get(k.kind)!; return <li key={k.kind} className="border-b border-line"><Link href={'/staff/records/' + k.kind} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 hover:bg-wash"><b className="text-wine">{kindName(k)}</b><span className="flex flex-wrap gap-2">{c.review > 0 && <Badge tone="warn">{t('rc.inreview', { n: num(c.review) })}</Badge>}{c.expiring > 0 && <Badge tone="bad">{t('rc.expiring', { n: num(c.expiring) })}</Badge>}</span></Link></li> })}</ul></Section> : <Notice tone="good">{t('rc.quiet')}</Notice>}</Ready>
    <div className="grid items-start gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">{groups.map(([a, ks]) => <Section key={a} title={t('group.' + a)}><ul>{ks.map(k => <li key={k.kind}><Link href={'/staff/records/' + k.kind} className="flex min-h-11 items-center justify-between gap-3 text-wine underline-offset-4 hover:underline"><span>{kindName(k)}</span>{n.get(k.kind)?.n ? <span className="text-sm text-soft tabular-nums">{num(n.get(k.kind)!.n)}</span> : null}</Link></li>)}</ul></Section>)}</div></Page>
}
