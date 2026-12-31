import { useEffect, useRef, useState } from 'react'
import { ApiError, newKey, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import { commit, drop, hold, release, watchDraft } from '../../lib/unsure.ts'
import type { Slot } from '../../lib/unsure.ts'
import { Badge, Button, Field, Input, Notice, Outcome, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { holds, useMe } from '../me.ts'
import { Act, Begin, Dyed, Parts, To, group, list, partOf, ref, text, useDraft, usePlace, volume, whole } from '../parts/index.tsx'
import { count } from './Lots.tsx'
import { Sets } from './Sets.tsx'
import { Untested } from './Untested.tsx'

export default function Discovery() {
  useLang(); const me = useMe(), gives = me.can.includes('sample.give'), asked = partOf(useUrl()), part = gives ? asked || 'give' : asked || 'sets', d = useView('discovery'), judges = holds(me, ['manager', 'buyer', 'studio', 'finance', 'owner'], true)
  return <Page title={t('nav.discovery')} lead={t('ds.lead')}><Parts base="/staff/discovery" on={part} label={t('nav.discovery')} items={[...(gives ? [{ id: 'give', label: t('ds.give') }] : []), { id: 'testers', label: t('ts.title'), n: d.data?.testers.length }, { id: 'sets', label: t('ds.kits') }, { id: 'given', label: t('ds.log') }, ...(judges ? [{ id: 'bottles', label: t('sb.title') }] : [])]} />
    {part === 'bottles' && judges ? <Sets /> : <Ready of={d}>{x => part === 'testers' ? <Testers x={x} done={d.reload} /> : part === 'give' && gives ? !x.places.length ? <Notice><Begin step="place" /></Notice> : !(x.vials as Row[]).some(k => k.kind === 'vial') ? <Notice><Begin step="vials" /></Notice> : <Give x={x} done={d.reload} /> : part === 'given' ? x.given.length ? <div className="grid gap-3"><Table caption={t('ds.given')} rows={x.given as Row[]} id={r => [r.day, r.location, r.campaign, r.code].join()} cols={[{ at: 'note', head: t('f.day'), cell: r => date(r.day) }, ...(x.places.length > 1 ? [{ at: 'fact' as const, head: t('f.location'), cell: (r: Row) => (x.places as Row[]).find(n => n.id === r.location)?.name ?? '–' }] : []), { at: 'lead', head: t('f.name'), cell: r => `${r.name} · ${r.code}` }, { at: 'fact', head: t('f.campaign'), cell: r => r.campaign || '–' }, { at: 'side', head: t('f.units'), cell: r => num(r.units), num: true }, ...(x.given.some((g: Row) => 'cost' in g) ? [{ head: t('ds.cost'), cell: (r: Row) => money(r.cost, me.currency), num: true }] : [])]} />{x.given_more && <p className="text-sm text-soft">{t('ds.given.more', { n: num(x.given.length) })}</p>}</div> : <p className="text-soft">{t('ds.nogiven')}</p>
      : x.kits.length ? (x.kits as Row[]).map(k => <Section key={k.id} title={`${k.name} · ${k.code}`} action={<><Act op="recipe.save" size="sm" label={t('sku.newrecipe')} shapes={{ components: list(group({ sku: ref(), units: whole(1, false, 50) })) }} initial={{ components: k.recipe.length ? k.recipe.map((r: Row) => ({ sku: r.component, units: r.units })) : [{}] }} picks={{ sku: (x.vials as Row[]).map(v => ({ value: v.id, label: `${v.name} · ${v.code}` })) }} fixed={{ kit: k.id }} about={t('sku.recipe.what')} done={d.reload} />{k.recipe.length > 0 && <Act op="kit.assemble" size="sm" look="primary" label={t('ds.assemble')} shapes={{ location: ref(), units: whole(1), code: text(64) }} picks={{ location: (k.possible as Row[]).map(p => ({ value: p.location, label: `${p.name} (${num(p.units)})` })) }} fixed={{ kit: k.id }} about={t('ds.assemble.what')} done={r => go('/staff/lots/' + r.id)} />}</>}>
        {k.recipe.length ? <Table caption={k.name} rows={k.recipe as Row[]} id={r => r.component} cols={[{ at: 'lead', head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name} · {r.code}</Dyed> }, { at: 'side', head: t('ds.per'), cell: r => num(r.units), num: true }]} /> : <Notice tone="warn">{t('ds.norecipe')}</Notice>}
        {k.recipe.length > 0 && <p className="text-sm">{t('ds.possible')}: {(k.possible as Row[]).map(p => `${p.name} ${num(p.units)}`).join(' · ')}</p>}</Section>) : <p className="text-soft">{t('ds.nokits')}</p>}</Ready>}</Page>
}
/** Testers on the shelves of this person's outlets, the oldest check date first. */
function Testers({ x, done }: { x: Row; done: () => void }) {
  const me = useMe(), opens = me.can.includes('tester.open'), places = x.places as Row[], off = (r: Row) => r.state !== 'released', rows = (x.testers as Row[]).toSorted((a, b) => +off(b) - +off(a)), place = (id: string) => places.find(p => p.id === id)?.name ?? '…'
  return <>{opens && <Opener places={places} done={done} />}{rows.length ? <Table caption={t('ts.title')} rows={rows} id={r => r.id} cols={[{ at: 'lead', head: t('f.lot'), cell: r => <Dyed field={r.field}><To href={'/staff/lots/' + r.lot}>{r.name} · {r.lot_code}</To></Dyed> }, { at: 'note', head: t('f.location'), cell: r => place(r.location) }, { at: 'fact', head: t('ts.opened'), cell: r => date(r.opened) }, { at: 'fact', head: t('ts.check'), cell: r => <Badge tone={r.check_at < Date.now() ? 'bad' : 'plain'}>{date(r.check_at)}</Badge> }, { at: 'side', head: 'Status', cell: r => off(r) ? <span className="text-bad">{t(r.state === 'recalled' ? 'ts.recalled' : 'ts.held')}</span> : t('ts.fine') }, { at: 'end', head: '', cell: r => <Act op="tester.close" where={r.location} size="sm" label={t('ts.close')} shapes={{ outcome: text() }} fixed={{ id: r.id }} about={t('ts.close.what')} done={done} /> }]} /> : <p className="text-soft">{t('ts.none')}</p>}<Untested key={rows.map(r => r.id).join()} done={done} /></>
}
function Opener({ places, done }: { places: Row[]; done: () => void }) {
  const [here, set] = usePlace(places.map(p => ({ value: p.id }))), d = useView('lots', { at: here, state: 'released', n: 1000 }, 0, !!here), lots = ((d.data?.items ?? []) as Row[]).filter(l => l.state === 'released' && (!l.expiry || l.expiry > Date.now()) && ['bottle', 'partner'].includes(l.sku_kind) && count(l, here, 'available') > 0)
  return <div className="flex flex-wrap items-end gap-3">{places.length > 1 && <Field label={t('f.location')} className="w-full max-w-xs"><Select value={here} onChange={e => set(e.target.value)}><option value="">{t('choose')}</option>{places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>}<Act op="tester.open" look="primary" label={t('ts.open')} disabled={!here || !lots.length} shapes={{ lot: ref(), check_days: whole(7, false, 365) }} initial={{ check_days: 90 }} picks={{ lot: lots.map(l => ({ value: l.id, label: `${l.name} ${volume(l.volume_ul)} · ${l.code}` })) }} fixed={{ location: here }} about={t('ts.open.what')} done={() => { d.reload(); done() }} /></div>
}
/** The consultation reference is made once per visitor and kept through a reload, so sending the form twice takes one vial. Several scents go in one step. */
const chosen = 'rona.draft.vials', picked = (): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem(chosen) ?? '{}') } catch { return {} } }
const visitor = () => 'visit-' + newKey().slice(0, 8)
function Give({ x, done }: { x: Row; done: () => void }) {
  const places = (x.places as Row[]).map(p => ({ value: p.id as string, label: p.name as string })), vials = (x.vials as Row[]).filter(k => k.kind === 'vial'), [here, setPlace] = usePlace(places)
  const { v: { ref, given, campaign, order }, set, clear } = useDraft('rona.draft.visit', { ref: '', given: [] as string[], campaign: '', order: '' }, v => !!v.ref), [ticks, tick] = useState(picked), on = vials.map(k => k.id as string).filter(k => ticks[k]), [busy, setBusy] = useState(false), [of, setOf] = useState<{ error: ApiError | null; result: Row | null }>({ error: null, result: null }), slots = useRef(new Map<string, Slot>())
  const choose = (n: Record<string, string>) => { sessionStorage.setItem(chosen, JSON.stringify(n)); tick(n) }, gave = (sku: string) => { const { [sku]: _, ...rest } = picked(); choose(rest); set(v => ({ ...v, given: v.given.includes(sku) ? v.given : [...v.given, sku] })) }, latest = useRef(gave); latest.current = gave
  // A vial whose answer got lost is ticked off here once it turns out to be recorded.
  useEffect(() => watchDraft(chosen, () => { const left = picked(); tick(was => { for (const k of Object.keys(was)) if (!left[k]) queueMicrotask(() => latest.current(k)); return left }) }), [])
  useEffect(() => { const all = slots.current; return () => { for (const s of all.values()) release(s.key) } }, [])
  const send = async () => {
    setBusy(true); setOf({ error: null, result: null }); let error: ApiError | null = null, result: Row | null = null; const now = ref || visitor(); if (!ref) set(v => ({ ...v, ref: now }))
    for (const sku of on) {
      const body = { location: here, sku, ref: now, subject: now, ...(order.trim() ? { order: order.trim() } : {}), ...(campaign.trim() ? { campaign: campaign.trim() } : {}) }, sig = JSON.stringify(body), slot = slots.current.get(sig) ?? { key: newKey() }; slots.current.set(sig, slot)
      try { result = await commit('sample.give', body, slot, { about: `${now}:${sku}`, draft: { store: chosen, field: sku }, same: true }); slots.current.delete(sig); gave(sku); if (result.pending) break } catch (e) {
        error = e instanceof ApiError ? e : new ApiError('UNAVAILABLE')
        if (error.code === 'UNSURE') { const key = slot.key; hold(key, s => { release(key); slots.current.delete(sig); if (s.state === 'saved') { drop(key); done(); setOf({ error: null, result: {} }) } else setOf({ error: new ApiError('NOT_SAVED'), result: null }) }) }
        break
      }
    }
    setOf({ error, result }); setBusy(false); if (result) done()
  }
  const lost = of.error?.code === 'ORDER'
  return <form className="grid max-w-lg gap-4" onSubmit={e => { e.preventDefault(); if (here && on.length && !busy) send() }}>
    {places.length > 1 && <Field label={t('f.location')}><Select value={here} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{places.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</Select></Field>}
    <fieldset><legend className="text-sm font-bold">{t('ds.vial')}</legend><p className="text-sm text-soft">{t('ds.give.what')}</p><ul className="mt-2 grid gap-2">{vials.map(k => <li key={k.id}><label className="flex min-h-14 items-center gap-3 rounded-md border border-line bg-surface px-3 has-checked:border-wine has-checked:bg-wash has-disabled:bg-paper"><input type="checkbox" className="size-5 shrink-0 accent-wine" disabled={busy || given.includes(k.id)} checked={on.includes(k.id) || given.includes(k.id)} onChange={e => { setOf({ error: null, result: null }); choose(e.target.checked ? { ...ticks, [k.id]: 'x' } : Object.fromEntries(Object.entries(ticks).filter(([s]) => s !== k.id))) }} /><Dyed field={k.field} className="flex-1 font-bold">{k.name} · {k.code}</Dyed>{given.includes(k.id) && <Badge tone="good">{t('ds.sofar')}</Badge>}</label></li>)}</ul></fieldset>
    <Outcome of={of} done={t('ds.gave')} />
    <div className="flex flex-wrap gap-3"><Button type="submit" busy={busy} disabled={!here || !on.length}>{on.length > 1 ? t('ds.givemany', { n: num(on.length) }) : t('ds.give')}</Button>{given.length > 0 && <Button look="plain" onClick={() => { setOf({ error: null, result: null }); choose({}); clear(); if (campaign) set(v => ({ ...v, campaign })) }}>{t('ds.nextvisitor')}</Button>}</div>
    <details open={lost || undefined} className="border-t border-line pt-2"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-wine">{t('ds.link')}</summary><div className="grid gap-4 pt-2"><Field label={t('ds.order')} optional hint={t('ds.order.what')} error={lost && t('err.ORDER')}><Input maxLength={60} disabled={given.length > 0} value={order} onChange={e => set(v => ({ ...v, ref: v.ref || visitor(), order: e.target.value }))} /></Field><Field label={t('f.campaign')} optional><Input maxLength={80} value={campaign} onChange={e => set(v => ({ ...v, ref: v.ref || visitor(), campaign: e.target.value }))} /></Field></div></details></form>
}
