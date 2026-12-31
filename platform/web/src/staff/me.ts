import { createContext, useContext } from 'react'
import type { Shapes } from '../ui/form.tsx'
import type { Role } from './registry.ts'

export interface KindInfo { kind: string; title: string; module: string; fields: Shapes; subject?: string; first: string; /** States whose record can no longer be edited. */ locked?: string[]; canWrite: boolean; /** The stores whose records this person may write, when limited to some. */ at?: string[]; /** New records need a store, those from before may have none. */ loose?: boolean }
export interface Me { name: string; entity: string; entityName: string; market: 'ID' | 'MY'; /** The clock of this person's store, or of the market when there are several. */ tz: string; currency: 'IDR' | 'MYR'; grants: { role: Role; location: string }[]; person: string; staff: string; stepUp: number; lang: number; /** The key for messages to this device and the devices of this session, or null while the company has them off. */ push: { key: string; devices: string[] } | null; can: string[]; /** Commands this person's role covers, but only when held for the whole company. */ company: string[]; /** Stores a limited command reaches. A command that is absent reaches all. */ at: Record<string, string[]>; kinds: KindInfo[] }
export const MeContext = createContext<Me | null>(null)
export const useMe = () => useContext(MeContext)!
/** With `wide`, only a role held for the whole company counts. */
export const holds = (me: Me, roles?: Role[], wide = false) => !roles || me.grants.some(g => roles.includes(g.role) && (!wide || g.location === '*'))
/** True when one of the roles is held at this store. */
export const near = (me: Me, location: string, ...roles: Role[]) => me.grants.some(g => roles.includes(g.role) && (g.location === '*' || g.location === location))
/** True when this person may run the command, at the given store if one is named. */
export const may = (me: Me, op: string, location?: string) => me.can.includes(op) && (location === undefined || !me.at[op] || me.at[op].includes(location))
