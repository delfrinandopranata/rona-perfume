import type { Family, Lang, Scent } from './types.ts'
import { isSet } from './catalogue.ts'

export interface Answers { brightness?: 'bright' | 'deep'; warmth?: 'cool' | 'warm'; family?: Family; occasion?: string; dislikes: string[] }
export type Reason = { kind: 'bright' | 'deep' | 'cool' | 'warm' | 'family' | 'occasion' } | { kind: 'disliked'; note: string }
export interface Match { scent: Scent; score: number; reasons: Reason[] }

const parts = ['opening', 'heart', 'drydown'] as const
/** English wording is the stable identity of a note. The label follows the reader's language. */
export const notesOf = (s: Scent, lang: Lang): { id: string; label: string }[] => parts.map(p => ({ id: s.copy[2]![p].toLowerCase(), label: s.copy[lang]![p] }))
export function allNotes(all: Scent[], lang: Lang) {
  const seen = new Map<string, string>()
  for (const s of all) if (!isSet(s)) for (const n of notesOf(s, lang)) seen.set(n.id, n.label)
  return [...seen].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label))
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
