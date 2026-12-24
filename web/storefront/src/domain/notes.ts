import type { Lang } from '../types.ts'

type Note = Record<Lang, string> & { also?: string[] }
/** Scent impressions. They describe a smell and are never an ingredient list. */
export const notes: Record<string, Note> = {
  pomelo: { id: 'jeruk bali', ms: 'limau bali', en: 'pomelo', also: ['grapefruit'] },
  greentea: { id: 'teh hijau', ms: 'teh hijau', en: 'green tea' },
  lemongrass: { id: 'serai', ms: 'serai', en: 'lemongrass', also: ['sereh'] },
  jasmine: { id: 'melati', ms: 'melur', en: 'jasmine', also: ['sambac', 'yasmin'] },
  pandan: { id: 'daun pandan', ms: 'daun pandan', en: 'pandan leaf' },
  musk: { id: 'musk putih', ms: 'kasturi putih', en: 'white musk', also: ['kesturi'] },
  pinkpepper: { id: 'lada merah muda', ms: 'lada merah jambu', en: 'pink pepper' },
  sandalwood: { id: 'cendana', ms: 'cendana', en: 'sandalwood', also: ['santal'] },
  clove: { id: 'cengkih', ms: 'bunga cengkih', en: 'clove', also: ['cengkeh'] },
  vetiver: { id: 'akar wangi', ms: 'akar wangi', en: 'vetiver' },
  orange: { id: 'kulit jeruk', ms: 'kulit oren', en: 'orange zest', also: ['citrus'] },
  iris: { id: 'iris', ms: 'iris', en: 'iris', also: ['orris'] },
  pear: { id: 'pir', ms: 'pir', en: 'pear' },
}
export const noteName = (id: string, lang: Lang): string => notes[id]?.[lang] ?? id
export const noteWords = (id: string): string[] => {
  const n = notes[id]
  return n ? [n.id, n.ms, n.en, ...(n.also ?? [])] : [id]
}
