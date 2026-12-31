// Tasks for one day. What is late comes first, and the person's own tasks stand out.
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Section, problem } from '../../ui/index.tsx'
import { Act, dayOf, ref, text } from '../parts/index.tsx'
import { useStore } from './here.tsx'

export function Errands() {
  const { d, choose } = useStore('errands')
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const items = x.items as Row[], groups = [['oj.now', items.filter(r => !r.done_at && r.due <= x.day)], ['oj.later', items.filter(r => !r.done_at && r.due > x.day)], ['oj.done', items.filter(r => r.done_at)]] as const, picks = { staff: (x.people as Row[]).map(p => ({ value: p.id, label: p.name })) }
    return <>{choose(x)}{x.leading && <div><Act op="errand.add" where={x.at} look="primary" label={t('oj.add')} submit={t('oj.add')} about={t('oj.add.what')} shapes={{ task: text(300), due: dayOf(), staff: ref(true) }} picks={picks} hints={{ staff: t('oj.staff.what') }} initial={{ due: x.day }} fixed={{ location: x.at }} done={d.reload} /></div>}
      {!items.length && <Notice>{t('oj.none')}</Notice>}
      {groups.map(([head, rows]) => rows.length > 0 && <Section key={head} title={t(head)}><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{rows.map(r => <Item key={r.id} r={r} x={x} picks={picks} done={d.reload} />)}</ul></Section>)}</> }}</Ready>
}
function Item({ r, x, picks, done }: { r: Row; x: Row; picks: { staff: { value: string; label: string }[] }; done: () => void }) {
  const act = useDo(done), on = act.busy ? !r.done_at : !!r.done_at, late = !r.done_at && r.due < x.day
  return <li className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1"><label className="flex min-h-12 min-w-0 flex-1 basis-56 cursor-pointer items-center gap-3 py-1"><input type="checkbox" className="size-6 shrink-0 accent-wine" checked={on} aria-busy={act.busy} onChange={() => { if (!act.busy) act.run('errand.done', { id: r.id, done: !r.done_at }) }} /><span className="grid min-w-0 gap-0.5"><span className="break-words whitespace-pre-line">{r.task}</span>
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-soft">{late && <Badge tone="bad">{t('oj.late')}</Badge>}{r.own ? <Badge tone="warn">{t('oj.own')}</Badge> : <span className="break-words">{r.name ?? t('oj.all')}</span>}<span>{r.done_at ? t('oj.by', { name: r.done_name, at: dateTime(r.done_at, x.tz) }) : date(r.due)}</span></span></span></label>
    {x.leading && <span className="flex flex-wrap">{!r.done_at && <Act op="errand.plan" where={x.at} size="sm" look="quiet" label={<>{t('oj.plan')}<span className="sr-only">: {r.task}</span></>} title={t('oj.plan')} submit={t('save')} about={<p className="font-bold break-words">{r.task}</p>} shapes={{ due: dayOf(), staff: ref(true) }} picks={picks} hints={{ staff: t('oj.staff.what') }} initial={{ due: late ? x.day : r.due, ...(picks.staff.some(p => p.value === r.staff) ? { staff: r.staff } : {}) }} fixed={{ id: r.id }} done={done} />}
      <Act op="errand.drop" where={x.at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {r.task}</span></>} title={t('oj.drop')} submit={t('oj.drop')} about={<p className="font-bold break-words">{r.task}</p>} fixed={{ id: r.id }} done={done} /></span>}
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</li>
}
