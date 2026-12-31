// Days off: everybody asks for their own, and whoever leads the store answers.
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Section, State } from '../../ui/index.tsx'
import { Act, dayOf } from '../parts/index.tsx'

const span = (r: Row) => r.first === r.last ? date(r.first) : t('dy.week', { a: date(r.first), b: date(r.last) })
const box = 'divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface', line = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2'

export const MyOff = ({ rows, done }: { rows: Row[]; done: () => void }) => <Section title={t('do.mine')}>
  {rows.length ? <ul className={box}>{rows.map(r => <li key={r.id} className={line}><span className="flex min-w-0 flex-wrap items-center gap-2"><span>{span(r)}</span><State of={r.state} /></span>
    <Act op="dayoff.drop" size="sm" look="quiet" label={<>{t('do.drop')}<span className="sr-only">: {span(r)}</span></>} title={t('do.drop')} submit={t('do.drop')} about={<p className="font-bold">{span(r)}</p>} fixed={{ id: r.id }} done={done} /></li>)}</ul> : <p className="text-soft">{t('do.none')}</p>}
  <div><Act op="dayoff.ask" label={t('do.ask')} submit={t('do.ask')} about={t('do.ask.what')} shapes={{ first: dayOf(), last: dayOf() }} done={done} /></div></Section>

export const Asks = ({ rows, where, done }: { rows: Row[]; where: string; done: () => void }) => <Section title={t('do.asks')}><ul className={box}>{rows.map(r => <li key={r.id} className={line}><div className="grid min-w-0 flex-1 basis-56 gap-1 py-1"><p className="font-bold break-words">{r.name}</p><p>{span(r)}</p>{r.planned > 0 && <Notice tone="warn">{t('do.planned')}</Notice>}{r.guests > 0 && <Notice tone="warn">{t('do.guests', { n: num(r.guests) })}</Notice>}</div>
  <div className="flex flex-wrap gap-2">{[true, false].map(grant => <Act key={String(grant)} op="dayoff.answer" where={where} size="sm" label={<>{t(grant ? 'do.yes' : 'do.no')}<span className="sr-only">: {r.name}, {span(r)}</span></>} title={t(grant ? 'do.yes' : 'do.no')} submit={t(grant ? 'do.yes' : 'do.no')} disabled={grant && r.planned > 0} about={<p className="font-bold break-words">{r.name}, {span(r)}</p>} fixed={{ id: r.id, grant }} done={done} />)}</div></li>)}</ul></Section>
