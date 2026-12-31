// The person's own working day, on the page where everybody starts: when and where, and one tap to say that work begins or ends.
import { staff, useLoad } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Act, To } from '../parts/index.tsx'
import { named } from '../store/days.ts'

/** Somebody who is in no plan and not at work sees nothing, and a failed read never stands in the way of the work below. */
export function MyDay() {
  const d = useLoad<Row>(() => staff.view('myday'), [], 300), now = d.data?.now as Row | null | undefined, next = d.data?.next as Row | null | undefined
  if (!now && !next) return null
  const hours = next && { a: next.begins, b: next.until, place: next.place }
  return <section className="grid gap-2" aria-labelledby="my-day"><h2 id="my-day" className="text-base font-bold">{t('md.title')}</h2>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="grid min-w-0 flex-1 basis-56">{now && <p className="font-bold break-words">{t('hw.on', { when: dateTime(now.came, now.tz), place: now.place })}</p>}
        {hours && <p className={now ? 'break-words' : 'font-bold break-words'}>{next.today ? t('md.today', hours) : t('md.next', { ...hours, day: named(next.day) })}</p>}
        {next?.today && <p className="break-words text-soft">{next.beside.length ? t('md.with', { names: next.beside.join(', ') }) : t('md.alone')}</p>}
        <p><To href="/staff/roster">{t('md.plan')}</To></p></div>
      {now ? <Act key="stop" op="attend.stop" label={t('hw.stop')} submit={t('hw.stop')} fixed={{ id: now.id }} done={d.reload} /> : next?.today && <Act key="start" op="attend.start" where={next.location} look="primary" label={t('hw.start')} submit={t('hw.start')} about={<p className="font-bold">{next.place}</p>} fixed={{ location: next.location }} done={d.reload} />}</div>
  </section>
}
