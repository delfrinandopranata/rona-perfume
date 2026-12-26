// Every entry behind one balance, with a running total.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Page, Ready, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Away, csv, download } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'
import { accountName, entryHref, entryName, monthName, side } from './accounts.ts'

export default function Ledger({ params }: { params: Params }) {
  useLang(); const me = useMe(), d = useView('ledger', { account: params.account, ym: params.ym })
  return <Page title={accountName(params.account)} lead={<><Link href={'/staff/books?ym=' + params.ym} className="text-wine underline underline-offset-4">{t('nav.books')}</Link> · {monthName(params.ym)}</>} action={d.data?.items.length ? <Button look="plain" onClick={() => download(`${params.account.replace(/\W/g, '-')}-${params.ym}.csv`, csv((d.data!.items as Row[]).map(({ id: _, order: _o, lot: _l, about, ...r }) => ({ ...r, about: about ?? '', currency: me.currency }))))}>{t('of.export')}</Button> : undefined}><Ready of={d}>{x => {
    let run = x.opening; const rows = (x.items as Row[]).map((r): Row => ({ ...r, run: run += r.amount }))
    return <><Away of={x} /><p>{t('bk.opening')}: <b>{side(x.opening, me.currency)}</b></p>{rows.length ? <Table caption={accountName(params.account)} rows={rows} id={r => r.id} cols={[{ at: 'note', head: t('of.day'), cell: r => date(r.day) }, { at: 'lead', head: t('f.note'), cell: r => <>{entryName(r as any)}{r.original_ym && <span className="block font-normal text-soft">{t('bk.corrects')} {monthName(r.original_ym)}</span>}</> }, { at: 'note', head: t('bk.about'), cell: r => r.about ? entryHref(me, r) ? <To href={entryHref(me, r)}>{r.about}</To> : r.about : <span className="break-all text-soft">{r.ref}</span> }, { at: 'side', head: t('f.amount'), num: true, cell: r => side(r.amount, me.currency) }, { head: t('bk.balance'), num: true, cell: r => side(r.run, me.currency) }]} /> : <p className="text-soft">{t('none')}</p>}{x.items.length === 300 && <p className="text-sm text-soft">{t('bk.cut')}</p>}</> }}</Ready></Page>
}
