// One tax document: the packet to file by hand, the office's answer, and the chain of corrections.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Facts, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Edit, Flow, Split, download, fieldName, one, opt, text, word } from '../office/parts.tsx'
import { monthName } from './accounts.ts'
import { filingForm, states } from './Filings.tsx'

const seen = ['tax_code', 'tax_exemption', 'buyer_name', 'buyer_tin', 'buyer_id_type', 'buyer_id', 'buyer_branch', 'buyer_sst', 'buyer_address', 'buyer_city', 'buyer_postcode', 'buyer_state', 'buyer_country', 'buyer_phone', 'buyer_email', 'party_fields']
/** What finance has to settle, in words. */
const finding = (f: Row, currency: string) => t('fd.' + f.code, { n: num(f.n ?? 0), amount: money(f.n ?? 0, currency), field: f.field ? fieldName(f.field) : '', list: (f.list ?? []).join(', ') + ((f.list?.length ?? 0) < (f.n ?? 0) ? ' …' : '') })
export default function Filing({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('filing', { id: params.id }), doc = useView('doc', { id: params.id }), again = () => { d.reload(); doc.reload() }
  const back = <Link href="/staff/filings" className="text-wine underline underline-offset-4">{t('nav.filings')}</Link>
  return <Ready of={d}>{f => { const p = f.packet, o = p.document, last = f.chain.at(-1)!, form = filingForm(me.market, !!p.month, o ? { order: [{ value: p.order ?? '', label: o.number }], parcel: [{ value: p.parcel ?? '', label: o.number }] } : {}), stops = f.findings.filter((x: Row) => x.stop), notes = f.findings.filter((x: Row) => !x.stop)
    return <Page title={word('template', p.template) + (p.month ? ' · ' + monthName(p.month) : o ? ' · ' + o.number : '')} lead={p.month ? <>{back}<br />{t('fl.month.lead')}</> : back} action={<State of={f.state} />}>
      {f.state === 'pending' && <Notice tone="warn">{t('fl.pending')}</Notice>}{f.state === 'rejected' && last.id !== f.id && <Notice action={<Button look="plain" size="sm" onClick={() => go('/staff/filings/' + encodeURIComponent(last.id))}>{t('open')}</Button>}>{t('fl.corrected')}</Notice>}
      {stops.length > 0 && <Notice tone="warn"><b>{t('fl.stop')}</b><ul className="list-disc pl-5">{stops.map((x: Row, i: number) => <li key={i}>{finding(x, me.currency)}</li>)}</ul></Notice>}
      {notes.length > 0 && <Notice><b>{t('fl.notes')}</b><ul className="list-disc pl-5">{notes.map((x: Row, i: number) => <li key={i}>{finding(x, me.currency)}</li>)}</ul></Notice>}
      <div className="no-print flex flex-wrap gap-2">
        {f.file && <Button look="primary" onClick={() => download(f.file.name, f.file.text, f.file.type)}>{t('fl.file')}</Button>}
        <Button look="plain" onClick={() => print()}>{t('print')}</Button><Button look="plain" onClick={() => download(`${p.template}-${o?.number ?? f.id}.json`, JSON.stringify({ status: f.state, submitted: false, revision: f.rev, ...p }, null, 2), 'application/json')}>{t('fl.packet')}</Button>
        {f.state === 'pending' && <Act op="filing.result" size="md" look="primary" label={t('fl.result')} lead={<p>{t('fl.result.lead')}</p>} shapes={{ outcome: one('acknowledged', 'rejected'), reference: text(120), reason: opt(text(300)) }} hints={{ reason: t('fl.reason.hint') }} fixed={{ id: f.id, rev: f.rev }} after={again} />}
        {['draft', 'review', 'approved'].includes(f.state) && doc.data && <Edit {...form} label={t('rc.edit')} size="md" record={doc.data} after={again} />}
        {f.state === 'rejected' && last.id === f.id && doc.data && <Edit {...form} label={t('fl.correct')} size="md" look="primary" initial={{ ...doc.data.data, acknowledgement: undefined, rejection: undefined, corrects: f.id }} subject={doc.data.subject} after={() => go('/staff/filings')} />}
      </div>
      <Split aside={<div className="no-print grid gap-5"><Flow key={f.rev + f.state} id={f.id} skip={['acknowledged', 'rejected']} after={again} /></div>}><Facts items={[[t('fl.seller'), p.seller], [t('f.market'), t('v.market.' + p.market)], [t('f.template'), word('template', p.template) + ' ' + p.template_version], [t('f.applicability'), p.applicability], ...seen.filter(k => p[k]).map((k): [string, string] => [fieldName(k), ['tax_code', 'buyer_id_type'].includes(k) ? word(k, p[k]) : k === 'buyer_state' ? states.find(s => s.value === p[k])?.label ?? p[k] : p[k]]), ...(p.month ? [[t('f.month'), monthName(p.month)]] as [string, string][] : []), ...(o ? [...(p.month ? [] : [[t('f.order'), o.number], [t('of.day'), date(o.day)]]), ...(o.fee ? [[t('fl.delivery'), money(o.fee, o.currency)]] : []), [t('of.total'), money(o.total, o.currency)], [t('pf.tax'), money(o.tax, o.currency)]] as [string, string][] : [])]} />
      {p.lines.length > 0 && <Section title={t('of.lines')}><Table caption={t('of.lines')} rows={(p.lines as Row[]).map((l, i): Row => ({ ...l, i }))} id={l => String(l.i)} cols={[{ head: t('f.sku'), cell: l => p.month ? l.name + ' · ' + date(l.day) : l.name + ' · ' + l.code }, { head: t('f.qty'), num: true, cell: l => num(l.qty - l.cancelled) }, { head: t('tr.unit'), num: true, cell: l => money(l.unit, o.currency) }, { head: t('fl.discount'), num: true, cell: l => money(l.discount, o.currency) }, { head: t('pf.tax'), num: true, cell: l => money(l.tax, o.currency) }, { head: t('of.total'), num: true, cell: l => money(l.net, o.currency) }]} /></Section>}
      {f.chain.length > 1 && <Section title={t('fl.chain')}><Table caption={t('fl.chain')} rows={f.chain as Row[]} id={c => c.id} cols={[{ head: t('f.reference'), cell: c => c.id === f.id ? <b>{c.reference || t('fl.this')}</b> : <Link href={'/staff/filings/' + encodeURIComponent(c.id)} className="text-wine underline underline-offset-4">{c.reference || t('open')}</Link> }, { head: t('of.status'), cell: c => <State of={c.state} /> }, { head: t('reason'), cell: c => c.rejection || '–' }, { head: t('rc.updated'), cell: c => dateTime(c.updated) }]} /></Section>}</Split>
    </Page> }}</Ready>
}
