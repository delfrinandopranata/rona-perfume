import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t, useLang } from '../../lib/lang.ts'
import { go, useKept, useUrl } from '../../lib/router.tsx'
import { Known } from '../../ui/form.tsx'
import { Badge, Button, Dialog, Field, Input, Page, Ready, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Begin, Parts, Row2, To, one, partOf, ref, skuName, text, useChoices, volume, whole } from '../parts/index.tsx'
import { ScentForm } from './ScentForm.tsx'

export const skuShapes = { scent: ref(), code: text(80), kind: one(['bottle', 'partner', 'vial', 'kit', 'tester', 'refill', 'packaging']), volume_ml: whole(0, false, 5000), edition: text(60, true), tax_class: text(40, true), tester_of: ref(true) }
/** People think in millilitres. The server stores microlitres. */
export const toSku = ({ volume_ml, ...v }: Row): Row => ({ ...v, volume_ul: volume_ml === undefined ? undefined : volume_ml * 1000 })
export default function Fragrances() {
  useLang(); const me = useMe(), part = partOf(useUrl()), [q, setQ] = useKept('q', ''), d = useView('catalogue', { q }), pick = useChoices(), [fresh, setFresh] = useState(false), reload = () => { d.reload(); pick.reload() }
  return <Page title={t('nav.fragrances')} lead={t('pr.lead')} action={<Row2>{me.can.includes('scent.save') && <Button onClick={() => setFresh(true)}>{t('pr.newscent')}</Button>}<Known value={{ tax_class: pick.taxed }}><Act op="sku.save" label={t('pr.newsku')} submit={t('save')} shapes={skuShapes} shape={toSku} picks={{ scent: pick.scent, tester_of: pick.sku('bottle', 'partner') }} done={r => r.id ? go('/staff/variants/' + r.id) : reload()} /></Known><Act op="house.save" label={t('pr.newhouse')} submit={t('save')} shapes={{ name: text(80), kind: one(['own', 'partner']) }} done={reload} /></Row2>}>
    <Parts base="/staff/fragrances" on={part} label={t('nav.fragrances')} items={[{ id: '', label: t('pr.scents') }, { id: 'variants', label: t('pr.variants') }, { id: 'houses', label: t('pr.houses') }]} />
    {part === 'variants' && <Field label={t('search')} className="max-w-sm"><Input type="search" value={q} onChange={e => setQ(e.target.value)} /></Field>}
    <Ready of={d} empty={x => q ? part === 'variants' && !x.items.length && t('none.match') : (part === 'variants' ? !x.items.length : part === '' && !x.scents.length) && <Begin step="goods" />}>{x => part === 'variants'
      ? <Table caption={t('pr.variants')} rows={[...x.items as Row[]].sort((a, b) => Number(a.state === 'retired') - Number(b.state === 'retired'))} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <To href={'/staff/variants/' + r.id}>{skuName(r)}</To> }, { at: 'note', head: 'SKU', cell: r => r.code }, { at: 'note', head: t('f.kind'), cell: r => t('v.kind.' + r.kind) }, { at: 'note', head: t('f.house'), cell: r => r.house }, { at: 'side', head: 'Status', cell: r => <State of={r.state === 'active' ? r.scent_state : r.state} /> }]} />
      : part === 'houses' ? <Table caption={t('pr.houses')} rows={x.houses as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => r.name }, { at: 'side', head: t('f.kind'), cell: r => <Badge tone={r.kind === 'own' ? 'wine' : 'plain'}>{t('v.kind.' + r.kind)}</Badge> }, { at: 'side', head: '', cell: r => <Act op="house.save" size="sm" label={t('rc.edit')} submit={t('save')} title={r.name} shapes={{ name: text(80) }} initial={{ name: r.name }} fixed={{ id: r.id, kind: r.kind }} done={reload} /> }]} />
      : <Table caption={t('pr.scents')} rows={x.scents as Row[]} id={r => r.id} cols={[{ at: 'lead', head: t('f.name'), cell: r => <To href={'/staff/fragrances/' + r.id}>{r.name}</To> }, { at: 'note', head: t('f.house'), cell: r => (x.houses as Row[]).find(h => h.id === r.house)?.name }, { at: 'note', head: t('f.family'), cell: r => t('v.family.' + r.family) }, { at: 'note', head: t('pr.variants'), cell: r => [...new Set((x.items as Row[]).filter(k => k.scent === r.id && k.state === 'active').map(k => volume(k.volume_ul)))].join(', ') || '–' }, { at: 'side', head: 'Status', cell: r => <span className="inline-flex flex-wrap gap-1"><State of={r.state} />{!!r.next && <Badge tone="warn">{t('pr.next.short')}</Badge>}</span> }]} />}</Ready>
    <Dialog open={fresh} onClose={() => setFresh(false)} title={t('pr.newscent')}><ScentForm houses={pick.house} onDone={r => { setFresh(false); go('/staff/fragrances/' + r.id) }} /></Dialog>
  </Page>
}
