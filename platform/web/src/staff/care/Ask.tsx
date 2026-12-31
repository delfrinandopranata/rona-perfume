// A care request that starts from the order or the customer it is about, however old that is.
import { dayAt } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { go } from '../../lib/router.tsx'
import { useMe } from '../me.ts'
import { Edit } from '../office/parts.tsx'

/** `places` are the stores to choose from. With one of them there is nothing to choose. */
export function Ask({ order, customer, places }: { order?: string; customer?: string | null; places: { value: string; label: string }[] }) {
  const me = useMe(), k = me.kinds.find(x => x.kind === 'care'), mine = places.filter(p => !k?.at || k.at.includes(p.value))
  return k?.canWrite && mine.length ? <Edit kind="care" label={t('ca.ask')} look="quiet" size="md" skip={['order', 'customer', 'owner', 'talk', ...(mine.length === 1 ? ['location'] : [])]} picks={{ location: mine }} hints={{ note: t('ca.note.hint') }} initial={{ ...(order ? { order } : {}), ...(customer ? { customer } : {}), owner: me.staff, location: mine[0].value, due: dayAt(1) }} after={() => go('/staff/care')} /> : null
}
