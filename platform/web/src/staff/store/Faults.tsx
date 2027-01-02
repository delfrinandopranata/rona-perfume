// Things in the store that are broken: what stops the store from selling comes first, then the oldest.
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Act, dayOf, text, yes } from '../parts/index.tsx'
import { useStore } from './here.tsx'

export function Faults() {
  const { d, choose } = useStore('faults')
  return <Ready of={d}>{x => { const items = x.items as Row[], open = items.filter(r => !r.fixed_at), done = items.filter(r => r.fixed_at)
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}<div><Act op="fault.add" where={x.at} look="primary" label={t('fx.add')} submit={t('fx.add')} shapes={{ thing: text(80), wrong: text(300), stops: yes }} fixed={{ location: x.at }} done={d.reload} /></div>
      <Section title={t('fx.open')}>{open.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{open.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1"><p className="flex flex-wrap items-center gap-2"><span className="font-bold break-words">{r.thing}</span>{!!r.stops && <Badge tone="bad">{t('fx.stops')}</Badge>}{r.ready && r.ready < x.day && <Badge tone="warn">{t('fx.late')}</Badge>}</p><p className="break-words">{r.wrong}</p>
          <p className="text-sm break-words">{r.repair ? t('fx.plan', { who: r.repair, day: date(r.ready) }) : t('fx.noplan')}</p><p className="text-sm text-soft">{r.by}, {dateTime(r.at, x.tz)}</p></div>
        <div className="flex flex-wrap gap-2">{x.leading && <Act op="fault.plan" where={x.at} size="sm" label={<>{t('fx.arrange')}<span className="sr-only">: {r.thing}</span></>} title={t('fx.arrange')} submit={t('save')} about={<p className="font-bold break-words">{r.thing}</p>} shapes={{ repair: text(160), ready: dayOf() }} initial={r.repair ? { repair: r.repair, ready: r.ready } : undefined} fixed={{ id: r.id }} done={d.reload} />}
          <Act op="fault.fixed" where={x.at} size="sm" label={<>{t('fx.works')}<span className="sr-only">: {r.thing}</span></>} title={t('fx.works')} submit={t('fx.works')} about={<p className="font-bold break-words">{r.thing}</p>} fixed={{ id: r.id }} done={d.reload} />
          <Act op="fault.edit" where={x.at} size="sm" look="quiet" label={<>{t('fx.edit')}<span className="sr-only">: {r.thing}</span></>} title={t('fx.edit')} submit={t('save')} about={t('fx.edit.what')} shapes={{ thing: text(80), wrong: text(300), stops: yes }} initial={{ thing: r.thing, wrong: r.wrong, stops: !!r.stops }} fixed={{ id: r.id }} done={d.reload} /></div></li>)}</ul> : <Notice>{t('fx.none')}</Notice>}</Section>
      {done.length > 0 && <Section title={t('fx.done')}><p className="text-sm text-soft">{t('fx.done.what')}</p><Table caption={t('fx.done')} rows={done} id={r => r.id} cols={[{ at: 'lead', head: t('f.thing'), cell: r => r.thing }, { at: 'side', head: t('fx.took'), num: true, cell: r => t(r.days === 0 ? 'fx.same' : r.days === 1 ? 'fx.day' : 'fx.days', { n: num(r.days) }) }, { at: 'note', head: t('f.wrong'), cell: r => r.wrong }, { at: 'note', head: t('lf.when'), cell: r => `${dateTime(r.fixed_at, x.tz)}, ${r.fixed_by}` }, { at: 'end', head: '', cell: r => r.again && <Act op="fault.again" where={x.at} size="sm" label={<>{t('fx.again')}<span className="sr-only">: {r.thing}</span></>} title={t('fx.again')} submit={t('fx.again')} about={<><p className="font-bold break-words">{r.thing}</p><p className="mt-2">{t('fx.again.what')}</p></>} fixed={{ id: r.id }} done={d.reload} /> }]} /></Section>}</> }}</Ready>
}
