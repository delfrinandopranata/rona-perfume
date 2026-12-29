// Cards for the shelf: what a scent smells of and what it costs at this till. The code opens its page in the shop.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt, money, num, volume } from '../../lib/format.ts'
import { lang, langs, t, useLang } from '../../lib/lang.ts'
import type { Lang } from '../../lib/lang.ts'
import { Button, Check, Input, Page, Ready, Select, Field, cn } from '../../ui/index.tsx'
import { href } from '../../shop/lib/route.ts'
import { holds, useMe } from '../me.ts'
import { Places } from '../parts/index.tsx'
import Qr from '../Qr.tsx'

export default function ShelfCards() {
  useLang(); const me = useMe(), [at, setAt] = useState(''), [day, setDay] = useState(''), d = useView('shelf', { ...(at ? { location: at } : {}), ...(day && day !== dayAt() ? { day } : {}) }), [off, setOff] = useState<Set<string>>(new Set()), [l, setL] = useState<Lang>(lang())
  const plans = holds(me, ['manager', 'marketing', 'owner', 'finance', 'buyer', 'channels'])
  const flip = (id: string) => setOff(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })
  return <Page title={t('nav.shelf')} lead={t('sf.lead')}><Ready of={d}>{x => { const items = x.items as Row[], chosen = items.filter(i => !off.has(i.id)), fresh = items.filter(isNew)
    return <><div className="no-print grid gap-4">{x.stores.length > 1 && <Places of={(x.stores as Row[]).map(s => ({ value: s.id, label: s.name }))} value={x.store} onChange={v => { if (v) setAt(v) }} />}
      {items.length > 0 && <><Field label={t('sf.lang')} className="max-w-xs"><Select value={l} onChange={e => setL(+e.target.value as Lang)}>{langs.map(y => <option key={y.code} value={y.lang}>{y.name}</option>)}</Select></Field>
        {plans && <Field label={t('sf.day')} hint={t('sf.day.what')} className="max-w-xs"><Input type="date" min={x.today} max={dayAt(84)} value={day || x.day} onChange={e => { const v = e.target.value; if (v >= x.today && v <= dayAt(84)) setDay(v) }} /></Field>}
        <p role="status">{fresh.length ? t(x.day === x.today ? 'sf.new.week' : 'sf.new.day', { n: num(fresh.length), day: date(x.day) }) : t(x.day === x.today ? 'sf.same.week' : 'sf.same.day', { day: date(x.day) })}</p>
        <p className="text-sm text-soft">{t('sf.paper')}</p><div className="flex flex-wrap gap-3"><Button need={[!chosen.length && t('sf.all')]} onClick={() => window.print()}>{t('sf.print', { n: num(chosen.length) })}</Button><Button look="plain" onClick={() => setOff(new Set(chosen.length ? items.map(i => i.id) : []))}>{t(chosen.length ? 'sf.no' : 'sf.all')}</Button>{fresh.length > 0 && fresh.length < items.length && <Button look="plain" onClick={() => setOff(new Set(items.filter(i => !isNew(i)).map(i => i.id)))}>{t('sf.only')}</Button>}</div></>}</div>
      {!items.length ? <p className="text-soft">{t('sf.none')}</p> : <ul className="grid gap-x-6 gap-y-6 md:grid-cols-2 print:grid-cols-2 print:gap-0">{items.map(i => { const on = !off.has(i.id); return <li key={i.id} className={cn('grid min-w-0 content-start gap-1', !on && 'no-print')}><Check className="no-print" label={t('sf.one', { name: i.name })} checked={on} onChange={() => flip(i.id)} />{on && <Card i={i} l={l} currency={x.currency} url={location.origin + href({ market: me.market, lang: l }, 'scent', i.slug)} />}</li> })}</ul>}</> }}</Ready></Page>
}
const isNew = (i: Row) => (i.sizes as Row[]).some(s => s.changed)
/** In the language of the card, which can differ from the one of the screen. */
const kit = ['Set sampel', 'Set sampel', 'Sample set'] as const
function Card({ i, l, currency, url }: { i: Row; l: Lang; currency: string; url: string }) {
  const c = i.copy[l] as Row | undefined
  return <article lang={langs[l].code} className="shelf-card grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[1fr_auto] gap-4 overflow-clip border border-dashed border-edge bg-white p-5 text-black">
    <div className="grid min-w-0 content-start gap-1"><h2 className="font-display text-4xl leading-none break-words text-wine">{i.name}</h2><p className="text-sm">{i.house}, {i.concentration}</p>{c && <p className="pt-2">{[c.opening, c.heart, c.drydown].join(' · ')}</p>}</div>
    {i.web && <div className="size-24"><Qr text={url} label={t('sf.code', { name: i.name })} /></div>}
    <ul className="col-span-2 grid gap-1 border-t border-current/30 pt-2">{(i.sizes as Row[]).map(s => <li key={s.id} className="flex items-baseline justify-between gap-4"><span>{s.kind === 'kit' ? kit[l] : volume(s.volume_ul)}</span><b className="text-xl tabular-nums">{money(s.price, currency)}</b></li>)}</ul></article>
}
