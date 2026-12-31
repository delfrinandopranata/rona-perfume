// Try a price change before anyone makes it. Nothing is saved.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dayAt, money, num, percent, scale } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Badge, Button, Field, Input, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { csv, download } from '../office/parts.tsx'
import { To, channel, skuName } from '../parts/index.tsx'

const LOW = -50, HIGH = 100, signed = (n: number) => (n > 0 ? '+' : '') + num(n) + '%'
export function TryPrice() {
  const [typed, type] = useState(''), [at, set] = useState<number | null>(null), n = Number(typed.trim().replace(/^\u2212/, '-').replace(/%$/, '')), good = typed.trim() !== '' && Number.isInteger(n) && n !== 0 && n >= LOW && n <= HIGH, pick = (x: number) => { type(String(x)); set(x) }
  return <Section title={t('tp.title')}><p className="max-w-prose text-sm text-soft">{t('tp.what')} {t('tp.percent.hint')}</p>
    <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (good) set(n) }}><Field label={t('tp.percent')} error={typed.trim() && typed.trim() !== '-' && !good ? t('tp.percent.bad', { low: LOW, high: HIGH }) : undefined} className="w-full sm:w-64"><Input autoComplete="off" value={typed} onChange={e => type(e.target.value)} /></Field>
      <Button type="submit" look="plain" need={[!good && t('tp.percent')]}>{t('tp.go')}</Button><span className="flex flex-wrap gap-1">{[-10, -5, 5, 10].map(x => <Button key={x} look="quiet" className="px-2" aria-pressed={at === x} onClick={() => pick(x)}>{signed(x)}</Button>)}</span></form>
    {at !== null && <Result key={at} at={at} close={() => { set(null); type('') }} />}</Section>
}
function Result({ at, close }: { at: number; close: () => void }) {
  const me = useMe(), d = useView('leaves.try', { percent: String(at) })
  return <Ready of={d} empty={x => !x.prices && t('lv.none')}>{x => { const cash = (n: number | null) => n === null ? '–' : money(n, x.currency), share = (bp: number) => percent(Math.round(bp / 100) * 100), rows = x.items as Row[], unit = scale(x.currency)
    const where = (r: Row) => [r.channel === '*' ? '' : channel(r.channel), r.place ?? ''].filter(Boolean).join(' · ') || t('everywhere')
    const sales = (r: Row) => r.same ? t('tp.same') : r.room === null ? '–' : r.room < 0 ? t('tp.fall', { n: percent(-r.room) }) : r.room > 0 ? t('tp.rise', { n: percent(r.room) }) : t('tp.even')
    const file = () => download(`rona-price-try-${me.market}-${dayAt()}.csv`, csv(rows.map(r => ({ [t('f.code')]: r.code, [t('lv.product')]: skuName(r), [t('tp.where')]: where(r), [t('tp.now')]: r.was / unit, [t('tp.new')]: r.pays / unit, [t('tp.before')]: r.before === null ? '' : r.before / unit, [t('lv.left')]: r.left === null ? '' : r.left / unit, [t('tp.sales')]: sales(r), [t('pt.currency')]: x.currency }))))
    return <div className="grid gap-4"><p role="status" className="font-bold">{t('tp.shown', { n: signed(x.percent) })}</p>
      {x.loses > 0 && <Notice tone="bad">{t('tp.loses', { n: num(x.loses) })}</Notice>}{x.already > 0 && <Notice tone="warn">{t('tp.already', { n: num(x.already) })}</Notice>}
      <Table caption={t('tp.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('lv.product'), cell: r => <><To href={'/staff/variants/' + r.sku}>{skuName(r)}</To><span className="block text-sm font-normal text-soft">{where(r)}</span></> },
        { at: 'side', head: t('tp.new'), num: true, cell: r => <><b>{cash(r.pays)}</b><span className="block text-sm font-normal whitespace-nowrap text-soft">{t('tp.from', { n: cash(r.was) })}</span></> },
        { at: 'fact', head: t('lv.left'), num: true, cell: r => r.why ? <Badge tone="warn">{t('lv.why.' + r.why)}</Badge> : <><span className={r.left <= 0 ? 'font-bold text-bad' : ''}>{cash(r.left)}</span>{r.fees && <span className="block text-sm text-soft">{t('lv.fees')}</span>}</> }, { at: 'fact', head: t('tp.before'), num: true, cell: r => cash(r.before) }, { at: 'fact', head: t('lv.share'), num: true, cell: r => r.share === null ? '–' : share(r.share) }, { at: 'fact', head: t('tp.sales'), cell: sales }]} />
      {x.over > 0 && <p className="text-sm text-soft">{t('lv.over', { n: num(x.over) })}</p>}<p className="max-w-prose text-sm text-soft">{t('tp.note', { step: cash(x.step) })}</p>
      <div className="flex flex-wrap gap-2"><Button look="plain" size="sm" onClick={file}>{t('of.export')}</Button><Button look="quiet" size="sm" onClick={close}>{t('close')}</Button></div></div> }}</Ready>
}
