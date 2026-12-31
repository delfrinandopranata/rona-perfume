// Inside a reported reaction: where the lot stands now, so that whoever judges it can stop the sale before they know the cause.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, State } from '../../ui/index.tsx'
import { To, skuName } from '../parts/index.tsx'

export function Reported({ r }: { r: Row }) {
  const d = useView('reaction', { id: r.id })
  return <Section title={t('rx.title')}><Ready of={d}>{x => { const lots = x.lots as Row[]
    return <>{!x.known ? <Notice tone="warn">{t('rx.unknown')}</Notice> : !lots.length && <Notice tone="warn">{t('rx.nolot', { code: x.code })}</Notice>}
      {x.others > 0 && <Notice tone="bad" title={t('rx.others', { n: num(x.others) })}>{t('rx.others.what', { n: num(x.open) })}</Notice>}
      {lots.map(l => { const on = l.units + l.sets > 0; return <div key={l.id} className="grid gap-2"><p className="flex flex-wrap items-center gap-2"><To href={'/staff/lots/' + l.id}>{skuName(l)} · {l.code}</To><State of={l.state} /></p>
        {on ? <Notice tone={r.state === 'closed' ? 'plain' : 'warn'} title={t('rx.sold', { n: num(l.units) }) + (l.sets ? ' ' + t('rx.sets', { n: num(l.sets) }) : '')}>{r.state !== 'closed' && t('rx.hold')}</Notice> : <p className="text-sm text-soft">{t('rx.off')}</p>}</div> })}</> }}</Ready></Section>
}
