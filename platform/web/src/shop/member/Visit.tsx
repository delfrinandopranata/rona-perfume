import { useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { Link, go } from '../../lib/router.tsx'
import { langs } from '../../lib/lang.ts'
import { Badge, Button, Check, Dialog, Field, Input, Notice, Select } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import * as device from '../lib/device.ts'
import type { Slot, Visit as Booked } from '../lib/types.ts'
import { Copy, Section, Wait, sub } from '../parts.tsx'
import { Band } from '../stage.tsx'

const mine = () => device.loadKeys(sessionStorage, localStorage, 'visits')
/** Book, see and cancel a store visit without an account. The key is the only way back to it. */
export function Visit() {
  const { market, to } = useShop(), got = useLoad<{ items: Slot[] }>(() => shop.get('slots', market) as Promise<{ items: Slot[] }>, [market]), [keys, setKeys] = useState(mine), [slot, setSlot] = useState(''), [store, setStore] = useState(''), [name, setName] = useState(''), [keep, setKeep] = useState(false), [error, setError] = useState(''), [need, setNeed] = useState(false), [lost, setLost] = useState(''), [busy, setBusy] = useState(false), [typed, setTyped] = useState('')
  // One key for one attempt, so pressing twice or trying again cannot book twice.
  const [key, setKey] = useState(device.newKey), here = keys.filter(k => k.market === market)
  const add = (k: string, m: typeof market, stay: boolean) => { device.addKey(sessionStorage, localStorage, { key: k, market: m, at: Date.now() }, stay, 'visits'); setKeys(mine()) }
  async function book() {
    if (!slot || !name.trim()) { setNeed(true); document.getElementById(slot ? 'visit-name' : 'visit-times')?.focus(); return }
    setBusy(true); setError(''); try { await shop.post('book', { slot, name: name.trim(), secret: key }); add(key, market, keep); setKey(device.newKey()); setSlot(''); setName(''); setNeed(false); go(to('visit'), true, true) } catch (e) { const x = asError(e); setError(explain(x)); if (['SLOT', 'SLOT_FULL'].includes(x.code)) setSlot('') } finally { setBusy(false); got.reload() }
  }
  async function find() { const k = device.readKey(typed); if (!k) { setLost(s('key_bad')); document.getElementById('visit-key')?.focus(); return } setLost(''); try { const v = await shop.post('book', { secret: k }) as Booked; add(k, v.market, false); setTyped('') } catch (e) { setLost(explain(asError(e))) } }
  const items = got.data?.items ?? [], stores = [...new Set(items.map(x => x.store))].sort(), at = stores.includes(store) ? store : '', times = items.filter(x => !at || x.store === at)
  return <><Band field="house" name={s('vi_t')} lead={s('vi_b')} /><div className="grid gap-12 pt-12">
    {here.length > 0 && <Section title={s('vi_mine')}>{here.map(k => <Card key={k.key} secret={k.key} onChange={got.reload} />)}</Section>}
    {!got.data ? got.error ? <Notice tone="bad" action={<Button look="plain" size="sm" onClick={got.reload}>{s('retry')}</Button>}>{explain(got.error)}</Notice> : <Wait /> : !items.length ? <div className="grid justify-items-start gap-4"><p className="text-lg">{s('vi_none')}</p><Button asChild><Link href={to('finder')}>{s('nav_finder')}</Link></Button></div>
      : <form noValidate className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_24rem]" onSubmit={e => { e.preventDefault(); book() }}>{stores.length > 1 && <Field label={s('store')} className="max-w-sm lg:col-span-2"><Select value={at} onChange={e => { setStore(e.target.value); setSlot('') }}><option value="">{s('vi_all')}</option>{stores.map(x => <option key={x}>{x}</option>)}</Select></Field>}<fieldset id="visit-times" tabIndex={-1} aria-describedby={need && !slot ? 'visit-need' : undefined} className="grid gap-3 sm:grid-cols-2"><legend className={`pb-3 ${sub}`}>{s('vi_pick')}</legend>{need && !slot && <p id="visit-need" className="col-span-full text-sm font-bold text-bad">{s('vi_need_slot')}</p>}{times.map(x => <label key={x.id} className="flex min-h-24 cursor-pointer items-center gap-4 rounded-md border border-edge bg-surface px-4 py-3 has-checked:border-wine has-checked:ring-1 has-checked:ring-wine"><input type="radio" name="slot" className="size-5 shrink-0 accent-wine" checked={slot === x.id} onChange={() => setSlot(x.id)} /><span><b className="block">{dateTime(x.starts, x.tz)}, {x.store}</b><span className="text-sm text-soft">{s(`vi_${x.service}`)}. {x.langs.split(',').map(n => langs[Number(n)]?.name).filter(Boolean).join(', ')}</span></span></label>)}</fieldset>
        <div className="grid gap-4 bg-wash p-5 sm:p-6"><Field label={s('name')} error={need && !name.trim() ? s('vi_need_name') : undefined}><Input id="visit-name" autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field><Check label={<>{s('key_keep')}. <span className="text-soft">{s('key_shared')}</span></>} checked={keep} onChange={e => setKeep(e.target.checked)} /><Button type="submit" busy={busy} className="justify-self-start">{s('vi_book')}</Button>{error && <Notice tone="bad">{error}</Notice>}</div></form>}
    <details className="border-t border-line pt-5"><summary className="min-h-11 cursor-pointer font-bold text-wine">{s('vi_find')}</summary><form noValidate className="grid max-w-2xl gap-3 pt-3" onSubmit={e => { e.preventDefault(); find() }}><Field label={s('vi_key')} error={lost || undefined}><Input id="visit-key" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={80} value={typed} onChange={e => setTyped(e.target.value)} /></Field><Button type="submit" look="plain" className="justify-self-start">{s('vi_find')}</Button></form></details></div></>
}
function Card({ secret, onChange }: { secret: string; onChange: () => void }) {
  const got = useLoad<Booked>(() => shop.post('book', { secret }) as Promise<Booked>, [secret]), [ask, setAsk] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), v = got.data
  async function cancel() { setBusy(true); setError(''); try { await shop.post('unbook', { secret }); got.reload(); onChange() } catch (e) { setError(explain(asError(e))) } finally { setBusy(false); setAsk(false) } }
  if (!v) return got.error ? <Notice tone="bad">{explain(got.error)}</Notice> : <p role="status" className="min-h-64">{s('loading')}</p>
  return <article className="grid max-w-2xl gap-3 bg-wash p-5"><p className="flex flex-wrap items-center gap-3"><b className="text-lg">{dateTime(v.starts, v.tz)}, {v.store}</b><Badge tone={v.state === 'cancelled' ? 'plain' : 'good'}>{s(`vs_${v.state}`)}</Badge></p><p className="text-sm">{s(`vi_${v.service}`)}</p>
    {v.state === 'confirmed' && <><p className="text-sm">{s('vi_keep')}</p><span className="flex flex-wrap items-center gap-3"><code className="font-sans font-bold tracking-wider break-words" data-visit>{device.showKey(secret)}</code><Copy text={device.showKey(secret)} label={s('vi_key')} /></span>{v.starts > Date.now() && <Button look="plain" className="justify-self-start" onClick={() => setAsk(true)}>{s('vi_cancel')}</Button>}</>}{error && <Notice tone="bad">{error}</Notice>}
    <Dialog open={ask} onClose={() => setAsk(false)} title={s('vi_cancel')}><p>{s('vi_sure')}</p><div className="flex flex-wrap gap-3"><Button look="danger" busy={busy} onClick={cancel}>{s('vi_cancel')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog></article>
}
