// Goods that nobody has counted for a while, and how exact each place's counts were.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { Dyed, To, skuName } from '../parts/index.tsx'

const part = (n: number, all: number) => all ? percent(Math.round(n / all * 100) * 100) : '–'
export function Uncounted() {
  const [days, set] = useKept('days', '60'), d = useView('uncounted', { days })
  return <><p className="max-w-prose text-sm text-soft">{t('nc.what')}</p><Field label={t('nc.days')} className="max-w-xs"><Select value={days} onChange={e => set(e.target.value)}>{[30, 60, 90].map(n => <option key={n} value={n}>{t('ro.days', { n })}</option>)}</Select></Field>
    <Ready of={d} empty={x => !x.places.length && t('nc.empty')}>{x => <><Section title={t('nc.places')}><Table caption={t('nc.places')} rows={x.places as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => r.name }, { at: 'side', head: t('nc.late'), num: true, cell: r => <b>{num(r.late)}</b> }, { at: 'fact', head: t('nc.done'), num: true, cell: r => t('nc.of', { n: num(r.done), all: num(r.lots) }) },
      { at: 'fact', head: t('nc.exact'), num: true, cell: r => part(r.exact, r.counts) }, { at: 'fact', head: t('nc.short'), num: true, cell: r => num(r.short) }, { at: 'fact', head: t('nc.over'), num: true, cell: r => num(r.over) }]} /></Section>
      <Section title={t('nc.list')}>{x.items.length ? <Table caption={t('nc.list')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{skuName(r)} · {r.code}</To></Dyed> }, { at: 'note', head: t('f.location'), cell: r => r.store }, { at: 'side', head: t('nc.last'), cell: r => r.counted ? date(r.counted) : t('nc.never') }, { at: 'fact', head: t('nc.came'), cell: r => date(r.came) }]} /> : <Notice tone="good">{t('nc.none')}</Notice>}
        {x.late > x.items.length && <p className="text-sm text-soft">{t('nc.more', { n: num(x.late - x.items.length) })}</p>}</Section></>}</Ready></>
}
