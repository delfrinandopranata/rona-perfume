// The visit hours of several days in one form: which days, from when to when, and how long a visit takes.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, fromWall, num } from '../../lib/format.ts'
import { lang, langs, t } from '../../lib/lang.ts'
import { Button, Check, Dialog, Field, Input, Notice, Outcome, Select, thumb } from '../../ui/index.tsx'
import { may, useMe } from '../me.ts'
import { say } from '../office/parts.tsx'
import { useChoices } from '../parts/index.tsx'
import { hours, most } from './hours.ts'

type Named = { value: string; label: string; at: string[] }[]
export function Hours({ like, operators, done }: { like: Row; operators: Named; done: () => void }) {
  const me = useMe(), [open, set] = useState(false)
  return me.can.includes('slot.load') ? <><Button look="plain" onClick={() => set(true)}>{t('hr.go')}</Button><Dialog open={open} onClose={() => set(false)} title={t('hr.go')}>{open && <Form like={like} operators={operators} done={() => { set(false); done() }} />}</Dialog></> : null
}
function Form({ like, operators, done }: { like: Row; operators: Named; done: () => void }) {
  const me = useMe(), pick = useChoices(), stores = pick.places.filter(l => l.kind === 'store' && may(me, 'slot.load', l.id)), [v, set] = useState({ location: (like.location ?? '') as string, service: like.service as string, operator: (like.operator ?? '') as string, langs: like.langs as number[], capacity: String(like.capacity), from: dayAt(1), to: dayAt(7), week: [1, 2, 3, 4, 5, 6, 0], first: '10:00', last: '17:00', minutes: '60' })
  const act = useDo(r => { say(t('hr.saved', { n: num(r.set), left: num(r.left) })); done() }), put = (x: Partial<typeof v>) => set({ ...v, ...x }), flip = (list: number[], n: number) => list.includes(n) ? list.filter(x => x !== n) : [...list, n].sort(), at = stores.length === 1 ? stores[0].id as string : v.location, zone = pick.zone(at), here = operators.filter(o => !at || o.at.includes('*') || o.at.includes(at)), host = here.some(o => o.value === v.operator) ? v.operator : ''
  const starts = at ? hours(v, Number(v.minutes)).map(x => fromWall(x, zone ?? 'UTC')).filter(x => x > Date.now()) : [], name = (n: number) => new Intl.DateTimeFormat(langs[lang()].code, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + n))
  return <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); act.run('slot.load', { location: at, service: v.service, operator: host, langs: v.langs.join(), capacity: Number(v.capacity), minutes: Number(v.minutes), starts }) }}><p className="text-sm text-soft">{t('hr.what')}</p>
    <div className="grid gap-4 sm:grid-cols-2">{stores.length > 1 && <Field label={t('f.location')}><Select value={v.location} onChange={e => put({ location: e.target.value })}><option value="">{t('choose')}</option>{stores.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>}
      <Field label={t('f.service')}><Select value={v.service} onChange={e => put({ service: e.target.value })}>{['consultation', 'refill'].map(s => <option key={s} value={s}>{t('v.service.' + s)}</option>)}</Select></Field>
      <Field label={t('f.operator')}><Select value={host} onChange={e => put({ operator: e.target.value })}><option value="">{t('choose')}</option>{here.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label={t('f.capacity')}><Input inputMode="numeric" value={v.capacity} onChange={e => put({ capacity: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field></div>
    <fieldset><legend className="text-sm font-bold">{t('f.langs')}</legend><div className="flex flex-wrap gap-x-6">{langs.map(l => <Check key={l.lang} label={l.name} checked={v.langs.includes(l.lang)} onChange={() => put({ langs: flip(v.langs, l.lang) })} />)}</div></fieldset>
    <div className="grid grid-cols-2 gap-4"><Field label={t('hr.from')}><Input type="date" min={dayAt()} value={v.from} onChange={e => put({ from: e.target.value })} /></Field><Field label={t('hr.to')}><Input type="date" min={v.from} value={v.to} onChange={e => put({ to: e.target.value })} /></Field></div>
    <fieldset><legend className="text-sm font-bold">{t('hr.days')}</legend><div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">{[1, 2, 3, 4, 5, 6, 0].map(n => <Check key={n} label={name(n)} checked={v.week.includes(n)} onChange={() => put({ week: flip(v.week, n) })} />)}</div></fieldset>
    <div className="grid grid-cols-2 gap-4"><Field label={t('hr.first')}><Input type="time" value={v.first} onChange={e => put({ first: e.target.value })} /></Field><Field label={t('hr.last')}><Input type="time" value={v.last} onChange={e => put({ last: e.target.value })} /></Field></div>
    <Field label={t('f.minutes')}><Select value={v.minutes} onChange={e => put({ minutes: e.target.value })}>{[15, 30, 45, 60, 90, 120].map(n => <option key={n} value={n}>{num(n)}</option>)}</Select></Field>
    {starts.length > most ? <Notice tone="bad">{t('hr.max', { n: num(most) })}</Notice> : <p className="font-bold" role="status">{t('hr.n', { n: num(starts.length) })}</p>}{act.error && <Outcome of={act} />}
    <Button type="submit" busy={act.busy} className={thumb} need={[!at && t('f.location'), !host && t('f.operator'), !v.langs.length && t('f.langs'), !(Number(v.capacity) >= 1 && Number(v.capacity) <= 50) && t('f.capacity'), (!starts.length || starts.length > most) && t('hr.days')]}>{t('hr.save', { n: num(starts.length) })}</Button></form>
}
