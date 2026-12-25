import { useState } from 'react'
import { Button, Check, cn } from '../../ui/index.tsx'
import { useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Key } from '../lang.ts'
import { allNotes, answered, recommend } from '../lib/quiz.ts'
import type { Answers, Match } from '../lib/quiz.ts'
import type { Family } from '../lib/types.ts'
import { CompareBar, title } from '../parts.tsx'
import { Band } from '../stage.tsx'
import { ScentTile } from '../tile.tsx'

function Ask<V extends string>({ title, name, value, options, onPick }: { title: string; name: string; value?: V; options: [V, string][]; onPick: (v?: V) => void }) {
  return <fieldset className="grid content-start gap-1"><legend className="pb-2 font-bold">{title}</legend><div className={cn('grid gap-2 tight:flex tight:flex-wrap lg:flex lg:flex-wrap', options.length === 2 ? 'grid-cols-[1.4fr_1fr_1fr]' : options.length % 3 ? 'grid-cols-2 *:first:col-span-2' : 'grid-cols-3 *:first:col-span-3')}>{[[undefined, s('no_pref')] as const, ...options].map(([v, label]) => <label key={v ?? '-'} className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-md text-center transition-colors duration-200 border border-edge bg-surface px-2 text-sm has-checked:font-bold lg:px-4 has-checked:border-wine has-checked:bg-wine has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"><input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onPick(v)} />{label}</label>)}</div></fieldset>
}
export function Finder() {
  const { scents, route } = useShop(), [a, setA] = useState<Answers>({ dislikes: [] }), set = (p: Partial<Answers>) => setA(x => ({ ...x, ...p })), ranked = recommend(scents, a), any = answered(a)
  const families = [...new Set(scents.map(x => x.family))].filter(f => f !== 'mixed'), notes = allNotes(scents, route.lang)
  const reason = (m: Match) => {
    const good = m.reasons.flatMap(r => r.kind === 'disliked' ? [] : [r.kind === 'family' ? s(`fam_${m.scent.family}`) : r.kind === 'occasion' ? s(`occ_${m.scent.occasion}` as Key) : s(`a_${r.kind}`)]).map(x => x.toLowerCase()), bad = m.reasons.flatMap(r => r.kind === 'disliked' ? [notes.find(n => n.id === r.note)?.label.toLowerCase() ?? r.note] : [])
    return good.length + bad.length ? <p className="text-sm">{good.length > 0 && s('why', { x: good.join(', ') })} {bad.length > 0 && <b>{s('but', { x: bad.join(', ') })}</b>}</p> : null
  }
  // The page takes the colour of the best match as the answers come in.
  return <><Band field={any && ranked[0]?.scent.own ? ranked[0].scent.family : 'house'} name={s('quiz_t')} lead={s('quiz_b')} />
    <form className="grid gap-x-10 gap-y-7 pt-10 md:grid-cols-2" onSubmit={e => e.preventDefault()}>
      <Ask title={s('q_brightness')} name="brightness" value={a.brightness} options={[['bright', s('a_bright')], ['deep', s('a_deep')]]} onPick={brightness => set({ brightness })} />
      <Ask title={s('q_warmth')} name="warmth" value={a.warmth} options={[['cool', s('a_cool')], ['warm', s('a_warm')]]} onPick={warmth => set({ warmth })} />
      <Ask<Family> title={s('q_family')} name="family" value={a.family} options={families.map(f => [f, s(`fam_${f}`)])} onPick={family => set({ family })} />
      <Ask title={s('q_occasion')} name="occasion" value={a.occasion} options={[['day', s('occ_day')], ['evening', s('occ_evening')]]} onPick={occasion => set({ occasion })} />
      <fieldset className="md:col-span-2"><legend className="pb-2 font-bold">{s('q_dislikes')}</legend><div className="grid grid-cols-2 gap-2 tight:grid-cols-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">{notes.map(n => <Check key={n.id} className="min-h-12 cursor-pointer rounded-md border border-edge bg-surface px-3 leading-tight has-checked:border-wine has-checked:ring-1 has-checked:ring-wine" label={n.label} checked={a.dislikes.includes(n.id)} onChange={e => set({ dislikes: e.target.checked ? [...a.dislikes, n.id] : a.dislikes.filter(x => x !== n.id) })} />)}</div></fieldset>
      <p className="text-sm text-soft md:col-span-2">{s('quiz_note')}</p>{any && <Button look="plain" className="justify-self-start" onClick={() => setA({ dislikes: [] })}>{s('reset')}</Button>}
    </form>
    <section className="pt-12"><h2 className={`pb-8 text-wine ${title}`} aria-live="polite">{s(any ? 'quiz_out' : 'quiz_all')}</h2><div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{ranked.map(m => <ScentTile key={m.scent.slug} scent={m.scent} heading="h3" note={reason(m)} />)}</div></section><CompareBar />
  </>
}
