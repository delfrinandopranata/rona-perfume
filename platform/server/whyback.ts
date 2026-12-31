// The reasons that staff pick when goods come back. A return keeps the words that were on the screen, so they are read back in all three languages here.
export const WHY: Record<string, string[]> = {
  mind: ['Berubah pikiran', 'Berubah fikiran', 'Changed mind'], damaged: ['Rusak', 'Rosak', 'Damaged'], wrong: ['Barang salah', 'Wrong item'], reaction: ['Reaksi kulit', 'Skin reaction']
}
const known = new Map(Object.entries(WHY).flatMap(([k, words]) => words.map(w => [w.toLowerCase(), k])))
/** Anything a person typed is "else". The typed words can name somebody, so they are never listed. */
export const whyBack = (reason: string) => known.get(reason.trim().toLowerCase()) ?? 'else'
