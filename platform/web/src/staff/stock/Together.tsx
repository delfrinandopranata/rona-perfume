// The lots of one delivery, checked in two steps by two people: one paper for all of them, then one release. A lot that differs is left out and goes its own way.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { ShapeForm, show } from '../../ui/form.tsx'
import { Button, Check, Dialog, Facts, Field, Input, Notice, Outcome, fieldName } from '../../ui/index.tsx'
import { say } from '../office/parts.tsx'
import { useMe } from '../me.ts'
import { skuName } from '../parts/index.tsx'

export function Together({ done }: { done: () => void }) {
  const me = useMe(), files = me.can.includes('lots.vouch'), frees = me.can.includes('lots.clear'), d = useView('lotpapers', {}, 0, files || frees), [open, set] = useState<string | null>(null), groups = new Map<string, Row[]>()
  for (const l of (d.data?.items ?? []) as Row[]) { const step = files && !l.doc ? 'file' : frees && l.state === 'review' && !l.mine && !l.received ? 'free' : ''; if (step) { const key = [step, l.supplier, l.po, step === 'free' && JSON.stringify(l.data)].join('|'); groups.set(key, [...groups.get(key) ?? [], l]) } }
  const many = [...groups].filter(([, l]) => l.length > 1), now = open ? groups.get(open) : undefined
  if (!many.length && !open) return null
  return <>{many.map(([key, l]) => <Notice key={key} title={t(key.startsWith('file') ? 'tg.file' : 'tg.free', { n: num(l.length) })} action={<Button size="sm" onClick={() => set(key)}>{t('tg.open')}</Button>}>{[l[0].po, l[0].who].filter(Boolean).join(' · ')}</Notice>)}
    <Dialog open={!!open} onClose={() => set(null)} title={t(open?.startsWith('file') ? 'tg.file.title' : 'tg.free.title')}>{open && now && <Group key={open} lots={now} step={open.startsWith('file') ? 'file' : 'free'} done={() => { set(null); say(t('saved')); d.reload(); done() }} />}</Dialog></>
}
function Group({ lots, step, done }: { lots: Row[]; step: 'file' | 'free'; done: () => void }) {
  const me = useMe(), act = useDo(done), [out, setOut] = useState<Set<string>>(new Set()), [reason, setReason] = useState(''), [first] = useState(() => lots.slice(0, 100)), chosen = first.filter(l => !out.has(l.id)), shapes = me.kinds.find(k => k.kind === 'authenticity')?.fields ?? {}
  const flip = (id: string) => setOut(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const list = <fieldset className="grid min-w-0"><legend className="pb-1 text-sm font-bold">{t('tg.chosen', { n: num(chosen.length), of: num(first.length) })}</legend><div className="max-h-64 overflow-y-auto rounded-md border border-line px-3" tabIndex={0} role="group" aria-label={t('nav.lots')}>{first.map(l => <Check key={l.id} checked={!out.has(l.id)} onChange={() => flip(l.id)} label={<><b>{l.code}</b> · {skuName(l)} · {num(l.units ?? 0)}{l.expiry && ` · ${date(l.expiry)}`}</>} />)}</div></fieldset>
  if (step === 'file') return <><p>{t('tg.file.what')}</p>{list}<ShapeForm shapes={shapes} currency={me.currency} busy={act.busy} error={act.error} wants={[!chosen.length && t('nav.lots')]} submit={t('tg.file.title')} onSubmit={data => act.run('lots.vouch', { lots: chosen.map(l => l.id), data })} /></>
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run('lots.clear', { lots: chosen.map(l => ({ id: l.id, rev: l.rev, doc: l.doc, doc_rev: l.doc_rev })), reason: reason.trim() }) }}><p>{t('tg.free.what')}</p><Facts items={Object.entries(lots[0].data as Row).map(([k, v]) => [fieldName(k), show(k, v, {}, me.currency)])} />{list}
    <Field label={t('reason')}><Input maxLength={200} value={reason} onChange={e => setReason(e.target.value)} /></Field>{act.error && <Outcome of={act} />}<Button type="submit" className="justify-self-start" busy={act.busy} need={[!chosen.length && t('nav.lots'), !reason.trim() && t('reason')]}>{t('tg.free.title')}</Button></form>
}
