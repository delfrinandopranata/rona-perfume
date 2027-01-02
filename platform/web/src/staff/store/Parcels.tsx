// Many parcels in one go: tracking numbers from a file, the courier who takes them, and the ones that arrived.
// Each parcel is still saved by itself, so one that cannot move never holds up or hides the others.
import { useCallback, useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Check, Dialog, Field, Input, Notice, problem, thumb } from '../../ui/index.tsx'
import { say } from '../office/parts.tsx'
import { may, useMe } from '../me.ts'
import { Row2 } from '../parts/index.tsx'
import { ReportFile, TrackColumns } from '../parts/Report.tsx'
import type { Loaded } from '../parts/Report.tsx'
import { remember } from '../parts/report.ts'
import { channel } from '../products/Variant.tsx'

type Job = 'track' | 'accepted' | 'delivered' | 'pack'
type Got = { lines: { id: string; number: string; tracking: string }[]; ready: boolean; head: string[]; map: unknown }
export function Parcels({ rows, done }: { rows: Row[]; done: () => void }) {
  const me = useMe(), [job, set] = useState<Exclude<Job, 'pack'> | null>(null), mine = rows.filter(p => !p.undo && may(me, 'parcel.update', p.location)), of: Record<Exclude<Job, 'pack'>, Row[]> = { track: mine.filter(p => ['packed', 'label_unknown'].includes(p.state)), accepted: mine.filter(p => p.state === 'labelled' && p.tracking), delivered: mine.filter(p => p.state === 'accepted') }, shown = (['track', 'accepted', 'delivered'] as const).filter(j => of[j].length > (j === 'track' ? 0 : 1))
  // The list stays as it was opened. A parcel that is done would otherwise vanish between two presses.
  return <>{shown.length > 0 && <Row2>{shown.map(j => <Button key={j} look="plain" size="sm" onClick={() => set(j)}>{t('pz.' + j)} ({num(of[j].length)})</Button>)}</Row2>}<Dialog open={!!job} onClose={() => { set(null); done() }} title={t('pz.' + (job ?? 'track'))}>{job && <Many key={job} job={job} first={of[job]} close={n => { set(null); say(t('pz.saved', { n: num(n) })); done() }} />}</Dialog></>
}
/** Marketplace orders that are picked in full need no carrier choice here, so they are packed as whole orders, one parcel each. */
export function PackMany({ rows, done }: { rows: Row[]; done: () => void }) {
  const me = useMe(), [open, set] = useState(false), ready = rows.filter(o => o.fulfil === 'marketplace' && o.label !== 'waiting' && o.loose.length <= 60 && may(me, 'parcel.pack', o.location)), shut = () => { set(false); done() }
  return <>{ready.length > 1 && <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('pz.pack')} ({num(ready.length)})</Button>}<Dialog open={open} onClose={shut} title={t('pz.pack')}>{open && <Many job="pack" first={ready} close={n => { say(t('pz.saved', { n: num(n) })); shut() }} />}</Dialog></>
}
function Many({ job, first, close }: { job: Job; first: Row[]; close: (n: number) => void }) {
  const act = useDo(), [list] = useState(first), [out, setOut] = useState<Set<string>>(() => new Set(job === 'delivered' ? first.map(p => p.id as string) : [])), [saved, setSaved] = useState<Set<string>>(new Set()), [stuck, setStuck] = useState<Row | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [data, setData] = useState<Loaded | null>(null), [got, setGot] = useState<Got | null>(null), take = useCallback((r: Got) => setGot(r), [])
  const numbers = new Map(got?.lines.map(l => [l.id, l.tracking])), chosen = list.filter(p => !saved.has(p.id) && !out.has(p.id) && (job !== 'track' || numbers.has(p.id))), flip = (id: string) => setOut(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  const send = async () => {
    setBusy(true); setStuck(null); const now = new Set(saved); if (job === 'track') remember('track', got!.head, got!.map)
    for (const p of chosen) { if (!await (job === 'pack' ? act.run('parcel.pack', { order: p.id, holds: p.loose }) : act.run('parcel.update', { id: p.id, to: job === 'track' ? 'labelled' : job, evidence: note.trim(), ...(job === 'track' ? { tracking: numbers.get(p.id) } : {}) }))) { setStuck(p); setBusy(false); return } now.add(p.id); setSaved(new Set(now)) }
    setBusy(false); close(now.size)
  }
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!busy) send() }}><p>{t('pz.' + job + '.what')}</p>
    {job === 'track' ? <><ReportFile what={t('pz.file')} onData={setData} />{data && <TrackColumns data={data} parcels={list as unknown as { id: string; number: string; ext?: string | null }[]} onRows={take} />}</>
      : <fieldset disabled={busy} className="grid min-w-0"><legend className="pb-1 text-sm font-bold">{t('pz.chosen', { n: num(chosen.length) })}</legend><div className="max-h-72 overflow-y-auto rounded-md border border-line px-3" tabIndex={0} role="group" aria-label={t('pa.title')}>{list.filter(p => !saved.has(p.id)).map(p => <Check key={p.id} checked={!out.has(p.id)} onChange={() => flip(p.id)} label={<><b>{p.number}</b> · {p.carrier ?? channel(p.origin)}{p.notes > 0 && <> · <b>{t('oq.title')}</b></>}<span className="block text-soft">{p.tracking}</span></>} />)}</div></fieldset>}
    {job !== 'pack' && <Field label={t('f.evidence')} hint={t('pz.' + job + '.note')}><Input maxLength={300} value={note} onChange={e => setNote(e.target.value)} /></Field>}
    {saved.size > 0 && <p role="status">{t('pz.saved', { n: num(saved.size) })}</p>}{act.error && stuck && <Notice tone="bad" title={t('pz.stuck', { number: stuck.number })}>{problem(act.error)}{job !== 'track' && ' ' + t('pz.leave')}</Notice>}
    <Button type="submit" busy={busy} className={thumb} need={[job === 'track' && (!data || !got?.ready) && t('rp.file'), !chosen.length && t('pa.title'), job !== 'pack' && !note.trim() && t('f.evidence')]}>{t('pz.go', { n: num(chosen.length) })}</Button></form>
}
