// Small pieces shared by the marketplace screens.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Notice, Outcome, Ready, Textarea } from '../../ui/index.tsx'

export const shopName = (x: Row) => `${has('ch.route.' + x.route) ? t('ch.route.' + x.route) : x.route} · ${x.shop}`
export const originName = (o: string) => has('ch.origin.' + o) ? t('ch.origin.' + o) : o || t('state.unknown')
/** A held or refused code in plain words. An unnamed code is shown as it is, so support can look it up. */
export const why = (code: string) => { const c = code.replace(/^orders held: /, ''); return has('err.' + c) ? t('err.' + c) : has('ch.why.' + c) ? t('ch.why.' + c) : c }
export function Trail({ id }: { id: string }) {
  useLang(); const d = useView('channeltrail', { id })
  return <Ready of={d} empty={x => !x.items.length && t('ch.trail.none')}>{x => <ol className="grid gap-3 text-sm">{(x.items as Row[]).map((a, i) => <li key={i} className="grid gap-0.5 border-b border-line pb-2"><span className="font-bold">{has('ch.op.' + a.op) ? t('ch.op.' + a.op) : a.op}</span>{a.reason && <span>{a.reason}</span>}<span className="text-soft">{a.name} · {dateTime(a.at)}</span></li>)}</ol>}</Ready>
}
/** One command behind a reason and a last look at what it does. */
export function Ask({ title, body, op, input, open, onClose, onDone, danger, children, ready = true }: { title: string; body?: ReactNode; op: string; input: (reason: string) => Row; open: boolean; onClose: () => void; onDone: () => void; danger?: boolean; children?: ReactNode; ready?: boolean }) {
  useLang(); const act = useDo(onDone), [reason, set] = useState(''), over = () => { act.clear(); set(''); onClose() }
  return <Dialog open={open} onClose={over} title={title}>{act.result ? <><Outcome of={act} /><Button look="plain" className="justify-self-start" onClick={over}>{t('close')}</Button></> : <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run(op, input(reason)) }}>{body && <Notice tone={danger ? 'warn' : 'plain'}>{body}</Notice>}{children}<Field label={t('reason')}><Textarea value={reason} onChange={e => set(e.target.value)} /></Field>{act.error && <Outcome of={act} />}<Button type="submit" look={danger ? 'danger' : 'primary'} className="justify-self-start" busy={act.busy} disabled={!ready} need={[!reason.trim() && t('reason')]}>{title}</Button></form>}</Dialog>
}
