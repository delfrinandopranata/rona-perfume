// One guide on a page of its own, to follow or to print.
import { useView } from '../../lib/api.ts'
import { date, wall } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import type { Row } from '../../lib/api.ts'
import { Badge, Button, Notice, Page, Ready, Section } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act } from '../parts/index.tsx'
import { words } from './guides.ts'

export default function Guide({ params }: { params: Params }) {
  useLang(); const me = useMe(), day = (at: number) => date(wall(at, me.tz).slice(0, 10)), d = useView('guide', { id: params.id }), back = <Link href="/staff/guides" className="inline-flex min-h-11 items-center text-wine underline underline-offset-4 print:hidden">{t('nav.guides')}</Link>
  if (d.error?.code === 'GUIDE_GONE') return <Page title={t('nav.guides')} lead={back}><Notice tone="warn">{t('err.GUIDE_GONE')}</Notice></Page>
  return <Ready of={d}>{g => <Page title={g.title} lead={back}>
    <ol className="grid max-w-prose list-decimal gap-3 pl-7 marker:font-bold marker:text-wine">{(g.steps as string).split('\n').map((l, n) => <li key={n} className="pl-1 break-words">{l}</li>)}</ol>
    <p className="text-sm break-words text-soft">{g.store ?? t('gy.all')} · {t('gy.by', { name: g.author, day: day(g.at) })}</p>
    <div className="no-print grid justify-items-start gap-3">{g.known?.now ? <p className="flex flex-wrap items-center gap-2"><Badge tone="good">{t('gy.known')}</Badge><span className="text-sm text-soft">{t('gy.known.on', { day: day(g.known.at) })}</span></p> : <>{g.known && <Notice tone="warn">{t('gy.old.what', { day: day(g.known.at) })}</Notice>}<Act key={'know' + g.rev} op="guide.know" where={g.location ?? undefined} look="primary" label={t('gy.know')} submit={t('gy.know')} about={<><p className="font-bold break-words">{g.title}</p><p className="mt-2">{t('gy.know.what')}</p></>} fixed={{ id: g.id, rev: g.rev }} done={d.reload} /></>}</div>
    <div className="no-print flex flex-wrap gap-2">{g.mine && <Act key={'edit' + g.rev} op="guide.edit" where={g.location ?? undefined} label={t('gy.edit')} submit={t('save')} shapes={words} hints={{ steps: t('gy.steps') }} initial={{ title: g.title, steps: g.steps }} fixed={{ id: g.id, rev: g.rev }} done={d.reload} />}<Button look="plain" onClick={() => window.print()}>{t('print')}</Button>
      {g.mine && <Act op="guide.drop" where={g.location ?? undefined} look="quiet" label={t('gy.drop')} submit={t('gy.drop')} about={<><p>{t('gy.drop.what')}</p><p className="mt-2 font-bold break-words">{g.title}</p></>} fixed={{ id: g.id }} done={() => go('/staff/guides', true)} />}</div>
    {g.people.length > 0 && <Who people={g.people as Row[]} />}</Page>}</Ready>
}
/** For whoever leads: who can be asked to do it, and who still has to learn it. */
function Who({ people }: { people: Row[] }) {
  const of = (known: string) => people.filter(p => p.known === known).map(p => p.name as string)
  return <div className="no-print"><Section title={t('gy.who')}><p>{t('gy.who.n', { n: of('now').length, of: people.length })}</p><dl className="grid max-w-prose gap-3">{['now', 'old', 'no'].map(k => { const names = of(k); return names.length > 0 && <div key={k}><dt className="text-sm text-soft">{t('gy.who.' + k)}</dt><dd className="break-words">{names.join(', ')}</dd></div> })}</dl></Section></div>
}
