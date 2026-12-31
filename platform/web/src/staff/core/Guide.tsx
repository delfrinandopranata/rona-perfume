// One guide on a page of its own, to follow or to print.
import { useView } from '../../lib/api.ts'
import { date, wall } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Notice, Page, Ready } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act } from '../parts/index.tsx'
import { words } from './guides.ts'

export default function Guide({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('guide', { id: params.id }), back = <Link href="/staff/guides" className="inline-flex min-h-11 items-center text-wine underline underline-offset-4 print:hidden">{t('nav.guides')}</Link>
  if (d.error?.code === 'GUIDE_GONE') return <Page title={t('nav.guides')} lead={back}><Notice tone="warn">{t('err.GUIDE_GONE')}</Notice></Page>
  return <Ready of={d}>{g => <Page title={g.title} lead={back}>
    <ol className="grid max-w-prose list-decimal gap-3 pl-7 marker:font-bold marker:text-wine">{(g.steps as string).split('\n').map((l, n) => <li key={n} className="pl-1 break-words">{l}</li>)}</ol>
    <p className="text-sm break-words text-soft">{g.store ?? t('gy.all')} · {t('gy.by', { name: g.author, day: date(wall(g.at, me.tz).slice(0, 10)) })}</p>
    <div className="no-print flex flex-wrap gap-2">{g.mine && <Act key={'edit' + g.rev} op="guide.edit" where={g.location ?? undefined} label={t('gy.edit')} submit={t('save')} shapes={words} hints={{ steps: t('gy.steps') }} initial={{ title: g.title, steps: g.steps }} fixed={{ id: g.id, rev: g.rev }} done={d.reload} />}<Button look="plain" onClick={() => window.print()}>{t('print')}</Button>
      {g.mine && <Act op="guide.drop" where={g.location ?? undefined} look="quiet" label={t('gy.drop')} submit={t('gy.drop')} about={<><p>{t('gy.drop.what')}</p><p className="mt-2 font-bold break-words">{g.title}</p></>} fixed={{ id: g.id }} done={() => go('/staff/guides', true)} />}</div></Page>}</Ready>
}
