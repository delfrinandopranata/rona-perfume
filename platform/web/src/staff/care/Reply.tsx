// What the store says under a review in the shop: written under the review, and read beside it by whoever approves it.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Section, State } from '../../ui/index.tsx'
import { Act, text } from '../office/parts.tsx'

/** Under a review that the shop shows: its answer, or the button that writes one. */
export function Reply({ r }: { r: Row }) {
  const id = 'ra_' + r.id, d = useView('docs', { kind: 'reply', subject: r.subject, id }), shown = r.state === 'approved'
  return <Ready of={d}>{x => { const a = (x.items as Row[]).find(y => y.id === id); return a || shown ? <Section title={t('rl.title')}>{a && <><p><State of={a.state} /></p>{a.data.text && <p className="max-w-prose break-words whitespace-pre-line">{a.data.text}</p>}</>}
    {shown && <div><Act op="review.answer" label={t(a ? 'rl.again' : 'rl.write')} submit={t('rl.send')} lead={<><blockquote className="break-words whitespace-pre-line border-s-2 border-line ps-3">{r.data.text}</blockquote><p>{t('rl.lead', { lang: t('ry.l' + r.data.lang) })}</p>{a?.state === 'approved' && <p>{t('rl.hides')}</p>}</>} shapes={{ answer: text(600) }} initial={{ answer: a?.data.text ?? '' }} fixed={{ id: r.id, rev: r.rev }} after={d.reload} /></div>}</Section> : null }}</Ready>
}
/** Under an answer: the review that it belongs to. */
export function Under({ r }: { r: Row }) {
  const d = useView('doc', { id: r.data.review })
  return <Ready of={d}>{x => <Section title={t('rl.under')}><p className="font-bold">{t('ra.of', { x: x.data.rating })}</p><blockquote className="max-w-prose break-words whitespace-pre-line border-s-2 border-line ps-3">{x.data.text}</blockquote>{x.state !== 'approved' && <Notice tone="warn">{t('rl.gone')}</Notice>}</Section>}</Ready>
}
