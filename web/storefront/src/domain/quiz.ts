import type { Family, Occasion, Scent } from '../types.ts'
import { visible } from './search.ts'

export interface Answers {
  brightness?: 'bright' | 'deep'
  warmth?: 'cool' | 'warm'
  family?: Exclude<Family, 'mixed'>
  occasion?: Occasion
  dislikes: string[]
}
export type Reason =
  | { kind: 'bright' | 'deep' | 'cool' | 'warm' }
  | { kind: 'family'; family: Family }
  | { kind: 'occasion'; occasion: Occasion }
  | { kind: 'disliked'; note: string }
export interface Match { scent: Scent; score: number; reasons: Reason[] }

export const allNotes = (s: Scent): string[] => [...s.notes.opening, ...s.notes.heart, ...s.notes.base]

/** Ranks single scents. A disliked note always costs more than any one answer can earn. */
export function recommend(all: Scent[], a: Answers): Match[] {
  return visible(all).filter(s => s.family !== 'mixed').map((scent, i) => {
    const reasons: Reason[] = []
    let score = 0
    const add = (hit: boolean, points: number, r: Reason) => { if (hit) { score += points; reasons.push(r) } }
    if (a.brightness) add(a.brightness === 'bright' ? scent.brightness >= 4 : scent.brightness <= 2, 2, { kind: a.brightness })
    if (a.warmth) add(a.warmth === 'warm' ? scent.warmth >= 4 : scent.warmth <= 2, 2, { kind: a.warmth })
    if (a.family) add(scent.family === a.family, 3, { kind: 'family', family: scent.family })
    if (a.occasion) add(scent.occasions.includes(a.occasion), 1, { kind: 'occasion', occasion: a.occasion })
    for (const note of a.dislikes) add(allNotes(scent).includes(note), -10, { kind: 'disliked', note })
    return { scent, score, reasons, i }
  }).sort((x, y) => y.score - x.score || x.i - y.i).map(({ scent, score, reasons }) => ({ scent, score, reasons }))
}
export const answered = (a: Answers): boolean => Boolean(a.brightness || a.warmth || a.family || a.occasion || a.dislikes.length)
