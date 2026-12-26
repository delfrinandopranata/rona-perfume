// Where a kind of record is written, when it has a page of its own.
import { t } from '../../lib/lang.ts'
import { match } from '../../lib/router.tsx'
import { holds } from '../me.ts'
import type { Me } from '../me.ts'
import { routes } from '../registry.ts'

/** Kinds whose own page offers products, channels and people to choose from. */
const homes: Record<string, string> = {
  brief: '/staff/development?part=brief', spec: '/staff/development?part=spec', bom: '/staff/development?part=bom', lotfile: '/staff/development?part=lotfile', promotion: '/staff/prices?part=promotion', supplier: '/staff/partners?part=suppliers', authenticity: '/staff/partners?part=authenticity', consignment: '/staff/partners?part=terms',
  article: '/staff/publishing?part=article', creator: '/staff/publishing?part=creator', campaign: '/staff/publishing?part=campaign', season: '/staff/seasons', trade_quote: '/staff/trade', trade_account: '/staff/trade?part=accounts', care: '/staff/care', filing: '/staff/filings', tax_profile: '/staff/filings?part=seller',
  refill: '/staff/visits?part=approvals', refill_job: '/staff/visits?part=refills', personal: '/staff/visits?part=labels', training: '/staff/practice'
}
/** That page with its name, for a person whose role opens it. */
export function homeOf(me: Me, kind: string) { const href = homes[kind], route = href && routes.find(r => r.path === href.split('?')[0]); return href && route && route.nav && holds(me, route.roles, route.wide) ? { href, label: t(route.nav.label) } : undefined }
/** Whether this person's role opens a page. */
export const opens = (me: Me, href: string) => routes.some(r => match(r.path, href.split('?')[0]) && holds(me, r.roles, r.wide))
