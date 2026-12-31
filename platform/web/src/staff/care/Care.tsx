// The care inbox. A request belongs to an outlet, so losing access to the outlet closes it to that person.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, dayAt } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { useKept } from '../../lib/router.tsx'
import { Badge, Check, Page, Ready, Section } from '../../ui/index.tsx'
import { opens } from '../core/homes.ts'
import { useMe } from '../me.ts'
import { Late, soonest } from '../admin/Operations.tsx'
import { Answer } from './Answer.tsx'
import { Common, shares } from './Common.tsx'
import { Replies } from './Replies.tsx'
import { Wondered } from './Wondered.tsx'
import { noteOf, topicOf } from './asked.tsx'
import { To } from '../parts/index.tsx'
import { Act, Files, Quick, opt, text } from '../office/parts.tsx'

/** The customer chose "skin reaction" in the shop, or gave it as the reason of a return. */
const reaction = (r: Row) => r.data.topic === 'Customer: reaction' || (r.data.topic === 'Customer: return' && / (sealed|opened)\. reaction\b/.test(r.data.note))
/** The name of the customer comes along until the data is erased. */
const erases = (r: Row) => r.data.topic === 'Erasure request' && r.named?.customer !== undefined
/** The customer wrote back and still waits for the next answer. */
const wrote = (r: Row) => r.state !== 'closed' && !r.data.answer && !!r.data.talk?.length
const Talk = ({ of }: { of: string[] }) => <span className="grid gap-2">{of.map((x, i) => <span key={i} className="break-words whitespace-pre-line"><b className="block text-sm">{t(i % 2 ? 'ca.talk.them' : 'ca.talk.us')}</b>{x}</span>)}</span>
export default function Care() {
  useLang(); const me = useMe(), org = useView('organisation'), people = useView('choices'), customers = useView('customers'), orders = useView('orders'), [mine, setMine] = useKept('mine', false), [shut, setShut] = useKept('shut', false), today = dayAt(), held = me.grants.filter(g => ['care', 'adviser', 'manager'].includes(g.role)).map(g => g.location)
  const names = ((people.data?.people ?? []) as Row[]).map(p => ({ value: p.id as string, label: p.name as string })), places = ((org.data?.locations ?? []) as Row[]).filter(l => held.includes('*') || held.includes(l.id)).map(l => ({ value: l.id as string, label: l.name as string }))
  return <Page title={t('nav.care')} lead={t('ca.lead')}><Ready of={org}>{() => <Files tools={<div className="flex flex-wrap gap-x-6"><Check label={t('ca.mine')} checked={mine} onChange={e => setMine(e.target.checked)} /><Check label={t('ca.closed')} checked={shut} onChange={e => setShut(e.target.checked)} /></div>}
      kind="care" skip={['talk']} sort={soonest} focus={(_, sums) => <Late sums={sums} />} extra={(r, reload) => <>{r.state !== 'closed' && <>{erases(r) && <><To href={'/staff/customers/' + encodeURIComponent(r.data.customer)}>{t('ca.to.erase')}</To><Act op="care.withdraw" label={t('ca.back')} lead={<p>{t('ca.back.lead')}</p>} shapes={{ evidence: text() }} hints={{ evidence: t('ca.back.hint') }} fixed={{ id: r.id }} after={reload} /></>}{r.data.topic.startsWith('Customer: ') && <Answer key={r.id} r={r} look={reaction(r) || r.data.answer ? 'plain' : 'primary'} after={reload} />}{!r.reported && <Act op="care.escalate" look={reaction(r) ? 'primary' : 'plain'} label={t('ca.report')} lead={<p>{t('ca.report.lead')}</p>} shapes={{ health: text(1000), lot: opt(text(80)) }} hints={{ lot: t('ca.report.lot') }} fixed={{ id: r.id }} after={reload} />}{r.data.owner !== me.staff && <Quick op="doc.save" label={t('op.take')} fixed={{ id: r.id, rev: r.rev, kind: 'care', subject: r.subject, data: { ...r.data, owner: me.staff } }} after={reload} />}</>}{shares(r) && <Common key={'c' + r.id} r={r} />}</>} label={t('ca.new')} title={r => topicOf(r.data.topic)} keep={r => (!mine || r.data.owner === me.staff) && (shut || r.state !== 'closed')} initial={{ location: places[0]?.value, owner: me.staff, due: dayAt(1) }} hints={{ note: t('ca.note.hint'), answer: t('ca.answer.hint'), customer: t('ca.older'), order: t('ca.older') }} told={{ talk: r => <Talk of={r.data.talk} />, answer: r => <span className="whitespace-pre-line">{r.data.answer}</span>, owner: r => names.find(n => n.value === r.data.owner)?.label ?? <Badge tone="warn">{t('op.nobody')}</Badge>, topic: r => <>{topicOf(r.data.topic)}{r.reported && <> <Badge>{t('ca.reported')}</Badge></>}</>, note: r => <span className="whitespace-pre-line">{noteOf(r.data.topic, r.data.note)}</span>, order: r => r.named?.order ? <To href={'/staff/orders/' + r.data.order}>{r.named.order}</To> : '–', customer: r => r.named?.customer !== undefined ? <To href={'/staff/customers/' + encodeURIComponent(r.data.customer)}>{r.named.customer || t('cu.noname')}</To> : '–' }} picks={{ location: places, owner: names, customer: ((customers.data?.items ?? []) as Row[]).map(c => ({ value: c.id, label: (c.name || t('cu.noname')) + ' · ' + c.id.slice(-5) })), order: ((orders.data?.items ?? []) as Row[]).map(o => ({ value: o.id, label: o.number })) }}
      cols={[{ head: t('f.owner'), cell: r => names.find(n => n.value === r.data.owner)?.label ?? <Badge tone="warn">{t('op.nobody')}</Badge> }, { head: t('f.location'), cell: r => places.find(p => p.value === r.data.location)?.label ?? '–' }, { head: t('f.due'), cell: r => <>{date(r.data.due)}{r.rests ? <> <Badge tone="good">{t('ca.rests')}</Badge></> : r.data.due < today && r.state !== 'closed' && <> <Badge tone="bad">{t('la.late')}</Badge></>}{wrote(r) && <> <Badge tone="warn">{t('ca.talk.new')}</Badge></>}</> }]} />}</Ready>{opens(me, '/staff/records') && <Section title={t('ry.title')}><p className="max-w-prose text-sm text-soft">{t('ry.what')}</p><To href="/staff/records/ready">{t('ry.open')}</To></Section>}{opens(me, '/staff/records') && <Section title={t('cq.title')}><p className="max-w-prose text-sm text-soft">{t('cq.what')}</p><To href="/staff/records/common">{t('cq.open')}</To></Section>}<Wondered /><Replies /></Page>
}
