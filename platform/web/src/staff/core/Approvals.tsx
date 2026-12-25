import { did } from '../office/parts.tsx'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { cash } from '../../ui/form.tsx'
import { useMe } from '../me.ts'
import { Badge, Button, Dialog, Facts, Field, Outcome, Page, Ready, State, Table, Textarea, fieldName } from '../../ui/index.tsx'

/** Keys of rows become names, and money reads as money. */
const told = (a: Row, k: string, v: unknown, currency: string): ReactNode => { const name = typeof v === 'string' ? a.names?.[v] as string | undefined : undefined; return k === 'order' && name ? <Link href={'/staff/orders/' + v} className="font-bold text-wine underline underline-offset-4">{name}</Link> : name ? name.startsWith('kind:') ? t('v.kind.' + name.slice(5)) : name : typeof v === 'number' && (k === 'worth' || cash.has(k)) ? <b>{money(v, currency)}</b> : show(v) }
const show = (v: unknown): string => typeof v === 'object' && v ? JSON.stringify(v) : String(v)
export default function Approvals() {
  useLang(); const me = useMe(), d = useView('approvals', {}, 60), act = useDo(() => d.reload()), [on, set] = useState<Row | null>(null), [reason, setReason] = useState('')
  const decide = async (accept: boolean) => { if (await act.run('approval.decide', { id: on!.id, accept, reason })) set(null) }
  return <Page title={t('nav.approvals')} lead={t('ap.lead')}>{act.result && <Outcome of={act} />}<Ready of={d} empty={x => !x.items.length && t('ap.none')}>{x => <Table caption={t('nav.approvals')} rows={x.items as Row[]} id={r => r.id} onOpen={r => { act.clear(); setReason(''); set(r) }} cols={[{ head: t('f.kind'), cell: r => did(r.op) }, { head: t('rc.updated'), cell: r => dateTime(r.created) }, { head: 'Status', cell: r => <State of={r.state} /> }, { head: '', cell: r => r.mine ? <Badge>{t('ap.mine')}</Badge> : r.can ? <Badge tone="warn">{t('ap.look')}</Badge> : null }]} />}</Ready>
    <Dialog open={!!on} onClose={() => set(null)} title={on ? did(on.op) : ''}>{on && <><Facts items={Object.entries(on.summary as Row).filter(([k, v]) => k !== 'worth' || v).map(([k, v]) => [fieldName(k), told(on, k, v, me.currency)])} /><p className="text-sm text-soft">{t('ap.until', { at: dateTime(on.expires) })}</p>{on.can && <><Field label={t('reason')}><Textarea value={reason} onChange={e => setReason(e.target.value)} /></Field>{act.error && <Outcome of={act} />}<div className="flex gap-3"><Button busy={act.busy} disabled={!reason.trim()} onClick={() => decide(true)}>{t('ap.yes')}</Button><Button look="plain" disabled={act.busy || !reason.trim()} onClick={() => decide(false)}>{t('ap.no')}</Button></div></>}</>}</Dialog></Page>
}
