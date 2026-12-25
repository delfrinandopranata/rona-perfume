import { createContext, useContext } from 'react'
import type { Shapes } from '../ui/form.tsx'
import type { Role } from './registry.ts'

export interface KindInfo { kind: string; title: string; module: string; fields: Shapes; subject?: string; first: string; canWrite: boolean }
export interface Me { name: string; entity: string; entityName: string; market: 'ID' | 'MY'; currency: 'IDR' | 'MYR'; grants: { role: Role; location: string }[]; person: string; staff: string; stepUp: number; lang: number; can: string[]; kinds: KindInfo[] }
export const MeContext = createContext<Me | null>(null)
export const useMe = () => useContext(MeContext)!
/** With `wide`, only a role held for the whole company counts. */
export const holds = (me: Me, roles?: Role[], wide = false) => !roles || me.grants.some(g => roles.includes(g.role) && (!wide || g.location === '*'))
