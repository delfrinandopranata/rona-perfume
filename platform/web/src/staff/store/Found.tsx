// Things that customers left in the store: what it is, where it lies and how it ended.
import { useState } from 'react'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Field, Input, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Act, one, text } from '../parts/index.tsx'
import { useStore } from './here.tsx'

export function Found() {
  const { d, choose } = useStore('found'), [q, setQ] = useState('')
  return <Ready of={d}>{x => { const items = x.items as Row[], fits = (r: Row) => q.trim().toLowerCase().split(/\s+/).every(w => `${r.thing} ${r.kept}`.toLowerCase().includes(w)), here = items.filter(r => !r.ended && fits(r)), gone = items.filter(r => r.ended && fits(r))
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}<div><Act op="found.add" where={x.at} look="primary" label={t('lf.add')} submit={t('lf.add')} about={t('lf.add.what')} shapes={{ thing: text(160), kept: text(80) }} fixed={{ location: x.at }} done={d.reload} /></div>
      {items.length > 5 && <Field label={t('search')} className="max-w-md"><Input type="search" value={q} onChange={e => setQ(e.target.value)} /></Field>}
      <Section title={t('lf.here')}>{here.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{here.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"><div className="grid min-w-0 flex-1 basis-56 gap-1"><p className="font-bold break-words">{r.thing}</p><p className="text-sm break-words">{t('lf.at', { place: r.kept })}</p><p className="text-sm text-soft">{r.by}, {dateTime(r.at, x.tz)}</p></div>
        <div className="flex flex-wrap gap-2"><Act op="found.edit" where={x.at} size="sm" look="quiet" label={<>{t('lf.edit')}<span className="sr-only">: {r.thing}</span></>} title={t('lf.edit')} submit={t('save')} about={t('lf.add.what')} shapes={{ thing: text(160), kept: text(80) }} initial={{ thing: r.thing, kept: r.kept }} fixed={{ id: r.id }} done={d.reload} />
          <Act op="found.end" where={x.at} size="sm" label={<>{t('lf.end')}<span className="sr-only">: {r.thing}</span></>} title={t('lf.end')} submit={t('save')} about={<><p className="font-bold break-words">{r.thing}</p><p className="mt-2">{t('lf.end.what')}</p></>} shapes={{ ended: one(['returned', 'police', 'cleared']) }} fixed={{ id: r.id }} done={d.reload} /></div></li>)}</ul> : <Notice>{t(q ? 'lot.nohit' : 'lf.none')}</Notice>}</Section>
      {gone.length > 0 && <Section title={t('lf.gone')}><p className="text-sm text-soft">{t('lf.gone.what')}</p><Table caption={t('lf.gone')} rows={gone} id={r => r.id} cols={[{ at: 'lead', head: t('f.thing'), cell: r => r.thing }, { at: 'side', head: t('f.ended'), cell: r => t('v.ended.' + r.ended) }, { at: 'note', head: t('lf.when'), cell: r => `${dateTime(r.ended_at, x.tz)}, ${r.ended_by}` }, { at: 'end', head: '', cell: r => <Act op="found.back" where={x.at} size="sm" label={<>{t('lf.back')}<span className="sr-only">: {r.thing}</span></>} title={t('lf.back')} submit={t('save')} about={<><p className="font-bold break-words">{r.thing}</p><p className="mt-2">{t('lf.back.what')}</p></>} shapes={{ kept: text(80) }} initial={{ kept: r.kept }} fixed={{ id: r.id }} done={d.reload} /> }]} /></Section>}</> }}</Ready>
}
