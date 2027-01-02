// Hours that somebody offers to the colleagues of the store, and what each person can do about them.
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Notice, Section, problem } from '../../ui/index.tsx'
import { Act } from '../parts/index.tsx'
import { named } from './days.ts'

const box = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface', line = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2'
const span = (r: Row) => `${named(r.day)}, ${r.begins}–${r.until}`, about = (r: Row, more?: string) => <><p className="font-bold break-words">{span(r)}</p>{more && <p className="mt-2">{more}</p>}</>

export const Offer = ({ r, done }: { r: Row; done: () => void }) => { const word = t(r.offered ? 'dy.keep' : 'dy.offer'); return <Act op="roster.offer" size="sm" look="quiet" label={<>{word}<span className="sr-only">: {span(r)}</span></>} title={word} submit={word} about={about(r, r.offered ? undefined : t('dy.offer.what'))} fixed={{ id: r.id, offer: !r.offered }} done={done} /> }
/** Hours that somebody else gave this person or took from them, and answers to their requests for days off, until they say that they have read it. */
export function News({ rows, done }: { rows: Row[]; done: () => void }) {
  const act = useDo(done)
  return <Section title={t('dy.news')}><ul className={box}>{rows.map(r => <li key={r.id} className={line}><p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-1"><Badge tone={['added', 'off_yes'].includes(r.kind) ? 'good' : 'warn'}>{t('dy.news.' + r.kind)}</Badge><span className="font-bold">{r.last && r.last !== r.day ? t('dy.week', { a: named(r.day), b: named(r.last) }) : named(r.day)}</span>{r.begins && <><span className="tabular-nums">{r.begins}–{r.until}</span><span className="break-words text-soft">{r.place}</span></>}</p></li>)}</ul>
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<div><Button busy={act.busy} onClick={() => act.run('roster.read', { ids: rows.map(r => r.id) })}>{t('dy.news.read')}</Button></div></Section>
}
/** A person's own next hours, each of which they can offer. */
export const Own = ({ rows, many, done }: { rows: Row[]; many: boolean; done: () => void }) => <ul className={box}>{rows.map(r => <li key={r.id} className={line}><div className="grid min-w-0 flex-1 basis-56 gap-1 py-1"><p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-bold">{named(r.day)}</span><span className="tabular-nums">{r.begins}–{r.until}</span>{many && <span className="text-soft">{r.place}</span>}{!!r.offered && <Badge tone="warn">{t('dy.offered')}</Badge>}</p>{r.taker && <p className="text-sm break-words text-soft">{t('dy.taker', { name: r.taker })}</p>}</div>
    <Offer r={r} done={done} /></li>)}</ul>

export const Offers = ({ rows, where, done }: { rows: Row[]; where: string; done: () => void }) => <Section title={t('dy.offers')}><ul className={box}>{rows.map(r => <li key={r.id} className={line}><div className="grid min-w-0 flex-1 basis-56 gap-1 py-1"><p className="font-bold">{span(r)}</p><p className="break-words">{t('dy.from', { name: r.name })}</p>{r.taker && <p className="text-sm break-words text-soft">{t('dy.taker', { name: r.taker_name })}</p>}</div>
  <div className="flex flex-wrap gap-2">{(!r.taker || r.taking) && <Act op="roster.take" where={where} size="sm" look={r.taking ? 'quiet' : undefined} label={<>{t(r.taking ? 'dy.back' : 'dy.take')}<span className="sr-only">: {span(r)}</span></>} title={t(r.taking ? 'dy.back' : 'dy.take')} submit={t(r.taking ? 'dy.back' : 'dy.take')} about={about(r, r.taking ? undefined : t('dy.take.what'))} fixed={{ id: r.id, take: !r.taking }} done={done} />}
    {r.decide && [true, false].map(grant => <Act key={String(grant)} op="roster.pass" where={where} size="sm" label={<>{t(grant ? 'do.yes' : 'do.no')}<span className="sr-only">: {r.taker_name}, {span(r)}</span></>} title={t(grant ? 'do.yes' : 'do.no')} submit={t(grant ? 'do.yes' : 'do.no')} about={about(r, `${r.name} → ${r.taker_name}`)} fixed={{ id: r.id, taker: r.taker, grant }} done={done} />)}</div></li>)}</ul></Section>
