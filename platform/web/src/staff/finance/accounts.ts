import { money } from '../../lib/format.ts'
import { has, t } from '../../lib/lang.ts'
import type { Row } from '../../lib/api.ts'
import { channel } from '../parts/index.tsx'
import { opens } from '../core/homes.ts'
import type { Me } from '../me.ts'

/** The account in words. Accounts opened per business customer keep a short tail so two never look alike, and what a marketplace owes carries its name. */
export const accountName = (a: string) => { if (has('ac.' + a)) return t('ac.' + a); const m = /^(receivable:trade|deposits:trade):(.+)$/.exec(a); if (m) return t('ac.' + m[1]) + ' · ' + m[2].slice(-5); return a.startsWith('receivable:') ? t('ac.owed', { who: channel(a.slice(11)) }) : a.replace(/[:_]/g, ' ') }
/** Positive entries are debits. */
export const side = (n: number, currency: string) => n === 0 ? money(0, currency) : money(Math.abs(n), currency) + ' ' + t(n > 0 ? 'bk.dr' : 'bk.cr')
export const monthName = (ym: string) => new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-GB' : document.documentElement.lang === 'ms' ? 'ms-MY' : 'id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(ym + '-01'))
/** What an entry was, by the kind of event behind it. A correction keeps the words its author wrote. */
export const entryName = (e: { ref: string; memo: string }) => { const k = 'rf.' + e.ref.split(':')[0]; return has(k) ? t(k) : e.memo || e.ref }
/** The page of what an entry is about, for a person whose role opens it. */
export const entryHref = (me: Me, e: Row) => { const href = e.order ? '/staff/orders/' + e.order : e.lot ? '/staff/lots/' + e.lot : ''; return href && opens(me, href) ? href : '' }
