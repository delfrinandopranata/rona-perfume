// Scents a store sells that nobody can smell there, with the bottle to open.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Ready, Section, Table } from '../../ui/index.tsx'
import { Act, Dyed, ref, volume, whole } from '../parts/index.tsx'

export function Untested({ done }: { done: () => void }) {
  const d = useView('untested'), again = () => { d.reload(); done() }
  return <Section title={t('ut.title')}><p className="max-w-prose text-sm text-soft">{t('ut.what')}</p><Ready of={d} empty={x => !x.items.length && t('ut.none')}>{x => <>
    <Table caption={t('ut.title')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name}</Dyed> }, { at: 'note', head: t('f.location'), cell: r => r.store }, { at: 'side', head: t('f.units'), num: true, cell: r => num(r.units) },
      { at: 'end', head: '', cell: r => <Act op="tester.open" size="sm" label={<>{t('ts.open')}<span className="sr-only">: {r.name} · {r.store}</span></>} title={`${r.name} · ${r.store}`} submit={t('ts.open')} shapes={{ lot: ref(), check_days: whole(7, false, 365) }} initial={{ lot: r.lots[0].id, check_days: 90 }} picks={{ lot: (r.lots as Row[]).map(l => ({ value: l.id, label: `${volume(l.volume_ul)} · ${l.code} (${num(l.units)})` })) }} fixed={{ location: r.location }} about={<>{t('ts.open.what')}{r.units === 1 && <b className="mt-2 block">{t('ut.last')}</b>}</>} done={again} /> }]} />
    {x.over > 0 && <p className="text-sm text-soft">{t('ut.over', { n: num(x.over) })}</p>}</>}</Ready></Section>
}
