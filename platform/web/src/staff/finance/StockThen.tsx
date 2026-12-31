// The stock as it stood when a past month ended, beside the books, with a file for the accountant.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, scale, volume } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Focus, csv, download, word } from '../office/parts.tsx'
import { monthName } from './accounts.ts'

/** Read only when somebody asks for it, because it goes through every move since that month. */
export function StockThen() {
  const [open, set] = useState(false)
  return <Section title={t('sz.title')}><p className="max-w-prose text-sm text-soft">{t('sz.what')}</p>{open ? <Then /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('sz.show')}<span className="sr-only">: {t('sz.title')}</span></Button>}</Section>
}
function Then() {
  const me = useMe(), [ym, set] = useState(''), d = useView('stockthen', ym ? { ym } : {})
  const file = (x: Row) => download(`rona-stock-${me.market}-${x.ym}.csv`, csv((x.lots as Row[]).map(l => ({ [t('sz.month')]: x.ym, [t('f.location')]: l.place, [t('f.house')]: l.house, [t('f.sku')]: `${l.name} ${l.volume_ul ? volume(l.volume_ul) : word('kind', l.kind)}`, [t('f.lot')]: l.code, [t('f.ownership')]: word('ownership', l.ownership), [t('sv.units')]: l.units, [t('sv.held')]: l.held, [t('f.unit_cost')]: l.unit_cost / scale(x.currency), [t('sv.value')]: l.value / scale(x.currency), [t('pt.currency')]: x.currency }))))
  return <Ready of={d}>{x => { const cash = (n: number) => money(n, x.currency)
    return <><Field label={t('sz.month')} className="max-w-xs"><Select value={x.ym} onChange={e => set(e.target.value)}>{(x.months as string[]).map(m => <option key={m} value={m}>{monthName(m)}</option>)}</Select></Field>
      {x.away ? <Notice tone="warn">{t('sz.away')}</Notice> : !x.lots.length ? <Notice>{t('sz.none')}</Notice> : <><Focus label={t('sz.value')} value={cash(x.value)} note={x.off === 0 ? t('sz.even') : undefined} facts={[{ label: t('sz.books'), value: cash(x.books) }, ...(x.waiting ? [{ label: t('sz.waiting'), value: cash(x.waiting), sub: t('sz.waiting.what') }] : []), ...(x.theirs.units ? [{ label: t('sz.theirs'), value: cash(x.theirs.value) }] : [])]} />
        {x.off !== 0 && <Notice tone="warn">{t('sz.off', { n: cash(Math.abs(x.off)) })}</Notice>}
        {x.places.length > 0 && <Table caption={t('sz.title')} rows={x.places as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.location'), cell: r => r.name }, { at: 'side', head: t('sv.value'), num: true, cell: r => <b className="whitespace-nowrap">{cash(r.value)}</b> }, { at: 'fact', head: t('sv.units'), num: true, cell: r => num(r.units) }]} />}
        {x.more && <p className="text-sm text-soft">{t('sz.more', { n: num(x.lots.length) })}</p>}<Button look="plain" className="justify-self-start" onClick={() => file(x)}>{t('of.export')}<span className="sr-only">: {t('sz.title')}, {monthName(x.ym)}</span></Button></>}</> }}</Ready>
}
