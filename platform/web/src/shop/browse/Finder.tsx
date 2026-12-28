import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { money } from '../../lib/format.ts'
import { Link } from '../../lib/router.tsx'
import { Button, cn } from '../../ui/index.tsx'
import { useField, useShop } from '../context.tsx'
import { s } from '../lang.ts'
import type { Key } from '../lang.ts'
import { isSet, level } from '../lib/catalogue.ts'
import { near } from '../lib/near.ts'
import { allNotes, common, answered, recommend } from '../lib/quiz.ts'
import type { Answers, Match } from '../lib/quiz.ts'
import type { Family } from '../lib/types.ts'
import { AddButton, CompareBar, Stock, kindName, sub, title, useVials } from '../parts.tsx'
import { Bottle, Spot, Thumb, Word, card, fieldOf, onField, onFieldPlain } from '../stage.tsx'
import { ScentTile, Steps } from '../tile.tsx'

const chip = 'relative inline-flex min-h-11 cursor-pointer items-center justify-center overflow-clip rounded-md border border-edge bg-surface px-3 text-center text-sm transition-colors duration-200 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus sm:px-4'
/** The open choice comes last and stays quiet, so only a real answer stands out. */
function Ask<V extends string>({ title, name, value, options, onPick }: { title: string; name: string; value?: V; options: [V, ReactNode][]; onPick: (v?: V) => void }) {
  return <fieldset className="min-w-0"><legend className="pb-2 font-bold">{title}</legend><div className="flex flex-wrap gap-2">{[...options, [undefined, s('no_pref')] as const].map(([v, label]) => <label key={v ?? '-'} className={cn(chip, v ? 'min-w-20 has-checked:border-wine has-checked:bg-wine has-checked:font-bold has-checked:text-paper' : 'border-transparent bg-transparent text-soft has-checked:text-ink has-checked:underline has-checked:underline-offset-4')}><input type="radio" name={name} className="absolute inset-0 cursor-pointer opacity-0" checked={value === v} onChange={() => onPick(v)} />{label}</label>)}</div></fieldset>
}
export function Finder() {
  const { scents, route, to, currency, draft } = useShop(), [a, setA] = useState<Answers>(draft.current.finder ?? { dislikes: [] }), set = (p: Partial<Answers>) => setA(x => ({ ...x, ...p })), ranked = recommend(scents, a), any = answered(a), match = useRef<HTMLHeadingElement>(null)
  const families = [...new Set(scents.map(x => x.family))].filter(f => f !== 'mixed'), every = allNotes(scents, route.lang), [allOf, setAllOf] = useState(false), notes = allOf ? every : common(every, a.dislikes), kit = scents.find(x => x.own && isSet(x)), best = any ? ranked[0] : undefined, top = best?.scent, main = top?.items[0], level = best ? ranked.slice(1).filter(m => m.score === best.score) : []
  // Coming back from a scent finds the answers again. They live in the open page only and are gone once it is closed.
  useEffect(() => { draft.current.finder = a }, [a])
  // The page takes the colour of the best match as the answers come in.
  const field = top ? fieldOf(top) : kit ? 'mixed' : 'house'; useField(field)
  const reason = (m: Match) => {
    const good = m.reasons.flatMap(r => r.kind === 'disliked' ? [] : [r.kind === 'family' ? s(`fam_${m.scent.family}`) : r.kind === 'occasion' ? s(`occ_${m.scent.occasion}` as Key) : s(`a_${r.kind}`)]).map(x => x.toLowerCase()), bad = m.reasons.flatMap(r => r.kind === 'disliked' ? [notes.find(n => n.id === r.note)?.label.toLowerCase() ?? r.note] : [])
    return good.length + bad.length ? <p>{good.length > 0 && s('why', { x: good.join(', ') })} {bad.length > 0 && <b>{s('but', { x: bad.join(', ') })}</b>}</p> : null
  }
  return <>
    <section data-field={field} className="bleed bg-(--field) text-(--on) transition-colors duration-700 ease-pour"><div className="mx-auto grid max-w-7xl gap-x-12 px-4 pt-8 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,6fr)] lg:pt-12">
      <div className="grid min-w-0 content-start gap-6 lg:pb-16"><h1 className={cn(title, field === 'house' && 'text-(--word)')}>{s('quiz_t')}</h1><p className="max-w-[52ch] text-lg">{s('quiz_b')}</p>
        <form data-field="paper" className={cn(card, 'gap-6')} onSubmit={e => e.preventDefault()}>
          <Ask<Family> title={s('q_family')} name="family" value={a.family} options={families.map(f => [f, <><span aria-hidden className="relative mr-2 -ml-1 size-6 shrink-0"><Spot family={f} className="inset-0" /></span>{s(`fam_${f}`)}</>])} onPick={family => set({ family })} />
          <Ask title={s('q_brightness')} name="brightness" value={a.brightness} options={[['bright', s('a_bright')], ['deep', s('a_deep')]]} onPick={brightness => set({ brightness })} />
          <Ask title={s('q_warmth')} name="warmth" value={a.warmth} options={[['cool', s('a_cool')], ['warm', s('a_warm')]]} onPick={warmth => set({ warmth })} />
          <Ask title={s('q_occasion')} name="occasion" value={a.occasion} options={[['day', s('occ_day')], ['evening', s('occ_evening')]]} onPick={occasion => set({ occasion })} />
          <fieldset className="min-w-0"><legend className="pb-2 font-bold">{s('q_dislikes')}</legend><div className="flex flex-wrap gap-2">{notes.map(n => <label key={n.id} className={cn(chip, 'has-checked:border-wine has-checked:bg-wash has-checked:font-bold has-checked:line-through')}><input type="checkbox" className="absolute inset-0 cursor-pointer opacity-0" checked={a.dislikes.includes(n.id)} onChange={e => set({ dislikes: e.target.checked ? [...a.dislikes, n.id] : a.dislikes.filter(x => x !== n.id) })} />{n.label}</label>)}{notes.length < every.length && <Button look="quiet" onClick={() => setAllOf(true)}>{s('more_notes')}</Button>}</div></fieldset>
          <p className="text-sm text-soft">{s('quiz_note')}</p>{any && <Button look="plain" className="justify-self-start" onClick={() => setA({ dislikes: [] })}>{s('reset')}</Button>}
        </form>
        {/* On a phone the answer would stand below the questions, so its name follows along until it comes into view. */}
        {top && <div data-buy data-field={field} className="bleed bottom-0 z-[5] flex items-center gap-3 border-t border-current/30 bg-(--field) px-4 py-2 text-(--on) tall:sticky sm:px-8 lg:hidden"><Thumb scent={top} className="w-12 shrink-0" /><p className="min-w-0 flex-1 text-sm">{s('quiz_near')}<b className="block truncate text-lg leading-tight">{top.name}</b></p><Button className={onField} onClick={() => { match.current?.focus({ preventScroll: true }); match.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }}>{s('quiz_see')}</Button></div>}
        <p role="status" className="sr-only">{top && `${s('quiz_near')}: ${top.name}`}</p>
      </div>
      {top && main ? <section data-scent={top.slug} aria-labelledby="match" className="grid min-w-0 content-start gap-5 pt-8 pb-12 lg:sticky lg:top-0 lg:h-svh lg:max-h-[58rem] lg:grid-rows-[minmax(0,1fr)_auto] lg:self-start lg:pt-4 lg:pb-10">
        <div className="@container relative h-[min(48svh,100vw)] overflow-clip lg:h-auto">
          {!top.own && <Spot family={top.family} className="top-[4%] right-[4%] h-[62%]" />}
          <h2 id="match" ref={match} tabIndex={-1} className={cn('absolute outline-none', top.own ? 'inset-x-0 top-[5%]' : 'bottom-[8%] left-0')}><span className="sr-only">{s('quiz_out')}: </span><Word as="span" name={top.name} share={top.own ? 94 : 100} high="40svh" className={cn('block', !top.own && 'text-left')} /></h2>
          {top.own && <div className="absolute inset-x-0 bottom-[6%] grid place-items-center"><Bottle key={top.slug} scent={top} eager sizes="(min-width: 1024px) 34vw, 60vw" className="h-[min(35svh,74vw)] animate-[set-down_1s_var(--ease-pour)] lg:h-[min(44svh,34vw)]" /></div>}
        </div>
        <div className="grid gap-3">{best && reason(best)}{level.length > 0 && <p>{s('quiz_tie', { x: level.map(m => m.scent.name).join(', ') })}</p>}
          <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span>{top.house}, {kindName(main)}</span><b className="text-xl tabular-nums">{money(main.price, currency)}</b></p><Stock item={main} />
          <div className="flex flex-wrap gap-3"><AddButton item={main} className={cn(onField, 'min-h-13 flex-auto text-base')} /><Button asChild look="plain" className={cn(onFieldPlain, 'min-h-13')}><Link href={to('scent', top.slug)}>{s('home_more', { x: top.name })}</Link></Button></div></div>
      </section> : kit && <section className="grid min-w-0 content-start justify-items-center gap-6 pt-10 pb-12 lg:sticky lg:top-0 lg:h-svh lg:max-h-[58rem] lg:content-center lg:self-start">
        <Bottle scent={kit} eager sizes="30vw" className="h-[min(40svh,80vw)] lg:h-[min(56svh,36vw)]" /><div className="grid justify-items-center gap-4 text-center"><h2 className={cn(sub, 'text-current')}>{s('home_t')}</h2><Button asChild look="plain" className={onFieldPlain}><Link href={to('sets')}>{s('home_cta')}</Link></Button></div></section>}
    </div></section>
    {any && <Try ranked={ranked} />}
    <section className="pt-12 lg:pt-20"><h2 className={cn(sub, 'pb-8')}>{s(any ? 'quiz_next' : 'quiz_all')}</h2><Steps of={JSON.stringify(a)} rows={ranked.slice(any ? 1 : 0)} className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{m => <ScentTile key={m.scent.slug} scent={m.scent} heading="h3" note={reason(m)} />}</Steps><CompareBar /></section>
  </>
}
/** Smelling decides, so the closest scents can be worn first: their vials in one press, or the ready-made set where it holds the same ones. */
function Try({ ranked }: { ranked: Match[] }) {
  const { scents, store, currency, cat } = useShop(), add = useVials()
  const picks = ranked.filter(m => !m.reasons.some(r => r.kind === 'disliked')).flatMap(({ scent }) => { const vial = scent.items.find(i => i.kind === 'vial' && level(i, store) !== 'none'); return vial ? [{ scent, vial }] : [] }).slice(0, 3)
  if (picks.length < 2) return null
  const names = picks.map(p => p.scent.name).join(', '), kit = scents.find(x => isSet(x) && level(x.items[0]!, store) !== 'none' && picks.length === 3 && near(scents, x).length === 3 && near(scents, x).every(y => picks.some(p => p.scent.slug === y.slug)))?.items[0], sum = picks.reduce((a, p) => a + p.vial.price, 0), set = kit && kit.price <= sum ? kit : undefined
  return <section aria-labelledby="try" className="mt-12 grid items-center gap-x-10 gap-y-5 border-y border-line py-6 sm:grid-cols-[auto_minmax(0,1fr)_auto] lg:mt-16"><div className="flex gap-2">{picks.map(p => <Thumb key={p.scent.slug} scent={p.scent} kind="vial" className="w-20" />)}</div>
    <div className="grid gap-2"><h2 id="try" className={sub}>{s('try_t')}</h2><p>{s(set ? 'try_set' : 'try_b', { x: names })}</p></div>
    {set ? <AddButton item={set} label={s('try_kit', { x: money(set.price, currency) })} className="min-h-13 text-base" /> : <Button className="min-h-13 text-base" disabled={!cat.checkout} onClick={() => add(picks.map(p => p.vial))}>{s('try_go', { n: picks.length, x: money(sum, currency) })}</Button>}</section>
}
