import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { langs, t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Dialog, Facts, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { Act, Parts, Row2, To, channelPicks, partOf, useChoices, volume, why } from '../parts/index.tsx'
import { ScentForm, facts, words } from './ScentForm.tsx'

/** What the waiting change says that the published words do not, one line for each difference. */
const changes = (x: Row, house: (id: string) => string) => {
  const say = (f: string, v: unknown) => f === 'family' ? t('v.family.' + v) : f === 'house' ? house(String(v)) : String(v ?? '') || '–', d = x.next.data as Row
  return [...Object.keys(facts).filter(f => d[f] !== x[f]).map(f => ({ id: f, head: t('f.' + f), lang: undefined as string | undefined, was: say(f, x[f]), now: say(f, d[f]) })),
    ...langs.flatMap(l => { const of = (r: Row) => (r.copy as Row[]).find(c => c.lang === l.lang) ?? {}, a = of(x), b = of(d); return Object.keys(words).filter(f => (a[f] ?? '') !== (b[f] ?? '')).map(f => ({ id: l.code + f, head: `${t('f.' + f)} (${l.name})`, lang: l.code as string | undefined, was: say('', a[f]), now: say('', b[f]) })) })]
}
function Waiting({ x, house, done }: { x: Row; house: (id: string) => string; done: () => void }) {
  return <Notice tone="warn" title={t('pr.next')}><p>{t(x.state === 'published' ? 'pr.next.what' : 'pr.next.off')} {t('pr.next.by', { name: x.next.by ?? '–', at: dateTime(x.next.at) })}</p>
    <dl className="my-3 grid gap-3">{changes(x, house).map(c => <div key={c.id}><dt className="font-bold">{c.head}</dt><dd className="grid gap-x-4 gap-y-1 [overflow-wrap:anywhere] sm:grid-cols-2"><p><span className="font-bold">{t('pr.next.was')}:</span> <span lang={c.lang}>{c.was}</span></p><p><span className="font-bold">{t('pr.next.now')}:</span> <span lang={c.lang}>{c.now}</span></p></dd></div>)}</dl>
    <Row2><Act op="scent.publish" label={t('pr.next.publish')} look="primary" shapes={why} fixed={{ id: x.id, state: 'published', next: x.next.id }} about={t('pr.publish.what')} done={done} /><Act op="scent.drop" label={t('pr.next.drop')} shapes={{}} fixed={{ id: x.id }} about={t('pr.next.drop.what')} done={done} /></Row2></Notice>
}

export default function Scent({ params }: { params: Params }) {
  useLang(); const me = useMe(), part = partOf(useUrl()), d = useView('scent', { id: params.id }), pick = useChoices(), [edit, setEdit] = useState(false), base = '/staff/fragrances/' + params.id, reads = (k: string) => me.kinds.some(x => x.kind === k)
  return <Ready of={d}>{x => <Page title={x.name} lead={<>{x.house_name} · {x.concentration}</>} action={<Row2><State of={x.state} />{me.can.includes('scent.save') && <Button look="plain" onClick={() => setEdit(true)}>{t('rc.edit')}</Button>}{x.state === 'published' ? <Act op="scent.publish" label={t('pr.withdraw')} look="danger" shapes={why} fixed={{ id: x.id, state: 'withdrawn' }} warn={t('pr.withdraw.what')} done={d.reload} /> : !x.next && <Act op="scent.publish" label={t('pr.publish')} look="primary" shapes={why} fixed={{ id: x.id, state: 'published' }} about={t('pr.publish.what')} done={d.reload} />}</Row2>}>
    {x.next && <Waiting x={x} house={id => pick.house.find(h => h.value === id)?.label ?? id} done={d.reload} />}
    <Parts base={base} on={part} label={x.name} items={[{ id: '', label: t('pr.profile') }, ...[['media', 'kind.media'], ['claim', 'kind.claim'], ['brief', 'kind.brief'], ['spec', 'kind.spec']].filter(([k]) => reads(k) && (x.house_kind === 'own' || !['brief', 'spec'].includes(k))).map(([id, l]) => ({ id, label: t(l) }))]} />
    {part && reads(part) ? <>{part === 'media' && <Notice>{t('pr.media')}</Notice>}{part === 'claim' && <Notice>{t('pr.claims')}</Notice>}{part === 'spec' && <Notice>{t('pr.spec')}</Notice>}<Records key={part} kind={part} subject={x.id} picks={{ channels: channelPicks(me.market) }} /></> : <>
      <Facts items={[[t('f.family'), t('v.family.' + x.family)], [t('f.intensity'), `${x.intensity} / 5`], [t('f.brightness'), `${x.brightness} / 5`], [t('f.warmth'), `${x.warmth} / 5`], [t('f.perfumer'), x.perfumer || '–'], [t('f.occasion'), x.occasion || '–'], [t('rc.kind'), t('rc.rev', { n: x.rev })]]} />
      <Section title={t('pr.variants')}>{x.skus.length ? <Table caption={t('pr.variants')} rows={x.skus as Row[]} id={r => r.id} cols={[{ head: 'SKU', cell: r => <To href={'/staff/variants/' + r.id}>{r.code}</To> }, { head: t('f.kind'), cell: r => t('v.kind.' + r.kind) }, { head: t('f.volume_ml'), cell: r => volume(r.volume_ul), num: true }, { head: t('f.edition'), cell: r => r.edition }, { head: 'Status', cell: r => <State of={r.state} /> }]} /> : <p className="text-soft">{t('none')}</p>}</Section>
      <Section title={t('pr.words')}><p className="text-sm text-soft">{t('pr.notes')}</p><div className="grid gap-6 md:grid-cols-3">{langs.map(l => { const c = (x.copy as Row[]).find(y => y.lang === l.lang); return <article key={l.code} lang={l.code} className="grid content-start gap-2 text-sm"><h3 className="font-bold">{l.name}</h3>{c ? <><p>{c.story}</p><Facts items={[[t('f.opening'), c.opening], [t('f.heart'), c.heart], [t('f.drydown'), c.drydown]]} /><p className="text-soft">{c.warning}</p></> : <Notice tone="warn">{t('pr.incomplete')}</Notice>}</article> })}</div></Section></>}
    <Dialog open={edit} onClose={() => setEdit(false)} title={t('rc.edit')}><ScentForm houses={pick.house} initial={x.next ? { ...x, ...x.next.data } : x} onDone={() => { setEdit(false); d.reload() }} /></Dialog>
  </Page>}</Ready>
}
