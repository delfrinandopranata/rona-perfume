import { useState } from 'react'
import { newKey, useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useUrl } from '../../lib/router.tsx'
import { Button, Field, Input, Notice, Outcome, Page, Ready, Section, Select, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Dyed, Parts, group, list, partOf, ref, text, whole } from '../parts/index.tsx'

export default function Discovery() {
  useLang(); const me = useMe(), gives = me.can.includes('sample.give'), part = partOf(useUrl()), d = useView('discovery')
  return <Page title={t('nav.discovery')} lead={t('ds.lead')}><Parts base="/staff/discovery" on={part} label={t('nav.discovery')} items={[{ id: '', label: t('ds.kits') }, ...(gives ? [{ id: 'give', label: t('ds.give') }] : []), { id: 'given', label: t('ds.given') }]} />
    <Ready of={d}>{x => part === 'give' && gives ? <Give x={x} done={d.reload} /> : part === 'given' ? x.given.length ? <Table caption={t('ds.given')} rows={x.given as Row[]} id={r => r.day + r.campaign + r.code} cols={[{ head: t('f.day'), cell: r => date(r.day) }, { head: t('f.name'), cell: r => `${r.name} · ${r.code}` }, { head: t('f.campaign'), cell: r => r.campaign || '–' }, { head: t('f.units'), cell: r => num(r.units), num: true }, ...(x.given.some((g: Row) => 'cost' in g) ? [{ head: t('ds.cost'), cell: (r: Row) => money(r.cost, me.currency), num: true }] : [])]} /> : <p className="text-soft">{t('ds.nogiven')}</p>
      : x.kits.length ? (x.kits as Row[]).map(k => <Section key={k.id} title={`${k.name} · ${k.code}`} action={<><Act op="recipe.save" size="sm" label={t('sku.newrecipe')} shapes={{ components: list(group({ sku: ref(), units: whole(1, false, 50) })) }} initial={{ components: k.recipe.length ? k.recipe.map((r: Row) => ({ sku: r.component, units: r.units })) : [{}] }} picks={{ sku: (x.vials as Row[]).map(v => ({ value: v.id, label: `${v.name} · ${v.code}` })) }} fixed={{ kit: k.id }} about={t('sku.recipe.what')} done={d.reload} />{k.recipe.length > 0 && <Act op="kit.assemble" size="sm" look="primary" label={t('ds.assemble')} shapes={{ location: ref(), units: whole(1), code: text(64) }} picks={{ location: (k.possible as Row[]).map(p => ({ value: p.location, label: `${p.name} (${num(p.units)})` })) }} fixed={{ kit: k.id }} about={t('ds.assemble.what')} done={r => go('/staff/lots/' + r.id)} />}</>}>
        {k.recipe.length ? <Table caption={k.name} rows={k.recipe as Row[]} id={r => r.component} cols={[{ head: t('f.name'), cell: r => <Dyed field={r.field}>{r.name} · {r.code}</Dyed> }, { head: t('ds.per'), cell: r => num(r.units), num: true }]} /> : <Notice tone="warn">{t('ds.norecipe')}</Notice>}
        {k.recipe.length > 0 && <p className="text-sm">{t('ds.possible')}: {(k.possible as Row[]).map(p => `${p.name} ${num(p.units)}`).join(' · ')}</p>}</Section>) : <p className="text-soft">{t('ds.nokits')}</p>}</Ready></Page>
}
/** The consultation reference is made once per visitor, so sending the form twice takes one vial. */
function Give({ x, done }: { x: Row; done: () => void }) {
  const [ref, setRef] = useState(() => 'visit-' + newKey().slice(0, 8)), [v, set] = useState({ sku: '', campaign: '', order: '' }), [given, setGiven] = useState<string[]>([]), [place, setPlace] = useState((x.places as Row[]).length === 1 ? x.places[0].id : ''), act = useDo(r => { if (!r.pending) { setGiven(g => g.includes(v.sku) ? g : [...g, v.sku]); done() } }), vials = (x.vials as Row[]), subject = v.order.trim() || ref
  return <form className="grid max-w-lg gap-4" onSubmit={e => { e.preventDefault(); act.run('sample.give', { location: place, sku: v.sku, ref: subject, subject, ...(v.campaign.trim() ? { campaign: v.campaign.trim() } : {}) }) }}><Notice>{t('ds.give.what')}</Notice>
    <Field label={t('f.location')}><Select value={place} onChange={e => setPlace(e.target.value)}><option value="">{t('choose')}</option>{(x.places as Row[]).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
    <Field label={t('ds.vial')}><Select value={v.sku} onChange={e => { act.clear(); set({ ...v, sku: e.target.value }) }}><option value="">{t('choose')}</option>{vials.map(k => <option key={k.id} value={k.id}>{k.name} · {k.code}</option>)}</Select></Field>
    <Field label={t('ds.order')} optional hint={t('ds.order.what')}><Input maxLength={60} value={v.order} onChange={e => set({ ...v, order: e.target.value })} /></Field><Field label={t('f.campaign')} optional><Input maxLength={80} value={v.campaign} onChange={e => set({ ...v, campaign: e.target.value })} /></Field>
    <Outcome of={act} done={t('ds.gave')} /><div className="flex flex-wrap gap-3"><Button type="submit" busy={act.busy} disabled={!place || !v.sku || given.includes(v.sku)}>{t('ds.give')}</Button><Button look="plain" onClick={() => { act.clear(); setRef('visit-' + newKey().slice(0, 8)); setGiven([]); set({ sku: '', campaign: v.campaign, order: '' }) }}>{t('ds.nextvisitor')}</Button></div>
    {given.length > 0 && <p className="text-sm">{t('ds.sofar')}: {given.map(g => vials.find(k => k.id === g)?.name).join(', ')}</p>}</form>
}
