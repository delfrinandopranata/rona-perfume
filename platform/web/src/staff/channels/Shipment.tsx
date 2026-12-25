// A parcel at the marketplace: arrange collection, announce handover and print the label, from the order screen.
import { useState } from 'react'
import { ApiError, useDo, useView } from '../../lib/api.ts'
import { look } from '../../lib/unsure.ts'
import type { Row } from '../../lib/api.ts'
import { date, dateTime } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Facts, Field, Input, Notice, Outcome, Ready, Select, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { shopName, why } from './parts.tsx'

const open = ['packed', 'label_unknown', 'labelled']
export function ShopParcel({ p, done }: { p: Row; done: () => void }) {
  useLang(); const me = useMe(), [on, set] = useState(false)
  if (!open.includes(p.state) || !me.can.includes('shipment.send')) return null
  return <><Button look="plain" size="sm" onClick={() => set(true)}>{t('sh.open')}</Button><Dialog side open={on} onClose={() => { set(false); done() }} title={t('sh.title')}>{on && <Body parcel={p.id} />}</Dialog></>
}
const wayName = (w: Row) => [t('sh.way.' + w.kind), w.place, w.from && (w.to ? `${dateTime(w.from)} – ${dateTime(w.to)}` : date(w.from))].filter(Boolean).join(' · ')
function Body({ parcel }: { parcel: string }) {
  const d = useView('shipment', { parcel }), send = useDo(() => d.reload()), check = useDo(() => d.reload()), [way, set] = useState(''), [awb, setAwb] = useState('')
  return <Ready of={d}>{x => {
    const k = x.package as Row | null, job = (x.jobs as Row[]).find(j => j.state !== 'confirmed'), ways = x.ways as Row[], ready = (x.jobs as Row[]).some(j => j.op === 'ready' && j.state === 'confirmed'), waiting = job && ['queued', 'leased', 'unknown'].includes(job.state), got = send.result
    return <><Facts items={[[t('ch.shop'), shopName(x)], [t('ch.extorder'), x.ext], ...(k ? [[t('sh.state'), t('sh.is.' + k.state)], [t('f.tracking'), k.tracking || t('sh.notyet')]] as [string, string][] : [])]} />
      {!x.allowed && <Notice>{t('sh.off')}</Notice>}{job && <Notice tone={waiting ? 'warn' : 'bad'} title={t(waiting ? 'sh.waiting' : 'sh.refused')}>{job.receipt ? why(job.receipt) : t('sh.waiting.body')}</Notice>}
      {got?.state === 'confirmed' && !job && <Notice tone="good">{t('sh.done')}</Notice>}
      {k?.state === 'open' && !waiting && (ways.length ? <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send.run('shipment.send', { parcel, step: 'arrange', way }) }}><Field label={t('sh.how')}><Select value={way} onChange={e => set(e.target.value)}><option value="">{t('choose')}</option>{ways.map(w => <option key={w.id} value={w.id}>{wayName(w)}</option>)}</Select></Field><Notice>{t('sh.arrange.body')}</Notice><Button type="submit" className="justify-self-start" busy={send.busy} disabled={!way}>{t('sh.arrange')}</Button></form> : <Notice tone="warn">{t('sh.noway')}</Notice>)}
      {k?.state === 'arranged' && x.handover && !waiting && !ready && <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send.run('shipment.send', { parcel, step: 'ready', ...(awb.trim() ? { tracking: awb.trim() } : {}) }) }}>{x.own_carrier && <Field label={t('sh.awb')} hint={t('sh.awb.hint')} optional><Input value={awb} maxLength={80} onChange={e => setAwb(e.target.value)} /></Field>}<Notice>{t('sh.ready.body')}</Notice><Button type="submit" className="justify-self-start" busy={send.busy}>{t('sh.ready')}</Button></form>}
      {send.error && <Outcome of={send} />}{k && ['arranged', 'ready', 'gone'].includes(k.state) && x.label && <Print parcel={parcel} />}{k?.state === 'gone' && <Notice>{t('sh.gone')}</Notice>}
      {x.allowed && <><Button look="quiet" className="justify-self-start" busy={check.busy} onClick={() => check.run('shipment.check', { parcel })}>{t('sh.check')}</Button>{check.error && <Outcome of={check} />}</>}</>
  }}</Ready>
}
/** The label holds the buyer's address. It lives in this window only and every request is recorded. */
function Print({ parcel }: { parcel: string }) {
  const [s, set] = useState<{ busy: boolean; error: ApiError | null; href: string }>({ busy: false, error: null, href: '' })
  const get = async () => {
    set({ busy: true, error: null, href: '' })
    try { const r = await look('shipment.label', { parcel }); set({ busy: false, error: null, href: r.pdf ? URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdf), c => c.charCodeAt(0))], { type: 'application/pdf' })) : new URL(r.url).protocol === 'https:' ? r.url : '' }) } catch (e) { set({ busy: false, error: e instanceof ApiError ? e : new ApiError('UNAVAILABLE'), href: '' }) }
  }
  return <div className="grid justify-items-start gap-2">{s.href ? <a href={s.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-bold text-wine underline underline-offset-4">{t('sh.label.open')}</a> : <Button look="plain" busy={s.busy} onClick={get}>{t('sh.label')}</Button>}{s.error && <Notice tone="bad">{problem(s.error)}</Notice>}</div>
}
