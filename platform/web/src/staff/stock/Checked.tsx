// After a count of a whole store many differences wait for the manager. The checked ones are approved in one go, each as its own record.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Check, Dialog, Field, Input, Notice, problem, thumb } from '../../ui/index.tsx'
import { say } from '../office/parts.tsx'
import { may, useMe } from '../me.ts'

export function Checked({ rows, place, done }: { rows: Row[]; place: (id: string) => string; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), mine = rows.filter(r => r.lot_state === 'released' && r.person !== me.person && may(me, 'count.approve', r.location)), shut = () => { set(false); done() }
  return <>{mine.length > 1 && <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('cy.go')} ({num(mine.length)})</Button>}<Dialog open={open} onClose={shut} title={t('cy.go')}>{open && <Many first={mine} place={place} close={shut} />}</Dialog></>
}
function Many({ first, place, close }: { first: Row[]; place: (id: string) => string; close: () => void }) {
  const act = useDo(), [list] = useState(first), [on, setOn] = useState<Set<string>>(new Set()), [saved, setSaved] = useState<Set<string>>(new Set()), [stuck, setStuck] = useState<Row | null>(null), [reason, setReason] = useState(''), [busy, setBusy] = useState(false)
  const left = list.filter(r => !saved.has(r.id)), chosen = left.filter(r => on.has(r.id)), units = (sign: number) => num(chosen.reduce((a, r) => a + Math.max(0, sign * (r.counted - r.book)), 0)), flip = (id: string) => setOn(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const send = async () => { setBusy(true); setStuck(null); const now = new Set(saved); for (const r of chosen) { if (!await act.run('count.approve', { id: r.id, accept: true, reason: reason.trim() })) { setStuck(r); setBusy(false); return } now.add(r.id); setSaved(new Set(now)) } setBusy(false); say(t('cy.saved', { n: num(now.size) })); close() }
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!busy) send() }}><p>{t('cy.what')}</p>
    <fieldset disabled={busy} className="grid min-w-0"><legend className="sr-only">{t('ct.title')}</legend><div role="group" tabIndex={0} aria-label={t('ct.title')} className="max-h-80 overflow-y-auto rounded-md border border-line px-3">{left.map(r => <Check key={r.id} checked={on.has(r.id)} onChange={() => flip(r.id)} label={<><b className={r.counted === r.book ? '' : 'text-bad'}>{r.counted > r.book ? '+' : ''}{num(r.counted - r.book)}</b> · {r.name} · {r.lot_code}<span className="block text-soft">{place(r.location)} · {t('ct.counted')} {num(r.counted)} · {t('ct.book')} {num(r.book)}{r.who && ' · ' + r.who}</span></>} />)}</div></fieldset>
    <p role="status" className="font-bold">{t('cy.sum', { n: num(chosen.length), less: units(-1), more: units(1) })}</p><Field label={t('reason')}><Input value={reason} maxLength={200} onChange={e => setReason(e.target.value)} /></Field>
    {act.error && stuck && <Notice tone="bad" title={t('cy.stuck', { lot: stuck.lot_code })}>{problem(act.error)}</Notice>}<Button type="submit" busy={busy} className={thumb} need={[!chosen.length && t('ct.title'), !reason.trim() && t('reason')]}>{t('cy.save', { n: num(chosen.length) })}</Button></form>
}
