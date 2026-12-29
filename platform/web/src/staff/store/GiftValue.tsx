// Gift value at the till: sell one, see what is left on a code, or take back one that still holds its full value.
import { useState } from 'react'
import { useDo, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { date, money } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Link, go } from '../../lib/router.tsx'
import type { Params } from '../../lib/router.tsx'
import { Button, Facts, Field, Input, Notice, Ready, Section, Select, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, text } from '../parts/index.tsx'

export function GiftValue({ amounts, kinds, shift }: { amounts: number[]; kinds: Row[]; shift: string }) {
  const { currency } = useMe(), ways = [...new Set(kinds.map(k => k.kind as string))], [v, set] = useState({ amount: '', kind: ways[0] ?? '', reference: '' }), [code, setCode] = useState(''), sell = useDo(r => go('/staff/gift-value/' + r.id)), look = useDo(), g = look.result
  return <><Section title={t('gv.sell')}>{amounts.length ? <form className="grid gap-4" onSubmit={e => { e.preventDefault(); sell.run('gift_value.sell', { shift, amount: Number(v.amount), kind: v.kind, ...(v.kind === 'cash' ? {} : { reference: v.reference.trim() }) }) }}>
    <Field label={t('f.amount')}><Select value={v.amount} onChange={e => set({ ...v, amount: e.target.value })}><option value="">{t('choose')}</option>{amounts.map(a => <option key={a} value={a}>{money(a, currency)}</option>)}</Select></Field>
    <Field label={t('pay.how')}><Select value={v.kind} onChange={e => set({ ...v, kind: e.target.value })}>{ways.map(k => <option key={k} value={k}>{t('v.kind.' + k)}</option>)}</Select></Field>
    {v.kind !== 'cash' && <Field label={t('pay.reference')} hint={t('pay.reference.what')}><Input maxLength={80} autoComplete="off" value={v.reference} onChange={e => set({ ...v, reference: e.target.value })} /></Field>}
    {sell.error && <Notice tone="bad">{problem(sell.error)}</Notice>}<Button type="submit" busy={sell.busy} need={[!v.amount && t('f.amount'), !v.kind && t('pay.how'), v.kind !== 'cash' && v.reference.trim().length < 4 && t('pay.reference')]}>{t('gv.sell')}</Button></form> : <Notice tone="warn">{t('gv.off')}</Notice>}</Section>
    <Section title={t('gv.check')}><form className="grid gap-4" onSubmit={e => { e.preventDefault(); look.run('gift_value.check', { code: code.trim() }) }}><Field label={t('gv.code')}><Input autoComplete="off" autoCapitalize="characters" maxLength={40} value={code} onChange={e => { setCode(e.target.value); look.clear() }} /></Field>{look.error && <Notice tone="bad">{problem(look.error)}</Notice>}<Button type="submit" look="plain" busy={look.busy} disabled={code.trim().length < 8}>{t('gv.check')}</Button></form>
      {g && <div className="grid gap-3" aria-live="polite"><Facts items={[[t('gv.left'), <b>{money(g.balance, currency)}</b>], [t('gv.value'), money(g.value, currency)], [t('gv.until'), g.expires ? date(g.expires) : t('gv.noend')]]} />{!g.usable && <Notice tone="warn">{t('gv.unusable')}</Notice>}
        {g.unused && <Act op="gift_value.cancel" label={t('gv.back')} shapes={{ ...(g.paid_by === 'cash' ? {} : { reference: text(80) }), reason: text() }} fixed={{ id: g.id, shift }} about={t('gv.back.what', { way: t('v.kind.' + g.paid_by) })} done={() => { setCode(''); look.clear() }} />}</div>}</Section></>
}
/** The slip the buyer passes on. The address of this page holds no code. */
export default function GiftSlip({ params }: { params: Params }) {
  useLang(); const d = useView('gift_code', { id: params.id })
  return <Ready of={d}>{g => <div className="grid justify-items-center gap-5"><div className="no-print flex w-full max-w-sm flex-wrap gap-3"><Notice tone="good" title={t('gv.sold')}>{t('gv.sold.what')}</Notice><Button onClick={() => window.print()}>{t('print')}</Button><Button look="plain" asChild><Link href="/staff/till">{t('rc.nextsale')}</Link></Button></div>
    <article className="grid w-full max-w-[19rem] gap-3 bg-white p-4 text-center text-sm text-black print:max-w-[72mm] print:p-0" aria-label={t('gv.title')}><p className="font-display text-3xl">Rona</p><p>{g.seller}</p><p className="text-lg font-bold">{t('gv.title')}</p><p className="text-2xl font-bold tabular-nums">{money(g.value, g.currency)}</p><p className="font-sans text-xl font-bold tracking-wider break-words" data-code>{(g.code as string).match(/.{4}/g)!.join(' ')}</p><p>{g.expires ? t('gv.use.by', { day: date(g.expires) }) : t('gv.use')}</p><p className="border-t border-dashed border-black pt-2 text-xs">{t('demo')}</p></article></div>}</Ready>
}
