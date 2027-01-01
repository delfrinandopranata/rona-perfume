// What a store does every day when it opens and closes. The team ticks it off, and whoever leads the store sees what was left.
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num, wall, weekday } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, useUrl } from '../../lib/router.tsx'
import { Notice, Page, Ready, Section, Table, problem } from '../../ui/index.tsx'
import { Act, Parts, list, one, partOf, ref, text } from '../parts/index.tsx'
import { Errands } from './Errands.tsx'
import { Faults } from './Faults.tsx'
import { Found } from './Found.tsx'
import { Helpers } from './Helpers.tsx'
import { Supplies } from './Supplies.tsx'
import { useStore } from './here.tsx'

const PARTS = ['open', 'close'] as const, WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
/** "Mon, Thu" for a task that belongs to some days of the week. */
const only = (days: string) => [...days].map(d => weekday(+d)).join(', ')
export default function Checklist() {
  useLang(); const part = partOf(useUrl())
  return <Page title={t('nav.checklist')} lead={t(part === 'found' ? 'lf.lead' : part === 'faults' ? 'fx.lead' : part === 'supplies' ? 'us.lead' : part === 'errands' ? 'oj.lead' : part === 'call' ? 'he.lead' : 'ck.lead')}><Parts base="/staff/checklist" on={part} label={t('nav.checklist')} items={[{ id: '', label: t('ck.tasks') }, { id: 'errands', label: t('oj.title') }, { id: 'faults', label: t('fx.title') }, { id: 'supplies', label: t('us.title') }, { id: 'found', label: t('lf.title') }, { id: 'call', label: t('he.title') }]} />{part === 'found' ? <Found /> : part === 'faults' ? <Faults /> : part === 'supplies' ? <Supplies /> : part === 'errands' ? <Errands /> : part === 'call' ? <Helpers /> : <Day />}</Page>
}
function Day() {
  const { d, choose } = useStore('chores')
  return <Ready of={d}>{x => { const places = x.places as Row[], items = x.items as Row[]
    if (!places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}
      {x.fix.length > 0 && <Section title={t('iv.fix')}><p className="text-sm text-soft">{t('iv.fix.what')}</p><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{(x.fix as Row[]).map(f => <Fix key={x.at + f.id} f={f} at={x.at} done={d.reload} />)}</ul></Section>}
      {!items.length && <Notice>{t(x.others.length || x.any ? 'ck.free' : 'ck.none')}{!x.leading && !x.any && ' ' + t('ck.none.crew')}</Notice>}
      {PARTS.map(p => { const mine = items.filter(i => i.part === p); return mine.length > 0 && <Section key={p} title={t('ck.' + p)}><p className="text-sm text-soft" role="status">{t('ck.count', { n: num(mine.filter(i => i.done).length), of: num(mine.length) })}</p>
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{mine.map(i => <Task key={x.at + x.day + i.id} i={i} x={x} done={d.reload} />)}</ul></Section> })}
      {x.leading && <div className="flex flex-wrap gap-2"><Act op="chore.add" where={x.at} label={t('ck.add')} submit={t('ck.add')} about={t('ck.add.what')} shapes={{ part: one([...PARTS]), task: text(160), weekdays: list(one(WEEK)), ...(x.guides.length ? { guide: ref(true) } : {}) }} picks={{ guide: choices(x) }} fixed={{ location: x.at }} done={d.reload} />{x.sources.length > 0 && <Act op="chore.copy" where={x.at} look="plain" label={t('ck.copy')} submit={t('ck.copy')} about={t('ck.copy.what')} shapes={{ from: ref() }} picks={{ from: (x.sources as Row[]).map(l => ({ value: l.id, label: l.name })) }} fixed={{ location: x.at }} done={d.reload} />}</div>}
      {x.others.length > 0 && <Section title={t('ck.others')}><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{(x.others as Row[]).map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1"><span className="grid min-w-0 flex-1 basis-56 py-2"><span className="break-words">{i.task}</span><span className="text-sm text-soft">{t('ck.' + i.part)} · {only(i.days)}</span></span><span className="flex flex-wrap"><How i={i} x={x} done={d.reload} /><Edit i={i} at={x.at} done={d.reload} /><Drop i={i} at={x.at} done={d.reload} /></span></li>)}</ul></Section>}
      {x.often.length > 0 && <Section title={t('ck.often')}><p className="text-sm text-soft">{t('ck.often.what')}</p><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{(x.often as Row[]).map(i => <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3"><span className="grid min-w-0 flex-1 basis-56"><span className="break-words">{i.task}</span><span className="text-sm text-soft">{t('ck.' + i.part)}</span></span><span className="text-warn">{t('ck.often.n', { n: num(i.left), of: num(i.due) })}</span></li>)}</ul></Section>}
      {x.past.length > 0 && <Section title={t('ck.past')}><p className="text-sm text-soft">{t('ck.past.what')}</p><Table caption={t('ck.past')} rows={x.past as Row[]} id={r => r.day} cols={[{ at: 'lead', head: t('ck.day'), cell: r => date(r.day) }, { at: 'side', head: t('ck.done'), num: true, cell: r => t('ck.of', { n: num(r.due - r.left.length), of: num(r.due) }) }, { at: 'note', head: t('ck.left'), cell: r => r.left.length ? (r.left as Row[]).map(l => l.task).join(' · ') : t('ck.all') }]} /></Section>}</> }}</Ready>
}
const choices = (x: Row) => (x.guides as Row[]).map(g => ({ value: g.id, label: g.title }))
/** The way to the guide that explains the task, and for a lead the choice of it. */
const How = ({ i, x, done }: { i: Row; x: Row; done: () => void }) => <>{i.guide && <Link href={'/staff/guides/' + i.guide} className="inline-flex min-h-11 items-center px-3 text-sm font-bold text-wine underline underline-offset-4">{t('ck.how')}<span className="sr-only">: {i.task}</span></Link>}
  {x.leading && x.guides.length > 0 && <Act op="chore.guide" where={x.at} size="sm" look="quiet" label={<>{t('ck.guide.set')}<span className="sr-only">: {i.task}</span></>} title={t('ck.guide.set')} submit={t('save')} about={<p className="font-bold break-words">{i.task}</p>} shapes={{ guide: ref(true) }} picks={{ guide: choices(x) }} initial={i.guide ? { guide: i.guide } : undefined} fixed={{ id: i.id }} done={done} />}</>
const Edit = ({ i, at, done }: { i: Row; at: string; done: () => void }) => <Act op="chore.edit" where={at} size="sm" look="quiet" label={<>{t('ck.edit')}<span className="sr-only">: {i.task}</span></>} title={t('ck.edit')} submit={t('save')} about={t('ck.edit.what')} shapes={{ part: one([...PARTS]), task: text(160), weekdays: list(one(WEEK)) }} initial={{ part: i.part, task: i.task, weekdays: [...((i.days ?? '') as string)].map(d => WEEK[+d]) }} fixed={{ id: i.id }} done={done} />
const Drop = ({ i, at, done }: { i: Row; at: string; done: () => void }) => <Act op="chore.drop" where={at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {i.task}</span></>} title={t('ck.drop')} submit={t('ck.drop')} about={<><p>{t('ck.drop.what')}</p><p className="mt-2 font-bold break-words">{i.task}</p></>} fixed={{ id: i.id }} done={done} />
/** Something that the last check of the store found. */
function Fix({ f, at, done }: { f: Row; at: string; done: () => void }) {
  const act = useDo(done), on = act.busy ? !f.righted : !!f.righted
  return <li className="px-4 py-1"><label className="flex min-h-12 cursor-pointer items-center gap-3 py-1"><input type="checkbox" className="size-6 shrink-0 accent-wine" checked={on} aria-busy={act.busy} onChange={() => { if (!act.busy) act.run('inspect.right', { location: at, point: f.id, done: !f.righted }) }} /><span className="grid min-w-0"><span className="break-words">{f.note}</span><span className="text-sm break-words text-soft">{f.point}{f.times > 1 && <> · <b className="text-warn">{t('iv.times', { n: num(f.times) })}</b></>}</span>{f.righted && <span className="text-sm text-soft">{t('iv.right', { at: dateTime(f.righted), name: f.by })}</span>}</span></label>
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</li>
}
/** The box shows the new state at once and goes back when the server refuses it. */
function Task({ i, x, done }: { i: Row; x: Row; done: () => void }) {
  const act = useDo(done), on = act.busy ? !i.done : !!i.done
  return <li className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1"><label className="flex min-h-12 min-w-0 flex-1 basis-56 cursor-pointer items-center gap-3 py-1"><input type="checkbox" className="size-6 shrink-0 accent-wine" checked={on} aria-busy={act.busy} onChange={() => { if (!act.busy) act.run('chore.tick', { id: i.id, done: !i.done }) }} /><span className="grid min-w-0"><span className="break-words">{i.task}</span>{x.leading && i.days && <span className="text-sm text-soft">{only(i.days)}</span>}{i.done && <span className="text-sm text-soft">{t('ck.by', { name: i.done.by, time: wall(i.done.at, x.tz).slice(11, 16) })}</span>}</span></label>
    <span className="flex flex-wrap"><How i={i} x={x} done={done} />{x.leading && <><Edit i={i} at={x.at} done={done} /><Drop i={i} at={x.at} done={done} /></>}</span>
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</li>
}
