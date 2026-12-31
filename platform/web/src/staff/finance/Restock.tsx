// What it would cost to buy what the reorder list asks for, and what stays in the bank after that.
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Badge, Button, Facts, Field, Notice, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { To, skuName } from '../parts/index.tsx'
import { useMe } from '../me.ts'

/** Read only when somebody asks for it. `left` is what the bank holds after the bills and ordered goods of the weeks ahead, `usual` after the running costs too. */
export function Restock({ left, usual }: { left: number; usual: number }) {
  const [open, set] = useState(false), me = useMe()
  return <Section title={t('rb.title')} action={open && me.can.includes('po.save') ? <To href="/staff/transfers?part=reorder">{t('rb.list')}</To> : undefined}><p className="max-w-prose text-sm text-soft">{t('rb.what')}</p>{open ? <List left={left} usual={usual} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('rb.show')}</Button>}</Section>
}
function List({ left, usual }: { left: number; usual: number }) {
  const [lead, set] = useKept('lead', '21'), d = useView('restock', { lead })
  return <><Field label={t('rb.lead')} className="max-w-xs"><Select value={lead} onChange={e => set(e.target.value)}>{[7, 14, 21, 30, 45, 60, 90].map(n => <option key={n} value={n}>{t('rb.days', { n })}</option>)}</Select></Field>
    <Ready of={d} empty={x => !x.items.length && t('rb.none')}>{x => { const cash = (n: number) => money(n, x.currency), one = (n: number) => <b className={'whitespace-nowrap' + (n < 0 ? ' text-bad' : '')}>{cash(n)}</b>
      return <>{usual - x.amount < 0 && <Notice tone="warn">{t('rb.short', { n: cash(x.amount - usual) })}</Notice>}
        <Facts items={[[t('rb.amount'), one(x.amount)], [t('rb.left'), one(left - x.amount)], ...(usual !== left ? [[t('rb.usual'), one(usual - x.amount)] as [string, ReactNode]] : [])]} />
        {x.suppliers.length > 1 && <Table caption={t('rb.suppliers')} rows={x.suppliers as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('ow.supplier'), cell: r => r.name ?? t('rb.nobody') }, { at: 'side', head: t('rb.cost'), num: true, cell: r => <b>{cash(r.amount)}</b> }, { at: 'fact', head: t('rb.products'), num: true, cell: r => num(r.products) }, { at: 'fact', head: t('sv.units'), num: true, cell: r => num(r.units) }]} />}
        {x.unknown.products > 0 && <Notice>{t('rb.unknown', { n: num(x.unknown.products) })}</Notice>}
        <Table caption={t('rb.items')} rows={x.items as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.sku'), cell: r => <><To href={'/staff/variants/' + r.id}>{skuName(r)}</To>{r.supplier_name && <span className="block text-sm font-normal text-soft">{r.supplier_name}</span>}</> },
          { at: 'side', head: t('rb.cost'), num: true, cell: r => r.how === 'buy' ? <b>{cash(r.amount)}</b> : <Badge>{t(r.how === 'lent' ? 'rb.lent' : 'rb.new')}</Badge> }, { at: 'fact', head: t('rb.buy'), num: true, cell: r => num(r.units) }, { at: 'fact', head: t('f.unit_cost'), num: true, cell: r => r.cost === null ? '–' : cash(r.cost) }]} />
        {x.over > 0 && <p className="text-sm text-soft">{t('lc.over', { n: num(x.over) })}</p>}</> }}</Ready></>
}
