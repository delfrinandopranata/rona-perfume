// A settlement for the owner of goods on consignment, to print or send: what was sold, what it brought, our commission and what is paid.
import type { ReactNode } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Button, Facts, Notice, Page, Ready, Section, Table } from '../../ui/index.tsx'
import { Row2, To, skuName } from '../parts/index.tsx'

const Party = ({ head, name, lines = [] }: { head: string; name: string; lines?: string[] }) => <div><p className="text-sm text-soft">{head}</p><p className="font-bold">{name}</p>{lines.filter(Boolean).map(l => <p key={l} className="text-sm">{l}</p>)}</div>
export default function SettlementPaper() {
  useLang(); const q = new URLSearchParams(useUrl().split('?')[1] ?? ''), statement = q.get('statement'), d = useView('consign.paper', { supplier: q.get('supplier') ?? '', ...(statement ? { statement } : {}) }), back = <span className="no-print"><To href="/staff/partners?part=consignment">{t('cz.back')}</To></span>
  if (!d.data) return <Page title={t('cz.title')} lead={back}><Ready of={d}>{() => null}</Ready></Page>
  return <Ready of={d}>{x => { const cash = (n: number) => <span className="whitespace-nowrap">{money(n, x.currency)}</span>, shared = !!x.gross, returned = (x.items as Row[]).some(r => r.back)
    return <Page title={t('cz.title')} lead={x.ref ? t('cz.ref', { ref: x.ref, day: date(x.day) }) : t('cz.next', { day: date(Date.now()) })} action={<div className="no-print"><Row2>{back}<Button look="plain" onClick={() => print()}>{t('print')}</Button></Row2></div>}>
      <div className="grid gap-4 sm:grid-cols-2"><Party head={t('cz.for')} name={x.supplier} /><Party head={t('cz.from')} name={x.from.name} lines={[x.from.address, x.from.tax_id, x.from.phone]} /></div>
      <Section title={t('cz.sold')}>{!x.items.length ? <Notice>{t('pt.nothingowed')}</Notice> : <><Table whole caption={t('cz.sold')} rows={x.items as Row[]} id={r => r.lot + r.corrects} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{[r.sku_code, r.code].join(' · ')}</span>{r.corrects && <span className="block text-sm font-normal text-soft">{t('cz.fix', { day: date(r.corrects) })}</span>}</> }, { at: 'fact', head: t('pt.sold'), num: true, cell: r => num(r.sold) }, ...(returned ? [{ at: 'fact' as const, head: t('pt.returned'), num: true, cell: (r: Row) => num(r.back) }] : []),
        ...(shared ? [{ at: 'fact' as const, head: t('pt.gross'), num: true, cell: (r: Row) => cash(r.gross) }, { at: 'fact' as const, head: t('pt.commission'), num: true, cell: (r: Row) => cash(r.commission) }] : []), { at: 'side', head: t('f.amount'), num: true, cell: r => <b>{cash(r.amount)}</b> }]} />
        <Facts items={[[t('pt.sold'), num(x.sold)], ...(returned ? [[t('pt.returned'), num(x.back)] as [string, string]] : []), ...(shared ? [[t('pt.gross'), cash(x.gross)], [t('pt.commission'), cash(x.commission)]] as [string, ReactNode][] : []), [t(x.ref ? 'pt.paid' : 'cz.owed'), <b key="a">{cash(x.amount)}</b>], ...(x.since ? [[t('cz.since'), date(x.since)] as [string, string]] : [])]} /></>}</Section>
      <Section title={t('cz.here')}><p className="text-sm text-soft">{t('cz.here.what')}</p>{!x.here.length ? <p>{t('cz.none')}</p> : <Table whole caption={t('cz.here')} rows={x.here as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <>{skuName(r)}<span className="block text-sm font-normal text-soft">{r.code}</span></> }, { at: 'side', head: t('f.units'), num: true, cell: r => <b>{num(r.units)}</b> }]} />}</Section></Page> }}</Ready>
}
