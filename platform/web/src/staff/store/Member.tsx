// The membership a sale counts for. The customer names an earlier order, and the cashier asks for the name before using it.
import { useState } from 'react'
import { ApiError, staff, useDo } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, problem } from '../../ui/index.tsx'

import { may, useMe } from '../me.ts'
import type { Row } from '../../lib/api.ts'

export interface Club { id: string; name: string; points: number }
/** For a sale that is already paid. */
export function JoinSale({ o, done }: { o: Row; done: () => void }) {
  const me = useMe(), [on, set] = useState(false), act = useDo(() => { set(false); done() })
  return o.joins && may(me, 'order.member', o.location) ? <><Button look="plain" onClick={() => set(true)}>{t('mb.title')}</Button><Dialog open={on} onClose={() => set(false)} title={t('mb.title')}><p className="text-sm">{t('mb.after')}</p>{act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<Member busy={act.busy} onPick={m => act.run('order.member', { order: o.id, customer: m.id })} /></Dialog></> : null
}
export function Member({ onPick, busy: sending }: { onPick: (m: Club) => void; busy?: boolean }) {
  useLang(); const [number, set] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<ApiError | null>(null), [found, setFound] = useState<Club | null>(null)
  const look = async () => { setBusy(true); setError(null); setFound(null); try { setFound(await staff.view('member', { number: number.trim() }) as unknown as Club) } catch (e) { setError(e instanceof ApiError ? e : new ApiError('UNAVAILABLE')) } setBusy(false) }
  return <div className="grid gap-4"><form className="grid gap-4" onSubmit={e => { e.preventDefault(); look() }}><p className="text-sm">{t('mb.what')}</p><Field label={t('mb.number')}><Input autoComplete="off" autoCapitalize="characters" maxLength={40} value={number} onChange={e => { set(e.target.value); setFound(null); setError(null) }} /></Field>{!found && <Button type="submit" busy={busy} need={[!number.trim() && t('mb.number')]}>{t('search')}</Button>}</form>
    <div role="status" className="empty:hidden">{found && <Notice tone="good" title={found.name || t('cu.noname')}>{t('mb.has', { n: num(found.points) })}. {t('mb.ask')}</Notice>}</div>{error && <Notice tone="bad">{problem(error)}</Notice>}
    {found && <Button busy={sending} onClick={() => onPick(found)}>{t('mb.use')}</Button>}</div>
}
