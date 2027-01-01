// Short notes from an owner or manager, on the page where everybody starts.
import { staff, useLoad } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useMe } from '../me.ts'
import { Badge } from '../../ui/index.tsx'
import { Act, dayOf, ref, text, yes } from '../parts/index.tsx'

/** How many have confirmed the note, and the names of those who have not. */
function Readers({ n }: { n: Row }) {
  const left = n.waiting as string[], text = t('nt.read', { n: num(n.readers - left.length), of: num(n.readers) })
  return !n.readers ? null : left.length ? <details className="text-sm"><summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold text-wine underline underline-offset-4">{text}</summary><p className="break-words">{t('nt.left', { names: left.join(', ') })}</p></details> : <p className="text-sm font-bold text-good">{t('nt.done')}</p>
}
/** Read again every five minutes. Without notes only the people who may write one see anything, and a failed read never stands in the way of the work below. */
export function Notes() {
  const me = useMe(), d = useLoad<Row>(() => staff.view('notes'), [], 300), x = d.data, items = (x?.items ?? []) as Row[], writes = me.can.includes('note.post') && x?.places.length > 0
  if (!x || !items.length && !writes) return null
  const places = (x.places as Row[]).map(l => ({ value: l.id, label: l.name }))
  return <section className="grid gap-2" aria-labelledby={items.length ? 'team-notes' : undefined}>
    {items.length > 0 && <><h2 id="team-notes" className="text-base font-bold">{t('nt.title')}</h2><ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{items.map(n => <li key={n.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="grid min-w-0 flex-1 basis-56 gap-1"><p className="break-words whitespace-pre-line">{n.text}</p><p className="text-sm text-soft">{n.store ?? t('nt.all')} · {t('nt.by', { name: n.author, day: date(n.until) })}</p>{n.waiting && <Readers n={n} />}</div>
      {n.confirm && !n.own && (n.seen ? <Badge tone="good">{t('nt.seen')}</Badge> : <Act op="note.seen" where={n.location ?? undefined} size="sm" look="primary" label={<>{t('nt.see')}<span className="sr-only">: {n.text.slice(0, 60)}</span></>} title={t('nt.see')} submit={t('nt.see')} about={<p className="font-bold break-words whitespace-pre-line">{n.text}</p>} fixed={{ id: n.id, at: n.at }} done={d.reload} />)}
      {n.mine && <><Act op="note.edit" where={n.location ?? undefined} size="sm" look="quiet" label={<>{t('nt.edit')}<span className="sr-only">: {n.text.slice(0, 60)}</span></>} title={t('nt.edit.title')} submit={t('save')} about={t(n.confirm ? 'nt.edit.again' : 'nt.edit.what')} shapes={{ note: text(300), expires: dayOf(), confirm: yes }} initial={{ note: n.text, expires: n.until, confirm: n.confirm }} fixed={{ id: n.id }} done={d.reload} />
        <Act op="note.drop" where={n.location ?? undefined} size="sm" look="quiet" label={<>{t('nt.drop')}<span className="sr-only">: {n.text.slice(0, 60)}</span></>} title={t('nt.drop')} submit={t('nt.drop')} about={<><p>{t('nt.drop.what')}</p><p className="mt-2 font-bold break-words">{n.text}</p></>} fixed={{ id: n.id }} done={d.reload} /></>}</li>)}</ul></>}
    {writes && <div><Act op="note.post" size="sm" look={items.length ? 'plain' : 'quiet'} label={t('nt.write')} submit={t('nt.save')} about={t('nt.what')} shapes={{ note: text(300), location: ref(x.everyone), expires: dayOf(), confirm: yes }} initial={{ expires: dayAt(7) }} picks={{ location: places }} hints={x.everyone ? { location: t('nt.empty') } : {}} done={d.reload} /></div>}
  </section>
}
