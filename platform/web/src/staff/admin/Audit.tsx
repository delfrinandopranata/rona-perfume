// Who did what, when and why. Private fields never reach this log.
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, hooks, staff, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { has, t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { inside } from '../../ui/form.tsx'
import { Button, Dialog, Facts, Field, Input, Notice, Page, Ready, Section, Select, Table, fieldName, problem } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { useMe } from '../me.ts'
import { channel } from '../parts/index.tsx'
import { Act, Away, csv, did, download, tell } from '../office/parts.tsx'

type Names = Record<string, { name: string | null; kind: string | null }>
const plain = (v: string, names: Names) => v.replace(/\b[a-z]{1,2}_[0-9a-f]{18}\b/g, x => called(x, names) ?? x)
/** What was entered is listed field by field. */
const lines = (d: Row, names: Names, currency: string) => Object.entries(d).flatMap(([k, v]) => k === 'input' && v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [[k, v] as [string, unknown]]).filter(([k]) => k !== 'id' && k !== 'reason').map(([k, v]): [string, ReactNode] => [fieldName(k), <span className="break-words">{tell(k, v, currency, x => plain(x, names))}</span>])
const read = (s: string): Row => { try { const j = JSON.parse(s); return j && typeof j === 'object' ? j : { detail: j } } catch { return { detail: s } } }
const who = (r: Row) => r.name ?? (['system', 'customer'].includes(r.person) ? t('au.by.' + r.person) : r.person)
/** What an entry is about, by the name people use. */
const called = (id: string, names: Names) => { const n = names[id]; return n ? [n.kind && (has('kind.' + n.kind) ? t('kind.' + n.kind) : n.kind.replaceAll('_', ' ')), n.name && (id.startsWith('cn_') ? channel(n.name) : n.name)].filter(Boolean).join(' · ') : id.startsWith('cu_') ? t('f.customer') : null }
const subject = (r: Row, names: Names) => called(r.object ?? '', names) ?? (!r.object || inside.test(r.object) ? '–' : plain(r.object, names))
/** A request for approval keeps the act it asks for as its reason. */
const because = (r: Row) => r.reason ? did(r.reason) : '–'
const none = { object: '', person: '', area: '', until: '', before: 0 }
const areas = ['sell', 'stock', 'products', 'channels', 'customers', 'finance', 'settings', 'records']
export default function Audit() {
  useLang(); const me = useMe(), [q, set] = useKept('find', none), [typed, type] = useState(q.object), d = useView('audit', { object: q.object, person: q.person, area: q.area, until: q.until, before: q.before || undefined }), narrow = (x: Partial<typeof none>) => set({ ...none, ...q, ...x, before: 0 }), more = [q.person, q.area, q.until].filter(Boolean).length, [on, open] = useState<Row | null>(null), names = (d.data?.names ?? {}) as Names, kept = useRef<Row[]>([]); if (d.data) kept.current = d.data.people
  return <Page title={t('nav.audit')} lead={t('au.lead')} action={<Act op="audit.seal" size="md" label={t('au.seal')} lead={<p>{t('au.seal.lead')}</p>} done={r => <span className="break-all">{t('au.seal.done', { code: r.digest })}</span>} after={d.reload} />}>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); narrow({ object: typed.trim() }) }}><Field label={t('au.object.hint')} className="min-w-0 flex-1 sm:max-w-md"><Input value={typed} onChange={e => type(e.target.value)} /></Field><Button type="submit" look="plain">{t('search')}</Button></form>
    <div className="grid grid-cols-2 gap-3 sm:max-w-3xl sm:grid-cols-3"><Field label={t('au.who')}><Select value={q.person} onChange={e => narrow({ person: e.target.value })}><option value="">{t('au.everyone')}</option>{((d.data?.people ?? kept.current) as Row[]).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}{!d.data?.own && ['system', 'customer'].map(x => <option key={x} value={x}>{t('au.by.' + x)}</option>)}</Select></Field>
      <Field label={t('au.area')}><Select value={q.area} onChange={e => narrow({ area: e.target.value })}><option value="">{t('all')}</option>{areas.map(a => <option key={a} value={a}>{t(a === 'records' ? 'nav.records' : 'group.' + a)}</option>)}</Select></Field>
      <Field label={t('au.until')}><Input type="date" value={q.until} onChange={e => narrow({ until: e.target.value })} /></Field></div>
    {(more > 0 || q.object) && <Button look="quiet" size="sm" className="justify-self-start px-0" onClick={() => { type(''); set(none) }}>{t('au.clear')}</Button>}
    <Ready of={d} empty={x => !x.items.length && !x.next && !x.older && t('none.match')}>{x => <><Away of={x} />{x.own && <Notice>{t('au.own')}</Notice>}<p className="text-sm text-soft">{(n => x.seal ? t('au.sealed', { at: dateTime(x.seal.at), n }) : t('au.unsealed', { n }))(x.unsealed > 1000 ? num(1000) + '+' : num(x.unsealed))}</p>{x.items.length > 0 && <Table caption={t('nav.audit')} rows={x.items as Row[]} id={r => String(r.seq)} onOpen={open} cols={[{ at: 'lead', head: t('au.action'), cell: r => did(r.op) }, { at: 'note', head: t('of.when'), cell: r => dateTime(r.at) }, { at: 'note', head: t('au.who'), cell: who }, { at: 'off', head: t('au.object'), cell: r => <span className="break-words">{subject(r, x.names)}</span> }, { at: 'fact', head: t('reason'), cell: r => because(r) }]} />}{x.looked && <p role="status" className="text-sm text-soft">{t('au.looked', { at: dateTime(x.looked) })}</p>}{x.older && <Notice>{t('au.archived')}</Notice>}
      <div className="flex gap-3">{q.before > 0 && <Button look="plain" onClick={() => set({ ...q, before: 0 })}>{t('au.newest')}</Button>}{x.next && <Button look="plain" onClick={() => set({ ...none, ...q, before: x.next })}>{t(x.looked ? 'au.further' : 'au.older')}</Button>}</div></>}</Ready>
    {me.grants.some(g => g.role === 'owner' || g.role === 'finance') && <Section title={t('au.export')}><p className="max-w-prose text-sm">{t('au.export.lead')}</p><Ready of={d}>{x => <Exports since={x.since} now={x.today.slice(0, 7)} market={me.market} />}</Ready></Section>}
    <Dialog side open={!!on} onClose={() => open(null)} title={on ? did(on.op) : ''}>{on && <><Facts items={[[t('of.when'), dateTime(on.at)], [t('au.who'), who(on)], [t('au.object'), <span className="wrap-anywhere">{subject(on, names)}</span>], ...(inside.test(on.object ?? '') ? [[t('au.code'), <span className="break-all">{on.object}</span>] as [string, ReactNode]] : []), [t('reason'), because(on)], ...(on.revision ? [[t('f.revision'), on.revision] as [string, string]] : []), ...(on.correlation ? [[t('au.request'), <button type="button" className="min-h-11 break-all text-left text-wine underline underline-offset-4" onClick={() => { type(on.correlation); set({ ...none, object: on.correlation }); open(null) }}>{on.correlation}</button>] as [string, ReactNode]] : [])]} />{(l => l.length > 0 && <Section title={t('of.lines')}><Facts items={l} /></Section>)(lines(read(on.detail), names, me.currency))}<Button look="plain" className="justify-self-start" onClick={() => { type(/^(or|lt|sk|po)_/.test(on.object) && names[on.object]?.name || on.object); set({ ...none, object: on.object }); open(null) }}>{t('au.only')}</Button></>}</Dialog></Page>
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
