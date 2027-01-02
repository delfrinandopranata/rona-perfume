// What the store uses up besides its goods. One tap says how much is left; what has run out comes first.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, problem } from '../../ui/index.tsx'
import { Act, Chips, text } from '../parts/index.tsx'
import { useStore } from './here.tsx'
import { Needs } from './Needs.tsx'

export function Supplies() {
  const { d, choose } = useStore('supplies')
  return <Ready of={d}>{x => { const items = x.items as Row[]
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}{items.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(i => <Item key={i.id} i={i} x={x} done={d.reload} />)}</ul> : <Notice>{t('us.none')}{!x.leading && ' ' + t('us.none.crew')}</Notice>}
      {x.leading && <div><Act op="supplies.add" where={x.at} label={t('us.add')} submit={t('us.add')} about={t('us.add.what')} shapes={{ thing: text(80) }} fixed={{ location: x.at }} done={d.reload} /></div>}
      {x.many && <Needs done={d.reload} />}</> }}</Ready>
}
/** The button shows the new answer at once and goes back when the server refuses it. */
function Item({ i, x, done }: { i: Row; x: Row; done: () => void }) {
  const act = useDo(done), [picked, setPicked] = useState('')
  return <li className="flex flex-wrap items-end justify-between gap-3 px-4 py-3"><div className="grid min-w-0 flex-1 basis-60 gap-1.5"><Chips name={'level-' + i.id} label={<span className="break-words">{i.thing}</span>} value={act.busy ? picked : i.level} of={['enough', 'low', 'out'].map(v => ({ value: v, label: t('v.level.' + v) }))} onChange={level => { if (act.busy) return; setPicked(level); act.run('supplies.level', { id: i.id, level }) }} />
      <p className="flex flex-wrap items-center gap-2 text-sm text-soft">{i.ordered_at && <Badge tone={i.waited ? 'warn' : 'good'}>{i.waited ? t('us.late', { n: num(i.waited) }) : t('us.ordered')}</Badge>}<span>{i.ordered_at ? `${i.ordered_by}, ${dateTime(i.ordered_at, x.tz)}` : `${i.by}, ${dateTime(i.at, x.tz)}`}</span></p></div>
    {x.leading && <div className="flex flex-wrap gap-2">{i.level !== 'enough' && !i.ordered_at && <Act op="supplies.order" where={x.at} size="sm" label={<>{t('us.order')}<span className="sr-only">: {i.thing}</span></>} title={t('us.order')} submit={t('us.order')} about={<><p>{t('us.order.what')}</p><p className="mt-2 font-bold break-words">{i.thing}</p></>} fixed={{ id: i.id }} done={done} />}
      {i.waited && <Act op="supplies.order" where={x.at} size="sm" label={<>{t('us.again')}<span className="sr-only">: {i.thing}</span></>} title={t('us.again')} submit={t('us.again')} about={<><p className="font-bold break-words">{i.thing}</p><p className="mt-2">{t('us.again.what', { n: num(x.wait) })}</p></>} fixed={{ id: i.id }} done={done} />}
      {i.ordered_at && <Act op="supplies.unorder" where={x.at} size="sm" label={<>{t('us.undo')}<span className="sr-only">: {i.thing}</span></>} title={t('us.undo')} submit={t('us.undo')} about={<><p className="font-bold break-words">{i.thing}</p><p className="mt-2">{t('us.undo.what')}</p></>} fixed={{ id: i.id }} done={done} />}
      <Act op="supplies.rename" where={x.at} size="sm" look="quiet" label={<>{t('us.name')}<span className="sr-only">: {i.thing}</span></>} title={t('us.name')} about={t('us.name.what')} shapes={{ thing: text(80) }} initial={{ thing: i.thing }} fixed={{ id: i.id }} done={done} />
      <Act op="supplies.drop" where={x.at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {i.thing}</span></>} title={t('us.drop')} submit={t('us.drop')} about={<p className="font-bold break-words">{i.thing}</p>} fixed={{ id: i.id }} done={done} /></div>}
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</li>
}
