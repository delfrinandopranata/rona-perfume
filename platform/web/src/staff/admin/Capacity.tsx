// Pressure on the free daily limits, and the switch that stops sales before they run out.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import Archive from './Archive.tsx'
import { Act, Focus, Limited, Meter, one, text } from '../office/parts.tsx'

const parts = ['requests', 'rows_read', 'rows_written', 'db_bytes'], size = (k: string, n: number) => k === 'db_bytes' ? num(Math.round(n / 1048576)) + ' MB' : num(n)
export default function Capacity() {
  useLang(); const me = useMe(), d = useView('capacity', {}, 60), boss = holds(me, ['owner', 'admin'], true)
  return <Page title={t('nav.capacity')} lead={t('cp.lead')}><Ready of={d}>{c => { const today = (c.days as Row[]).find(x => x.day === c.today) ?? {}, mode = c.mode === 'AUTO' ? c.measured : c.mode, top = parts.map(k => ({ k, n: today[k] ?? 0, max: c.limits[k] })).sort((a, b) => b.n / b.max - a.n / a.max)[0], share = Math.floor(top.n / top.max * 100)
    return <>{mode !== 'NORMAL' && <Notice tone={mode === 'BLOCK' ? 'bad' : 'warn'} title={t('cp.mode.' + mode)}>{t('cp.mode.' + mode + '.what')} {t(c.mode === 'AUTO' ? 'cp.auto' : 'cp.forced')}</Notice>}
      <Focus label={t('cp.top')} value={(share || '<1') + '%'} hot={share >= 90} note={<>{t('cp.' + top.k)}: {t('cp.of', { n: size(top.k, top.n), max: size(top.k, top.max) })}. {mode === 'NORMAL' && t('cp.mode.NORMAL') + '.'}</>} action={<Act op="ops.mode" look={mode === 'BLOCK' ? 'primary' : 'plain'} size="md" label={t('cp.set')} lead={<><p>{t('cp.set.lead')}</p><Limited roles={['owner', 'admin']} what="auto" /></>} shapes={{ mode: boss ? one('AUTO', 'PRESERVE', 'BLOCK') : one('PRESERVE', 'BLOCK'), reason: text() }} after={d.reload} />} />
      <Section title={t('cp.today')}><ul className="grid gap-4 md:grid-cols-2">{parts.map(k => { const n = today[k] ?? 0, max = c.limits[k], label = t('cp.of', { n: size(k, n), max: size(k, max) }); return <li key={k} className="grid gap-1.5"><p className="flex justify-between gap-3 text-sm"><b>{t('cp.' + k)}</b><span className="tabular-nums">{label}</span></p><Meter value={n} max={max} label={t('cp.' + k) + ': ' + label} /></li> })}</ul><p className="text-sm text-soft">{t('cp.reset')}</p></Section>
      <Section title={t('cp.stop')} action={<Button look="plain" size="sm" className="no-print" onClick={() => print()}>{t('print')}</Button>}><p className="max-w-prose text-sm text-soft">{t('cp.stop.lead')}</p><ol className="grid max-w-prose list-decimal gap-2 pl-5">{[1, 2, 3, 4].map(n => <li key={n}>{t('offline.' + n)}</li>)}<li>{t('cp.stop.5')}</li><li>{t('cp.stop.6')}</li></ol></Section>
      <Section title={t('cp.fortnight')}>{c.days.length ? <Table caption={t('cp.fortnight')} rows={c.days as Row[]} id={r => r.day} cols={[{ at: 'lead', head: t('of.day'), cell: r => <>{date(r.day)}{parts.some(k => r[k] / c.limits[k] >= 0.75) && <> <Badge tone="warn">{t('cp.high')}</Badge></>}</> }, ...parts.map(k => ({ at: 'fact' as const, head: t('cp.' + k), num: true, cell: (r: Row) => size(k, r[k]) }))]} /> : <p className="text-soft">{t('none')}</p>}</Section>
      {holds(me, ['owner', 'admin', 'finance'], true) && <Archive />}</> }}</Ready></Page>
}
