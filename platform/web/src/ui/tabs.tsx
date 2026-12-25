// Kept apart from the other controls, because only staff screens use tabs and the shop should not have to load them.
import { Tabs as T } from 'radix-ui'
import type { ReactNode } from 'react'

/** On a narrow screen the chosen tab scrolls into its row. The page itself stays where it is. */
const shown = (e: HTMLElement | null) => { const row = e?.parentElement; if (e && row && (e.offsetLeft < row.scrollLeft || e.offsetLeft + e.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = e.offsetLeft - 16 }
/** One tab alone leaves nothing to choose. It stays in the page unseen, because it names its panel. */
export const Tabs = ({ value, onChange, items, label, children }: { value: string; onChange: (v: string) => void; items: { id: string; label: ReactNode }[]; label: string; children: ReactNode }) => <T.Root value={value} onValueChange={onChange} className="grid min-w-0 gap-4"><T.List aria-label={label} className={items.length < 2 ? 'hidden' : 'relative flex gap-1 flex-wrap border-b border-line'}>{items.map(i => <T.Trigger key={i.id} value={i.id} ref={i.id === value ? shown : undefined} className="min-h-11 shrink-0 border-b-3 border-transparent px-3 text-sm font-bold text-soft -outline-offset-2 hover:text-ink data-[state=active]:border-wine data-[state=active]:text-wine">{i.label}</T.Trigger>)}</T.List>{children}</T.Root>
export const Tab = T.Content
