// One tax document: the packet to file by hand, the office's answer, and the chain of corrections.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Facts, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Edit, Flow, download, one, opt, text, word } from '../office/parts.tsx'
import { filingSkip, localTemplates } from './Filings.tsx'

export default function Filing({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('filing', { id: params.id }), doc = useView('doc', { id: params.id }), again = () => { d.reload(); doc.reload() }
  const back = <Link href="/staff/filings" className="text-wine underline underline-offset-4">{t('nav.filings')}</Link>
  return <Ready of={d}>{f => { const p = f.packet, o = p.document, last = f.chain.at(-1)!, orders = o ? [{ value: o.id, label: o.number }] : []
    return <Page title={word('template', p.template) + (o ? ' · ' + o.number : '')} lead={back} action={<State of={f.state} />}>
      {f.state === 'pending' && <Notice tone="warn">{t('fl.pending')}</Notice>}{f.state === 'rejected' && last.id !== f.id && <Notice action={<Button look="plain" size="sm" onClick={() => go('/staff/filings/' + encodeURIComponent(last.id))}>{t('open')}</Button>}>{t('fl.corrected')}</Notice>}
      <div className="no-print flex flex-wrap gap-2">
        <Button look="plain" onClick={() => print()}>{t('print')}</Button><Button look="plain" onClick={() => download(`${p.template}-${o?.number ?? f.id}.json`, JSON.stringify({ status: f.state, submitted: false, revision: f.rev, ...p }, null, 2), 'application/json')}>{t('fl.packet')}</Button>
        {f.state === 'pending' && <Act op="filing.result" size="md" look="primary" label={t('fl.result')} lead={<p>{t('fl.result.lead')}</p>} shapes={{ outcome: one('acknowledged', 'rejected'), reference: text(120), reason: opt(text(300)) }} hints={{ reason: t('fl.reason.hint') }} fixed={{ id: f.id, rev: f.rev }} after={again} />}
        {['draft', 'review', 'approved'].includes(f.state) && doc.data && <Edit kind="filing" label={t('rc.edit')} size="md" record={doc.data} skip={filingSkip} change={localTemplates(me.market)} picks={{ order: orders }} after={again} />}
        {f.state === 'rejected' && last.id === f.id && doc.data && <Edit kind="filing" label={t('fl.correct')} size="md" look="primary" skip={filingSkip} change={localTemplates(me.market)} picks={{ order: orders }} initial={{ ...doc.data.data, acknowledgement: undefined, rejection: undefined, corrects: f.id }} subject={doc.data.subject} after={() => go('/staff/filings')} />}
      </div>
      <Facts items={[[t('fl.seller'), p.seller], [t('f.market'), t('v.market.' + p.market)], [t('f.template'), word('template', p.template) + ' ' + p.template_version], [t('f.applicability'), p.applicability], [t('f.party_fields'), p.party_fields], ...(o ? [[t('f.order'), o.number], [t('of.day'), date(o.day)], [t('of.total'), money(o.total, o.currency)], [t('pf.tax'), money(o.tax, o.currency)]] as [string, string][] : [])]} />
      {p.lines.length > 0 && <Section title={t('of.lines')}><Table caption={t('of.lines')} rows={(p.lines as Row[]).map((l, i): Row => ({ ...l, i }))} id={l => String(l.i)} cols={[{ head: t('f.sku'), cell: l => l.name + ' · ' + l.code }, { head: t('f.qty'), num: true, cell: l => num(l.qty - l.cancelled) }, { head: t('tr.unit'), num: true, cell: l => money(l.unit, o.currency) }, { head: t('fl.discount'), num: true, cell: l => money(l.discount, o.currency) }, { head: t('pf.tax'), num: true, cell: l => money(l.tax, o.currency) }, { head: t('of.total'), num: true, cell: l => money(l.net, o.currency) }]} /></Section>}
      {f.chain.length > 1 && <Section title={t('fl.chain')}><Table caption={t('fl.chain')} rows={f.chain as Row[]} id={c => c.id} cols={[{ head: t('f.reference'), cell: c => c.id === f.id ? <b>{c.reference || t('fl.this')}</b> : <Link href={'/staff/filings/' + encodeURIComponent(c.id)} className="text-wine underline underline-offset-4">{c.reference || t('open')}</Link> }, { head: t('of.status'), cell: c => <State of={c.state} /> }, { head: t('reason'), cell: c => c.rejection || '–' }, { head: t('rc.updated'), cell: c => dateTime(c.updated) }]} /></Section>}
      <div className="no-print grid gap-5"><Flow key={f.rev + f.state} id={f.id} skip={['acknowledged', 'rejected']} after={again} /></div>
    </Page> }}</Ready>
}
