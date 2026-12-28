// Practice shifts for each role. Scenes run in the browser. Only the finished tasks and one note are saved.
import { useRef, useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { lang, langs, pick, t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Dialog, Facts, Field, Notice, Outcome, Page, Ready, Section, State, Table, Textarea, cn } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { word } from '../office/parts.tsx'
import { scenes } from './scenes.ts'

const roles = ['cashier', 'adviser', 'warehouse', 'manager'] as const, titleOf = (id: string) => { const s = scenes.find(x => x.id === id); return s ? pick(s.title) : id }
export default function Practice() {
  useLang(); const me = useMe(), d = useView('docs', { kind: 'training', n: 500 }), people = useView('choices'), [role, setRole] = useState<string | null>(null), [on, open] = useState<Row | null>(null), name = (id: string) => id === me.staff ? me.name : ((people.data?.people ?? []) as Row[]).find(p => p.id === id)?.name ?? '–', boss = me.grants.some(g => ['manager', 'admin', 'owner'].includes(g.role))
  if (role) return <Shift key={role} role={role} leave={() => { setRole(null); d.reload() }} />
  return <Page title={t('nav.practice')} lead={t('pr.intro')}>
    <Section title={t('pr.pick')}><ul className="grid gap-3 sm:grid-cols-2">{roles.map(r => <li key={r} className="flex items-center justify-between gap-4 rounded-lg border border-line bg-surface p-4"><div><b>{word('role', r)}</b><p className="text-sm text-soft">{scenes.filter(s => s.role === r || s.role === 'all').map(s => pick(s.title)).join(' · ')}</p></div><Button look={me.grants.some(g => g.role === r) ? 'primary' : 'plain'} onClick={() => setRole(r)}>{t('pr.start')}</Button></li>)}</ul></Section>
    <Section title={t(boss ? 'pr.team' : 'pr.mine')}><Ready of={d} empty={x => !(x.items as Row[]).some(r => boss || r.data.staff === me.staff) && t('none.practice')}>{x => <Table caption={t('pr.team')} rows={(x.items as Row[]).filter(r => boss || r.data.staff === me.staff)} id={r => r.id} onOpen={open} cols={[{ head: t('f.staff'), cell: r => name(r.data.staff) }, { head: t('f.role'), cell: r => word('role', r.data.role) }, { head: t('pr.done'), cell: r => <Badge tone={r.data.completed.length >= r.data.tasks.length ? 'good' : 'warn'}>{r.data.completed.length}/{r.data.tasks.length}</Badge> }, { head: t('of.status'), cell: r => <State of={r.state} /> }, { head: t('rc.updated'), cell: r => dateTime(r.updated) }]} />}</Ready></Section>
    <Dialog side open={!!on} onClose={() => open(null)} title={on ? name(on.data.staff) : ''}>{on && <Facts items={[[t('f.role'), word('role', on.data.role)], [t('f.lang'), langs[on.data.lang as 0 | 1 | 2].name], [t('pr.done'), on.data.completed.map(titleOf).join(', ') || '–'], [t('pr.left'), on.data.tasks.filter((x: string) => !on.data.completed.includes(x)).map(titleOf).join(', ') || '–'], [t('pr.note'), on.data.escalated || '–']]} />}</Dialog></Page>
}
function Shift({ role, leave }: { role: string; leave: () => void }) {
  const me = useMe(), list = scenes.filter(s => s.role === role || s.role === 'all'), [at, setAt] = useState(0), [chosen, choose] = useState<number | null>(null), [done, setDone] = useState<string[]>([]), [note, setNote] = useState(''), [notes, setNotes] = useState<string[]>([]), save = useDo(), kept = useRef<Row | null>(null), s = list[at], pickNow = chosen === null ? null : s?.picks[chosen]
  const next = () => { const ok = [...done, s.id], all = s.note ? [...notes, note.trim()] : notes; setDone(ok); setNotes(all); choose(null); setNote(''); setAt(at + 1); if (at + 1 === list.length) finish(ok, all) }
  const finish = async (ok = done, all = notes) => { const r = kept.current ??= await save.run('doc.save', { kind: 'training', subject: '', data: { staff: me.staff, lang: lang(), role, tasks: list.map(x => x.id), completed: ok, ...(all.length ? { escalated: all.join(' / ').slice(0, 200) } : {}) } }); if (r?.id && ok.length === list.length) await save.run('doc.move', { id: r.id, rev: r.rev, to: 'closed', reason: 'practice complete' }) }
  return <Page title={t('pr.title', { role: word('role', role) })} lead={t('pr.safe')} action={<Button look="plain" onClick={async () => { if (done.length && done.length < list.length) await finish(); leave() }}>{t(at < list.length ? 'pr.leave' : 'back')}</Button>}>
    {s ? <section className="grid max-w-2xl gap-4" aria-live="polite"><p className="text-sm text-soft">{t('pr.step', { n: at + 1, of: list.length })}</p><h2 className="text-xl font-bold">{pick(s.title)}</h2><p>{pick(s.story)}</p>
      <div className="grid gap-2">{s.picks.map((p, i) => <button key={i} type="button" aria-pressed={chosen === i} onClick={() => choose(i)} className={cn('min-h-12 rounded-md border border-edge bg-surface px-4 py-3 text-left hover:bg-wash', chosen === i && (p.right ? 'border-2 border-good bg-good-wash' : 'border-2 border-bad bg-bad-wash'))}>{pick(p.text)}</button>)}</div>
      {pickNow && <Notice tone={pickNow.right ? 'good' : 'warn'} title={t(pickNow.right ? 'pr.right' : 'pr.wrong')}>{pick(pickNow.why)}</Notice>}
      {pickNow?.right && s.note && <Field label={pick(s.note)}><Textarea maxLength={200} value={note} onChange={e => setNote(e.target.value)} /></Field>}
      {pickNow?.right && <Button className="justify-self-start" disabled={!!s.note && note.trim().length < 10} onClick={next}>{t(at + 1 === list.length ? 'pr.finish' : 'next')}</Button>}</section>
      : <div className="grid max-w-2xl gap-4">{save.error ? <Notice tone="bad" action={<Button look="plain" size="sm" onClick={() => finish()}>{t('retry')}</Button>}>{t('pr.unsaved')}</Notice> : save.busy ? <p role="status">{t('loading')}</p> : <Outcome of={save} done={t('pr.finished')} />}<Section title={t('pr.first')}><ul className="grid list-disc gap-2 pl-5">{[1, 2, 3, 4, 5].map(n => <li key={n}>{t('pr.first.' + n)}</li>)}</ul></Section></div>}</Page>
}
