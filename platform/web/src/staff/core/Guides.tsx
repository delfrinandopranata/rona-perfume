// How the team does each job, step by step: a list to search. Each guide has a page of its own.
import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, useUrl } from '../../lib/router.tsx'
import { Badge, Field, Input, Notice, Page, Ready } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { Act, Parts, partOf, ref } from '../parts/index.tsx'
import { words } from './guides.ts'
import { Skills } from './Skills.tsx'

export default function Guides() {
  useLang(); const leading = holds(useMe(), ['owner', 'manager']), part = partOf(useUrl()), on = leading && part === 'people'
  return <Page title={t('nav.guides')} lead={t(on ? 'sk.lead' : 'gy.lead')}><Parts base="/staff/guides" on={part} label={t('nav.guides')} items={[{ id: '', label: t('sk.list') }, ...(leading ? [{ id: 'people', label: t('sk.title') }] : [])]} />{on ? <Skills /> : <List />}</Page>
}
function List() {
  const [typed, type] = useState(''), [q, ask] = useState(''), d = useView('guides', { q })
  useEffect(() => { const h = setTimeout(() => ask(typed.trim()), 300); return () => clearTimeout(h) }, [typed])
  return <Ready of={d}>{x => { const items = x.items as Row[], places = (x.places as Row[]).map(l => ({ value: l.id, label: l.name }))
    return <>{places.length > 0 && <div><Act op="guide.add" look="primary" label={t('gy.add')} submit={t('save')} about={t('gy.add.what')} shapes={{ ...words, location: ref(x.everyone) }} picks={{ location: places }} hints={{ steps: t('gy.steps'), ...(x.everyone ? { location: t('nt.empty') } : {}) }} done={d.reload} /></div>}
      {(q || typed || items.length > 5) && <Field label={t('search')} className="max-w-md"><Input type="search" autoComplete="off" value={typed} onChange={e => type(e.target.value)} /></Field>}
      {items.length ? <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(g => <li key={g.id}><Link href={'/staff/guides/' + g.id} className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 -outline-offset-4 hover:bg-wash"><span className="grid min-w-0"><span className="flex flex-wrap items-center gap-x-2"><span className="min-w-0 font-bold break-words">{g.title}</span>{g.known && <Badge tone={g.known === 'now' ? 'good' : 'warn'}>{t(g.known === 'now' ? 'gy.known' : 'gy.old')}</Badge>}</span><span className="text-sm break-words text-soft">{g.store ?? t('gy.all')} · {t(g.n === 1 ? 'gy.one' : 'gy.count', { n: g.n })}</span></span><ChevronRight className="size-5 text-soft" aria-hidden /></Link></li>)}</ul>
        : <Notice>{t(q ? 'gy.nofind' : places.length ? 'gy.none' : 'gy.none.crew')}</Notice>}</> }}</Ready>
}
