// Scents that customers ask for and Rona does not sell. One tap counts the next person who asks.
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Notice, Page, Ready, problem } from '../../ui/index.tsx'
import { Act, one, text } from '../parts/index.tsx'
import { useStore } from './here.tsx'

export default function Wishes() {
  useLang(); const { d, choose } = useStore('wishes')
  return <Page title={t('nav.wishes')} lead={t('wi.lead')}><Ready of={d}>{x => { const items = x.items as Row[]
    return <>{choose(x)}{x.at && <div><Act op="wish.add" where={x.at} label={t('wi.add')} submit={t('wi.add')} about={t('wi.add.what')} shapes={{ thing: text(80) }} fixed={{ location: x.at }} done={d.reload} /></div>}
      {items.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(w => <Wish key={w.id} w={w} x={x} done={d.reload} />)}</ul> : <Notice>{t('wi.none')}</Notice>}</> }}</Ready></Page>
}
function Wish({ w, x, done }: { w: Row; x: Row; done: () => void }) {
  const act = useDo(done), name = <span className="sr-only">: {w.thing}</span>, about = <p className="font-bold break-words">{w.thing}</p>
  return <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div className="grid min-w-0 flex-1 basis-60 gap-1"><p className="flex flex-wrap items-center gap-2"><span className="min-w-0 font-bold break-words">{w.thing}</span>{w.answer && <Badge tone={w.answer === 'no' ? 'plain' : 'good'}>{t('v.verdict.' + w.answer)}</Badge>}</p>
      {w.said && <p className="break-words">{w.said}</p>}
      <p className="text-sm text-soft">{w.n ? t('wi.n', { n: w.n, day: date(w.last) }) : t('wi.old')}</p>{w.stores?.length > 0 && <p className="text-sm text-soft">{w.stores.map((s: Row) => `${s.name}: ${s.n}`).join(', ')}</p>}</div>
    <div className="flex flex-wrap gap-2">{x.at && <Button look="plain" size="sm" busy={act.busy} onClick={() => act.run('wish.again', { location: x.at, id: w.id })}>{t('wi.again')}{name}</Button>}
      {w.back && <Button size="sm" look="quiet" disabled={act.busy} onClick={() => act.run('wish.back', { id: w.id })}>{t('wi.back')}{name}</Button>}
      {x.choosing && <><Act op="wish.answer" size="sm" label={<>{t(w.answer ? 'wi.change' : 'wi.answer')}{name}</>} title={t(w.answer ? 'wi.change' : 'wi.answer')} submit={t('save')} about={<>{about}<p className="mt-2">{t('wi.answer.what')}</p></>} shapes={{ verdict: one(['here', 'plan', 'no']), said: text(120, true) }} initial={w.answer ? { verdict: w.answer, said: w.said ?? '' } : undefined} fixed={{ id: w.id }} done={done} />
        <Act op="wish.drop" size="sm" look="quiet" label={<>{t('remove')}{name}</>} title={t('wi.drop')} submit={t('wi.drop')} about={<>{about}<p className="mt-2">{t('wi.drop.what')}</p></>} fixed={{ id: w.id }} done={done} /></>}</div>
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</li>
}
