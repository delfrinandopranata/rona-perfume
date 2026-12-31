import { Bell, BellOff, Menu, MoonStar, Search } from 'lucide-react'
import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { contact, get, heard, held, hooks, page, post, staff } from '../lib/api.ts'
import { dateTime, num, setHome } from '../lib/format.ts'
import { has, langs, setLang, t, useLang } from '../lib/lang.ts'
import type { Lang } from '../lib/lang.ts'
import { Link, go, keepFor, match, useUrl } from '../lib/router.tsx'
import { begin, drop, loose, sent, tend } from '../lib/unsure.ts'
import type { Sent } from '../lib/unsure.ts'
import { install, useApp } from '../lib/app.ts'
import { Button, Dialog, Field, Input, Notice, Page, Select, Waiting, cn, problem } from '../ui/index.tsx'
import { Door } from './Door.tsx'
import { MeContext, holds } from './me.ts'
import type { Me } from './me.ts'
import { FindButton, Finder } from './Finder.tsx'
import { groups, routes } from './registry.ts'
import { setLoud, useLoud } from './chime.ts'
import { canPush, keepWords, quitPush, setPush, settlePush, usePush } from './push.ts'
import { perScreen, seenOrders, useNews, useWork } from './work.ts'

// A screen whose code can't be fetched is an outage, not a crash: say so and load it once the server answers.
let missing = false
const screen = (load: (typeof routes)[number]['load']) => lazy(() => load().catch(() => { missing = true; heard(false); return { default: Waiting } }))
const screens = new Map(routes.map(r => [r.path, screen(r.load)]))
export const LangPicker = ({ className }: { className?: string }) => { const l = useLang(); return <Select aria-label={t('language')} className={cn('w-auto', className)} value={l} onChange={e => setLang(+e.target.value as Lang)}>{langs.map(x => <option key={x.code} value={x.lang} lang={x.code}>{x.name}</option>)}</Select> }

