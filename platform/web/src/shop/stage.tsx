// Each Rona scent stands on its own colour, with its name behind its bottle. The colour comes from the scent family, so a new scent works without new art.
import { useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../ui/index.tsx'
import { s } from './lang.ts'
import { isSet } from './lib/catalogue.ts'
import type { Family, Kind, Scent } from './lib/types.ts'
import { useField } from './context.tsx'
import { kindName, liquid, title } from './parts.tsx'

/** Partner brands keep a neutral ground: Rona's colours and bottle are never shown as theirs. */
export const fieldOf = (x: Pick<Scent, 'own' | 'family'>) => (x.own ? x.family : 'house')
/** Buttons on a colour ground. The plain one is outlined. */
export const onField = 'bg-(--btn) text-(--btn-on) hover:bg-(--btn) hover:underline underline-offset-4', onFieldPlain = 'border-(--on) bg-transparent text-(--on) hover:bg-transparent hover:underline underline-offset-4'
// Shown only beside the scent whose notes name it.
const beside: Record<string, { file: string; w: number; h: number; at: string }> = {
  pagi: { file: 'peel', w: 440, h: 517, at: 'right-[-9%] bottom-[-3%] w-[34%]' }, sela: { file: 'flower', w: 440, h: 373, at: 'right-[-13%] bottom-[-4%] w-[40%]' }, bara: { file: 'pepper', w: 440, h: 287, at: 'right-[-5%] bottom-[-4%] w-[27%] brightness-75 saturate-75' },
}
/** The name fills the given share of its container, and never more than `high`. */
export const wordSize = (name: string, share = 94, high = '60svh'): CSSProperties => ({ fontSize: `min(${(share / Math.max(3, name.length) / .72).toFixed(2)}cqi, ${high})` })
/** Whether assets/early.js already set the bottle down. Then the page's own takes its place without repeating the movement. */
export const useOpened = () => useState(() => !!document.getElementById('early'))[0]
export function Bottle({ scent, kind, sizes, eager, quiet, className }: { scent: Scent; kind?: Kind; sizes: string; eager?: boolean; quiet?: boolean; className?: string }) {
  if (!scent.own) return null
  const set = isSet(scent), vial = kind === 'vial', prop = !set && !vial ? beside[scent.slug] : undefined, file = `/assets/scent/bottle-${scent.family}`, item = scent.items.find(i => i.kind === kind) ?? scent.items[0]!, alt = quiet ? '' : s('art_alt', { x: `${scent.name}, ${kindName(item)}` }), load = { decoding: 'async', loading: eager ? 'eager' : 'lazy', fetchPriority: eager ? 'high' : 'auto' } as const
  return <div className={cn('relative', set ? 'aspect-[520/953]' : vial ? 'aspect-[242/1459]' : 'aspect-[998/1174]', className)}>
    <span aria-hidden className="absolute inset-x-[-6%] bottom-[-4%] h-[12%] bg-[radial-gradient(closest-side,rgb(30_6_8/.42),transparent)]" />
    {set ? <img draggable={false} src="/assets/scent/trio.webp" width={520} height={953} alt={alt} {...load} className="relative size-full object-contain" />
      : vial ? <img draggable={false} src={`/assets/scent/vial-${scent.family === 'mixed' ? 'amber' : scent.family}.webp`} width={200} height={1206} alt={alt} {...load} className="relative size-full object-contain" />
        : <img draggable={false} src={`${file}-480.webp`} srcSet={`${file}-480.webp 480w, ${file}.webp 998w`} sizes={sizes} width={998} height={1174} alt={alt} {...load} className="relative size-full object-contain" />}
    {prop && <img draggable={false} src={`/assets/scent/${prop.file}.webp`} width={prop.w} height={prop.h} alt="" loading={load.loading} decoding="async" className={cn('absolute h-auto', prop.at)} />}
  </div>
}
/** A drop of the scent spreading on paper: the opening runs furthest, the dry-down stays in the middle. It stands where there is no Rona bottle to show. */
export const Spot = ({ family, className }: { family: Family; className?: string }) => { const [a, b, c] = liquid[family]; return <span aria-hidden style={{ background: `radial-gradient(circle closest-side, ${c} 33%, ${b} 34% 66%, ${a} 67% 99%, transparent)` }} className={cn('absolute aspect-square rounded-full', className)} /> }
/** A name standing behind its bottle. */
export const Word = ({ children, name, share, high, as: H = 'p', className }: { children?: ReactNode; name: string; share?: number; high?: string; as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'; className?: string }) => <H aria-hidden={H === 'p' || undefined} style={wordSize(name, share, high)} className={cn('grid h-[.78em] content-center text-center font-display leading-[.78] tracking-[-.02em] whitespace-nowrap text-(--word) uppercase', className)}>{children ?? name}</H>
/** A small picture beside a name that is already written out. A partner brand shows its first letter. */
export const Thumb = ({ scent, kind, className }: { scent: Scent; kind?: Kind; className?: string }) => <span aria-hidden data-field={fieldOf(scent)} className={cn('relative grid aspect-square place-items-center overflow-clip bg-(--field)', className)}>{scent.own ? <Bottle scent={scent} kind={kind} quiet sizes="96px" className="absolute inset-y-[8%] left-1/2 -translate-x-1/2" /> : <><Spot family={scent.family} className="inset-[9%]" /><span className="relative font-display text-4xl text-paper">{scent.name[0]}</span></>}</span>
/** A form or a code on a paper card, for the side of a `Band`. */
export const card = 'grid gap-4 rounded-lg bg-(--field) p-5 text-(--on) sm:p-6'
/** The opening of a page on a colour ground, carried up through the header. With `full` it is the whole page and fills the screen. With `live` a change of its name is read out. */
export function Band({ field, name, lead, art, full, live, children }: { field: string; name: ReactNode; lead?: ReactNode; art?: ReactNode; full?: boolean; live?: boolean; children?: ReactNode }) {
  useField(field)
  return <section data-field={field} className={cn('bleed bg-(--field) text-(--on) transition-colors duration-700 ease-pour', full && '-mb-20 grid min-h-dvh content-start lg:content-center')}><div className={cn('mx-auto grid w-full max-w-7xl items-center gap-x-16 gap-y-8 px-4 pt-8 pb-12 sm:px-8 lg:pt-12 lg:pb-20', art && 'md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]')}>
    {/* On a phone the picture comes right after the words, before anything to choose or buy. */}
    <div className="grid min-w-0 justify-items-start gap-5 max-md:contents"><div className="grid min-w-0 justify-items-start gap-5"><div role={live ? 'status' : undefined} className="max-w-full min-w-0"><h1 className={cn(title, field === 'house' && 'text-(--word)')}>{name}</h1></div>{lead && <p className="max-w-[52ch] text-lg">{lead}</p>}</div>{children && <div className="grid min-w-0 justify-items-start gap-5 max-md:order-2">{children}</div>}</div>{art && <div className="min-w-0 max-md:order-1">{art}</div>}</div></section>
}
