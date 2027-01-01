import { useEffect, useState } from 'react'
import { shop, useLoad } from '../../lib/api.ts'
import type { ApiError, Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { lang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Badge, Button, Check, Dialog, Field, Input, Notice, Select, Table, Textarea } from '../../ui/index.tsx'
import { asError, explain, useShop } from '../context.tsx'
import { isKey, s } from '../lang.ts'
import { isSet } from '../lib/catalogue.ts'
import { addTold, fromNth } from '../lib/device.ts'
import { zone } from '../lib/money.ts'
import type { Profile, Purpose } from '../lib/types.ts'
import { Credits, Forget, KeyForm, KeyPick } from '../order/Orders.tsx'
import { Head, Section, Wait, sub } from '../parts.tsx'
import { Said } from '../Said.tsx'
import { Band, card } from '../stage.tsx'

export function Member() {
  const { keys, market, route } = useShop(), mine = keys.filter(k => k.market === market), [pick, setPick] = useState(() => fromNth(route.query, mine)), key = mine.find(k => k.key === pick)?.key ?? mine[0]?.key ?? ''
  if (!key) return <><Band full field="house" name={s('me_t')} lead={s('me_none')} art={<div className="grid gap-6"><div data-field="paper" className={card}><KeyForm onOpen={setPick} /></div><Forget /></div>} /></>
  return <><Home key={key} secret={key} /><div className="grid gap-6 pt-12"><KeyPick keys={mine} value={key} onPick={setPick} label={s('me_which')} />
    <details className="border-t border-line pt-5"><summary className="min-h-11 cursor-pointer font-bold text-wine">{s('key_open')}</summary><div className="pt-3"><KeyForm onOpen={setPick} /></div></details><Forget /></div></>
}
function Home({ secret }: { secret: string }) {
  const { to } = useShop()
  const got = useLoad<Profile>(() => shop.post('profile', { secret, action: 'view' }) as Promise<Profile>, [secret]), [fresh, setFresh] = useState<Profile | null>(null), [busy, setBusy] = useState(''), [out, setOut] = useState<{ at: string; error?: ApiError; text?: string } | null>(null), p = fresh ?? got.data
  useEffect(() => addTold(localStorage, p?.answered ?? null), [p?.answered])
  if (!p) return <><Head title={s('me_t')} />{got.error ? <Notice tone={got.error.code === 'PROFILE' ? 'plain' : 'bad'} action={got.error.code === 'PROFILE' && <Button asChild look="plain" size="sm" className="min-h-11"><Link href={to('order')}>{s('or_see')}</Link></Button>}>{explain(got.error)}</Notice> : <Wait />}</>
  async function act(at: string, body: Row, text = s('saved')) { setBusy(at); setOut(null); try { setFresh(await shop.post('profile', { secret, ...body }) as Profile); setOut({ at, text }); return true } catch (e) { setOut({ at, error: asError(e) }); return false } finally { setBusy('') } }
  const say = (at: string) => out?.at === at && <Notice tone={out.error ? 'bad' : 'good'}>{out.error ? explain(out.error) : out.text}</Notice>
  const props = { p, act, say, busy }, again = async () => { try { setFresh(await shop.post('profile', { secret, action: 'view' }) as Profile) } catch { /* The page keeps what it shows. */ } }
  return <><Wallet {...props} again={again} /><div className="grid items-start gap-x-16 gap-y-12 pt-12 lg:grid-cols-2 lg:pt-16"><div className="grid gap-12"><Notes {...props} /><Questions {...props} secret={secret} again={again} /></div><div className="grid gap-12"><Privacy {...props} /><Data {...props} /></div></div></>
}
interface Part { p: Profile; act: (at: string, body: Row, text?: string) => Promise<boolean>; say: (at: string) => React.ReactNode; busy: string }
const granted = (p: Profile, purpose: Purpose) => p.consents.some(c => c.purpose === purpose && c.state === 'granted' && c.channel === (purpose === 'journal' || purpose === 'attribution' ? 'none' : p.contact_kind))

/** Points become a credit after one question, because the customer can't turn them back. */
function Swap({ p, act, say, busy, again }: Part & { again: () => Promise<void> }) {
  const { currency } = useShop(), [ask, setAsk] = useState(false), r = p.reward; if (!r) return say('swap')
  const x = money(r.value, currency), name = s('pt_swap', { n: num(r.points), x }), go = async () => { const ok = await act('swap', { action: 'swap', have: p.points, points: r.points, value: r.value }, s('pt_done')); setAsk(false); if (!ok) await again() }
  return <>{p.points >= r.points ? <Button className="justify-self-start text-left" onClick={() => setAsk(true)}>{name}</Button> : <p>{s('pt_need', { n: num(r.points - p.points), x })}</p>}{say('swap')}
    <Dialog open={ask} onClose={() => setAsk(false)} title={name}><p>{s('pt_b', { n: r.days })}</p><div className="flex flex-wrap gap-3"><Button busy={busy === 'swap'} onClick={go}>{s('pt_ok')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('pt_no')}</Button></div></Dialog></>
}
function Wallet({ again, ...part }: Part & { again: () => Promise<void> }) {
  const { p } = part
  const { currency } = useShop(), tz = zone[p.market], w = p.wallet
  return <><Band field="mixed" name={s('me_t')} lead={<>{p.name && s('hello', { x: p.name })}<span className="block pt-3 font-display text-7xl leading-none text-(--word) sm:text-8xl">{s('points', { n: num(p.points) })}</span></>} art={<section data-field="paper" className={card}><h2 className={sub}>{s('credits')}</h2>{p.credits.length ? <Credits items={p.credits} currency={currency} tz={tz} /> : <p>{s('credits_none')}</p>}<Swap {...part} again={again} /><p className="text-sm text-soft">{s('credit_4')}</p></section>}>
      <p className="max-w-[52ch]">{s('points_b', { x: p.seller })}</p>
      {(['pending', 'earned', 'spent', 'reversed', 'expired'] as const).some(k => w[k]) && <dl className="grid w-full max-w-2xl lg:grid-cols-5 lg:gap-x-4">{(['pending', 'earned', 'spent', 'reversed', 'expired'] as const).map(k => <div key={k} className="flex items-baseline justify-between gap-3 border-t border-current/30 py-2 lg:block"><dt className="text-sm">{s(`p_${k}`)}</dt><dd className="text-xl font-bold tabular-nums">{num(w[k])}</dd></div>)}</dl>}
      {w.next && <p>{s('p_next', { n: num(w.next.n), x: date(w.next.at, tz) })}</p>}</Band>
    <div className="max-w-3xl pt-10">{w.entries.length ? <Table caption={s('history')} rows={w.entries.map((e, i) => ({ ...e, i }))} id={e => String(e.i)} cols={[{ head: s('when'), cell: e => date(e.at, tz) }, { head: s('what'), cell: e => s(`p_${e.kind}`) }, { head: s('pts'), num: true, cell: e => (e.delta > 0 ? '+' : '') + num(e.delta) }]} /> : <p>{s('points_none')}</p>}</div></>
}
function Notes({ p, act, say, busy }: Part) {
  const { scents } = useShop(), on = granted(p, 'journal'), remind = granted(p, 'reminder'), [pick, setPick] = useState('')
  const free = scents.filter(x => !isSet(x)).map(x => ({ id: x.items[0]!, slug: x.slug, name: x.name })).filter(x => !p.saved.some(y => y.slug === x.slug))
  return <Section title={s('notes_t')}><p className="max-w-[60ch] text-soft">{s(on ? 'notes_b' : 'notes_off')}</p>{!on && <Button className="justify-self-start" busy={busy === 'notes'} onClick={() => act('notes', { action: 'consent', purpose: 'journal', channel: 'none', grant: true, lang: lang() })}>{s('notes_on')}</Button>}
    {on && <>{p.saved.map(x => <Note key={x.scent + x.remind_at} saved={x} remind={remind} act={act} busy={busy} market={p.market} say={say} />)}
      {free.length > 0 && <form className="flex max-w-md items-end gap-3 tight:flex-wrap" onSubmit={e => { e.preventDefault(); const f = free.find(x => x.slug === pick); if (f) act('notes', { action: 'save', slug: f.slug }).then(ok => { if (ok) setPick('') }) }}><Field label={s('notes_add')} className="flex-1"><Select value={pick} onChange={e => setPick(e.target.value)}><option value="">{s('rv_pick')}</option>{free.map(f => <option key={f.slug} value={f.slug}>{f.name}</option>)}</Select></Field><Button type="submit" look="plain" disabled={!pick} busy={busy === 'notes'}>{s('save')}</Button></form>}
      {!remind && <p className="text-sm text-soft">{s('remind_need')}</p>}</>}{say('notes')}</Section>
}
function Note({ saved: x, remind, act, busy, market, say }: { saved: Profile['saved'][number]; remind: boolean; market: Profile['market'] } & Pick<Part, 'act' | 'busy' | 'say'>) {
  const [text, set] = useState(x.note), [days, setDays] = useState(''), at = 'note:' + x.slug, keep = x.remind_at ? Math.max(1, Math.round((x.remind_at - Date.now()) / 86400000)) : undefined
  const save = (d?: number) => act(at, { action: 'save', slug: x.slug, ...(text.trim() ? { note: text.trim() } : {}), ...(d ? { remind_days: d } : {}) })
  return <article className="grid max-w-3xl gap-3 border-t border-line pt-4"><h3 className="font-display text-3xl text-wine">{x.name}</h3><Field label={s('note', { x: x.name })}><Textarea autoComplete="off" maxLength={500} value={text} onChange={e => set(e.target.value)} /></Field>
    {x.remind_at && <div className="flex flex-wrap items-center gap-3"><b>{s('remind_at', { x: date(x.remind_at, zone[market]) })}</b><Button look="plain" size="sm" className="min-h-11" onClick={() => save(14)}>{s('snooze')}</Button><Button look="plain" size="sm" className="min-h-11" onClick={() => save()}>{s('remind_stop')}</Button></div>}
    {remind && !x.remind_at && <Field label={s('remind')} className="max-w-xs"><Select value={days} onChange={e => setDays(e.target.value)}><option value="">{s('remind_no')}</option>{[30, 60, 90, 180].map(n => <option key={n} value={n}>{s('remind_in', { n })}</option>)}</Select></Field>}
    <div className="flex flex-wrap gap-3"><Button busy={busy === at} onClick={() => save(days ? Number(days) : keep)}>{s('save')}</Button><Button look="quiet" aria-label={`${s('remove')}: ${x.name}`} onClick={() => act('notes', { action: 'unsave', slug: x.slug })}>{s('remove')}</Button></div>{say(at)}</article>
}
function Privacy({ p, act, say, busy }: Part) {
  const rows: [Purpose, string][] = [['marketing', p.contact_kind], ['reminder', p.contact_kind], ['journal', 'none'], ['attribution', 'none']]
  return <Section title={s('priv_t')}><p className="text-soft">{s('priv_b')}</p><ul className="grid max-w-3xl">{rows.map(([purpose, channel]) => { const c = p.consents.find(x => x.purpose === purpose && x.channel === channel); return <li key={purpose} className="border-t border-line py-2"><Check label={s(`pv_${purpose}`, { x: s(p.contact_kind) })} checked={granted(p, purpose)} disabled={busy === 'privacy'} onChange={e => act('privacy', { action: 'consent', purpose, channel, grant: e.target.checked, lang: lang() })} /><p className="pl-8 text-sm text-soft">{c ? s('pv_at', { x: date(c.at, zone[p.market]) }) : s('pv_never')}</p></li> })}</ul>{say('privacy')}</Section>
}
function Questions({ p, act, say, busy, secret, again }: Part & { secret: string; again: () => void }) {
  const [topic, setTopic] = useState('order'), [note, setNote] = useState(''), name = (x: string) => { const k = x === 'Erasure request' ? 't_erase' : 't_' + x.replace('Customer: ', ''); return isKey(k) ? s(k) : x }
  return <Section title={s('ask_t')}><p className="max-w-[60ch]">{s('ask_b')}</p><form className="grid max-w-2xl gap-4" onSubmit={e => { e.preventDefault(); if (note.trim()) act('ask', { action: 'ask', topic, note: note.trim() }, s('sent')).then(ok => { if (ok) setNote('') }) }}><Field label={s('topic')}><Select value={topic} onChange={e => setTopic(e.target.value)}>{(['order', 'product', 'reaction', 'correction', 'other'] as const).map(x => <option key={x} value={x}>{s(`t_${x}`)}</option>)}</Select></Field><Field label={s('question')}><Textarea autoComplete="off" rows={4} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></Field><Button type="submit" className="justify-self-start" disabled={!note.trim()} busy={busy === 'ask'}>{s('send')}</Button><p className="text-sm text-soft">{s('q_where')}</p></form>{say('ask')}
    {p.requests.length > 0 && <ul className="grid max-w-2xl gap-2">{p.requests.map(r => <li key={r.id} className="flex flex-wrap justify-between gap-3 border-t border-line pt-2"><span>{name(r.topic)}, {date(r.at, zone[p.market])}</span><Badge tone={r.state === 'closed' ? 'good' : 'warn'}>{s(`q_${r.state}`)}</Badge><Said of={r} id={r.id} secret={secret} about={`${name(r.topic)}, ${date(r.at, zone[p.market])}`} done={again} /></li>)}</ul>}</Section>
}
function Data({ p, act, say, busy }: Part) {
  const [name, setName] = useState(p.name), [ask, setAsk] = useState(false)
  // Built on the device from what is on this page, so no extra copy exists on the server. Codes are spendable and stay out.
  const save = () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ ...p, credits: p.credits.map(({ code: _code, ...c }) => c) }, null, 2)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = 'rona-data.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000) }
  return <Section title={s('data_t')}><form className="flex max-w-md items-end gap-3 tight:flex-wrap" onSubmit={e => { e.preventDefault(); if (name.trim()) act('data', { action: 'rename', name: name.trim() }) }}><Field label={s('rename')} className="flex-1"><Input maxLength={80} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></Field><Button type="submit" look="plain" busy={busy === 'data'}>{s('save')}</Button></form><div className="flex flex-wrap gap-3"><Button look="plain" onClick={save}>{s('download')}</Button><Button look="plain" onClick={() => setAsk(true)}>{s('erase')}</Button></div>{say('data')}
    <Dialog open={ask} onClose={() => setAsk(false)} title={s('erase')}><p>{s('erase_b')}</p><div className="flex flex-wrap gap-3"><Button look="danger" busy={busy === 'data'} onClick={() => act('data', { action: 'erase' }, s('sent')).then(() => setAsk(false))}>{s('erase_ok')}</Button><Button look="plain" onClick={() => setAsk(false)}>{s('cancel_no')}</Button></div></Dialog></Section>
}