function Link2Server() {
  // Silence is a fact worth showing: selling on old stock figures is the failure this prevents.
  const failed = useSyncExternalStore(f => { contact.subs.add(f); return () => contact.subs.delete(f) }, () => contact.failed), [steps, show] = useState(false)
  useEffect(() => { if (!failed) return; const h = setInterval(() => { staff.view('me').catch(() => {}) }, 15000); return () => clearInterval(h) }, [failed])
  if (!failed) return null
  return <div className="no-print"><Notice tone="bad" title={t('offline.title')} action={<Button look="plain" size="sm" onClick={() => show(true)}>{t('offline.steps')}</Button>}>{t('offline.body')} {contact.at > 0 && t('stale', { at: dateTime(contact.at) })}</Notice>
    <Dialog open={steps} onClose={() => show(false)} title={t('offline.steps')}><StopSteps /></Dialog></div>
}
const StopSteps = () => <ol className="grid list-decimal gap-3 pl-5">{[1, 2, 3, 4].map(n => <li key={n}>{t('offline.' + n)}</li>)}</ol>
/** Rona was opened while the server does not answer. It asks again by itself, and until then says what to do at the counter. */
function Shut({ ask }: { ask: () => Promise<void> }) {
  const [busy, set] = useState(false), again = useRef(ask); again.current = ask
  useEffect(() => { const f = () => { if (!document.hidden) again.current() }, h = setInterval(f, 5000); addEventListener('online', f); document.addEventListener('visibilitychange', f); return () => { clearInterval(h); removeEventListener('online', f); document.removeEventListener('visibilitychange', f) } }, [])
  return <main className="mx-auto grid max-w-lg content-start gap-6 p-6"><p className="font-display text-3xl text-wine">Rona</p><Page title={t('shut.title')} lead={t('shut.lead')}><Button look="plain" busy={busy} className="justify-self-start" onClick={async () => { set(true); await again.current(); set(false) }}>{t('retry')}</Button><section className="grid gap-3"><h2 className="font-bold">{t('offline.steps')}</h2><StopSteps /></section></Page></main>
}
const whatWas = (s: Sent) => ({ what: t(has('did.' + s.op) ? 'did.' + s.op : 'saved'), at: dateTime(s.at) })
/** Where a saved change can be looked at. */
const seen: Record<string, (id: string) => string> = { 'pos.sale': id => `/staff/orders/${id}/receipt?sale=1`, 'order.collect': id => '/staff/orders/' + id, 'lot.receive': id => '/staff/lots/' + id, 'transfer.send': () => '/staff/transfers', 'transfer.cancel': () => '/staff/transfers', 'transfer.receive': () => '/staff/transfers', 'count.submit': () => '/staff/transfers?part=counts' }
/** Changes whose answer got lost, after their form closed or the page was loaded again. Each stays until the person has seen how it ended. */
function Unanswered() {
  const list = useSyncExternalStore(f => { sent.subs.add(f); return () => sent.subs.delete(f) }, loose)
  return list.length ? <section className="no-print grid gap-2">{list.map(s => { const id = s.result?.pending ? '' : s.result?.id, to = s.state === 'saved' && id && seen[s.op]?.(id); return <Notice key={s.key} tone={s.state === 'saved' ? 'good' : s.state === 'not' ? 'bad' : 'warn'} title={t('sent.' + s.state, whatWas(s))} action={s.state === 'open' ? <Button look="plain" size="sm" onClick={() => tend(0)}>{t('sent.check')}</Button> : <Button look="plain" size="sm" onClick={() => drop(s.key)}>{t('sent.ok')}</Button>}>{t(s.result?.pending ? 'pending.body' : `sent.${s.state}.what`)}{to && <> <Link href={to} className="inline-flex min-h-6 items-center font-bold underline underline-offset-4">{t('sent.see')}</Link></>}</Notice> })}</section> : null
}
function Earlier() {
  const [on, set] = useState<Sent | null>(null), answer = useRef<(a: '' | 'same' | 'other') => void>(() => {}), end = (a: '' | 'same' | 'other') => { answer.current(a); set(null) }
  useEffect(() => { sent.earlier = s => new Promise(done => { answer.current = done; set(s) }); return () => { sent.earlier = async () => '' } }, [])
  return <Dialog open={!!on} onClose={() => end('')} title={t('sent.ask')}>{on && <><p>{t('sent.ask.what', whatWas(on))}</p><Button size="wide" onClick={() => end('same')}>{t('sent.same')}</Button><Button look="plain" size="wide" onClick={() => end('other')}>{t('sent.other')}</Button></>}</Dialog>
}
function StepUp() {
  const [open, set] = useState(false), [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), settle = useRef<(ok: boolean) => void>(() => {})
  useEffect(() => { hooks.stepUp = () => new Promise<boolean>(done => { settle.current = done; setCode(''); setError(''); set(true) }); return () => { hooks.stepUp = async () => false } }, [])
  const send = async () => { setBusy(true); try { await held(() => post('staff/step-up', { code })); settle.current(true); set(false) } catch (e) { setError(problem(e as any)) } setBusy(false) }
  return <Dialog open={open} onClose={() => { settle.current(false); set(false) }} title={t('su.title')}><form className="grid gap-4" onSubmit={e => { e.preventDefault(); send() }}><p>{t('su.body')}</p><Field label={t('in.code')} error={error}><Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></Field><Button type="submit" busy={busy} disabled={code.length !== 6}>{t('su.go')}</Button></form></Dialog>
}
/** Tells Rona's other tabs on this device who is signed in now, or '' for nobody. */
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('rona.staff') : null
/** The sign-in ran out, or another person took it over in a second tab. This covers the page, so nobody reads on, and keeps it underneath with everything typed. The same person goes on where they were; anyone else starts afresh. */
function Again({ me, onBack }: { me: Me; onBack: (me: Me) => void }) {
  const [on, set] = useState(false), ref = useRef<HTMLDialogElement>(null), wait = useRef<Promise<boolean> | null>(null), settle = useRef<(ok: boolean) => void>(() => {}), from = useRef<Element | null>(null)
  useEffect(() => { hooks.signIn = () => wait.current ??= new Promise<boolean>(done => { settle.current = done; from.current = document.activeElement; set(true) }); return () => { hooks.signIn = async () => false } }, [])
  useEffect(() => { if (on) { ref.current?.showModal(); ref.current?.querySelector('input')?.focus() } else (from.current as HTMLElement | null)?.focus() }, [on])
  const back = async () => { const now: Me = await get('staff/me'); if (now.staff !== me.staff) { location.assign('/staff'); return } wait.current = null; set(false); onBack(now); settle.current(true) }
  useEffect(() => { const f = (e: MessageEvent<string>) => { if (e.data !== me.staff) hooks.signIn(); else if (wait.current) back().catch(() => {}) }; tabs?.addEventListener('message', f); return () => tabs?.removeEventListener('message', f) })
  return on ? <dialog ref={ref} aria-label={t('in.back')} onCancel={e => e.preventDefault()} onClose={() => ref.current?.showModal()} className="m-0 h-dvh max-h-none w-full max-w-none bg-paper p-0 text-ink"><Door name={me.name} onIn={async () => { await back(); tabs?.postMessage(me.staff) }} /></dialog> : null
}
const PACK = '/staff/dispatch'
/** An order came in. The packing page shows it itself. */
function NewOrder({ here }: { here: boolean }) {
  const news = useNews(); useEffect(() => { if (here && news) seenOrders() }, [here, news])
  return <div className={news && !here ? 'no-print' : 'hidden'}>{news && !here && <Notice tone="good" title={t('al.new')} action={<><Button asChild size="sm"><Link href={PACK}>{t('nav.dispatch')}</Link></Button><Button look="plain" size="sm" onClick={seenOrders}>{t('al.seen')}</Button></>} />}</div>
}
function Sound() { const on = useLoud(); return <Button look="plain" aria-pressed={on} onClick={() => setLoud(!on)}>{on ? <Bell className="size-5" aria-hidden /> : <BellOff className="size-5" aria-hidden />}{t(on ? 'al.on' : 'al.off')}</Button> }
/** A message to this phone or tablet while it sleeps, for the person who asks here. */
function Asleep({ me }: { me: Me }) {
  const [on, why] = usePush(), [busy, setBusy] = useState(false); if (!canPush(me)) return null
  return <><Button look="plain" aria-pressed={on} busy={busy} onClick={async () => { setBusy(true); await setPush(me, !on); setBusy(false) }}><MoonStar className="size-5" aria-hidden />{t(on ? 'pu.on' : 'pu.off')}</Button><p role="status" className="text-sm text-bad empty:hidden">{why && t(why)}</p></>
}
/** Work waiting behind a menu item. Late work stands out in tone and in words. */
const Count = ({ of, on }: { of?: { n: number; late: number }; on: boolean }) => !of ? null : <span className={cn('min-w-6 rounded-sm px-1.5 text-center text-xs leading-5 font-bold tabular-nums', on ? 'bg-paper text-wine' : of.late ? 'bg-bad-wash text-bad' : 'bg-line/60 text-ink')}><span aria-hidden>{of.n > 99 ? '99+' : num(of.n)}</span><span className="sr-only">{t(of.late ? 'nav.n.late' : 'nav.n', { n: num(of.n), late: num(of.late) })}</span></span>
class Catch extends Component<{ children: ReactNode }, { broken: boolean }> { state = { broken: false }; static getDerivedStateFromError() { return { broken: true } } render() { return this.state.broken ? <Notice tone="bad" action={<Button look="plain" size="sm" onClick={() => location.reload()}>{t('retry')}</Button>}>{t('err.server', { ref: 'UI' })}</Notice> : this.props.children } }

