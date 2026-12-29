import { useEffect, useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import { Link, go } from '../../lib/router.tsx'
import { lang, langs } from '../../lib/lang.ts'
import { Badge, Button, Check, Dialog, Field, Input, Notice, Select, cn } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import { isSet } from '../lib/catalogue.ts'
import { calendar } from '../lib/calendar.ts'
import * as device from '../lib/device.ts'
import type { Slot, Visit as Booked } from '../lib/types.ts'
import { Copy, Faults, Section, Wait, sub, useWide } from '../parts.tsx'
import { Band, Bottle } from '../stage.tsx'
import { remembers } from '../../lib/storage.ts'

const mine = () => device.loadKeys(sessionStorage, localStorage, 'visits')
const say = (at: number, tz: string, how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(['id-ID', 'ms-MY', 'en-GB'][lang()], { timeZone: tz, ...how }).format(at)
/** The day and the hour on the store's own clock. */
const day = (at: number, tz: string) => say(at, tz, { weekday: 'long', day: 'numeric', month: 'short' }), hour = (at: number, tz: string) => say(at, tz, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** Book, see and cancel a store visit without an account. The key is the only way back to it. */
export function Visit() {
  const { market, to, scents } = useShop(), got = useLoad<{ items: Slot[] }>(() => shop.get('slots', market) as Promise<{ items: Slot[] }>, [market]), [keys, setKeys] = useState(mine), [slot, setSlot] = useState(''), [store, setStore] = useState(''), [name, setName] = useState(''), [keep, setKeep] = useState(false), [error, setError] = useState(''), [need, setNeed] = useState(0), [lost, setLost] = useState(''), [busy, setBusy] = useState(false), [typed, setTyped] = useState(''), [most, setMost] = useState(useWide() ? 5 : 3)
  // One key for one attempt, so pressing twice or trying again cannot book twice.
  const [key, setKey] = useState(device.newKey), here = keys.filter(k => k.market === market)
  const add = (k: string, m: typeof market, stay: boolean) => { device.addKey(sessionStorage, localStorage, { key: k, market: m, at: Date.now() }, stay, 'visits'); setKeys(mine()) }
  async function book() {
    if (!slot || !name.trim()) { setNeed(n => n + 1); return }
    setBusy(true); setError(''); try { await shop.post('book', { slot, name: name.trim(), secret: key }); add(key, market, keep); setKey(device.newKey()); setSlot(''); setName(''); setNeed(0); go(to('visit'), true, true) } catch (e) { const x = asError(e); setError(explain(x)); if (['SLOT', 'SLOT_FULL'].includes(x.code)) setSlot('') } finally { setBusy(false); got.reload() }
  }
  async function find() { const k = device.readKey(typed); if (!k) { setLost(s('key_bad')); document.getElementById('visit-key')?.focus(); return } setLost(''); try { const v = await shop.post('book', { secret: k }) as Booked; add(k, v.market, false); setTyped('') } catch (e) { setLost(explain(asError(e))) } }
  const items = got.data?.items ?? [], stores = [...new Set(items.map(x => x.store))].sort(), at = stores.includes(store) ? store : '', times = items.filter(x => !at || x.store === at), chosen = items.find(x => x.id === slot)
  // What every time shares is said once above them, and each time then shows only what differs.
  const about = (x: Slot) => `${s(`vi_${x.service}`)}. ${x.langs.split(',').map(n => langs[Number(n)]?.name).filter(Boolean).join(', ')}`, same = times.every(x => about(x) === about(times[0]!))
  const days: [string, Slot[]][] = []; for (const x of times) { const name = day(x.starts, x.tz), d = days.find(y => y[0] === name); if (d) d[1].push(x); else days.push([name, [x]]) }
  const own = scents.filter(x => x.own && !isSet(x)).slice(0, 3)
  return <><Band field="floral" name={s('vi_t')} lead={s('vi_b')} art={own.length > 0 && <div className="flex items-end justify-center gap-[3%]">{own.map(x => <Bottle key={x.slug} scent={x} quiet eager sizes="(min-width: 1024px) 10vw, 28vw" className="w-[30%] max-w-32" />)}</div>} /><div className="grid gap-12 pt-12">
    {here.length > 0 && <Section title={s('vi_mine')}>{here.map(k => <Card key={k.key} secret={k.key} times={items} onChange={got.reload} />)}</Section>}
    {!got.data ? got.error ? <Notice tone="bad" action={<Button look="plain" size="sm" className="min-h-11" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice> : <Wait /> : !items.length ? <div className="grid justify-items-start gap-4"><p className="text-lg">{s(here.length ? 'vi_more' : 'vi_none')}</p><Button asChild look={here.length ? 'plain' : 'primary'}><Link href={to('finder')}>{s('nav_finder')}</Link></Button></div>
      : <form noValidate className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_24rem]" onSubmit={e => { e.preventDefault(); book() }}><Faults sent={need} className="lg:col-span-full" of={[...(slot ? [] : [['visit-times', s('vi_need_slot')]]), ...(name.trim() ? [] : [['visit-name', s('vi_need_name')]])] as [string, string][]} /><fieldset id="visit-times" tabIndex={-1} aria-describedby={need > 0 && !slot ? 'visit-need' : undefined} className="grid min-w-0 gap-6"><legend className={`pb-3 ${sub}`}>{s('vi_pick')}</legend>
          {need > 0 && !slot && <p id="visit-need" className="text-sm font-bold text-bad">{s('vi_need_slot')}</p>}{same && <p className="text-soft">{about(times[0]!)}</p>}
          {stores.length > 1 && <Field label={s('store')} className="max-w-sm"><Select value={at} onChange={e => { setStore(e.target.value); setSlot('') }}><option value="">{s('vi_all')}</option>{stores.map(x => <option key={x}>{x}</option>)}</Select></Field>}
          {days.slice(0, most).map(([name, list]) => <div key={name} role="group" aria-label={name} className="grid gap-3 border-t border-line pt-4 sm:grid-cols-[10rem_minmax(0,1fr)]"><p aria-hidden className="text-lg font-bold">{name}</p><div className="grid grid-cols-2 gap-2 tight:grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">{list.map(x => <label key={x.id} className="relative grid min-h-18 cursor-pointer content-center rounded-md border border-edge bg-surface px-4 py-3 hover:border-wine has-checked:border-wine has-checked:bg-wine has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"><input type="radio" name="slot" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={slot === x.id} onChange={() => setSlot(x.id)} /><b className="pointer-events-none text-2xl leading-tight tabular-nums">{hour(x.starts, x.tz)}</b><span className="pointer-events-none text-sm">{x.store}{!same && <span className="block">{about(x)}</span>}</span></label>)}</div></div>)}
          {days.length > most && <Button look="plain" className="justify-self-start" onClick={() => setMost(most + 7)}>{s('more_go')}</Button>}</fieldset>
        <div className="grid gap-4 bg-wash p-5 sm:p-6 lg:sticky lg:top-4"><p aria-live="polite" className="font-display text-3xl leading-none text-wine empty:hidden">{chosen && `${day(chosen.starts, chosen.tz)}, ${hour(chosen.starts, chosen.tz)}, ${chosen.store}`}</p><Field label={s('name')} error={need > 0 && !name.trim() ? s('vi_need_name') : undefined}><Input id="visit-name" autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field>{remembers && <Check label={<>{s('key_keep')}. <span className="text-soft">{s('key_shared')}</span></>} checked={keep} onChange={e => setKeep(e.target.checked)} />}<Button type="submit" busy={busy} className="min-h-13 text-base">{s('vi_book')}</Button>{error && <Notice tone="bad">{error}</Notice>}</div></form>}
    <details className="border-t border-line pt-5"><summary className="min-h-11 cursor-pointer font-bold text-wine">{s('vi_find')}</summary><form noValidate className="grid max-w-2xl gap-3 pt-3" onSubmit={e => { e.preventDefault(); find() }}><Field label={s('vi_key')} error={lost || undefined}><Input id="visit-key" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={80} value={typed} onChange={e => setTyped(e.target.value)} /></Field><Button type="submit" look="plain" className="justify-self-start">{s('vi_find')}</Button></form></details></div></>
}
function Card({ secret, times, onChange }: { secret: string; times: Slot[]; onChange: () => void }) {
  const { say: tell } = useShop(), [change, setChange] = useState(false), [next, setNext] = useState(''), [need, setNeed] = useState(false), [fault, setFault] = useState('')
  const got = useLoad<Booked>(() => shop.post('book', { secret }) as Promise<Booked>, [secret], 60), [ask, setAsk] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), v = got.data
  // Staff can move a visit. The page asks again each minute and whenever the guest comes back to it, and keeps the time that was shown first.
  const { reload } = got, [first, setFirst] = useState(0), /** The time the guest just chose, until the page has read it back. */ [own, setOwn] = useState(0), moved = !!v && first > 0 && !own && first !== v.starts && v.state === 'confirmed'
  useEffect(() => { const f = () => { if (!document.hidden) reload() }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f) }, [reload])
  useEffect(() => { if (v && !first) setFirst(v.starts) }, [v, first])
  useEffect(() => { if (v && own === v.starts) { setFirst(own); setOwn(0) } }, [v, own])
  const others = v ? times.filter(x => x.service === v.service && !(x.starts === v.starts && x.store === v.store)) : [], when = (x: { starts: number; tz: string; store: string }) => `${day(x.starts, x.tz)}, ${hour(x.starts, x.tz)}, ${x.store}`
  async function swap() {
    if (!others.some(x => x.id === next)) { setNeed(true); return }
    setBusy(true); setFault(''); try { const x = await shop.post('rebook', { secret, slot: next }) as Booked; setOwn(x.starts); setChange(false); got.reload(); tell(s('vi_gone', { y: when(x) })) } catch (e) { setFault(explain(asError(e))); setNext(''); got.reload() } finally { setBusy(false); onChange() }
  }
  async function cancel() { setBusy(true); setError(''); try { await shop.post('unbook', { secret }); got.reload(); onChange() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false); setAsk(false) } }
  function note() { const u = URL.createObjectURL(new Blob([calendar({ starts: v!.starts, title: `RONA, ${s(`vi_${v!.service}`)}`, store: `RONA ${v!.store}`, about: s('vi_cal_b') }, Date.now())], { type: 'text/calendar;charset=utf-8' })), a = document.createElement('a'); a.href = u; a.download = 'rona-visit.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000) }
  if (!v) return got.error ? <Notice tone="bad">{explain(got.error)}</Notice> : <p role="status" className="min-h-64">{s('loading')}</p>
  const off = v.state === 'cancelled'
  return <article className="grid max-w-3xl bg-wash sm:grid-cols-[14rem_minmax(0,1fr)]"><div data-field={off ? 'house' : 'mixed'} className={cn('grid content-center gap-1 bg-(--field) p-5 text-(--on) sm:p-6', off && 'border border-line')}><p className="text-lg">{day(v.starts, v.tz)}</p><p className={cn('font-display text-6xl leading-none text-(--word)', off && 'line-through decoration-2')}>{hour(v.starts, v.tz)}</p><p className="font-bold">{v.store}</p></div>
    <div className="grid min-w-0 content-center gap-3 p-5 sm:p-6"><p className="flex flex-wrap items-center gap-3"><b className="text-lg">{s(`vi_${v.service}`)}</b><Badge tone={off ? 'plain' : 'good'}>{s(`vs_${v.state}`)}</Badge></p>
    <div role="status">{moved && <Notice tone="warn">{s('vi_moved', { x: `${day(first, v.tz)}, ${hour(first, v.tz)}`, y: `${day(v.starts, v.tz)}, ${hour(v.starts, v.tz)}, ${v.store}` })}</Notice>}</div>
    {v.state === 'confirmed' && <>{v.starts > Date.now() && <p className="text-sm">{s('vi_keep')}</p>}<span className="flex flex-wrap items-center gap-3"><code className="min-w-0 font-sans font-bold tracking-wider break-words" data-visit>{device.showKey(secret)}</code><Copy text={device.showKey(secret)} label={s('vi_key')} /></span>{v.starts > Date.now() && <div className="flex flex-wrap gap-3"><Button onClick={note}>{s('vi_cal')}</Button><Button look="plain" onClick={() => { setNext(''); setNeed(false); setFault(''); setChange(true); onChange() }}>{s('vi_go')}</Button><Button look="plain" onClick={() => setAsk(true)}>{s('vi_cancel')}</Button></div>}</>}{error && <Notice tone="bad">{error}</Notice>}</div>
    <Dialog open={change} onClose={() => setChange(false)} title={s('vi_go')}><form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); swap() }}>{fault && <Notice tone="bad">{fault}</Notice>}{!others.length ? <p>{s('vi_more')}</p> : <><p>{s('vi_go_b')}</p><Field label={s('vi_new')} error={need && !next ? s('vi_need_slot') : undefined}><Select value={next} onChange={e => setNext(e.target.value)}><option value="">{s('vi_pick')}</option>{others.map(x => <option key={x.id} value={x.id}>{when(x)}</option>)}</Select></Field></>}
      <div className="flex flex-wrap gap-3">{others.length > 0 && <Button type="submit" busy={busy}>{s('vi_go')}</Button>}<Button type="button" look="plain" onClick={() => setChange(false)}>{s('cancel_no')}</Button></div></form></Dialog>
    <Dialog open={ask} onClose={() => setAsk(false)} title={s('vi_cancel')}><p>{s('vi_sure')}</p><div className="flex flex-wrap gap-3"><Button look="danger" busy={busy} onClick={cancel}>{s('vi_cancel')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog></article>
}
