// Who did what, when and why. Private fields never reach this log.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, hooks, staff, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Facts, Field, Input, Notice, Page, Ready, Section, Table, fieldName, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Away, csv, download, did } from '../office/parts.tsx'

const flat = (v: unknown): string => v == null || v === '' ? '–' : typeof v === 'object' ? JSON.stringify(v) : String(v), read = (s: string): Row => { try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : { detail: j } } catch { return { detail: s } } }
const who = (r: Row) => r.name ?? (['system', 'customer'].includes(r.person) ? t('au.by.' + r.person) : r.person)
export default function Audit() {
  useLang(); const me = useMe(), [typed, type] = useState(''), [q, set] = useState<{ object: string; before: number }>({ object: '', before: 0 }), d = useView('audit', { object: q.object, before: q.before || undefined }), [on, open] = useState<Row | null>(null)
  return <Page title={t('nav.audit')} lead={t('au.lead')} action={<Act op="audit.seal" size="md" label={t('au.seal')} lead={<p>{t('au.seal.lead')}</p>} done={r => <span className="break-all">{t('au.seal.done', { code: r.digest })}</span>} after={d.reload} />}>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); set({ object: typed.trim(), before: 0 }) }}><Field label={t('au.object.hint')} className="w-72 max-w-full"><Input value={typed} onChange={e => type(e.target.value)} /></Field><Button type="submit" look="plain">{t('search')}</Button></form>
    <Ready of={d} empty={x => !x.items.length && t('none')}>{x => <><Away of={x} />{x.own && <Notice>{t('au.own')}</Notice>}<p className="text-sm text-soft">{(n => x.seal ? t('au.sealed', { at: dateTime(x.seal.at), n }) : t('au.unsealed', { n }))(x.unsealed > 1000 ? num(1000) + '+' : num(x.unsealed))}</p><Table caption={t('nav.audit')} rows={x.items as Row[]} id={r => String(r.seq)} onOpen={open} cols={[{ head: t('au.action'), cell: r => did(r.op) }, { head: t('of.when'), cell: r => dateTime(r.at) }, { head: t('au.who'), cell: who }, { head: t('au.object'), cell: r => <span className="break-all">{r.object}</span> }, { head: t('reason'), cell: r => r.reason || '–' }]} />
      <div className="flex gap-3">{q.before > 0 && <Button look="plain" onClick={() => set({ ...q, before: 0 })}>{t('au.newest')}</Button>}{x.items.length === 60 && <Button look="plain" onClick={() => set({ ...q, before: x.items.at(-1).seq })}>{t('au.older')}</Button>}</div></>}</Ready>
    {me.grants.some(g => g.role === 'owner' || g.role === 'finance') && <Section title={t('au.export')}><p className="max-w-prose text-sm">{t('au.export.lead')}</p><div className="flex flex-wrap gap-2"><Export table="orders" name={me.market} /><Export table="journal" name={me.market} /></div></Section>}
    <Dialog side open={!!on} onClose={() => open(null)} title={on ? did(on.op) : ''}>{on && <><Facts items={[[t('of.when'), dateTime(on.at)], [t('au.who'), who(on)], [t('au.object'), <span className="break-all">{on.object}</span>], [t('reason'), on.reason || '–'], ...(on.revision ? [[t('f.revision'), on.revision] as [string, string]] : []), ...(on.correlation ? [[t('au.request'), <button type="button" className="min-h-11 break-all text-left text-wine underline underline-offset-4" onClick={() => { type(on.correlation); set({ object: on.correlation, before: 0 }); open(null) }}>{on.correlation}</button>] as [string, ReactNode]] : [])]} /><Section title={t('of.lines')}><Facts items={Object.entries(read(on.detail)).map(([k, v]) => [fieldName(k), <span className="break-all">{flat(v)}</span>])} /></Section><Button look="plain" className="justify-self-start" onClick={() => { type(on.object); set({ object: on.object, before: 0 }); open(null) }}>{t('au.only')}</Button></>}</Dialog></Page>
}
function Export({ table, name }: { table: 'orders' | 'journal'; name: string }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [from, setFrom] = useState('')
  const load = async () => { try { return await staff.view('export', { table }) } catch (e) { if (e instanceof ApiError && e.code === 'STEP_UP' && await hooks.stepUp()) return staff.view('export', { table }); throw e } }
  return <div className="grid gap-2"><Button look="plain" busy={busy} onClick={async () => { setBusy(true); setError(''); try { const r = await load(); setFrom(r.archived ? date(r.archived) : ''); download(`rona-${name}-${table}-${new Date().toISOString().slice(0, 10)}.csv`, csv(r.rows)) } catch (e) { setError(problem(e instanceof ApiError ? e : new ApiError('UNAVAILABLE'))) } setBusy(false) }}>{t('au.export.' + table)}</Button>{from && <Notice>{t('au.export.from', { day: from })}</Notice>}{error && <Notice tone="bad">{error}</Notice>}</div>
}
