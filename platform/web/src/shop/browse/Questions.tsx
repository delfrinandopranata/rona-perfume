import { useShop } from '../context.tsx'
import type { Reviews } from '../lib/types.ts'

/** Common questions. Each opens to its answer. */
export function Questions({ items }: { items: Reviews['common'] }) {
  const l = useShop().route.lang
  return <div className="border-b border-line">{items.map(c => <details key={c.question[l]} className="border-t border-line lg:first:border-0"><summary className="min-h-11 cursor-pointer py-3 font-bold break-words text-wine">{c.question[l]}</summary><p className="max-w-[60ch] pt-1 pb-4 break-words whitespace-pre-line">{c.answer[l]}</p></details>)}</div>
}
