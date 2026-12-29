// An answered question becomes a common question, which every visitor of the shop can read.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { useMe } from '../me.ts'
import { Act, key, opt, text } from '../office/parts.tsx'
import { useChoices } from '../parts/index.tsx'

const langs = ['id', 'ms', 'en']
/** A reaction and a return belong to one person, so they are never offered. */
export const shares = (r: Row) => !!r.data.answer && r.data.topic.startsWith('Customer: ') && !['Customer: reaction', 'Customer: return'].includes(r.data.topic)
export function Common({ r }: { r: Row }) { return useMe().kinds.find(k => k.kind === 'common')?.canWrite ? <Make r={r} /> : null }
function Make({ r }: { r: Row }) {
  const lang = useView('ready', { id: r.id }).data?.lang as number | undefined, scents = (useView('catalogue').data?.scents ?? null) as Row[] | null, { scent } = useChoices(); if (lang === undefined || !scents) return null
  // A question from the page of a perfume starts with its name.
  const note = r.data.note as string, about = scents.find(x => note.startsWith(x.name + ': ')), l = langs[lang]
  // The language that is filled in comes first.
  return <Act op="doc.save" label={t('cq.make')} lead={<p>{t('cq.lead')}</p>} hints={{ subject: t('cq.none') }} picks={{ subject: scent }} done={() => t('cq.done')} submit={t('cq.save')}
    shapes={{ subject: opt(key), ...Object.fromEntries([l, ...langs.filter(x => x !== l)].flatMap(x => [['question_' + x, text(200)], ['answer_' + x, text(1000)]])) }} initial={{ subject: about?.id, ['question_' + l]: (about ? note.slice(about.name.length + 2) : note).slice(0, 200), ['answer_' + l]: r.data.answer }}
    map={({ subject, ...data }) => ({ kind: 'common', subject: subject ?? '', data })} />
}
