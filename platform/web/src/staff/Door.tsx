// Sign in, first enrolment and recovery.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { post } from '../lib/api.ts'
import type { Row } from '../lib/api.ts'
import { t, useLang } from '../lib/lang.ts'
import { Button, Facts, Field, Input, Notice, problem } from '../ui/index.tsx'
import { LangPicker } from './shell.tsx'

type Mode = 'in' | 'enrol' | 'recover'
export function Door({ onIn }: { onIn: () => void }) {
  useLang(); const [mode, setMode] = useState<Mode>(location.hash.startsWith('#invite=') ? 'enrol' : 'in'), [v, set] = useState<Row>(() => ({ invite: location.hash.startsWith('#invite=') ? location.hash.slice(8) : '' })), [busy, setBusy] = useState(false), [error, setError] = useState(''), [factor, setFactor] = useState<Row | null>(null), [keys, setKeys] = useState<Row | null>(null)
  const f = (k: string) => ({ value: v[k] ?? '', onChange: (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value.trim() }) }), swap = (m: Mode) => { setMode(m); setError('') }
  const send = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work() } catch (e) { setError(problem(e as any)) } setBusy(false) }
  const form = (title: string, go: string, work: () => Promise<void>, body: ReactNode) => <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send(work) }}><h1 className="font-display text-4xl leading-tight text-wine">{t(title)}</h1>{body}{error && <Notice tone="bad">{error}</Notice>}<Button type="submit" size="wide" busy={busy}>{t(go)}</Button></form>
  const code = <Field label={t('in.code')}><Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required {...f('code')} /></Field>
  const link = (m: Mode, k: string) => <Button look="quiet" className="justify-self-start px-0" onClick={() => swap(m)}>{t(k)}</Button>
  return <main id="main" className="mx-auto grid min-h-dvh max-w-md content-center gap-6 p-6">
    <div className="flex items-center justify-between"><img src="/assets/mark.svg" alt="Rona" className="size-12" /><LangPicker /></div>
    {keys ? <div className="grid gap-4"><h1 className="font-display text-4xl text-wine">{t('en.title')}</h1><Notice tone="warn">{t('en.keep')}</Notice><Facts items={[[t('in.handle'), keys.handle], [t('in.key'), <code className="break-all">{keys.key}</code>], [t('en.recovery'), <code className="break-all">{keys.recovery}</code>]]} /><Button onClick={() => { set({ handle: keys.handle }); setKeys(null); setFactor(null); history.replaceState(null, '', '/staff'); swap('in') }}>{t('en.done')}</Button></div>
      : mode === 'in' ? <>{form('in.title', 'in.go', async () => { await post('login', { handle: v.handle, key: v.key, code: v.code }); onIn() }, <><Field label={t('in.handle')}><Input autoComplete="username" autoCapitalize="none" required {...f('handle')} /></Field><Field label={t('in.key')} hint={t('in.key.hint')}><Input type="password" autoComplete="current-password" required {...f('key')} /></Field>{code}</>)}<div className="grid"><p className="text-sm text-soft">{t('in.new')}</p>{link('enrol', 'in.enrol')}{link('recover', 'in.recover')}</div></>
      : mode === 'enrol' ? <>{factor ? form('en.title', 'en.finish', async () => setKeys(await post('enrol', { invite: v.invite, code: v.code })), <><p>{t('en.scan')}</p><Facts items={[[t('in.handle'), factor.handle], [t('en.secret'), <code className="break-all">{factor.secret}</code>]]} /><Button asChild look="plain" className="justify-self-start"><a href={factor.uri}>{t('en.app')}</a></Button><p>{t('en.then')}</p>{code}</>) : form('en.title', 'next', async () => setFactor(await post('enrol', { invite: v.invite })), <Field label={t('en.invite')}><Input required {...f('invite')} /></Field>)}{link('in', 'back')}</>
      : <>{form('re.title', 're.go', async () => { const r = await post('recover', { handle: v.handle, recovery: v.recovery }); set({ invite: r.invite }); setFactor(null); swap('enrol') }, <><p>{t('re.body')}</p><Field label={t('in.handle')}><Input autoCapitalize="none" required {...f('handle')} /></Field><Field label={t('en.recovery')}><Input required {...f('recovery')} /></Field></>)}{link('in', 'back')}</>}
  </main>
}
