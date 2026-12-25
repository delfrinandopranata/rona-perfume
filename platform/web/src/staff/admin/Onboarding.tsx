// Opening data. Each source row is accepted, set aside with its reason, or left out on purpose.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Check, Field, Input, Notice, Outcome, Page, Ready, Section, Select, Table, Textarea } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Limited, csv, download } from '../office/parts.tsx'
import { columns, rowsOf } from './sheet.ts'

const cash = new Set(['price', 'unit_cost', 'total', 'paid'])
export default function Onboarding() {
  useLang(); const me = useMe(), d = useView('onboarding'), [batch, setBatch] = useState(''), [kind, setKind] = useState('product'), [text, setText] = useState(''), [out, setOut] = useState<number[]>([]), send = useDo(r => { d.reload(); setBatch(r.id); setText(''); setOut([]) }), { rows, missing } = rowsOf(kind, text, me.currency), show = (c: string, v: unknown) => v === undefined ? '–' : cash.has(c) && typeof v === 'number' ? money(v, me.currency) : String(v), many = rows.length > 200
  return <Page title={t('nav.onboarding')} lead={t('on.lead')}>
    <Limited roles={['buyer', 'admin', 'finance']} what="onboarding" />{me.can.includes('onboard.stage') && <Section title={t('on.new')}><div className="grid gap-4 sm:grid-cols-2"><Field label={t('on.kind')}><Select value={kind} onChange={e => { setKind(e.target.value); setOut([]); send.clear() }}>{Object.keys(columns).map(k => <option key={k} value={k}>{t('on.kind.' + k)}</option>)}</Select></Field><Field label={t('on.file')}><Input type="file" accept=".csv,.tsv,.txt,text/csv" className="py-2" onChange={async e => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); setOut([]); send.clear() } }} /></Field><Field label={t('on.paste')} hint={t('on.columns', { names: columns[kind].join(', ') })} className="sm:col-span-2"><Textarea rows={6} className="font-mono text-sm" value={text} onChange={e => { setText(e.target.value); setOut([]); send.clear() }} /></Field></div>
      <div className="flex flex-wrap gap-2"><Button look="plain" onClick={() => download(`rona-${kind}.csv`, columns[kind].join(',') + '\r\n')}>{t('on.template')}</Button></div>
      {text.trim() && missing.length > 0 && <Notice tone="warn">{t('on.missing', { names: missing.join(', ') })}</Notice>}{many && <Notice tone="bad">{t('on.many')}</Notice>}
      {rows.length > 0 && missing.length === 0 && !many && <><Table caption={t('on.preview')} rows={rows.map((r, i): Row => ({ ...r, i }))} id={r => String(r.i)} cols={[...columns[kind].map(c => ({ head: t('on.col.' + c), num: cash.has(c), cell: (r: Row) => show(c, r[c]) })), { head: t('on.leave'), cell: r => <Check label={<span className="sr-only">{t('on.leave.row', { n: r.i + 1 })}</span>} checked={out.includes(r.i + 1)} onChange={e => setOut(e.target.checked ? [...out, r.i + 1] : out.filter(n => n !== r.i + 1))} /> }]} /><Button className="justify-self-start" busy={send.busy} onClick={() => send.run('onboard.stage', { kind, rows, ...(out.length ? { exclude: out } : {}) })}>{t('on.check', { n: num(rows.length) })}</Button></>}
      <Outcome of={send} done={send.result && t('on.done', { ok: num(send.result.totals?.accepted ?? 0), held: num(send.result.totals?.quarantined ?? 0), out: num(send.result.totals?.excluded ?? 0), again: num(send.result.totals?.repeat ?? 0) })} /></Section>}
    <Section title={t('on.batches')}><p className="max-w-prose text-sm text-soft">{t('on.note')}</p><Ready of={d} empty={x => !x.batches.length && t('none')}>{x => <Table caption={t('on.batches')} rows={x.batches as Row[]} id={b => b.id} onOpen={b => setBatch(b.id === batch ? '' : b.id)} cols={[{ head: t('on.kind'), cell: b => t('on.kind.' + b.kind) }, { head: t('of.when'), cell: b => dateTime(b.at) }, { head: t('on.source'), num: true, cell: b => num(b.source) }, { head: t('on.accepted'), num: true, cell: b => num(b.accepted) }, { head: t('on.quarantined'), num: true, cell: b => num(b.quarantined) }, { head: t('on.excluded'), num: true, cell: b => num(b.excluded) }, { head: t('on.repeat'), num: true, cell: b => num(b.repeated) }]} />}</Ready></Section>
    {batch && <Batch key={batch} id={batch} />}</Page>
}
function Batch({ id }: { id: string }) {
  const d = useView('onboarding', { batch: id }), held = ((d.data?.items ?? []) as Row[]).filter(r => r.verdict === 'quarantined' && typeof r.body === 'object' && r.body)
  return <Section title={t('on.rows')} action={held.length ? <Button look="plain" size="sm" onClick={() => download(`rona-${held[0].kind}-perbaikan.csv`, csv(held.map(r => ({ row: r.n, reason: r.reason, ...r.body }))))}>{t('on.held.get')}</Button> : undefined}><Ready of={d}>{x => <Table caption={t('on.rows')} rows={x.items as Row[]} id={r => String(r.n)} cols={[{ head: t('on.row'), cell: r => num(r.n) }, { head: t('on.col.key'), cell: r => r.key || '–' }, { head: t('of.status'), cell: r => <Badge tone={r.verdict === 'accepted' ? 'good' : r.verdict === 'quarantined' ? 'warn' : 'plain'}>{t('on.' + r.verdict)}</Badge> }, { head: t('reason'), cell: r => why(r.reason) }]} />}</Ready></Section>
}
/** The server records its reasons in English. They are said again in the reader's language. */
const why = (r: string) => r === 'Excluded by operator' ? t('on.why.excluded') : r === 'Unknown SKU' ? t('on.why.sku') : r === 'Paid above total' ? t('on.why.paid') : r.startsWith('Invalid ') ? t('on.why.invalid', { field: columns.product.concat(columns.supplier, columns.opening, columns.order).includes(r.slice(8)) ? t('on.col.' + r.slice(8)) : r.slice(8) }) : r || '–'
