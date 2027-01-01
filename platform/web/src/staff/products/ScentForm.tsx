import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { langs, t, useLang } from '../../lib/lang.ts'
import { Missing, Fields, tidy, useNeeds } from '../../ui/form.tsx'
import type { Shapes } from '../../ui/form.tsx'
import { Badge, Button, Notice, problem } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { one, ref, text, whole } from '../parts/index.tsx'

export const facts: Shapes = { house: ref(), name: text(80), slug: text(60), family: one(['fresh', 'floral', 'woody', 'amber', 'mixed']), concentration: text(40), intensity: whole(1, false, 5), brightness: whole(1, false, 5), warmth: whole(1, false, 5), perfumer: text(80, true), occasion: text(80, true) }
export const words: Shapes = { opening: text(), heart: text(), drydown: text(), story: text(1200), warning: text(400), synonyms: text(300, true) }
const complete = (c: Row) => Object.entries(words).every(([k, s]) => s.optional || String(c[k] ?? '').trim())
/** The profile and its three language versions. A language left empty is not sent, and publishing stays refused until all three exist. */
export function ScentForm({ houses, initial, onDone }: { houses: { value: string; label: string }[]; initial?: Row; onDone: (r: Row) => void }) {
  useLang(); const me = useMe(), act = useDo(onDone), /* A fragrance with products keeps its house. */ shown = initial?.skus?.length ? Object.fromEntries(Object.entries(facts).filter(([k]) => k !== 'house')) : facts, [v, set] = useState<Row>(() => initial ? Object.fromEntries(Object.keys(facts).map(k => [k, initial[k]])) : {}), [copy, setCopy] = useState<Row[]>(() => [0, 1, 2].map(l => { const { lang: _, ...c } = (initial?.copy ?? []).find((x: Row) => x.lang === l) ?? {}; return c })), [half, setHalf] = useState(''), { form, need, whole: filled } = useNeeds(shown, v, act.error)
  const touched = (c: Row) => Object.values(c).some(x => String(x ?? '').trim())
  const send = () => {
    if (!filled()) return
    const bad = copy.findIndex(c => touched(c) && !complete(c)); if (bad >= 0) { setHalf(langs[bad].name); return } setHalf('')
    act.run('scent.save', { ...(initial ? { id: initial.id } : {}), ...tidy(facts, v), copy: copy.flatMap((c, lang) => touched(c) ? [{ lang, ...tidy(words, c) }] : []) })
  }
  return <form ref={form} noValidate className="grid gap-5" onSubmit={e => { e.preventDefault(); send() }}><Missing need={need} form={form} />{initial && (initial.state === 'published' || initial.next) && <Notice>{t('pr.waits')}</Notice>}
    <div className="grid gap-4 sm:grid-cols-2"><Fields need={need} shapes={shown} value={v} onChange={set} picks={{ house: houses }} currency={me.currency} error={act.error} hints={{ slug: t('pr.slug'), intensity: '1–5', brightness: '1–5', warmth: '1–5' }} /></div>
    {langs.map(l => <details key={l.code} className="rounded-md border border-line p-3" open={l.lang === 0 && !initial}><summary className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">{l.name}{complete(copy[l.lang]) ? <Badge tone="good">{t('pr.complete')}</Badge> : <Badge tone="warn">{t('pr.incomplete')}</Badge>}</summary><div className="grid gap-4 pt-3 sm:grid-cols-2" lang={l.code}><Fields shapes={words} value={copy[l.lang]} onChange={c => setCopy(copy.map((x, i) => i === l.lang ? c : x))} currency={me.currency} hints={{ opening: t('pr.notes') }} /></div></details>)}
    {half && <Notice tone="bad">{t('pr.half', { lang: half })}</Notice>}{act.error && <Notice tone="bad">{problem(act.error)}</Notice>}<Button type="submit" busy={act.busy} className="justify-self-start">{t('save')}</Button></form>
}
