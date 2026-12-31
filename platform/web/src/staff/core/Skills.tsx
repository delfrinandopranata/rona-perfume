// What the people of a store can do: what each of them still has to learn, and what depends on one person.
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Button, Notice, Ready, Section } from '../../ui/index.tsx'
import { csv, download } from '../office/parts.tsx'
import { useStore } from '../store/here.tsx'

const box = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface', MOST = 6
export function Skills() {
  const { d, choose } = useStore('skills')
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const guides = x.guides as Row[], people = x.people as Row[], title = new Map(guides.map(g => [g.id as string, g.title as string])), thin = guides.filter(g => g.n < 2)
    const file = () => download('rona-guides.csv', csv(people.map(p => ({ [t('sk.name')]: p.name, ...Object.fromEntries(guides.map((g, n) => [guides.some((o, k) => k < n && o.title === g.title) ? `${g.title} (${n + 1})` : g.title, p.now.includes(g.id) ? t('sk.yes') : p.old.includes(g.id) ? t('sk.again') : ''])) }))))
    const some = (label: string, ids: string[]) => ids.length > 0 && <div><dt className="text-sm text-soft">{label}</dt><dd><ul className="flex flex-wrap gap-x-4">{ids.slice(0, MOST).map(id => <li key={id} className="min-w-0"><Link href={'/staff/guides/' + id} className="inline-flex min-h-11 items-center break-words text-wine underline underline-offset-4">{title.get(id)}</Link></li>)}{ids.length > MOST && <li className="inline-flex min-h-11 items-center text-soft">{t('sk.more', { n: ids.length - MOST })}</li>}</ul></dd></div>
    return <>{choose(x)}{!guides.length ? <Notice>{t('sk.none')}</Notice> : !people.length ? <Notice>{t('sk.empty')}</Notice> : <>
      {thin.length > 0 && <Section title={t('sk.thin')}><ul className={box}>{thin.map(g => <li key={g.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2"><Link href={'/staff/guides/' + g.id} className="inline-flex min-h-11 min-w-0 items-center font-bold break-words text-wine underline underline-offset-4">{g.title}</Link><span className={g.only ? 'break-words text-soft' : 'text-warn'}>{g.only ? t('sk.only', { name: g.only }) : t('sk.nobody')}</span></li>)}</ul></Section>}
      <Section title={t('sk.people')}><ul className={box}>{people.map(p => <li key={p.id} className="grid gap-2 px-4 py-3"><div className="flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="min-w-0 font-bold break-words">{p.name}</h3><p className="text-sm text-soft">{p.now.length === guides.length ? t('sk.all') : t('sk.n', { n: p.now.length, of: guides.length })}</p></div>
        {p.now.length < guides.length && <dl className="grid gap-1">{some(t('sk.old'), p.old)}{some(t('sk.no'), p.no)}</dl>}</li>)}</ul></Section>
      <Button look="plain" className="justify-self-start" onClick={file}>{t('sk.file')}</Button></>}</> }}</Ready>
}
