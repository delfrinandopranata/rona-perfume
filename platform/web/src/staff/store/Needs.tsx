// What all stores of a lead are short of, on one list, so that one order can serve them all.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Ready, Section } from '../../ui/index.tsx'
import { csv, download } from '../office/parts.tsx'
import { Act } from '../parts/index.tsx'

/** Read only when somebody asks for it. */
export function Needs({ done }: { done: () => void }) {
  const [open, set] = useState(false)
  return <Section title={t('nd.title')}><p className="max-w-prose text-sm text-soft">{t('nd.what')}</p>{open ? <Found done={done} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('nd.show')}</Button>}</Section>
}
function Found({ done }: { done: () => void }) {
  const d = useView('needs', {}), again = () => { d.reload(); done() }
  return <Ready of={d}>{x => { const items = x.items as Row[]
    const file = () => download('rona-supplies.csv', csv(items.flatMap(g => (g.stores as Row[]).map(r => ({ [t('f.thing')]: g.thing, [t('nd.store')]: r.store, [t('f.level')]: t('v.level.' + r.level), [t('us.ordered')]: r.ordered_at ? new Date(r.ordered_at).toISOString().slice(0, 10) : '' })))))
    return items.length ? <><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(g => { const stores = g.stores as Row[], left = stores.filter(r => !r.ordered_at || r.waited)
      return <li key={stores[0]!.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div className="grid min-w-0 flex-1 basis-60 gap-1"><h3 className="font-bold break-words">{g.thing}</h3><ul className="grid gap-1">{stores.map(r => <li key={r.id} className="flex flex-wrap items-center gap-2"><span className="break-words">{r.store}</span>{r.waited ? <Badge tone="warn">{t('us.late', { n: num(r.waited) })}</Badge> : r.ordered_at ? <Badge tone="good">{t('us.ordered')}</Badge> : <Badge tone={r.level === 'out' ? 'bad' : 'warn'}>{t('v.level.' + r.level)}</Badge>}</li>)}</ul></div>
        {left.length > 0 && <Act key={left.map(r => r.id).join()} op="supplies.bulk" size="sm" label={<>{t('us.order')}<span className="sr-only">: {g.thing}</span></>} title={t('us.order')} submit={t('us.order')} about={<><p>{t('nd.order.what')}</p><p className="mt-2 font-bold break-words">{g.thing}</p><p className="break-words">{left.map(r => r.store).join(', ')}</p></>} fixed={{ ids: left.map(r => r.id) }} done={again} />}</li> })}</ul>
      <Button look="plain" className="justify-self-start" onClick={file}>{t('nd.file')}</Button></> : <p className="text-soft">{t('nd.none')}</p> }}</Ready>
}
