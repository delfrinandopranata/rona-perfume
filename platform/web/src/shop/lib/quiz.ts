import type { Family, Lang, Scent } from './types.ts'
import { isSet } from './catalogue.ts'

export interface Answers { brightness?: 'bright' | 'deep'; warmth?: 'cool' | 'warm'; family?: Family; occasion?: string; dislikes: string[] }
export type Reason = { kind: 'bright' | 'deep' | 'cool' | 'warm' | 'family' | 'occasion' } | { kind: 'disliked'; note: string }
export interface Match { scent: Scent; score: number; reasons: Reason[] }

const parts = ['opening', 'heart', 'drydown'] as const
/** English wording is the stable identity of a note. The label follows the reader's language. */
export const notesOf = (s: Scent, lang: Lang): { id: string; label: string }[] => parts.map(p => ({ id: s.copy[2]![p].toLowerCase(), label: s.copy[lang]![p] }))
export function allNotes(all: Scent[], lang: Lang) {
  const seen = new Map<string, { id: string; label: string; n: number }>()
  for (const s of all) if (!isSet(s)) for (const x of notesOf(s, lang)) seen.set(x.id, { ...x, n: (seen.get(x.id)?.n ?? 0) + 1 })
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label))
}
/** The notes that most scents share, and the ones already picked. A large range has far more notes than anyone reads through. */
export function common<N extends { id: string; n: number }>(notes: N[], picked: string[], most = 24): N[] {
  if (notes.length <= most) return notes
  const top = new Set([...notes].sort((a, b) => b.n - a.n).slice(0, most).map(x => x.id).concat(picked)); return notes.filter(x => top.has(x.id))
}
/** Ranks single scents. A disliked note always costs more than every other answer can earn. */
export function recommend(all: Scent[], a: Answers): Match[] {
  return all.filter(s => !isSet(s)).map((scent, i) => {
    const reasons: Reason[] = [], own = notesOf(scent, 2).map(n => n.id)
    let score = 0
    const add = (hit: boolean, points: number, r: Reason) => { if (hit) { score += points; reasons.push(r) } }
    if (a.brightness) add(a.brightness === 'bright' ? scent.brightness >= 4 : scent.brightness <= 2, 2, { kind: a.brightness })
    if (a.warmth) add(a.warmth === 'warm' ? scent.warmth >= 4 : scent.warmth <= 2, 2, { kind: a.warmth })
    if (a.family) add(scent.family === a.family, 3, { kind: 'family' })
    if (a.occasion) add(scent.occasion === a.occasion, 1, { kind: 'occasion' })
    for (const note of a.dislikes) add(own.includes(note), -10, { kind: 'disliked', note })
    return { scent, score, reasons, i }
  }).sort((x, y) => y.score - x.score || x.i - y.i).map(({ i: _i, ...m }) => m)
}
export const answered = (a: Answers): boolean => Boolean(a.brightness || a.warmth || a.family || a.occasion || a.dislikes.length)
