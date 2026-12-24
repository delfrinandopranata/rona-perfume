// One quote from draft to the last parcel.
import { useState } from 'react'
import { ApiError, staff, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Badge, Button, Dialog, Facts, Field, Notice, Page, Ready, Section, State, Table, Textarea, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Flow, key, one, text, whole } from '../office/parts.tsx'
import { QuoteForm } from './QuoteForm.tsx'

export default function Quote({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('trade', { quote: params.id }, 60), places = useView('organisation'), locations = (places.data?.locations ?? []) as Row[], placeName = (id: string) => locations.find(l => l.id === id)?.name ?? '–'
  const back = <Link href="/staff/trade" className="text-wine underline underline-offset-4">{t('nav.trade')}</Link>
  return <Ready of={d}>{x => {
    const q = (x.quotes as Row[]).find(y => y.id === params.id); if (!q) return <Page title={t('tr.quote')} lead={back}><Notice tone="warn">{t('tr.quote.gone')}</Notice></Page>
    const skus = (x.skus as Row[]).map(k => ({ value: k.id, label: k.name + ' · ' + k.code })), rich = q.total !== undefined, left = q.lines.reduce((a: number, l: Row) => a + l.qty - l.held - l.reserved - l.sent, 0), short = rich ? q.deposit - q.paid : 0, live = q.state === 'accepted'
    return <Page title={q.account_name} lead={back} action={<div className="flex flex-wrap items-center gap-2"><State of={q.state} />{q.expired && <Badge tone="bad">{t('state.expired')}</Badge>}</div>}>
      {q.expired && live && <Notice tone="warn">{t('tr.expired')}</Notice>}{live && rich && short > 0 && <Notice tone="warn">{t('err.DEPOSIT_DUE', { due: money(short, me.currency) })}</Notice>}
      <Facts items={[...(rich ? [[t('of.total'), <b>{money(q.total, me.currency)}</b>], [t('f.deposit'), money(q.deposit, me.currency)], [t('tr.paid'), money(q.paid, me.currency)]] as [string, any][] : []), [t('f.expires'), date(q.expires)], [t('f.location'), placeName(q.location)], [t('f.lead_days'), num(q.lead_days)], [t('f.min_units'), num(q.min_units)], [t('f.sample_allowance'), num(q.sample_allowance)], [t('f.artwork'), <>{q.artwork} {q.artwork_ok === q.artwork ? <Badge tone="good">{t('tr.artwork.signed')}</Badge> : <Badge tone="warn">{t('tr.artwork.open')}</Badge>}</>], [t('f.partial'), t(q.partial ? 'yes' : 'no')]]} />
      <div className="flex flex-wrap gap-2">
        {q.state === 'approved' && <Act op="trade.accept" look="primary" size="md" label={t('tr.accept')} lead={<p>{t('tr.accept.lead', { edition: q.artwork })}</p>} shapes={{ artwork: text(80), evidence: text(200) }} fixed={{ quote: q.id, rev: q.rev }} after={d.reload} />}
        {live && <Act op="trade.reserve" look="primary" size="md" label={t('tr.reserve')} lead={<p>{t(q.partial ? 'tr.reserve.partial' : 'tr.reserve.whole')}</p>} shapes={{ paste: { t: 'text', max: 20000, optional: true }, recipients: { t: 'list', optional: true, of: { t: 'obj', of: { sku: key, qty: whole(1, 10000), address: { t: 'text', max: 400 } } } }, keep_days: whole(1, 90) }} initial={{ keep_days: 30, recipients: [{}] }} hints={{ paste: t('tr.paste.hint'), keep_days: t('tr.keep.hint') }} picks={{ sku: q.lines.map((l: Row) => ({ value: l.sku, label: l.label })) }} map={v => ({ quote: q.id, keep_days: v.keep_days, recipients: [...((v.recipients ?? []) as Row[]).filter(r => r.sku || r.address || r.qty).map(r => ({ address: '', ...r })), ...pasted(v.paste ?? '', x.skus)] })} done={r => t('tr.reserved.done', { n: r.reserved, held: r.held })} after={d.reload} />}
        {live && <Act op="trade.payment" size="md" label={t('tr.pay')} lead={<p>{t('tr.pay.lead')}</p>} shapes={{ kind: one('transfer', me.market === 'ID' ? 'qris' : 'duitnow'), amount: whole(1), reference: text(80) }} fixed={{ quote: q.id }} initial={short > 0 ? { amount: short } : {}} done={r => t('tr.pay.done', { cleared: money(r.cleared, me.currency), deposit: money(r.deposit, me.currency) })} after={d.reload} />}
        {['draft', 'review', 'approved'].includes(q.state) && rich && <EditQuote id={q.id} skus={skus} accounts={x.accounts} locations={locations} after={d.reload} />}
      </div>
      <Section title={t('f.lines')}><Table caption={t('f.lines')} rows={q.lines as Row[]} id={l => l.sku} cols={[{ head: t('f.sku'), cell: l => l.label }, ...(rich ? [{ head: t('tr.unit'), num: true, cell: (l: Row) => money(l.unit, me.currency) }] : []), { head: t('tr.quoted'), num: true, cell: l => num(l.qty) }, { head: t('state.held'), num: true, cell: l => num(l.held) }, { head: t('state.reserved'), num: true, cell: l => num(l.reserved) }, { head: t('state.sent'), num: true, cell: l => num(l.sent) }, { head: t('tr.left'), num: true, cell: l => <b>{num(l.qty - l.held - l.reserved - l.sent)}</b> }]} />{live && <p className="text-sm text-soft">{t('tr.left.sum', { n: num(left) })}</p>}</Section>
      {x.parcels.length > 0 && <Section title={t('tr.parcels')}><Parcels rows={x.parcels} place={placeName} after={d.reload} /></Section>}
      {rich && me.kinds.some(k => k.kind === 'trade_quote') && <Flow key={q.rev + q.state} id={q.id} skip={['accepted']} after={d.reload} />}
    </Page> }}</Ready>
}
/** Rows copied from a sheet: product code, units, address, split by tab or semicolon. */
function pasted(body: string, skus: Row[]) { return body.split('\n').filter(l => l.trim()).map(l => { const [code = '', qty = '', ...rest] = l.split(/\t|;/), k = skus.find(s => s.code.toLowerCase() === code.trim().toLowerCase()); return { sku: k?.id ?? code.trim(), qty: Number(qty.trim()), address: rest.join(' ').trim() } }) }
function EditQuote({ id, skus, accounts, locations, after }: { id: string; skus: { value: string; label: string }[]; accounts: Row[]; locations: Row[]; after: () => void }) {
  const d = useView('doc', { id }); if (!d.data) return null
  return <QuoteForm look="plain" label={t('rc.edit')} record={d.data} skus={skus} picks={{ account: accounts.map(a => ({ value: a.id, label: a.legal_name })), location: locations.map(l => ({ value: l.id, label: l.name })) }} after={() => { d.reload(); after() }} />
}
export function Parcels({ rows, place, after, showQuote }: { rows: Row[]; place: (id: string) => string; after: () => void; showQuote?: boolean }) {
  useLang(); const me = useMe(), days = { keep_days: whole(1, 90) }, why = (p: Row) => p.problem && p.state !== 'purged' ? has('tr.problem.' + p.problem) ? t('tr.problem.' + p.problem) : p.problem : ''
  return <Table caption={t('tr.parcels')} rows={rows} id={p => p.id} cols={[{ head: t('f.sku'), cell: p => <><b>{num(p.qty)}×</b> {p.name} · {p.code}{showQuote && <> <Link href={'/staff/trade/quotes/' + encodeURIComponent(p.quote)} className="block text-wine underline underline-offset-4">{t('tr.quote.open')}</Link></>}</> }, { head: t('of.status'), cell: p => <><State of={p.problem === 'RELEASED' ? 'released' : p.state} />{why(p) && <span className="mt-1 block text-bad">{why(p)}</span>}</> }, { head: t('f.location'), cell: p => place(p.location) }, { head: t('tr.keep'), cell: p => p.addressed ? date(p.purge_at) : '–' },
    ...(['trade.dispatch', 'trade.readdress', 'trade.release', 'trade.address'].some(op => me.can.includes(op)) ? [{ head: t('of.actions'), cell: (p: Row) => p.state === 'held' || p.state === 'reserved' ? <div className="flex flex-wrap justify-end gap-2 sm:justify-start">{p.state === 'reserved' && p.addressed ? <Act op="trade.dispatch" look="primary" label={t('tr.dispatch')} shapes={{ evidence: text(200) }} hints={{ evidence: t('tr.dispatch.hint') }} fixed={{ parcel: p.id }} done={r => t('tr.dispatch.done', { value: money(r.invoiced, me.currency), deposit: money(r.deposit_used, me.currency) })} after={after} /> : null}{p.addressed ? <Address parcel={p.id} /> : null}<Act op="trade.readdress" label={t('tr.readdress')} shapes={{ address: { t: 'text', max: 400 }, ...days }} initial={{ keep_days: 30 }} fixed={{ parcel: p.id }} after={after} /><Act op="trade.release" label={t('tr.release')} lead={<p>{t('tr.release.lead')}</p>} shapes={{ reason: text(200) }} fixed={{ parcel: p.id }} after={after} /></div> : null }] : [])]} />
}
/** Shown only on request, and every look is recorded. Nothing is kept once the panel closes. */
function Address({ parcel }: { parcel: string }) {
  const me = useMe(), [open, set] = useState(false), [reason, setReason] = useState(''), [got, setGot] = useState<string | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false); if (!me.can.includes('trade.address')) return null
  const shut = () => { set(false); setGot(null); setReason(''); setError('') }, look = async () => { setBusy(true); setError(''); try { setGot((await staff.do('trade.address', { parcel, reason: reason.trim() })).address ?? '–') } catch (e) { setError(problem(e instanceof ApiError ? e : new ApiError('UNAVAILABLE'))) } setBusy(false) }
  return <><Button look="plain" size="sm" onClick={() => set(true)}>{t('tr.address')}</Button><Dialog open={open} onClose={shut} title={t('tr.address')}>{got !== null ? <><address className="rounded-md border border-line bg-surface p-4 break-words whitespace-pre-line not-italic">{got}</address><Button look="plain" className="no-print justify-self-start" onClick={() => print()}>{t('print')}</Button></> : <form className="grid gap-4" onSubmit={e => { e.preventDefault(); look() }}><p className="text-sm">{t('tr.address.lead')}</p><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>{error && <Notice tone="bad">{error}</Notice>}<Button type="submit" className="justify-self-start" busy={busy} disabled={!reason.trim()}>{t('of.view')}</Button></form>}</Dialog></>
}
