// The scents of this store that are closest to one a guest likes, measured as the shop measures them. Also for a scent that is sold out here.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, volume } from '../../lib/format.ts'
import { lang, t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import { Badge, Field, Notice, Page, Ready, Section, Select } from '../../ui/index.tsx'
import { near, steps } from '../../shop/lib/near.ts'
import type { Scent } from '../../shop/lib/types.ts'
import { Places, To, useChoices } from '../parts/index.tsx'

/** What the measure needs of a scent. A set is told by its sizes. */
const as = (x: Row) => ({ ...x, items: x.sizes ?? [] }) as unknown as Scent
export default function Similar() {
  useLang(); const [at, setAt] = useState(''), of = new URLSearchParams(useUrl().split('?')[1] ?? '').get('of') ?? '', d = useView('shelf', at ? { location: at } : {}), one = useView(of ? 'scent' : 'me', of ? { id: of } : {}), pick = useChoices()
  const sets = new Set(pick.items.filter(k => k.kind === 'kit').map(k => k.scent)), names = pick.scents.filter(x => (x.state === 'published' || x.id === of) && !sets.has(x.id))
  return <Page title={t('nav.similar')} lead={t('sl.lead')}><Ready of={d}>{x => <>{x.stores.length > 1 && <Places of={(x.stores as Row[]).map(s => ({ value: s.id, label: s.name }))} value={x.store} onChange={v => { if (v) setAt(v) }} />}
    <Field label={t('sl.which')} className="max-w-sm"><Select value={of} onChange={e => go('/staff/similar' + (e.target.value ? '?of=' + encodeURIComponent(e.target.value) : ''), true)}><option value="">{t('choose')}</option>{names.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
    {of && <Ready of={one}>{liked => <Close liked={liked} shelf={x.items as Row[]} currency={x.currency} />}</Ready>}</>}</Ready></Page>
}
function Close({ liked, shelf, currency }: { liked: Row; shelf: Row[]; currency: string }) {
  const here = shelf.find(i => i.id === liked.id), from = as(liked), rows = near(shelf.map(as), from, 4) as unknown as Row[], notes = (x: Row) => { const c = (x.copy as Row[]).find((y, i) => (y.lang ?? i) === lang()); return c && [c.opening, c.heart, c.drydown].join(' · ') }
  return <><Notice tone={here ? 'good' : 'warn'} title={t(here ? 'sl.here' : 'sl.out', { x: liked.name })}>{notes(liked)}</Notice>
    <Section title={t('sl.close', { x: liked.name })}>{!rows.length ? <p className="text-soft">{t('sl.none')}</p> : <><ul className="grid gap-x-8 border-t border-line md:grid-cols-2">{rows.map(r => { const how = steps(from, r as unknown as Scent).map(k => t('sl.' + k)); return <li key={r.id} className="grid content-start gap-1 border-b border-line py-3">
      <p className="flex flex-wrap items-baseline justify-between gap-2"><b className="text-lg">{r.name}</b><Badge tone={r.tester ? 'good' : 'plain'}>{t(r.tester ? 'sl.tester' : 'sl.notester')}</Badge></p><p className="text-sm text-soft">{r.house}</p>
      <p className="text-sm">{[r.family === liked.family ? t('sl.family', { x: t('v.family.' + r.family).toLowerCase() }) : t('v.family.' + r.family), ...how].join(', ')}</p><p className="text-sm">{notes(r)}</p>
      <ul className="flex flex-wrap gap-x-4 text-sm tabular-nums">{(r.sizes as Row[]).map(s => <li key={s.id}>{volume(s.volume_ul)} <b>{money(s.price, currency)}</b></li>)}</ul></li> })}</ul>
      <p className="text-sm">{t('sl.home')} <To href={'/staff/smelled?of=' + rows.map(r => r.id).join()}>{t('hm.go')}</To></p></>}</Section></>
}
