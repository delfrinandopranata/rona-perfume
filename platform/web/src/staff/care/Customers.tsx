// Profiles this outlet has served. Contacts are never listed.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useKept } from '../../lib/router.tsx'
import { Badge, Button, Field, Input, Notice, Page, Ready, State, Table } from '../../ui/index.tsx'

export default function Customers() {
  useLang(); const [q, set] = useKept('q', ''), [typed, type] = useState(q), d = useView('customers', { q })
  return <Page title={t('nav.customers')} lead={t('cu.lead')}><form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); set(typed.trim()) }}><Field label={t('cu.search')} className="min-w-0 flex-1 sm:max-w-md"><Input type="search" value={typed} onChange={e => type(e.target.value)} /></Field><Button type="submit" look="plain">{t('search')}</Button></form>
    {d.data?.more && <Notice tone="warn">{t('cu.more')}</Notice>}
    <Ready of={d} empty={x => !x.items.length && t(q ? 'cu.nobody' : 'none.customer')}>{x => <Table caption={t('nav.customers')} rows={x.items as Row[]} id={c => c.id} onOpen={c => go('/staff/customers/' + encodeURIComponent(c.id))} cols={[{ at: 'lead', head: t('f.name'), cell: c => c.name || t('cu.noname') }, { at: 'fact', head: t('cu.checked'), cell: c => c.verified ? <Badge tone="good">{t('yes')}</Badge> : <Badge>{t('no')}</Badge> }, { at: 'side', head: t('of.status'), cell: c => <State of={c.state} /> }, { at: 'fact', head: t('cu.orders'), num: true, cell: c => num(c.orders) }, { at: 'fact', head: t('cu.points'), num: true, cell: c => num(c.points) }, { at: 'note', head: t('cu.since'), cell: c => date(c.at) }]} />}</Ready></Page>
}
