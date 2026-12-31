// The month on one page: what is still open, in the order it has to be done, and what is finished.
import { t, useLang } from '../../lib/lang.ts'
import { Link, go, useUrl } from '../../lib/router.tsx'
import { Button, Field, Page, Ready, Section, Select } from '../../ui/index.tsx'
import { num } from '../../lib/format.ts'
import { useMe } from '../me.ts'
import { Focus } from '../office/parts.tsx'
import { monthName } from './accounts.ts'
import { Mark, itemText, placeOf, useRoad } from './Path.tsx'
import type { Item, Road, Step } from './Path.tsx'
import { UsualCosts } from './UsualCosts.tsx'

export default function Month() {
  useLang(); const me = useMe(), ym = new URLSearchParams(useUrl().split('?')[1]).get('ym') ?? undefined, d = useRoad(ym)
  return <Page title={t('nav.month')} lead={t('mo.lead')} action={d.data && <Pick r={d.data} />}><Ready of={d}>{r => {
    const open = r.steps.filter(s => s.state !== 'done'), done = r.steps.filter(s => s.state === 'done'), next = r.steps.find(s => s.id === r.next), left = r.steps.filter(s => s.state === 'open').reduce((a, s) => a + s.items.reduce((b, i) => b + (i.n ?? 1), 0), 0), now = open.filter(s => s.state === 'open'), after = open.filter(s => s.state !== 'open')
    const row = (s: Step) => <li key={s.id} aria-current={s.id === r.next ? 'step' : undefined} className="flex gap-3 border-b border-line py-4 first:pt-0 last:border-0"><Mark n={r.steps.indexOf(s) + 1} state={s.state} /><div className="grid min-w-0 flex-1 gap-2"><h3 className="pt-0.5 font-bold">{t('mo.' + s.id)}{s.id === 'bank' && s.state === 'open' && <span className="block text-sm font-normal text-soft">{t('mo.bank.free')}</span>}</h3>
      <ul className="grid gap-1">{s.items.map((i: Item) => <li key={i.code} className="flex min-h-11 items-center justify-between gap-3"><span className="min-w-0">{itemText(i, me.market)}</span>{s.state === 'open' && <Button asChild size="sm" look={s.id === r.next && i === s.items[0] ? 'primary' : 'plain'} className="shrink-0"><Link href={placeOf(s.id, r.ym, i)}>{t('open')}<span className="sr-only"> {t('mo.' + s.id)}: {itemText(i, me.market)}</span></Link></Button>}</li>)}</ul></div></li>
    return <>
      <Focus label={monthName(r.ym)} value={left ? t(left === 1 ? 'mo.left.1' : 'mo.left', { n: num(left) }) : t(next ? 'mo.quiet' : 'mo.finished')} note={next ? <>{t(next.state === 'wait' ? 'mo.waiting' : 'mo.next')}: {t('mo.' + next.id)}. {next.items[0] && itemText(next.items[0], me.market)}</> : t('mo.finished.note')} />
      {now.length > 0 && <Section title={t('mo.todo')}><ol className="grid max-w-3xl">{now.map(row)}</ol></Section>}
      {!r.running && !r.closed && <UsualCosts ym={r.ym} />}
      {after.length > 0 && <Section title={t('mo.after')}><ol className="grid max-w-3xl">{after.map(s => <li key={s.id} className="flex min-h-11 items-center gap-3 border-b border-line py-2 last:border-0"><Mark n={r.steps.indexOf(s) + 1} state={s.state} /><span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4"><b>{t('mo.' + s.id)}</b><span className="text-sm text-soft">{s.items.map(i => itemText(i, me.market)).join(' ')}</span></span></li>)}</ol></Section>}
      {done.length > 0 && <Section title={t('mo.ready')}><ol className="flex flex-wrap gap-x-6 gap-y-1">{done.map(s => <li key={s.id}><Link href={placeOf(s.id, r.ym)} className="flex min-h-11 items-center gap-2 hover:underline"><Mark n={0} state="done" />{t('mo.' + s.id)}</Link></li>)}</ol></Section>}</>
  }}</Ready></Page>
}
const Pick = ({ r }: { r: Road }) => <Field label={t('bk.month')} className="w-72 max-w-full"><Select value={r.ym} onChange={e => go('/staff/month?ym=' + e.target.value, true)}>{(r.months.some(m => m.ym === r.ym) ? r.months : [{ ym: r.ym, closed: 0 }, ...r.months]).map(m => <option key={m.ym} value={m.ym}>{monthName(m.ym)}{m.closed ? ' · ' + t('state.closed') : ''}</option>)}</Select></Field>
