// What a guest smelled in the store, to take home: a code for their phone and a slip from the receipt printer. Nothing about the guest is asked for or kept.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num, volume } from '../../lib/format.ts'
import { lang, langs, t, useLang } from '../../lib/lang.ts'
import type { Lang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Button, Field, Input, Notice, Page, Ready, Section, Select } from '../../ui/index.tsx'
import { href, sharing } from '../../shop/lib/route.ts'
import { useMe } from '../me.ts'
import { Places } from '../parts/index.tsx'
import Qr from '../Qr.tsx'

/** More than this makes a slip that nobody reads and a comparison too wide for a phone. */
const most = 6
export default function Smelled() {
  useLang(); const me = useMe(), [at, setAt] = useState(''), d = useView('shelf', at ? { location: at } : {}), given = new URLSearchParams(useUrl().split('?')[1] ?? '').get('of')?.split(',').filter(Boolean) ?? []
  const [ids, set] = useState(given.slice(0, most)), [find, seek] = useState(''), [l, setL] = useState<Lang>(lang())
  // A set is no scent of its own, so it is not on the list.
  const x = d.data, items = ((x?.items ?? []) as Row[]).filter(i => (i.sizes as Row[]).some(s => s.kind !== 'kit')), chosen = ids.flatMap(id => items.find(i => i.id === id) ?? []), online = chosen.filter(i => i.web), full = chosen.length >= most, q = find.trim().toLowerCase(), shown = items.filter(i => !q || `${i.name} ${i.house}`.toLowerCase().includes(q))
  const flip = (id: string) => set(ids.includes(id) ? ids.filter(y => y !== id) : [...chosen.map(i => i.id as string), id]), fresh = () => { set([]); seek(''); document.getElementById('main')?.focus({ preventScroll: true }); scrollTo(0, 0) }
  // The slip stands beside the page, so that it prints alone.
  return <div className="grid min-w-0 gap-4"><div className="no-print"><Page title={t('nav.smelled')} lead={t('hm.lead')}><Ready of={d}>{x => <>{x.stores.length > 1 && <Places of={(x.stores as Row[]).map(s => ({ value: s.id, label: s.name }))} value={x.store} onChange={v => { if (v) setAt(v) }} />}
    {!items.length ? <p className="text-soft">{t('sf.none')}</p> : <>{ids.length > chosen.length && <Notice>{t('hm.gone', { n: num(ids.length - chosen.length) })}</Notice>}
      <div className="grid gap-3 sm:max-w-xl sm:grid-cols-2">{items.length > 8 && <Field label={t('hm.find')}><Input type="search" value={find} onChange={e => seek(e.target.value)} /></Field>}<Field label={t('hm.lang')}><Select value={l} onChange={e => setL(+e.target.value as Lang)}>{langs.map(y => <option key={y.code} value={y.lang}>{y.name}</option>)}</Select></Field></div>
      <div role="group" aria-label={t('hm.which')} className="flex flex-wrap gap-2">{shown.map(i => { const on = ids.includes(i.id); return <Button key={i.id} look={on ? 'primary' : 'plain'} aria-pressed={on} disabled={!on && full} onClick={() => flip(i.id)}>{i.name}</Button> })}{!shown.length && <p className="text-soft">{t('hm.nofind')}</p>}</div>
      <p role="status" className="text-sm text-soft">{full ? t('hm.full', { n: num(most) }) : t('hm.count', { n: num(chosen.length), of: num(most) })}</p></>}
    {chosen.length > 0 && <Section title={t('hm.take')}><p className="max-w-prose text-sm text-soft">{t(online.length ? 'hm.scan' : 'hm.offline')}{online.length > 0 && online.length < chosen.length && ' ' + t('hm.part', { x: chosen.filter(i => !i.web).map(i => i.name).join(', ') })}</p><div className="flex flex-wrap gap-2"><Button onClick={() => window.print()}>{t('hm.print')}</Button><Button look="plain" onClick={fresh}>{t('hm.next')}</Button></div></Section>}</>}</Ready></Page></div>
    {x && chosen.length > 0 && <Slip l={l} items={chosen} currency={x.currency} store={(x.stores as Row[]).find(s => s.id === x.store)?.name ?? ''} url={online.length ? location.origin + href({ market: me.market, lang: l }, 'compare', '', sharing(online.map(i => i.slug)) + '&at=store') : ''} />}</div>
}
/** In the language of the guest, which can differ from the one of the screen. */
const said = { title: ['Yang kamu coba', 'Yang anda cuba', 'What you smelled'], scan: ['Pindai untuk membacanya lagi di rumah', 'Imbas untuk membacanya semula di rumah', 'Scan to read about them again at home'], price: ['Harga di toko ini hari ini', 'Harga di kedai ini hari ini', 'Prices in this store today'] } as const
function Slip({ l, items, currency, store, url }: { l: Lang; items: Row[]; currency: string; store: string; url: string }) {
  return <article lang={langs[l].code} aria-label={said.title[l]} className="receipt grid w-full max-w-[19rem] gap-3 bg-white p-4 text-sm text-black"><header className="text-center"><p className="font-display text-3xl">Rona</p><p>{store}</p><h2 className="pt-2 text-base font-bold">{said.title[l]}</h2></header>
    {url && <div className="grid break-inside-avoid justify-items-center gap-1"><div className="size-44"><Qr text={url} label={said.scan[l]} /></div><p className="text-center">{said.scan[l]}</p></div>}
    <ul className="grid border-t border-dashed border-black">{items.map(i => { const c = i.copy[l] as Row | undefined; return <li key={i.id} className="grid break-inside-avoid gap-0.5 border-b border-dashed border-black py-2"><b className="text-base break-words">{i.name}</b><span className="text-xs">{i.house}</span>{c && <span className="text-xs">{[c.opening, c.heart, c.drydown].join(' · ')}</span>}
      {(i.sizes as Row[]).map(s => <span key={s.id} className="flex justify-between gap-3 tabular-nums"><span>{volume(s.volume_ul)}</span><span>{money(s.price, currency)}</span></span>)}</li> })}</ul><p className="text-center text-xs">{said.price[l]}</p></article>
}
