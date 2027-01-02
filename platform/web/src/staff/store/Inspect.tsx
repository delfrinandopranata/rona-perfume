// Checking a store on a walk through it: each point is good or needs work, beside what was wrong the last time.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Field, Notice, Ready, Section, Table, Textarea, problem } from '../../ui/index.tsx'
import { Act, Chips, text, useDraft } from '../parts/index.tsx'
import { useStore } from './here.tsx'

export function Inspect() {
  const { d, choose } = useStore('inspect')
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const points = x.points as Row[], past = x.past as Row[]
    return <>{choose(x)}{points.length ? <Walk key={x.at} at={x.at} points={points} done={d.reload} /> : <Notice>{t('iv.none')} {t(x.everyone ? 'iv.none.lead' : 'iv.none.crew')}</Notice>}
      <Section title={t('iv.past')}>{past.length ? <Table caption={t('iv.past')} rows={past} id={r => r.id} cols={[{ at: 'lead', head: t('ck.day'), cell: r => date(r.day) }, { at: 'side', head: t('iv.good'), num: true, cell: r => <b>{t('iv.of', { n: num(r.fine), of: num(r.points) })}</b> }, { at: 'fact', head: t('iv.by'), cell: r => r.by }, { at: 'note', head: t('iv.poor'), cell: r => r.poor.length ? <ul className="grid gap-1">{(r.poor as Row[]).map(m => <li key={m.id} className="break-words"><b>{m.point}</b>: {m.note}</li>)}</ul> : t('iv.all') }]} /> : <p className="text-soft">{t('iv.past.none')}</p>}</Section>
      {x.everyone && <Section title={t('iv.list')}>{points.length > 0 && <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{points.map(q => <li key={q.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1"><span className="min-w-0 flex-1 basis-56 py-2 break-words">{q.point}</span><div className="flex flex-wrap gap-2"><Act op="inspect.reword" size="sm" look="quiet" label={<>{t('iv.word')}<span className="sr-only">: {q.point}</span></>} title={t('iv.word')} about={t('iv.word.what')} shapes={{ point: text(160) }} initial={{ point: q.point }} fixed={{ id: q.id }} done={d.reload} /><Act op="inspect.drop" size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {q.point}</span></>} title={t('iv.drop')} submit={t('iv.drop')} about={<><p>{t('iv.drop.what')}</p><p className="mt-2 font-bold break-words">{q.point}</p></>} fixed={{ id: q.id }} done={d.reload} /></div></li>)}</ul>}
        <div><Act op="inspect.add" label={t('iv.add')} submit={t('iv.add')} about={t('iv.add.what')} shapes={{ point: text(160) }} done={d.reload} /></div></Section>}</> }}</Ready>
}
/** The answers stay in this tab, so a call or a customer in between loses nothing. */
function Walk({ at, points, done }: { at: string; points: Row[]; done: () => void }) {
  const { v, set, clear, note, draft } = useDraft('rona.draft.inspect.' + at, { fine: {} as Record<string, string>, notes: {} as Record<string, string> }, x => Object.keys(x.fine).length > 0), [saved, say] = useState(false), act = useDo(() => { clear(); say(true); done() }, draft)
  const left = points.filter(q => !v.fine[q.id] || v.fine[q.id] === 'poor' && !v.notes[q.id]?.trim()).length
  return <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!left && !act.busy) act.run('inspect.save', { location: at, marks: points.map(q => ({ id: q.id, fine: v.fine[q.id] === 'good', ...(v.fine[q.id] === 'poor' ? { note: v.notes[q.id]!.trim() } : {}) })) }) }}>{note}
    <ol className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{points.map(q => <li key={q.id} className="grid gap-3 px-4 py-3"><Chips name={'mark-' + q.id} label={<span className="break-words">{q.point}</span>} value={v.fine[q.id] ?? ''} of={['good', 'poor'].map(k => ({ value: k, label: t('iv.' + k) }))} onChange={k => { say(false); set({ ...v, fine: { ...v.fine, [q.id]: k } }) }} />
      {q.last && <p className={'text-sm break-words ' + (q.right ? 'text-soft' : 'text-warn')}>{t('iv.last', { x: q.last })}{q.times > 1 && ' · ' + t('iv.times', { n: num(q.times) })}{q.right && <span className="block">{t('iv.right', { at: dateTime(q.right.at), name: q.right.by })}</span>}</p>}
      {v.fine[q.id] === 'poor' && <Field label={<>{t('iv.wrong')}<span className="sr-only"> {q.point}</span></>}><Textarea rows={2} maxLength={300} value={v.notes[q.id] ?? ''} onChange={e => set({ ...v, notes: { ...v.notes, [q.id]: e.target.value } })} /></Field>}</li>)}</ol>
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" busy={act.busy} disabled={left > 0}>{t('iv.save')}</Button><p role="status" className="text-sm text-soft">{saved ? t('iv.done') : left > 0 ? t('iv.left', { n: num(left) }) : ''}</p></div></form>
}
