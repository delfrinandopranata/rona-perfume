// What the team wrote on one order. It stands on top of the order, and in the forms for picking and packing, where it is only read.
import type { Row } from '../../lib/api.ts'
import { dateTime } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice } from '../../ui/index.tsx'
import { near, useMe } from '../me.ts'
import { Act } from '../parts/index.tsx'

export function OrderNotes({ o, tz, done }: { o: Row; tz?: string; done?: () => void }) {
  const me = useMe(), notes = (o.notes ?? []) as Row[]; if (!notes.length) return null
  return <Notice title={t('oq.title')}><ul className="grid gap-3">{notes.map(n => <li key={n.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1"><div className="min-w-0 flex-1 basis-48"><p className="whitespace-pre-line text-ink [overflow-wrap:anywhere]">{n.text}</p><p className="text-sm text-soft">{n.by ?? '–'} · {dateTime(n.at, tz)}</p></div>{done && (n.own || near(me, o.location, 'manager', 'owner')) && <Act op="order.unnote" size="sm" look="quiet" label={t('nt.drop')} title={t('oq.drop')} about={<p className="[overflow-wrap:anywhere]">{n.text}</p>} fixed={{ id: n.id }} done={done} />}</li>)}</ul></Notice>
}
export const WriteNote = ({ o, done }: { o: Row; done: () => void }) => <Act op="order.note" where={o.location} look="quiet" label={t('nt.write')} title={`${t('nt.write')}: ${o.number}`} submit={t('nt.save')} shapes={{ words: { t: 'text', max: 300 } }} hints={{ words: t('oq.hint') }} fixed={{ order: o.id }} done={done} />
