// What buyers think of each perfume, the least liked first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { opens } from '../core/homes.ts'
import { useMe } from '../me.ts'
import { To } from '../parts/index.tsx'

export function Rated() {
  const d = useView('rated'), me = useMe(), link = opens(me, '/staff/fragrances')
  return <Ready of={d}>{x => x.items.length > 0 && <Section title={t('ra.title')}><p className="max-w-prose text-sm text-soft">{t('ra.what')}</p>
    <Table caption={t('ra.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => link ? <To href={'/staff/fragrances/' + r.id}>{r.name}</To> : r.name }, { at: 'side', head: t('ra.average'), num: true, cell: r => <b>{t('ra.of', { x: num(r.average) })}</b> },
      { at: 'fact', head: t('ra.n'), num: true, cell: r => num(r.n) }, { at: 'fact', head: t('ra.low'), num: true, cell: r => num(r.low) }, { at: 'fact', head: t('ra.open'), num: true, cell: r => r.open ? <Badge tone="warn">{num(r.open)}</Badge> : num(0) }, { at: 'fact', head: t('ra.public'), num: true, cell: r => r.public === null ? '–' : t('ra.of', { x: num(r.public) }) }, { at: 'fact', head: t('ra.waiting'), num: true, cell: r => r.waiting ? <Badge tone="warn">{num(r.waiting)}</Badge> : num(0) }, { at: 'fact', head: t('ra.refused'), num: true, cell: r => num(r.refused) }]} />
    {x.more && <Notice>{t('ra.more')}</Notice>}</Section>}</Ready>
}
