// Areas add screens without touching the shell: staff/<area>/routes.ts exports `routes`, staff/<area>/lang.ts exports `words`.
import type { ComponentType } from 'react'
import { addPack } from '../lib/lang.ts'
import type { Pack } from '../lib/lang.ts'
import type { Params } from '../lib/router.tsx'
import { refusals } from './refusals.ts'

export type Role = 'owner' | 'admin' | 'manager' | 'cashier' | 'adviser' | 'warehouse' | 'buyer' | 'finance' | 'safety' | 'marketing' | 'channels' | 'care' | 'studio'
export const groups = ['home', 'sell', 'stock', 'products', 'channels', 'customers', 'finance', 'settings'] as const
export interface Route {
  /** '/staff/orders/:id' */
  path: string
  /** Navigation entry. Leave out for a detail screen. `label` is a word key. Lower `order` comes first. */
  nav?: { group: typeof groups[number]; label: string; order?: number }
  /** Who sees it. The server decides again on every request. */
  roles?: Role[]
  /** Company figures: people limited to named stores do not see the page. */
  wide?: boolean
  load: () => Promise<{ default: ComponentType<{ params: Params }> }>
}
addPack(refusals)
for (const m of Object.values(import.meta.glob<{ words: Pack }>('./*/lang.ts', { eager: true }))) addPack(m.words)
export const routes: Route[] = Object.values(import.meta.glob<{ routes: Route[] }>('./*/routes.ts', { eager: true })).flatMap(m => m.routes)
