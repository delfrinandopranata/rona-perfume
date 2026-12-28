import { Follow, did, say, tell } from '../office/parts.tsx'
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { cash, inside } from '../../ui/form.tsx'
import { useMe } from '../me.ts'
import { channel } from '../parts/index.tsx'
import { Badge, Button, Dialog, Facts, Field, Notice, Outcome, Page, Ready, State, Table, Textarea, fieldName } from '../../ui/index.tsx'

/** The name behind the key of a row: an order number, a product, a way of paying, a shop. */
const named = (a: Row, v: unknown) => { const n = typeof v === 'string' ? a.names?.[v] as string | undefined : undefined; if (n?.startsWith('kind:')) return t('v.kind.' + n.slice(5)); const at = n?.startsWith('route:') && n.split(':'); return at ? channel(at[1]) + ' · ' + at.slice(2).join(':') : n?.replace(/\b\d{4}-\d\d-\d\d$/, x => date(x)) }
/** Money reads as money, and a key without a name as dots. */
const told = (a: Row, k: string, v: unknown, currency: string): ReactNode => { const name = named(a, v); return k === 'order' && name ? <Link href={'/staff/orders/' + v} className="-my-2.5 inline-flex min-h-11 min-w-11 items-center font-bold text-wine underline underline-offset-4">{name}</Link> : name ?? (typeof v === 'number' && (k === 'worth' || cash.has(k)) ? <b>{money(v, currency)}</b> : tell(k, v, currency, x => named(a, x) ?? (inside.test(x) ? '…' : x))) }
/** The product or order and the amount, so the list can be read without opening each row. */
const gist = (a: Row, currency: string) => { const s = a.summary as Row, name = Object.values(s ?? {}).filter(v => !(typeof v === 'string' && String(a.names?.[v]).startsWith('kind:'))).map(v => named(a, v)).find(Boolean), sum = Object.entries(s ?? {}).find(([k, v]) => typeof v === 'number' && cash.has(k))?.[1]; return name || sum != null ? <>{name}{name && sum != null && ' · '}{sum != null && <b className="whitespace-nowrap">{money(sum, currency)}</b>}</> : null }
export default function Approvals() {
  useLang(); const me = useMe(), d = useView('approvals', {}, 60), act = useDo(() => d.reload()), [on, set] = useState<Row | null>(null), [reason, setReason] = useState(''), [last, setLast] = useState(''), seen = useRef(new Set<string>())
  const open = [...(d.data?.items ?? []) as Row[]].sort((a, b) => Number(!!b.can) - Number(!!a.can)), rest = open.filter(r => r.can && r.id !== on?.id && !seen.current.has(r.id))
  // The next request is read with an empty reason, so a second press can never answer it by accident.
  const next = (was: string) => { seen.current.add(on!.id); setReason(''); setLast(was); act.clear(); set(rest[0] ?? null); if (!rest.length) say(t('state.' + was)) }
  const decide = async (accept: boolean) => { if (await act.run('approval.decide', { id: on!.id, accept, reason })) next(accept ? 'approved' : 'rejected') }
  return <Page title={t('nav.approvals')} lead={t('ap.lead')}><Ready of={d} empty={x => !x.items.length && t('ap.none')}>{() => <Table caption={t('nav.approvals')} rows={open} id={r => r.id} onOpen={r => { act.clear(); setReason(''); setLast(''); seen.current.clear(); set(r) }} cols={[{ at: 'lead', head: t('ap.about'), cell: r => did(r.op) }, { at: 'note', head: t('f.note'), cell: r => gist(r, me.currency) ?? '–' }, { at: 'side', head: 'Status', cell: r => <State of={r.state} /> }, { at: 'note', head: t('rc.updated'), cell: r => <span className="whitespace-nowrap">{dateTime(r.created)}</span> }, { at: 'note', head: '', cell: r => r.mine ? <Badge>{t('ap.mine')}</Badge> : r.can ? <Badge tone="warn">{t('ap.look')}</Badge> : null }]} />}</Ready>
    <Dialog open={!!on} onClose={() => set(null)} title={on ? did(on.op) : ''}>{on && <><Follow key={on.id} was={last} left={rest.length + 1} /><Facts items={[...(on.asker && !on.mine ? [[t('ap.by'), on.asker] as [string, string]] : []), ...(on.was != null ? [[t('ap.was'), money(on.was, me.currency)] as [string, string]] : []), ...Object.entries(on.summary as Row).filter(([k, v]) => k !== 'worth' || v).map(([k, v]) => [fieldName(k), told(on, k, v, me.currency)] as [string, ReactNode])]} />{on.answer && <Facts items={[[t('ap.answered'), on.answer.name ?? '–'], [t('ap.when'), dateTime(on.answer.at)], [t('ap.why'), on.answer.reason || '–']]} />}{on.state === 'pending' ? <p className="text-sm text-soft">{t('ap.until', { at: dateTime(on.expires) })}</p> : on.state === 'expired' && <Notice>{t('ap.late', { at: dateTime(on.expires) })}</Notice>}{on.can && <><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>{act.error && <Outcome of={act} />}<div className="flex flex-wrap gap-3"><Button busy={act.busy} need={[!reason.trim() && t('reason')]} onClick={() => decide(true)}>{t('ap.yes')}</Button><Button look="plain" disabled={act.busy} need={[!reason.trim() && t('reason')]} onClick={() => decide(false)}>{t('ap.no')}</Button>{rest.length > 0 && <Button look="quiet" disabled={act.busy} onClick={() => next('later')}>{t('ap.skip')}</Button>}</div></>}</>}</Dialog></Page>
}
