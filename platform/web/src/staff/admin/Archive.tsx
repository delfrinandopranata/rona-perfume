// Old records: what left for the second database, a dry run, and the switch.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Facts, Field, Input, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { monthName } from '../finance/accounts.ts'
import { Act, text, whole } from '../office/parts.tsx'

const mb = (n: number) => (n < 1e6 ? '<1' : num(Math.round(n / 1e6))) + ' MB'
export default function Archive() {
  useLang(); const d = useView('archive'), [typed, type] = useState('12'), [months, run] = useState(''), n = Math.trunc(+typed), fits = n >= 3 && n <= 120
  return <Section title={t('ar.title')}><p className="max-w-prose text-sm text-soft">{t('ar.lead')}</p><Ready of={d}>{x => <div className="grid gap-5">
    {x.stopped ? <Notice tone="bad" title={t('ar.stopped')}>{t('ar.stopped.what')}</Notice> : !x.connected && <Notice tone={x.moved.packs ? 'bad' : undefined}>{t(x.moved.packs ? 'ar.away' : 'ar.none')}</Notice>}
    <Facts items={[[t('of.status'), x.months ? t('ar.on', { n: x.months }) : t('ar.off')], [t('ar.moved'), num(x.moved.n)], ...(x.moved.at ? [[t('ar.last'), dateTime(x.moved.at)] as [string, string]] : [])]} />
    <div className="flex flex-wrap items-end gap-3"><Field label={t('f.months')} hint={t('ar.months.hint')} className="w-64 max-w-full"><Input type="number" inputMode="numeric" min={3} max={120} value={typed} onChange={e => type(e.target.value)} /></Field><Button look="plain" disabled={!fits} onClick={() => run(String(n))}>{t('ar.try')}</Button></div>
    {months && <Dry key={months} months={months} />}
    <div className="flex flex-wrap gap-2">{x.connected && <Act op="archive.on" size="md" label={t(x.stopped ? 'ar.again' : x.months ? 'ar.change' : 'ar.start')} lead={<p>{t('ar.start.lead')}</p>} shapes={{ months: whole(3, 120), reason: text(300) }} initial={{ months: x.months ?? (fits ? n : 12) }} after={d.reload} />}{x.months && <Act op="archive.off" size="md" label={t('ar.stop')} lead={<p>{t('ar.stop.lead')}</p>} shapes={{ reason: text(300) }} after={d.reload} />}</div>
  </div>}</Ready></Section>
}
function Dry({ months }: { months: string }) {
  useLang(); const d = useView('archive', { months })
  return <Ready of={d}>{({ plan: p }) => <div className="grid gap-3" role="status"><p>{p.rows.some((r: Row) => r.n) ? <><b>{t('ar.would', { month: monthName(p.before), size: mb(p.bytes) })}</b> {t('ar.nothing')}</> : <><b>{t('ar.empty')}</b></>}</p>
    {p.open_month && <Notice tone="warn">{t('ar.open.' + p.why, { month: monthName(p.open_month) })}</Notice>}
    <Table caption={t('ar.try')} rows={p.rows as Row[]} id={r => r.kind} cols={[{ head: t('ar.kind'), cell: r => t('ar.' + r.kind) }, { head: t('ar.go'), num: true, cell: r => num(r.n) }, { head: t('ar.stay'), num: true, cell: r => num(r.stays) }, { head: t('ar.room'), num: true, cell: r => mb(r.bytes) }]} /><p className="max-w-prose text-sm text-soft">{t('ar.stay.why')}</p></div>}</Ready>
}
