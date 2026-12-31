// What a customer asked, in the reader's language, and the requests of one order or one customer.
import type { Row } from '../../lib/api.ts'
import { date, dayAt } from '../../lib/format.ts'
import { has, t } from '../../lib/lang.ts'
import { Badge, Section, State, Table } from '../../ui/index.tsx'
import { opens } from '../core/homes.ts'
import { useMe } from '../me.ts'
import { fieldName } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'

const said = (k: string, plain: string) => has(k) ? t(k) : plain
/** The shop writes one English topic per kind of request. Whatever a person typed stays as it is. */
export const topicOf = (topic: string) => topic === 'Erasure request' ? t('ca.t.erase') : topic.startsWith('Customer: ') ? said('ca.t.' + topic.slice(10), topic) : topic
/** The shop also writes the state of the goods and the reason of a return as short codes, ahead of the customer's own words. */
export const noteOf = (topic: string, note: string) => {
  if (topic === 'Erasure request' && note.startsWith('Verify access')) return t('ca.t.erase.what')
  const m = topic === 'Customer: return' && /^(withdrawn\. )?(.+?ml)\. (sealed|opened)\. (damaged|wrong|reaction|mind|other)(?:\. \{wants: ([^}]+)\})?(?:\. ([^]*))?$/.exec(note)
  return m ? [m[1] && t('ca.t.back'), m[2], t('v.seal.' + m[3]), t('why.' + (m[4] === 'other' ? 'else' : m[4])), m[5] && (m[5] === 'money' || m[5] === 'other' ? t('ca.want.' + m[5]) : t('ca.want.this', { x: m[5] })), m[6]].filter(Boolean).join('. ') : note
}
/** Nothing is shown to someone who may not read the requests, because the server sends them none. */
export function Asked({ asks }: { asks: Row[] }) {
  const me = useMe(), link = opens(me, '/staff/care'), today = dayAt(); if (!asks.length) return null
  return <Section title={t('ca.asked')}><Table caption={t('ca.asked')} rows={asks} id={r => r.id} cols={[{ at: 'lead', head: fieldName('topic'), cell: r => link ? <To href={'/staff/care?id=' + r.id}>{topicOf(r.topic)}</To> : topicOf(r.topic) }, { at: 'side', head: t('of.status'), cell: r => <State of={r.state} /> }, { at: 'note', head: fieldName('note'), cell: r => <span className="break-words">{noteOf(r.topic, r.note)}</span> }, { at: 'note', head: t('f.due'), cell: r => <>{date(r.due)}{!r.rests && r.state !== 'closed' && r.due < today && <> <Badge tone="bad">{t('la.late')}</Badge></>}</> }]} /></Section>
}
