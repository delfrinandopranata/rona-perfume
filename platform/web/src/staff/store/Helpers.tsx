// Whom the store calls when it needs help. A tap on the number calls it.
import { Phone } from 'lucide-react'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready } from '../../ui/index.tsx'
import { Act, text } from '../parts/index.tsx'
import { useStore } from './here.tsx'

const shapes = { helps: text(80), name: text(80), phone: text(24), note: text(160, true) }
export function Helpers() {
  const { d, choose } = useStore('helpers')
  return <Ready of={d}>{x => { const items = x.items as Row[]
    if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    return <>{choose(x)}{x.leading && <div><Act op="helper.add" where={x.at} look="primary" label={t('he.add')} submit={t('he.add')} about={t('he.add.what')} shapes={shapes} fixed={{ location: x.at }} done={d.reload} /></div>}
      {items.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
        <div className="min-w-0 flex-1 basis-56"><h3 className="font-bold break-words">{r.helps}</h3><p className="break-words">{r.name}</p>{r.note && <p className="text-sm break-words text-soft">{r.note}</p>}
          <a className="inline-flex min-h-11 items-center gap-2 font-bold tabular-nums text-wine underline underline-offset-4" href={'tel:' + r.phone.replace(/[^\d+]/g, '')}><Phone aria-hidden className="size-4" /><span className="sr-only">{t('he.call', { name: r.name })} </span>{r.phone}</a></div>
        {x.leading && <div className="flex flex-wrap gap-2"><Act op="helper.edit" where={x.at} size="sm" label={<>{t('he.edit')}<span className="sr-only">: {r.name}</span></>} title={t('he.edit')} submit={t('save')} shapes={shapes} initial={{ helps: r.helps, name: r.name, phone: r.phone, note: r.note ?? '' }} fixed={{ id: r.id }} done={d.reload} />
          <Act op="helper.drop" where={x.at} size="sm" look="quiet" label={<>{t('remove')}<span className="sr-only">: {r.name}</span></>} title={t('he.drop')} submit={t('he.drop')} about={<p className="font-bold break-words">{r.helps}: {r.name}</p>} fixed={{ id: r.id }} done={d.reload} /></div>}</li>)}</ul> : <Notice>{t(x.leading ? 'he.none' : 'he.none.crew')}</Notice>}</> }}</Ready>
}
