// Cases the system opened, in the reader's language, with what each one is about and the way there.
import type { ReactNode } from 'react'
import type { Row } from '../../lib/api.ts'
import { t } from '../../lib/lang.ts'
import { useMe } from '../me.ts'
import { opens } from '../core/homes.ts'
import { To } from '../parts/index.tsx'

/** The server keeps one English topic per cause. Whatever a person typed stays as it is. */
const topics: [RegExp, string][] = [
  [/^Transfer short by (.+)$/, 'transfer'], [/^Count short by (.+)$/, 'count'], [/^Payment needs matching$/, 'tender'], [/^Carrier claim$/, 'claim'], [/^Refill quantity variance$/, 'refill'], [/^Cancelled after dispatch$/, 'extcancel'],
  [/^Storefront facts disagree\. Stock writes are stopped\.$/, 'poolstop'], [/^Order alias needs proof$/, 'ordalias'], [/^Consignment received without approved terms$/, 'terms'], [/^Supplier lot code used again: (.+)$/, 'lotcode'],
  [/^Duplicate supplier invoice (.+)$/, 'invoice'], [/^Duplicate \S+ (.+)$/, 'alias'], [/^Check (\w+) release after supplier dossier change$/, 'dossier']
]
const cause = (r: Row): [string, string] | null => { if (!r.subject) return null; for (const [is, k] of topics) { const m = is.exec(r.data.topic); if (m) return [k, m[1] ?? ''] } return null }
/** The lot and store, or the order. */
const about = (r: Row) => !r.point ? '' : r.point.number ?? `${r.point.name} · ${r.point.code}, ${r.point.place}`
export const caseTitle = (r: Row) => { const c = cause(r); return c ? [t('op.case.' + c[0], { n: c[1] }), about(r)].filter(Boolean).join(' · ') : r.data.topic as string }
const pages: Record<string, string> = { tender: '/staff/payments', refill: '/staff/visits?part=refills', poolstop: '/staff/channels', ordalias: '/staff/channels', terms: '/staff/partners?part=terms', invoice: '/staff/partners?part=bills' }
/** Where to look into it, for a role that may open the page. A reference that a person typed is shown as it is, the system's own is not. */
export function Where({ r }: { r: Row }): ReactNode {
  const me = useMe(), c = cause(r); if (!c) return r.data.ref || '–'
  const [href, name] = r.point?.lot ? ['/staff/lots/' + r.point.lot, about(r)] : r.point?.order ? ['/staff/orders/' + r.point.order, about(r)] : c[0] === 'lotcode' ? ['/staff/lots/' + r.subject.slice(8), c[1]] : [pages[c[0]], t('op.case.look')]
  return href && opens(me, href) ? <To href={href}>{name}</To> : about(r) || '–'
}
/** Units that are missing can still turn up, so the case says what to do either way. */
export const Hint = ({ r }: { r: Row }) => { const c = cause(r); return c && ['transfer', 'count'].includes(c[0]) && r.state !== 'closed' ? <p className="max-w-prose text-sm text-soft">{t('op.case.missing')}</p> : null }
