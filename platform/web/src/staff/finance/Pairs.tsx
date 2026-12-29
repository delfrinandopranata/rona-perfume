// Which scents leave together, for a set, a shelf or a word at the till. A pair counts once in an order, however many bottles it holds.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section } from '../../ui/index.tsx'
import { Scent } from '../office/parts.tsx'

/** Read only when somebody asks for it, because it goes through every order of the chosen days. */
export function Pairs({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('bt.title')}><p className="max-w-prose text-sm text-soft">{t('bt.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('bt.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('pairs', { from, to })
  return <Ready of={d}>{x => !x.items.length ? <Notice>{t('bt.none')}</Notice> : <><p>{t('bt.several', { n: num(x.several), all: num(x.orders) })}</p>
    <ol className="grid max-w-2xl border-t border-line">{(x.items as Row[]).map(p => <li key={p.a.id + p.b.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-line py-3">
      <div className="grid min-w-0 gap-1 sm:grid-cols-2"><Scent field={p.a.field}>{p.a.name}</Scent><Scent field={p.b.field}>{p.b.name}</Scent></div><b className="tabular-nums">{t('bt.n', { n: num(p.n) })}</b>
      <p className="col-span-2 text-sm text-soft">{t('bt.share', { x: num(Math.round(p.n / p.a.orders * 100)), a: p.a.name, b: p.b.name })}</p></li>)}</ol></>}</Ready>
}
