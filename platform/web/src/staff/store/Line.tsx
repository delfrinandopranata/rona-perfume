// The line of a busy store: a guest gets a number, and whoever is free calls the next one.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num, wall } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Notice, Ready, Section, Table, problem } from '../../ui/index.tsx'
import { Figures } from '../office/parts.tsx'
import { Chips } from '../parts/index.tsx'
import { Link, go, useUrl } from '../../lib/router.tsx'
import { useStore } from './here.tsx'
import { LineScreen } from './LineScreen.tsx'

const WANTS = ['advice', 'gift', 'order'], minutes = (n: number | null) => n === null ? '–' : t('ln.min', { n: num(n) })
/** The address says that the screen is open, so a tablet that starts again comes back to it. The page of the team is not behind it, so only the screen asks. */
export const Line = () => /[?&]screen=1\b/.test(useUrl()) ? <LineScreen leave={() => go('/staff/visitors?part=line')} /> : <Team />
function Team() {
  const { d, choose } = useStore('queue', 60)
  return <Ready of={d}>{x => { if (!x.places.length) return <Notice>{t('ck.nowhere')}</Notice>
    const all = x.items as Row[], of = (...s: string[]) => all.filter(r => s.includes(r.state)), line = of('waiting'), called = of('called'), ended = of('served', 'left').sort((a, b) => b.ended_at - a.ended_at).slice(0, 5)
    return <>{choose(x)}<div><Link href="/staff/visitors?part=line&screen=1" className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{t('ln.screen')}</Link></div><Figures items={[{ label: t('ln.waiting'), value: num(line.length) }, { label: t('ln.usual'), value: minutes(x.usual), sub: x.usual === null ? t('ln.usual.none') : t('ln.usual.what') }]} />
      <Join key={x.at} at={x.at} items={all} done={d.reload} />
      <Section title={t('ln.line')}>{line.length ? <List of={line} side={(r, n) => <><Move r={r} to="called" look={n ? 'plain' : 'primary'} done={d.reload} /><Move r={r} to="left" done={d.reload} /></>} note={r => t('ln.for', { n: num(Math.max(0, Math.floor((x.now - r.at) / 60000))) })} /> : <p className="text-soft">{t('ln.none')}</p>}</Section>
      {called.length > 0 && <Section title={t('ln.called')}><List of={called} side={r => <><Move r={r} to="served" look="plain" done={d.reload} /><Move r={r} to="left" done={d.reload} /><Move r={r} to="waiting" done={d.reload} /></>} note={r => t('ln.by', { name: r.by, at: wall(r.called_at, x.tz).slice(11, 16) })} /></Section>}
      {ended.length > 0 && <Section title={t('ln.ended')}><List of={ended} side={r => <Move r={r} to="waiting" done={d.reload} />} note={r => <Badge tone={r.state === 'left' ? 'warn' : 'good'}>{t(r.state === 'left' ? 'ln.left' : 'ln.served')}</Badge>} /></Section>}
      {x.leading && <Days key={x.at + 'days'} at={x.at} />}</> }}</Ready>
}
/** Read once when the page opens. Asking again every minute would read four weeks each time. */
function Days({ at }: { at: string }) {
  const d = useView('queue', { at, days: '1' }), days = (d.data?.days ?? []) as Row[]
  return days.length > 0 && <Section title={t('ln.days')}><p className="max-w-prose text-sm text-soft">{t('ln.days.what')}</p><Table caption={t('ln.days')} rows={days} id={r => r.day} cols={[{ at: 'lead', head: t('ck.day'), cell: r => date(r.day) }, { at: 'side', head: t('ln.wait'), num: true, cell: r => <b>{minutes(r.wait)}</b> }, { at: 'fact', head: t('ln.guests'), num: true, cell: r => num(r.n) }, { at: 'fact', head: t('ln.left'), num: true, cell: r => num(r.gone) }]} /></Section>
}
const List = ({ of, side, note }: { of: Row[]; side: (r: Row, n: number) => ReactNode; note: (r: Row) => ReactNode }) => <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{of.map((r, n) => <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"><b className="min-w-10 text-3xl tabular-nums"><span className="sr-only">{t('ln.number')} </span>{num(r.n)}</b><span className="grid min-w-0 flex-1 basis-40"><span>{t('v.want.' + r.want)} · {t('ln.people', { n: num(r.party) })}</span><span className="text-sm text-soft">{note(r)}</span></span><span className="flex flex-wrap items-center gap-2">{side(r, n)}</span></li>)}</ul>
function Move({ r, to, look = 'quiet', done }: { r: Row; to: string; look?: 'primary' | 'plain' | 'quiet'; done: () => void }) {
  const act = useDo(done)
  return <><Button look={look} busy={act.busy} onClick={() => { if (!act.busy) act.run('queue.move', { id: r.id, to }) }}>{t('ln.to.' + to)}<span className="sr-only">: {t('ln.number')} {num(r.n)}</span></Button>{act.error && <Notice tone="bad">{problem(act.error)}</Notice>}</>
}
/** The guest hears the number at once, so it stays in large type until the next guest comes. */
function Join({ at, items, done }: { at: string; items: Row[]; done: () => void }) {
  const [want, setWant] = useState('advice'), [party, setParty] = useState('1'), [last, setLast] = useState(''), act = useDo(r => { setLast(r.id as string); setWant('advice'); setParty('1'); done() }), mine = items.find(r => r.id === last)
  return <Section title={t('ln.add')}><form className="grid justify-items-start gap-4" onSubmit={e => { e.preventDefault(); if (!act.busy) act.run('queue.join', { location: at, want, party: +party }) }}>
    <Chips name="want" label={t('f.want')} of={WANTS.map(k => ({ value: k, label: t('v.want.' + k) }))} value={want} onChange={setWant} />
    <Chips name="party" label={t('f.party')} of={['1', '2', '3', '4', '5', '6'].map(k => ({ value: k, label: <span className="min-w-5">{k}</span> }))} value={party} onChange={setParty} />
    {act.error && <Notice tone="bad">{problem(act.error)}</Notice>}
    <div className="flex flex-wrap items-center gap-4"><Button type="submit" busy={act.busy}>{t('ln.give')}</Button><p role="status">{mine && <>{t('ln.given')} <b className="text-3xl tabular-nums">{num(mine.n)}</b></>}</p></div></form></Section>
}
