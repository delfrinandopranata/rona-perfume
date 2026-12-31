// The answer that a customer reads in the shop, typed or started from a ready one.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { Field, Select } from '../../ui/index.tsx'
import { Act, text } from '../office/parts.tsx'

export function Answer({ r, look, after }: { r: Row; look: 'primary' | 'plain'; after: () => void }) {
  const [pick, set] = useState<Row | null>(null)
  return <Act op="care.answer" look={look} label={t(r.data.answer ? 'ca.answer.again' : 'ca.answer')} lead={<><p>{t('ca.answer.lead')}</p>{['Customer: product', 'Customer: other'].includes(r.data.topic) && <p>{t('ca.rests.lead')}</p>}<Choose of={r.id} value={pick?.id ?? ''} onPick={set} /></>} again={pick?.id ?? ''}
    shapes={{ answer: text(1000), close: { t: 'bool', optional: true } }} initial={{ answer: pick?.text ?? r.data.answer ?? '' }} fixed={{ id: r.id }} after={() => { set(null); after() }} />
}
/** Nothing shows while there is no ready answer. */
function Choose({ of, value, onPick }: { of: string; value: string; onPick: (x: Row | null) => void }) {
  const d = useView('ready', { id: of }), items = (d.data?.items ?? []) as Row[]
  return items.length ? <Field label={t('ry.pick')} hint={t('ry.hint', { lang: t('ry.l' + d.data.lang) })}><Select value={value} onChange={e => onPick(items.find(x => x.id === e.target.value) ?? null)}><option value="">{t('ry.own')}</option>{items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field> : null
}
