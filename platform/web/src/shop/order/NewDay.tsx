import { date } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Notice } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Key } from '../lang.ts'
import type { Order } from '../lib/types.ts'

/** The store moved the day of this order. The new day comes first, then the old one and the reason. */
export function NewDay({ o }: { o: Order }) {
  const { to } = useShop()
  return <div data-newday><Notice tone="warn" title={s(o.fulfil === 'pickup' ? 'nd_pickup' : 'nd_delivery', { x: date(o.promise!) })}><p>{s('nd_was', { x: date(o.delay!.was) })} {s(('nd_' + o.delay!.cause) as Key)}</p><Link href={to('member')} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">{s('nd_ask')}</Link></Notice></div>
}
