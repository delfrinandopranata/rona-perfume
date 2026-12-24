// Points and credits, what they could cost, and reminders that would be allowed to go out.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link } from '../../lib/router.tsx'
import { Badge, Notice, Page, Ready, Section, State, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, Figures, one, word } from '../office/parts.tsx'

export default function Membership() {
  useLang(); const me = useMe(), d = useView('membership'), cash = (n: number) => money(n, me.currency)
  return <Page title={t('nav.membership')} lead={t('me.lead')} action={<Act op="reminder.prepare" size="md" label={t('me.remind')} lead={<p>{t('me.remind.lead')}</p>} shapes={{ channel: one('email', 'sms', 'whatsapp') }} done={r => t('me.remind.done', { n: num(r.ready), skipped: num(r.skipped) })} />}><Ready of={d}>{m => { const r = m.rules
    return <><Figures items={[{ label: t('me.balance'), value: num(m.balance) }, { label: t('me.liability.points'), value: m.liability.points == null ? t('of.unavailable') : cash(m.liability.points), sub: m.liability.points == null ? t('me.unset') : undefined }, { label: t('me.liability.benefits'), value: cash(m.liability.benefits) }, { label: t('me.active'), value: num((m.benefits as Row[]).filter(b => b.state === 'granted').reduce((a, b) => a + b.n, 0)) }]} />
      <Section title={t('og.rules')}><ul className="grid gap-1 text-sm"><li>{r.points_unit ? t('me.rule.earn', { n: cash(r.points_unit) }) : t('me.rule.earn.off')}</li><li>{r.reward_points && r.reward_value ? t('me.rule.spend', { n: num(r.reward_points), value: cash(r.reward_value) }) : t('me.rule.spend.off')}</li><li>{r.discovery_value ? t('me.rule.kit', { value: cash(r.discovery_value) }) : t('me.rule.kit.off')}</li></ul><p className="text-sm text-soft">{t('me.rules.where')}</p></Section>
      <div className="grid items-start gap-x-10 gap-y-5 lg:grid-cols-2"><Section title={t('me.points')}>{m.points.length ? <Table caption={t('me.points')} rows={m.points as Row[]} id={p => p.kind} cols={[{ head: t('f.kind'), cell: p => word('points', p.kind) }, { head: t('cu.points'), num: true, cell: p => num(p.n) }, { head: t('me.entries'), num: true, cell: p => num(p.entries) }]} /> : <p className="text-soft">{t('none')}</p>}</Section>
        <Section title={t('me.benefits')}>{m.benefits.length ? <Table caption={t('me.benefits')} rows={m.benefits as Row[]} id={b => b.kind + b.state} cols={[{ head: t('f.kind'), cell: b => word('benefit', b.kind) }, { head: t('of.status'), cell: b => <State of={b.state} /> }, { head: t('me.count'), num: true, cell: b => num(b.n) }, { head: t('f.amount'), num: true, cell: b => cash(b.value) }]} /> : <p className="text-soft">{t('none')}</p>}</Section></div>
      <Section title={t('me.gift')}>{!m.gift.approved && <Notice tone="warn">{t('me.gift.off')}</Notice>}{m.gift.n > 0 && <Figures items={[{ label: t('me.gift.owed'), value: cash(m.gift.owed) }, { label: t('me.gift.sold'), value: cash(m.gift.sold) }, { label: t('me.gift.used'), value: cash(m.gift.used) }, { label: t('me.gift.back'), value: cash(m.gift.cancelled) }]} />}{me.kinds.some(k => k.kind === 'digital_value') && <Link href="/staff/records/digital_value" className="inline-flex min-h-11 items-center justify-self-start text-wine underline underline-offset-4">{t('me.gift.record')}</Link>}</Section>
      {m.events.length > 0 && <Section title={t('history')}><Table caption={t('history')} rows={m.events as Row[]} id={e => String(e.seq)} cols={[{ head: t('f.kind'), cell: e => <>{word('benefit', e.benefit)} <Badge>{word('event', e.kind)}</Badge></> }, { head: t('f.amount'), num: true, cell: e => cash(e.value) }, { head: t('f.order'), cell: e => e.number ?? '–' }, { head: t('of.when'), cell: e => dateTime(e.at) }]} /></Section>}</> }}</Ready></Page>
}
