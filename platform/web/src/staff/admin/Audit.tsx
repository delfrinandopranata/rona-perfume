// Who did what, when and why. Private fields never reach this log.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, hooks, staff, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { inside, show } from '../../ui/form.tsx'
import { Button, Dialog, Facts, Field, Input, Notice, Page, Ready, Section, Select, Table, fieldName, problem } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { useMe } from '../me.ts'
import { channel } from '../parts/index.tsx'
import { Act, Away, csv, download, did } from '../office/parts.tsx'

type Names = Record<string, { name: string | null; kind: string | null }>
/** Names in place of internal numbers, however deep they sit. */
const plain = (v: unknown, names: Names): unknown => typeof v === 'string' ? v.replace(/\b[a-z]{1,2}_[0-9a-f]{18}\b/g, x => called(x, names) ?? x) : Array.isArray(v) ? v.map(x => plain(x, names)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x, names)])) : v
/** What was entered is listed field by field. */
const lines = (d: Row, names: Names, currency: string) => Object.entries(d).flatMap(([k, v]) => k === 'input' && v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [[k, v] as [string, unknown]]).map(([k, v]): [string, ReactNode] => [fieldName(k), <span className="break-words">{show(k, plain(v, names), {}, currency)}</span>])
const read = (s: string): Row => { try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : { detail: j } } catch { return { detail: s } } }
const who = (r: Row) => r.name ?? (['system', 'customer'].includes(r.person) ? t('au.by.' + r.person) : r.person)
/** What an entry is about, by the name people use. */
const called = (id: string, names: Names) => { const n = names[id]; return n ? [n.kind && (has('kind.' + n.kind) ? t('kind.' + n.kind) : n.kind.replaceAll('_', ' ')), n.name && (id.startsWith('cn_') ? channel(n.name) : n.name)].filter(Boolean).join(' · ') : id.startsWith('cu_') ? t('f.customer') : null }
const subject = (r: Row, names: Names) => called(r.object ?? '', names) ?? (!r.object || inside.test(r.object) ? '–' : plain(r.object, names) as string)
export default function Audit() {
  useLang(); const me = useMe(), [typed, type] = useState(''), [q, set] = useState<{ object: string; before: number }>({ object: '', before: 0 }), d = useView('audit', { object: q.object, before: q.before || undefined }), [on, open] = useState<Row | null>(null), names = (d.data?.names ?? {}) as Names
  return <Page title={t('nav.audit')} lead={t('au.lead')} action={<Act op="audit.seal" size="md" label={t('au.seal')} lead={<p>{t('au.seal.lead')}</p>} done={r => <span className="break-all">{t('au.seal.done', { code: r.digest })}</span>} after={d.reload} />}>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); set({ object: typed.trim(), before: 0 }) }}><Field label={t('au.object.hint')} className="w-72 max-w-full"><Input value={typed} onChange={e => type(e.target.value)} /></Field><Button type="submit" look="plain">{t('search')}</Button></form>
    <Ready of={d} empty={x => !x.items.length && t('none')}>{x => <><Away of={x} />{x.own && <Notice>{t('au.own')}</Notice>}<p className="text-sm text-soft">{(n => x.seal ? t('au.sealed', { at: dateTime(x.seal.at), n }) : t('au.unsealed', { n }))(x.unsealed > 1000 ? num(1000) + '+' : num(x.unsealed))}</p><Table caption={t('nav.audit')} rows={x.items as Row[]} id={r => String(r.seq)} onOpen={open} cols={[{ at: 'lead', head: t('au.action'), cell: r => did(r.op) }, { at: 'note', head: t('of.when'), cell: r => dateTime(r.at) }, { at: 'note', head: t('au.who'), cell: who }, { at: 'off', head: t('au.object'), cell: r => <span className="break-words">{subject(r, x.names)}</span> }, { at: 'fact', head: t('reason'), cell: r => r.reason || '–' }]} />
      <div className="flex gap-3">{q.before > 0 && <Button look="plain" onClick={() => set({ ...q, before: 0 })}>{t('au.newest')}</Button>}{x.items.length === 60 && <Button look="plain" onClick={() => set({ ...q, before: x.items.at(-1).seq })}>{t('au.older')}</Button>}</div></>}</Ready>
    {me.grants.some(g => g.role === 'owner' || g.role === 'finance') && <Section title={t('au.export')}><p className="max-w-prose text-sm">{t('au.export.lead')}</p><Ready of={d}>{x => <Exports since={x.since} now={x.today.slice(0, 7)} market={me.market} />}</Ready></Section>}
    <Dialog side open={!!on} onClose={() => open(null)} title={on ? did(on.op) : ''}>{on && <><Facts items={[[t('of.when'), dateTime(on.at)], [t('au.who'), who(on)], [t('au.object'), subject(on, names)], ...(inside.test(on.object ?? '') ? [[t('au.code'), <span className="break-all">{on.object}</span>] as [string, ReactNode]] : []), [t('reason'), on.reason || '–'], ...(on.revision ? [[t('f.revision'), on.revision] as [string, string]] : []), ...(on.correlation ? [[t('au.request'), <button type="button" className="min-h-11 break-all text-left text-wine underline underline-offset-4" onClick={() => { type(on.correlation); set({ object: on.correlation, before: 0 }); open(null) }}>{on.correlation}</button>] as [string, ReactNode]] : [])]} /><Section title={t('of.lines')}><Facts items={lines(read(on.detail), names, me.currency)} /></Section><Button look="plain" className="justify-self-start" onClick={() => { type(/^(or|lt|sk|po)_/.test(on.object) && names[on.object]?.name || on.object); set({ object: on.object, before: 0 }); open(null) }}>{t('au.only')}</Button></>}</Dialog></Page>
}
function Exports({ since, now, market }: { since: string | null; now: string; market: string }) {
  const months: string[] = []; for (let m = now; m >= (since ?? now) && months.length < 240; m = back(m)) months.push(m)
  const [month, pick] = useState(now), [busy, setBusy] = useState(''), [error, setError] = useState(''), [away, setAway] = useState(false)
  // Large months come in pages. The file is saved only once every page is here.
  const page = async (p: Record<string, string>) => { try { return await staff.view('export', p) } catch (e) { if (e instanceof ApiError && e.code === 'STEP_UP' && await hooks.stepUp()) return staff.view('export', p); throw e } }
  const load = async (table: 'orders' | 'journal') => {
    setBusy(table); setError(''); setAway(false)
    try {
      const rows: Row[] = []; let after = '', gone = false, again = 0
      do {
        // Records that moved to the archive meanwhile make the pages so far incomplete, so it begins again by itself, a few times.
        const r = await page({ table, month, ...(after.trim() ? { after } : {}) }).catch(e => { if (e instanceof ApiError && e.code === 'EXPORT_MOVED' && again++ < 3) return null; throw e })
        if (!r) { rows.length = 0; after = ' '; gone = false } else { rows.push(...r.rows); after = r.next ?? ''; gone ||= !!r.away }
      } while (after)
      rows.sort((a, b) => a.day < b.day ? -1 : +(a.day > b.day)); setAway(gone); if (rows.length) download(`rona-${market}-${table}-${month}.csv`, csv(rows)); else setError(t('au.export.empty'))
    } catch (e) { setError(problem(e instanceof ApiError ? e : new ApiError('UNAVAILABLE'))) }
    setBusy('')
  }
  return <div className="grid gap-3"><div className="flex flex-wrap items-end gap-3"><Field label={t('au.export.month')} className="w-56 max-w-full"><Select value={month} onChange={e => pick(e.target.value)}>{months.map(m => <option key={m} value={m}>{monthName(m)}</option>)}</Select></Field>{(['orders', 'journal'] as const).map(x => <Button key={x} look="plain" busy={busy === x} disabled={!!busy && busy !== x} onClick={() => load(x)}>{t('au.export.' + x)}</Button>)}</div><Away of={{ away }} />{error && <Notice tone="bad">{error}</Notice>}</div>
}
const back = (m: string) => { const [y, n] = m.split('-').map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, '0')}` }
