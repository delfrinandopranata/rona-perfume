// Sign in, first enrolment and recovery.
import { Suspense, lazy, useState } from 'react'
import type { ReactNode } from 'react'
import { post } from '../lib/api.ts'
import type { Row } from '../lib/api.ts'
import { t, useLang } from '../lib/lang.ts'
import { Button, Facts, Field, Input, Notice, problem } from '../ui/index.tsx'
import { LangPicker } from './shell.tsx'

const Qr = lazy(() => import('./Qr.tsx'))
/** A value to keep or to type over, with a button that copies it. Long secrets stand in groups of four, and copy without the gaps. */
function Keep({ label, value }: { label: string; value: string }) {
  const [done, set] = useState(false)
  return <div className="grid gap-1"><p className="text-sm text-soft">{label}</p><div className="flex items-center justify-between gap-3"><code className="min-w-0 break-all">{(value.match(/.{1,4}/g) ?? []).map((g, i) => <span key={i} className="mr-1.5 inline-block">{g}</span>)}</code>
    <Button look="plain" size="sm" className="shrink-0" aria-label={`${t('en.copy')}: ${label}`} onClick={() => { navigator.clipboard?.writeText(value).then(() => set(true)).catch(() => {}) }}><span aria-live="polite">{t(done ? 'en.copied' : 'en.copy')}</span></Button></div></div>
}
type Mode = 'in' | 'enrol' | 'recover'
/** `name` is whoever was signed in, when the door stands over a page they were working on. */
export function Door({ onIn, name }: { onIn: () => unknown; name?: string }) {
  useLang(); const [mode, setMode] = useState<Mode>(location.hash.startsWith('#invite=') ? 'enrol' : 'in'), [v, set] = useState<Row>(() => ({ invite: location.hash.startsWith('#invite=') ? location.hash.slice(8) : '' })), [busy, setBusy] = useState(false), [error, setError] = useState(''), [factor, setFactor] = useState<Row | null>(null), [keys, setKeys] = useState<Row | null>(null), [fresh, setFresh] = useState(false)
  const f = (k: string) => ({ value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value.trim() }) }), swap = (m: Mode) => { setMode(m); setError('') }
  const send = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work() } catch (e) { setError(problem(e as any)) } setBusy(false) }
  const form = (title: string, go: string, work: () => Promise<void>, body: ReactNode) => <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send(work) }}><h1 className="font-display text-4xl leading-tight text-wine">{t(title)}</h1>{body}{error && <Notice tone="bad">{error}</Notice>}<Button type="submit" size="wide" busy={busy}>{t(go)}</Button></form>
  const code = <Field label={t('in.code')} hint={fresh && mode === 'in' ? t('en.fresh') : undefined}><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required {...f('code')} /></Field>
  const link = (m: Mode, k: string) => <Button look="quiet" className="justify-self-start px-0" onClick={() => swap(m)}>{t(k)}</Button>
  const Frame = name ? 'div' : 'main'
  return <Frame id={name ? undefined : 'main'} className="mx-auto grid min-h-dvh max-w-md content-center gap-6 p-6">
    <div className="flex items-center justify-between"><img src="/assets/mark.svg" alt="Rona" className="size-12" /><LangPicker /></div>
    {keys ? <div className="grid gap-4"><h1 className="font-display text-4xl text-wine">{t('en.title')}</h1><Notice tone="warn">{t('en.keep')}</Notice><Facts items={[[t('in.handle'), keys.handle]]} /><Keep label={t('in.key')} value={keys.key} /><Keep label={t('en.recovery')} value={keys.recovery} /><Button onClick={() => { set({ handle: keys.handle }); setKeys(null); setFactor(null); setFresh(true); history.replaceState(null, '', location.pathname + location.search); swap('in') }}>{t('en.done')}</Button></div>
      : mode === 'in' ? <>{form(name ? 'in.back' : 'in.title', 'in.go', async () => { await post('login', { handle: v.handle, key: v.key, code: v.code }); await onIn() }, <>{name && <p>{t('in.back.body', { name })}</p>}<Field label={t('in.handle')}><Input autoComplete="username" autoCapitalize="none" required {...f('handle')} /></Field><Field label={t('in.key')} hint={t('in.key.hint')}><Input type="password" autoComplete="current-password" required {...f('key')} /></Field>{code}</>)}<div className="grid"><p className="text-sm text-soft">{t('in.new')}</p>{link('enrol', 'in.enrol')}{link('recover', 'in.recover')}</div></>
      : mode === 'enrol' ? <>{factor ? form('en.title', 'en.finish', async () => setKeys(await post('enrol', { invite: v.invite, code: v.code })), <><div className="grid gap-4 pointer-coarse:hidden"><p>{t('en.scan')}</p><div className="aspect-square w-56 justify-self-center overflow-hidden rounded-md border border-line"><Suspense><Qr text={factor.uri} label={t('en.qr')} /></Suspense></div></div>
        <p className="hidden pointer-coarse:block">{t('en.tap')}</p><Button asChild look="plain" className="justify-self-start"><a href={factor.uri}>{t('en.app')}</a></Button><Facts items={[[t('in.handle'), factor.handle]]} /><Keep label={t('en.byhand')} value={factor.secret} /><p>{t('en.then')}</p>{code}</>) : form('en.title', 'next', async () => setFactor(await post('enrol', { invite: v.invite })), <Field label={t('en.invite')}><Input required {...f('invite')} /></Field>)}{link('in', 'back')}</>
      : <>{form('re.title', 're.go', async () => { const r = await post('recover', { handle: v.handle, recovery: v.recovery }); set({ invite: r.invite }); setFactor(null); swap('enrol') }, <><p>{t('re.body')}</p><Field label={t('in.handle')}><Input autoCapitalize="none" required {...f('handle')} /></Field><Field label={t('en.recovery')}><Input required {...f('recovery')} /></Field></>)}{link('in', 'back')}</>}
  </Frame>
}
