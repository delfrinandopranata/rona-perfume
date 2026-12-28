// One walk for many orders: what to fetch from each place, by lot. Each bottle is still scanned when its order is picked.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, num } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Check, Notice, Ready, Section } from '../../ui/index.tsx'
import { Dyed, To, skuName } from '../parts/index.tsx'

export function Round() {
  const d = useView('round', {}, 60), [got, set] = useState<Set<string>>(new Set()), flip = (id: string) => set(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  return <Ready of={d} empty={x => !x.items.length && t('wl.none')}>{x => { const items = x.items as Row[], places = [...new Set(items.map(r => r.location as string))]
    return <div className="grid gap-5"><Notice>{t('wl.what')}</Notice><Button look="plain" className="no-print justify-self-start" onClick={() => window.print()}>{t('print')}</Button>
      {places.map(p => { const rows = items.filter(r => r.location === p); return <Section key={p} title={`${rows[0].place} · ${t('wl.units', { n: num(rows.reduce((a, r) => a + r.units, 0)) })}`}><ul className="grid">{rows.map(r => <li key={r.lot} className="border-t border-line py-1"><Check checked={got.has(p + r.lot)} onChange={() => flip(p + r.lot)} label={<><b>{num(r.units)} × <Dyed field={r.field}>{skuName(r)}</Dyed></b> · {r.code}{r.expiry ? ` · ${date(r.expiry)}` : ''}{r.state !== 'released' && <span className="block font-bold text-bad">{t('err.LOT_HELD')}</span>}</>} /><p className="flex flex-wrap gap-x-3 pb-1 pl-8 text-sm text-soft">{(r.orders as Row[]).map((o, i) => <span key={i}><To href={'/staff/orders/' + o.id}>{o.number}</To>{o.qty > 1 && ` × ${num(o.qty)}`}</span>)}</p></li>)}</ul></Section> })}</div> }}</Ready>
}
