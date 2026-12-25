// Any reviewed record or case, drawn from the field shapes the server publishes. Areas can embed <Records kind="…" subject="…">.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, volume } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { ShapeForm, cash } from '../../ui/form.tsx'
import type { Picks } from '../../ui/form.tsx'
import { Button, Dialog, Facts, Field, Input, Notice, Outcome, Page, Ready, Section, Select, State, Table, Textarea, fieldName } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { useChoices } from '../parts/index.tsx'

const kindName = (k: { kind: string; title: string }) => has('kind.' + k.kind) ? t('kind.' + k.kind) : k.title
/** A stored value as people read it: names for ids, words for codes, money and volume in everyday units. */
function show(k: string, v: unknown, picks: Picks, currency: string): string {
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ') : show(k, x, picks, currency)).join('; ') || '–'
  if (typeof v === 'boolean') return t(v ? 'yes' : 'no')
  if (v === undefined || v === null || v === '') return '–'
  if (typeof v === 'number') return cash.has(k) ? money(v, currency) : k.endsWith('_ul') ? volume(v) : String(v)
  if (typeof v === 'object') return Object.entries(v).map(([a, b]) => `${fieldName(a)}: ${show(a, b, picks, currency)}`).join(', ')
  return picks[k]?.find(o => o.value === v)?.label ?? (has(`v.${k}.${v}`) ? t(`v.${k}.${v}`) : /^\d{4}-\d\d-\d\d$/.test(String(v)) ? date(String(v)) : String(v))
}
/** What a row is about, in the first few meaningful fields. */
const gist = (d: Row, picks: Picks, currency: string) => Object.entries(d.data as Row).filter(([, v]) => typeof v === 'string' && v && !/^\d{4}-\d\d-\d\d$/.test(v)).slice(0, 2).map(([k, v]) => show(k, v, picks, currency)).join(' · ').slice(0, 90) || d.id
/** `after` runs once a record was saved or moved, for a page that shows the same records elsewhere. */
export function Records({ kind, subject = '', picks = {}, subjects, after }: { after?: () => void; kind: string; subject?: string; picks?: Picks; subjects?: { value: string; label: string }[] }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === kind), writes = (r: Row) => !!k?.canWrite && (!k.at || k.at.includes(r.data.location)), own = k?.at && picks.location ? { ...picks, location: picks.location.filter(l => k.at!.includes(l.value)) } : picks, d = useView('docs', { kind, subject }), save = useDo(() => { d.reload(); set(null); after?.() }), move = useDo(() => { d.reload(); setOpen(null); after?.() }), [edit, set] = useState<Row | null>(null), [open, setOpen] = useState<string | null>(null), [about, setAbout] = useState(subject)
  if (!k) return <Notice tone="warn">{t('nav.missing')}</Notice>
  const needs = k.subject && k.subject !== 'free' && !subject
  return <div className="grid gap-4">{k.canWrite && <Button className="justify-self-start" onClick={() => { save.clear(); setAbout(subject); set({}) }}>{t('rc.new')}</Button>}<Outcome of={{ error: null, result: save.result ?? move.result }} />
    <Ready of={d} empty={x => !x.items.length && t('none')}>{x => <Table caption={kindName(k)} rows={x.items as Row[]} id={r => r.id} onOpen={r => { move.clear(); setOpen(r.id) }} cols={[{ head: kindName(k), cell: r => gist(r, picks, me.currency) }, { head: 'Status', cell: r => <State of={r.state} /> }, { head: t('f.expires'), cell: r => date(r.expires) }, { head: t('rc.updated'), cell: r => dateTime(r.updated) }]} />}</Ready>
    <Dialog open={!!edit} onClose={() => set(null)} title={edit?.id ? t('rc.edit') : t('rc.new')}>{edit && <>{edit.id && <Notice tone="warn">{t('rc.again')}</Notice>}{(needs || k.subject === 'free') && !edit.id && <Field label={t('f.subject')} optional={!needs}>{subjects ? <Select value={about} onChange={e => setAbout(e.target.value)}><option value="">{t('choose')}</option>{subjects.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select> : <Input value={about} onChange={e => setAbout(e.target.value)} />}</Field>}<ShapeForm shapes={k.fields} initial={edit.data} given={own.location?.length === 1 && k.fields.location && !k.fields.location.optional ? { location: own.location[0].value } : undefined} picks={own} currency={me.currency} busy={save.busy} error={save.error} submit={t('save')} onSubmit={data => save.run('doc.save', { ...(edit.id ? { id: edit.id, rev: edit.rev } : {}), kind, subject: edit.id ? edit.subject : about, data })} /></>}</Dialog>
    <Dialog side open={!!open} onClose={() => setOpen(null)} title={kindName(k)}>{open && <One id={open} picks={picks} subjects={subjects} writes={writes} move={move} onEdit={r => { setOpen(null); save.clear(); set(r) }} />}</Dialog></div>
}
function One({ id, picks, subjects, writes, move, onEdit }: { id: string; picks: Picks; subjects?: { value: string; label: string }[]; writes: (r: Row) => boolean; move: ReturnType<typeof useDo>; onEdit: (r: Row) => void }) {
  const d = useView('doc', { id }), [reason, setReason] = useState(''), { currency } = useMe()
  return <Ready of={d}>{r => <><p className="flex items-center gap-2"><State of={r.state} /><span className="text-sm text-soft">{t('rc.rev', { n: r.rev })}</span></p><Facts items={[...(r.subject ? [[t('f.subject'), subjects?.find(o => o.value === r.subject)?.label ?? r.subject] as [string, string]] : []), ...Object.entries(r.data as Row).map(([k, v]) => [fieldName(k), show(k, v, picks, currency)] as [string, string])]} />{writes(r) && <Button look="plain" className="justify-self-start" onClick={() => onEdit(r)}>{t('rc.edit')}</Button>}
    {r.next.length > 0 && <Section title={t('rc.to')}><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>{move.error && <Outcome of={move} />}<div className="flex flex-wrap gap-2">{(r.next as string[]).map(to => <Button key={to} look={to === 'approved' ? 'primary' : 'plain'} disabled={!reason.trim()} busy={move.busy} onClick={() => move.run('doc.move', { id, rev: r.rev, to, reason })}>{has('state.' + to) ? t('state.' + to) : to}</Button>)}</div></Section>}
    <Section title={t('history')}><ol className="grid gap-2 text-sm">{(r.history as Row[]).map((h, i) => <li key={i} className="flex justify-between gap-3"><span><State of={h.state} /> {h.note}</span><span className="shrink-0 text-soft">{dateTime(h.at)}</span></li>)}</ol></Section></>}</Ready>
}
export default function RecordsPage({ params }: { params: Params }) {
  useLang(); const me = useMe(), pick = useChoices(), k = me.kinds.find(x => x.kind === params.kind)
  if (params.kind) return <Page title={k ? kindName(k) : t('nav.records')} lead={<Link href="/staff/records" className="text-wine underline underline-offset-4">{t('nav.records')}</Link>}><Records key={params.kind} kind={params.kind} picks={{ sku: pick.sku(), location: pick.location }} subjects={k?.subject === 'sku' ? pick.sku() : k?.subject === 'scent' ? pick.scent : undefined} /></Page>
  return <Page title={t('nav.records')} lead={t('rc.lead')}><ul className="grid gap-x-8 sm:grid-cols-2">{me.kinds.map(x => <li key={x.kind} className="border-b border-line"><Link href={'/staff/records/' + x.kind} className="flex min-h-12 items-center text-wine underline-offset-4 hover:underline">{kindName(x)}</Link></li>)}</ul></Page>
}
