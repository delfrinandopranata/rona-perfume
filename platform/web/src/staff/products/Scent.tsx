import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { langs, t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Dialog, Facts, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Parts, Row2, To, channelPicks, partOf, useChoices, volume, why } from '../parts/index.tsx'
import { ScentForm } from './ScentForm.tsx'

export default function Scent({ params }: { params: Params }) {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('scent', { id: params.id }), pick = useChoices(), [edit, setEdit] = useState(false), base = '/staff/fragrances/' + params.id, reads = (k: string) => me.kinds.some(x => x.kind === k)
  return <Ready of={d}>{x => <Page title={x.name} lead={<>{x.house_name} · {x.concentration}</>} action={<Row2><State of={x.state} />{me.can.includes('scent.save') && <Button look="plain" onClick={() => setEdit(true)}>{t('rc.edit')}</Button>}{x.state === 'published' ? <Act op="scent.publish" label={t('pr.withdraw')} look="danger" shapes={why} fixed={{ id: x.id, state: 'withdrawn' }} warn={t('pr.withdraw.what')} done={d.reload} /> : <Act op="scent.publish" label={t('pr.publish')} look="primary" shapes={why} fixed={{ id: x.id, state: 'published' }} about={t('pr.publish.what')} done={d.reload} />}</Row2>}>
    <Parts base={base} on={part} label={x.name} items={[{ id: '', label: t('pr.profile') }, ...[['media', 'kind.media'], ['claim', 'kind.claim'], ['brief', 'kind.brief'], ['spec', 'kind.spec']].filter(([k]) => reads(k) && (x.house_kind === 'own' || !['brief', 'spec'].includes(k))).map(([id, l]) => ({ id, label: t(l) }))]} />
    {part && reads(part) ? <>{part === 'media' && <Notice>{t('pr.media')}</Notice>}{part === 'claim' && <Notice>{t('pr.claims')}</Notice>}{part === 'spec' && <Notice>{t('pr.spec')}</Notice>}<Records key={part} kind={part} subject={x.id} picks={{ channels: channelPicks(me.market) }} /></> : <>
      <Facts items={[[t('f.family'), t('v.family.' + x.family)], [t('f.intensity'), `${x.intensity} / 5`], [t('f.brightness'), `${x.brightness} / 5`], [t('f.warmth'), `${x.warmth} / 5`], [t('f.perfumer'), x.perfumer || '–'], [t('f.occasion'), x.occasion || '–'], [t('rc.kind'), t('rc.rev', { n: x.rev })]]} />
      <Section title={t('pr.variants')}>{x.skus.length ? <Table caption={t('pr.variants')} rows={x.skus as Row[]} id={r => r.id} cols={[{ head: 'SKU', cell: r => <To href={'/staff/variants/' + r.id}>{r.code}</To> }, { head: t('f.kind'), cell: r => t('v.kind.' + r.kind) }, { head: t('f.volume_ml'), cell: r => volume(r.volume_ul), num: true }, { head: t('f.edition'), cell: r => r.edition }, { head: 'Status', cell: r => <State of={r.state} /> }]} /> : <p className="text-soft">{t('none')}</p>}</Section>
      <Section title={t('pr.words')}><p className="text-sm text-soft">{t('pr.notes')}</p><div className="grid gap-6 md:grid-cols-3">{langs.map(l => { const c = (x.copy as Row[]).find(y => y.lang === l.lang); return <article key={l.code} lang={l.code} className="grid content-start gap-2 text-sm"><h3 className="font-bold">{l.name}</h3>{c ? <><p>{c.story}</p><Facts items={[[t('f.opening'), c.opening], [t('f.heart'), c.heart], [t('f.drydown'), c.drydown]]} /><p className="text-soft">{c.warning}</p></> : <Notice tone="warn">{t('pr.incomplete')}</Notice>}</article> })}</div></Section></>}
    <Dialog open={edit} onClose={() => setEdit(false)} title={t('rc.edit')}><ScentForm houses={pick.house} initial={x} onDone={() => { setEdit(false); d.reload() }} /></Dialog>
  </Page>}</Ready>
}