export default function Shell() {
  const tongue = useLang(), path = useUrl().split('?')[0], [me, setMe] = useState<Me | null | undefined>(undefined), [down, setDown] = useState(false), [menu, setMenu] = useState(false), [find, setFind] = useState(false), [turn, again] = useState(0)
  const enter = () => get('staff/me').then(x => { page.of = x.staff; tabs?.postMessage(x.staff); setMe(x); setDown(false) }, e => { if (e.code === 'SIGN_IN') { page.of = ''; setMe(null) } setDown(e.code !== 'SIGN_IN') })
  useEffect(() => { enter() }, [])
  useEffect(() => setMenu(false), [path])
  // The menu is taller than most screens, so the page you are on is brought into view.
  useEffect(() => { document.querySelector('aside [aria-current]')?.scrollIntoView({ block: 'nearest' }) }, [path, me])
  // Fetch the other screens while the connection is good, so an outage does not take them away.
  useEffect(() => { if (me) { const h = setTimeout(() => { for (const r of routes) if (holds(me, r.roles, r.wide)) r.load().catch(() => {}) }, 1500); return () => clearTimeout(h) } }, [me])
  // A screen whose code did not arrive gets a second chance when contact returns. The others keep what was typed and reload their own figures.
  useEffect(() => { const f = () => { if (contact.failed || !missing) return; missing = false; for (const r of routes) screens.set(r.path, screen(r.load)); again(n => n + 1) }; contact.subs.add(f); return () => { contact.subs.delete(f) } }, [])
  useEffect(() => { hooks.again = true; begin(me ? `${me.entity}:${me.person}` : '') }, [me])
  useEffect(() => { if (me) settlePush(me) }, [me])
  useEffect(() => { keepWords().catch(() => {}) }, [tongue])
  const app = useApp(), mine = useMemo(() => me ? routes.filter(r => holds(me, r.roles, r.wide)) : [], [me])
  const counts = perScreen(useWork(!!me, path === '/staff')), packs = mine.some(r => r.path === PACK), waiting = packs ? counts.get(PACK)?.n ?? 0 : 0
  // The tab and the app's icon carry the number of orders waiting, and each page has its own name.
  const label = me && routes.filter(r => r.nav && (path === r.path || path.startsWith(r.path + '/'))).sort((a, b) => b.path.length - a.path.length)[0]?.nav!.label
  useEffect(() => { document.title = `${waiting ? `(${waiting}) ` : ''}${label ? t(label) + ' · ' : ''}Rona` })
  useEffect(() => { const n = navigator as { setAppBadge?: (n: number) => Promise<void> }; n.setAppBadge?.(waiting).catch(() => {}) }, [waiting])
  // The shortcut stays out of the way while another dialog is open, so a half-filled form is never left by accident.
  useEffect(() => { if (!me) { setFind(false); return } const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setFind(true) } }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [me])
  if (down) return <Shut ask={enter} />
  if (me === undefined) return null
  if (!me) return <Door onIn={enter} />
  const hit = mine.map(r => ({ r, p: match(r.path, path) })).filter(x => x.p).sort((a, b) => a.r.path.split(':').length - b.r.path.split(':').length)[0], View = hit && screens.get(hit.r.path)!
  const nav = <nav aria-label={t('nav.main')} className="grid content-start gap-4">{groups.map(g => { const items = mine.filter(r => r.nav?.group === g).sort((a, b) => (a.nav!.order ?? 50) - (b.nav!.order ?? 50)); return items.length > 0 && <div key={g}><p className="px-3 pb-1 text-xs font-bold text-soft">{t('group.' + g)}</p><ul>{items.map(r => { const on = path === r.path || (r.path !== '/staff' && path.startsWith(r.path + '/')); return <li key={r.path}><Link href={r.path} aria-current={on ? 'page' : undefined} className={cn('flex min-h-11 items-center gap-2 rounded-md px-3 text-sm lg:min-h-9 pointer-coarse:min-h-11', on ? 'bg-wine font-bold text-paper' : 'hover:bg-line/50')}><span className="flex-1">{t(r.nav!.label)}</span><Count of={counts.get(r.path)} on={on} /></Link></li> })}</ul></div> })}</nav>
  const who = <div className="grid gap-2 border-t border-line pt-4 text-sm"><p><b>{me.name}</b><br /><span className="text-soft">{me.entityName}</span></p><LangPicker className="w-full" />{packs && <><Sound /><Asleep me={me} /></>}<Button look="plain" onClick={async () => { await quitPush(); await post('staff/logout').catch(() => {}); tabs?.postMessage(''); setMe(null); go('/staff', true) }}>{t('nav.signout')}</Button>{app.install === 'ask' && <Button look="plain" onClick={install}>{t('app.install')}</Button>}{app.install === 'manual' && <p className="text-soft">{t('app.install.ios')}</p>}</div>
  keepFor(me.person); setHome(me.tz)
  return <MeContext.Provider value={me}>
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-10 focus:bg-surface focus:p-3">{t('nav.skip')}</a>
    <div className="lg:grid print:block lg:grid-cols-[15rem_minmax(0,1fr)]">
      <header className="no-print sticky top-0 z-5 flex items-center gap-2 border-b border-line bg-paper px-4 py-2 lg:hidden"><Link href="/staff" className="mr-auto inline-flex min-h-11 items-center font-display text-2xl text-wine">Rona</Link><Button look="plain" onClick={() => setMenu(true)}><Menu className="size-5" aria-hidden />{t('nav.menu')}</Button><Button look="plain" size="icon" aria-label={t('fi.title')} onClick={() => setFind(true)}><Search className="size-5" aria-hidden /></Button></header>
      <aside className="no-print sticky top-0 hidden h-dvh content-between gap-6 overflow-y-auto border-r border-line bg-wash/60 p-4 lg:grid"><div className="grid gap-5"><Link href="/staff" className="px-3 font-display text-3xl text-wine">Rona</Link><FindButton onClick={() => setFind(true)} />{nav}</div>{who}</aside>
      <Dialog side open={menu} onClose={() => setMenu(false)} title={t('nav.menu')}>{nav}{who}</Dialog>
      <Finder open={find} onClose={() => setFind(false)} />
      <main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-6xl min-w-0 content-start gap-5 p-4 outline-none sm:p-6 lg:p-8"><Link2Server /><NewOrder here={path === PACK || !packs} /><Unanswered /><Catch key={path + turn}><Suspense fallback={<Waiting />}>{View ? <View params={hit.p!} /> : <Page title={t('nav.missing.title')} lead={t('nav.missing')}><Button asChild className="justify-self-start"><Link href="/staff">{t('nav.back')}</Link></Button></Page>}</Suspense></Catch></main>
    </div><StepUp /><Again me={me} onBack={setMe} /><Earlier />
  </MeContext.Provider>
}
