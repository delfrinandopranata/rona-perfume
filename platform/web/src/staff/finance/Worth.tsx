// What the goods on hand cost, beside the stock account of the books. The two are kept apart, so a difference shows a mistake.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, homeZone, money, num, scale, volume, wall } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Badge, Button, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Cover } from './Cover.tsx'
import { Earns } from './Earns.tsx'
import { StockThen } from './StockThen.tsx'
import { Focus, Scent, csv, download, word } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'

const SHOWN = 20
export default function Worth() {
  useLang(); const me = useMe(), d = useView('worth')
  return <Page title={t('nav.worth')} lead={t('sv.lead')}><Ready of={d}>{x => { const cash = (n: number) => money(n, x.currency), lots = x.lots as Row[], off = x.total - x.books
    const group = (title: string, rows: Row[]) => <Section title={title}><Table caption={title} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => r.name }, { at: 'side', head: t('sv.value'), num: true, cell: r => <b>{cash(r.value)}</b> }, { head: t('sv.units'), num: true, cell: r => num(r.units) }, { head: t('sv.held'), num: true, cell: r => cash(r.held) }]} /></Section>
    const file = () => download(`rona-stock-${me.market}-${dayAt()}.csv`, csv(lots.map(l => ({ [t('f.location')]: l.place, [t('f.house')]: l.house, [t('f.sku')]: `${l.name} ${l.volume_ul ? volume(l.volume_ul) : word('kind', l.kind)}`, [t('f.lot')]: l.code, [t('f.ownership')]: word('ownership', l.ownership), [t('f.received')]: wall(l.received_at, homeZone()).slice(0, 10), [t('sv.units')]: l.units, [t('sv.held')]: l.held, [t('f.unit_cost')]: l.unit_cost / scale(x.currency), [t('sv.value')]: l.value / scale(x.currency), [t('pt.currency')]: x.currency }))))
    return <><Focus label={t('sv.total')} value={cash(x.total)} note={off === 0 ? t('sv.even') : undefined} facts={[{ label: t('sv.held'), value: cash(x.held), sub: t('sv.held.what') }, { label: t('sv.old'), value: cash(x.old) }, ...(x.theirs.units ? [{ label: t('sv.theirs'), value: cash(x.theirs.value) }] : []), ...(x.uninspected ? [{ label: t('sv.back'), value: cash(x.uninspected) }] : [])]} />
      {off !== 0 && <Notice tone="warn" action={<To href="/staff/books">{t('sv.books')}</To>}>{t('sv.off', { books: cash(x.books), n: cash(Math.abs(off)) })}</Notice>}
      {!lots.length ? <Notice>{t('sv.none')}</Notice> : <>{x.places.length > 0 && <div className="grid items-start gap-x-10 gap-y-5 xl:grid-cols-2">{group(t('sv.places'), x.places)}{group(t('sv.houses'), x.houses)}</div>}
        <Cover />
        <Earns />
        <Section title={t('sv.lots')} action={<Button look="plain" size="sm" onClick={file}>{t('of.export')}</Button>}><p className="text-sm text-soft">{x.more ? t('sv.more') : t('sv.lots.what', { n: num(Math.min(SHOWN, lots.length)), of: num(lots.length) })}</p><Table caption={t('sv.lots')} rows={lots.slice(0, SHOWN)} id={l => l.id + l.place} cols={[
          { at: 'lead', head: t('f.sku'), cell: l => <Scent field={l.field}>{l.name} {l.volume_ul ? volume(l.volume_ul) : word('kind', l.kind)}<span className="block text-sm font-normal"><To href={'/staff/lots/' + l.id}>{l.code}</To></span></Scent> }, { at: 'side', head: t('sv.value'), num: true, cell: l => <b>{cash(l.value)}</b> }, { head: t('f.location'), cell: l => l.place }, { head: t('sv.units'), num: true, cell: l => num(l.units) }, { head: t('f.unit_cost'), num: true, cell: l => cash(l.unit_cost) }, { head: t('f.received'), cell: l => date(l.received_at) }, { at: 'note', head: t('f.ownership'), cell: l => l.ownership === 'consignment' ? <Badge>{t('sv.supplier')}</Badge> : '' }]} /></Section></>}<StockThen /></> }}</Ready></Page>
}
